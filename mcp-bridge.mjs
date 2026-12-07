import { existsSync, mkdirSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from './runtime/harness-tools/node_modules/@modelcontextprotocol/sdk/dist/esm/client/index.js';
import { StdioClientTransport } from './runtime/harness-tools/node_modules/@modelcontextprotocol/sdk/dist/esm/client/stdio.js';

const root = dirname(fileURLToPath(import.meta.url));
const nodeBin = join(root, 'runtime', 'node-v24.22.1-win-x64', 'node.exe');
const harnessMods = join(root, 'runtime', 'harness-tools', 'node_modules');
const globalNpmMods = join(process.env.APPDATA || '', 'npm', 'node_modules');
const localBin = join(process.env.USERPROFILE || '', '.local', 'bin');
const stateFile = join(root, 'runtime', 'mcp-state.json');
const customFile = join(root, 'runtime', 'mcp-custom.json');
const memoryDir = join(root, 'runtime', 'harness-memory');

mkdirSync(memoryDir, { recursive: true });

function nodeEntry(scriptPath, extraArgs = [], extraEnv = {}) {
  return {
    available: existsSync(nodeBin) && existsSync(scriptPath),
    command: nodeBin,
    args: [scriptPath, ...extraArgs],
    env: extraEnv,
  };
}

function exeEntry(exePath, extraArgs = [], extraEnv = {}) {
  return {
    available: existsSync(exePath),
    command: exePath,
    args: extraArgs,
    env: extraEnv,
  };
}

const mcpSpecs = [
  {
    id: 'sequential-thinking',
    name: 'Sequential Thinking',
    category: 'Planlama & Muhakeme',
    description: 'Adım adım düşünme, dallanma ve hipotez revizyonu (Kaggle & SWE en iyi pratiği).',
    defaultEnabled: true,
    resolve: () => nodeEntry(join(harnessMods, '@modelcontextprotocol', 'server-sequential-thinking', 'dist', 'index.js'), [], { DISABLE_THOUGHT_LOGGING: 'true' }),
  },
  {
    id: 'memory',
    name: 'Persistent Memory Graph',
    category: 'Kalıcı Hafıza',
    description: 'Proje kararlarını, mimari kuralları ve öğrenimleri kalıcı graf olarak saklar.',
    defaultEnabled: true,
    resolve: () => nodeEntry(join(harnessMods, '@modelcontextprotocol', 'server-memory', 'dist', 'index.js'), [], { MEMORY_FILE_PATH: join(memoryDir, 'knowledge-graph.json') }),
  },
  {
    id: 'filesystem',
    name: 'Workspace Filesystem',
    category: 'Dosya Sistemi',
    description: 'Seçili çalışma alanı klasörüne sıkı kapsamlı resmi MCP dosya erişimi.',
    defaultEnabled: true,
    scopedToWorkspace: true,
    resolve: ws => nodeEntry(join(harnessMods, '@modelcontextprotocol', 'server-filesystem', 'dist', 'index.js'), [ws || root]),
  },
  {
    id: 'context7',
    name: 'Context7 Docs',
    category: 'Canlı Dokümantasyon',
    description: 'Kütüphane ve framework dokümantasyonunu güncel sürüme göre çeker.',
    defaultEnabled: true,
    resolve: () => nodeEntry(join(globalNpmMods, '@upstash', 'context7-mcp', 'dist', 'index.js')),
  },
  {
    id: 'fetch',
    name: 'Web Fetch',
    category: 'Web & Doküman',
    description: 'URL ve teknik dökümanları temiz markdown olarak çeker.',
    defaultEnabled: true,
    resolve: () => exeEntry(join(localBin, 'mcp-server-fetch.exe')),
  },
  {
    id: 'playwright',
    name: 'Playwright Browser',
    category: 'Tarayıcı Otomasyonu',
    description: 'Gerçek tarayıcıda UI doğrulama, tıklama ve ekran görüntüsü kontrolleri.',
    defaultEnabled: false,
    resolve: () => nodeEntry(join(globalNpmMods, '@playwright', 'mcp', 'cli.js'), ['--browser', 'msedge']),
  },
  {
    id: 'kaggle',
    name: 'Kaggle Official MCP',
    category: 'Kaggle Yarışma & Benchmark',
    description: 'Resmi Kaggle MCP (https://www.kaggle.com/mcp): veri setleri, notebook ve benchmark liderlikleri.',
    defaultEnabled: false,
    resolve: () => nodeEntry(join(harnessMods, 'mcp-remote', 'dist', 'proxy.js'), ['https://www.kaggle.com/mcp']),
  },
  {
    id: 'shadcn-ui',
    name: 'shadcn/ui MCP',
    category: 'Arayüz Bileşenleri',
    description: 'Bileşen demoları, şablonlar ve tema katalogları.',
    defaultEnabled: false,
    resolve: () => nodeEntry(join(globalNpmMods, '@jpisnice', 'shadcn-ui-mcp-server', 'build', 'index.js')),
  },
];

const clientPool = new Map();
const toolCache = new Map();

async function readState() {
  try {
    return JSON.parse(await readFile(stateFile, 'utf8'));
  } catch {
    return {};
  }
}

async function saveState(next) {
  await writeFile(stateFile, JSON.stringify(next, null, 2), 'utf8');
}

async function readCustomSpecs() {
  try {
    const raw = JSON.parse(await readFile(customFile, 'utf8'));
    if (!Array.isArray(raw)) return [];
    return raw.map(item => ({
      id: item.id,
      name: item.name,
      category: item.category || 'Özel MCP',
      description: item.description || 'Kullanıcı tarafından eklenen yerel MCP sunucusu.',
      defaultEnabled: true,
      isCustom: true,
      resolve: () => ({
        available: Boolean(item.command),
        command: item.command,
        args: Array.isArray(item.args) ? item.args : [],
        env: {},
      }),
    }));
  } catch {
    return [];
  }
}

async function allSpecs() {
  return [...mcpSpecs, ...(await readCustomSpecs())];
}

async function getSpec(id) {
  const specs = await allSpecs();
  const spec = specs.find(s => s.id === id);
  if (!spec) throw new Error(`Bilinmeyen MCP sunucusu: ${id}`);
  return spec;
}

async function closeClientKey(key) {
  const entry = clientPool.get(key);
  if (!entry) return;
  clientPool.delete(key);
  try { await entry.client.close(); } catch {}
}

async function ensureConnected(id, workspaceRoot = root) {
  const spec = await getSpec(id);
  const ws = resolve(workspaceRoot || root);
  const poolKey = spec.scopedToWorkspace ? `${id}:${ws}` : id;
  const existing = clientPool.get(poolKey);
  if (existing) return existing;

  // Close stale workspace client for workspace-scoped servers
  if (spec.scopedToWorkspace) {
    for (const k of [...clientPool.keys()]) {
      if (k.startsWith(`${id}:`) && k !== poolKey) await closeClientKey(k);
    }
  }

  const resolved = spec.resolve(ws);
  if (!resolved.available) throw new Error(`${spec.name} ikilisi bu bilgisayarda bulunamadı.`);

  const transport = new StdioClientTransport({
    command: resolved.command,
    args: resolved.args,
    env: { ...process.env, ...resolved.env },
    stderr: 'ignore',
  });
  const client = new Client({ name: 'agent-hub-harness', version: '1.0.0' }, { capabilities: {} });

  const connectPromise = client.connect(transport).then(async () => {
    const listed = await client.listTools();
    const tools = (listed?.tools || []).map(t => ({
      name: t.name,
      description: t.description || '',
      inputSchema: t.inputSchema || { type: 'object', properties: {} },
    }));
    toolCache.set(id, tools);
    return { client, transport, tools };
  });

  const timeoutPromise = new Promise((_, reject) => {
    setTimeout(() => reject(new Error(`${spec.name} MCP bağlantısı zaman aşımına uğradı.`)), 14000);
  });

  try {
    const conn = await Promise.race([connectPromise, timeoutPromise]);
    clientPool.set(poolKey, conn);
    transport.onclose = () => { clientPool.delete(poolKey); };
    return conn;
  } catch (err) {
    try { await transport.close(); } catch {}
    throw err;
  }
}

/** List all MCP servers with availability, toggle status, and discovered tools. */
export async function listMcpServers() {
  const [state, specs] = await Promise.all([readState(), allSpecs()]);
  const servers = specs.map(spec => {
    const res = spec.resolve(root);
    const enabled = Object.hasOwn(state, spec.id) ? Boolean(state[spec.id]) : spec.defaultEnabled;
    const connected = [...clientPool.keys()].some(k => k === spec.id || k.startsWith(`${spec.id}:`));
    const tools = toolCache.get(spec.id) || [];
    return {
      id: spec.id,
      name: spec.name,
      category: spec.category,
      description: spec.description,
      available: res.available,
      enabled,
      connected,
      custom: Boolean(spec.isCustom),
      commandLabel: [res.command, ...(res.args || [])].join(' '),
      toolsCount: tools.length,
      tools: tools.map(t => ({ name: t.name, description: t.description, inputSchema: t.inputSchema })),
    };
  });
  return { servers };
}

/** Enable or disable an MCP server in local persistent config. */
export async function toggleMcpServer(id, enabled) {
  await getSpec(id);
  const state = await readState();
  state[id] = Boolean(enabled);
  await saveState(state);
  if (!enabled) {
    for (const k of [...clientPool.keys()]) {
      if (k === id || k.startsWith(`${id}:`)) await closeClientKey(k);
    }
  }
  return listMcpServers();
}

/** Add a custom local stdio MCP server safely. */
export async function addCustomMcpServer({ id, name, command, args = [], category = 'Özel MCP', description = '' }) {
  const cleanId = String(id || name || '').trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-|-$/g, '');
  if (!/^[a-z0-9][a-z0-9-]{1,39}$/.test(cleanId)) throw new Error('Geçerli bir MCP kimliği veya adı gir.');
  if (mcpSpecs.some(s => s.id === cleanId)) throw new Error('Bu kimlik yerleşik bir MCP sunucusuyla çakışıyor.');
  const cmd = String(command || '').trim();
  if (!cmd || cmd.length > 260 || /[;&|`><]/.test(cmd)) throw new Error('Geçerli bir çalıştırılabilir komut gir.');
  const cleanArgs = (Array.isArray(args) ? args : String(args || '').split(/\s+/).filter(Boolean)).slice(0, 12).map(a => String(a).slice(0, 260));
  const raw = JSON.parse(await readFile(customFile, 'utf8').catch(() => '[]'));
  const list = (Array.isArray(raw) ? raw : []).filter(item => item.id !== cleanId);
  list.push({
    id: cleanId,
    name: String(name || cleanId).trim().slice(0, 80),
    command: cmd,
    args: cleanArgs,
    category: String(category || 'Özel MCP').trim().slice(0, 40),
    description: String(description || 'Özel yerel stdio MCP sunucusu.').trim().slice(0, 200),
  });
  await writeFile(customFile, JSON.stringify(list, null, 2), 'utf8');
  return listMcpServers();
}

/** Remove a custom local MCP server. */
export async function removeCustomMcpServer(id) {
  const raw = JSON.parse(await readFile(customFile, 'utf8').catch(() => '[]'));
  const filtered = (Array.isArray(raw) ? raw : []).filter(item => item.id !== id);
  await writeFile(customFile, JSON.stringify(filtered, null, 2), 'utf8');
  toolCache.delete(id);
  for (const k of [...clientPool.keys()]) {
    if (k === id || k.startsWith(`${id}:`)) await closeClientKey(k);
  }
  return listMcpServers();
}

/** Probe all enabled local MCP servers (skipping remote OAuth Kaggle unless enabled & requested). */
export async function probeAllMcpServers(workspaceRoot = root) {
  const { servers } = await listMcpServers();
  const targets = servers.filter(s => s.enabled && s.available && s.id !== 'kaggle');
  const results = await Promise.allSettled(targets.map(s => probeMcpServer(s.id, workspaceRoot)));
  const okCount = results.filter(r => r.status === 'fulfilled').length;
  const fresh = await listMcpServers();
  return { ok: true, probedCount: okCount, totalAttempted: targets.length, ...fresh };
}

/** Connect to an MCP server and list its live tool schemas. */
export async function probeMcpServer(id, workspaceRoot = root) {
  const conn = await ensureConnected(id, workspaceRoot);
  return {
    ok: true,
    id,
    toolsCount: conn.tools.length,
    tools: conn.tools,
  };
}

/** Invoke a live MCP tool on an enabled/configured server. */
export async function callMcpTool(id, toolName, args = {}, workspaceRoot = root) {
  const conn = await ensureConnected(id, workspaceRoot);
  const result = await Promise.race([
    conn.client.callTool({ name: toolName, arguments: args || {} }),
    new Promise((_, reject) => setTimeout(() => reject(new Error(`${id}/${toolName} zaman aşımına uğradı.`)), 25000)),
  ]);
  const textParts = (result?.content || []).map(item => (item.type === 'text' ? item.text : JSON.stringify(item)));
  return {
    ok: !result?.isError,
    text: textParts.join('\n').trim() || JSON.stringify(result),
    raw: result,
  };
}

/** Discover live tools across enabled local MCP servers (non-interactive only). */
export async function getEnabledMcpTools(workspaceRoot = root) {
  const [state, specs] = await Promise.all([readState(), allSpecs()]);
  const activeSpecs = specs.filter(spec => {
    if (spec.id === 'kaggle') return Boolean(state[spec.id]); // remote OAuth server: only if explicitly toggled
    const enabled = Object.hasOwn(state, spec.id) ? Boolean(state[spec.id]) : spec.defaultEnabled;
    return enabled && spec.resolve(workspaceRoot).available;
  });

  const discovered = [];
  await Promise.allSettled(activeSpecs.map(async spec => {
    try {
      const conn = await ensureConnected(spec.id, workspaceRoot);
      for (const tool of conn.tools) {
        discovered.push({
          serverId: spec.id,
          toolName: tool.name,
          qualifiedName: `mcp__${spec.id.replace(/-/g, '_')}__${tool.name}`,
          description: `[MCP ${spec.name}] ${tool.description}`.slice(0, 400),
          parameters: tool.inputSchema || { type: 'object', properties: {} },
        });
      }
    } catch {}
  }));
  return discovered;
}

/** Gracefully close all pooled MCP child transports. */
export async function shutdownMcpPool() {
  await Promise.all([...clientPool.keys()].map(closeClientKey));
}
