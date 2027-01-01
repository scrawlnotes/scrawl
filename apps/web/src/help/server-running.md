# 🧰 Running a server

Once it is set up, a server needs little: backups, and an update now and then. The commands are run where its `compose` file is.

## Backups

```
docker compose exec scrawl scrawl-server backup
```

It copies the database and the files to `/data/backups/<time>/` while the server runs, and keeps the last seven. Run it each night, and copy the backups off the machine yourself:

```
docker compose cp scrawl:/data/backups ./backups
```

To put one back, stop the server, run `scrawl-server restore <time>`, and start it again. `restore` alone lists the backups.

## Exporting a space

```
docker compose exec scrawl scrawl-server export Acme
```

It writes the space as it is now, a plain folder tree in a zip, to take it to OneDrive or elsewhere. Chat's rooms come along; direct messages do not.

## Updating

When a newer version is out, Scrawl tells the server's owner and admins: in the status bar, and on the server's page in **Settings › Spaces**. The server looks for one on GitHub once a day.

Back it up first, then update:

```
docker compose exec scrawl scrawl-server backup
docker compose pull && docker compose up -d
```

On Coolify, open the server's resource and press **Redeploy**; with the image's `latest` tag it takes the new version.

The database is brought to the new version as the server starts. Put a version such as `0.2` in the compose file to update only when you choose.

## Agents

An agent reaches the server at `https://<your server>/mcp`; **Settings › Agents** has the steps for each. Your agents are listed there; open one to **Disconnect** it.

## People

The Owner and the Admins see the server's accounts, give a link to reset a password, and take an account off the server. Only the Owner changes roles.

## Reports

A message someone reports comes to the server's page in **Settings › Spaces**, and the Owner and the Admins are notified. There you can delete the message, remove whoever wrote it from the server, or close the report; its copy is deleted as you close it.

**Words not allowed**, under it, is empty until you write some. A message with one of them is not sent, and whoever wrote it is told which word it was. Messages from webhooks and connected apps are not checked.
