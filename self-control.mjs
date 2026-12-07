import { execFile, spawn } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { probeAllMcpServers } from './mcp-bridge.mjs';

const run = promisify(execFile);
const root = dirname(fileURLToPath(import.meta.url));
const nodeBin = join(root, 'runtime', 'node-v24.22.1-win-x64', 'node.exe');
const runtimeDir = join(root, 'runtime');
const evoFile = join(runtimeDir, 'evolution-log.json');

mkdirSync(runtimeDir, { recursive: true });

async function git(args) {
  const { stdout, stderr } = await run('git', args, { cwd: root, windowsHide: true, timeout: 10000, maxBuffer: 256 * 1024 });
  return `${stdout}${stderr}`.trim();
}

async function readEvoLog() {
  try {
    const raw = JSON.parse(await readFile(evoFile, 'utf8'));
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

async function appendEvo(entry) {
  const prev = await readEvoLog();
  const next = [{ timestamp: new Date().toISOString(), ...entry }, ...prev].slice(0, 30);
  await writeFile(evoFile, JSON.stringify(next, null, 2), 'utf8');
  return next;
}

/** Return live runtime, Git repository, and self-evolution telemetry for Agent Hub. */
export async function selfStatus() {
  let branch = 'main';
  let head = 'uncommitted';
  let dirtyFiles = [];
  let commits = [];
  try {
    branch = await git(['rev-parse', '--abbrev-ref', 'HEAD']).catch(() => 'main');
    head = await git(['rev-parse', '--short', 'HEAD']).catch(() => 'uncommitted');
    const st = await git(['status', '--short']);
    dirtyFiles = st ? st.split(/\r?\n/).filter(Boolean).slice(0, 25) : [];
    const log = await git(['log', '-n', '6', '--oneline']).catch(() => '');
    commits = log ? log.split(/\r?\n/).filter(Boolean) : [];
  } catch {}
  const history = await readEvoLog();
  const lastTest = history.find(h => h.kind === 'test') || null;
  return {
    name: 'agent-hub',
    pid: process.pid,
    uptimeSec: Math.floor(process.uptime()),
    root,
    branch,
    head,
    dirtyCount: dirtyFiles.length,
    dirtyFiles,
    commits,
    lastTest,
    history: history.slice(0, 12),
  };
}

/** Inspect git status, diff stats, and recent checkpoints. */
export async function selfDiff() {
  const status = await git(['status', '--short']).catch(() => '');
  const diffStat = await git(['diff', '--stat']).catch(() => '');
  const log = await git(['log', '-n', '8', '--oneline']).catch(() => '');
  return {
    ok: true,
    status: status || 'Temiz çalışma ağacı',
    diffStat: diffStat || 'Henüz commit edilmemiş dosya farkı yok.',
    commits: log ? log.split(/\r?\n/) : [],
  };
}

/** Run syntax validation across core scripts plus all Agent Hub automated test suites. */
export async function runSelfTests() {
  const started = Date.now();
  const syntaxTargets = [
    'server.mjs', 'gateways.mjs', 'discover.mjs', 'ide.mjs', 'pty.mjs', 'mcp-bridge.mjs', 'harness.mjs', 'self-control.mjs',
    'ui/app.js', 'ui/studio.js', 'ui/ide.js', 'ui/tools.js', 'ui/logos.js', 'ui/i18n.js',
  ].filter(rel => existsSync(join(root, rel)));

  const suites = [];
  for (const rel of syntaxTargets) {
    try {
      await run(nodeBin, ['--check', join(root, rel)], { cwd: root, windowsHide: true, timeout: 5000 });
    } catch (err) {
      const failRes = { ok: false, durationMs: Date.now() - started, error: `Syntax hatası (${rel}): ${err.message}`, suites };
      await appendEvo({ kind: 'test', ok: false, summary: failRes.error });
      return failRes;
    }
  }

  const testFiles = [
    ['chat-stream', join(root, 'chat-stream.test.mjs')],
    ['ide', join(root, 'ide.test.mjs')],
    ['harness', join(root, 'harness.test.mjs')],
    ['website', join(root, 'website', 'worker.test.mjs')],
  ];

  for (const [label, filePath] of testFiles) {
    if (!existsSync(filePath)) continue;
    const t0 = Date.now();
    try {
      const args = label === 'website' ? ['--test', '--test-isolation=none', filePath] : [filePath];
      await run(nodeBin, args, { cwd: dirname(filePath), windowsHide: true, timeout: 45000 });
      suites.push({ name: label, ok: true, durationMs: Date.now() - t0 });
    } catch (err) {
      suites.push({ name: label, ok: false, durationMs: Date.now() - t0, error: (err.stderr || err.message || '').slice(0, 300) });
    }
  }

  const allOk = suites.every(s => s.ok);
  const summary = `${suites.filter(s => s.ok).length}/${suites.length} paket geçti (${Date.now() - started}ms)`;
  await appendEvo({ kind: 'test', ok: allOk, summary });
  return { ok: allOk, durationMs: Date.now() - started, summary, suites };
}

/** Create a clean Git checkpoint commit of current Agent Hub source changes. */
export async function selfCheckpoint(message = 'agent-hub self-evolution checkpoint') {
  const cleanMsg = String(message || 'self checkpoint').trim().slice(0, 120) || 'self checkpoint';
  const st = await git(['status', '--short']);
  if (!st) return { ok: true, changed: false, message: 'Değişiklik yok; çalışma ağacı zaten temiz.' };
  await git(['add', '-A']);
  await git(['commit', '-m', `checkpoint: ${cleanMsg}`]);
  const head = await git(['rev-parse', '--short', 'HEAD']).catch(() => '');
  await appendEvo({ kind: 'checkpoint', ok: true, summary: `${head}: ${cleanMsg}` });
  return { ok: true, changed: true, head, message: `Checkpoint kaydedildi (${head}): ${cleanMsg}` };
}

/** Discard dirty tracked edits or safely revert the latest commit. */
export async function selfRollback(mode = 'auto') {
  const st = await git(['status', '--short']);
  if (st && mode !== 'revert') {
    await git(['checkout', '--', '.']);
    await appendEvo({ kind: 'rollback', ok: true, summary: 'Kaydedilmemiş değişiklikler geri alındı (git checkout -- .)' });
    return { ok: true, action: 'discard', message: 'Kaydedilmemiş dosya değişiklikleri temizlendi.' };
  }
  const log = await git(['log', '-n', '2', '--oneline']).catch(() => '');
  if (log.split(/\r?\n/).length < 2) throw new Error('Geri alınacak önceki bir checkpoint bulunamadı.');
  await git(['revert', '--no-edit', 'HEAD']);
  const head = await git(['rev-parse', '--short', 'HEAD']).catch(() => '');
  await appendEvo({ kind: 'rollback', ok: true, summary: `Son checkpoint geri alındı (yeni HEAD: ${head})` });
  return { ok: true, action: 'revert', head, message: `Son checkpoint geri alındı (HEAD: ${head}).` };
}

/** Verify core syntax and gracefully spawn a fresh detached Agent Hub server replacement. */
export async function selfReload(reason = 'manual reload', dryRun = false) {
  for (const rel of ['server.mjs', 'ide.mjs', 'harness.mjs', 'mcp-bridge.mjs', 'self-control.mjs']) {
    await run(nodeBin, ['--check', join(root, rel)], { cwd: root, windowsHide: true, timeout: 5000 });
  }
  await appendEvo({ kind: 'reload', ok: true, summary: String(reason).slice(0, 120) });
  if (dryRun) return { ok: true, dryRun: true, message: 'Sözdizimi doğrulandı; yeniden başlatma hazır.' };

  // Spawn detached watchdog PS script that waits 700ms for old PID to exit cleanly, then starts fresh server.mjs.
  const script = `Start-Sleep -Milliseconds 700; Start-Process -FilePath '${nodeBin}' -ArgumentList '"${join(root, 'server.mjs')}"' -WorkingDirectory '${root}' -WindowStyle Hidden`;
  const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', script], {
    cwd: root,
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
  });
  child.unref();
  setTimeout(() => { process.exit(0); }, 250);
  return { ok: true, reloading: true, message: 'Sunucu doğrulanıp yeniden başlatılıyor (sayfa otomatik tazelenecek)…' };
}

/** Execute deterministic Agent Hub control-plane slash / CLI commands (`hub ...` or `/...`). */
export async function executeControlCommand(rawCmd) {
  const input = String(rawCmd || '').trim().replace(/^hub\s+/i, '').replace(/^\//, '').trim();
  const [cmd, ...rest] = input.split(/\s+/);
  const argText = rest.join(' ');
  const key = (cmd || 'help').toLowerCase();

  switch (key) {
    case 'status':
      return { ok: true, command: 'status', data: await selfStatus() };
    case 'test':
      return { ok: true, command: 'test', data: await runSelfTests() };
    case 'diff':
      return { ok: true, command: 'diff', data: await selfDiff() };
    case 'checkpoint':
      return { ok: true, command: 'checkpoint', data: await selfCheckpoint(argText || 'manual checkpoint') };
    case 'rollback':
      return { ok: true, command: 'rollback', data: await selfRollback(argText || 'auto') };
    case 'mcp':
      return { ok: true, command: 'mcp', data: await probeAllMcpServers(root) };
    case 'reload':
    case 'restart':
      return { ok: true, command: 'reload', data: await selfReload(argText || 'control-plane command') };
    case 'help':
    default:
      return {
        ok: true,
        command: 'help',
        data: {
          commands: [
            'status — Sunucu PID, çalışma süresi, Git durumu ve son test sonucu',
            'test — Tüm sözdizimi kontrollerini ve otomatik test paketlerini çalıştırır',
            'diff — Çalışma ağacı farklarını ve son checkpoint geçmişini gösterir',
            'checkpoint <mesaj> — Mevcut kaynak değişikliklerini Git checkpoint olarak kaydeder',
            'rollback — Kaydedilmemiş bozuk değişiklikleri veya son checkpoint’i geri alır',
            'mcp — Tüm etkin MCP sunucularını canlı tarar',
            'reload — Sunucuyu doğrulayıp sıfırdan sıcak yeniden başlatır',
          ],
        },
      };
  }
}

export function selfToolDefinitions() {
  return [
    {
      name: 'self_status',
      description: 'Agent Hub uygulamasının canlı çalışma durumunu, PID, git geçmişini ve son test kapısını okur.',
      parameters: { type: 'object', properties: {} },
    },
    {
      name: 'self_test',
      description: 'Agent Hub içindeki tüm JS/MJS sözdizimi kontrollerini ve test paketlerini (chat-stream, ide, harness, website) çalıştırır.',
      parameters: { type: 'object', properties: {} },
    },
    {
      name: 'self_checkpoint',
      description: 'Agent Hub üzerinde yapılan başarılı değişiklikleri Git checkpoint olarak kalıcılaştırır.',
      parameters: { type: 'object', properties: { message: { type: 'string' } }, required: ['message'] },
    },
    {
      name: 'self_rollback',
      description: 'Hatalı bir kendi-kendine düzenlemeyi veya son checkpoint’i güvenli biçimde geri alır.',
      parameters: { type: 'object', properties: { mode: { type: 'string', enum: ['auto', 'revert'] } } },
    },
  ];
}

export async function runSelfTool(name, args = {}) {
  switch (name) {
    case 'self_status': return JSON.stringify(await selfStatus(), null, 2);
    case 'self_test': return JSON.stringify(await runSelfTests(), null, 2);
    case 'self_checkpoint': return JSON.stringify(await selfCheckpoint(args.message), null, 2);
    case 'self_rollback': return JSON.stringify(await selfRollback(args.mode || 'auto'), null, 2);
    default: throw new Error(`Bilinmeyen öz-yönetim aracı: ${name}`);
  }
}
