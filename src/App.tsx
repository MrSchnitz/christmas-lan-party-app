import { useEffect } from "react";
import { useAppDispatch, useAppSelector } from "./store/reduxHooks";
import SocketAPI, { selectTheme } from "./services/SocketAPI";
import { pageTitle } from "./utils/helpers";
import { lang } from "./i18n";
import { requestBrowserNotificationPermission } from "./utils/browserNotifications";
import { ToastHost } from "./ui/toast";
import PlayerPage from "./player/PlayerPage";
import AdminPage from "./admin/AdminPage";

export default function App() {
  const dispatch = useAppDispatch();
  const theme = useAppSelector(selectTheme);
  const path = window.location.pathname.replace(/\/+$/, "");
  const isAdminPage = path === "/admin";
  // Any other address is not a page of this app: show the home page and put its address in the bar.
  if (path !== "" && !isAdminPage) window.history.replaceState(null, "", "/");

  useEffect(() => {
    dispatch(SocketAPI.connect());
    requestBrowserNotificationPermission();
  }, [dispatch]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.lang = lang;
    document.title = pageTitle(theme) + (isAdminPage ? " — Admin" : "");
  }, [theme, isAdminPage]);

  return (
    <>
      {isAdminPage ? <AdminPage /> : <PlayerPage />}
      <ToastHost />
    </>
  );
}
