import { useEffect, useState } from "react";
import { ArrowLeft, CloudArrowDown, CloudArrowDownFill, Files, Lightbulb, PlusLg, Trash } from "react-bootstrap-icons";
import { LibraryGame } from "../models/types";
import { downloadUrl, useAddGameNoteMutation, useDeleteGameNoteMutation, useDeletePathMutation, useGetGameNotesQuery, useGetLibraryQuery } from "../services/gamesAPI";
import { formatSize, gameTitle } from "../utils/helpers";
import { ConfirmButton, Cover, FileIcon, flattenTree, TipText } from "../ui/common";
import { showToast } from "../ui/toast";
import UploadBox from "../ui/UploadBox";
import EmptyGames from "./EmptyGames";
import { useAppSelector } from "../store/reduxHooks";
import { selectCanUpload } from "../services/SocketAPI";
import { t, tn } from "../i18n";


function AddTip({ game, onAddTip }: { game: string; onAddTip: (then: () => void) => void }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [addNote, { isLoading }] = useAddGameNoteMutation();
  const save = async () => {
    if (!text.trim()) return;
    try {
      await addNote({ gameName: game, content: text.trim() }).unwrap();
      setText("");
      setOpen(false);
      showToast(t("tipAdded"));
    } catch {
      showToast(t("tipFailed"), "error");
    }
  };
  if (!open) return <button type="button" className="btn btn--sm" onClick={() => onAddTip(() => setOpen(true))}><PlusLg aria-hidden />{t("addTip")}</button>;
  return (
    <div className="stack">
      <textarea className="textarea" rows={3} placeholder={t("newTipPh")} value={text} autoFocus onChange={(e) => setText(e.target.value)} />
      <div className="row" style={{ justifyContent: "flex-end" }}>
        <button type="button" className="btn btn--sm" onClick={() => setOpen(false)}>{t("cancel")}</button>
        <button type="button" className="btn btn--primary btn--sm" disabled={isLoading || !text.trim()} onClick={save}>{t("saveTip")}</button>
      </div>
    </div>
  );
}

export default function Games({ onAddTip }: { onAddTip: (then: () => void) => void }) {
  const { data: games = [], isLoading, isError } = useGetLibraryQuery();
  const [deletePath] = useDeletePathMutation();
  const [deleteNote] = useDeleteGameNoteMutation();
  const removeFile = async (path: string) => {
    const ok = await deletePath(path).unwrap().catch(() => false);
    showToast(ok ? t("fileDeleted") : t("deleteFailed"), ok ? "ok" : "error");
  };
  const removeTip = async (id: string) => {
    const ok = await deleteNote(String(id)).unwrap().then(() => true, () => false);
    showToast(ok ? t("tipDeleted") : t("deleteFailed"), ok ? "ok" : "error");
  };
  const { data: notes = [] } = useGetGameNotesQuery();
  const canUpload = useAppSelector(selectCanUpload);
  const [selected, setSelected] = useState<string | null>(null);
  const detail = games.find((g) => g.name === selected) ?? null;
  const tipsOf = (game: LibraryGame) => notes.filter((n) => n.gameName === game.name);

  useEffect(() => {
    if (!detail) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !document.querySelector(".backdrop") && setSelected(null);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [detail]);

  const open = (name: string) => {
    setSelected(name);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const meta = (game: LibraryGame) => (
    <>
      <span><Files aria-hidden />{tn("files", game.fileCount)}</span>
      <span><Lightbulb aria-hidden />{tn("tips", tipsOf(game).length)}</span>
    </>
  );

  return (
    <section className="stack" style={{ gap: 14 }}>
      {/* In the detail view the heading and the game switcher stay pinned under the memos while the detail scrolls. */}
      <div className={`games-bar ${detail ? "games-bar--sticky" : ""}`}>
        <div className="section-head">
          <h2>{t("games")}</h2>
          {games.length > 0 && <span>{tn("games", games.length)} · {formatSize(games.reduce((sum, g) => sum + g.size, 0))} {t("total")}</span>}
        </div>
        {detail && (
          <div className="strip">
            <button type="button" className="btn" style={{ height: 44 }} onClick={() => setSelected(null)}><ArrowLeft aria-hidden />{t("allGames")}</button>
            <div className="strip__games">
              {games.map((game) => (
                <button type="button" className="strip__game" key={game.name} aria-current={game.name === detail.name} title={gameTitle(game.name)} onClick={() => open(game.name)}>
                  <Cover game={game} /><span className="ellipsis">{gameTitle(game.name)}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {isLoading && <div className="empty">{t("loadingGames")}</div>}
      {isError && <div className="empty">{t("gamesFailed")}</div>}
      {!isLoading && !isError && games.length === 0 && <EmptyGames />}

      {!detail && (
        <div className="games">
          {games.map((game) => (
            <button type="button" className="game" key={game.name} onClick={() => open(game.name)}>
              <div className="game__art">
                <Cover game={game} />
                <span className="game__size">{formatSize(game.size)}</span>
                <h3 className="game__title">{gameTitle(game.name)}</h3>
              </div>
              <div className="game__meta">{meta(game)}</div>
            </button>
          ))}
        </div>
      )}

      {detail && (
        <>
          <article className="detail" key={detail.name}>
            <div className="hero">
              {detail.cover && <span className="hero__backdrop" aria-hidden style={{ backgroundImage: `url("${detail.cover}")` }} />}
              <Cover game={detail} />
              <div className="hero__body">
                <div style={{ minWidth: 0 }}>
                  <h3 className="hero__title">{gameTitle(detail.name)}</h3>
                  <div className="hero__meta"><span className="mono">{formatSize(detail.size)}</span>{meta(detail)}</div>
                </div>
                {detail.fileCount > 0 && (
                  <a className="btn btn--primary" style={{ height: 40, padding: "0 16px" }} href={downloadUrl(`/${detail.name}`)} download>
                    <CloudArrowDownFill aria-hidden />{t("downloadAll")}
                  </a>
                )}
              </div>
            </div>
            <div className="detail__cols">
              <div className="stack" style={{ gap: 4 }}>
                <div className="label" style={{ marginBottom: 4 }}>{t("files")}</div>
                {flattenTree(detail.files).map(({ node, depth }) => (
                  <div className="file-row" key={node.path} style={{ marginLeft: depth * 18 }}>
                    <a className="file" href={downloadUrl(node.path)} download title={node.dir ? t("downloadZip") : t("download")}>
                      <span className="file__name"><FileIcon node={node} /><span className="ellipsis">{node.name}</span></span>
                      <span className="file__side">{formatSize(node.size)}<CloudArrowDown aria-hidden style={{ fontSize: 14 }} /></span>
                    </a>
                    {/* People can take back what they uploaded themselves. */}
                    {node.mine && (
                      <ConfirmButton className="icon-btn icon-btn--bare icon-btn--danger icon-btn--sm" confirmLabel="?" onConfirm={() => removeFile(node.path)}>
                        <Trash aria-label={t("deleteFileNamed", { name: node.name })} />
                      </ConfirmButton>
                    )}
                  </div>
                ))}
                {detail.files.length === 0 && <div className="muted" style={{ fontSize: 13 }}>{t("noFilesYet")}</div>}
                {canUpload && <UploadBox key={detail.name} game={detail} />}
              </div>
              <div className="stack">
                <div className="label">{t("tipsAndTricks")}</div>
                {tipsOf(detail).map((note) => (
                  <div className={`tip ${note.mine ? "tip--row" : ""}`} key={note.id}>
                    <div style={{ minWidth: 0 }}><TipText>{note.content}</TipText></div>
                    {note.mine && (
                      <ConfirmButton className="icon-btn icon-btn--bare icon-btn--danger icon-btn--sm" confirmLabel="?" onConfirm={() => removeTip(note.id)}>
                        <Trash aria-label={t("deleteTip")} />
                      </ConfirmButton>
                    )}
                  </div>
                ))}
                <AddTip game={detail.name} onAddTip={onAddTip} />
              </div>
            </div>
          </article>
        </>
      )}
    </section>
  );
}
