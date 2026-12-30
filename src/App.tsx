import { useEffect } from "react";
import { useAppDispatch, useAppSelector } from "./store/reduxHooks";
import SocketAPI, { selectTheme } from "./services/SocketAPI";
import { forgetAdmin, getAdminMode, pageTitle, takeAdoptedName } from "./utils/helpers";
import { getAuthStatus } from "./services/auth";
import { lang, t } from "./i18n";
import { showToast, ToastHost } from "./ui/toast";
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
  }, [dispatch]);

  // After the server put this browser on the account its device already has, say so once.
  useEffect(() => {
    const name = takeAdoptedName();
    if (name) showToast(t("adoptedIdentity", { name }));
  }, []);

  // An admin cookie the server does not accept (the password changed, or it was set by hand) is dropped,
  // so the page does not show admin controls that would do nothing.
  useEffect(() => {
    if (!getAdminMode()) return;
    getAuthStatus().then((status) => {
      if (status && !status.admin) {
        forgetAdmin();
        window.location.reload();
      }
    });
  }, []);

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
