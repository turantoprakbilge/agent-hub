import { createLogoSvg } from './logos.js';
import { getLang } from './i18n.js';

const get = id => document.getElementById(id);
const token = document.querySelector('meta[name=agent-hub-session]').content;

const STORAGE_ENGINE = 'agent-hub-ide-engine';
const STORAGE_SKILL = 'agent-hub-ide-skill';
const STORAGE_WS = 'agent-hub-ide-ws';

let toolsState = null;
let selectedTool = null;

function el(tag, text = '', cls = '') {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text) n.textContent = text;
  return n;
}

async function apiJson(route, body) {
  const headers = { 'X-Agent-Hub': token };
  const opts = { headers };
  if (body !== undefined) {
    opts.method = 'POST';
    opts.body = JSON.stringify(body);
    headers['Content-Type'] = 'application/json';
  }
  const res = await fetch(`/api/${route}`, opts);
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

function notifyTools(msg, isError = false) {
  const fb = get('feedback');
  if (!fb) return;
  fb.textContent = msg;
  fb.classList.toggle('error', isError);
  fb.hidden = false;
  clearTimeout(fb._toolsTimer);
  fb._toolsTimer = setTimeout(() => { fb.hidden = true; }, 4500);
}

function activeWorkspace() {
  return localStorage.getItem(STORAGE_WS) || '';
}

function searchNeedle() {
  return (get('tools-search')?.value || '').trim().toLowerCase();
}

function matchesSearch(...fields) {
  const q = searchNeedle();
  if (!q) return true;
  return fields.some(f => String(f || '').toLowerCase().includes(q));
}

function renderSummary() {
  const info = toolsState;
  if (!info) return;
  const enginesReady = info.engines.filter(e => e.ready).length;
  const enabledMcp = info.mcpServers.filter(s => s.enabled && s.available).length;
  const totalTools = info.mcpServers.reduce((sum, s) => sum + (s.toolsCount || 0), 0);
  const cliReady = info.cliTools.filter(c => c.available).length;

  const en = getLang() === 'en';
  get('tools-summary').textContent = en
    ? `${enginesReady}/${info.engines.length} harnesses ready · ${enabledMcp}/${info.mcpServers.length} MCP active` +
      (totalTools ? ` · ${totalTools} live MCP tools` : '') +
      ` · ${cliReady}/${info.cliTools.length} CLIs installed`
    : `${enginesReady}/${info.engines.length} harness hazır · ${enabledMcp}/${info.mcpServers.length} MCP aktif` +
      (totalTools ? ` · ${totalTools} canlı MCP aracı taranmış` : '') +
      ` · ${cliReady}/${info.cliTools.length} yerel CLI kurulu`;
}

function renderEnginesAndSkills() {
  const grid = get('tools-engines-grid');
  grid.replaceChildren();
  const curEngine = localStorage.getItem(STORAGE_ENGINE) || 'direct';
  const curSkill = localStorage.getItem(STORAGE_SKILL) || 'kaggle-swe';

  for (const eng of toolsState.engines) {
    if (!matchesSearch(eng.name, eng.id, eng.description)) continue;
    const card = el('article', '', 'card key-card');
    const head = el('div', '', 'card-head');
    const titleWrap = el('h3', '', 'brand-title-row');
    titleWrap.append(createLogoSvg(eng.id === 'agent-hub-harness' ? 'kaggle' : eng.id, 18), el('span', eng.name));
    head.append(titleWrap, el('span', eng.ready ? 'Hazır ✓' : 'Kurulum gerekli', `status ${eng.ready ? 'good' : 'wait'}`));
    const desc = el('p', eng.description, 'key-detail');
    const btns = el('div', '', 'buttons');
    const useBtn = el('button', curEngine === eng.id ? 'IDE’de Seçili ✓' : 'IDE’de Kullan ↗');
    useBtn.type = 'button';
    useBtn.disabled = !eng.ready;
    useBtn.addEventListener('click', () => {
      localStorage.setItem(STORAGE_ENGINE, eng.id);
      window.dispatchEvent(new Event('agenthub:harness-updated'));
      renderEnginesAndSkills();
      location.hash = '#workspace';
    });
    btns.append(useBtn);
    card.append(head, desc, btns);
    grid.append(card);
  }

  for (const sk of toolsState.skills) {
    if (!matchesSearch(sk.name, sk.id, sk.description, 'skill')) continue;
    const card = el('article', '', 'card key-card');
    const head = el('div', '', 'card-head');
    head.append(el('h3', `Skill: ${sk.name}`), el('span', curSkill === sk.id ? 'Varsayılan ✓' : 'Kullanılabilir', `status ${curSkill === sk.id ? 'good' : ''}`));
    const desc = el('p', sk.description, 'key-detail');
    const btns = el('div', '', 'buttons');
    const useBtn = el('button', curSkill === sk.id ? 'Varsayılan Skill ✓' : 'Skill Seç ↗', 'ghost');
    useBtn.type = 'button';
    useBtn.addEventListener('click', () => {
      localStorage.setItem(STORAGE_SKILL, sk.id);
      window.dispatchEvent(new Event('agenthub:harness-updated'));
      renderEnginesAndSkills();
      notifyTools(`Skill seçildi: ${sk.name}`);
    });
    btns.append(useBtn);
    card.append(head, desc, btns);
    grid.append(card);
  }
}

function sampleFromSchema(schema, keyName = '', depth = 0) {
  if (!schema || depth > 3) return {};
  const rawType = Array.isArray(schema.type)
    ? schema.type.find(t => t !== 'null') || schema.type[0]
    : (schema.type || (schema.properties ? 'object' : 'string'));

  if (rawType === 'object' || schema.properties) {
    const props = schema.properties || {};
    const req = new Set(Array.isArray(schema.required) ? schema.required : []);
    const out = {};
    for (const [k, sub] of Object.entries(props)) {
      // Skip protobuf-style presence/nullable helper fields unless explicitly required
      if (!req.has(k) && (/^has[A-Z]/.test(k) || /Nullable$/.test(k))) continue;
      if (req.has(k) || depth === 0 || Object.keys(props).length <= 6 || /name|query|slug|id|pageSize|competition|dataset|model/i.test(k)) {
        out[k] = sampleFromSchema(sub, k, depth + 1);
      }
    }
    return out;
  }
  if (rawType === 'array') return [];
  if (rawType === 'integer' || rawType === 'number') {
    if (/pageSize|limit|top/i.test(keyName)) return 20;
    return 0;
  }
  if (rawType === 'boolean') return false;
  if (/competitionName/i.test(keyName)) return 'titanic';
  return '';
}

function showInspector(serverId, tool) {
  selectedTool = { serverId, tool };
  const box = get('mcp-inspector');
  box.hidden = false;
  get('mcp-insp-title').textContent = `${serverId} → ${tool.name}`;
  get('mcp-insp-desc').textContent = tool.description || 'Açıklama yok.';
  get('mcp-insp-schema').textContent = JSON.stringify(tool.inputSchema || {}, null, 2);
  const exampleArgs = sampleFromSchema(tool.inputSchema || { type: 'object', properties: {} });
  get('mcp-insp-args').value = JSON.stringify(exampleArgs, null, 2);
  get('mcp-insp-result').textContent = '';
  box.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function renderMcpGrid() {
  const grid = get('tools-mcp-grid');
  grid.replaceChildren();
  for (const srv of toolsState.mcpServers) {
    if (!matchesSearch(srv.name, srv.id, srv.category, srv.description, ...(srv.tools || []).map(t => t.name))) continue;
    const card = el('article', '', 'card key-card');
    const head = el('div', '', 'card-head');
    const titleWrap = el('div', '');
    const h3 = el('h3', '', 'brand-title-row');
    h3.append(createLogoSvg(srv.id, 17), el('span', srv.name));
    titleWrap.append(h3, el('span', srv.category, 'ide-meta'));
    const statusLabel = !srv.available ? 'Bulunamadı' : srv.toolsCount ? `${srv.toolsCount} araç ✓` : (srv.enabled ? 'Etkin' : 'Kapalı');
    const statusCls = !srv.available ? 'wait' : (srv.toolsCount || srv.enabled ? 'good' : '');
    head.append(titleWrap, el('span', statusLabel, `status ${statusCls}`));

    const desc = el('p', srv.description, 'key-detail');
    const cmdLine = el('code', srv.commandLabel || '', 'tools-cmd');

    const chips = el('div', '', 'tools-chip-wrap');
    if (srv.tools?.length) {
      for (const tool of srv.tools) {
        const chip = el('button', tool.name, 'ide-chip');
        chip.type = 'button';
        chip.title = tool.description || tool.name;
        chip.addEventListener('click', () => showInspector(srv.id, tool));
        chips.append(chip);
      }
    } else {
      chips.append(el('span', 'Araçları görmek için "Test Et" butonuna bas.', 'ide-meta'));
    }

    const actions = el('div', '', 'buttons');
    const toggleBtn = el('button', srv.enabled ? 'Devre Dışı Bırak' : 'Etkinleştir', 'ghost');
    toggleBtn.type = 'button';
    toggleBtn.disabled = !srv.available;
    toggleBtn.addEventListener('click', async () => {
      toggleBtn.disabled = true;
      try {
        const res = await apiJson('harness/mcp/toggle', { id: srv.id, enabled: !srv.enabled });
        toolsState.mcpServers = res.servers;
        renderSummary();
        renderMcpGrid();
        window.dispatchEvent(new Event('agenthub:harness-updated'));
      } catch (err) {
        notifyTools(err.message, true);
        toggleBtn.disabled = false;
      }
    });

    const probeBtn = el('button', 'Test Et (Probe)');
    probeBtn.type = 'button';
    probeBtn.disabled = !srv.available;
    probeBtn.addEventListener('click', async () => {
      probeBtn.disabled = true;
      probeBtn.textContent = 'Taranıyor…';
      try {
        const res = await apiJson('harness/mcp/probe', { id: srv.id, workspace: activeWorkspace() });
        const target = toolsState.mcpServers.find(x => x.id === srv.id);
        if (target) {
          target.connected = true;
          target.toolsCount = res.toolsCount;
          target.tools = res.tools;
        }
        renderSummary();
        renderMcpGrid();
        window.dispatchEvent(new Event('agenthub:harness-updated'));
        notifyTools(`${srv.name}: ${res.toolsCount} canlı araç doğrulandı.`);
      } catch (err) {
        notifyTools(err.message, true);
        probeBtn.disabled = false;
        probeBtn.textContent = 'Test Et (Probe)';
      }
    });
    actions.append(toggleBtn, probeBtn);

    if (srv.custom) {
      const rmBtn = el('button', 'Sil', 'ghost danger');
      rmBtn.type = 'button';
      rmBtn.addEventListener('click', async () => {
        try {
          const res = await apiJson('harness/mcp/custom/remove', { id: srv.id });
          toolsState.mcpServers = res.servers;
          renderSummary();
          renderMcpGrid();
          window.dispatchEvent(new Event('agenthub:harness-updated'));
        } catch (err) {
          notifyTools(err.message, true);
        }
      });
      actions.append(rmBtn);
    }

    card.append(head, desc, cmdLine, chips, actions);
    grid.append(card);
  }
}

function renderCoreTools() {
  const grid = get('tools-core-grid');
  grid.replaceChildren();
  for (const t of toolsState.coreTools || []) {
    if (!matchesSearch(t.name, t.description, 'swe')) continue;
    const card = el('article', '', 'card key-card');
    const head = el('div', '', 'card-head');
    head.append(el('h3', t.name), el('span', 'Yerleşik ✓', 'status good'));
    card.append(head, el('p', t.description, 'key-detail'));
    grid.append(card);
  }
}

function renderCliInventory() {
  const list = get('tools-cli-list');
  list.replaceChildren();
  for (const cli of toolsState.cliTools || []) {
    if (!matchesSearch(cli.name, cli.id, cli.role, cli.path)) continue;
    const row = el('li', '', 'cli-row');
    const info = el('div', '', 'cli-info');
    const cliTitle = el('strong', '', 'brand-title-row');
    cliTitle.append(createLogoSvg(cli.id, 16), el('span', cli.name));
    info.append(cliTitle, el('span', cli.role, 'ide-meta'), el('code', cli.path || 'Bulunamadı', 'tools-cmd'));
    const right = el('div', '', 'buttons');
    right.append(el('span', cli.available ? 'Hazır ✓' : 'Kurulu değil', `status ${cli.available ? 'good' : 'wait'}`));
    if (cli.path) {
      const copyBtn = el('button', 'Yolu Kopyala', 'ghost small');
      copyBtn.type = 'button';
      copyBtn.addEventListener('click', () => {
        navigator.clipboard?.writeText(cli.path).catch(() => {});
        notifyTools(`${cli.name} yolu kopyalandı.`);
      });
      right.append(copyBtn);
    }
    row.append(info, right);
    list.append(row);
  }
}

async function refreshMemoryGraph() {
  const out = get('tools-memory-out');
  out.textContent = 'Kalıcı hafıza grafı okunuyor…';
  try {
    const res = await apiJson('harness/mcp/call', { id: 'memory', tool: 'read_graph', args: {}, workspace: activeWorkspace() });
    out.textContent = res.text || '{}';
  } catch (err) {
    out.textContent = `Okunamadı: ${err.message}`;
  }
}

async function loadToolsHub() {
  try {
    toolsState = await apiJson('harness/info');
    renderSummary();
    renderEnginesAndSkills();
    renderMcpGrid();
    renderCoreTools();
    renderCliInventory();
  } catch (err) {
    get('tools-summary').textContent = err.message;
  }
}

function wireToolsEvents() {
  get('tools-search').addEventListener('input', () => {
    if (!toolsState) return;
    renderEnginesAndSkills();
    renderMcpGrid();
    renderCoreTools();
    renderCliInventory();
  });

  get('tools-refresh').addEventListener('click', loadToolsHub);

  get('tools-probe-all').addEventListener('click', async event => {
    const btn = event.currentTarget;
    btn.disabled = true;
    btn.textContent = 'Tüm MCP’ler taranıyor…';
    try {
      const res = await apiJson('harness/mcp/probe-all', { workspace: activeWorkspace() });
      toolsState.mcpServers = res.servers;
      renderSummary();
      renderMcpGrid();
      window.dispatchEvent(new Event('agenthub:harness-updated'));
      notifyTools(`${res.probedCount}/${res.totalAttempted} etkin MCP sunucusu tarandı.`);
    } catch (err) {
      notifyTools(err.message, true);
    } finally {
      btn.disabled = false;
      btn.textContent = '⚡ Tüm MCP’leri Tara';
    }
  });

  get('mcp-insp-close').addEventListener('click', () => { get('mcp-inspector').hidden = true; });
  get('mcp-insp-run').addEventListener('click', async event => {
    if (!selectedTool) return;
    const btn = event.currentTarget;
    btn.disabled = true;
    const resultEl = get('mcp-insp-result');
    resultEl.textContent = 'Çalıştırılıyor…';
    try {
      const args = JSON.parse(get('mcp-insp-args').value || '{}');
      const res = await apiJson('harness/mcp/call', {
        id: selectedTool.serverId,
        tool: selectedTool.tool.name,
        args,
        workspace: activeWorkspace(),
      });
      resultEl.textContent = res.ok === false ? `⚠️ MCP Hatası:\n${res.text}` : res.text;
    } catch (err) {
      resultEl.textContent = `Hata: ${err.message}`;
    } finally {
      btn.disabled = false;
    }
  });

  get('add-mcp-form').addEventListener('submit', async event => {
    event.preventDefault();
    try {
      const res = await apiJson('harness/mcp/custom', {
        name: get('custom-mcp-name').value,
        command: get('custom-mcp-cmd').value,
        args: get('custom-mcp-args').value,
        description: get('custom-mcp-desc').value,
      });
      toolsState.mcpServers = res.servers;
      event.target.reset();
      renderSummary();
      renderMcpGrid();
      window.dispatchEvent(new Event('agenthub:harness-updated'));
      notifyTools('Özel MCP sunucusu eklendi.');
    } catch (err) {
      notifyTools(err.message, true);
    }
  });

  get('neighbors-form').addEventListener('submit', async event => {
    event.preventDefault();
    const out = get('neighbors-out');
    out.textContent = 'Kod grafı çözümleniyor…';
    try {
      const res = await apiJson('harness/neighbors', {
        workspace: activeWorkspace(),
        target: get('neighbors-target').value,
      });
      out.textContent = JSON.stringify(res, null, 2);
    } catch (err) {
      out.textContent = `Hata: ${err.message}`;
    }
  });

  get('tools-memory-refresh').addEventListener('click', refreshMemoryGraph);
}

let wired = false;
window.addEventListener('agenthub:viewchange', event => {
  if (event.detail?.view === 'tools') {
    if (!wired) { wired = true; wireToolsEvents(); }
    loadToolsHub();
  }
});
window.addEventListener('agenthub:harness-updated', () => {
  if (!get('tools').hidden) loadToolsHub();
});
window.addEventListener('agenthub:langchange', () => {
  if (toolsState) renderSummary();
});

if (!get('tools').hidden) {
  wired = true;
  wireToolsEvents();
  loadToolsHub();
}
