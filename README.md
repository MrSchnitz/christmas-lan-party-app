# 🎄 Christmas LAN Party

The LAN party welcome page — games for download, chat, polls, and admin memos —
as a **single web app**: one codebase, one process, one port.

This is the unified rewrite of the former `christmas-lan-party-backend` (NestJS)
and `christmas-lan-party-frontend-vol-3` (Next.js) projects.

## Stack

- **Frontend** — React 18 + Vite, Redux Toolkit, plain CSS with design tokens (`src/`)
- **Backend** — Express + Socket.IO + better-sqlite3 (`server/`)
- In dev, Vite runs as Express middleware, so dev and prod are both a single
  process on a single port (dev gets HMR).

## Run

```bash
npm install
npm run dev        # dev with HMR → http://localhost:3000
```

Production:

```bash
npm run build      # builds the client into dist/client
npm start          # serves everything on one port
```

## Configuration (`.env`)

Copy `.env.example` to `.env` and adjust it; every setting is optional.

| Variable       | Default        | Meaning                                    |
| -------------- | -------------- | ------------------------------------------ |
| `PORT`         | `3000`         | Port for the whole app (UI, API, sockets)  |
| `GAMES_FOLDER` | `./games`      | Folder with downloadable games             |
| `DB_FILE`      | `./lan-party-db` | SQLite database file                     |
| `VITE_YEAR`    | —              | Year shown in the banner and page title    |
| `GIPHY_API_KEY` | —             | Key for the GIF search, see "GIFs" below   |
| `ADMIN_PASSWORD` | —            | Password for the admin page, see "Admin mode" below |
| `ONE_ACCOUNT_PER_DEVICE` | on  | `off` lets one device hold several accounts, see below |
| `HTTPS_CERT`   | —              | Certificate file (full chain). With `HTTPS_KEY`, switches HTTPS on |
| `HTTPS_KEY`    | —              | Private key file for the certificate       |
| `HTTPS_PORT`   | `443`          | Port for HTTPS; `PORT` then only redirects to it |
| `PUBLIC_HOST`  | —              | Name the certificate is for, e.g. `lan.example.com`; plain-HTTP visitors are sent there |

## Data

The SQLite schema is identical to what the old NestJS/TypeORM backend generated,
so the original `lan-party-db` file works as-is (it was copied into this project
with all chat history, polls, and game notes intact).

## Layout

```
server/
  index.ts          entry — Express + Socket.IO + Vite middleware (dev) / static (prod)
  db.ts             better-sqlite3 setup + schema
  sockets.ts        /chat and /pool namespaces (same events as the old gateways)
  gamesRouter.ts    /games REST API — browse, download (zips folders), upload, notes
  chatRepository.ts
  poolRepository.ts
  stateRepository.ts  pinned memos, servers list, theme, people, upload permissions
  partyRepository.ts  teams, seats, private messages, admin vote editing
src/
  player/           the player page
  admin/            the admin page
  services/         socket layer (Redux slice) and the games API
  ui/               shared pieces (modal, toast, avatar, file icons)
  i18n/             Czech and English interface texts
  styles/app.css    design tokens and all styling
```

## Games folder conventions

```
games/
  counter-strike-2/        one game = one top-level folder
    _cover/cover.jpg       the cover picture
    cs2-install.zip
    patch/
      patch-1.2.exe
```

- Each top-level folder in `GAMES_FOLDER` is a game card. Files lying directly
  in `GAMES_FOLDER` are not shown.
- The card's title is the folder name. A name with dashes and no spaces is
  tidied up: `counter-strike-2` is shown as "Counter Strike 2".
- A subfolder starting with `_` holds a single image used as the game cover.
  Setting a cover on the admin page creates `_cover/` for you.
- Names starting with `.` are not listed, and a game folder must not start
  with `.` or `_`.
- Subfolders inside a game are fine; the game's detail shows them as a tree.
- Rename a game on the admin page, not in Finder: tips are stored in the
  database under the folder name, and only the admin page carries them over.

Adding a game: copy its folder into `GAMES_FOLDER` on the server (best for big
games) and reload the page, or use the admin page (create folder, upload,
cover, rename, tips). Players the admin allows can upload from the player page.

Changing things: an admin can delete anything, edit any tip and put a game's
tips in order (drag a tip by its grip, or focus the grip and use the arrow keys). Other people
can delete the files they uploaded, and edit or delete the tips they wrote
themselves (the app remembers who added what, from this version on), but
nothing else.

Tips, poll descriptions and memos are written in Markdown. Their fields have a
small toolbar (bold, italics, code, link, lists, quote) and a preview.

Downloading a single file sends it straight from disk. Downloading a folder
sends it as a zip that is written on the fly, one file at a time, so its size
does not matter to the server's memory. The zip is not compressed, which keeps
it fast and lets the browser show how much is left.

## Pages

- `/` — the player page: pinned memos, servers, games (grid and detail view),
  and a side panel with chat and polls.
- `/admin` — the admin page: memos, games (files, covers, tips), servers,
  polls, chat moderation, the theme switch and "Hard refresh všem".

The look comes from `src/styles/app.css`. Colours are CSS variables switched by
`data-theme` on `<html>` (`christmas` or `casual`); the admin picks the theme and
the server remembers it. Fonts and icons are bundled, so nothing is loaded from
the internet except GIF search (GIPHY).

## Languages

The interface is in Czech and English. Everyone starts in Czech and can switch
with the CZ / EN control in the header; the choice is remembered in that
browser. All texts live in `src/i18n/cs.ts` and `src/i18n/en.ts` under the same
keys (`cs.ts` is the reference, and the type check fails if `en.ts` misses a
key). Use them through `t("key", { placeholders })` and, for counted things,
`tn("files", 3)`, which picks the right plural form for the language. To add a
language, add a file with the same keys and register it in `src/i18n/index.ts`.
Content people type (chat, memos, polls, tips, game and team names) is shown as
written and is not translated.

## HTTPS and notifications

Browsers allow system notifications and clipboard access only on HTTPS (or
`localhost`). On a plain `http://` LAN address the app still works, but the bell
button for memo notifications is hidden and "Kopírovat IP" may be refused.

To run the app on HTTPS in the local network you need a name you own and a
certificate for it. Nothing has to be reachable from the internet.

1. **DNS.** In your domain's DNS, add an `A` record for a subdomain (say
   `lan.example.com`) pointing to the server's LAN address, e.g. `192.168.0.10`.
   Reserve that address for the server in the router. Check from a device on
   the party Wi-Fi that the name resolves (`ping lan.example.com`); some
   routers block public names that point to private addresses.
2. **Certificate.** Get one from Let's Encrypt with the DNS challenge, which
   proves ownership through a DNS record instead of a reachable server:

   ```bash
   brew install certbot
   sudo certbot certonly --manual --preferred-challenges dns -d lan.example.com
   ```

   Certbot prints a `TXT` record to add under `_acme-challenge.lan`; add it,
   wait a minute, then continue. Copy the result into the project:

   ```bash
   mkdir -p certs
   sudo cp -L /etc/letsencrypt/live/lan.example.com/fullchain.pem certs/
   sudo cp -L /etc/letsencrypt/live/lan.example.com/privkey.pem certs/
   sudo chown "$(whoami)" certs/*.pem
   ```

   The certificate lasts about three months; repeat this step before the next
   party. `certs/` is ignored by git.
3. **Configure** `.env`:

   ```
   PORT=80
   HTTPS_CERT=./certs/fullchain.pem
   HTTPS_KEY=./certs/privkey.pem
   PUBLIC_HOST=lan.example.com
   ```

4. **Start** as usual. The app is at `https://lan.example.com`, and anyone who
   types the name without `https://` is redirected.

Notifications are on unless someone turns them off: the browser asks each
player for permission at their first click on the page, and the bell in the
header switches them off and on again. A memo
raises a system notification when the page is not in front; someone looking at
the page just gets the popup. This works in desktop browsers. Phones mostly do
not show such notifications from a web page, and Windows hides notifications
during full-screen games unless "Do not disturb" is adjusted.

### Running without internet

With the setup above, the only thing that needs internet during the party is
looking up the name (`lan.example.com`) in public DNS. To drop that too, answer
the name from the server itself:

1. Install a small DNS server on the Mac and tell it the name:

   ```bash
   brew install dnsmasq
   cat >> "$(brew --prefix)/etc/dnsmasq.conf" <<'CONF'
   address=/lan.example.com/192.168.0.10
   server=1.1.1.1
   no-resolv
   CONF
   sudo brew services start dnsmasq
   dig @127.0.0.1 lan.example.com +short   # should print 192.168.0.10
   ```

   `no-resolv` with an explicit `server` matters: once the router hands out the
   Mac as DNS server, the Mac must not ask itself.
2. In the router's DHCP settings, set Primary DNS to the Mac's address and
   Secondary DNS to `1.1.1.1` (the fallback while the Mac is off). Reconnect
   the devices so they pick it up.
3. Rehearse: unplug the router's internet cable, reconnect a second computer
   and open `https://lan.example.com`.

Keep the public `A` record as well: a device with its own DNS setting (a fixed
`8.8.8.8`, "secure DNS" in a browser, "Private DNS" on Android) skips the Mac's
DNS and only finds the name when internet is up. The certificate must be issued
beforehand, while online. GIF search and GIFs already posted need internet.

## GIFs

GIF search uses GIPHY (the Tenor API the app used before was shut down in
June 2026). Create a key at <https://developers.giphy.com/dashboard/>, put it
in `.env` as `GIPHY_API_KEY` and restart the app; no rebuild is needed.

- GIPHY wants searches to come straight from the visitor's browser, with no
  proxy or cache in between. So the server only passes the key to the page,
  and the players' computers need internet for the GIF tab.
- A new key is a "beta" key limited to 100 calls an hour, shared by everyone
  at the party. Opening the GIF tab is one call and so is each search. When
  the limit is reached the tab says so; an unlimited production key is
  something GIPHY charges for.
- The picker shows "Powered by GIPHY", which their terms require.

## Admin mode

Set `ADMIN_PASSWORD` in `.env` and restart. Opening `/admin` then asks for the
password, once per browser (it stays signed in for 180 days; the button in the
admin page's header signs out). Being the admin unlocks `/admin`, the "Admin"
link and the memo button on the player page, and deleting other people's chat
messages, files and tips.

- The password itself never reaches the page. The browser keeps a cookie with a
  value derived from it, which the server checks on every admin action: the
  `/games` requests that only an admin may make, and the admin's live actions
  (memos, servers, theme, teams, seats, people, uploads setting, poll editing,
  clearing the chat, refreshing everyone).
- Changing the password signs every browser out.
- Wrong guesses are slowed down, and after eight in ten minutes the address
  has to wait.
- Use HTTPS (see above) if the network is not one you trust: over plain http
  the password and the cookie can be read by someone listening on the network.

Without `ADMIN_PASSWORD` the old convenience switch still works: a browser with
an `adminMode` cookie of any value is an admin, for example after
`document.cookie = "adminMode=1; path=/; max-age=31536000"` in the console.
That is not access control, anyone can do it.

## One account per device

Who somebody is lives in their browser's cookies, so an anonymous window or a
second browser would be a new person with their own votes. To stop that, the
server remembers which device (network address) each person joined from. A
browser with no identity yet that joins from a device somebody joined from in
the last 12 hours is not given a new account: it carries on as that person and
says so.

- It cannot stop a second device (a phone next to the PC): that is a different
  address.
- Two people sharing one computer become one account.
- So do devices behind a second router or Wi-Fi extender that hides them
  behind one address.
- The server's own machine is exempt, so several accounts can be tried there.
- Set `ONE_ACCOUNT_PER_DEVICE=off` in `.env` to turn it off, for example when
  the app sits behind a proxy on another machine, where every visitor would
  look like the same device.

## Who may upload

The admin page has a "Lidi" section listing everyone who has joined, with one
setting for uploads: admins only (the default), chosen people, or everyone.
People who are allowed get an upload box and a "new folder" field in a game's
detail view. The server enforces this on `/games/upload` and
`/games/create-folder` using the person's `uuid` cookie; deleting, renaming,
cover images and deleting tips require the `adminMode` cookie.

## Teams, seats, private messages

- **Teams** — the admin deals people into 2–4 teams (shuffle, or click a person
  and then a team) and publishes them; players see only the published version.
- **Seats** — the admin draws the room and saves it; players sit down on a free
  seat themselves, and the admin can seat or move anyone. A seat is stored by
  its position in the grid, so redrawing the room never moves people around;
  the codes (A1, A2, …) are only labels.
- **Private messages** — from the "Lidi" tab. They are stored on the server and
  delivered only to the two people involved; admins cannot read them.
- Lists of people to pick from (teams, seats, adding a vote) show who is online
  right now plus anyone already placed.

## What the redesign added on the server

- Tables `memo`, `server_entry`, `setting`, `person` and `dm` (created automatically; existing
  tables and data are untouched).
- `/games/library` (games as a tree with sizes), `/games/cover` (GET and POST)
  and `/games/rename`.
- Socket events on `/chat`: `state`, `memos`, `memoUnpin`, `servers`,
  `serversSave`, `theme`, `themeSet`, `clearChat`, `hello`, `people`,
  `personAllow`, `uploads`, `uploadsSet`; `memo` now carries
  `{ text, pin }`.

A game's cover is the single image in its `_…` subfolder; uploading a new one
from the admin page stores it in `_cover/`. Renaming a game renames its folder.
