import { useMemo, useState } from "react";
import { CheckLg, ChevronDown, ChevronUp, Pencil, PeopleFill, PlusLg, Trash, XLg } from "react-bootstrap-icons";
import { useAppSelector } from "../store/reduxHooks";
import SocketAPI, { selectChat, selectPolls } from "../services/SocketAPI";
import { PoolType } from "../models/types";
import { PALETTE } from "../utils/helpers";
import { Avatar, ConfirmButton, Markdown } from "../ui/common";
import MarkdownEditor from "../ui/MarkdownEditor";
import { showToast } from "../ui/toast";
import { roster, usePeople } from "../ui/party";
import { t, tn } from "../i18n";

type Draft = { name: string; description: string; options: { id: number | null; value: string }[] };

function NewPoll() {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [options, setOptions] = useState(["", "", ""]);
  const publish = () => {
    const values = options.map((o) => o.trim()).filter(Boolean);
    if (!name.trim()) return showToast(t("pollNeedsName"), "error");
    SocketAPI.createPool({ name: name.trim(), description: description.trim(), options: values.map((value) => ({ value })) }, (ok) => {
      if (!ok) return;
      setName("");
      setDescription("");
      setOptions(["", "", ""]);
      showToast(t("pollPublished"));
    });
  };
  return (
    <div className="card stack" style={{ gap: 10 }}>
      <div className="label">{t("newPoll")}</div>
      <input className="input" style={{ height: 38, fontSize: 14 }} placeholder={t("pollName")} aria-label={t("pollName")} value={name} onChange={(e) => setName(e.target.value)} />
      <MarkdownEditor value={description} onChange={setDescription} rows={2} placeholder={t("descOptional")} ariaLabel={t("pollDesc")} />
      <div className="stack" style={{ gap: 6 }}>
        {options.map((value, i) => (
          <div className="row" key={i} style={{ gap: 6 }}>
            <input className="input" style={{ height: 34 }} placeholder={t("optionN", { n: i + 1 })} aria-label={t("optionN", { n: i + 1 })} value={value} onChange={(e) => setOptions(options.map((o, j) => (j === i ? e.target.value : o)))} />
            <button type="button" className="icon-btn" style={{ width: 34, height: 34 }} aria-label={t("removeOption")} onClick={() => setOptions(options.filter((_, j) => j !== i))}><XLg aria-hidden /></button>
          </div>
        ))}
      </div>
      <div className="row wrap">
        <button type="button" className="btn btn--dashed btn--sm" style={{ height: 34 }} onClick={() => setOptions([...options, ""])}>{t("anotherOption")}</button>
        <span className="muted" style={{ fontSize: 12 }}>{t("pollOptionsOptional")}</span>
        <button type="button" className="btn btn--primary push" onClick={publish}>{t("publishPoll")}</button>
      </div>
    </div>
  );
}

function PollCard({ poll, colorOf }: { poll: PoolType; colorOf: (senderId: string) => string }) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [open, setOpen] = useState<Record<number, boolean>>({});
  const [allOpen, setAllOpen] = useState(false);
  const [adding, setAdding] = useState<number | null>(null);
  const { people } = usePeople();
  const voterIds = new Set(poll.options.flatMap((o) => o.senders.map((s) => s.senderId)));
  // Who can be given a vote: everyone online, plus anyone who already voted in this poll.
  const candidates = roster(people, voterIds);
  const nonVoters = people.filter((p) => p.online && !voterIds.has(p.senderId));
  const total = poll.options.reduce((sum, o) => sum + o.senders.length, 0) || 1;
  const voters = new Set(poll.options.flatMap((o) => o.senders.map((s) => s.senderId))).size;
  const isOpen = (id: number) => open[id] ?? allOpen;

  const startEdit = () => setDraft({ name: poll.name, description: poll.description ?? "", options: poll.options.map((o) => ({ id: o.id, value: o.value })) });
  const save = () => {
    if (!draft) return;
    if (!draft.name.trim() || draft.options.some((o) => !o.value.trim())) return showToast(t("pollNamesEmpty"), "error");
    if (draft.name.trim() !== poll.name || draft.description.trim() !== (poll.description ?? "")) SocketAPI.updatePool(poll.id, draft.name.trim(), draft.description.trim());
    for (const original of poll.options) {
      const edited = draft.options.find((o) => o.id === original.id);
      // An empty value is how the server removes an option, together with its votes.
      if (!edited) SocketAPI.updatePoolOption(poll.id, original.id, "");
      else if (edited.value.trim() !== original.value) SocketAPI.updatePoolOption(poll.id, original.id, edited.value.trim());
    }
    draft.options.filter((o) => o.id === null).forEach((o) => SocketAPI.addPoolOption(poll.id, o.value.trim()));
    setDraft(null);
    showToast(t("pollSaved"));
  };
  const editOption = (index: number, value: string) => draft && setDraft({ ...draft, options: draft.options.map((o, i) => (i === index ? { ...o, value } : o)) });
  const removeOption = (index: number) => {
    if (!draft) return;
    setDraft({ ...draft, options: draft.options.filter((_, i) => i !== index) });
  };

  return (
    <div className="card stack" style={{ padding: 14, gap: 10 }}>
      <div className="row" style={{ alignItems: "flex-start", justifyContent: "space-between" }}>
        {draft ? (
          <div className="stack grow" style={{ gap: 6 }}>
            <input className="input" style={{ fontSize: 15, fontWeight: 800, borderColor: "var(--accent)" }} placeholder={t("pollName")} aria-label={t("pollName")} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
            <MarkdownEditor value={draft.description} onChange={(description) => setDraft({ ...draft, description })} rows={3} fontSize={12} placeholder={t("descOptional")} ariaLabel={t("pollDesc")} />
          </div>
        ) : (
          <div style={{ minWidth: 0 }}>
            <div className="poll__name">{poll.name}</div>
            {poll.description && <div className="muted" style={{ fontSize: 12, marginTop: 2 }}><Markdown>{poll.description}</Markdown></div>}
            <div className="muted" style={{ fontSize: 12, marginTop: 2 }}>{t("votedCount", { n: voters })}</div>
          </div>
        )}
        <div className="row" style={{ gap: 6, flexShrink: 0 }}>
          {draft ? (
            <>
              <button type="button" className="btn btn--sm" onClick={() => setDraft(null)}>{t("cancel")}</button>
              <button type="button" className="btn btn--primary btn--sm" onClick={save}><CheckLg aria-hidden />{t("done")}</button>
            </>
          ) : (
            <>
              <button type="button" className="btn btn--sm" onClick={startEdit}><Pencil aria-hidden />{t("edit")}</button>
              <ConfirmButton onConfirm={() => (SocketAPI.deletePool(poll.id), showToast(t("pollDeleted")))}><Trash aria-hidden />{t("delete")}</ConfirmButton>
            </>
          )}
        </div>
      </div>

      {draft ? (
        <div className="stack" style={{ gap: 6 }}>
          {draft.options.map((o, i) => (
            <div className="row" key={o.id ?? `new-${i}`} style={{ gap: 6 }}>
              <input className="input" style={{ height: 32 }} placeholder={t("optionName")} aria-label={t("optionN", { n: i + 1 })} value={o.value} onChange={(e) => editOption(i, e.target.value)} />
              <button type="button" className="icon-btn icon-btn--danger" aria-label={t("removeOption")} title={t("removeOptionVotes")} onClick={() => removeOption(i)}><XLg aria-hidden /></button>
            </div>
          ))}
          <button type="button" className="btn btn--dashed btn--sm" style={{ height: 32 }} onClick={() => setDraft({ ...draft, options: [...draft.options, { id: null, value: "" }] })}>{t("addOption")}</button>
        </div>
      ) : (
        <>
          <div className="stack" style={{ gap: 5 }}>
            {poll.options.length === 0 && <div className="muted" style={{ fontSize: 12 }}>{t("pollNoOptions")}</div>}
            {poll.options.map((o) => (
              <div key={o.id} className="option" style={{ display: "block", padding: 0 }}>
                <span className="option__bar" style={{ width: `${Math.round((o.senders.length / total) * 100)}%` }} />
                <button type="button" className="row" style={{ width: "100%", padding: "7px 10px", border: "none", background: "transparent", textAlign: "left", gap: 10 }} aria-expanded={isOpen(o.id)} title={t("clickForNicks")} onClick={() => setOpen({ ...open, [o.id]: !isOpen(o.id) })}>
                  <span className="grow" style={{ fontSize: 13, fontWeight: 600, overflowWrap: "anywhere" }}>{o.value}</span>
                  {!isOpen(o.id) && <span className="avatar-stack">{o.senders.slice(0, 8).map((s) => <Avatar key={s.id} name={s.name} color={colorOf(s.senderId)} small />)}</span>}
                  <span className="mono" style={{ fontSize: 12 }}>{o.senders.length}</span>
                  {isOpen(o.id) ? <ChevronUp aria-hidden style={{ fontSize: 11, opacity: 0.7 }} /> : <ChevronDown aria-hidden style={{ fontSize: 11, opacity: 0.7 }} />}
                </button>
                {isOpen(o.id) && (
                  <div className="voters" style={{ padding: "0 10px 8px" }}>
                    {o.senders.map((s) => (
                      <span className="chip" key={s.id} style={{ paddingRight: 3 }}>
                        <Avatar name={s.name} color={colorOf(s.senderId)} small />{s.name}
                        <button type="button" className="icon-btn icon-btn--bare" style={{ width: 18, height: 18, borderRadius: "50%", fontSize: 10 }} aria-label={t("removeVoteOf", { name: s.name })} title={t("removeVote")} onClick={() => (SocketAPI.setVote(poll.id, o.id, s, false), showToast(t("voteRemoved", { name: s.name })))}><XLg aria-hidden /></button>
                      </span>
                    ))}
                    {o.senders.length === 0 && <span className="muted" style={{ fontSize: 12, lineHeight: "24px" }}>{t("nobody")}</span>}
                    <button type="button" className="btn btn--dashed btn--sm" style={{ height: 24, borderRadius: 999 }} aria-expanded={adding === o.id} onClick={() => setAdding(adding === o.id ? null : o.id)}><PlusLg aria-hidden />{t("add")}</button>
                    {adding === o.id && (
                      <div className="stack" style={{ flexBasis: "100%", gap: 6, padding: 8, borderRadius: 8, background: "rgba(0,0,0,.3)", border: "1px solid var(--line)" }}>
                        <div className="label">{t("addVoteFor", { option: o.value })}</div>
                        <div className="voters">
                          {candidates.filter((p) => !o.senders.some((s) => s.senderId === p.senderId)).map((p) => (
                            <button type="button" className="chip" key={p.senderId} style={{ border: "1px solid var(--line-strong)", background: "transparent", height: 26 }} onClick={() => (SocketAPI.setVote(poll.id, o.id, p, true), setAdding(null), showToast(t("voteAdded", { name: p.name, option: o.value })))}><Avatar name={p.name} color={p.color} small />{p.name}</button>
                          ))}
                          {candidates.every((p) => o.senders.some((s) => s.senderId === p.senderId)) && <span className="muted" style={{ fontSize: 12 }}>{candidates.length ? t("allVotedHere") : t("nobodyOnline")}</span>}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
          <div className="row wrap">
            <button type="button" className="btn btn--sm" onClick={() => (setAllOpen(!allOpen), setOpen({}))}>
              {allOpen ? <ChevronUp aria-hidden /> : <PeopleFill aria-hidden />}{allOpen ? t("hideNicks") : t("showAllNicks")}
            </button>
            <span className="muted" style={{ fontSize: 12 }}>{tn("votes", poll.options.reduce((sum, o) => sum + o.senders.length, 0))} {t("total")}</span>
            {nonVoters.length > 0 && (
              <span className="row muted" style={{ gap: 6, fontSize: 12 }}>{t("notVoted", { n: nonVoters.length })}
                <span className="avatar-stack" style={{ opacity: 0.7 }}>{nonVoters.slice(0, 12).map((p) => <Avatar key={p.senderId} name={p.name} color={p.color} small />)}</span>
              </span>
            )}
          </div>
        </>
      )}
    </div>
  );
}

export default function AdminPolls() {
  const polls = useAppSelector(selectPolls);
  const chat = useAppSelector(selectChat);
  const { people } = usePeople();
  // Votes carry only a name; the colour comes from the same person's chat messages when there are any.
  const colorOf = useMemo(() => {
    // A person's own record wins; chat messages cover anyone who is missing from it.
    const known = new Map<string, string>([...chat.map((m) => [m.senderId, m.color] as [string, string]), ...people.map((p) => [p.senderId, p.color] as [string, string])]);
    return (senderId: string) => known.get(senderId) ?? PALETTE[[...senderId].reduce((sum, ch) => sum + ch.charCodeAt(0), 0) % PALETTE.length];
  }, [chat, people]);
  return (
    <div className="section section--narrow">
      <div>
        <h2 className="section__title">{t("polls")}</h2>
        <p className="section__intro">{t("pollsIntro")}</p>
      </div>
      <NewPoll />
      <div className="stack" style={{ gap: 10 }}>
        {polls.map((poll) => <PollCard key={poll.id} poll={poll} colorOf={colorOf} />)}
        {polls.length === 0 && <div className="empty">{t("noPollYet")}</div>}
      </div>
    </div>
  );
}
