import http from 'node:http';
import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync } from 'node:fs';
import { readFile, writeFile, rename } from 'node:fs/promises';
import { promisify } from 'node:util';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deleteGatewayKey, gatewayStatus, listModels, saveGatewayKey, streamChat, verifyGatewayKey } from './gateways.mjs';
import { loadDiscover } from './discover.mjs';
import { createWorkspaceEntry, listTree, listUnifiedProviders, listWorkspaces, readWorkspaceFile, runTerminalCommand, searchFiles, streamUnifiedChat, writeWorkspaceFile } from './ide.mjs';
import { getHarnessInfo, inspectCodeNeighbors, runAgentHarness } from './harness.mjs';
import { addCustomMcpServer, callMcpTool, probeAllMcpServers, probeMcpServer, removeCustomMcpServer, toggleMcpServer } from './mcp-bridge.mjs';
import { executeControlCommand, runSelfTests, selfCheckpoint, selfDiff, selfReload, selfRollback, selfStatus } from './self-control.mjs';

const root = dirname(fileURLToPath(import.meta.url));
const appData = process.env.LOCALAPPDATA;
const home = process.env.USERPROFILE;
const run = promisify(execFile);
const host = '127.0.0.1';
const port = 9178;
const origin = `http://${host}:${port}`;
const token = randomBytes(32).toString('hex');
const runtime = join(root, 'runtime');
const logs = join(runtime, 'logs');
const accountsFile = join(runtime, 'accounts.json');
const spacebotMarker = join(runtime, 'spacebot-ready');
const hermes = join(appData, 'hermes', 'bin', 'hermes.exe');
const hermesAuth = join(appData, 'hermes', 'auth.json');
const nano = join(runtime, 'bin', 'nanobot.exe');
const nanoConfig = join(home, '.nanobot', 'config.json');
const claw = join(runtime, 'openclaw', 'node_modules', 'openclaw', 'openclaw.mjs');
const node24 = join(runtime, 'node-v24.22.1-win-x64', 'node.exe');
const codex = join(appData, 'Programs', 'OpenAI', 'Codex', 'bin', 'codex.exe');
const agy = join(appData, 'agy', 'bin', 'agy.exe');
const aionCandidates = [join(appData, 'Programs', 'AionUi', 'AionUi.exe'), join(appData, 'AionUi', 'AionUi.exe'), join(process.env.ProgramFiles, 'AionUi', 'AionUi.exe'), join(runtime, 'aionui', 'AionUi.exe')];
const aion = () => aionCandidates.find(existsSync);

const knownFiles = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8', false]],
  ['/app.js', ['app.js', 'text/javascript; charset=utf-8', false]],
  ['/style.css', ['style.css', 'text/css; charset=utf-8', false]],
  ['/studio.css', ['studio.css', 'text/css; charset=utf-8', false]],
  ['/studio.js', ['studio.js', 'text/javascript; charset=utf-8', false]],
  ['/ide.css', ['ide.css', 'text/css; charset=utf-8', false]],
  ['/ide.js', ['ide.js', 'text/javascript; charset=utf-8', false]],
  ['/tools.js', ['tools.js', 'text/javascript; charset=utf-8', false]],
  ['/logos.js', ['logos.js', 'text/javascript; charset=utf-8', false]],
  ['/i18n.js', ['i18n.js', 'text/javascript; charset=utf-8', false]],
  ['/sw.js', ['sw.js', 'text/javascript; charset=utf-8', false]],
  ['/manifest.webmanifest', ['manifest.webmanifest', 'application/manifest+json; charset=utf-8', false]],
  ['/icon-192.png', ['icon-192.png', 'image/png', true]],
  ['/icon-512.png', ['icon-512.png', 'image/png', true]],
  ['/agent-hub.ico', ['agent-hub.ico', 'image/x-icon', true]],
]);

mkdirSync(logs, { recursive: true });

async function available(targetPort) {
  try {
    const response = await fetch(`http://${host}:${targetPort}/`, { signal: AbortSignal.timeout(850), redirect: 'manual' });
    await response.body?.cancel();
    return response.status < 500;
  } catch {
    return false;
  }
}

async function isAionRunning() {
  try {
    const { stdout } = await run('tasklist.exe', ['/FI', 'IMAGENAME eq AionUi.exe', '/NH'], { windowsHide: true, timeout: 3000 });
    return /AionUi\.exe/i.test(stdout);
  } catch {
    return false;
  }
}

async function checkVirt() {
  try {
    const { stdout } = await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', '(Get-CimInstance Win32_Processor).VirtualizationFirmwareEnabled'], { windowsHide: true, timeout: 4000 });
    return /true/i.test(stdout);
  } catch {
    return null;
  }
}

async function checkAgentCodexAuth() {
  let hermesConnected = false;
  try {
    const data = JSON.parse(await readFile(hermesAuth, 'utf8'));
    hermesConnected = Array.isArray(data?.credential_pool?.['openai-codex']) && data.credential_pool['openai-codex'].length > 0;
  } catch {}

  let nanobotConnected = false;
  try {
    const data = JSON.parse(await readFile(nanoConfig, 'utf8'));
    nanobotConnected = /^openai-codex\//i.test(data?.agents?.defaults?.model || '');
  } catch {}

  let openclawConnected = false;
  try {
    const { stdout } = await run(node24, [claw, 'models', 'status', '--json'], { windowsHide: true, timeout: 6000, maxBuffer: 256 * 1024 });
    const parsed = JSON.parse(stdout);
    openclawConnected = Boolean(parsed?.defaultModel || (parsed?.auth?.oauth?.profiles?.length > 0));
  } catch {}

  return { hermes: hermesConnected, nanobot: nanobotConnected, openclaw: openclawConnected };
}

const agents = {
  hermes: { installed: () => existsSync(hermes), port: 9120 },
  nanobot: { installed: () => existsSync(nano), port: 18790 },
  spacebot: { installed: () => existsSync(spacebotMarker), port: 19898 },
  aionui: { installed: () => Boolean(aion()), checkRunning: isAionRunning },
  openclaw: { installed: () => existsSync(claw), port: 18789 },
};

let virtCache;
async function agentState() {
  if (virtCache === undefined) virtCache = await checkVirt();
  const codexAuth = await checkAgentCodexAuth();
  const entries = await Promise.all(Object.entries(agents).map(async ([name, agent]) => {
    const installed = agent.installed();
    const running = installed ? (agent.checkRunning ? await agent.checkRunning() : (Boolean(agent.port) && await available(agent.port))) : false;
    const extra = {};
    if (Object.hasOwn(codexAuth, name)) extra.codexConnected = codexAuth[name];
    if (name === 'spacebot' && !installed && virtCache === false) extra.blocker = 'bios_virt';
    return [name, { installed, running, ...extra }];
  }));
  return Object.fromEntries(entries);
}

async function providerStatus() {
  const [openai, google] = await Promise.allSettled([
    run(codex, ['login', 'status'], { windowsHide: true, timeout: 8000, maxBuffer: 128 * 1024 }),
    run(agy, ['models'], { windowsHide: true, timeout: 12000, maxBuffer: 256 * 1024, cwd: root }),
  ]);
  const codexState = openai.status === 'fulfilled' && /logged in using chatgpt/i.test(openai.value.stdout + openai.value.stderr);
  const agyState = google.status === 'fulfilled' && /gemini|claude/i.test(google.value.stdout) && !/not logged in|authentication required/i.test(google.value.stdout + google.value.stderr);
  return { codex: codexState, antigravity: agyState };
}

async function readAccounts() {
  try {
    return JSON.parse(await readFile(accountsFile, 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
}

async function launch(name) {
  await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-File', join(root, 'launch-action.ps1'), name], {
    cwd: root, windowsHide: true, timeout: 12000,
  });
}

const starting = new Map();

async function openAgent(name) {
  if (!agents[name].installed()) throw new Error('Bu ajan henüz bu bilgisayarda kullanıma hazır değil.');
  switch (name) {
    case 'hermes':
      await launch('hermes');
      return 'Hermes sohbet penceresi açılıyor.';
    case 'aionui':
      await launch('aionui');
      return 'AionUi açılıyor.';
    case 'nanobot':
      await launch('nanobot');
      return 'Nanobot WebUI açılıyor.';
    case 'openclaw':
      await launch('openclaw');
      return 'OpenClaw kontrol paneli açılıyor.';
    case 'spacebot':
      await launch('spacebot');
      return 'Spacebot kontrol paneli açılıyor.';
  }
}

async function readJSON(req, limit = 4096) {
  if (!/^application\/json(?:;|$)/i.test(req.headers['content-type'] || '')) throw new Error('JSON isteği gerekli.');
  let body = '';
  req.setEncoding('utf8');
  for await (const chunk of req) {
    body += chunk;
    if (Buffer.byteLength(body) > limit) throw new Error('İstek çok büyük.');
  }
  return JSON.parse(body);
}

let accountWrite = Promise.resolve();
function updateAccounts(change) {
  const operation = accountWrite.then(async () => {
    const accounts = change(await readAccounts());
    const temp = `${accountsFile}.tmp`;
    await writeFile(temp, JSON.stringify(accounts, null, 2));
    await rename(temp, accountsFile);
    return accounts;
  });
  accountWrite = operation.catch(() => {});
  return operation;
}

function json(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
}

const server = http.createServer(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Security-Policy', "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  if (req.headers.host !== `${host}:${port}` || req.headers['sec-fetch-site'] === 'cross-site') return json(res, 403, { error: 'Bu uygulamaya yalnızca yerel penceresinden erişilebilir.' });
  const urlObj = new URL(req.url, origin);
  const pathname = urlObj.pathname;
  try {
    if (req.method === 'GET') {
      const file = knownFiles.get(pathname);
      if (file) {
        const [fileName, contentType, isBinary] = file;
        const content = await readFile(join(root, 'ui', fileName), isBinary ? null : 'utf8');
        res.writeHead(200, { 'Content-Type': contentType });
        return res.end(pathname === '/' ? content.replace('%%SESSION%%', token) : content);
      }
      if (pathname === '/health') return json(res, 200, { name: 'agent-hub', version: 2 });
      if (req.headers['x-agent-hub'] !== token) return json(res, 403, { error: 'Oturumu yenile.' });
      if (pathname === '/api/agents') return json(res, 200, await agentState());
      if (pathname === '/api/providers') return json(res, 200, await providerStatus());
      if (pathname === '/api/accounts') return json(res, 200, await readAccounts());
      if (pathname === '/api/gateways') return json(res, 200, await gatewayStatus());
      if (pathname === '/api/discover') return json(res, 200, await loadDiscover(urlObj.searchParams.get('refresh') === '1'));
      if (pathname === '/api/ide/workspaces') return json(res, 200, await listWorkspaces());
      if (pathname === '/api/ide/tree') return json(res, 200, await listTree(urlObj.searchParams.get('workspace') || '', urlObj.searchParams.get('dir') || ''));
      if (pathname === '/api/ide/search') return json(res, 200, await searchFiles(urlObj.searchParams.get('workspace') || '', urlObj.searchParams.get('q') || ''));
      if (pathname === '/api/ide/file') return json(res, 200, await readWorkspaceFile(urlObj.searchParams.get('workspace') || '', urlObj.searchParams.get('path') || ''));
      if (pathname === '/api/ide/models') return json(res, 200, await listUnifiedProviders(urlObj.searchParams.get('refresh') === '1'));
      if (pathname === '/api/harness/info') return json(res, 200, await getHarnessInfo());
      if (pathname === '/api/self/status') return json(res, 200, await selfStatus());
      if (pathname === '/api/self/diff') return json(res, 200, await selfDiff());
      if (pathname.startsWith('/api/models/')) return json(res, 200, await listModels(pathname.slice('/api/models/'.length)));
    }
    if (req.method === 'POST') {
      if (req.headers.origin !== origin || req.headers['x-agent-hub'] !== token) return json(res, 403, { error: 'Geçersiz yerel oturum.' });
      const bigBody = pathname === '/api/chat' || pathname === '/api/ide/file' || pathname === '/api/ide/chat' || pathname === '/api/harness/run';
      const body = await readJSON(req, bigBody ? 655360 : 4096);
      if (pathname === '/api/self/command') return json(res, 200, await executeControlCommand(body.command));
      if (pathname === '/api/self/test') return json(res, 200, await runSelfTests());
      if (pathname === '/api/self/checkpoint') return json(res, 200, await selfCheckpoint(body.message));
      if (pathname === '/api/self/rollback') return json(res, 200, await selfRollback(body.mode));
      if (pathname === '/api/self/reload') return json(res, 200, await selfReload(body.reason, Boolean(body.dryRun)));
      if (pathname === '/api/chat') return await streamChat(body, res);
      if (pathname === '/api/ide/chat') return await streamUnifiedChat(body, res);
      if (pathname === '/api/harness/run') return await runAgentHarness(body, res);
      if (pathname === '/api/harness/mcp/toggle') return json(res, 200, await toggleMcpServer(body.id, body.enabled));
      if (pathname === '/api/harness/mcp/probe') return json(res, 200, await probeMcpServer(body.id, body.workspace));
      if (pathname === '/api/harness/mcp/probe-all') return json(res, 200, await probeAllMcpServers(body.workspace));
      if (pathname === '/api/harness/mcp/custom') return json(res, 200, await addCustomMcpServer(body));
      if (pathname === '/api/harness/mcp/custom/remove') return json(res, 200, await removeCustomMcpServer(body.id));
      if (pathname === '/api/harness/mcp/call') return json(res, 200, await callMcpTool(body.id, body.tool, body.args, body.workspace));
      if (pathname === '/api/harness/neighbors') return json(res, 200, await inspectCodeNeighbors(body.workspace, body.target));
      if (pathname === '/api/ide/file') return json(res, 200, await writeWorkspaceFile(body.workspace, body.path, body.content));
      if (pathname === '/api/ide/create') return json(res, 200, await createWorkspaceEntry(body.workspace, body.path, body.kind));
      if (pathname === '/api/ide/run') return json(res, 200, await runTerminalCommand(body.workspace, body.command));
      if (pathname === '/api/gateway-key') return json(res, 200, await saveGatewayKey(body.provider, body.key));
      if (pathname === '/api/gateway-key/delete') return json(res, 200, await deleteGatewayKey(body.provider));
      if (pathname === '/api/gateway-key/verify') return json(res, 200, await verifyGatewayKey(body.provider));
      if (pathname === '/api/launch') {
        if (typeof body.action !== 'string') return json(res, 400, { error: 'Eylem bulunamadı.' });
        if (Object.hasOwn(agents, body.action)) {
          if (!starting.has(body.action)) starting.set(body.action, openAgent(body.action).finally(() => starting.delete(body.action)));
          return json(res, 200, { message: await starting.get(body.action) });
        }
        const actions = ['codex-login', 'agy-login', 'nanobot-codex', 'openclaw-codex', 'hermes-codex', 'spacebot-setup'];
        if (!actions.includes(body.action)) return json(res, 400, { error: 'Eylem bulunamadı.' });
        await launch(body.action);
        const message = body.action === 'spacebot-setup' ? 'Spacebot kurulum penceresi açılıyor.' : 'Giriş penceresi açılıyor. Hesabı sağlayıcının kendi ekranında seç.';
        return json(res, 200, { message });
      }
      if (pathname === '/api/accounts') {
        const label = typeof body.label === 'string' ? body.label.trim() : '';
        const plans = ['ChatGPT / Codex', 'Google AI Pro', 'Google AI Ultra', 'Antigravity Free'];
        if (!label || label.length > 100 || !plans.includes(body.plan)) return json(res, 400, { error: 'Bir hesap adı ve plan seç.' });
        const id = randomBytes(12).toString('hex');
        return json(res, 200, await updateAccounts(accounts => [...accounts, { id, label, plan: body.plan }]));
      }
      if (pathname === '/api/accounts/remove') {
        return json(res, 200, await updateAccounts(accounts => accounts.filter(account => account.id !== body.id)));
      }
    }
    return json(res, 404, { error: 'Sayfa bulunamadı.' });
  } catch (error) {
    const message = error.code === 'ENOENT' ? 'Gerekli uygulama veya dosya bulunamadı.' : (error.killed || error.stderr ? 'Uygulama başlatılamadı. Kurulumu ve giriş durumunu kontrol et.' : error.message);
    if (!res.headersSent) json(res, 400, { error: message });
    else res.end();
  }
});

server.listen(port, host, () => process.stdout.write(`Agent Hub ${origin}\n`));
