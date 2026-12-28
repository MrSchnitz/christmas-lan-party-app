import { FlagFill } from "react-bootstrap-icons";
import { useAppSelector } from "../store/reduxHooks";
import { selectTeams } from "../services/SocketAPI";
import { getUUID } from "../utils/helpers";
import { Avatar } from "../ui/common";
import { TEAM_COLORS, usePeople } from "../ui/party";
import { t, tn } from "../i18n";


/** The teams the admin published. Hidden until there is something to show. */
export default function Teams() {
  const setup = useAppSelector(selectTeams);
  const { get } = usePeople();
  const me = getUUID();
  if (!setup || !setup.teams.some((team) => team.players.length)) return null;
  const mine = setup.teams.find((team) => me && team.players.includes(me));
  return (
    <section className="stack" style={{ gap: 12 }}>
      <div className="section-head">
        <h2>{t("teams")}</h2>
        <span>{[setup.game, setup.mode].filter(Boolean).join(" · ")}</span>
        {mine && <span className="push row" style={{ gap: 6, fontWeight: 700, color: "var(--gold)" }}><FlagFill aria-hidden />{t("yourTeam", { name: mine.name })}</span>}
      </div>
      <div className="team-grid" style={{ gap: 10 }}>
        {setup.teams.map((team, i) => (
          <div className="team" key={i} style={{ ["--team" as any]: TEAM_COLORS[i % 4], borderColor: team === mine ? TEAM_COLORS[i % 4] : undefined, minHeight: 0 }}>
            <div className="row" style={{ justifyContent: "space-between" }}>
              <span className="display" style={{ fontSize: 15, overflowWrap: "anywhere" }}>{team.name}</span>
              <span className="mono muted" style={{ fontSize: 11, whiteSpace: "nowrap" }}>{tn("players", team.players.length)}</span>
            </div>
            <div className="row wrap" style={{ gap: 6 }}>
              {team.players.map((id) => {
                const person = get(id);
                return <span className={`player-chip ${id === me ? "player-chip--me" : ""}`} key={id}><Avatar name={person.name} color={person.color} />{person.name}{id === me ? ` (${t("you")})` : ""}</span>;
              })}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
