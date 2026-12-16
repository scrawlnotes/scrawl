import { type ComputerAgent, dayOf, type ServerAgent } from '@scrawlnotes/core';
import { locale, t } from '@scrawlnotes/i18n';

// What an agent is, wherever it is connected (design/agent.md 8.1): its app, its name, and its
// connections as one. The list itself is read in agentStore.ts.

/** The apps Scrawl has the steps for. */
export type AgentApp = 'claude' | 'chatgpt' | 'gemini' | 'claude-code' | 'codex' | 'cursor' | 'antigravity';

/** What each app calls itself: to a server as it signs in, or to the command on a computer. */
const APP_CLIENTS: [AgentApp, RegExp][] = [
  ['claude-code', /^claude[- ]code\b/i],
  ['claude', /^claude([- ](ai|desktop))?$/i],
  ['chatgpt', /^(openai )?chatgpt\b/i],
  ['gemini', /^(google )?gemini$/i],
  ['codex', /^codex\b/i],
  ['cursor', /^cursor\b/i],
  ['antigravity', /^antigravity\b/i],
];

/** The names of the apps, as their makers write them. */
export const APP_NAMES: Record<AgentApp, string> = {
  claude: 'Claude',
  chatgpt: 'ChatGPT',
  gemini: 'Gemini',
  'claude-code': 'Claude Code',
  codex: 'Codex',
  cursor: 'Cursor',
  antigravity: 'Antigravity',
};

export const appOf = (client: string): AgentApp | null => APP_CLIENTS.find(([, names]) => names.test(client.trim()))?.[0] ?? null;

/** One of an agent's connections: to a server, or on this computer. */
export type AgentLink = { url: string; agent: ServerAgent } | { url: null; agent: ComputerAgent };
export type ServerLinkOf = Extract<AgentLink, { url: string }>;

/** An agent, once, however many places it is connected to. */
export interface OneAgent {
  name: string;
  app: AgentApp | null;
  links: AgentLink[];
  /** When it last did something anywhere, as a time; 0 when not known. */
  seen: number;
}

/** The name an agent goes by: its own, without the computer a name made on one carries. */
function nameOf({ url, agent }: AgentLink): string {
  const app = appOf(agent.client);
  const client = agent.client.trim() || t('agents.unnamedAgent');
  const own = url === null && agent.name === `${agent.client} (${agent.machine})` ? agent.client : agent.name?.trim() || client;
  return app && own === agent.client ? APP_NAMES[app] : own;
}

const seenOf = ({ url, agent }: AgentLink) => (url === null ? Date.parse(agent.seen ?? agent.created) || 0 : agent.seen);

/** The connections as the agents they are: the same name of the same app is one agent; the last one used first. */
export function oneEach(links: AgentLink[]): OneAgent[] {
  const found = new Map<string, OneAgent>();
  for (const link of links) {
    const name = nameOf(link);
    const app = appOf(link.agent.client);
    const key = `${app ?? link.agent.client.trim().toLowerCase()} ${name.toLowerCase()}`;
    const one = found.get(key);
    if (one) {
      one.links.push(link);
      one.seen = Math.max(one.seen, seenOf(link));
    } else found.set(key, { name, app, links: [link], seen: seenOf(link) });
  }
  return [...found.values()].sort((a, b) => b.seen - a.seen || a.name.localeCompare(b.name));
}

const linkId = (link: AgentLink) => `${link.url ?? ''} ${link.agent.id}`;
/** What an agent's page is opened by: its connections, so it stays the same page when it is renamed, or loses one of them. */
export const agentId = (agent: OneAgent) => agent.links.map(linkId).join('\n');
export const agentOf = (agents: OneAgent[], id: string) => agents.find((agent) => agent.links.some((link) => id.split('\n').includes(linkId(link))));

/**
 * What an app calls the Scrawl it is given, where each name is taken once: `scrawl` while there is
 * one to connect to, and with the server's host where there are more.
 */
export const addedAs = (url: string | null, more: boolean) => (url && more ? `scrawl-${new URL(url).host.replace(/^scrawl\./, '').replace(/[^a-z0-9]+/gi, '-').toLowerCase()}` : 'scrawl');

/** When an agent was last used: today, yesterday, a day. */
export function usedText(seen: number): string {
  if (!seen) return '';
  const today = dayOf(new Date());
  const day = dayOf(new Date(seen));
  if (day >= today) return t('agents.usedToday');
  const ago = Math.round((Date.parse(today) - Date.parse(day)) / 86_400_000);
  return ago === 1 ? t('agents.usedYesterday') : t('agents.used', { day: new Date(seen).toLocaleDateString(locale(), { month: 'short', day: 'numeric', ...(day.slice(0, 4) !== today.slice(0, 4) && { year: 'numeric' }) }) });
}
