// What opens the window that reads a Markdown file (MarkdownFile.tsx), apart from its drawing: the session asks for it too.

export const isMarkdownFile = (name: string) => /\.(md|markdown)$/i.test(name);

export interface MarkdownFile {
  name: string;
  size?: number;
  read: () => Promise<Blob>;
  /** On desktop, for one kept on this computer: shows it in its folder, in place of Download. */
  reveal?: () => void;
}

let show: ((file: MarkdownFile) => void) | null = null;
/** The window, once it is there: what draws a file asked for. */
export const setMarkdownWindow = (next: typeof show) => {
  show = next;
};

/** Opens the window over whatever is on screen. */
export const openMarkdownFile = (file: MarkdownFile) => show?.(file);
