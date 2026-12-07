import { execFile, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { dirname, extname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { gatewayCapacity, gatewayStatus, listModels, streamChat } from './gateways.mjs';

const run = promisify(execFile);
const root = dirname(fileURLToPath(import.meta.url));
const home = resolve(process.env.USERPROFILE || root);
const appData = process.env.LOCALAPPDATA || '';
const codexExe = join(appData, 'Programs', 'OpenAI', 'Codex', 'bin', 'codex.exe');
const agyExe = join(appData, 'agy', 'bin', 'agy.exe');
const codexCacheFile = join(home, '.codex', 'models_cache.json');
const codexConfigFile = join(home, '.codex', 'config.toml');

const maxFileBytes = 512 * 1024;
const maxSearchResults = 60;
const validModel = /^[a-zA-Z0-9._:/-]{1,160}$/;
const hiddenTreeDirs = new Set(['node_modules', '.git', '.venv', 'venv', '__pycache__', '.next', 'dist', 'build', '.playwright-mcp']);
const excludedWorkspaces = new Set(['AppData', 'Contacts', 'Favorites', 'Links', 'Music', 'Pictures', 'Saved Games', 'Searches', 'Videos', 'OneDrive']);
const blockedSubpaths = ['.ssh', '.gnupg', '.aws', '.codex', '.openclaw', '.nanobot', join('AgentHub', 'runtime', 'vault')].map(p => resolve(home, p).toLowerCase());

const presetApiModels = {
  vercel: [
    { id: 'anthropic/claude-sonnet-4.5', name: 'Anthropic: Claude Sonnet 4.5' },
    { id: 'openai/gpt-5.2', name: 'OpenAI: GPT-5.2' },
    { id: 'google/gemini-2.5-pro', name: 'Google: Gemini 2.5 Pro' },
  ],
  openrouter: [
    { id: 'anthropic/claude-sonnet-4.5', name: 'Anthropic: Claude Sonnet 4.5' },
    { id: 'openai/gpt-5', name: 'OpenAI: GPT-5' },
    { id: 'google/gemini-2.5-pro', name: 'Google: Gemini 2.5 Pro' },
  ],
  google: [
    { id: 'gemini-2.5-pro', name: 'Gemini 2.5 Pro' },
    { id: 'gemini-2.5-flash', name: 'Gemini 2.5 Flash' },
    { id: 'gemini-2.5-flash-lite', name: 'Gemini 2.5 Flash Lite' },
  ],
  openai: [
    { id: 'gpt-5.2', name: 'GPT-5.2' },
    { id: 'gpt-5-mini', name: 'GPT-5 Mini' },
    { id: 'o4-mini', name: 'o4-mini' },
  ],
  anthropic: [
    { id: 'claude-sonnet-4-5', name: 'Claude Sonnet 4.5' },
    { id: 'claude-opus-4-1', name: 'Claude Opus 4.1' },
  ],
  xai: [
    { id: 'grok-4', name: 'Grok 4' },
    { id: 'grok-3-mini', name: 'Grok 3 Mini' },
  ],
  groq: [
    { id: 'llama-3.3-70b-versatile', name: 'Llama 3.3 70B Versatile' },
    { id: 'qwen/qwen3-32b', name: 'Qwen 3 32B' },
  ],
};

function isInside(basePath, targetPath) {
  const rel = relative(basePath, targetPath);
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel));
}

function assertSafeTarget(targetPath) {
  if (!isInside(home, targetPath)) throw new Error('Çalışma alanı yalnızca kullanıcı dizini içinde açılabilir.');
  const lower = targetPath.toLowerCase();
  if (blockedSubpaths.some(blocked => lower === blocked || lower.startsWith(`${blocked}\\`))) {
    throw new Error('Güvenlik nedeniyle kimlik bilgisi veya kasa dizinlerine erişilemez.');
  }
}

/** Resolve and validate a workspace root path inside USERPROFILE. */
export async function resolveWorkspace(rawPath) {
  const candidate = typeof rawPath === 'string' && rawPath.trim() ? resolve(home, rawPath.trim()) : root;
  assertSafeTarget(candidate);
  const info = await stat(candidate).catch(() => null);
  if (!info || !info.isDirectory()) throw new Error('Geçerli bir çalışma alanı klasörü bulunamadı.');
  return candidate;
}

/** Resolve and validate a file or directory path inside a workspace root. */
export async function resolveWorkspacePath(workspaceRoot, relPath = '', requireExisting = false) {
  const ws = await resolveWorkspace(workspaceRoot);
  if (typeof relPath !== 'string' || relPath.includes('\0')) throw new Error('Geçersiz dosya yolu.');
  const cleanRel = relPath.trim().replace(/^[/\\]+/, '');
  const target = cleanRel ? resolve(ws, cleanRel) : ws;
  if (!isInside(ws, target)) throw new Error('Dosya yolu çalışma alanı dışına çıkamaz.');
  assertSafeTarget(target);
  if (requireExisting) {
    const info = await stat(target).catch(() => null);
    if (!info) throw new Error('Dosya veya klasör bulunamadı.');
  }
  return { ws, rel: relative(ws, target).replace(/\\/g, '/'), target };
}

/** List recommended user project folders under USERPROFILE. */
export async function listWorkspaces() {
  const entries = await readdir(home, { withFileTypes: true }).catch(() => []);
  const items = [{ name: 'AgentHub', path: root, default: true }];
  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name.startsWith('.') || excludedWorkspaces.has(entry.name) || entry.name === 'AgentHub') continue;
    items.push({ name: entry.name, path: join(home, entry.name), default: false });
  }
  return { root, workspaces: items.sort((a, b) => Number(b.default) - Number(a.default) || a.name.localeCompare(b.name)) };
}

/** List direct entries of a workspace subdirectory, directories first. */
export async function listTree(workspaceRoot, relDir = '', includeHidden = false) {
  const { ws, rel, target } = await resolveWorkspacePath(workspaceRoot, relDir, true);
  const entries = await readdir(target, { withFileTypes: true });
  const mapped = [];
  for (const entry of entries) {
    if (!includeHidden && entry.isDirectory() && hiddenTreeDirs.has(entry.name)) continue;
    const childTarget = join(target, entry.name);
    const childRel = rel ? `${rel}/${entry.name}` : entry.name;
    let size = 0;
    if (entry.isFile()) {
      const info = await stat(childTarget).catch(() => null);
      size = info?.size || 0;
    }
    mapped.push({
      name: entry.name,
      path: childRel,
      kind: entry.isDirectory() ? 'dir' : 'file',
      size,
    });
  }
  mapped.sort((a, b) => (a.kind === b.kind ? a.name.localeCompare(b.name) : a.kind === 'dir' ? -1 : 1));
  return { workspace: ws, dir: rel, entries: mapped };
}

/** Search filenames recursively inside a workspace for Quick Open. */
export async function searchFiles(workspaceRoot, query = '') {
  const ws = await resolveWorkspace(workspaceRoot);
  const needle = String(query || '').trim().toLowerCase();
  const matches = [];
  async function walk(dirPath, relPrefix, depth) {
    if (depth > 5 || matches.length >= maxSearchResults) return;
    const entries = await readdir(dirPath, { withFileTypes: true }).catch(() => []);
    for (const entry of entries) {
      if (matches.length >= maxSearchResults) break;
      if (entry.isDirectory()) {
        if (hiddenTreeDirs.has(entry.name)) continue;
        await walk(join(dirPath, entry.name), relPrefix ? `${relPrefix}/${entry.name}` : entry.name, depth + 1);
      } else if (entry.isFile()) {
        const relPath = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
        if (!needle || relPath.toLowerCase().includes(needle)) matches.push({ name: entry.name, path: relPath });
      }
    }
  }
  await walk(ws, '', 0);
  return { workspace: ws, files: matches };
}

function detectLanguage(filePath) {
  const ext = extname(filePath).toLowerCase().slice(1);
  const map = { js: 'javascript', mjs: 'javascript', cjs: 'javascript', ts: 'typescript', tsx: 'typescriptreact', jsx: 'javascriptreact', json: 'json', md: 'markdown', html: 'html', css: 'css', ps1: 'powershell', py: 'python', yml: 'yaml', yaml: 'yaml', toml: 'toml', sh: 'shell' };
  return map[ext] || ext || 'plaintext';
}

/** Read a UTF-8 text file inside the workspace cleanly. */
export async function readWorkspaceFile(workspaceRoot, relPath) {
  const { ws, rel, target } = await resolveWorkspacePath(workspaceRoot, relPath, true);
  const info = await stat(target);
  if (!info.isFile()) throw new Error('Seçilen yol bir dosya değil.');
  if (info.size > maxFileBytes) throw new Error('Dosya düzenleyici limiti (512 KB) aşıyor.');
  const buf = await readFile(target);
  if (buf.includes(0)) throw new Error('İkili (binary) dosya metin düzenleyicide açılamaz.');
  return {
    workspace: ws,
    path: rel,
    name: rel.split('/').pop(),
    language: detectLanguage(rel),
    size: info.size,
    content: buf.toString('utf8'),
  };
}

/** Write UTF-8 text content to a workspace file safely. */
export async function writeWorkspaceFile(workspaceRoot, relPath, content) {
  if (typeof content !== 'string' || Buffer.byteLength(content, 'utf8') > maxFileBytes) {
    throw new Error('İçerik geçersiz veya 512 KB sınırını aşıyor.');
  }
  const { ws, rel, target } = await resolveWorkspacePath(workspaceRoot, relPath, false);
  await mkdir(dirname(target), { recursive: true });
  await writeFile(target, content, 'utf8');
  const info = await stat(target);
  return { ok: true, workspace: ws, path: rel, size: info.size };
}

/** Create a new file or folder inside the workspace. */
export async function createWorkspaceEntry(workspaceRoot, relPath, kind = 'file') {
  const { ws, rel, target } = await resolveWorkspacePath(workspaceRoot, relPath, false);
  if (!rel) throw new Error('Bir dosya veya klasör adı gir.');
  if (existsSync(target)) throw new Error('Bu adla bir dosya veya klasör zaten var.');
  if (kind === 'dir') {
    await mkdir(target, { recursive: true });
  } else {
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, '', 'utf8');
  }
  return { ok: true, workspace: ws, path: rel, kind };
}

/** Run a PowerShell command inside the selected workspace root. */
export function runTerminalCommand(workspaceRoot, command) {
  return new Promise(async (resolvePromise, reject) => {
    try {
      const ws = await resolveWorkspace(workspaceRoot);
      if (typeof command !== 'string' || !command.trim() || command.length > 2000) {
        throw new Error('Geçerli bir terminal komutu gir.');
      }
      const trimmed = command.trim();
      if (/^(?:codex|claude|opencode)(?:\s+login)?$/i.test(trimmed)) {
        return resolvePromise({
          ok: false,
          exitCode: 1,
          stdout: '',
          stderr: `"${trimmed}" etkileşimli bir TTY terminali gerektirir. Terminal başlığındaki "↻" (ConPTY) oturumunu yenileyin veya "codex exec \\"isteğiniz\\"" / Hesaplar sekmesini kullanın.`,
          durationMs: 0,
          cwd: ws,
          truncated: false,
        });
      }
      const started = Date.now();
      const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', command], {
        cwd: ws,
        windowsHide: true,
      });
      let stdout = '';
      let stderr = '';
      let truncated = false;
      const maxOut = 128 * 1024;
      const append = (cur, chunk) => {
        if (cur.length >= maxOut) { truncated = true; return cur; }
        const str = chunk.toString('utf8');
        if (cur.length + str.length > maxOut) { truncated = true; return cur + str.slice(0, maxOut - cur.length); }
        return cur + str;
      };
      child.stdout.on('data', d => { stdout = append(stdout, d); });
      child.stderr.on('data', d => { stderr = append(stderr, d); });
      const timer = setTimeout(() => {
        try { child.kill(); } catch {}
        resolvePromise({ ok: false, exitCode: -1, stdout, stderr: `${stderr}\nKomut 45 saniye zaman aşımına uğradı.`.trim(), durationMs: Date.now() - started, cwd: ws, truncated: true });
      }, 45000);
      child.once('error', err => {
        clearTimeout(timer);
        reject(err);
      });
      child.once('close', exitCode => {
        clearTimeout(timer);
        resolvePromise({ ok: exitCode === 0, exitCode: exitCode ?? 0, stdout, stderr, durationMs: Date.now() - started, cwd: ws, truncated });
      });
    } catch (err) {
      reject(err);
    }
  });
}

let cliCatalogCache = null;

async function readCodexCliModels() {
  let defaultModel = 'gpt-6.2-sol';
  try {
    const toml = await readFile(codexConfigFile, 'utf8');
    const match = toml.match(/^model\s*=\s*"([^"]+)"/m);
    if (match) defaultModel = match[1];
  } catch {}
  let models = [{ id: defaultModel, name: defaultModel }];
  try {
    const cache = JSON.parse(await readFile(codexCacheFile, 'utf8'));
    const list = Array.isArray(cache?.models) ? cache.models : Array.isArray(cache) ? cache : [];
    const parsed = list.filter(m => typeof m?.slug === 'string' && validModel.test(m.slug)).map(m => ({
      id: m.slug,
      name: m.display_name || m.slug,
      context: m.context_window || null,
    }));
    if (parsed.length) models = parsed;
  } catch {}
  let available = existsSync(codexExe);
  if (available) {
    try {
      const { stdout, stderr } = await run(codexExe, ['login', 'status'], { windowsHide: true, timeout: 6000 });
      available = /logged in/i.test(`${stdout}${stderr}`);
    } catch { available = false; }
  }
  return { available, defaultModel, models };
}

async function readAgyCliModels() {
  let available = existsSync(agyExe);
  let models = [
    { id: 'gemini-4-hydrogen-xhigh', name: 'Gemini 4 Hydrogen (XHigh)' },
    { id: 'gemini-4-hydrogen-high', name: 'Gemini 4 Hydrogen (High)' },
    { id: 'gemini-4-hydrogen-medium', name: 'Gemini 4 Hydrogen (Medium)' },
    { id: 'gemini-4-hydrogen-low', name: 'Gemini 4 Hydrogen (Low)' },
  ];
  if (available) {
    try {
      const { stdout } = await run(agyExe, ['models'], { windowsHide: true, timeout: 10000, cwd: root });
      const lines = stdout.split(/\r?\n/).map(l => l.trim()).filter(l => /^[a-z0-9._-]+\t/.test(l));
      if (lines.length) {
        models = lines.map(line => {
          const [id, ...rest] = line.split('\t');
          return { id: id.trim(), name: rest.join(' ').trim() || id.trim() };
        });
      }
    } catch {
      available = false;
    }
  }
  return { available, defaultModel: models[0]?.id || 'gemini-4-hydrogen-high', models };
}

/** Return unified list of CLI OAuth providers and API gateways + switchable models. */
export async function listUnifiedProviders(force = false) {
  if (!cliCatalogCache || force || Date.now() - cliCatalogCache.ts > 120000) {
    const [codexCli, agyCli] = await Promise.all([readCodexCliModels(), readAgyCliModels()]);
    cliCatalogCache = { ts: Date.now(), codexCli, agyCli };
  }
  const gateways = await gatewayStatus();
  const entries = [
    {
      id: 'codex-cli',
      name: 'Codex CLI (ChatGPT OAuth)',
      kind: 'cli',
      chat: true,
      ready: cliCatalogCache.codexCli.available,
      authHint: cliCatalogCache.codexCli.available ? 'ChatGPT OAuth aktif' : 'Hesaplar sekmesinden Codex girişi yap',
      models: cliCatalogCache.codexCli.models,
    },
    {
      id: 'agy-cli',
      name: 'Antigravity / Gemini (OAuth)',
      kind: 'cli',
      chat: true,
      ready: cliCatalogCache.agyCli.available,
      authHint: cliCatalogCache.agyCli.available ? 'Google Antigravity OAuth aktif' : 'Hesaplar sekmesinden Antigravity girişi yap',
      models: cliCatalogCache.agyCli.models,
    },
  ];

  const gwModels = await Promise.all(Object.values(gateways).map(async gw => {
    let models = presetApiModels[gw.id] || [];
    let catalogLive = false;
    if (gw.hasKey || gw.id === 'openrouter' || gw.id === 'vercel') {
      try {
        const fetched = await listModels(gw.id);
        if (Array.isArray(fetched) && fetched.length) {
          models = fetched;
          catalogLive = true;
        }
      } catch {}
    }
    return {
      id: gw.id,
      name: gw.name,
      kind: 'api',
      chat: gw.chat,
      ready: gw.hasKey,
      masked: gw.masked,
      source: gw.source,
      catalogLive,
      authHint: gw.hasKey ? `API anahtarı kayıtlı (${gw.masked})` : 'Hesaplar sekmesinden API anahtarı ekle',
      models,
    };
  }));

  return { providers: [...entries, ...gwModels] };
}

async function readCodexRateLimits() {
  const sessionsRoot = join(home, '.codex', 'sessions');
  if (!existsSync(sessionsRoot)) return null;
  const found = [];
  async function scan(dir, depth) {
    if (depth > 4) return;
    const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
    for (const entry of entries) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) await scan(full, depth + 1);
      else if (entry.isFile() && entry.name.endsWith('.jsonl')) {
        const info = await stat(full).catch(() => null);
        if (info) found.push({ path: full, mtimeMs: info.mtimeMs });
      }
    }
  }
  await scan(sessionsRoot, 0);
  found.sort((a, b) => b.mtimeMs - a.mtimeMs);
  for (const file of found.slice(0, 4)) {
    try {
      const text = await readFile(file.path, 'utf8');
      const lines = text.split(/\r?\n/);
      for (let i = lines.length - 1; i >= 0; i--) {
        if (!lines[i].includes('rate_limits')) continue;
        const parsed = JSON.parse(lines[i]);
        const rl = parsed?.payload?.rate_limits || parsed?.rate_limits;
        if (rl?.primary || rl?.secondary) return rl;
      }
    } catch {}
  }
  return null;
}

function calcWindowRemaining(win) {
  if (!win || !Number.isFinite(Number(win.used_percent))) return null;
  const nowSec = Date.now() / 1000;
  if (win.resets_at && nowSec > Number(win.resets_at)) return 100;
  return Math.max(0, Math.min(100, Math.round(100 - Number(win.used_percent))));
}

let agyUsageCache = null;

async function readAgyUsage() {
  if (agyUsageCache && Date.now() - agyUsageCache.ts < 60000) return agyUsageCache.data;
  if (!existsSync(agyExe)) return null;
  try {
    const { stdout } = await run(agyExe, ['usage', '--json'], { windowsHide: true, timeout: 10000, cwd: root });
    const parsed = JSON.parse(stdout);
    const buckets = parsed?.command?.data?.groups?.[0]?.buckets || [];
    const b5 = buckets.find(b => b.window === '5h');
    const bw = buckets.find(b => b.window === 'weekly');
    const fiveH = b5 && typeof b5.remaining_fraction === 'number' ? Math.round(b5.remaining_fraction * 100) : null;
    const weekly = bw && typeof bw.remaining_fraction === 'number' ? Math.round(bw.remaining_fraction * 100) : null;
    const data = { fiveH, weekly, resetTime: b5?.reset_time || bw?.reset_time || null };
    agyUsageCache = { ts: Date.now(), data };
    return data;
  } catch {
    return null;
  }
}

/** Return unified live capacity, credits, and quota telemetry across CLI OAuth + API gateways. */
export async function unifiedCapacity(force = false) {
  if (!cliCatalogCache || force || Date.now() - cliCatalogCache.ts > 120000) {
    const [codexCli, agyCli] = await Promise.all([readCodexCliModels(), readAgyCliModels()]);
    cliCatalogCache = { ts: Date.now(), codexCli, agyCli };
  }
  if (force) agyUsageCache = null;
  const [codexLimits, agyUsage, gwItems] = await Promise.all([
    readCodexRateLimits().catch(() => null),
    readAgyUsage(),
    gatewayCapacity(force),
  ]);

  const codexReady = cliCatalogCache.codexCli.available;
  const primRem = calcWindowRemaining(codexLimits?.primary);
  const secRem = calcWindowRemaining(codexLimits?.secondary);
  const plan = codexLimits?.plan_type ? String(codexLimits.plan_type).toUpperCase() : '';
  const resetsAt = codexLimits?.primary?.resets_at ? new Date(codexLimits.primary.resets_at * 1000).toISOString() : null;
  let codexDetail = codexReady ? 'ChatGPT OAuth aktif' : 'Oturum kapalı';
  if (codexReady && primRem !== null) {
    codexDetail = `5s: %${primRem} kalan${secRem !== null ? ` · 7g: %${secRem}` : ''}${plan ? ` (${plan})` : ''}`;
  }

  const agyReady = cliCatalogCache.agyCli.available;
  const agy5h = agyUsage?.fiveH ?? null;
  const agyW = agyUsage?.weekly ?? null;
  let agyDetail = agyReady ? `OAuth Aktif · ${cliCatalogCache.agyCli.models.length} model` : 'Antigravity oturumu kapalı';
  if (agyReady && (agy5h !== null || agyW !== null)) {
    const parts = [];
    if (agy5h !== null) parts.push(`5s: %${agy5h} kalan`);
    if (agyW !== null) parts.push(`7g: %${agyW}`);
    agyDetail = `${parts.join(' · ')} (${cliCatalogCache.agyCli.models.length} model)`;
  }
  const agyPct = agy5h !== null ? agy5h : (agyReady ? 100 : 0);

  const cliItems = [
    {
      id: 'codex-cli',
      name: 'Codex CLI',
      kind: 'cli',
      ready: codexReady,
      status: codexReady ? (primRem !== null && primRem <= 10 ? 'low' : 'live') : 'offline',
      remaining: primRem,
      limit: primRem !== null ? 100 : null,
      used: primRem !== null ? 100 - primRem : null,
      pct: primRem !== null ? primRem : (codexReady ? 100 : 0),
      unit: '%',
      resetsAt,
      freeCount: 0,
      detail: codexDetail,
    },
    {
      id: 'agy-cli',
      name: 'Antigravity / Gemini',
      kind: 'cli',
      ready: agyReady,
      status: agyReady ? (agy5h !== null && agy5h <= 10 ? 'low' : 'live') : 'offline',
      remaining: agy5h,
      limit: agy5h !== null ? 100 : null,
      used: agy5h !== null ? 100 - agy5h : null,
      pct: agyPct,
      unit: '%',
      resetsAt: agyUsage?.resetTime || null,
      freeCount: 0,
      detail: agyDetail,
    },
  ];

  return {
    updatedAt: new Date().toISOString(),
    items: [...cliItems, ...gwItems],
  };
}

function buildCliPrompt(messages, workspaceRoot, activeFile, selection) {
  const parts = [`Çalışma alanı: ${workspaceRoot}`];
  if (activeFile?.path) {
    const excerpt = typeof activeFile.content === 'string' ? activeFile.content.slice(0, 6000) : '';
    parts.push(`Açık dosya: ${activeFile.path}\n\`\`\`\n${excerpt}\n\`\`\``);
  }
  if (typeof selection === 'string' && selection.trim()) {
    parts.push(`Seçili kod:\n\`\`\`\n${selection.slice(0, 3000)}\n\`\`\``);
  }
  const recent = (Array.isArray(messages) ? messages : []).slice(-6);
  if (recent.length > 1) {
    const historyText = recent.slice(0, -1).map(m => `${m.role === 'assistant' ? 'Asistan' : 'Kullanıcı'}: ${m.content}`).join('\n');
    parts.push(`Önceki sohbet özeti:\n${historyText.slice(0, 3000)}`);
  }
  const latest = recent.at(-1)?.content || '';
  parts.push(`İstek:\n${latest}`);
  return parts.join('\n\n');
}

function streamCodexCli(model, workspaceRoot, fullPrompt, mode, res) {
  if (!existsSync(codexExe)) throw new Error('Codex CLI bulunamadı.');
  const sandboxMode = mode === 'edit' ? 'workspace-write' : 'read-only';
  const args = ['exec', '-m', model, '-C', workspaceRoot, '-s', sandboxMode, '--skip-git-repo-check', '--ephemeral', '--json', '-'];
  const child = spawn(codexExe, args, { cwd: workspaceRoot, windowsHide: true });

  res.writeHead(200, { 'Content-Type': 'application/x-ndjson; charset=utf-8' });
  const emit = evt => { if (!res.writableEnded) res.write(`${JSON.stringify(evt)}\n`); };
  let settled = false;
  const finish = () => { if (!settled) { settled = true; res.end(); } };
  res.once('close', () => { try { child.kill(); } catch {} });

  let buf = '';
  let emittedText = false;
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', chunk => {
    buf += chunk;
    const lines = buf.split(/\r?\n/);
    buf = lines.pop();
    for (const line of lines) {
      if (!line.trim()) continue;
      try {
        const evt = JSON.parse(line);
        if (evt.type === 'item.completed' && evt.item?.type === 'agent_message' && typeof evt.item.text === 'string') {
          emit({ delta: (emittedText ? '\n' : '') + evt.item.text });
          emittedText = true;
        } else if (evt.type === 'turn.completed' && evt.usage) {
          emit({ usage: { input: evt.usage.input_tokens ?? null, output: evt.usage.output_tokens ?? null, cost: null } });
        }
      } catch {}
    }
  });
  let errOut = '';
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', c => { errOut += c; });
  child.once('error', err => { emit({ error: err.message }); finish(); });
  child.once('close', code => {
    if (code !== 0 && !emittedText) emit({ error: errOut.trim() || `Codex CLI hata ile çıktı (${code}).` });
    else emit({ done: true });
    finish();
  });
  child.stdin.end(fullPrompt);
}

function streamAgyCli(model, workspaceRoot, fullPrompt, mode, res) {
  if (!existsSync(agyExe)) throw new Error('Antigravity CLI (agy) bulunamadı.');
  const cliMode = mode === 'edit' ? 'accept-edits' : 'plan';
  const promptArg = fullPrompt.length > 7000 ? `${fullPrompt.slice(0, 7000)}\n...(kısaltıldı)` : fullPrompt;
  const args = ['-p', promptArg, '--model', model, '--add-dir', workspaceRoot, '--mode', cliMode, '--disable-slash-commands', '--output-format', 'stream-json'];
  const child = spawn(agyExe, args, { cwd: workspaceRoot, windowsHide: true });

  res.writeHead(200, { 'Content-Type': 'application/x-ndjson; charset=utf-8' });
  const emit = evt => { if (!res.writableEnded) res.write(`${JSON.stringify(evt)}\n`); };
  let settled = false;
  const finish = () => { if (!settled) { settled = true; res.end(); } };
  res.once('close', () => { try { child.kill(); } catch {} });

  let buf = '';
  let emittedText = '';
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', chunk => {
    buf += chunk;
    const lines = buf.split(/\r?\n/);
    buf = lines.pop();
    for (const line of lines) {
      if (!line.trim()) continue;
      try {
        const evt = JSON.parse(line);
        const step = evt.step_update;
        if (evt.event === 'step_update' && step?.step_type === 'agent_response') {
          if (typeof step.text_delta === 'string' && step.text_delta) {
            emittedText += step.text_delta;
            emit({ delta: step.text_delta });
          }
          if (step.usage) {
            emit({ usage: { input: step.usage.input_tokens ?? null, output: step.usage.output_tokens ?? null, cost: null } });
          }
        } else if (evt.event === 'result' && evt.result) {
          if (!emittedText && typeof evt.result.response === 'string') {
            emittedText = evt.result.response;
            emit({ delta: evt.result.response });
          }
          if (evt.result.usage) {
            emit({ usage: { input: evt.result.usage.input_tokens ?? null, output: evt.result.usage.output_tokens ?? null, cost: null } });
          }
        }
      } catch {}
    }
  });
  let errOut = '';
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', c => { errOut += c; });
  child.once('error', err => { emit({ error: err.message }); finish(); });
  child.once('close', code => {
    if (code !== 0 && !emittedText) emit({ error: errOut.trim() || `Antigravity CLI hata ile çıktı (${code}).` });
    else emit({ done: true });
    finish();
  });
  child.stdin.end();
}

/** Route unified IDE chat requests across CLI OAuth providers and API gateways. */
export async function streamUnifiedChat(body, res) {
  if (!body || typeof body.provider !== 'string' || typeof body.model !== 'string' || !validModel.test(body.model)) {
    throw new Error('Geçerli bir sağlayıcı ve model seç.');
  }
  if (!Array.isArray(body.messages) || body.messages.length < 1 || body.messages.length > 30) {
    throw new Error('Sohbet mesajı eksik.');
  }
  const ws = await resolveWorkspace(body.workspace);
  const mode = body.mode === 'edit' ? 'edit' : 'ask';

  if (body.provider === 'codex-cli') {
    return streamCodexCli(body.model, ws, buildCliPrompt(body.messages, ws, body.activeFile, body.selection), mode, res);
  }
  if (body.provider === 'agy-cli') {
    return streamAgyCli(body.model, ws, buildCliPrompt(body.messages, ws, body.activeFile, body.selection), mode, res);
  }

  // Enrich API gateway request with active file context while keeping messages within 16000 char limit.
  const enrichedMessages = body.messages.map(m => ({ role: m.role, content: String(m.content || '').slice(0, 16000) }));
  if (body.activeFile?.path || body.selection) {
    const pieces = [`Aktif çalışma alanı: ${ws}`];
    if (body.activeFile?.path) {
      const snippet = String(body.activeFile.content || '').slice(0, 6500);
      pieces.push(`Açık dosya (${body.activeFile.path}):\n\`\`\`\n${snippet}\n\`\`\``);
    }
    if (body.selection) pieces.push(`Seçili kod:\n\`\`\`\n${String(body.selection).slice(0, 3000)}\n\`\`\``);
    const ctxMsg = { role: 'system', content: pieces.join('\n\n').slice(0, 12000) };
    const rest = enrichedMessages.filter(m => m.role !== 'system').slice(-29);
    return streamChat({ provider: body.provider, model: body.model, messages: [ctxMsg, ...rest] }, res);
  }
  return streamChat({ provider: body.provider, model: body.model, messages: enrichedMessages }, res);
}
