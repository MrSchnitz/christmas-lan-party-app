export function requestBrowserNotificationPermission() {
    if (("Notification" in window)) {
        if (Notification.permission !== "granted") {
            Notification.requestPermission()
        }
    }
}

export function sendBrowserNotification(title: string, text: string) {
    if ("Notification" in window && Notification.permission === "granted") {
        new Notification(title, {body: text})
    }
}