import { serve } from '@hono/node-server';
import { WebSocketServer } from 'ws';
import { backup, backups, NoSuchBackup, restore } from './backup';
import { join } from 'node:path';
import { addressProblem, configFromEnv, dataProblem, isLocal, VERSION } from './config';
import { exportSpace, NoSuchSpace } from './export';
import { LiveKit, liveKitKeys } from './livekit';
import { makeServer } from './server';
import { ffmpegTools } from './video';

// `scrawl-server` runs the server; `scrawl-server backup` makes a backup of a running one;
// `scrawl-server restore <backup>` puts one back, with the server stopped; `scrawl-server export
// <space> [file]` zips a space as it is now.

const config = configFromEnv();
const [command = 'serve', ...rest] = process.argv.slice(2);
const cannotWrite = dataProblem(config.data);
if (cannotWrite) {
  console.error(cannotWrite);
  process.exit(1);
}

if (command === 'backup') {
  const at = await backup(config);
  console.log(`Backup made: ${at}`);
} else if (command === 'restore') {
  const [which] = rest;
  if (!which) {
    const all = backups(config);
    console.log(all.length ? ['Which backup? scrawl-server restore <backup>', ...all.map((each) => `  ${each}`)].join('\n') : 'There are no backups yet.');
    process.exit(all.length ? 1 : 0);
  }
  try {
    console.log(`Restored: ${restore(config, which)}. Start the server again.`);
  } catch (error) {
    if (!(error instanceof NoSuchBackup)) throw error;
    console.error(error.message);
    process.exit(1);
  }
} else if (command === 'export') {
  const [which, out] = rest;
  if (!which) {
    console.error('Which space? scrawl-server export <space name or id> [file.zip]');
    process.exit(1);
  }
  try {
    console.log(`Exported: ${await exportSpace(config, which, out)}`);
  } catch (error) {
    if (!(error instanceof NoSuchSpace)) throw error;
    console.error(error.message);
    process.exit(1);
  }
} else if (command === 'serve') {
  const problem = addressProblem(config.url);
  if (problem) {
    console.error(problem);
    process.exit(1);
  }
  // A server tried on this computer reads links' pages on it too; one on the internet never reads its own network's.
  // LiveKit carries calls beside the server, unless they are off (design/calls.md 8.1).
  const livekit = config.calls ? new LiveKit(liveKitKeys(join(config.data, 'livekit-keys.json')), { data: config.data, ip: config.callsIp, local: isLocal(config.url), port: config.port }) : null;
  livekit?.start();
  const server = makeServer(config, { videoTools: await ffmpegTools(), links: { loopback: isLocal(config.url) }, callServer: livekit });
  // The morning's notification of work due (design/notifications.md 5).
  server.due.start();
  // A meeting's reminder five minutes before it starts (design/calls.md 3.4).
  server.meetings.start();
  // Watches that ended without being renewed, told to their owners (design/agent-wake.md 15).
  server.wakes.start();
  // Whether a newer version is out, for the app to tell the owner and admins.
  server.updates.start();
  // Videos sent before, or left half done when it stopped, are looked at now (design/chat.md 27).
  void server.chats.lookAtVideos();
  // So are links left unread (design/chat.md 29).
  void server.chats.lookAtLinks();
  const sockets = new WebSocketServer({ noServer: true });
  const http = serve({ fetch: server.app.fetch, port: config.port, websocket: { server: sockets } }, () => {
    console.log(`Scrawl server ${VERSION} at ${config.url} (port ${config.port}, data in ${config.data})`);
    if (server.accounts.isNew()) console.log(`New server: connect to ${config.url} from Scrawl within an hour to set it up. The first to connect becomes its owner.`);
  });
  const stop = () => {
    server.due.stop();
    server.meetings.stop();
    server.wakes.stop();
    server.live.stop();
    server.calls.stop();
    server.guests.stop();
    livekit?.stop();
    // Open live connections would keep the server from closing; their devices connect again.
    for (const socket of sockets.clients) socket.terminate();
    sockets.close();
    http.close(() => {
      server.db.close();
      process.exit(0);
    });
  };
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);
} else {
  console.error(`Unknown command: ${command}. Use "serve", "backup", "restore <backup>" or "export <space>".`);
  process.exit(1);
}
