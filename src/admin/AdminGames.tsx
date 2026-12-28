import { useRef, useState } from "react";
import { FolderPlus, PlusLg, Trash } from "react-bootstrap-icons";
import { LibraryGame } from "../models/types";
import { gamesApi, uploadCover, useAddGameNoteMutation, useCreateFolderMutation, useDeleteGameNoteMutation, useDeletePathMutation, useGetGameNotesQuery, useGetLibraryQuery, useRenameGameMutation } from "../services/gamesAPI";
import { useAppDispatch } from "../store/reduxHooks";
import { formatSize } from "../utils/helpers";
import { ConfirmButton, Cover, FileIcon, flattenTree, TipText } from "../ui/common";
import { showToast } from "../ui/toast";
import UploadBox, { validName } from "../ui/UploadBox";
import { t, tn } from "../i18n";


function Editor({ game, onRenamed, onDeleted }: { game: LibraryGame; onRenamed: (name: string) => void; onDeleted: () => void }) {
  const dispatch = useAppDispatch();
  const { data: notes = [] } = useGetGameNotesQuery();
  const [renameGame] = useRenameGameMutation();
  const [deletePath] = useDeletePathMutation();
  const [createFolder] = useCreateFolderMutation();
  const [addNote] = useAddGameNoteMutation();
  const [deleteNote] = useDeleteGameNoteMutation();
  const [title, setTitle] = useState(game.name);
  const [tip, setTip] = useState("");
  const [over, setOver] = useState(false);
  const coverInput = useRef<HTMLInputElement>(null);
  const tips = notes.filter((n) => n.gameName === game.name);
  const rows = flattenTree(game.files);
  const refresh = () => dispatch(gamesApi.util.invalidateTags(["Library"]));

  const rename = async () => {
    const to = title.trim();
    if (to === game.name) return;
    if (!validName(to)) return (setTitle(game.name), showToast(t("nameInvalid"), "error"));
    try {
      await renameGame({ from: game.name, to }).unwrap();
      onRenamed(to);
      showToast(t("gameRenamed"));
    } catch (e: any) {
      setTitle(game.name);
      showToast(e?.status === 409 ? t("gameExists") : t("renameFailed"), "error");
    }
  };
  const setCover = async (file?: File | null) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) return showToast(t("coverMustBeImage"), "error");
    try {
      await uploadCover(game.name, file);
      refresh();
      showToast(t("coverUploaded"));
    } catch {
      showToast(t("coverFailed"), "error");
    }
  };
  const saveTip = async () => {
    if (!tip.trim()) return;
    await addNote({ gameName: game.name, content: tip.trim() });
    setTip("");
  };
  return (
    <div className="card stack" style={{ gap: 16 }}>
      <div className="row wrap" style={{ gap: 12 }}>
        <button type="button" className={`cover-drop ${over ? "cover-drop--over" : ""}`} aria-label={t("changeCover")} title={t("coverHint")} onClick={() => coverInput.current?.click()} onDragOver={(e) => (e.preventDefault(), setOver(true))} onDragLeave={() => setOver(false)} onDrop={(e) => (e.preventDefault(), setOver(false), setCover(e.dataTransfer.files[0]))}>
          <Cover game={game} />
        </button>
        <input ref={coverInput} type="file" accept="image/*" hidden onChange={(e) => (setCover(e.target.files?.[0]), (e.target.value = ""))} />
        <div style={{ flex: "1 1 220px", minWidth: 0 }}>
          <input className="input input--ghost title-input" aria-label={t("gameName")} value={title} onChange={(e) => setTitle(e.target.value)} onBlur={rename} onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()} />
          <div className="muted" style={{ fontSize: 12, paddingLeft: 10 }}>{t("gameNameHelp")}</div>
        </div>
        <span className="push"><ConfirmButton confirmLabel={t("deleteWithFiles")} onConfirm={async () => (await deletePath(`/${game.name}`), onDeleted(), showToast(t("gameDeleted")))}><Trash aria-hidden />{t("deleteGame")}</ConfirmButton></span>
      </div>

      <div className="detail__cols" style={{ padding: 0 }}>
        <div className="stack" style={{ gap: 4 }}>
          <div className="label" style={{ marginBottom: 4 }}>{t("files")} · {formatSize(game.size)}</div>
          {rows.map(({ node, depth }) => (
            <div className="file" key={node.path} style={{ marginLeft: depth * 18 }}>
              <span className="file__name"><FileIcon node={node} /><span className="ellipsis" title={node.name}>{node.name}</span></span>
              <span className="file__side">
                {formatSize(node.size)}
                <ConfirmButton className="icon-btn icon-btn--bare icon-btn--danger icon-btn--sm" confirmLabel="?" onConfirm={() => deletePath(node.path)}><Trash aria-label={`Smazat ${node.name}`} /></ConfirmButton>
              </span>
            </div>
          ))}
          {rows.length === 0 && <div className="muted" style={{ fontSize: 13 }}>{t("noFilesYet")}</div>}
          <UploadBox game={game} />
        </div>

        <div className="stack">
          <div className="label">{t("tipsAndTricks")}</div>
          {tips.map((note) => (
            <div className="tip tip--row" key={note.id}>
              <div style={{ minWidth: 0 }}><TipText>{note.content}</TipText></div>
              <button type="button" className="icon-btn icon-btn--bare icon-btn--danger icon-btn--sm" aria-label={t("deleteTip")} title={t("delete")} onClick={() => deleteNote(String(note.id))}><Trash aria-hidden /></button>
            </div>
          ))}
          <textarea className="textarea" rows={2} style={{ fontSize: 13 }} placeholder={t("newTipPh")} aria-label={t("newTip")} value={tip} onChange={(e) => setTip(e.target.value)} />
          <button type="button" className="btn btn--sm" style={{ height: 32 }} disabled={!tip.trim()} onClick={saveTip}><PlusLg aria-hidden />{t("addTip")}</button>
        </div>
      </div>
    </div>
  );
}

export default function AdminGames() {
  const { data: games = [], isLoading } = useGetLibraryQuery();
  const { data: notes = [] } = useGetGameNotesQuery();
  const [createFolder] = useCreateFolderMutation();
  const [selected, setSelected] = useState<string | null>(null);
  const [newGame, setNewGame] = useState("");
  const game = games.find((g) => g.name === selected) ?? games[0];

  const addGame = async () => {
    const name = newGame.trim();
    if (!name) return;
    if (!validName(name)) return showToast(t("nameInvalid"), "error");
    if (games.some((g) => g.name.toLowerCase() === name.toLowerCase())) return showToast(t("gameExists"), "error");
    await createFolder(`/${name}`);
    setNewGame("");
    setSelected(name);
    showToast(t("gameAdded"));
  };

  return (
    <div className="section">
      <div className="row wrap" style={{ alignItems: "flex-end", gap: 16 }}>
        <div>
          <h2 className="section__title">{t("games")}</h2>
          <p className="section__intro">{tn("games", games.length)} · {formatSize(games.reduce((sum, g) => sum + g.size, 0))} · {t("gamesIntro")}</p>
        </div>
        <div className="row push wrap" style={{ gap: 6 }}>
          <input className="input" style={{ width: 220 }} placeholder={t("newGameName")} aria-label={t("newGameName")} value={newGame} onChange={(e) => setNewGame(e.target.value)} onKeyDown={(e) => e.key === "Enter" && addGame()} />
          <button type="button" className="btn btn--primary" disabled={!newGame.trim()} onClick={addGame}><FolderPlus aria-hidden />{t("addGame")}</button>
        </div>
      </div>
      {isLoading && <div className="empty">{t("loadingGames")}</div>}
      {!isLoading && games.length === 0 && <div className="empty">{t("noGamesAdmin")}</div>}
      {game && (
        <div className="split">
          <div className="stack" style={{ gap: 6 }}>
            {games.map((g) => (
              <button type="button" className="game-row" key={g.name} aria-current={g.name === game.name} onClick={() => setSelected(g.name)}>
                <Cover game={g} />
                <span style={{ minWidth: 0 }}>
                  <span className="ellipsis" style={{ display: "block", fontWeight: 700, fontSize: 13 }}>{g.name}</span>
                  <span className="muted" style={{ display: "block", fontSize: 11 }}>{formatSize(g.size)} · {tn("files", g.fileCount)} · {tn("tips", notes.filter((n) => n.gameName === g.name).length)}</span>
                </span>
              </button>
            ))}
          </div>
          <Editor key={game.name} game={game} onRenamed={setSelected} onDeleted={() => setSelected(null)} />
        </div>
      )}
    </div>
  );
}
