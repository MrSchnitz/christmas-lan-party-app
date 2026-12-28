import { useEffect, useState } from "react";
import { Bell, BellFill, BellSlash } from "react-bootstrap-icons";
import {
  askOnFirstInteraction,
  notificationsOff,
  notificationState,
  requestBrowserNotificationPermission,
  sendBrowserNotification,
  setNotificationsOff,
} from "../utils/browserNotifications";
import { t } from "../i18n";
import { showToast } from "./toast";

/**
 * Header button for system notifications about memos, so one is noticed even when the page is in
 * the background. They are on unless someone turns them off here: the browser's question comes by
 * itself with the first click on the page, and the bell switches them off and on again.
 * Hidden where the browser cannot do it (plain http, some phones).
 */
export default function NotifyButton() {
  const [state, setState] = useState(notificationState);
  const [off, setOff] = useState(notificationsOff);

  useEffect(
    () =>
      askOnFirstInteraction((next) => {
        setState(next);
        if (next === "granted") showToast(t("notifAutoOn"), "ok");
      }),
    [],
  );

  if (state === "unavailable") return null;
  const on = state === "granted" && !off;
  const label = state === "denied" ? t("notifBlocked") : on ? t("notifTurnOff") : t("notifEnable");

  const switchOff = (value: boolean) => {
    setNotificationsOff(value);
    setOff(value);
  };

  const click = async () => {
    if (state === "denied") {
      showToast(t("notifBlocked"), "error");
    } else if (on) {
      switchOff(true);
      showToast(t("notifOff"), "ok");
    } else if (state === "granted") {
      switchOff(false);
      showToast(t("notifOn"), "ok");
    } else {
      switchOff(false);
      const next = await requestBrowserNotificationPermission();
      setState(next);
      if (next === "granted") sendBrowserNotification(t("notifTitle"), t("notifOn"), true);
      else if (next === "denied") showToast(t("notifBlocked"), "error");
    }
  };

  return (
    <button type="button" className="pill pill--icon notify-button" aria-label={label} title={label} aria-pressed={on} onClick={click}>
      {state === "denied" ? <BellSlash aria-hidden /> : on ? <BellFill aria-hidden /> : <Bell aria-hidden />}
    </button>
  );
}
