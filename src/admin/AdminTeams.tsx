import { useState } from "react";
import { Broadcast, CheckLg, Eraser, EyeSlash, Shuffle, XLg } from "react-bootstrap-icons";
import { useAppDispatch, useAppSelector } from "../store/reduxHooks";
import SocketAPI, { selectTeams, selectTeamsDraft } from "../services/SocketAPI";
import { useGetLibraryQuery } from "../services/gamesAPI";
import { TeamSetup } from "../models/types";
import { gameTitle } from "../utils/helpers";
import { Avatar } from "../ui/common";
import { roster, TEAM_COLORS, usePeople } from "../ui/party";
import { showToast } from "../ui/toast";
import { t } from "../i18n";

const EMPTY: TeamSetup = { game: "", mode: "", teams: [{ name: t("teamN", { n: 1 }), players: [] }, { name: t("teamN", { n: 2 }), players: [] }] };

export default function AdminTeams() {
  const dispatch = useAppDispatch();
  const draft = useAppSelector(selectTeamsDraft) ?? EMPTY;
  const published = useAppSelector(selectTeams);
  const { data: games = [] } = useGetLibraryQuery();
  const { people, get } = usePeople();
  const [pick, setPick] = useState<string | null>(null);

  const inTeams = draft.teams.flatMap((team) => team.players);
  // People to deal out: everyone online now, plus anyone already placed.
  const candidates = roster(people, inTeams);
  const bench = candidates.filter((p) => !inTeams.includes(p.senderId));
  const isPublished = !!published && JSON.stringify(published) === JSON.stringify(draft);
  const save = (next: TeamSetup) => dispatch(SocketAPI.saveTeamsDraft(next));
  const setTeams = (teams: TeamSetup["teams"]) => save({ ...draft, teams });

  /** Put a person into team `index`, or back on the bench with -1. */
  const move = (id: string, index: number) => {
    setTeams(draft.teams.map((team, i) => ({ ...team, players: i === index ? [...team.players.filter((p) => p !== id), id] : team.players.filter((p) => p !== id) })));
    setPick(null);
  };
  const shuffle = () => {
    const ids = candidates.map((p) => p.senderId);
    for (let i = ids.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [ids[i], ids[j]] = [ids[j], ids[i]];
    }
    setTeams(draft.teams.map((team, t) => ({ ...team, players: ids.filter((_, k) => k % draft.teams.length === t) })));
    setPick(null);
    showToast(t("teamsShuffled"));
  };
  const resize = (delta: number) => {
    const count = draft.teams.length + delta;
    if (count < 2 || count > 4) return;
    setTeams(delta > 0 ? [...draft.teams, { name: t("teamN", { n: count }), players: [] }] : draft.teams.slice(0, -1));
  };
  const publish = () => {
    if (inTeams.length === 0) return showToast(t("dealPlayersFirst"), "error");
    SocketAPI.publishTeams();
    showToast(t("teamsPublished"));
  };
  const unpublish = () => {
    SocketAPI.unpublishTeams();
    showToast(t("teamsUnpublished"));
  };
  const hint = pick ? t("pickedHint", { name: get(pick).name }) : isPublished ? t("playersSeeCurrent") : t("playersDontSeeYet");

  const player = (id: string, inTeam: boolean) => {
    const person = get(id);
    return (
      <div className="row" key={id} style={{ gap: 4 }}>
        <button type="button" className={`player ${pick === id ? "player--picked" : ""}`} aria-pressed={pick === id} title={pick === id ? t("cancelSelection") : t("pickThenTeam")} onClick={(e) => (e.stopPropagation(), setPick(pick === id ? null : id))}>
          <Avatar name={person.name} color={person.color} /><span className="ellipsis grow">{person.name}</span>{!person.online && <span className="muted" style={{ fontSize: 11, paddingRight: 6 }}>offline</span>}
        </button>
        {inTeam && <button type="button" className="icon-btn icon-btn--bare icon-btn--sm" aria-label={t("removeFromTeamOf", { name: person.name })} title={t("removeFromTeam")} onClick={(e) => (e.stopPropagation(), move(id, -1))}><XLg aria-hidden /></button>}
      </div>
    );
  };

  return (
    <div className="section" style={{ maxWidth: 900 }}>
      <div>
        <h2 className="section__title">{t("teams")}</h2>
        <p className="section__intro">{t("teamsIntro")}</p>
      </div>
      <div className="card stack" style={{ gap: 12 }}>
        <div className="team-grid" style={{ gap: 10 }}>
          <label className="stack label" style={{ gap: 6 }}>{t("game")}
            <select className="input" style={{ fontWeight: 600 }} value={draft.game} onChange={(e) => save({ ...draft, game: e.target.value })}>
              <option value="" style={{ color: "#000" }}>—</option>
              {[...new Set([...games.map((g) => gameTitle(g.name)), draft.game].filter(Boolean))].map((title) => <option key={title} value={title} style={{ color: "#000" }}>{title}</option>)}
            </select>
          </label>
          <label className="stack label" style={{ gap: 6 }}>{t("mode")}
            <input className="input" style={{ fontWeight: 600 }} placeholder="Team Deathmatch" value={draft.mode} onChange={(e) => save({ ...draft, mode: e.target.value })} />
          </label>
          <div className="stack label" style={{ gap: 6 }}>{t("teamCount")}
            <span className="stepper" style={{ height: 36, color: "var(--ink)" }}>
              <button type="button" style={{ width: 36, height: 36, borderRadius: 9 }} aria-label={t("fewerTeams")} disabled={draft.teams.length <= 2} onClick={() => resize(-1)}>−</button>
              <b style={{ fontSize: 16, minWidth: 24 }}>{draft.teams.length}</b>
              <button type="button" style={{ width: 36, height: 36, borderRadius: 9 }} aria-label={t("moreTeams")} disabled={draft.teams.length >= 4} onClick={() => resize(1)}>+</button>
            </span>
          </div>
        </div>
        <div className="row wrap">
          <button type="button" className="btn" onClick={shuffle}><Shuffle aria-hidden />{t("shuffle")}</button>
          <button type="button" className="btn" onClick={() => (setTeams(draft.teams.map((team) => ({ ...team, players: [] }))), setPick(null))}><Eraser aria-hidden />{t("clearTeams")}</button>
          <span className="muted" style={{ fontSize: 12 }}>{hint}</span>
          <button type="button" className={`btn push ${isPublished ? "btn--quiet" : "btn--primary"}`} onClick={publish}>{isPublished ? <CheckLg aria-hidden /> : <Broadcast aria-hidden />}{isPublished ? t("published") : t("publishTeams")}</button>
          {/* Shown while players can see some teams, whether or not the draft has moved on since. */}
          {published && <button type="button" className="btn" onClick={unpublish}><EyeSlash aria-hidden />{t("unpublishTeams")}</button>}
        </div>
      </div>
      <div className="team-grid">
        <div className="team team--bench">
          <div className="row label" style={{ justifyContent: "space-between" }}><span>{t("noTeam")}</span><span className="mono">{bench.length}</span></div>
          {bench.map((p) => player(p.senderId, false))}
          {bench.length === 0 && <div className="muted" style={{ fontSize: 12, padding: "8px 0" }}>{candidates.length ? t("allInTeams") : t("nobodyOnline")}</div>}
        </div>
        {draft.teams.map((team, i) => {
          const target = !!pick && !team.players.includes(pick);
          return (
            <div className={`team ${target ? "team--target" : ""}`} key={i} style={{ ["--team" as any]: TEAM_COLORS[i % 4] }} onClick={() => target && move(pick!, i)}>
              <div className="row">
                <input className="input input--ghost grow" style={{ height: 28, padding: "0 6px", fontSize: 14, fontWeight: 800 }} aria-label={t("teamNameN", { n: i + 1 })} value={team.name} onClick={(e) => e.stopPropagation()} onChange={(e) => setTeams(draft.teams.map((t, j) => (j === i ? { ...t, name: e.target.value } : t)))} />
                <span className="mono muted" style={{ fontSize: 11 }}>{team.players.length}</span>
              </div>
              {team.players.map((id) => player(id, true))}
              {target && <button type="button" className="btn btn--dashed btn--sm btn--block" style={{ borderColor: TEAM_COLORS[i % 4] }}>{t("clickToMove")}</button>}
            </div>
          );
        })}
      </div>
    </div>
  );
}
