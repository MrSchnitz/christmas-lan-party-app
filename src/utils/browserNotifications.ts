/** Browsers offer notifications only on HTTPS or localhost. */
export const notificationsAvailable = () => "Notification" in window && window.isSecureContext;

export type NotificationState = "unavailable" | "default" | "granted" | "denied";

export const notificationState = (): NotificationState => (notificationsAvailable() ? Notification.permission : "unavailable");

// What this browser remembers: that the person switched notifications off with the bell,
// and that the browser's question was already put to them once.
const OFF_KEY = "notifOff";
const ASKED_KEY = "notifAsked";

function remembered(key: string) {
  try {
    return localStorage.getItem(key) === "1";
  } catch {
    return false;
  }
}

function remember(key: string, on: boolean) {
  try {
    if (on) localStorage.setItem(key, "1");
    else localStorage.removeItem(key);
  } catch {
    /* Private windows may refuse storage; the choice then lasts until the page is closed. */
  }
}

/** True when the person switched notifications off with the bell. */
export const notificationsOff = () => remembered(OFF_KEY);
export const setNotificationsOff = (off: boolean) => remember(OFF_KEY, off);

/** Asks the browser for permission. Must be called from a click: Safari and Firefox ignore it otherwise. */
export async function requestBrowserNotificationPermission(): Promise<NotificationState> {
  if (!notificationsAvailable()) return "unavailable";
  remember(ASKED_KEY, true);
  try {
    return await Notification.requestPermission();
  } catch {
    return notificationState();
  }
}

/**
 * Notifications are on unless someone turns them off, but a browser only allows them after its own
 * question, and Safari and Firefox only show that question in answer to a click or a key press.
 * So the question comes with the person's first click or key press on the page, once per browser.
 * Clicks on `skip` (the bell, which asks by itself) are left alone. Returns a function that stops waiting.
 */
export function askOnFirstInteraction(onAnswer: (state: NotificationState) => void, skip = ".notify-button"): () => void {
  if (notificationState() !== "default" || notificationsOff() || remembered(ASKED_KEY)) return () => {};
  const stop = () => {
    window.removeEventListener("click", ask, true);
    window.removeEventListener("keydown", ask, true);
  };
  const ask = (event: Event) => {
    stop();
    if (event.target instanceof Element && event.target.closest(skip)) return;
    if (notificationState() !== "default" || notificationsOff() || remembered(ASKED_KEY)) return;
    void requestBrowserNotificationPermission().then(onAnswer);
  };
  window.addEventListener("click", ask, true);
  window.addEventListener("keydown", ask, true);
  return stop;
}

/** Shows a system notification. `always` shows it even while the page is in front (used for the test one). */
export function sendBrowserNotification(title: string, text: string, always = false) {
  if (notificationState() !== "granted" || notificationsOff()) return;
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
