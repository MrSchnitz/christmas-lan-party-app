import { FormEvent, useEffect, useState } from "react";
import { ArrowLeft, BoxArrowInRight } from "react-bootstrap-icons";
import { adminLogin, AuthStatus, getAuthStatus } from "../services/auth";
import { t } from "../i18n";

/**
 * What someone who is not the admin sees on the admin page. When the server has an admin password,
 * this is where it is entered, once per browser. Otherwise only a note that the page is for admins.
 */
export default function AdminLogin() {
  const [status, setStatus] = useState<AuthStatus | null | undefined>(undefined);
  const [password, setPassword] = useState("");
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    getAuthStatus().then(setStatus);
  }, []);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!password || busy) return;
    setBusy(true);
    setProblem("");
    const result = await adminLogin(password);
    // The page is loaded again so that its live connection starts out as the admin's.
    if (result === "ok") return window.location.reload();
    setBusy(false);
    setPassword("");
    setProblem(result === "wrong" ? t("adminWrongPassword") : result === "wait" ? t("adminTooManyTries") : t("adminLoginFailed"));
  };

  const back = <a className="btn" href="/"><ArrowLeft aria-hidden />{t("backToPage")}</a>;
  return (
    <div className="backdrop" style={{ background: "none" }}>
      {status?.password ? (
        <form className="modal" onSubmit={submit}>
          <div className="modal__title">{t("adminLoginTitle")}</div>
          <label className="stack" style={{ gap: 6 }}>
            <span className="label">{t("adminPassword")}</span>
            <input className="input" style={{ height: 40 }} type="password" name="password" autoComplete="current-password" autoFocus value={password} onChange={(e) => setPassword(e.target.value)} />
          </label>
          {problem && <p role="alert" style={{ margin: 0, fontSize: 13, color: "var(--danger)" }}>{problem}</p>}
          <div className="row" style={{ justifyContent: "space-between" }}>
            {back}
            <button type="submit" className="btn btn--primary" disabled={!password || busy}><BoxArrowInRight aria-hidden />{t("adminSignIn")}</button>
          </div>
        </form>
      ) : (
        <div className="modal">
          <div className="modal__title">{t("adminsOnly")}</div>
          {status !== undefined && <p className="muted">{t("adminsOnlyText")}</p>}
          {back}
        </div>
      )}
    </div>
  );
}
