import { useEffect, useState } from "react";
import { CheckLg, PersonDash, Trash, XLg } from "react-bootstrap-icons";
import { useAppSelector } from "../store/reduxHooks";
import SocketAPI, { selectSeats } from "../services/SocketAPI";
import { SeatLayout } from "../models/types";
import { Avatar, ConfirmButton } from "../ui/common";
import { DEFAULT_LAYOUT, resizeLayout, roster, seatCodes, SeatGrid, seatKey, usePeople } from "../ui/party";
import { showToast } from "../ui/toast";
import { t, tn } from "../i18n";

type Tool = "s" | "." | "@";
const TOOLS: [Tool, string][] = [["s", t("toolSeat")], [".", t("toolEmpty")], ["@", t("toolAssign")]];

export default function AdminSeats() {
  const { layout: saved, assign } = useAppSelector(selectSeats);
  const { people, get } = usePeople();
  // The room is drawn on a local copy and only reaches players when saved.
  const [layout, setLayout] = useState<SeatLayout>(saved ?? DEFAULT_LAYOUT);
  const [tool, setTool] = useState<Tool>("s");
  const [picked, setPicked] = useState<string | null>(null);
  const dirty = !saved || JSON.stringify(saved) !== JSON.stringify(layout);
  const assigning = tool === "@";
  const codes = seatCodes(layout);
  const occupantOf = Object.fromEntries(Object.entries(assign).map(([id, key]) => [key, id]));
  const listed = roster(people, Object.keys(assign));

  // Another admin saved a different room: follow it.
  useEffect(() => {
    if (saved) setLayout(saved);
  }, [JSON.stringify(saved)]);

  const edit = (next: SeatLayout) => (setLayout(next), setPicked(null));
  const setSize = (dc: number, dr: number) => edit(resizeLayout(layout, Math.max(2, Math.min(12, layout.cols + dc)), Math.max(1, Math.min(8, layout.rows + dr))));
  const save = () => (SocketAPI.saveSeatLayout(layout), showToast(t("layoutSaved")));
  // Removing takes the map away from the players and frees every seat. What is drawn here stays, unsaved, in case it is wanted back.
  const remove = () => (SocketAPI.clearSeats(), setTool("s"), setPicked(null), showToast(t("seatsRemoved")));
  const chooseTool = (next: Tool) => {
    if (next === "@" && dirty) return showToast(t("saveLayoutFirst"), "error");
    setTool(next);
    setPicked(null);
  };
  const assignTo = (senderId: string) => {
    if (!picked) return;
    SocketAPI.assignSeat(senderId, picked);
    showToast(`${get(senderId).name} → ${codes[picked]}`);
    setPicked(null);
  };
  const free = (senderId: string, label: string) => (SocketAPI.assignSeat(senderId, null), setPicked(null), showToast(label));
  const pickedOwner = picked ? occupantOf[picked] : undefined;
  const stepper = (label: string, value: number, change: (delta: number) => void) => (
    <span className="stepper">{label}<button type="button" aria-label={t("lessOf", { label })} onClick={() => change(-1)}>−</button><b>{value}</b><button type="button" aria-label={t("moreOf", { label })} onClick={() => change(1)}>+</button></span>
  );

  return (
    <div className="section">
      <div>
        <h2 className="section__title">{t("seatLayout")}</h2>
        <p className="section__intro">{t("seatsIntro1")} <b>{t("toolAssign")}</b>{t("seatsIntro2")}</p>
      </div>
      <div className="split" style={{ gridTemplateColumns: "minmax(0, 3fr) minmax(240px, 2fr)" }}>
        <div className="card stack" style={{ padding: 18, gap: 14 }}>
          <div className="row wrap" style={{ gap: 12 }}>
            <div className="seg" role="group" aria-label={t("tool")}>
              {TOOLS.map(([id, label]) => <button type="button" key={id} style={{ height: 30, padding: "0 12px" }} aria-pressed={tool === id} onClick={() => chooseTool(id)}>{label}</button>)}
            </div>
            {stepper(t("columns"), layout.cols, (d) => setSize(d, 0))}
            {stepper(t("rows"), layout.rows, (d) => setSize(0, d))}
            <button type="button" className={`btn btn--sm push ${dirty ? "btn--primary" : "btn--quiet"}`} style={{ height: 32 }} disabled={!dirty} onClick={save}><CheckLg aria-hidden />{dirty ? t("saveLayout") : t("saved")}</button>
            {saved && <ConfirmButton onConfirm={remove}><Trash aria-hidden />{t("removeSeats")}</ConfirmButton>}
          </div>
          <div style={{ maxWidth: 560 }}>
            <SeatGrid layout={layout} assign={dirty ? {} : assign} get={get} gap={8} cell={({ key, index, isSeat, code, occupant }) => {
              if (!assigning) {
                return { title: isSeat ? t("seatN", { code }) : t("toolEmpty"), onClick: () => edit({ ...layout, cells: layout.cells.slice(0, index) + tool + layout.cells.slice(index + 1) }) };
              }
              if (!isSeat) return {};
              return { picked: picked === key, title: occupant ? `${occupant.name} · ${code}` : t("freeN", { code }), onClick: () => setPicked(picked === key ? null : key) };
            }} />
          </div>
          <div className="row wrap" style={{ gap: 12, fontSize: 12, minHeight: 30 }}>
            <span className="muted">{tn("seats", Object.keys(codes).length)} · {dirty ? t("unsaved") : t("takenN", { n: Object.values(assign).filter((key: string) => codes[key]).length })}</span>
            {assigning && <span style={{ color: "var(--gold)", fontWeight: 700 }}>{picked ? t("pickPlayerFor", { seat: codes[picked] + (pickedOwner ? ` (${get(pickedOwner).name})` : "") }) : t("clickSeat")}</span>}
            {assigning && picked && (
              <span className="row push" style={{ gap: 6 }}>
                {pickedOwner && <button type="button" className="btn btn--danger btn--sm" onClick={() => free(pickedOwner, t("seatFreed", { code: codes[picked] }))}><PersonDash aria-hidden />{t("freeSeatN", { code: codes[picked] })}</button>}
                <button type="button" className="btn btn--sm" onClick={() => setPicked(null)}>{t("cancel")}</button>
              </span>
            )}
          </div>
        </div>
        <div className="stack" style={{ gap: 6 }}>
          <div className="label">{assigning && picked ? t("whoSitsOn", { code: codes[picked] }) : t("whoSitsWhere")}</div>
          {listed.map((person) => {
            const seat = dirty ? undefined : codes[assign[person.senderId]];
            const canAssign = assigning && !!picked;
            return (
              <div className={`list-row person-row ${picked && assign[person.senderId] === picked ? "person--picked" : ""}`} key={person.senderId} style={{ padding: "6px 8px", borderColor: canAssign ? "color-mix(in srgb, var(--gold) 40%, transparent)" : undefined }}>
                <Avatar name={person.name} color={person.color} />
                <button type="button" className="ellipsis" style={{ border: "none", background: "transparent", padding: 0, textAlign: "left", fontSize: 13, fontWeight: 700, cursor: canAssign ? "pointer" : "default" }} disabled={!canAssign} aria-label={canAssign ? t("seatPersonOn", { name: person.name, code: codes[picked!] }) : person.name} onClick={() => assignTo(person.senderId)}>{person.name}{!person.online && <span className="muted" style={{ fontWeight: 400 }}> · offline</span>}</button>
                <span className="mono muted" style={{ fontSize: 11 }}>{seat ?? "—"}</span>
                {seat ? <button type="button" className="icon-btn icon-btn--bare icon-btn--sm" aria-label={t("freeSeatOf", { name: person.name })} title={t("freeSeat")} onClick={() => free(person.senderId, t("seatFreedOf", { name: person.name }))}><XLg aria-hidden /></button> : <span style={{ width: 24 }} />}
              </div>
            );
          })}
          {listed.length === 0 && <div className="empty">{t("nobodyOnline")}</div>}
        </div>
      </div>
    </div>
  );
}
