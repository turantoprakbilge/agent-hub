import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveWorkspace } from './ide.mjs';

const root = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const ptyModulePath = join(root, 'runtime', 'openclaw', 'node_modules', '@lydell', 'node-pty');
const maxSessions = 6;
const maxBacklogChars = 32768;
const idleTimeoutMs = 30 * 60 * 1000;

let cachedPty = undefined;
const sessions = new Map();

function loadPty() {
  if (cachedPty !== undefined) return cachedPty;
  try {
    cachedPty = existsSync(ptyModulePath) ? require(ptyModulePath) : null;
  } catch {
    cachedPty = null;
  }
  return cachedPty;
}

export function ptyAvailable() {
  return Boolean(loadPty()?.spawn);
}

function buildPtyEnv() {
  const localAppData = process.env.LOCALAPPDATA || '';
  const extraDirs = [
    join(root, 'runtime', 'node-v24.22.1-win-x64'),
    join(root, 'runtime', 'bin'),
    join(localAppData, 'Programs', 'OpenAI', 'Codex', 'bin'),
    join(localAppData, 'agy', 'bin'),
    join(localAppData, 'hermes', 'bin'),
  ].filter(dir => dir && existsSync(dir));

  const currentPath = process.env.PATH || process.env.Path || '';
  const mergedPath = [...extraDirs, currentPath].filter(Boolean).join(';');
  return {
    ...process.env,
    PATH: mergedPath,
    Path: mergedPath,
    TERM: 'xterm-256color',
    COLORTERM: 'truecolor',
  };
}

function clampDim(value, min, max, fallback) {
  const num = Number.parseInt(value, 10);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, num));
}

function broadcast(session, payload) {
  const line = `${JSON.stringify(payload)}\n`;
  for (const res of session.clients) {
    if (!res.writableEnded) res.write(line);
  }
}

function resetIdleTimer(session) {
  clearTimeout(session.idleTimer);
  session.idleTimer = setTimeout(() => {
    closePtySession(session.id);
  }, idleTimeoutMs);
  session.idleTimer.unref?.();
}

export async function createPtySession(workspaceRoot, cols = 100, rows = 24) {
  const pty = loadPty();
  if (!pty?.spawn) throw new Error('ConPTY (node-pty) modülü bu ortamda kullanılamıyor.');
  const ws = await resolveWorkspace(workspaceRoot);
  const safeCols = clampDim(cols, 20, 300, 100);
  const safeRows = clampDim(rows, 6, 120, 24);

  if (sessions.size >= maxSessions) {
    const oldestId = sessions.keys().next().value;
    if (oldestId) closePtySession(oldestId);
  }

  const id = randomBytes(12).toString('hex');
  const term = pty.spawn('powershell.exe', ['-NoLogo'], {
    name: 'xterm-256color',
    cols: safeCols,
    rows: safeRows,
    cwd: ws,
    env: buildPtyEnv(),
    useConpty: true,
  });

  const session = {
    id,
    pty: term,
    cwd: ws,
    cols: safeCols,
    rows: safeRows,
    clients: new Set(),
    backlog: '',
    exited: false,
    exitCode: null,
    idleTimer: null,
  };

  term.onData(chunk => {
    resetIdleTimer(session);
    session.backlog += chunk;
    if (session.backlog.length > maxBacklogChars) {
      session.backlog = session.backlog.slice(-maxBacklogChars);
    }
    broadcast(session, { data: chunk });
  });

  term.onExit(({ exitCode }) => {
    session.exited = true;
    session.exitCode = exitCode ?? 0;
    clearTimeout(session.idleTimer);
    broadcast(session, { exit: session.exitCode });
    for (const res of session.clients) {
      if (!res.writableEnded) res.end();
    }
    session.clients.clear();
    sessions.delete(id);
  });

  resetIdleTimer(session);
  sessions.set(id, session);
  return { ok: true, id, cwd: ws, cols: safeCols, rows: safeRows, backend: 'conpty' };
}

export function streamPtySession(id, req, res) {
  const session = sessions.get(id);
  if (!session) throw new Error('Terminal oturumu bulunamadı.');

  res.writeHead(200, {
    'Content-Type': 'application/x-ndjson; charset=utf-8',
    'Cache-Control': 'no-store',
  });

  if (session.backlog) {
    res.write(`${JSON.stringify({ data: session.backlog })}\n`);
  }
  if (session.exited) {
    res.write(`${JSON.stringify({ exit: session.exitCode ?? 0 })}\n`);
    res.end();
    return;
  }

  session.clients.add(res);
  resetIdleTimer(session);
  const cleanup = () => session.clients.delete(res);
  req.once('close', cleanup);
  res.once('close', cleanup);
}

export function writePtySession(id, data) {
  const session = sessions.get(id);
  if (!session || session.exited) throw new Error('Aktif terminal oturumu yok.');
  if (typeof data !== 'string' || data.length > 32768) throw new Error('Geçersiz terminal girdisi.');
  resetIdleTimer(session);
  session.pty.write(data);
  return { ok: true };
}

export function resizePtySession(id, cols, rows) {
  const session = sessions.get(id);
  if (!session || session.exited) return { ok: false };
  const safeCols = clampDim(cols, 20, 300, session.cols);
  const safeRows = clampDim(rows, 6, 120, session.rows);
  if (safeCols !== session.cols || safeRows !== session.rows) {
    session.cols = safeCols;
    session.rows = safeRows;
    try { session.pty.resize(safeCols, safeRows); } catch {}
  }
  return { ok: true, cols: safeCols, rows: safeRows };
}

export function closePtySession(id) {
  const session = sessions.get(id);
  if (!session) return { ok: false };
  clearTimeout(session.idleTimer);
  sessions.delete(id);
  try { session.pty.kill(); } catch {}
  for (const res of session.clients) {
    if (!res.writableEnded) res.end();
  }
  session.clients.clear();
  return { ok: true };
}

export function closeAllPtySessions() {
  for (const id of [...sessions.keys()]) closePtySession(id);
}
