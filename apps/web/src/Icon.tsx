const shapes = {
  note: (
    <>
      <path d="M6 3h9l4 4v14H6z" />
      <path d="M9.5 12h6M9.5 16h6" />
    </>
  ),
  tasks: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M8 12.5l3 3 5-6.5" />
    </>
  ),
  board: (
    <>
      <rect x="4" y="4" width="16" height="16" rx="2" />
      <path d="M9.5 4v16M14.5 4v10" />
    </>
  ),
  keys: (
    <>
      <circle cx="8" cy="15.5" r="4" />
      <path d="M10.9 12.6L19 4.5M15.5 8l3 3M13.5 10l2 2" />
    </>
  ),
  collection: (
    <>
      <rect x="4" y="5" width="16" height="14" rx="2" />
      <path d="M4 10h16M4 14.5h16M10 10v9" />
    </>
  ),
  /** An app: ready templates set up together, four squares. */
  app: (
    <>
      <rect x="4" y="4" width="7" height="7" rx="1.5" />
      <rect x="13" y="4" width="7" height="7" rx="1.5" />
      <rect x="4" y="13" width="7" height="7" rx="1.5" />
      <rect x="13" y="13" width="7" height="7" rx="1.5" />
    </>
  ),
  /** Money kept in a pile: Budget and spending. */
  stack: (
    <>
      <rect x="4" y="8" width="12.5" height="12" rx="2" />
      <path d="M8 4.5h9.5a2 2 0 0 1 2 2V16" />
    </>
  ),
  open: (
    <>
      <path d="M14 4h6v6M20 4l-8.5 8.5" />
      <path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />
    </>
  ),
  search: (
    <>
      <circle cx="11" cy="11" r="6" />
      <path d="M15.5 15.5L20 20" />
    </>
  ),
  eye: (
    <>
      <path d="M2.5 12s3.4-6.5 9.5-6.5 9.5 6.5 9.5 6.5-3.4 6.5-9.5 6.5S2.5 12 2.5 12z" />
      <circle cx="12" cy="12" r="2.8" />
    </>
  ),
  eyeOff: (
    <>
      <path d="M2.5 12s3.4-6.5 9.5-6.5 9.5 6.5 9.5 6.5-3.4 6.5-9.5 6.5S2.5 12 2.5 12z" />
      <circle cx="12" cy="12" r="2.8" />
      <path d="M4 4l16 16" />
    </>
  ),
  copy: (
    <>
      <rect x="8" y="8" width="11" height="12" rx="2" />
      <path d="M5 15V6a2 2 0 0 1 2-2h8" />
    </>
  ),
  comment: <path d="M4 5h16v11H9l-5 4z" />,
  subtask: (
    <>
      <path d="M6 5v8a3 3 0 0 0 3 3h3" />
      <path d="M17 13v6M14 16h6" />
    </>
  ),
  /** Under a card, whose it is, and out from under it (design/cards-under.html). */
  under: <path d="M6 4v8a3 3 0 0 0 3 3h10M15 11l4 4-4 4" />,
  parent: <path d="M18 20v-7a4 4 0 0 0-4-4H5M9.5 4.5L5 9l4.5 4.5" />,
  takeOut: <path d="M6 20v-8a3 3 0 0 1 3-3h10M15 5l4 4-4 4" />,
  calendar: (
    <>
      <rect x="4" y="5.5" width="16" height="14.5" rx="2" />
      <path d="M4 10h16M8.5 3.5v4M15.5 3.5v4" />
    </>
  ),
  block: (
    <>
      <circle cx="12" cy="12" r="8" />
      <path d="M6.4 6.4l11.2 11.2" />
    </>
  ),
  flag: (
    <>
      <path d="M6 21V4" />
      <path d="M6 4.5h11l-2.5 4 2.5 4H6" />
    </>
  ),
  folder: <path d="M3.5 7.5a2 2 0 0 1 2-2h4l2 2h7a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z" />,
  /** A folder's arrow in the sidebar; it turns down as the folder opens. */
  chevron: <path d="M9 6l6 6-6 6" />,
  restore: (
    <>
      <path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3" />
      <path d="M4.5 4v4.5H9" />
    </>
  ),
  /** A task that repeats (design/day-planning.md 4.5). */
  repeat: (
    <>
      <path d="M4.3 10.6a7.7 7.7 0 0 1 13.9-3.7" />
      <path d="M18.7 3.1v4.3h-4.3" />
      <path d="M19.7 13.4a7.7 7.7 0 0 1-13.9 3.7" />
      <path d="M5.3 20.9v-4.3h4.3" />
    </>
  ),
  image: (
    <>
      <rect x="4" y="5" width="16" height="14" rx="2" />
      <circle cx="9" cy="10" r="1.6" />
      <path d="M5 17l4.5-4.5 3 3 2.5-2.5L20 18" />
    </>
  ),
  speaker: (
    <>
      <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" />
      <path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11" />
    </>
  ),
  audio: (
    <>
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" />
    </>
  ),
  file: (
    <>
      <path d="M6 3h8l4 4v14H6z" />
      <path d="M14 3v4h4" />
    </>
  ),
  filter: <path d="M4 5h16l-6 7.5V19l-4-2v-4.5z" />,
  // A quick note: a card with its corner turned, as a sticky note's (design/quick-notes.md).
  quick: (
    <>
      <path d="M5 4.5h14v10l-5 5H5z" />
      <path d="M14 19.5v-5h5" />
      <path d="M8.5 9h7M8.5 12.5h4" />
    </>
  ),
  pin: (
    <>
      <path d="M9 3.5h6M10 3.5l-.6 6.2L6.5 13v1.5h11V13l-2.9-3.3-.6-6.2" />
      <path d="M12 14.5v6" />
    </>
  ),
  star: <path d="M12 3.8l2.5 5.2 5.7.8-4.1 4 1 5.6L12 16.7l-5.1 2.7 1-5.6-4.1-4 5.7-.8z" />,
  /** A star filled in: what is in Favorites. */
  starOn: <path d="M12 3.8l2.5 5.2 5.7.8-4.1 4 1 5.6L12 16.7l-5.1 2.7 1-5.6-4.1-4 5.7-.8z" fill="currentColor" />,
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,
  plus: <path d="M12 5v14M5 12h14" />,
  back: <path d="M15 5l-7 7 7 7" />,
  /** The menu of a page on a phone. */
  more: (
    <>
      <circle cx="12" cy="12" r="9" />
      <circle cx="8" cy="12" r="1.1" fill="currentColor" stroke="none" />
      <circle cx="12" cy="12" r="1.1" fill="currentColor" stroke="none" />
      <circle cx="16" cy="12" r="1.1" fill="currentColor" stroke="none" />
    </>
  ),
  close: <path d="M7 7l10 10M17 7L7 17" />,
  /** What is chosen in a list on a phone. */
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  /** A button of a collection's rules. */
  play: <path d="M8 5.5v13l10-6.5z" />,
  up: <path d="M12 19V5M6 11l6-6 6 6" />,
  down: <path d="M12 5v14M6 13l6 6 6-6" />,
  /** A card's labels. */
  tag: (
    <>
      <path d="M3.5 12V4.5H11l9 9-7.5 7.5z" />
      <circle cx="7.5" cy="8.5" r="1.3" />
    </>
  ),
  /** Who a card is on. */
  hash: <path d="M5 9h14M5 15h14M10 4 8 20M16 4l-2 16" />,
  globe: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M3.5 12h17M12 3.5c2.5 2.6 3.5 5.5 3.5 8.5s-1 5.9-3.5 8.5c-2.5-2.6-3.5-5.5-3.5-8.5s1-5.9 3.5-8.5z" />
    </>
  ),
  phone: <path d="M6.6 3.5h2.6l1.5 4-2 1.3a10.5 10.5 0 0 0 6.5 6.5l1.3-2 4 1.5v2.6a2 2 0 0 1-2.2 2A16.5 16.5 0 0 1 4.6 5.7a2 2 0 0 1 2-2.2z" />,
  /** A call that came, and one that was made. */
  callIn: <path d="M18 6L7 17M7 8.5V17h8.5" />,
  callOut: <path d="M6 18L17 7M8.5 7H17v8.5" />,
  mail: (
    <>
      <rect x="3.5" y="5.5" width="17" height="13" rx="2" />
      <path d="m4 7 8 6 8-6" />
    </>
  ),
  person: (
    <>
      <circle cx="12" cy="8.5" r="3.5" />
      <path d="M5 20a7 7 0 0 1 14 0" />
    </>
  ),
  /** A phase of a board. */
  phase: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <circle cx="12" cy="12" r="4.5" />
      <circle cx="12" cy="12" r="1" fill="currentColor" stroke="none" />
    </>
  ),
  // The quick dates of a phone's date sheet.
  sun: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6L7 7M17 17l1.4 1.4M5.6 18.4L7 17M17 7l1.4-1.4" />
    </>
  ),
  rise: <path d="M3.5 18h17M7 18a5 5 0 0 1 10 0M12 5.5v3.5M5.2 10.6l1.6 1.2M18.8 10.6l-1.6 1.2" />,
  week: (
    <>
      <rect x="4" y="5.5" width="16" height="14.5" rx="2" />
      <path d="M4 10h16M8.5 3.5v4M15.5 3.5v4M8 15h8M13.5 12.8L16 15l-2.5 2.2" />
    </>
  ),
  // Later this week: the week's sheet with a day marked in its second half.
  laterWeek: (
    <>
      <rect x="4" y="5.5" width="16" height="14.5" rx="2" />
      <path d="M4 10h16M8.5 3.5v4M15.5 3.5v4" />
      <rect x="13" y="13" width="3.5" height="3.5" rx="0.6" />
    </>
  ),
  // This weekend: a sofa.
  weekend: (
    <>
      <path d="M5.5 11V8.5a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2V11" />
      <path d="M3.5 13a1.75 1.75 0 0 1 3.5 0v1.5h10V13a1.75 1.75 0 0 1 3.5 0v4.5h-17zM5.5 17.5v2M18.5 17.5v2" />
    </>
  ),
  noDate: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M6 6l12 12" />
    </>
  ),
  // The format bar of a phone.
  undo: (
    <>
      <path d="M9 6.5L4.5 11 9 15.5" />
      <path d="M5 11h9.5a5 5 0 0 1 0 10H12" />
    </>
  ),
  redo: (
    <>
      <path d="M15 6.5l4.5 4.5-4.5 4.5" />
      <path d="M19 11H9.5a5 5 0 0 0 0 10H12" />
    </>
  ),
  link: (
    <>
      <path d="M10.5 13.5a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" />
      <path d="M13.5 10.5a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />
    </>
  ),
  list: (
    <>
      <path d="M10 6.5h10M10 12h10M10 17.5h10" />
      <circle cx="5" cy="6.5" r="1.3" fill="currentColor" stroke="none" />
      <circle cx="5" cy="12" r="1.3" fill="currentColor" stroke="none" />
      <circle cx="5" cy="17.5" r="1.3" fill="currentColor" stroke="none" />
    </>
  ),
  listNumbers: (
    <>
      <path d="M10.5 6.5h9.5M10.5 12h9.5M10.5 17.5h9.5" />
      <path d="M4.4 5.2 5.6 4.4v4.2" />
      <path d="M4.2 10.9c.3-.6 2.1-.8 2.1.4 0 .9-2.1 1.7-2.1 2.9h2.3" />
      <path d="M4.3 16h2l-1 1.3c.7 0 1.2.4 1.2 1s-.6 1.2-1.3 1.2c-.4 0-.8-.2-1-.4" />
    </>
  ),
  indent: (
    <>
      <path d="M11 6.5h9M11 12h9M11 17.5h9" />
      <path d="M4 9l3 3-3 3" />
    </>
  ),
  outdent: (
    <>
      <path d="M11 6.5h9M11 12h9M11 17.5h9" />
      <path d="M7 9l-3 3 3 3" />
    </>
  ),
  table: (
    <>
      <rect x="3.5" y="5" width="17" height="14" rx="1.5" />
      <path d="M3.5 10h17M3.5 14.5h17M9.5 5v14M15 5v14" />
    </>
  ),
  divider: (
    <>
      <path d="M4 12h16" />
      <path d="M7 7.5h10M7 16.5h10" opacity=".35" />
    </>
  ),
  quote: (
    <>
      <path d="M5.5 5v14" />
      <path d="M10 8h9M10 12h9M10 16h6" />
    </>
  ),
  codeBlock: (
    <>
      <rect x="3.5" y="4.5" width="17" height="15" rx="2" />
      <path d="M9.5 9.5L7 12l2.5 2.5M14.5 9.5L17 12l-2.5 2.5" />
    </>
  ),
  /** A callout, and its five kinds: the same as the note draws on its title (the editor's CALLOUT_ICONS). */
  callout: (
    <>
      <rect x="3.5" y="5" width="17" height="14" rx="2" />
      <path d="M7.5 5v14" />
      <path d="M11 10h6M11 14h4" />
    </>
  ),
  calloutNote: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 11v5.5M12 7.8v.2" />
    </>
  ),
  calloutTip: (
    <>
      <path d="M9.5 18h5M10.5 21h3" />
      <path d="M12 3.5a5.5 5.5 0 0 0-3.3 9.9c.6.5 1 1.2 1 2.1V16h4.6v-.5c0-.9.4-1.6 1-2.1A5.5 5.5 0 0 0 12 3.5z" />
    </>
  ),
  calloutImportant: (
    <>
      <path d="M5.5 4h13A1.5 1.5 0 0 1 20 5.5v10a1.5 1.5 0 0 1-1.5 1.5H10l-4.5 3.5V17A1.5 1.5 0 0 1 4 15.5v-10A1.5 1.5 0 0 1 5.5 4z" />
      <path d="M12 7.5v4.5M12 14.3v.2" />
    </>
  ),
  calloutWarning: (
    <>
      <path d="M10.3 4.3a2 2 0 0 1 3.4 0l7.3 12.7a2 2 0 0 1-1.7 3H4.7a2 2 0 0 1-1.7-3z" />
      <path d="M12 9.5v4M12 16.6v.2" />
    </>
  ),
  calloutCaution: (
    <>
      <path d="M8.3 3.5h7.4l4.8 4.8v7.4l-4.8 4.8H8.3l-4.8-4.8V8.3z" />
      <path d="M12 8v4.5M12 15.6v.2" />
    </>
  ),
  /** Renaming. */
  pen: <path d="M5 19l1-4.5L15.5 5a2.1 2.1 0 0 1 3 3L9 17.5z M13.5 7l3 3" />,
  /** A note's history. */
  clock: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" />
    </>
  ),
  /** A note shown as its Markdown. */
  markdown: (
    <>
      <rect x="3" y="6" width="18" height="12" rx="2" />
      <path d="M6.5 15V9l2.5 3 2.5-3v6M16 9v6M14 13l2 2 2-2" />
    </>
  ),
  /** Out to a file. */
  export: (
    <>
      <path d="M12 15V4M8 8l4-4 4 4" />
      <path d="M5 13v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5" />
    </>
  ),
  /** In from a file. */
  import: (
    <>
      <path d="M12 4v11M8 11l4 4 4-4" />
      <path d="M5 13v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5" />
    </>
  ),
  cloud: <path d="M7 18h10.5a4 4 0 0 0 .6-7.96A6 6 0 0 0 6.6 9.06 4.5 4.5 0 0 0 7 18z" />,
  space: (
    <>
      <path d="M4 7.5 12 4l8 3.5-8 3.5z" />
      <path d="M4 12l8 3.5 8-3.5M4 16.5 12 20l8-3.5" />
    </>
  ),
  move: (
    <>
      <path d="M4 12h11M11 7l5 5-5 5" />
      <path d="M20 5v14" />
    </>
  ),
  trash: (
    <>
      <path d="M5 7h14M10 7V4.5h4V7M7 7l1 12.5h8L17 7" />
      <path d="M10.5 10.5v5.5M13.5 10.5v5.5" />
    </>
  ),
  /** A box with its lid: a room archived; with an arrow out of it, unarchived. */
  // An app let into a space, which posts in its rooms.
  plug: <path d="M9 3v5M15 3v5M7 8h10v3a5 5 0 0 1-10 0zM12 16v5" />,
  // A message with what comes into it: another app writing in a room.
  webhook: (
    <>
      <path d="M4.5 5.5h15v11h-8l-4 3.5v-3.5h-3z" />
      <path d="M12 8v5.5M9.5 11l2.5 2.5 2.5-2.5" />
    </>
  ),
  archive: (
    <>
      <rect x="4" y="5" width="16" height="4.5" rx="1" />
      <path d="M5.5 9.5V18a1 1 0 0 0 1 1h11a1 1 0 0 0 1-1V9.5M10 13.5h4" />
    </>
  ),
  unarchive: (
    <>
      <rect x="4" y="5" width="16" height="4.5" rx="1" />
      <path d="M5.5 9.5V18a1 1 0 0 0 1 1h11a1 1 0 0 0 1-1V9.5M12 17v-5M9.5 14.5 12 12l2.5 2.5" />
    </>
  ),
  info: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 11v5.5M12 7.8v.2" />
    </>
  ),
  help: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M9.7 9.6a2.4 2.4 0 0 1 4.7.6c0 1.6-2.4 2-2.4 3.6M12 16.6v.2" />
    </>
  ),
  /** Lines, each with its mark: the device's log. */
  logs: (
    <>
      <path d="M9.5 7H19M9.5 12H19M9.5 17H19" />
      <path d="M5 7h.5M5 12h.5M5 17h.5" />
    </>
  ),
  warn: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5v5.5M12 16.2v.3" />
    </>
  ),
  settings: (
    <>
      <path d="M4 7h10M18 7h2M4 17h2M10 17h10" />
      <circle cx="16" cy="7" r="2" />
      <circle cx="8" cy="17" r="2" />
    </>
  ),
  /** A gear: the settings of the app, at the foot of the sidebar. */
  cog: (
    <>
      <path d="M12.98 5.47L14.15 3.67L16.36 4.59L15.93 6.69A6.6 6.6 0 0 1 17.31 8.07L19.41 7.64L20.33 9.85L18.53 11.02A6.6 6.6 0 0 1 18.53 12.98L20.33 14.15L19.41 16.36L17.31 15.93A6.6 6.6 0 0 1 15.93 17.31L16.36 19.41L14.15 20.33L12.98 18.53A6.6 6.6 0 0 1 11.02 18.53L9.85 20.33L7.64 19.41L8.07 17.31A6.6 6.6 0 0 1 6.69 15.93L4.59 16.36L3.67 14.15L5.47 12.98A6.6 6.6 0 0 1 5.47 11.02L3.67 9.85L4.59 7.64L6.69 8.07A6.6 6.6 0 0 1 8.07 6.69L7.64 4.59L9.85 3.67L11.02 5.47A6.6 6.6 0 0 1 12.98 5.47z" />
      <circle cx="12" cy="12" r="2.5" />
    </>
  ),
  language: (
    <>
      <circle cx="12" cy="12" r="8" />
      <path d="M4 12h16M12 4c2.5 2.5 3.5 5.2 3.5 8s-1 5.5-3.5 8c-2.5-2.5-3.5-5.2-3.5-8s1-5.5 3.5-8z" />
    </>
  ),
  /** A paperclip: the files attached to notes, cards and records. */
  clip: <path d="M19.5 11.5l-7.6 7.6a4.8 4.8 0 0 1-6.8-6.8l8.2-8.2a3.2 3.2 0 0 1 4.5 4.5l-8.1 8.1a1.6 1.6 0 0 1-2.3-2.3l7.4-7.4" />,
  share: (
    <>
      <path d="M12 14.5v-11M8 7l4-4 4 4" />
      <path d="M8.5 10H7a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7a2 2 0 0 0-2-2h-1.5" />
    </>
  ),
  sort: <path d="M7.5 4.5v15M4 16l3.5 3.5L11 16M16.5 19.5v-15M13 8l3.5-3.5L20 8" />,
  addHome: (
    <>
      <rect x="4" y="4" width="16" height="16" rx="4" />
      <path d="M12 8.5v7M8.5 12h7" />
    </>
  ),
  /** Down from the cloud: a file that is not on this device yet. */
  download: (
    <>
      <path d="M7 18.5h-.5a4 4 0 0 1-.4-8A6 6 0 0 1 17.7 9a4.5 4.5 0 0 1-.2 9.5H17" />
      <path d="M12 11.5v9M9 17.5l3 3 3-3" />
    </>
  ),
  agent: (
    <>
      <rect x="5" y="8" width="14" height="11" rx="2.5" />
      <path d="M12 8V5M9.5 5h5" />
      <circle cx="9.5" cy="13.5" r="1" />
      <circle cx="14.5" cy="13.5" r="1" />
    </>
  ),
  server: (
    <>
      <rect x="4" y="4" width="16" height="7" rx="1.5" />
      <rect x="4" y="13" width="16" height="7" rx="1.5" />
      <path d="M8 7.5h.01M8 16.5h.01" />
    </>
  ),
  laptop: (
    <>
      <rect x="5" y="5.5" width="14" height="10" rx="1.5" />
      <path d="M3 18.5h18" />
    </>
  ),
  /** A phone as a device, where `phone` is a number to call. */
  device: (
    <>
      <rect x="7" y="3" width="10" height="18" rx="2" />
      <path d="M11 18h2" />
    </>
  ),
  /** Half dark: the look of the app. */
  appearance: (
    <>
      <circle cx="12" cy="12" r="8" />
      <path d="M12 4a8 8 0 0 1 0 16z" fill="currentColor" stroke="none" />
    </>
  ),
  /** How a space's or a folder's items are shown and put in order: two sliders. */
  tune: (
    <>
      <path d="M8 4v16M16 4v16" />
      <rect x="5.5" y="13" width="5" height="4" rx="1.2" />
      <rect x="13.5" y="7" width="5" height="4" rx="1.2" />
    </>
  ),
  /** An image's ready sizes, in its menu: a frame and the image in it. */
  sizeSmall: (
    <>
      <path d="M4 8.5V5a1 1 0 0 1 1-1h3.5M15.5 4H19a1 1 0 0 1 1 1v3.5M20 15.5V19a1 1 0 0 1-1 1h-3.5M8.5 20H5a1 1 0 0 1-1-1v-3.5" />
      <rect x="9.5" y="9.5" width="5" height="5" rx="1" />
    </>
  ),
  sizeMedium: (
    <>
      <path d="M4 8.5V5a1 1 0 0 1 1-1h3.5M15.5 4H19a1 1 0 0 1 1 1v3.5M20 15.5V19a1 1 0 0 1-1 1h-3.5M8.5 20H5a1 1 0 0 1-1-1v-3.5" />
      <rect x="7.5" y="7.5" width="9" height="9" rx="1.5" />
    </>
  ),
  sizeFull: (
    <>
      <rect x="3.5" y="5" width="17" height="14" rx="2" />
      <path d="M7.5 12h9M7.5 12l2-2M7.5 12l2 2M16.5 12l-2-2M16.5 12l-2 2" />
    </>
  ),
  // Messaging (design/chat.md): Chat, a private room, answering, a reaction, sending, a mention, what tells you.
  chat: <path d="M5 5h14a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-8l-4.5 3.5V16H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z" />,
  lock: (
    <>
      <rect x="5.5" y="10.5" width="13" height="9.5" rx="2" />
      <path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5" />
    </>
  ),
  reply: (
    <>
      <path d="M10 6l-5.5 5.5L10 17" />
      <path d="M5 11.5h8.5a6 6 0 0 1 6 6V19" />
    </>
  ),
  smile: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M8.5 14a4.2 4.2 0 0 0 7 0" />
      <circle cx="9.3" cy="10" r=".9" fill="currentColor" stroke="none" />
      <circle cx="14.7" cy="10" r=".9" fill="currentColor" stroke="none" />
    </>
  ),
  send: (
    <>
      <path d="M4.5 11.5L19.5 5l-6.5 15-2.5-6z" />
      <path d="M10.5 14l9-9" />
    </>
  ),
  at: (
    <>
      <circle cx="12" cy="12" r="3.5" />
      <path d="M15.5 12v1.5a2.5 2.5 0 0 0 5 0V12a8.5 8.5 0 1 0-3.5 6.9" />
    </>
  ),
  people: (
    <>
      <circle cx="9" cy="9" r="3.2" />
      <path d="M3.5 19a5.5 5.5 0 0 1 11 0" />
      <circle cx="16.5" cy="9.5" r="2.6" />
      <path d="M15.5 14.2a4.8 4.8 0 0 1 5 4.8" />
    </>
  ),
  bell: (
    <>
      <path d="M6.5 16.5V11a5.5 5.5 0 0 1 11 0v5.5l1.5 1.5h-14z" />
      <path d="M10 20a2 2 0 0 0 4 0" />
    </>
  ),
  bellOff: (
    <>
      <path d="M6.5 16.5V11a5.5 5.5 0 0 1 11 0v5.5l1.5 1.5h-14z" />
      <path d="M10 20a2 2 0 0 0 4 0M4.5 4.5l15 15" />
    </>
  ),
  // A message's files: forwarding it, and a recording's or a video's player.
  forward: (
    <>
      <path d="M14 6l5.5 5.5L14 17" />
      <path d="M19 11.5h-8.5a6 6 0 0 0-6 6V19" />
    </>
  ),
  // Calls (design/calls.md): the microphone and the camera, on and off, a screen shared, hanging up.
  mic: (
    <>
      <rect x="9" y="3.5" width="6" height="11" rx="3" />
      <path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v2.5" />
    </>
  ),
  micOff: <path d="M15 10.5v-4a3 3 0 0 0-5.6-1.5M9 9v2.5a3 3 0 0 0 4.5 2.6M5.5 11.5a6.5 6.5 0 0 0 10.9 4.8M18.2 13.6a6.5 6.5 0 0 0 .3-2.1M12 18v2.5M4 4l16 16" />,
  video: (
    <>
      <rect x="3" y="6.5" width="12.5" height="11" rx="2.5" />
      <path d="M15.5 10.5l5-3v9l-5-3z" />
    </>
  ),
  videoOff: <path d="M9 6.5h4a2.5 2.5 0 0 1 2.5 2.5v3M15.5 15.5A2.5 2.5 0 0 1 13 17.5H5.5A2.5 2.5 0 0 1 3 15V9a2.5 2.5 0 0 1 2-2.4M15.5 10.5l5-3v9l-3-1.8M3 3l18 18" />,
  screen: (
    <>
      <rect x="3" y="4.5" width="18" height="12.5" rx="2" />
      <path d="M8.5 20.5h7M12 17v3.5M12 13.5V8.5M9.5 11L12 8.5l2.5 2.5" />
    </>
  ),
  /** A phone's camera turned, front and back (design/calls.md 5.2). */
  flip: (
    <>
      <path d="M4 9a2 2 0 0 1 2-2h2l1.5-2h5L16 7h2a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z" />
      <path d="M9.2 12.6a2.9 2.9 0 0 1 5-1.7M14.8 13.4a2.9 2.9 0 0 1-5 1.7M14.6 9.2v1.9h-1.9M9.4 16.8v-1.9h1.9" />
    </>
  ),
  hangUp: <path d="M2.8 14.6c5.1-4.8 13.3-4.8 18.4 0l-1.9 2.7-3.9-1.4v-2.8a11 11 0 0 0-6.8 0v2.8l-3.9 1.4z" fill="currentColor" stroke="none" />,
  playFill: <path d="M7.5 5v14l11-7z" fill="currentColor" stroke="none" />,
  pauseFill: <path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" fill="currentColor" stroke="none" />,
};

export type IconName = keyof typeof shapes;

/** Whether a name written somewhere, an app's icon in its file, is one of the icons. */
export const isIconName = (name: string): name is IconName => Object.hasOwn(shapes, name);

export function Icon({ name }: { name: IconName }) {
  return (
    <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
      {shapes[name]}
    </svg>
  );
}
