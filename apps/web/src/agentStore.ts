import { type ComputerAgent, RemoteSignedOut, type ServerAgent } from '@scrawlnotes/core';
import { t } from '@scrawlnotes/i18n';
import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { oneEach } from './agentList';
import { serverFailure } from './ServerConnect';
import { hostOf, type KnownServer, serverAccount, useKnownServers } from './servers';
import { setWakeable } from './wakeable';

// The person's agents, each once, wherever they are connected (design/agent.md 8.1): on this
// computer and on each server this device is signed in to. Settings › Agents, an agent's own page
// and the steps that connect one read the same list, so what changes on one shows on the others.

interface Known {
  /** Null until the server has answered, or could not. */
  agents: ServerAgent[] | null;
  error: string | null;
}

let known: Record<string, Known> = {};
/** The agents of this computer; null until they are read. */
let here: ComputerAgent[] | null = null;
const listeners = new Set<() => void>();
const heard = () => listeners.forEach((listener) => listener());
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

export async function loadServerAgents(url: string): Promise<ServerAgent[] | null> {
  const host = hostOf(url);
  try {
    const agents = await serverAccount(url).agents();
    setWakeable(url, agents);
    known = { ...known, [url]: { agents, error: null } };
    heard();
    return agents;
  } catch (failure) {
    known = { ...known, [url]: { agents: known[url]?.agents ?? [], error: failure instanceof RemoteSignedOut ? t('server.signInAgain', { host }) : serverFailure(failure, host) } };
    heard();
    return null;
  }
}

/** Does something to a server's agents, then reads them again; what it refuses is said with the server's error. */
export async function onServerAgents(url: string, run: (account: ReturnType<typeof serverAccount>) => Promise<unknown>) {
  try {
    await run(serverAccount(url));
    await loadServerAgents(url);
  } catch (failure) {
    known = { ...known, [url]: { agents: known[url]?.agents ?? [], error: serverFailure(failure, hostOf(url)) } };
    heard();
  }
}

const listOf = (servers: KnownServer[], computer: ComputerAgent[] | null) =>
  oneEach([
    ...servers.flatMap(({ url }) => (known[url]?.agents ?? []).map((agent) => ({ url, agent }))),
    ...(computer ?? []).map((agent) => ({ url: null, agent })),
  ]);

/** The person's agents as they were last read, read again by whoever shows them with `useAgents`. */
export function useKnownAgents() {
  const servers = useKnownServers();
  useSyncExternalStore(subscribe, () => known);
  const computer = useSyncExternalStore(subscribe, () => here);
  return {
    servers,
    agents: listOf(servers, computer),
    /** Every place has answered, or said why not. */
    ready: servers.every(({ url }) => known[url]),
    errors: servers.flatMap(({ url }) => known[url]?.error ?? []),
  };
}

/** The same, read as it opens; `load` gives this computer's agents on the desktop. */
export function useAgents(load?: () => Promise<ComputerAgent[]>) {
  const list = useKnownAgents();
  const urls = list.servers.map(({ url }) => url).join(' ');
  const reload = useCallback(async () => {
    await Promise.all([
      ...urls.split(' ').filter(Boolean).map(loadServerAgents),
      load?.().then(
        (agents) => {
          here = agents;
          heard();
        },
        () => undefined,
      ),
    ]);
  }, [urls, load]);
  useEffect(() => {
    void reload();
  }, [reload]);
  return { ...list, reload };
}
