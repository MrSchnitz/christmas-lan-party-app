import { Sliders } from "react-bootstrap-icons";
import { getAdminMode } from "../utils/helpers";
import { t } from "../i18n";
import emptyGif from "../assets/empty-games.gif";

/**
 * Shown when the games folder has nothing in it: the "confused, looking around" GIF standing in an
 * empty room while a tumbleweed rolls by. The GIF is bundled with the app, so it works without internet;
 * to change the picture, replace src/assets/empty-games.gif.
 */
export default function EmptyGames() {
  return (
    <div className="nogames">
      <div className="nogames__stage" aria-hidden>
        <img className="nogames__gif" src={emptyGif} alt="" />
        <svg className="nogames__weed" viewBox="0 0 40 40" width="34" height="34">
          <g fill="none" stroke="var(--gold)" strokeWidth="1.6" strokeLinecap="round" opacity=".75">
            <circle cx="20" cy="20" r="15" />
            <path d="M8 14c8 6 16 6 24 0M7 24c9-7 17-7 26 0M14 7c-2 9 0 18 6 26M26 7c2 9 0 18-6 26M10 30c6-10 14-14 22-12" />
          </g>
        </svg>
      </div>
      <div className="nogames__title">{t("emptyGamesTitle")}</div>
      <p className="muted">{t("emptyGamesText")}</p>
      {getAdminMode() && <a className="btn btn--primary" href="/admin"><Sliders aria-hidden />{t("emptyGamesAdmin")}</a>}
    </div>
  );
}
