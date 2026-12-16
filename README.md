<div align="center">

<img src="apps/desktop/app-icon.png" alt="" width="88" />

# Scrawl

### Run your work. Keep it yours.

Notes, tasks, boards, CRM, chat and meetings in one app, for you, your team and your agents.<br>
Notes, tasks and records are plain files you keep. Chat and meetings run on your own server.

<a href="https://github.com/scrawlnotes/scrawl/releases/latest/download/Scrawl-setup.exe"><img src=".github/assets/windows.svg" alt="Download for Windows" height="36" /></a>
<a href="https://github.com/scrawlnotes/scrawl/releases/latest/download/Scrawl.dmg"><img src=".github/assets/mac.svg" alt="Download for Mac" height="36" /></a>
<a href="https://app.scrawlnotes.com"><img src=".github/assets/browser.svg" alt="Open in browser" height="36" /></a>
<a href="#run-your-own-server"><img src=".github/assets/server.svg" alt="Run your own server" height="36" /></a>

[![Web](https://github.com/scrawlnotes/scrawl/actions/workflows/web.yml/badge.svg?branch=main)](https://github.com/scrawlnotes/scrawl/actions/workflows/web.yml)
[![Server](https://github.com/scrawlnotes/scrawl/actions/workflows/server.yml/badge.svg?branch=main)](https://github.com/scrawlnotes/scrawl/actions/workflows/server.yml)
[![License: MIT, server AGPL-3.0](https://img.shields.io/badge/license-MIT%20%C2%B7%20server%20AGPL--3.0-e0a84a)](#license)

[Website](https://scrawlnotes.com) ·
[Features](#features) ·
[Agents](#your-agents-work-in-it-too) ·
[Server](#run-your-own-server) ·
[Develop](#develop) ·
[Changelog](apps/desktop/CHANGELOG.md)

<img src=".github/assets/hero.png" alt="A Launch board in Scrawl on a computer, with cards given to people and agents, and the Tasks screen on a phone" width="100%" />

</div>

## Why Scrawl

- **One place.** The meeting note, the cards that came out of it, the customer it is about and the
  conversation sit side by side, and link to each other.
- **Your files.** Markdown and JSON in a folder. Open them in any editor, put them in git. There is
  no account with us and no server of ours.
- **Agents as teammates.** Give a card to Claude as you give it to a colleague. There is no
  assistant inside: bring the agent you already use.
- **Works offline.** It catches up when you are back. When two people change the same note, both
  changes stay.

## Features

<table>
<tr>
<td width="50%" valign="top">
<img src=".github/assets/note.png" alt="A meeting note with decisions, a tip and a code block" />
<b>Notes</b><br>
Markdown, formatted as you type. Start writing; a name and a folder can wait.
</td>
<td width="50%" valign="top">
<img src=".github/assets/tasks.png" alt="The Tasks screen: what waits on you, then today and tomorrow" />
<b>Tasks</b><br>
What is due from every list, board and app, and what your agents left for you to check.
</td>
</tr>
<tr>
<td width="50%" valign="top">
<img src=".github/assets/apps.png" alt="The New app window with its business templates" />
<b>Apps</b><br>
31 ready apps, from a gym log to a CRM. Set one up with a few answers, then ask your agent to change it.
</td>
<td width="50%" valign="top">
<img src=".github/assets/chat.png" alt="A chat room where three people and Claude talk about an offer" />
<b>Chat</b><br>
Rooms and direct messages next to the work. A message becomes a task or a card. On your own server.
</td>
</tr>
<tr>
<td width="50%" valign="top">
<img src=".github/assets/meeting.png" alt="A meeting in Scrawl with three people, its chat open beside them" />
<b>Meetings</b><br>
Voice and video calls, and meetings guests join from a link, with no account. On your own server.
</td>
<td width="50%" valign="top">
<img src=".github/assets/board.png" alt="A Launch board with cards given to people and to an agent" />
<b>Boards</b><br>
Cards for people and agents, with due dates, checklists, comments and phases.
</td>
</tr>
</table>

| Area | What you get |
| --- | --- |
| **Write and plan** | Notes · quick notes · task lists with subtasks, repeats and labels · boards with phases and comments · calendar with your Google and Outlook meetings |
| **Keep records** | Your own forms, tables and views · links between records · formulas, rules and buttons · CSV and Excel in and out |
| **Work together** | Shared spaces · mentions and notifications · activity: who changed what, a person or an agent |
| **On your own server** | Chat · voice and video calls · meetings guests join from a link · roles, and access for a file or a folder |
| **Keep it safe** | Note history · trash · `.env` files as a table, closed to agents · export to PDF, HTML or Markdown |

<details>
<summary><b>All 31 apps</b></summary>

**For a business:** CRM, Sales and invoicing, Customer support, Appointments and bookings, Project
management, Budget and spending, Stock and purchasing, E-commerce, Product development, Recruiting,
Assets and maintenance, Content calendar, Subscriptions and memberships, Contracts and renewals,
Time off and team, Goals, Incidents and actions, Field service, Consulting.

**For a person:** Personal finance; Home, car and documents; Health; Recipes and meal plan; Travel;
Shared expenses; Job search; People and birthdays; Reading and watching; Sport and training; Gym;
Habits and goals.

</details>

## Your agents work in it too

Claude, ChatGPT, Gemini, Claude Code, Codex, Cursor and Antigravity read and write the same notes,
tasks, boards and records you see. They connect to your Scrawl server over MCP. For Claude Code:

```bash
claude mcp add --transport http --scope user scrawl https://<your server>/mcp
claude mcp login scrawl
```

Settings › Agents in the app has the steps for each of the others. Then ask:

> Add a card to the Launch board for each decision in today's meeting note.

> Set up a CRM with sales and stock for our spare parts business, in TRY and EUR.

> Split last night's dinner with Ece and Can. I paid € 96.

What an agent changes carries its name. Earlier versions of a note stay in its history, what it
deletes goes to the trash, and it cannot open your `.env` files.

## Get started

| On | Get it |
| --- | --- |
| **Windows** | [Scrawl-setup.exe](https://github.com/scrawlnotes/scrawl/releases/latest/download/Scrawl-setup.exe) |
| **Mac** | [Scrawl.dmg](https://github.com/scrawlnotes/scrawl/releases/latest/download/Scrawl.dmg), for Apple silicon and Intel |
| **Browser** | [app.scrawlnotes.com](https://app.scrawlnotes.com). No account; everything stays in your browser until you turn on sync |
| **Phone** | Open [app.scrawlnotes.com](https://app.scrawlnotes.com) and add it to the Home Screen |

The desktop app keeps itself up to date. Linux, and native iOS and Android apps, are on the way.

> [!NOTE]
> The desktop app is not signed yet, so your computer stops it the first time. On Windows choose
> **More info**, then **Run anyway**. On a Mac open **System Settings › Privacy & Security** and
> choose **Open Anyway**.

**To sync,** open Settings › Spaces. Your own OneDrive is enough for you, or for a few people sharing
a folder. With a team, run a server.

## Run your own server

One Docker container: spaces, chat, calls, agents and backups. It needs a domain, as the app reaches
it only over HTTPS; Caddy gets the certificate.

```bash
git clone --depth 1 https://github.com/scrawlnotes/scrawl.git
cd scrawl/apps/server/deploy
cp .env.example .env    # set SCRAWL_DOMAIN
docker compose up -d
```

Then, in Scrawl, choose Settings › Spaces › Add space… › Connect a server… and type its address. The
first to connect becomes its owner.

The [server's README](apps/server/README.md) has the rest: Cloudflare Tunnel, Coolify, the ports for
calls, backups and every setting.

## Develop

Needs Node 24 and pnpm; the desktop app also needs Rust.

```bash
pnpm install
pnpm dev            # the web app at http://localhost:5173
pnpm desktop        # the desktop app
pnpm desktop:build  # the desktop installer
pnpm test
pnpm e2e            # the end-to-end tests
pnpm typecheck
```

| Folder | What is in it |
| --- | --- |
| [`apps/web`](apps/web) | The interface, for the browser and inside the desktop app |
| [`apps/desktop`](apps/desktop) | The Tauri shell |
| [`apps/server`](apps/server) | The Scrawl server, a Docker image |
| [`apps/mcp`](apps/mcp) | The MCP server for agents on your computer, not released yet |
| [`apps/site`](apps/site) | [scrawlnotes.com](https://scrawlnotes.com) |
| [`packages/core`](packages/core) | Files, task lists, boards, collections, spaces and sync, without any interface |
| [`packages/agent`](packages/agent) | The tools agents use, shared by the server and `apps/mcp` |
| [`packages/editor`](packages/editor) | The CodeMirror 6 editor |
| [`packages/i18n`](packages/i18n) | The interface's words |

Found a bug or missing something? [Open an issue](https://github.com/scrawlnotes/scrawl/issues).

## Why I built it

My notes lived in Sublime Text and Notepad tabs I never closed: open, type, done. But they were not
on my phone, and a task among them was just another line. Running my own startup, I needed one place
for notes and tasks, customers and deals, payments and keys, with my agent working in it beside me.
Scrawl is that place, in files I own.

## License

[MIT](LICENSE), except `apps/server`, which is [AGPL-3.0](apps/server/LICENSE).
