import { ReactNode, useState } from "react";
import { Pencil, Trash } from "react-bootstrap-icons";
import { GameNoteType } from "../models/types";
import { useDeleteGameNoteMutation, useUpdateGameNoteMutation } from "../services/gamesAPI";
import { ConfirmButton, TipText } from "./common";
import MarkdownEditor from "./MarkdownEditor";
import { showToast } from "./toast";
import { t } from "../i18n";

/**
 * One tip for a game. Whoever wrote it, and the admin, can edit and delete it;
 * the server checks the same thing, `canChange` only decides whether the buttons show.
 * `handle` is the grip the admin's list adds for changing the order.
 */
export default function Tip({ note, canChange, handle }: { note: GameNoteType; canChange: boolean; handle?: ReactNode }) {
  const [draft, setDraft] = useState<string | null>(null);
  const [updateNote, { isLoading }] = useUpdateGameNoteMutation();
  const [deleteNote] = useDeleteGameNoteMutation();

  const save = async () => {
    if (draft === null || !draft.trim()) return;
    const ok = await updateNote({ noteId: String(note.id), content: draft.trim() }).unwrap().then(() => true, () => false);
    showToast(ok ? t("tipUpdated") : t("tipFailed"), ok ? "ok" : "error");
    if (ok) setDraft(null);
  };
  const remove = async () => {
    const ok = await deleteNote(String(note.id)).unwrap().then(() => true, () => false);
    showToast(ok ? t("tipDeleted") : t("deleteFailed"), ok ? "ok" : "error");
  };

  if (draft !== null) {
    return (
      <div className="stack" style={{ gap: 6 }}>
        <MarkdownEditor value={draft} onChange={setDraft} rows={3} fontSize={13} autoFocus ariaLabel={t("editTip")} />
        <div className="row" style={{ justifyContent: "flex-end" }}>
          <button type="button" className="btn btn--sm" onClick={() => setDraft(null)}>{t("cancel")}</button>
          <button type="button" className="btn btn--primary btn--sm" disabled={isLoading || !draft.trim()} onClick={save}>{t("saveTip")}</button>
        </div>
      </div>
    );
  }
  return (
    <div className={`tip ${canChange || handle ? "tip--row" : ""}`}>
      <div style={{ minWidth: 0 }}><TipText>{note.content}</TipText></div>
      {(canChange || handle) && (
        <div className="row" style={{ gap: 2 }}>
          {handle}
          {canChange && <button type="button" className="icon-btn icon-btn--bare icon-btn--sm" aria-label={t("editTip")} title={t("editTip")} onClick={() => setDraft(note.content)}><Pencil aria-hidden /></button>}
          {canChange && <ConfirmButton className="icon-btn icon-btn--bare icon-btn--danger icon-btn--sm" confirmLabel="?" onConfirm={remove}><Trash aria-label={t("deleteTip")} /></ConfirmButton>}
        </div>
      )}
    </div>
  );
}
