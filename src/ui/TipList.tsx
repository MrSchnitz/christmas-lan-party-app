import { DragEvent, KeyboardEvent, useRef, useState } from "react";
import { GripVertical } from "react-bootstrap-icons";
import { GameNoteType } from "../models/types";
import { useReorderGameNotesMutation } from "../services/gamesAPI";
import Tip from "./Tip";
import { showToast } from "./toast";
import { t } from "../i18n";

/**
 * The tips of one game. With `sortable` (the admin) each tip has a handle: drag it onto another tip
 * to move it above or below, or focus it and use the arrow keys. The order is saved for everyone.
 */
export default function TipList({ game, notes, sortable, canChange }: { game: string; notes: GameNoteType[]; sortable: boolean; canChange: (note: GameNoteType) => boolean }) {
  const [reorder] = useReorderGameNotesMutation();
  const [dragged, setDragged] = useState<string | null>(null);
  const [target, setTarget] = useState<{ id: string; after: boolean } | null>(null);
  const slots = useRef(new Map<string, HTMLDivElement>());
  const ids = notes.map((note) => String(note.id));
  const canSort = sortable && notes.length > 1;

  const save = async (next: string[]) => {
    if (next.join() === ids.join()) return;
    const ok = await reorder({ gameName: game, ids: next }).unwrap().then(() => true, () => false);
    if (!ok) showToast(t("orderFailed"), "error");
  };

  /** Takes `id` out of the list and puts it back before or after `anchor`. */
  const moved = (id: string, anchor: string, after: boolean) => {
    const rest = ids.filter((other) => other !== id);
    rest.splice(rest.indexOf(anchor) + (after ? 1 : 0), 0, id);
    return rest;
  };

  const end = () => {
    setDragged(null);
    setTarget(null);
  };
  const onDragStart = (event: DragEvent, id: string) => {
    event.dataTransfer.effectAllowed = "move";
    // Firefox starts a drag only when some data is attached.
    event.dataTransfer.setData("text/plain", id);
    const slot = slots.current.get(id);
    if (slot) event.dataTransfer.setDragImage(slot, 12, 12);
    setDragged(id);
  };
  const onDragOver = (event: DragEvent<HTMLDivElement>, id: string) => {
    if (!dragged) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
    const box = event.currentTarget.getBoundingClientRect();
    const after = event.clientY > box.top + box.height / 2;
    if (id === dragged) setTarget(null);
    else if (target?.id !== id || target.after !== after) setTarget({ id, after });
  };
  const onDrop = (event: DragEvent) => {
    event.preventDefault();
    if (dragged && target) void save(moved(dragged, target.id, target.after));
    end();
  };
  const onKeyDown = (event: KeyboardEvent, id: string) => {
    const step = event.key === "ArrowUp" ? -1 : event.key === "ArrowDown" ? 1 : 0;
    const to = ids.indexOf(id) + step;
    if (!step || to < 0 || to >= ids.length) return;
    event.preventDefault();
    void save(moved(id, ids[to], step > 0));
  };

  return (
    <>
      {notes.map((note) => {
        const id = String(note.id);
        const mark = target?.id === id ? (target.after ? "tip-slot--after" : "tip-slot--before") : "";
        return (
          <div
            className={`tip-slot ${mark} ${dragged === id ? "tip-slot--dragged" : ""}`}
            key={id}
            ref={(el) => void (el ? slots.current.set(id, el) : slots.current.delete(id))}
            onDragOver={canSort ? (event) => onDragOver(event, id) : undefined}
            onDrop={canSort ? onDrop : undefined}
          >
            <Tip
              note={note}
              canChange={canChange(note)}
              handle={canSort && (
                // Not a <button>: Firefox does not start a drag from one.
                <span className="icon-btn icon-btn--bare icon-btn--sm tip-handle" role="button" tabIndex={0} draggable aria-label={t("moveTip")} title={t("moveTip")} onDragStart={(event) => onDragStart(event, id)} onDragEnd={end} onKeyDown={(event) => onKeyDown(event, id)}>
                  <GripVertical aria-hidden />
                </span>
              )}
            />
          </div>
        );
      })}
    </>
  );
}
