import type { ServerResponse } from 'http';

const clients = new Set<ServerResponse>();
let live = false;

export function isLanAudioLive(): boolean {
  return live;
}

export function setLanAudioLive(next: boolean) {
  live = next;
  if (!next) {
    for (const client of clients) {
      if (!client.writableEnded) client.end();
    }
    clients.clear();
  }
}

export function addLanListener(res: ServerResponse) {
  res.writeHead(200, {
    'Content-Type': 'audio/mpeg',
    'Cache-Control': 'no-cache, no-store',
    Connection: 'keep-alive',
    'Access-Control-Allow-Origin': '*',
  });
  clients.add(res);
  res.on('close', () => {
    clients.delete(res);
  });
}

export function pushLanAudio(chunk: Buffer) {
  if (!live || chunk.length === 0) return;
  for (const client of clients) {
    if (!client.writableEnded) client.write(chunk);
  }
}
