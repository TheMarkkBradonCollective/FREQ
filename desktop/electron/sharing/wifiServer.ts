import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';
import { app } from 'electron';
import { addLanListener, isLanAudioLive } from './lanAudio';
import { applyLiveAction, ingestCallerPcm, ingestDeskPcm, publicLiveShow } from '../live/session';
import { deleteChat, hasDesk, joinDesk, leaveDesk, listDesks, clearDesks, listChat, postChat, readCrewDesk, readMicDesk, readMix, readShowLine, readStationCard, readAirState, roleOfDesk, touchDesk, writeCrewDesk, writeMicDesk, writeMix, writeShowLine, writeStationCard, writeAirState, type DeskRole } from './deskLink';
import { joinAllowed } from '../../../shared/broadcastSession';

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

export interface WifiShareStatus {
  running: boolean;
  port: number;
  urls: string[];
  error?: string;
}

let server: http.Server | null = null;
let boundPort = 0;

export function listLanIPv4(): string[] {
  const ips: string[] = [];
  for (const entries of Object.values(os.networkInterfaces())) {
    for (const entry of entries ?? []) {
      const family = entry.family as string | number;
      const isV4 = family === 'IPv4' || family === 4;
      if (isV4 && !entry.internal) ips.push(entry.address);
    }
  }
  return ips;
}

function webRoot(): string {
  if (app.isPackaged) return path.join(process.resourcesPath, 'web');
  return path.join(__dirname, '../../dist');
}

function sendFile(res: http.ServerResponse, filePath: string) {
  const ext = path.extname(filePath).toLowerCase();
  res.writeHead(200, { 'Content-Type': MIME[ext] ?? 'application/octet-stream' });
  fs.createReadStream(filePath).pipe(res);
}

function serve(root: string, req: http.IncomingMessage, res: http.ServerResponse) {
  const raw = (req.url ?? '/').split('?')[0];
  let decoded = '/';
  try {
    decoded = decodeURIComponent(raw);
  } catch {
    res.writeHead(400).end('Bad request');
    return;
  }

  if (decoded === '/api/caller-pcm') {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    if (req.method === 'OPTIONS') {
      res.writeHead(204).end();
      return;
    }
    if (req.method !== 'POST') {
      res.writeHead(405).end();
      return;
    }
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    const clientId = url.searchParams.get('clientId') ?? '';
    const rate = Number(url.searchParams.get('rate') || 44100);
    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > 65536) req.destroy();
      else chunks.push(chunk);
    });
    req.on('end', () => {
      const ok = ingestCallerPcm(clientId, Buffer.concat(chunks), rate);
      res.writeHead(ok ? 204 : 403, { 'Access-Control-Allow-Origin': '*' });
      res.end();
    });
    return;
  }

  if (decoded === '/api/desk') {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    if (req.method === 'OPTIONS') {
      res.writeHead(204).end();
      return;
    }
    if (req.method === 'GET') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, port: boundPort, localhost: `http://127.0.0.1:${boundPort}`, desks: listDesks(), generation: readAirState()?.generation ?? 0, joinOpen: readAirState()?.joinOpen ?? true }));
      return;
    }
    if (req.method === 'POST') {
      const chunks: Buffer[] = [];
      req.on('data', (chunk: Buffer) => chunks.push(chunk));
      req.on('end', () => {
        try {
          const body = JSON.parse(Buffer.concat(chunks).toString() || '{}') as {
            op?: string;
            id?: string;
            role?: DeskRole;
            name?: string;
            note?: string;
            key?: string;
            handle?: string;
            username?: string;
            extended?: boolean;
            on?: boolean;
          };
          if (body.op === 'clear') {
            clearDesks();
            const air = readAirState();
            if (air) writeAirState({ ...air, ready: [], at: Date.now() });
            res.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
            res.end(JSON.stringify({ ok: true }));
            return;
          }
          if (body.op === 'ready' && body.id) {
            const role = roleOfDesk(body.id);
            const air = readAirState();
            if (!role || !air || air.phase !== 'pre-stream') {
              res.writeHead(403, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
              res.end(JSON.stringify({ ok: false, error: 'Ready is only available in pre-stream.' }));
              return;
            }
            const ready = new Set(air.ready);
            if (body.on) ready.add(body.id);
            else ready.delete(body.id);
            writeAirState({ ...air, ready: [...ready], at: Date.now() });
            res.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
            res.end(JSON.stringify({ ok: true, ready: [...ready] }));
            return;
          }
          const joinRole = body.role === 'host' || body.role === 'dj' || body.role === 'production' || body.role === 'broadcast' || body.role === 'digital' || body.role === 'moderator';
          if (body.op === 'join' && joinRole && body.role) {
            const denied = joinAllowed(readAirState(), {
              key: body.key ?? '',
              handle: body.handle ?? '',
              username: body.username ?? body.name ?? '',
              role: body.role === 'moderator' ? 'moderation' : body.role,
              deskExtended: Boolean(body.extended),
            });
            if (denied) {
              res.writeHead(403, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
              res.end(JSON.stringify({ ok: false, error: denied }));
              return;
            }
            const desk = joinDesk(body.role, body.username || body.name || body.role);
            res.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
            res.end(JSON.stringify({ ok: true, desk, generation: readAirState()?.generation ?? 0 }));
            return;
          }
          if (body.op === 'leave' && body.id) {
            leaveDesk(body.id);
            const air = readAirState();
            if (air) writeAirState({ ...air, ready: air.ready.filter((id) => id !== body.id), at: Date.now() });
            res.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
            res.end(JSON.stringify({ ok: true }));
            return;
          }
          if (body.op === 'touch' && body.id && touchDesk(body.id, body.note)) {
            res.writeHead(204, { 'Access-Control-Allow-Origin': '*' }).end();
            return;
          }
          res.writeHead(400, { 'Access-Control-Allow-Origin': '*' }).end('{}');
        } catch {
          res.writeHead(400).end('{}');
        }
      });
      return;
    }
    res.writeHead(405).end();
    return;
  }

  if (decoded === '/api/desk-pcm') {
    res.setHeader('Access-Control-Allow-Origin', '*');
    if (req.method === 'OPTIONS') {
      res.writeHead(204).end();
      return;
    }
    if (req.method !== 'POST') {
      res.writeHead(405).end();
      return;
    }
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    const id = url.searchParams.get('id') ?? '';
    const rate = Number(url.searchParams.get('rate') || 48000);
    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > 256000) req.destroy();
      else chunks.push(chunk);
    });
    req.on('end', () => {
      if (!hasDesk(id)) {
        res.writeHead(403, { 'Access-Control-Allow-Origin': '*' }).end();
        return;
      }
      const role = roleOfDesk(id);
      if (role !== 'dj' && role !== 'production') {
        res.writeHead(403, { 'Access-Control-Allow-Origin': '*' }).end();
        return;
      }
      touchDesk(id);
      ingestDeskPcm(Buffer.concat(chunks), rate, role);
      res.writeHead(204, { 'Access-Control-Allow-Origin': '*' }).end();
    });
    return;
  }

  if (decoded === '/api/show') {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    if (req.method === 'OPTIONS') {
      res.writeHead(204).end();
      return;
    }
    if (req.method === 'GET') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(readShowLine()));
      return;
    }
    if (req.method === 'POST') {
      const chunks: Buffer[] = [];
      req.on('data', (chunk: Buffer) => chunks.push(chunk));
      req.on('end', () => {
        try {
          const body = JSON.parse(Buffer.concat(chunks).toString() || '{}') as { title?: string; subtitle?: string };
          const next = writeShowLine(body);
          res.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
          res.end(JSON.stringify(next));
        } catch {
          res.writeHead(400).end('{}');
        }
      });
      return;
    }
    res.writeHead(405).end();
    return;
  }

  if (decoded === '/api/mics') {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    if (req.method === 'OPTIONS') {
      res.writeHead(204).end();
      return;
    }
    if (req.method === 'GET') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(readMicDesk()));
      return;
    }
    if (req.method === 'POST') {
      const chunks: Buffer[] = [];
      req.on('data', (chunk: Buffer) => chunks.push(chunk));
      req.on('end', () => {
        try {
          const body = JSON.parse(Buffer.concat(chunks).toString() || '{}') as unknown;
          const next = writeMicDesk(body);
          res.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
          res.end(JSON.stringify(next));
        } catch {
          res.writeHead(400).end('{}');
        }
      });
      return;
    }
    res.writeHead(405).end();
    return;
  }

  if (decoded === '/api/mix') {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    if (req.method === 'OPTIONS') {
      res.writeHead(204).end();
      return;
    }
    if (req.method === 'GET') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(readMix()));
      return;
    }
    if (req.method === 'POST') {
      const chunks: Buffer[] = [];
      req.on('data', (chunk: Buffer) => chunks.push(chunk));
      req.on('end', () => {
        try {
          const body = JSON.parse(Buffer.concat(chunks).toString() || '{}') as { dj?: number; master?: number };
          const next = writeMix(body);
          res.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
          res.end(JSON.stringify(next));
        } catch {
          res.writeHead(400).end('{}');
        }
      });
      return;
    }
    res.writeHead(405).end();
    return;
  }

  if (decoded === '/api/station') {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    if (req.method === 'OPTIONS') {
      res.writeHead(204).end();
      return;
    }
    if (req.method === 'GET') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(readStationCard()));
      return;
    }
    if (req.method === 'POST') {
      const chunks: Buffer[] = [];
      req.on('data', (chunk: Buffer) => chunks.push(chunk));
      req.on('end', () => {
        try {
          const body = JSON.parse(Buffer.concat(chunks).toString() || '{}') as unknown;
          const next = writeStationCard(body, readShowLine().title.trim() || 'My Station');
          res.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
          res.end(JSON.stringify(next));
        } catch {
          res.writeHead(400).end('{}');
        }
      });
      return;
    }
    res.writeHead(405).end();
    return;
  }

  if (decoded === '/api/crew-desk') {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    if (req.method === 'OPTIONS') {
      res.writeHead(204).end();
      return;
    }
    if (req.method === 'GET') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(readCrewDesk()));
      return;
    }
    if (req.method === 'POST') {
      const chunks: Buffer[] = [];
      req.on('data', (chunk: Buffer) => chunks.push(chunk));
      req.on('end', () => {
        try {
          const next = writeCrewDesk(JSON.parse(Buffer.concat(chunks).toString() || '{}') as unknown);
          res.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
          res.end(JSON.stringify(next));
        } catch {
          res.writeHead(400).end('{}');
        }
      });
      return;
    }
    res.writeHead(405).end();
    return;
  }

      if (decoded === '/api/chat') {
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
      if (req.method === 'OPTIONS') {
        res.writeHead(204).end();
        return;
      }
      if (req.method === 'DELETE') {
        const id = new URL(req.url ?? '/', 'http://127.0.0.1').searchParams.get('id') ?? '';
        const ok = deleteChat(id);
        res.writeHead(ok ? 200 : 404, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
        res.end(JSON.stringify({ ok }));
        return;
      }
      if (req.method === 'GET') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ messages: listChat() }));
      return;
    }
    if (req.method === 'POST') {
      const chunks: Buffer[] = [];
      req.on('data', (chunk: Buffer) => chunks.push(chunk));
      req.on('end', () => {
        try {
          const body = JSON.parse(Buffer.concat(chunks).toString() || '{}') as { user?: string; text?: string; from?: string };
          const from = body.from === 'producer' ? 'producer' : 'listener';
          const line = postChat(body.user ?? '', body.text ?? '', from);
          res.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
          res.end(JSON.stringify({ ok: true, message: line }));
        } catch {
          res.writeHead(400).end('{}');
        }
      });
      return;
    }
    res.writeHead(405).end();
    return;
  }

  if (decoded === '/api/broadcast') {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    if (req.method === 'OPTIONS') {
      res.writeHead(204).end();
      return;
    }
    if (req.method === 'GET') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(readAirState()));
      return;
    }
    if (req.method === 'POST') {
      const chunks: Buffer[] = [];
      req.on('data', (chunk: Buffer) => chunks.push(chunk));
      req.on('end', () => {
        try {
          const next = writeAirState(JSON.parse(Buffer.concat(chunks).toString() || '{}') as unknown);
          res.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
          res.end(JSON.stringify(next));
        } catch {
          res.writeHead(400).end('{}');
        }
      });
      return;
    }
    res.writeHead(405).end();
    return;
  }

  if (decoded === '/api/studio') {
    res.setHeader('Access-Control-Allow-Origin', '*');
    if (req.method === 'OPTIONS') {
      res.writeHead(204).end();
      return;
    }
    if (req.method === 'GET') {
      const show = publicLiveShow();
      const card = readStationCard();
      const playing = show.channels?.find((ch) => ch.playing && ch.title && ch.title !== 'Empty')?.title?.trim();
      const queued = show.playlist?.[0]?.title?.trim();
      const title = card?.name?.trim() || readShowLine().title.trim() || queued || 'FREQ Host Studio';
      const nowPlaying = card?.shown.nowPlaying !== false;
      const currentTrack = nowPlaying ? playing || queued || '' : '';
      res.writeHead(200, { 'Content-Type': 'application/json' });
      const clips = readCrewDesk().clips
        .filter((clip) => clip.publish && clip.title.trim())
        .map((clip) => ({ id: clip.id, title: clip.title, note: clip.note }));
      const air = readAirState();
      res.end(
        JSON.stringify({
          channel: 'local',
          purpose: 'testing',
          live: air?.phase === 'on-air' ? isLanAudioLive() : air ? false : isLanAudioLive(),
          phase: air?.phase === 'on-air' ? 'on-air' : air?.phase === 'day-closed' ? 'day-closed' : 'pre-stream',
          joinOpen: air?.joinOpen ?? false,
          handle: air?.handle ?? '',
          hidden: air?.phase === 'day-closed',
          port: boundPort,
          title,
          clips,
          ...(card
            ? {
                host: card.host,
                genre: card.genre,
                description: card.description,
                currentTrack,
                crew: card.shown.crew ? card.crew : [],
                shown: card.shown,
              }
            : {}),
        }),
      );
      return;
    }
    res.writeHead(405).end();
    return;
  }

  if (decoded === '/api/live') {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    if (req.method === 'OPTIONS') {
      res.writeHead(204).end();
      return;
    }
    if (req.method === 'GET') {
      const clientId = new URL(req.url ?? '/', 'http://127.0.0.1').searchParams.get('clientId') ?? undefined;
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(publicLiveShow(clientId ?? undefined)));
      return;
    }
    if (req.method === 'POST') {
      const chunks: Buffer[] = [];
      req.on('data', (chunk) => chunks.push(chunk));
      req.on('end', () => {
        try {
          const body = JSON.parse(Buffer.concat(chunks).toString() || '{}') as Record<string, unknown> & { type: string };
          const result = applyLiveAction(body, false);
          res.writeHead(result.ok ? 200 : 400, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
          res.end(JSON.stringify({ ...result, show: publicLiveShow(String(body.clientId || '')) }));
        } catch {
          res.writeHead(400).end('{}');
        }
      });
      return;
    }
  }

  if (decoded === '/live.mp3') {
    const air = readAirState();
    if ((air && air.phase !== 'on-air') || !isLanAudioLive()) {
      res.writeHead(503, { 'Content-Type': 'text/plain', 'Access-Control-Allow-Origin': '*' });
      res.end('Station is not on air');
      return;
    }
    addLanListener(res);
    return;
  }
  const relative = decoded.replace(/^\/+/, '');
  const resolved = path.normalize(path.join(root, relative));
  const rootWithSep = root.endsWith(path.sep) ? root : `${root}${path.sep}`;
  if (resolved !== root && !resolved.startsWith(rootWithSep)) {
    res.writeHead(403).end('Forbidden');
    return;
  }

  let filePath = resolved;
  if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
    filePath = path.join(filePath, 'index.html');
  }

  if (!fs.existsSync(filePath)) {
    if (path.extname(relative)) {
      res.writeHead(404).end('Not found');
      return;
    }
    filePath = path.join(root, 'index.html');
  }

  if (!fs.existsSync(filePath)) {
    res.writeHead(404).end('FREQ web build is missing. Run npm run build in the project root.');
    return;
  }

  sendFile(res, filePath);
}

export function wifiShareStatus(): WifiShareStatus {
  const urls = server ? listLanIPv4().map((ip) => `http://${ip}:${boundPort}`) : [];
  return { running: Boolean(server), port: boundPort, urls };
}

function listen(port: number, root: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const next = http.createServer((req, res) => serve(root, req, res));
    next.once('error', reject);
    next.listen(port, '0.0.0.0', () => {
      const address = next.address();
      boundPort = typeof address === 'object' && address ? address.port : port;
      server = next;
      resolve();
    });
  });
}

export async function startWifiShare(): Promise<WifiShareStatus> {
  if (server) return wifiShareStatus();
  const root = webRoot();
  try {
    await listen(8787, root);
  } catch {
    await listen(0, root);
  }
  return wifiShareStatus();
}

export function stopWifiShare(): WifiShareStatus {
  server?.close();
  server = null;
  boundPort = 0;
  return wifiShareStatus();
}
