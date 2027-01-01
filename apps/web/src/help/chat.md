# 💬 Chat

Chat is where a team talks, beside its work: a message can become a task or a card, and a note, a task or a card can be put in a message. History is never deleted, and it all stays on your team's own server.

Chat is there when you are in a shared space on a Scrawl server: see [What a server is](server-about). A space synced with OneDrive talks in its cards' comments instead.

## Rooms and direct messages

**Chat**, at the top of the sidebar, opens in one tab: each space's rooms and your direct messages on the left, the conversation on the right.

- A **room** belongs to a space. A public one is open to everyone in the space, to read and to **Join**; a private one only to its members. Those in a room add others from the space. Every space has a **general** room.
- A public room you have not joined is faint in the list, with a dot while it is new, and **general** says who opened it. Open it to read; it counts and notifies nothing until you join.
- A **direct message** is between you and up to eight others who share a space with you.

**New room**, **Browse rooms** and **New message** are in Chat's **+**. A room's **Info** has its people, its files and its settings.

## Messages

Write in Markdown; a code block is colored and copied with a click. Add images, videos, files and voice recordings. A Markdown file (`.md`) opens in Scrawl, to read. In a message you can:

- **Reply**, quoting it.
- React, **Forward** to up to five conversations, or edit and delete your own.
- Write `@` and a name to mention someone, or `@room` for everyone in it.
- Make it a task or a card, which links back to it.

## Notifications

Every message notifies you, in a direct message and in the rooms you are in. Each conversation's bell chooses **All**, **Mentions** or **Off**. Turn notifications on for this device in **Settings › Notifications**.

## Search

The box over the conversations finds people and rooms by name: type a name and press Enter, also for someone you have never written to. **Search messages for…** under them looks through every conversation, narrowed by **From**, **In**, **Has** and **Date**. **Search** finds messages too, under **Messages**.

## Report and block

**Report…** in a message's menu sends it, with your reason and a copy, to the server's Owner and Admins. They see only that message, not the rest of the conversation, and whoever wrote it is not told.

**Block**, in **Settings** of your direct message with someone, stops their messages and calls from reaching you. In rooms, what they write stays closed until you press **Show**. They are not told, and your tasks, cards and notes together stay as they are. What they wrote to you while blocked does not come later either. **Unblock** is in the direct message and on the server's page in **Settings › Spaces**.

## Webhooks

A webhook lets another app write in a room: your tests when they finish, a deploy, a monitor. Open the room's **Info**, then **Settings** and **Add webhook…**, give it a name, and copy its address. The address is shown once; whoever has it can write in the room, so keep it like a password.

The app sends JSON to that address:

```bash
curl <address> -H 'Content-Type: application/json' -d '{"text": "Tests passed"}'
```

The text is Markdown, and `@room` or `@` and a name in it mentions people. Whoever opened the room and its space's managers add and remove webhooks; in **general**, only the managers.

## Export

**Export…**, in a conversation's **Info**, saves it as Markdown, one file a month, with its files, in a zip.

## Calls

Call by voice or video from a conversation's heading or from **Calls**, or make a meeting with a link. See [Calls and meetings](calls).

## Agents

An agent connected through the server reads the conversations you can, and writes in them as itself. See [Agents](ai-agents).
