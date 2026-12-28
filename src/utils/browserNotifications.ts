/** Browsers offer notifications only on HTTPS or localhost. */
export const notificationsAvailable = () => "Notification" in window && window.isSecureContext;

export type NotificationState = "unavailable" | "default" | "granted" | "denied";

export const notificationState = (): NotificationState => (notificationsAvailable() ? Notification.permission : "unavailable");

/** Asks the browser for permission. Must be called from a click: Safari and Firefox ignore it otherwise. */
export async function requestBrowserNotificationPermission(): Promise<NotificationState> {
  if (!notificationsAvailable()) return "unavailable";
  try {
    return await Notification.requestPermission();
  } catch {
    return notificationState();
  }
}

/** Shows a system notification. `always` shows it even while the page is in front (used for the test one). */
export function sendBrowserNotification(title: string, text: string, always = false) {
  if (notificationState() !== "granted") return;
  // While the person is looking at the page, the popup there is enough.
  if (!always && document.visibilityState === "visible" && document.hasFocus()) return;
  try {
    const notification = new Notification(title, { body: text, icon: "/favicon.ico" });
    notification.onclick = () => {
      window.focus();
      notification.close();
    };
  } catch {
    /* Some mobile browsers have the API but refuse this way of using it. */
  }
}
