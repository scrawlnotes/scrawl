# 💬 Chat

Chat is where a team talks, beside its work: a message can become a task or a card, and a note, a task or a card can be put in a message. History is never deleted, and it all stays on your team's own server.

Chat is there when you are in a shared space on a Scrawl server: see [What a server is](server-about). A space synced with OneDrive talks in its cards' comments instead.

## Rooms and direct messages

**Chat** is the fifth tab: your rooms and direct messages in one list, the latest first. **All**, **Unread**, **Rooms** and **Direct** over it narrow the list.

- A **room** belongs to a space. A public one is open to everyone in the space, to read and to **Join**; a private one only to its members. Those in a room add others from the space. Every space has a **general** room.
- A **direct message** is between you and up to eight others who share a space with you.

**+** in Chat's heading makes a room or a message, or browses the rooms. A conversation's **Info** has its people, its files and its settings.

## Messages

Write in Markdown, and add photos, videos, files and voice recordings: hold the microphone to record. A Markdown file (`.md`) opens in Scrawl, to read. Press and hold a message to react, **Reply**, **Forward**, edit or delete your own, or make it a task or a card. Swipe a message to the right to reply to it.

Write `@` and a name to mention someone, or `@room` for everyone in a room.

## Notifications

Every message notifies you, in a direct message and in the rooms you are in. Each conversation's bell chooses **All**, **Mentions** or **Off**. Turn notifications on for this phone in **Settings › Notifications**. On an iPhone, they come only to Scrawl on the home screen.

## Search

The search box in Chat looks through every conversation. **Search** finds messages too, under **Messages**.

## Report and block

**Report…** in the menu of a message you hold sends it, with your reason and a copy, to the server's Owner and Admins. They see only that message, not the rest of the conversation, and whoever wrote it is not told.

**Block**, in the Info of your direct message with someone, stops their messages and calls from reaching you. In rooms, what they write stays closed until you press **Show**. They are not told, and your tasks, cards and notes together stay as they are. What they wrote to you while blocked does not come later either. **Unblock** is in the direct message and on the server's page in **Settings › Spaces**.

## Webhooks

A webhook lets another app write in a room: your tests when they finish, a deploy, a monitor. Open the room's **Info**, then **Webhooks** and **+**, give it a name, and copy its address. The address is shown once; whoever has it can write in the room, so keep it like a password.

The app sends JSON to that address:

```bash
curl <address> -H 'Content-Type: application/json' -d '{"text": "Tests passed"}'
```

The text is Markdown, and `@room` or `@` and a name in it mentions people. Whoever opened the room and its space's managers add and remove webhooks; in **general**, only the managers.

## Calls

Call by voice or video from a conversation's heading or from **Calls**, or make a meeting with a link. See [Calls and meetings](calls).

## Agents

An agent connected through the server reads the conversations you can, and writes in them as itself. See [Agents](ai-agents).
