# Scrawl server

A server a team runs on its own machine. Spaces on it sync like a cloud folder, and a change
reaches the others in a second or two. Accounts, spaces and the list of files are in SQLite; the
files themselves sit beside it, named by their SHA-256. Everything is in `/data`.

The image is `ghcr.io/scrawlnotes/server`, for amd64 and arm64. The design is in
[design/server.md](../../design/server.md) (Turkish).

## Run it

The app reaches a server only over HTTPS, so the server needs a domain and a certificate. Two
ways with Docker Compose: copy the files in [deploy/](deploy/) to a folder on the machine, then

**Caddy**, if the domain points at the machine and ports 80 and 443 are open. Caddy gets the
certificate itself. For calls, open 7881/tcp and 7882/udp too (see [Calls](#calls)).

```bash
cp .env.example .env    # set SCRAWL_DOMAIN
docker compose up -d
```

**Cloudflare Tunnel**, if no port can be opened (a machine at home, behind a router). The domain
must be on Cloudflare. In the Cloudflare dashboard, under Zero Trust › Networks › Tunnels, create a
tunnel, copy its token into `.env` as `TUNNEL_TOKEN`, and add a public hostname for your domain
pointing at `http://scrawl:8080`.

```bash
docker compose -f compose.tunnel.yml up -d
```

On Cloudflare's free plan a request through the tunnel can carry at most 100 MB, so larger files
do not go through it. A tunnel carries no call's sound and picture, so calls are off in this file.

Both keep the data in a named volume. To keep it in a folder of the machine instead, give that
folder to the user the server runs as first: `chown -R 1000:1000 ./data`.

**Coolify**: a new resource from the Docker image `ghcr.io/scrawlnotes/server:latest`, port 8080,
your domain, the environment variable `SCRAWL_URL` set to that domain with `https://`, and a
volume at `/data`. If the domain is on Cloudflare, keep its record DNS only, for the same 100 MB
limit. A scheduled task running `scrawl-server backup` each night keeps the backups. For calls, map
the ports `7881:7881` and `7882:7882/udp` and open them in the firewall.

## Set it up

In Scrawl, Settings › Spaces › Add space… › Scrawl server, type the server's address. The
first to connect becomes its owner, and setting it up stays open for an hour after the server
starts; restarting it opens it again. With `SCRAWL_OWNER_EMAIL` set, only that email can set it
up. The owner then opens spaces and invites people with links; no mail is sent.

## Settings

| Variable | |
|---|---|
| `SCRAWL_URL` | The address the server is reached at, as links give it: `https://scrawl.example.com`. Required, and it must be HTTPS except for `http://localhost`. |
| `SCRAWL_OWNER_EMAIL` | Only this email can set the server up. |
| `SCRAWL_MAX_FILE_MB` | The largest file it takes, in MB. 1024 by default. |
| `SCRAWL_APP_URL` | Where a link opened in a browser sends people. `https://app.scrawlwork.com` by default. |
| `SCRAWL_CALLS` | `off` turns voice and video calls off. On by default. |
| `SCRAWL_CALLS_IP` | The machine's public IP, given to the devices for a call's media. Found by itself when empty; set it if calls do not connect. |
| `PORT` | 8080 by default. |

## Calls

Voice and video calls and meetings go through [LiveKit](https://livekit.io), which runs inside the
image beside the server. The signal of a call goes through the server's own HTTPS address; the
sound and picture go to two more ports, which must be open to the machine, in its firewall and its
provider's:

| Port | |
|---|---|
| 7882/udp | A call's media. |
| 7881/tcp | The same, for networks that block UDP. |

With `ufw`: `ufw allow 7881/tcp` and `ufw allow 7882/udp`. A device on a network that blocks both
(some offices and hotels) cannot connect to a call. Behind a Cloudflare Tunnel, or where the ports
cannot be opened, set `SCRAWL_CALLS=off`: the app then shows no calls. LiveKit's own API listens on
the machine only; its key is made on the first start and kept in `/data/livekit-keys.json`.
LiveKit warns at start when the machine's UDP buffer is small; for large meetings raise it on the
machine with `sysctl -w net.core.rmem_max=5000000` (and the same line in `/etc/sysctl.conf`).

## Notifications

A browser's notifications go through its maker's push service, the iPhone app's, and the ringing of its
calls, through Scrawl's relay, `push.scrawlwork.com`, and Apple. The server seals them first: neither can read them. There is nothing
to set up; the machine only has to reach those addresses.

## Agents

Claude, ChatGPT, Gemini, Claude Code, Codex, Cursor and Antigravity reach a space on this server at `https://<your server>/mcp` (MCP, Streamable HTTP). Each person signs in with their own account on the server's own page; the agent then sees and changes the spaces that person is in, as they would, and every change carries the agent's and the person's names. The app's Settings › Agents gives each of these steps with the values to copy.

- **Claude on the web and on your phone:** on claude.ai, Customize › Connectors, + Add, Add custom connector. Name it Scrawl, give `https://<your server>/mcp` as the Remote MCP server URL, choose Continue twice, pick Sign in now and Use Claude’s published identity, then Add, and sign in on the page that opens. Added on the web, it works on your phone and in Claude Desktop too.
- **ChatGPT:** on chatgpt.com, Plugins, +, Add custom MCP server. Name it Scrawl, give the same address under Connection, leave OAuth as it is, tick I understand and want to continue, choose Create as a plugin and sign in.
- **Gemini:** on gemini.google.com, Settings › Personal Intelligence › Connected Apps, + Custom. Give the same address as the MCP Server URL, leave Additional settings empty, choose Next and sign in. Added on the web, it works in the Gemini phone app too.
- **Claude Code:** `claude mcp add --transport http --scope user scrawl https://<your server>/mcp`, then `claude mcp login scrawl` to sign in, and a new session. Without `--scope user` it is added only for the folder you run it in.
- **Codex:** `codex mcp add scrawl --url https://<your server>/mcp`, then `codex mcp login scrawl` to sign in, and a new session.
- **Cursor:** add a server with `url: https://<your server>/mcp`, or use the install link the app gives, and sign in when Cursor asks.
- **Antigravity:** in `~/.gemini/config/mcp_config.json` (on Windows `%USERPROFILE%\.gemini\config\mcp_config.json`), add `"scrawl": { "serverUrl": "https://<your server>/mcp" }` inside `mcpServers`. Close Antigravity and open it again, choose Authenticate beside scrawl under Customizations, sign in, and paste the code the next page gives into Antigravity.

The server needs HTTPS for this, as for the app. A connection shows under the account (`GET /api/v1/agents`) and is ended with `DELETE /api/v1/agents/<id>`; the app's Settings › Agents lists them, with Disconnect.

## Backups

```bash
docker compose exec scrawl scrawl-server backup
```

It writes a consistent copy of the database and the files to `/data/backups/<time>/`, while the
server runs, and keeps the last seven. Copy them off the machine yourself:
`docker compose cp scrawl:/data/backups ./backups`.

To put one back, stop the server first. `restore` without a name lists the backups.

```bash
docker compose stop scrawl
docker compose run --rm scrawl scrawl-server restore <time>
docker compose start scrawl
```

## Export a space

```bash
docker compose exec scrawl scrawl-server export Acme
docker compose cp scrawl:/data/exports/Acme-2026-10-15.zip .
```

The space as it is now, as a plain folder tree in a zip, to take it to OneDrive or elsewhere. It
takes a space's name or id; with a wrong one it lists the spaces.

## Update

```bash
docker compose pull && docker compose up -d
```

The database is brought to the new version as the server starts. `latest` follows each release;
put a version such as `0.1` in the compose file to update only when you choose.

## Develop

```bash
pnpm --filter @scrawlnotes/server dev     # http://localhost:8080, rebuilt and restarted on change
pnpm --filter @scrawlnotes/server test
docker build -f apps/server/Dockerfile -t scrawl-server .    # from the repository's root
```

## License

AGPL-3.0, see [LICENSE](LICENSE).
