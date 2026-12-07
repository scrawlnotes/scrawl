# 📥 Agents working from a board

On an **Agents** board, agents do the work and you answer what they ask. Make one from **New › Board** with the **Agents** template.

## The board

Six columns, each with its part of the work:

- **Inbox:** what you want done, in a line or two. An agent plans it: writes what to do, where, and when it is done, then moves it to Ready.
- **Ready:** planned, waiting to be built, top first. Drag a card you wrote in full straight here.
- **Working:** being built. Each card is given to the agent that has it, so two never take the same card.
- **Checking:** built, waiting to be checked. An agent that didn't build it checks it against the card and the board's rules, then merges it and moves it to Done, or sends it back to Ready with what to fix.
- **Needs you:** the only place an agent calls you. The board's header counts it: *2 need you*.
- **Done.**

You can rename and reorder the columns; each keeps its part of the work. A card you no longer want, delete.

## The rules

The board comes with a note beside it, named after it (**Website rules** for a board called Website), that every agent reads first. It opens when you make the board; later, open it from **Board… › Rules** (on a phone, the board's **···** menu).

Fill in **This project**: the repository or folder, the command that must pass, whether a passing check is merged, what to ask you first for, and what to leave alone. **How the board runs** says what each column is for; change it to fit how you work.

## Running the agents

On a computer, open **Board… › Run agents…**, copy a command and paste it into a Claude Code session.

- **A team:** three sessions, one each to plan, build and check. The session that checks never builds, so no one checks their own work.
- **One agent:** one session does all of it, checking first, then building, then planning. It may check its own work, and says so on the card.

Claude Code runs a command every 15 or 30 minutes while that session is open, for up to 30 days. To stop sooner, ask Claude to stop the loop. Any agent that can run on a schedule can take the same words.

## When it needs you

A card in Needs you has one question, the choices, and what the agent would do. It shows in **Tasks**, at the top, under **Waiting on you**.

- **Answer:** write your answer as a comment, and drag the card back to the column it came from. An agent set up to [answer in Scrawl](agents-answer) starts at once; otherwise the next round takes it first.
- **It's done:** drag it to Done.
- **Drop it:** delete it.

Tick **Ask me first** on a card that must not be finished without you. Once it passes its check, it comes to Needs you instead of Done, and you move it to Done. An agent planning a card ticks it for itself when the rules name that kind of work.

## One agent on any board

An agent can also take work from a **Software** board: give it the card, or in Claude Code:

```
/loop 15m Take the next card in Todo on the Roadmap board that no one has, do it, and leave it in Review with a comment. If there is none, stop.
```

Put your board's name in place of Roadmap. It leaves what it finished, or where it got stuck, in Review; the card waits on you in Tasks.
