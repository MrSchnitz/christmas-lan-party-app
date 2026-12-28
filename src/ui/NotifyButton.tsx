import { useState } from "react";
import { Bell, BellFill, BellSlash } from "react-bootstrap-icons";
import { notificationState, requestBrowserNotificationPermission, sendBrowserNotification } from "../utils/browserNotifications";
import { t } from "../i18n";
import { showToast } from "./toast";

/**
 * Header button that turns on system notifications for memos, so one is noticed even when the page
 * is in the background. Hidden where the browser cannot do it (plain http, some phones).
 */
export default function NotifyButton() {
  const [state, setState] = useState(notificationState);
  if (state === "unavailable") return null;
  const label = state === "granted" ? t("notifOn") : state === "denied" ? t("notifBlocked") : t("notifEnable");
  const click = async () => {
    if (state === "default") {
      const next = await requestBrowserNotificationPermission();
      setState(next);
      if (next === "granted") sendBrowserNotification(t("notifTitle"), t("notifOn"), true);
      else if (next === "denied") showToast(t("notifBlocked"), "error");
    } else {
      showToast(label, state === "denied" ? "error" : "ok");
    }
  };
  return (
    <button type="button" className="pill pill--icon" aria-label={label} title={label} aria-pressed={state === "granted"} onClick={click}>
      {state === "granted" ? <BellFill aria-hidden /> : state === "denied" ? <BellSlash aria-hidden /> : <Bell aria-hidden />}
    </button>
  );
}
