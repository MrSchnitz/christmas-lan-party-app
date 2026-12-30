import { useMemo } from "react";
import { Person, SeatLayout } from "../models/types";
import { useAppSelector } from "../store/reduxHooks";
import { selectPeople } from "../services/SocketAPI";
import { inkOn } from "../utils/helpers";
import { t } from "../i18n";

export const TEAM_COLORS = ["#2196f3", "#e5322b", "#4caf50", "#ff9800"];
export const DEFAULT_LAYOUT: SeatLayout = { cols: 7, rows: 4, cells: "sss.sss".repeat(4) };

const UNKNOWN = (senderId: string): Person => ({ senderId, name: "?", color: "#607d8b", canUpload: false, online: false });

/** Look people up by id; someone no longer on record still renders as a grey "?". */
export function usePeople() {
  const people = useAppSelector(selectPeople);
  return useMemo(() => {
    const byId = new Map<string, Person>(people.map((p) => [p.senderId, p]));
    return { people, get: (senderId: string) => byId.get(senderId) ?? UNKNOWN(senderId) };
  }, [people]);
}

/** The people worth listing for a task: everyone online now, plus anyone already involved (seated, in a team, voted). */
export function roster(people: Person[], involved: Iterable<string>) {
  const ids = new Set(involved);
  return people.filter((p) => p.online || ids.has(p.senderId));
}

export const seatKey = (index: number, layout: SeatLayout) => `${Math.floor(index / layout.cols)}:${index % layout.cols}`;

/** Seat codes by position: row letter plus the seat's number among the seats of that row (A1, A2, …). */
export function seatCodes(layout: SeatLayout | null): Record<string, string> {
  const codes: Record<string, string> = {};
  if (!layout) return codes;
  for (let row = 0; row < layout.rows; row++) {
    let n = 0;
    for (let col = 0; col < layout.cols; col++) {
      if (layout.cells[row * layout.cols + col] === "s") codes[`${row}:${col}`] = String.fromCharCode(65 + row) + ++n;
    }
  }
  return codes;
}

/** Grow or shrink the room, keeping every cell where it was; new cells start as seats. */
export function resizeLayout(layout: SeatLayout, cols: number, rows: number): SeatLayout {
  let cells = "";
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) cells += row < layout.rows && col < layout.cols ? layout.cells[row * layout.cols + col] : "s";
  }
  return { cols, rows, cells };
}

type CellProps = { key: string; index: number; isSeat: boolean; code?: string; occupant?: Person };

/** The room as a grid. `cell` decides how each position looks and what clicking it does. */
export function SeatGrid(props: {
  layout: SeatLayout;
  assign: Record<string, string>;
  get: (senderId: string) => Person;
  cell: (cell: CellProps) => { onClick?: () => void; title?: string; picked?: boolean; mine?: boolean };
  gap?: number;
}) {
  const { layout, assign, get, cell, gap = 6 } = props;
  const codes = seatCodes(layout);
  const occupantOf = Object.fromEntries(Object.entries(assign).map(([id, key]) => [key, id]));
  return (
    <div className="stack" style={{ gap: 10 }}>
      <div className="projector"><span>{t("projector")}</span></div>
      <div className="seats" style={{ gridTemplateColumns: `repeat(${layout.cols}, 1fr)`, gap }}>
        {layout.cells.split("").map((ch, index) => {
          const key = seatKey(index, layout);
          const isSeat = ch === "s";
          const occupant = isSeat && occupantOf[key] ? get(occupantOf[key]) : undefined;
          const { onClick, title, picked, mine } = cell({ key, index, isSeat, code: codes[key], occupant });
          const className = `seat ${!isSeat ? "seat--gap" : occupant ? "seat--taken" : "seat--free"} ${picked ? "seat--picked" : ""} ${mine ? "seat--mine" : ""}`;
          const style = occupant ? { background: occupant.color, color: inkOn(occupant.color) } : undefined;
          // A taken seat carries the whole nick; it wraps and shrinks with the tile (see .seat__name).
          const label = !isSeat ? "" : occupant ? <span className="seat__name">{occupant.name}</span> : codes[key];
          return onClick ? (
            <button type="button" key={key} className={className} style={style} title={title} aria-label={title} onClick={onClick}>{label}</button>
          ) : (
            <div key={key} className={className} style={style} title={title}>{label}</div>
          );
        })}
      </div>
    </div>
  );
}
