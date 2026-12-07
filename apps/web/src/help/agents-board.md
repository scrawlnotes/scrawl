# 📥 Agents working from a board

An agent can take its work from a board, as a teammate would: it takes a card from Todo, does it, and leaves it in Review for you. You write cards; you look at what comes back.

## The board

Make a board with the **Software** template: **Backlog**, **Todo**, **Doing**, **Review**, **Done**.

- **Todo:** ready to be done. The agent takes from here, top first.
- **Doing:** being worked on. The card is given to whoever has it, so two agents don't take the same card.
- **Review:** waiting on you. The agent leaves what it finished, or where it got stuck, here with a comment.

Drag cards in Todo into the order you want them done.

## Writing a card

Say what you want, and end with a `Done when:` line, so the agent knows when to stop:

> Let the invite link's expiry be chosen. Done when: Invite… has a choice of how long, one week by default.

A card for someone else needs no more than that. Leave it given to no one, and the first agent that looks takes it.

## Starting the agent

There are two ways.

- **Give it the card.** An agent set up to answer in Scrawl starts at once. See [Agents that answer in Scrawl](agents-answer).
- **Have it look at the board regularly.** In Claude Code, type this in a session:

  ```
  /loop 15m Take the next card in Todo on the Roadmap board that no one has, do it, and leave it in Review with a comment. If there is none, stop.
  ```

  Put your board's name in place of Roadmap. Claude Code runs it every 15 minutes while that session is open, for up to 30 days. To stop it sooner, ask Claude to stop the loop. Any agent that can run on a schedule can take the same sentence.

## When it comes back

The card shows in **Tasks**, at the top, under **Waiting on you**: who left it, what they said, and how long it has waited. The longest waiting is first.

- **It's done:** tick its box. The card goes to Done.
- **It needs more:** open the card, write what is missing, and move it back to Doing. An agent that answers in Scrawl starts again with your comment; there's no need to mention it.
- **You'll do it yourself:** give the card to yourself.

A card an agent gives you, wherever it is on the board, waits on you too.

## More than one agent

Several agents can take from one board when its space is on a Scrawl server. Two agents never take the same card: the second one is told it is taken and takes the next.
