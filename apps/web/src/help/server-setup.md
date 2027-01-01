# 🛠️ Setting up a server

The server runs in Docker, on a machine of yours that is always on: a cloud server, or a computer at home. Scrawl reaches it only over HTTPS, so it needs a domain.

## Starting it

The files to run it, and each way in detail, are in the server's [guide](https://github.com/scrawlnotes/scrawl/tree/main/apps/server). There are three ways:

- **Caddy**, when the domain points at the machine and its ports 80 and 443 are open. Caddy gets the certificate itself. Set `SCRAWL_DOMAIN` in `.env`, then `docker compose up -d`.
- **Cloudflare Tunnel**, when no port can be opened, as on a machine at home. The domain must be on Cloudflare. Through the tunnel a file can be at most 100 MB.
- **Coolify**, or any place that runs a Docker image: `ghcr.io/scrawlnotes/server`, port 8080, a volume at `/data`, and `SCRAWL_URL` set to its address.

Everything the server keeps is in `/data`.

## Becoming its owner

In Scrawl, go to **Settings › Spaces › Add space… › Scrawl server** and type the server's address. The first to connect becomes its **Owner**, and makes their account. Setting up stays open for an hour after the server starts; restarting it opens it again. With `SCRAWL_OWNER_EMAIL` set, only that email can set it up.

## Spaces and people

1. In **Settings › Spaces › Add space…**, choose the server and make a new space on it.
2. On the space's page in **Settings › Spaces**, **Invite…** has the space's **Invite link**. Turn it on and send the link as you like, to one person or a group chat; the server sends no email.
3. Whoever opens the link installs Scrawl, or goes on in the browser, and makes an account or signs in with the one they have. Their other devices sign in with a code from **Settings › Profile › Add a device**. See [Scrawl on your devices](devices).
4. **Works for** sets how long the link works: 1 day, 1 week, 30 days or no end. Then it turns off by itself. **Reset link** stops it and gives a new one; turned off, it no longer works, and turned on again it is a new link.

A forgotten password is reset with a link the Owner or an Admin gives. **Forgot password?** on an invite's page tells them: who asked is on the server's page in **Settings › Spaces**, with **Copy link** to send by hand.

## Settings

The server is set in its `.env` file, or wherever it runs:

- `SCRAWL_URL`: the server's address, such as `https://scrawl.example.com`. Required.
- `SCRAWL_OWNER_EMAIL`: only this email can set the server up.
- `SCRAWL_MAX_FILE_MB`: the largest file it takes, in MB; 1024 unless set.
- `SCRAWL_CALLS`: `off` turns calls off; on unless set.
- `SCRAWL_CALLS_IP`: the machine's public IP, for calls. Found by itself; set it if calls do not connect.

## Calls

Voice and video calls and meetings run inside the server. A call's sound and pictures do not go through HTTPS: they need two more ports open to the machine, in its firewall and in its provider's.

| Port | For |
|---|---|
| 7882/udp | The sound and pictures of every call |
| 7881/tcp | The same, for networks that block UDP |

- **Caddy**: the compose file maps both. Open them in the firewall too; with `ufw`, `ufw allow 7881/tcp` and `ufw allow 7882/udp`.
- **Coolify**: add the port mappings `7881:7881` and `7882:7882/udp` to the resource, and open them in the firewall.
- **Cloudflare Tunnel** carries no call, and calls are off in its compose file.

Where the ports cannot be opened, set `SCRAWL_CALLS` to `off`: Scrawl then has no Calls. When a call cannot connect, the Owner and the Admins are told the ports may be closed.

A call needs little of the machine: the server passes the sound and pictures on without changing them. A video meeting of ten took about 130 MB of memory and a quarter of one core, so a 2 GB server carries it. It sends a lot, though: that meeting sent about 30 Mbps, some 14 GB an hour.

Next: [Running it](server-running).
