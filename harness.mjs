import { execFile, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { readWorkspaceFile, resolveWorkspace, resolveWorkspacePath, runTerminalCommand, writeWorkspaceFile } from './ide.mjs';
import { callMcpTool, getEnabledMcpTools, listMcpServers } from './mcp-bridge.mjs';
import { runSelfTool, selfToolDefinitions } from './self-control.mjs';

const run = promisify(execFile);
const root = dirname(fileURLToPath(import.meta.url));
const nodeBin = join(root, 'runtime', 'node-v24.22.1-win-x64', 'node.exe');
const hermesExe = join(process.env.LOCALAPPDATA || '', 'hermes', 'bin', 'hermes.exe');
const piCli = join(root, 'runtime', 'harness-tools', 'node_modules', '@mariozechner', 'pi-coding-agent', 'dist', 'cli.js');
const codexRg = join(process.env.USERPROFILE || '', '.codex', 'packages', 'standalone', 'releases', '0.172.0-x86_64-pc-windows-msvc', 'codex-path', 'rg.exe');

const providerBaseUrls = {
  vercel: { base: 'https://ai-gateway.vercel.sh/v1', env: 'AI_GATEWAY_API_KEY' },
  openrouter: { base: 'https://openrouter.ai/api/v1', env: 'OPENROUTER_API_KEY' },
  openai: { base: 'https://api.openai.com/v1', env: 'OPENAI_API_KEY' },
  google: { base: 'https://generativelanguage.googleapis.com/v1beta/openai', env: 'GEMINI_API_KEY' },
  anthropic: { base: 'https://api.anthropic.com/v1', env: 'ANTHROPIC_API_KEY' },
  xai: { base: 'https://api.x.ai/v1', env: 'XAI_API_KEY' },
  groq: { base: 'https://api.groq.com/openai/v1', env: 'GROQ_API_KEY' },
};

const skillProfiles = [
  {
    id: 'kaggle-swe',
    name: 'Kaggle SWE + Code Graph',
    description: 'Gemma 4 SWE stratejisi: planla → get_code_neighbors / rg_search → dar kapsamlı oku → düzenle → test/doğrula → submit_patch.',
    prompt: [
      'Sen Kaggle SWE ve PLE standartlarında çalışan otonom bir yazılım mühendisliği harness ajanısın.',
      'Altın kurallar:',
      '1. Önce `sequentialthinking` (varsa) ile plan kur ve `get_code_neighbors` + `rg_search` ile ilgili dosya ve sembol komşuluklarını bul.',
      '2. Dosyaları tümüyle değil satır aralığıyla (`read_file` start_line/end_line) oku.',
      '3. Küçük, temiz değişiklikler yap (`edit_file` veya `write_file`).',
      '4. İşini bitirmeden ÖNCE mutlaka `run_command` (sözdizimi/test kontrolü) ve ardından `submit_patch` aracını çalıştır.',
      '5. Yanıtını Türkçe, yalnızca gözlemlediğin gerçek dosya/çıktı bilgilerine dayanarak ver.',
    ].join('\n'),
  },
  {
    id: 'kaggle-ple',
    name: 'Kaggle PLE Mühendislik',
    description: 'Uzun ufuklu mühendislik & sayısal doğrulama: spek analizi → Python/Node hesaplama → çapraz kontrol.',
    prompt: [
      'Sen Kaggle Physical-Engineering Last Exam (PLE) tarzı uzun ufuklu problem çözücü ajansın.',
      'Adım adım ilerle: önce `sequentialthinking` ile kısıtları çıkar, varsayımları kontrol et, sayısal hesapları asla kafadan yapma — `run_command` ile Python veya Node hesaplayıcı yazıp çalıştır, sonuçları doğrula.',
    ].join('\n'),
  },
  {
    id: 'strict-verify',
    name: 'Sıkı Test & Doğrulama',
    description: 'Her kod değişikliğinden sonra test, lint ve sözdizimi kapısından geçmeden bitirmez.',
    prompt: [
      'Sıkı doğrulama kapısı aktif. Her düzenlemeden sonra mutlaka test veya sözdizimi kontrolü çalıştır, hata görürsen kendi kendine düzelt ve son `submit_patch` kapısından geç.',
    ].join('\n'),
  },
  {
    id: 'research-mcp',
    name: 'Araştırma + Context7 + Hafıza',
    description: 'Güncel kütüphane dokümantasyonu (`context7`), web fetch ve kalıcı proje hafızası (`memory`) odaklı.',
    prompt: [
      'Dış API ve kütüphane kullanımında tahmin yürütme; önce `context7` (resolve-library-id / query-docs) veya `fetch` ile doğrula, önemli mimari kararları `memory` sunucusuna kaydet.',
    ].join('\n'),
  },
];

const harnessEngines = [
  {
    id: 'agent-hub-harness',
    name: 'Kaggle SWE / PLE Harness (Tool Loop + MCP)',
    description: 'Seçili API modeliyle çok adımlı araç döngüsü, Code-Graph komşuluk arama, bağlam sıkıştırma ve tüm MCP sunucuları.',
    ready: true,
    kinds: ['api'],
  },
  {
    id: 'hermes-ple',
    name: 'Hermes Agent (Kaggle PLE #1 Harness)',
    description: 'Yerel Hermes CLI (--format stream-json, kalıcı hafıza, checkpoint ve aktif Codex OAuth / API desteği).',
    ready: existsSync(hermesExe),
    kinds: ['oauth', 'api'],
  },
  {
    id: 'pi-ple',
    name: 'Pi Coding Agent (Kaggle PLE Reference)',
    description: 'Resmi Pi Agent (@mariozechner/pi-coding-agent) CLI harness — read/bash/edit/write araçlarıyla JSON akışı.',
    ready: existsSync(piCli),
    kinds: ['api'],
  },
];

async function readGatewayKey(providerId) {
  const cfg = providerBaseUrls[providerId];
  if (!cfg) return '';
  if (existsSync(join(root, 'runtime', 'vault', `${providerId}.dpapi`))) {
    return new Promise((resolveKey, rejectKey) => {
      const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-File', join(root, 'vault.ps1'), 'Read', providerId], { cwd: root, windowsHide: true });
      let out = '';
      child.stdout.setEncoding('utf8');
      child.stdout.on('data', c => { out += c; });
      child.stderr.resume();
      child.once('error', rejectKey);
      child.once('close', code => (code === 0 ? resolveKey(out.trim()) : resolveKey('')));
    });
  }
  return process.env[cfg.env] || '';
}

/* ---------------- Built-in Kaggle SWE & Code-Graph Tools ---------------- */

const skipDirs = new Set(['node_modules', '.git', '.venv', '__pycache__', '.next', 'dist', '.playwright-mcp']);
const codeExts = new Set(['.js', '.mjs', '.cjs', '.ts', '.tsx', '.jsx', '.py', '.ps1']);

async function toolRgSearch(ws, query, globPattern = '') {
  if (!query || typeof query !== 'string') throw new Error('Arama sorgusu gerekli.');
  if (existsSync(codexRg)) {
    const args = ['-n', '--no-heading', '--max-count', '10', '--max-filesize', '512K', '-g', '!node_modules/**', '-g', '!.git/**', '-g', '!runtime/**'];
    if (globPattern) args.push('-g', globPattern);
    args.push(query.slice(0, 180), '.');
    try {
      const { stdout } = await run(codexRg, args, { cwd: ws, windowsHide: true, timeout: 8000, maxBuffer: 128 * 1024 });
      const lines = stdout.trim().split(/\r?\n/).slice(0, 50);
      return lines.join('\n') || 'Eşleşme bulunamadı.';
    } catch (err) {
      if (err.code === 1) return 'Eşleşme bulunamadı.';
    }
  }
  // Safe pure-Node fallback
  const needle = query.toLowerCase();
  const hits = [];
  async function walk(dirPath, relBase, depth) {
    if (depth > 5 || hits.length >= 40) return;
    const entries = await readdir(dirPath, { withFileTypes: true }).catch(() => []);
    for (const entry of entries) {
      if (hits.length >= 40) break;
      if (entry.isDirectory()) {
        if (!skipDirs.has(entry.name) && entry.name !== 'runtime') await walk(join(dirPath, entry.name), relBase ? `${relBase}/${entry.name}` : entry.name, depth + 1);
      } else if (entry.isFile() && codeExts.has(extname(entry.name).toLowerCase())) {
        const rel = relBase ? `${relBase}/${entry.name}` : entry.name;
        const text = await readFile(join(dirPath, entry.name), 'utf8').catch(() => '');
        const lines = text.split(/\r?\n/);
        for (let i = 0; i < lines.length && hits.length < 40; i++) {
          if (lines[i].toLowerCase().includes(needle)) hits.push(`${rel}:${i + 1}:${lines[i].trim().slice(0, 140)}`);
        }
      }
    }
  }
  await walk(ws, '', 0);
  return hits.join('\n') || 'Eşleşme bulunamadı.';
}

/** Gemma 4 SWE harness tool: find imports, exported symbols, and caller/callee neighbors. */
async function toolGetCodeNeighbors(ws, target) {
  if (!target || typeof target !== 'string') throw new Error('Dosya yolu veya sembol adı gerekli.');
  const trimmed = target.trim();
  const looksLikeFile = trimmed.includes('/') || trimmed.includes('\\') || /\.[a-z0-9]+$/i.test(trimmed);

  if (looksLikeFile) {
    const fileData = await readWorkspaceFile(ws, trimmed);
    const imports = [...fileData.content.matchAll(/import\s+[\s\S]*?\s+from\s+['"]([^'"]+)['"]|require\(['"]([^'"]+)['"]\)/g)]
      .map(m => m[1] || m[2]).slice(0, 25);
    const definitions = [...fileData.content.matchAll(/(?:export\s+)?(?:async\s+)?(?:function|class)\s+([a-zA-Z0-9_$]+)|(?:export\s+const|def)\s+([a-zA-Z0-9_]+)/g)]
      .map(m => m[1] || m[2]).slice(0, 30);
    const baseName = fileData.name.replace(/\.[^.]+$/, '');
    const callers = await toolRgSearch(ws, baseName);
    return JSON.stringify({ file: fileData.path, imports, definitions, referencesInWorkspace: callers.split('\n').slice(0, 20) }, null, 2);
  }

  const refs = await toolRgSearch(ws, trimmed);
  return JSON.stringify({ symbol: trimmed, neighbors: refs.split('\n').slice(0, 30) }, null, 2);
}

async function toolReadScoped(ws, relPath, startLine = 1, endLine = 140) {
  const data = await readWorkspaceFile(ws, relPath);
  const lines = data.content.split(/\r?\n/);
  const start = Math.max(1, Number(startLine) || 1);
  const end = Math.min(lines.length, Math.max(start, Math.min(start + 199, Number(endLine) || start + 139)));
  const numbered = lines.slice(start - 1, end).map((l, idx) => `${start + idx}: ${l}`).join('\n');
  return `Dosya: ${data.path} (${start}-${end} / ${lines.length} satır)\n${numbered}`;
}

async function toolEditFile(ws, relPath, target, replacement) {
  if (typeof target !== 'string' || !target.length || typeof replacement !== 'string') {
    throw new Error('target ve replacement metni gerekli.');
  }
  const data = await readWorkspaceFile(ws, relPath);
  const count = data.content.split(target).length - 1;
  if (count === 0) throw new Error('target metni dosyada bulunamadı. Önce read_file ile satırları doğrula.');
  if (count > 1) throw new Error(`target metni dosyada ${count} kez geçiyor; daha benzersiz bağlam ver.`);
  const updated = data.content.replace(target, replacement);
  const res = await writeWorkspaceFile(ws, relPath, updated);
  return `Güncellendi: ${res.path} (${res.size} bayt)`;
}

async function toolSubmitPatch(ws, summary = '', verifyCommand = '') {
  const gitRes = await runTerminalCommand(ws, 'if (Test-Path .git) { git status -sb; git diff --stat } else { "git deposu değil; doğrudan çalışma alanı dosyaları güncellendi." }');
  let verifyOut = null;
  if (verifyCommand) verifyOut = await runTerminalCommand(ws, verifyCommand);
  return JSON.stringify({
    patchGate: 'submitted',
    summary,
    git: gitRes.stdout.trim() || gitRes.stderr.trim(),
    verification: verifyOut ? { ok: verifyOut.ok, exitCode: verifyOut.exitCode, output: `${verifyOut.stdout}\n${verifyOut.stderr}`.trim().slice(0, 1500) } : null,
  }, null, 2);
}

function buildCoreTools() {
  return [
    {
      name: 'rg_search',
      description: 'Çalışma alanında ripgrep ile hızlı metin/sembol araması yapar (satır numaraları döner).',
      parameters: { type: 'object', properties: { query: { type: 'string' }, glob: { type: 'string' } }, required: ['query'] },
    },
    {
      name: 'get_code_neighbors',
      description: 'Kaggle Gemma 4 SWE aracı: bir dosya veya sembolün importlarını, tanımlarını ve çağrıldığı komşu dosyaları çıkarır.',
      parameters: { type: 'object', properties: { target: { type: 'string', description: 'Göreli dosya yolu veya sembol adı' } }, required: ['target'] },
    },
    {
      name: 'read_file',
      description: 'Çalışma alanındaki metin dosyasını satır aralığıyla (en fazla 200 satır) okur.',
      parameters: { type: 'object', properties: { path: { type: 'string' }, start_line: { type: 'integer' }, end_line: { type: 'integer' } }, required: ['path'] },
    },
    {
      name: 'edit_file',
      description: 'Dosyadaki benzersiz target parçasını replacement ile değiştirir.',
      parameters: { type: 'object', properties: { path: { type: 'string' }, target: { type: 'string' }, replacement: { type: 'string' } }, required: ['path', 'target', 'replacement'] },
    },
    {
      name: 'write_file',
      description: 'Yeni dosya oluşturur veya mevcut metin dosyasının tamamını yazar.',
      parameters: { type: 'object', properties: { path: { type: 'string' }, content: { type: 'string' } }, required: ['path', 'content'] },
    },
    {
      name: 'run_command',
      description: 'Çalışma alanında PowerShell komutu/test/script çalıştırır.',
      parameters: { type: 'object', properties: { command: { type: 'string' } }, required: ['command'] },
    },
    {
      name: 'submit_patch',
      description: 'Görev tamamlandığında git durumunu/fark özetini ve opsiyonel doğrulama komutunu çalıştırıp yamayı sonlandırır.',
      parameters: { type: 'object', properties: { summary: { type: 'string' }, verify_command: { type: 'string' } }, required: ['summary'] },
    },
  ];
}

function compactMessagesForContext(messages, keepRecent = 6) {
  let savedChars = 0;
  const cutoff = Math.max(1, messages.length - keepRecent);
  const compacted = messages.map((msg, idx) => {
    if (idx < cutoff && msg.role === 'tool' && typeof msg.content === 'string' && msg.content.length > 700) {
      savedChars += msg.content.length - 500;
      return { ...msg, content: `${msg.content.slice(0, 480)}\n...(bağlam tasarrufu için sıkıştırıldı: ${msg.content.length} karakter)` };
    }
    return msg;
  });
  return { compacted, savedChars };
}

/* ---------------- Public Config API ---------------- */

async function resolveCmdPath(binName, fallbackPath = '') {
  if (fallbackPath && existsSync(fallbackPath)) return fallbackPath;
  try {
    const { stdout } = await run('where.exe', [binName], { windowsHide: true, timeout: 3000 });
    const first = stdout.split(/\r?\n/).map(l => l.trim()).find(Boolean);
    return first && existsSync(first) ? first : '';
  } catch {
    return '';
  }
}

/** Return inventory of all installed local CLI binaries, harness engines, SWE tools, and MCP servers. */
export async function getCliToolsInventory() {
  const localBin = join(process.env.USERPROFILE || '', '.local', 'bin');
  const appData = process.env.LOCALAPPDATA || '';
  const uvPath = join(appData, 'hermes', 'tools', 'uv-0.13.5-win32-x64', 'uv.exe');
  const specs = [
    ['kaggle', 'Kaggle CLI', 'Yarışma, veri seti ve benchmark CLI', join(localBin, 'kaggle.exe')],
    ['ripgrep', 'Ripgrep (rg)', 'Hızlı kod ve sembol arama motoru', codexRg],
    ['hermes', 'Hermes Agent', 'Kaggle PLE #1 otonom agent harness', hermesExe],
    ['pi', 'Pi Coding Agent', 'Kaggle PLE referans coding harness', piCli],
    ['codex', 'Codex CLI', 'OpenAI ChatGPT OAuth kodlama ajanı', join(appData, 'Programs', 'OpenAI', 'Codex', 'bin', 'codex.exe')],
    ['agy', 'Antigravity CLI', 'Google Gemini Antigravity OAuth ajanı', join(appData, 'agy', 'bin', 'agy.exe')],
    ['nanobot', 'Nanobot CLI', 'Kişisel görev ve otomasyon ajanı', join(root, 'runtime', 'bin', 'nanobot.exe')],
    ['openclaw', 'OpenClaw CLI', 'Çoklu kanal ajan kontrol paneli', join(root, 'runtime', 'openclaw', 'node_modules', 'openclaw', 'openclaw.mjs')],
    ['uv', 'uv (Python Manager)', 'Hızlı Python araç ve ortam yöneticisi', uvPath],
    ['node', 'Node.js 24', 'Agent Hub yerel çalışma zamanı', nodeBin],
    ['git', 'Git', 'Sürüm kontrolü ve submit_patch fark analizi', ''],
    ['gh', 'GitHub CLI', 'Depo, PR ve issue yönetimi', ''],
    ['python', 'Python', 'Sayısal doğrulama ve veri bilimi çalıştırıcısı', ''],
  ];
  return Promise.all(specs.map(async ([id, name, role, candidate]) => {
    const resolved = candidate && existsSync(candidate) ? candidate : (await resolveCmdPath(`${id}.exe`, candidate));
    return { id, name, role, available: Boolean(resolved), path: resolved || candidate || '' };
  }));
}

/** Return available harness engines, Kaggle skills, built-in SWE tools, CLI inventory, and MCP servers. */
export async function getHarnessInfo() {
  const [mcp, cliTools] = await Promise.all([listMcpServers(), getCliToolsInventory()]);
  return {
    engines: harnessEngines,
    skills: skillProfiles.map(s => ({ id: s.id, name: s.name, description: s.description })),
    coreTools: buildCoreTools().map(t => ({ name: t.name, description: t.description, parameters: t.parameters })),
    cliTools,
    mcpServers: mcp.servers,
    rgAvailable: existsSync(codexRg),
    hermesAvailable: existsSync(hermesExe),
    piAvailable: existsSync(piCli),
  };
}

/** Run code-graph neighbor inspection for the Tools UI. */
export async function inspectCodeNeighbors(workspaceRoot, target) {
  const ws = await resolveWorkspace(workspaceRoot);
  return JSON.parse(await toolGetCodeNeighbors(ws, target));
}

/* ---------------- Engine Runners ---------------- */

async function runToolLoopHarness(body, ws, skill, res) {
  const gw = providerBaseUrls[body.provider];
  if (!gw) throw new Error(`${body.provider} API araç döngüsü bu sağlayıcıyı desteklemiyor.`);
  const key = await readGatewayKey(body.provider);
  if (!key) throw new Error(`${body.provider} için Hesaplar sekmesinden API anahtarı gir.`);

  const maxSteps = Math.max(2, Math.min(18, Number(body.maxSteps) || 10));
  const mode = body.mode === 'edit' ? 'edit' : 'ask';
  const mcpTools = await getEnabledMcpTools(ws);
  const coreTools = buildCoreTools().filter(t => mode === 'edit' || !['edit_file', 'write_file', 'submit_patch'].includes(t.name));
  const toolRegistry = new Map();

  for (const t of coreTools) toolRegistry.set(t.name, { type: 'core', def: t });
  for (const st of selfToolDefinitions()) {
    if (mode === 'edit' || st.name === 'self_status' || st.name === 'self_test') {
      toolRegistry.set(st.name, { type: 'self', def: st });
    }
  }
  for (const mt of mcpTools) toolRegistry.set(mt.qualifiedName, { type: 'mcp', def: mt });

  const openAiTools = [...toolRegistry.entries()].map(([name, entry]) => ({
    type: 'function',
    function: { name, description: entry.def.description, parameters: entry.def.parameters },
  }));

  const ctxParts = [skill.prompt, `Çalışma alanı: ${ws} · Mod: ${mode === 'edit' ? 'Düzenleme Yetkili' : 'Salt Okunur (yalnızca oku/ara)'}`];
  if (body.activeFile?.path) {
    ctxParts.push(`Kullanıcı şu an editörde "${body.activeFile.path}" dosyasına bakıyor:\n\`\`\`\n${String(body.activeFile.content || '').slice(0, 5000)}\n\`\`\``);
  }
  if (body.selection) {
    ctxParts.push(`Seçili kod:\n\`\`\`\n${String(body.selection).slice(0, 2500)}\n\`\`\``);
  }

  const history = Array.isArray(body.messages) ? body.messages.slice(-10).map(m => ({ role: m.role, content: String(m.content || '').slice(0, 12000) })) : [];
  const loopMessages = [{ role: 'system', content: ctxParts.join('\n\n') }, ...history];

  res.writeHead(200, { 'Content-Type': 'application/x-ndjson; charset=utf-8' });
  const emit = evt => { if (!res.writableEnded) res.write(`${JSON.stringify(evt)}\n`); };
  const abortController = new AbortController();
  res.once('close', () => abortController.abort());

  let totalUsage = { input: 0, output: 0 };
  let finalText = '';

  try {
    for (let step = 1; step <= maxSteps; step++) {
      emit({ harnessStep: { step, maxSteps, phase: 'plan' } });
      const { compacted, savedChars } = compactMessagesForContext(loopMessages);
      if (savedChars > 0) emit({ compaction: { savedChars } });

      const apiRes = await fetch(`${gw.base}/chat/completions`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: body.model,
          messages: compacted,
          tools: openAiTools,
          tool_choice: 'auto',
          max_tokens: 2048,
        }),
        redirect: 'error',
        signal: AbortSignal.any([abortController.signal, AbortSignal.timeout(90000)]),
      });

      if (!apiRes.ok) {
        const errBody = await apiRes.text().catch(() => '');
        throw new Error(`Model yanıt vermedi (HTTP ${apiRes.status}): ${errBody.slice(0, 200)}`);
      }
      const data = await apiRes.json();
      if (data.usage) {
        totalUsage.input += Number(data.usage.prompt_tokens || 0);
        totalUsage.output += Number(data.usage.completion_tokens || 0);
      }

      const choice = data.choices?.[0]?.message;
      if (!choice) throw new Error('Model boş yanıt döndürdü.');

      const calls = Array.isArray(choice.tool_calls) ? choice.tool_calls : [];
      if (!calls.length) {
        finalText = choice.content || '(Yanıt boş)';
        emit({ delta: finalText });
        emit({ usage: totalUsage });
        emit({ done: true });
        return res.end();
      }

      loopMessages.push({
        role: 'assistant',
        content: choice.content || null,
        tool_calls: calls,
      });

      for (const tc of calls) {
        const fnName = tc.function?.name || '';
        let args = {};
        try { args = JSON.parse(tc.function?.arguments || '{}'); } catch {}
        emit({ toolCall: { id: tc.id, name: fnName, args } });
        const started = Date.now();
        let output = '';
        let ok = true;
        try {
          const entry = toolRegistry.get(fnName);
          if (!entry) throw new Error(`Araç izinli değil veya bulunamadı: ${fnName}`);
          if (entry.type === 'mcp') {
            const mcpRes = await callMcpTool(entry.def.serverId, entry.def.toolName, args, ws);
            ok = mcpRes.ok;
            output = mcpRes.text;
          } else if (entry.type === 'self') {
            output = await runSelfTool(fnName, args);
          } else {
            switch (fnName) {
              case 'rg_search': output = await toolRgSearch(ws, args.query, args.glob); break;
              case 'get_code_neighbors': output = await toolGetCodeNeighbors(ws, args.target); break;
              case 'read_file': output = await toolReadScoped(ws, args.path, args.start_line, args.end_line); break;
              case 'edit_file': output = await toolEditFile(ws, args.path, args.target, args.replacement); break;
              case 'write_file': {
                const wr = await writeWorkspaceFile(ws, args.path, args.content);
                output = `Yazıldı: ${wr.path} (${wr.size} bayt)`;
                break;
              }
              case 'run_command': {
                const cmdRes = await runTerminalCommand(ws, args.command);
                ok = cmdRes.ok;
                output = `Çıkış ${cmdRes.exitCode} (${cmdRes.durationMs}ms)\n${cmdRes.stdout}\n${cmdRes.stderr}`.trim();
                break;
              }
              case 'submit_patch': output = await toolSubmitPatch(ws, args.summary, args.verify_command); break;
              default: throw new Error(`Desteklenmeyen araç: ${fnName}`);
            }
          }
        } catch (err) {
          ok = false;
          output = `Araç hatası: ${err.message}`;
        }
        const trimmedOut = String(output).slice(0, 6000);
        emit({ toolResult: { id: tc.id, name: fnName, ok, summary: trimmedOut.slice(0, 220), durationMs: Date.now() - started } });
        loopMessages.push({ role: 'tool', tool_call_id: tc.id, content: trimmedOut });
      }
    }

    emit({ delta: finalText || 'Maksimum adım sınırına ulaşıldı; toplanan araç gözlemleri tamamlandı.' });
    emit({ usage: totalUsage });
    emit({ done: true });
  } catch (err) {
    if (!abortController.signal.aborted) emit({ error: err.message });
  } finally {
    res.end();
  }
}

async function runHermesHarness(body, ws, skill, res) {
  if (!existsSync(hermesExe)) throw new Error('Hermes CLI kurulu değil.');
  const maxTurns = Math.max(2, Math.min(20, Number(body.maxSteps) || 10));
  const promptParts = [skill.prompt, `Çalışma alanı: ${ws}`];
  if (body.activeFile?.path) promptParts.push(`Açık dosya (${body.activeFile.path}):\n\`\`\`\n${String(body.activeFile.content || '').slice(0, 5000)}\n\`\`\``);
  if (body.selection) promptParts.push(`Seçili kod:\n\`\`\`\n${String(body.selection).slice(0, 2500)}\n\`\`\``);
  const latest = Array.isArray(body.messages) ? body.messages.at(-1)?.content || '' : '';
  promptParts.push(`Görev:\n${latest}`);

  const args = ['chat', '--query-file', '-', '--oneshot', '--format', 'stream-json', '--in', ws, '--max-turns', String(maxTurns)];
  if (body.provider && body.provider !== 'codex-cli' && body.provider !== 'agy-cli' && providerBaseUrls[body.provider]) {
    const key = await readGatewayKey(body.provider);
    if (!key) throw new Error(`${body.provider} için Hesaplar sekmesinden API anahtarı gir.`);
    args.push('--provider', 'custom', '--base-url', providerBaseUrls[body.provider].base, '--api-key', key);
    if (body.model) args.push('-m', body.model);
  }

  const child = spawn(hermesExe, args, { cwd: ws, windowsHide: true });
  res.writeHead(200, { 'Content-Type': 'application/x-ndjson; charset=utf-8' });
  const emit = evt => { if (!res.writableEnded) res.write(`${JSON.stringify(evt)}\n`); };
  let settled = false;
  const finish = () => { if (!settled) { settled = true; res.end(); } };
  res.once('close', () => { try { child.kill(); } catch {} });

  let buf = '';
  let streamedText = '';
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', chunk => {
    buf += chunk;
    const lines = buf.split(/\r?\n/);
    buf = lines.pop();
    for (const line of lines) {
      if (!line.trim().startsWith('{')) continue;
      try {
        const evt = JSON.parse(line);
        if (evt.type === 'text' && typeof evt.text === 'string') {
          streamedText += evt.text;
          emit({ delta: evt.text });
        } else if (evt.type === 'tool_use' || evt.type === 'tool_call') {
          emit({ toolCall: { id: evt.id || 'hermes', name: evt.name || 'tool', args: evt.input || evt.args || {} } });
        } else if (evt.type === 'tool_result') {
          emit({ toolResult: { id: evt.id || 'hermes', name: evt.name || 'tool', ok: !evt.is_error, summary: String(evt.content || '').slice(0, 200), durationMs: 0 } });
        } else if (evt.type === 'result') {
          if (!streamedText && typeof evt.text === 'string') emit({ delta: evt.text });
          if (evt.tokens) emit({ usage: { input: evt.tokens.input ?? null, output: evt.tokens.output ?? null, cost: null } });
        }
      } catch {}
    }
  });
  let errOut = '';
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', d => { errOut += d; });
  child.once('error', err => { emit({ error: err.message }); finish(); });
  child.once('close', code => {
    if (code !== 0 && !streamedText) emit({ error: errOut.trim() || `Hermes çıkış kodu: ${code}` });
    else emit({ done: true });
    finish();
  });
  child.stdin.end(promptParts.join('\n\n'));
}

async function runPiHarness(body, ws, skill, res) {
  if (!existsSync(piCli)) throw new Error('Pi Coding Agent kurulu değil.');
  const provMap = { openrouter: 'openrouter', openai: 'openai', google: 'google', anthropic: 'anthropic', xai: 'xai', groq: 'groq' };
  const piProvider = provMap[body.provider];
  if (!piProvider) throw new Error(`Pi harness şu sağlayıcılar için desteklenir: ${Object.keys(provMap).join(', ')}`);
  const key = await readGatewayKey(body.provider);
  if (!key) throw new Error(`${body.provider} için Hesaplar sekmesinden API anahtarı gir.`);

  const promptParts = [skill.prompt, `Çalışma alanı: ${ws}`];
  if (body.activeFile?.path) promptParts.push(`Açık dosya (${body.activeFile.path}):\n\`\`\`\n${String(body.activeFile.content || '').slice(0, 4000)}\n\`\`\``);
  const latest = Array.isArray(body.messages) ? body.messages.at(-1)?.content || '' : '';
  promptParts.push(latest);

  const args = [piCli, '--mode', 'json', '--no-session', '--provider', piProvider, '--model', body.model, '-p', promptParts.join('\n\n').slice(0, 7000)];
  if (body.mode !== 'edit') args.push('--tools', 'read');
  const child = spawn(nodeBin, args, { cwd: ws, windowsHide: true, env: { ...process.env, [providerBaseUrls[body.provider].env]: key } });

  res.writeHead(200, { 'Content-Type': 'application/x-ndjson; charset=utf-8' });
  const emit = evt => { if (!res.writableEnded) res.write(`${JSON.stringify(evt)}\n`); };
  let settled = false;
  const finish = () => { if (!settled) { settled = true; res.end(); } };
  res.once('close', () => { try { child.kill(); } catch {} });

  let buf = '';
  let streamedText = '';
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', chunk => {
    buf += chunk;
    const lines = buf.split(/\r?\n/);
    buf = lines.pop();
    for (const line of lines) {
      if (!line.trim().startsWith('{')) continue;
      try {
        const evt = JSON.parse(line);
        if (evt.type === 'message_update' && evt.assistantMessageEvent?.type === 'text_delta') {
          streamedText += evt.assistantMessageEvent.delta || '';
          emit({ delta: evt.assistantMessageEvent.delta || '' });
        } else if (evt.type === 'tool_execution_start') {
          emit({ toolCall: { id: evt.toolCallId || 'pi', name: evt.toolName || 'tool', args: evt.args || {} } });
        } else if (evt.type === 'tool_execution_end') {
          emit({ toolResult: { id: evt.toolCallId || 'pi', name: evt.toolName || 'tool', ok: !evt.isError, summary: String(evt.result || '').slice(0, 200), durationMs: 0 } });
        }
      } catch {}
    }
  });
  let errOut = '';
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', d => { errOut += d; });
  child.once('error', err => { emit({ error: err.message }); finish(); });
  child.once('close', code => {
    if (code !== 0 && !streamedText) emit({ error: errOut.trim() || `Pi Agent çıkış kodu: ${code}` });
    else emit({ done: true });
    finish();
  });
}

export const harnessTools = {
  rgSearch: toolRgSearch,
  getCodeNeighbors: toolGetCodeNeighbors,
  readScoped: toolReadScoped,
  editFile: toolEditFile,
  submitPatch: toolSubmitPatch,
  compactMessagesForContext,
};

/** Run the selected Kaggle-style Agent Harness against the active workspace. */
export async function runAgentHarness(body, res) {
  if (!body || typeof body.engine !== 'string') throw new Error('Bir agent harness seç.');
  const ws = await resolveWorkspace(body.workspace);
  const skill = skillProfiles.find(s => s.id === body.skill) || skillProfiles[0];

  if (body.engine === 'hermes-ple') return runHermesHarness(body, ws, skill, res);
  if (body.engine === 'pi-ple') return runPiHarness(body, ws, skill, res);
  if (body.engine === 'agent-hub-harness') return runToolLoopHarness(body, ws, skill, res);
  throw new Error('Bilinmeyen harness motoru.');
}
