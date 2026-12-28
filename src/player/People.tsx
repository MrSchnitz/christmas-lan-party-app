import { ChatLeftTextFill } from "react-bootstrap-icons";
import { useAppSelector } from "../store/reduxHooks";
import SocketAPI, { selectSeats } from "../services/SocketAPI";
import { getUUID } from "../utils/helpers";
import { Avatar } from "../ui/common";
import { SeatGrid, seatCodes, usePeople } from "../ui/party";
import { t } from "../i18n";

/** The t("people") tab: the room's seat map and who is online. */
export default function People({ joined, onJoin, onDm }: { joined: boolean; onJoin: () => void; onDm: (senderId: string) => void }) {
  const { layout, assign } = useAppSelector(selectSeats);
  const { people, get } = usePeople();
  const me = getUUID();
  const codes = seatCodes(layout);
  const online = people.filter((p) => p.online);
  const seatCount = Object.keys(codes).length;
  const taken = (Object.values(assign) as string[]).filter((key) => codes[key]).length;
  const guard = (then: () => void) => (joined ? then() : onJoin());

  return (
    <div className="polls" style={{ gap: 18 }}>
      {layout && (
        <div className="stack">
          <div className="label">{t("seatLayout")}</div>
          <div className="poll">
            <SeatGrid layout={layout} assign={assign} get={get} cell={({ key, isSeat, code, occupant }) => {
              if (!isSeat) return {};
              if (occupant) return occupant.senderId === me
                ? { mine: true, title: t("yourSeat", { code }), onClick: () => SocketAPI.takeSeat(null) }
                : { title: `${occupant.name} · ${code}` };
              return { title: t("freeSeatSit", { code }), onClick: () => guard(() => SocketAPI.takeSeat(key)) };
            }} />
            <div className="row wrap muted" style={{ gap: 14, fontSize: 11 }}>
              <span>{t("takenN", { n: taken })}</span><span>{t("freeCount", { n: Math.max(0, seatCount - taken) })}</span><span className="push">{t("clickFreeSeat")}</span>
            </div>
          </div>
        </div>
      )}
      <div className="stack" style={{ gap: 4 }}>
        <div className="label" style={{ marginBottom: 4 }}>Online</div>
        {online.map((person) => (
          <div className="person-row" key={person.senderId}>
            <Avatar name={person.name} color={person.color} />
            <span className="ellipsis" style={{ fontSize: 13, fontWeight: 700 }}>{person.name}{person.senderId === me ? ` (${t("you")})` : ""}</span>
            <span className="mono muted" style={{ fontSize: 11 }}>{codes[assign[person.senderId]] ?? "—"}</span>
            {person.senderId === me ? <span style={{ width: 30 }} /> : (
              <button type="button" className="icon-btn" aria-label={t("writePrivatelyTo", { name: person.name })} title={t("writePrivately")} onClick={() => guard(() => onDm(person.senderId))}><ChatLeftTextFill aria-hidden /></button>
            )}
          </div>
        ))}
        {online.length === 0 && <div className="empty">{t("nobodyHere")}</div>}
      </div>
    </div>
  );
}
