import { useState } from "react";
import { FileEarmarkArrowUp, FolderPlus } from "react-bootstrap-icons";
import { LibraryGame } from "../models/types";
import { gamesApi, uploadToFolder, useCreateFolderMutation } from "../services/gamesAPI";
import { useAppDispatch } from "../store/reduxHooks";
import { flattenTree } from "./common";
import { showToast } from "./toast";
import { t } from "../i18n";

/** A plain folder or game name the server accepts. */
export const validName = (name: string) => !!name && !/[\\/]/.test(name) && !/^[._]/.test(name);

const refused = (e: any) => e?.status === 403 || e?.message === "403";

/** Upload files and create folders inside one game. Shown to admins and to people allowed to upload. */
export default function UploadBox({ game }: { game: LibraryGame }) {
  const dispatch = useAppDispatch();
  const [createFolder] = useCreateFolderMutation();
  const root = `/${game.name}`;
  const [target, setTarget] = useState(root);
  const [folder, setFolder] = useState("");
  const [upload, setUpload] = useState<{ name: string; percent: number } | null>(null);
  const [over, setOver] = useState(false);
  const folders = [{ path: root, label: t("gameRoot") }, ...flattenTree(game.files).filter((r) => r.node.dir).map((r) => ({ path: r.node.path, label: r.node.path.slice(root.length + 1) }))];
  // If the chosen folder was removed meanwhile, fall back to the game's root.
  const current = folders.some((f) => f.path === target) ? target : root;

  const uploadFiles = async (files: FileList | null) => {
    let done = 0;
    for (const file of Array.from(files ?? [])) {
      try {
        setUpload({ name: file.name, percent: 0 });
        await uploadToFolder(current, file, (percent) => setUpload({ name: file.name, percent }));
        done++;
      } catch (e) {
        showToast(refused(e) ? t("noUploadRight") : t("uploadFailed", { name: file.name }), "error");
      }
    }
    setUpload(null);
    if (done) {
      dispatch(gamesApi.util.invalidateTags(["Library"]));
      showToast(done === 1 ? t("fileUploaded") : t("filesUploaded", { n: done }));
    }
  };
  const addFolder = async () => {
    const name = folder.trim();
    if (!validName(name)) return;
    try {
      await createFolder(`${current}/${name}`).unwrap();
      setFolder("");
    } catch (e) {
      showToast(refused(e) ? t("noFolderRight") : t("folderFailed"), "error");
    }
  };

  return (
    <div className="stack" style={{ gap: 6, marginTop: 8 }}>
      <label className="stack" style={{ gap: 4, fontSize: 12 }}>
        <span className="muted">{t("whereToUpload")}</span>
        <select className="input" style={{ height: 32 }} value={current} onChange={(e) => setTarget(e.target.value)}>
          {folders.map((f) => <option key={f.path} value={f.path} style={{ color: "#000" }}>{f.label}</option>)}
        </select>
      </label>
      <div className="row" style={{ gap: 6 }}>
        <input className="input" style={{ height: 32 }} placeholder={t("folderName")} aria-label={t("newFolderName")} value={folder} onChange={(e) => setFolder(e.target.value)} onKeyDown={(e) => e.key === "Enter" && addFolder()} />
        <button type="button" className="btn btn--sm" style={{ height: 32 }} disabled={!validName(folder.trim())} onClick={addFolder}><FolderPlus aria-hidden />{t("folder")}</button>
      </div>
      <label
        className={`dropzone ${over ? "dropzone--over" : ""}`}
        onDragOver={(e) => (e.preventDefault(), setOver(true))}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => (e.preventDefault(), setOver(false), uploadFiles(e.dataTransfer.files))}
      >
        <input type="file" multiple hidden onChange={(e) => (uploadFiles(e.target.files), (e.target.value = ""))} />
        <FileEarmarkArrowUp aria-hidden />{upload ? t("uploading", { name: upload.name, percent: upload.percent }) : t("dropFiles")}
      </label>
      {upload && <div className="progress"><div style={{ width: `${upload.percent}%` }} /></div>}
    </div>
  );
}
