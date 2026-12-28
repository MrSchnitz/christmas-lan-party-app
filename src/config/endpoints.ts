// Everything is served from the same origin now — API and sockets
// live on the same host and port as the page itself.
export const SERVER_API = "";
export const SERVER_SOCKET = "";

export interface SocketNamespacesInterface {
  chat: string;
  pool: string;
}

export const SocketNamespaces: SocketNamespacesInterface = {
  chat: "/chat",
  pool: "/pool",
};
