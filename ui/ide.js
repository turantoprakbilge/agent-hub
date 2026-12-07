import { createLogoSvg } from './logos.js';
import { Terminal } from '/vendor/xterm.mjs';
import { FitAddon } from '/vendor/xterm-fit.mjs';

const get = id => document.getElementById(id);
const token = document.querySelector('meta[name=agent-hub-session]').content;

const STORAGE_WS = 'agent-hub-ide-ws';
const STORAGE_MODEL = 'agent-hub-ide-model';
const STORAGE_PINS = 'agent-hub-ide-pins';
const STORAGE_HISTORY = 'agent-hub-ide-chat';
const STORAGE_ENGINE = 'agent-hub-ide-engine';
const STORAGE_SKILL = 'agent-hub-ide-skill';

const DEFAULT_PINS = [
  { provider: 'codex-cli', model: 'gpt-6.2-sol', label: 'Codex 6.2' },
  { provider: 'agy-cli', model: 'gemini-4-hydrogen-high', label: 'Gemini 4 OAuth' },
  { provider: 'openrouter', model: 'anthropic/claude-sonnet-4.5', label: 'OpenRouter Claude' },
  { provider: 'vercel', model: 'openai/gpt-5.2', label: 'Vercel GPT-5.2' },
  { provider: 'google', model: 'gemini-2.5-pro', label: 'Gemini 2.5 API' },
];

const ideState = {
  initialized: false,
  workspace: localStorage.getItem(STORAGE_WS) || '',
  expandedDirs: new Set(['']),
  dirCache: new Map(),
  openTabs: [],
  activeTabPath: '',
  providers: [],
  selected: loadJson(STORAGE_MODEL, { provider: 'codex-cli', model: 'gpt-6.2-sol' }),
  pins: loadJson(STORAGE_PINS, DEFAULT_PINS),
  messages: loadJson(STORAGE_HISTORY, []),
  priceMode: 'all',
  provFilter: '',
  harness: null,
  termHistory: [],
  termIdx: -1,
  chatAbort: null,
  xterm: null,
  fitAddon: null,
  ptyId: '',
  ptyAbort: null,
  ptyFallback: false,
  ptyInputBuf: '',
  ptyFlushTimer: null,
  ptyResizeObserver: null,
};

function loadJson(key, fallback) {
  try {
    const val = JSON.parse(localStorage.getItem(key) || 'null');
    return val ?? fallback;
  } catch {
    return fallback;
  }
}

function el(tag, text = '', cls = '') {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text) node.textContent = text;
  return node;
}

async function ideFetch(path, body, signal) {
  const headers = { 'X-Agent-Hub': token };
  const opts = { headers, signal };
  if (body !== undefined) {
    opts.method = 'POST';
    opts.body = JSON.stringify(body);
    headers['Content-Type'] = 'application/json';
  }
  const res = await fetch(`/api/${path}`, opts);
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
    throw new Error(err.error || `HTTP ${res.status}`);
  }
  return res;
}

async function ideJson(path, body) {
  return (await ideFetch(path, body)).json();
}

function activeTab() {
  return ideState.openTabs.find(t => t.path === ideState.activeTabPath) || null;
}

function isDirty(tab) {
  return Boolean(tab && tab.content !== tab.savedContent);
}

function showIdeNotice(msg, isError = false) {
  const fb = get('feedback');
  if (!fb) return;
  fb.textContent = msg;
  fb.classList.toggle('error', isError);
  fb.hidden = false;
  clearTimeout(fb._ideTimer);
  fb._ideTimer = setTimeout(() => { fb.hidden = true; }, 4500);
}

/* ---------------- Workspace & File Tree ---------------- */

async function loadWorkspaces() {
  const data = await ideJson('ide/workspaces');
  const select = get('ide-ws-select');
  select.replaceChildren(...data.workspaces.map(ws => {
    const opt = el('option', ws.name);
    opt.value = ws.path;
    return opt;
  }));
  const validSaved = data.workspaces.some(w => w.path === ideState.workspace);
  ideState.workspace = validSaved ? ideState.workspace : data.root;
  select.value = ideState.workspace;
  localStorage.setItem(STORAGE_WS, ideState.workspace);
  updateWorkspaceUI();
}

function updateWorkspaceUI() {
  const name = ideState.workspace.split(/[/\\]/).pop() || ideState.workspace;
  get('ide-term-cwd').textContent = ideState.workspace;
  get('ide-status-ws').textContent = name;
}

async function fetchDir(dir = '') {
  const q = new URLSearchParams({ workspace: ideState.workspace, dir });
  const data = await ideJson(`ide/tree?${q}`);
  ideState.dirCache.set(dir, data.entries);
  return data.entries;
}

function extBadge(name, kind) {
  if (kind === 'dir') return ['▸', true];
  const ext = name.includes('.') ? name.split('.').pop().toLowerCase().slice(0, 4) : 'txt';
  return [ext, false];
}

function renderTreeNodes(container, dir = '', depth = 0) {
  const entries = ideState.dirCache.get(dir) || [];
  for (const entry of entries) {
    const row = el('button', '', 'tree-row');
    row.type = 'button';
    row.style.paddingLeft = `${10 + depth * 14}px`;
    if (entry.kind === 'file' && entry.path === ideState.activeTabPath) row.classList.add('active');

    const [badgeText, isDir] = extBadge(entry.name, entry.kind);
    const expanded = isDir && ideState.expandedDirs.has(entry.path);
    const badge = el('span', isDir ? (expanded ? '▾' : '▸') : badgeText, isDir ? 'tree-ext dir' : 'tree-ext');
    const label = el('span', entry.name, 'tree-name');
    row.append(badge, label);

    row.addEventListener('click', async () => {
      if (entry.kind === 'dir') {
        if (ideState.expandedDirs.has(entry.path)) {
          ideState.expandedDirs.delete(entry.path);
        } else {
          ideState.expandedDirs.add(entry.path);
          if (!ideState.dirCache.has(entry.path)) await fetchDir(entry.path);
        }
        renderTree();
      } else {
        openFile(entry.path).catch(e => showIdeNotice(e.message, true));
      }
    });
    container.append(row);

    if (expanded) renderTreeNodes(container, entry.path, depth + 1);
  }
}

async function renderTree(searchQuery = get('ide-quick-open').value.trim()) {
  const tree = get('ide-tree');
  tree.replaceChildren();

  if (ideState.openTabs.length) {
    tree.append(el('div', `Açık Dosyalar (${ideState.openTabs.length})`, 'ide-section-label'));
    for (const tab of ideState.openTabs) {
      const row = el('button', '', `tree-row${tab.path === ideState.activeTabPath ? ' active' : ''}`);
      row.type = 'button';
      const dot = isDirty(tab) ? '● ' : '';
      row.append(el('span', extBadge(tab.name, 'file')[0], 'tree-ext'), el('span', `${dot}${tab.name}`, 'tree-name'));
      row.title = tab.path;
      row.addEventListener('click', () => activateTab(tab.path));
      tree.append(row);
    }
  }

  if (searchQuery) {
    tree.append(el('div', 'Arama Sonuçları', 'ide-section-label'));
    try {
      const q = new URLSearchParams({ workspace: ideState.workspace, q: searchQuery });
      const data = await ideJson(`ide/search?${q}`);
      if (!data.files.length) tree.append(el('div', 'Eşleşen dosya yok.', 'ide-section-label'));
      for (const file of data.files) {
        const row = el('button', '', `tree-row${file.path === ideState.activeTabPath ? ' active' : ''}`);
        row.type = 'button';
        row.title = file.path;
        row.append(el('span', extBadge(file.name, 'file')[0], 'tree-ext'), el('span', file.path, 'tree-name'));
        row.addEventListener('click', () => openFile(file.path).catch(e => showIdeNotice(e.message, true)));
        tree.append(row);
      }
    } catch (err) {
      showIdeNotice(err.message, true);
    }
    return;
  }

  tree.append(el('div', 'Dosya Gezgini', 'ide-section-label'));
  if (!ideState.dirCache.has('')) await fetchDir('');
  renderTreeNodes(tree, '', 0);
}

/* ---------------- Editor Tabs & Code Editing ---------------- */

function updateGutter() {
  const editor = get('ide-editor');
  const gutter = get('ide-gutter');
  const lines = editor.value.split('\n').length;
  const nums = [];
  for (let i = 1; i <= lines; i++) nums.push(i);
  gutter.textContent = nums.join('\n');
  gutter.scrollTop = editor.scrollTop;
  updateCursorInfo();
}

function updateCursorInfo() {
  const tab = activeTab();
  const editor = get('ide-editor');
  const info = get('ide-cursor-info');
  const statusFile = get('ide-status-file');
  if (!tab) {
    info.textContent = '';
    statusFile.textContent = 'Dosya açık değil';
    get('ide-ctx-label').textContent = 'Aktif dosya yok';
    return;
  }
  const pos = editor.selectionStart || 0;
  const before = editor.value.slice(0, pos);
  const line = before.split('\n').length;
  const col = pos - before.lastIndexOf('\n');
  info.textContent = `Sat ${line}, Süt ${col} · ${tab.language}`;
  statusFile.textContent = `${tab.path}${isDirty(tab) ? ' ●' : ''}`;
  get('ide-ctx-label').textContent = `Bağlam: ${tab.name}`;
}

function renderTabs() {
  const bar = get('ide-tabs');
  bar.replaceChildren();
  for (const tab of ideState.openTabs) {
    const item = el('div', '', `ide-tab${tab.path === ideState.activeTabPath ? ' active' : ''}`);
    item.title = tab.path;
    const title = el('span', `${tab.name}${isDirty(tab) ? ' ●' : ''}`);
    const close = el('button', '×', 'ide-tab-close');
    close.type = 'button';
    close.setAttribute('aria-label', `${tab.name} sekmesini kapat`);
    close.addEventListener('click', event => {
      event.stopPropagation();
      closeTab(tab.path);
    });
    item.addEventListener('click', () => activateTab(tab.path));
    item.append(title, close);
    bar.append(item);
  }
  const cur = activeTab();
  get('ide-welcome').hidden = Boolean(cur);
  get('ide-code-area').hidden = !cur;
  get('ide-save').disabled = !isDirty(cur);
  get('ide-ask-selection').disabled = !cur;
}

function activateTab(path) {
  ideState.activeTabPath = path;
  const tab = activeTab();
  if (tab) {
    const editor = get('ide-editor');
    editor.value = tab.content;
    updateGutter();
  }
  renderTabs();
  renderTree();
}

function closeTab(path) {
  const idx = ideState.openTabs.findIndex(t => t.path === path);
  if (idx === -1) return;
  ideState.openTabs.splice(idx, 1);
  if (ideState.activeTabPath === path) {
    const next = ideState.openTabs[idx] || ideState.openTabs[idx - 1] || null;
    ideState.activeTabPath = next ? next.path : '';
    if (next) get('ide-editor').value = next.content;
  }
  renderTabs();
  updateCursorInfo();
  renderTree();
}

async function openFile(relPath) {
  const existing = ideState.openTabs.find(t => t.path === relPath);
  if (existing) return activateTab(relPath);
  const q = new URLSearchParams({ workspace: ideState.workspace, path: relPath });
  const data = await ideJson(`ide/file?${q}`);
  ideState.openTabs.push({
    path: data.path,
    name: data.name,
    language: data.language,
    content: data.content,
    savedContent: data.content,
  });
  activateTab(data.path);
}

async function saveActiveFile() {
  const tab = activeTab();
  if (!tab) return;
  get('ide-save').disabled = true;
  try {
    await ideJson('ide/file', { workspace: ideState.workspace, path: tab.path, content: tab.content });
    tab.savedContent = tab.content;
    renderTabs();
    updateCursorInfo();
    renderTree();
    showIdeNotice(`Kaydedildi: ${tab.path}`);
  } catch (err) {
    showIdeNotice(err.message, true);
    get('ide-save').disabled = false;
  }
}

async function createNewEntry(kind) {
  const label = kind === 'dir' ? 'Yeni klasör yolu (örn: src/utils):' : 'Yeni dosya yolu (örn: hello.js):';
  const rel = window.prompt(label);
  if (!rel || !rel.trim()) return;
  try {
    const res = await ideJson('ide/create', { workspace: ideState.workspace, path: rel.trim(), kind });
    ideState.dirCache.clear();
    await renderTree();
    if (kind === 'file') await openFile(res.path);
    showIdeNotice(`Oluşturuldu: ${res.path}`);
  } catch (err) {
    showIdeNotice(err.message, true);
  }
}

/* ---------------- Integrated Terminal (ConPTY + xterm.js) ---------------- */

function appendTerminal(text) {
  if (ideState.xterm && !ideState.ptyFallback) {
    ideState.xterm.write(text.replace(/\r?\n/g, '\r\n'));
    return;
  }
  const out = get('ide-term-out');
  out.textContent += text;
  if (out.textContent.length > 64000) out.textContent = out.textContent.slice(-48000);
  out.scrollTop = out.scrollHeight;
}

function flushPtyInput() {
  clearTimeout(ideState.ptyFlushTimer);
  ideState.ptyFlushTimer = null;
  const data = ideState.ptyInputBuf;
  ideState.ptyInputBuf = '';
  if (!data || !ideState.ptyId) return;
  ideJson('ide/pty/input', { id: ideState.ptyId, data }).catch(err => {
    appendTerminal(`\r\n[pty hata] ${err.message}\r\n`);
  });
}

function sendPtyInput(data) {
  if (!ideState.ptyId || !data) return;
  ideState.ptyInputBuf += data;
  if (ideState.ptyInputBuf.length >= 256) {
    flushPtyInput();
  } else if (!ideState.ptyFlushTimer) {
    ideState.ptyFlushTimer = setTimeout(flushPtyInput, 12);
  }
}

function syncPtySize() {
  if (!ideState.xterm || !ideState.fitAddon || get('ide-terminal').hidden) return;
  try {
    ideState.fitAddon.fit();
    if (ideState.ptyId && ideState.xterm.cols && ideState.xterm.rows) {
      ideJson('ide/pty/resize', { id: ideState.ptyId, cols: ideState.xterm.cols, rows: ideState.xterm.rows }).catch(() => {});
    }
  } catch {}
}

function xtermTheme() {
  const light = document.documentElement.dataset.theme === 'light';
  return light
    ? { background: '#f9fafd', foreground: '#1d1b2c', cursor: '#197a3e', selectionBackground: '#197a3e33' }
    : { background: '#0b0b13', foreground: '#e8e3ff', cursor: '#34d399', selectionBackground: '#34d39944' };
}

function ensureXterm() {
  if (ideState.xterm) return ideState.xterm;
  const host = get('ide-term-xterm');
  const term = new Terminal({
    cursorBlink: true,
    fontSize: 12.5,
    lineHeight: 1.32,
    fontFamily: "ui-monospace, 'Cascadia Code', Consolas, monospace",
    scrollback: 3000,
    theme: xtermTheme(),
  });
  const fitAddon = new FitAddon();
  term.loadAddon(fitAddon);
  term.open(host);

  term.attachCustomKeyEventHandler(ev => {
    if (ev.type === 'keydown' && ev.ctrlKey && ev.key.toLowerCase() === 'c' && term.hasSelection()) {
      navigator.clipboard?.writeText(term.getSelection()).catch(() => {});
      term.clearSelection();
      return false;
    }
    if (ev.type === 'keydown' && ev.ctrlKey && ev.key.toLowerCase() === 'v') {
      navigator.clipboard?.readText().then(txt => { if (txt) sendPtyInput(txt); }).catch(() => {});
      return false;
    }
    return true;
  });

  term.onData(data => sendPtyInput(data));
  ideState.xterm = term;
  ideState.fitAddon = fitAddon;

  const ro = new ResizeObserver(() => syncPtySize());
  ro.observe(host);
  ideState.ptyResizeObserver = ro;
  setTimeout(syncPtySize, 50);
  return term;
}

async function startPtySession() {
  if (ideState.ptyAbort) {
    ideState.ptyAbort.abort();
    ideState.ptyAbort = null;
  }
  if (ideState.ptyId) {
    const oldId = ideState.ptyId;
    ideState.ptyId = '';
    ideJson('ide/pty/close', { id: oldId }).catch(() => {});
  }

  const term = ensureXterm();
  try {
    ideState.fitAddon?.fit();
  } catch {}
  const cols = term.cols || 100;
  const rows = term.rows || 14;
  const badge = get('ide-term-mode');

  try {
    const started = await ideJson('ide/pty/start', { workspace: ideState.workspace, cols, rows });
    ideState.ptyFallback = false;
    ideState.ptyId = started.id;
    get('ide-term-xterm').hidden = false;
    get('ide-term-out').hidden = true;
    if (badge) {
      badge.textContent = 'ConPTY';
      badge.classList.remove('warn');
    }
    term.reset();

    const abort = new AbortController();
    ideState.ptyAbort = abort;
    (async () => {
      try {
        const res = await ideFetch(`ide/pty/stream?id=${encodeURIComponent(started.id)}`, undefined, abort.signal);
        let buf = '';
        for await (const chunk of res.body.pipeThrough(new TextDecoderStream())) {
          buf += chunk;
          const lines = buf.split('\n');
          buf = lines.pop();
          for (const line of lines) {
            if (!line.trim()) continue;
            const evt = JSON.parse(line);
            if (typeof evt.data === 'string' && evt.data) term.write(evt.data);
            if (typeof evt.exit === 'number') {
              term.write(`\r\n[oturum kapandı · çıkış: ${evt.exit}]\r\n`);
              if (ideState.ptyId === started.id) ideState.ptyId = '';
              if (badge) {
                badge.textContent = 'Kapalı';
                badge.classList.add('warn');
              }
            }
          }
        }
      } catch (err) {
        if (err.name !== 'AbortError' && ideState.ptyId === started.id) {
          term.write(`\r\n[pty akışı kesildi: ${err.message}]\r\n`);
          ideState.ptyId = '';
        }
      }
    })();
  } catch {
    ideState.ptyFallback = true;
    get('ide-term-xterm').hidden = true;
    get('ide-term-out').hidden = false;
    if (badge) {
      badge.textContent = 'Pipe';
      badge.classList.add('warn');
    }
  }
}

async function runCommand(cmdText) {
  const cmd = String(cmdText || '').trim();
  if (!cmd) return;
  ideState.termHistory.unshift(cmd);
  ideState.termHistory = ideState.termHistory.slice(0, 30);
  ideState.termIdx = -1;

  if (/^hub(?:\s+|$)/i.test(cmd)) {
    appendTerminal(`\nPS ${ideState.workspace}> ${cmd}\n`);
    try {
      const ctrl = await ideJson('self/command', { command: cmd });
      appendTerminal(`${JSON.stringify(ctrl.data, null, 2)}\n[hub:${ctrl.command} ok]\n`);
      refreshSelfPanel().catch(() => {});
      if (ctrl.command === 'reload') waitForServerReconnect();
    } catch (err) {
      appendTerminal(`[hata] ${err.message}\n`);
    }
    return;
  }

  if (!ideState.ptyFallback) {
    if (!ideState.ptyId) await startPtySession();
    if (ideState.ptyId) {
      sendPtyInput(`${cmd}\r`);
      ideState.xterm?.focus();
      setTimeout(() => {
        ideState.dirCache.clear();
        renderTree().catch(() => {});
      }, 900);
      return;
    }
  }

  appendTerminal(`\nPS ${ideState.workspace}> ${cmd}\n`);
  const input = get('ide-term-in');
  input.disabled = true;
  try {
    const res = await ideJson('ide/run', { workspace: ideState.workspace, command: cmd });
    if (res.stdout) appendTerminal(res.stdout.endsWith('\n') ? res.stdout : `${res.stdout}\n`);
    if (res.stderr) appendTerminal(`[stderr] ${res.stderr}\n`);
    appendTerminal(`[çıkış: ${res.exitCode} · ${res.durationMs} ms]\n`);
    ideState.dirCache.clear();
    renderTree().catch(() => {});
  } catch (err) {
    appendTerminal(`[hata] ${err.message}\n`);
  } finally {
    input.disabled = false;
    input.focus();
  }
}

/* ---------------- Unified Model Switcher ---------------- */

function selectedProviderObj() {
  return ideState.providers.find(p => p.id === ideState.selected.provider) || ideState.providers[0] || null;
}

function updateSelectedModelUI() {
  const prov = selectedProviderObj();
  const modelId = ideState.selected.model;
  const modelObj = prov?.models?.find(m => m.id === modelId);
  const badge = get('ide-model-badge');
  const label = get('ide-model-label');
  const hint = get('ide-auth-hint');
  const statusModel = get('ide-status-model');

  if (!prov) {
    label.textContent = 'Sağlayıcı yok';
    return;
  }

  badge.textContent = prov.kind === 'cli' ? (prov.ready ? 'OAuth ✓' : 'OAuth ✕') : (prov.ready ? 'API ✓' : 'Anahtar');
  badge.classList.toggle('warn', !prov.ready);
  const logoSlot = get('ide-model-logo');
  if (logoSlot) logoSlot.replaceChildren(createLogoSvg(prov.id, 16));

  const shortProv = prov.name.replace(/\s*\(.*?\)/g, '');
  const modelLabel = modelObj?.name || modelId || 'Model seç';
  label.textContent = `${shortProv} · ${modelLabel}`;
  hint.textContent = prov.authHint || '';
  if (statusModel) statusModel.textContent = `${shortProv}: ${modelId || '—'}`;

  const pinned = ideState.pins.some(p => p.provider === prov.id && p.model === modelId);
  get('ide-pin-model').textContent = pinned ? '★' : '☆';

  renderQuickChips();
}

function renderQuickChips() {
  const box = get('ide-quick-chips');
  box.replaceChildren();
  for (const pin of ideState.pins) {
    const isCur = pin.provider === ideState.selected.provider && pin.model === ideState.selected.model;
    const chip = el('button', '', `ide-chip brand-title-row${isCur ? ' active' : ''}`);
    chip.type = 'button';
    chip.title = `${pin.provider} / ${pin.model}`;
    chip.append(createLogoSvg(pin.provider, 13), el('span', pin.label || pin.model));
    chip.addEventListener('click', () => {
      selectModel(pin.provider, pin.model);
    });
    box.append(chip);
  }
}

function selectModel(providerId, modelId) {
  ideState.selected = { provider: providerId, model: modelId };
  localStorage.setItem(STORAGE_MODEL, JSON.stringify(ideState.selected));
  get('ide-switcher-pop').hidden = true;
  updateSelectedModelUI();
  renderSwitcherList();
}

function isModelFree(m) {
  if (!m) return false;
  if (m.isFree) return true;
  const id = String(m.id || '');
  if (/:free$/i.test(id) || /-free(?:$|-|:)/i.test(id)) return true;
  const inNum = m.input === null || m.input === undefined || m.input === '' ? NaN : Number(m.input);
  const outNum = m.output === null || m.output === undefined || m.output === '' ? NaN : Number(m.output);
  return Number.isFinite(inNum) && inNum === 0 && Number.isFinite(outNum) && outNum === 0;
}

function isModelBudget5(m) {
  if (!m) return false;
  if (isModelFree(m) || m.isBudget5) return true;
  const out1M = typeof m.priceOut1M === 'number' ? m.priceOut1M : (m.output !== null && m.output !== undefined && m.output !== '' ? Number(m.output) * 1e6 : NaN);
  const in1M = typeof m.priceIn1M === 'number' ? m.priceIn1M : (m.input !== null && m.input !== undefined && m.input !== '' ? Number(m.input) * 1e6 : NaN);
  return Number.isFinite(out1M) && out1M <= 5 && (!Number.isFinite(in1M) || in1M <= 2);
}

function formatPriceTag(m) {
  if (isModelFree(m)) return { text: 'FREE', cls: 'free-pill' };
  const out1M = typeof m.priceOut1M === 'number' ? m.priceOut1M : (m.output !== null && m.output !== undefined && m.output !== '' ? Number(m.output) * 1e6 : NaN);
  if (!Number.isFinite(out1M)) return null;
  const label = out1M < 0.01 ? '<$0.01/M' : `$${out1M.toFixed(out1M < 1 ? 2 : 1)}/M`;
  return { text: label, cls: out1M <= 5 ? 'budget-pill' : 'ide-meta' };
}

function renderSwitcherList() {
  const list = get('ide-model-list');
  const query = get('ide-model-search').value.trim().toLowerCase();
  const priceMode = ideState.priceMode;
  const provFilter = ideState.provFilter;
  list.replaceChildren();

  for (const prov of ideState.providers) {
    if (provFilter === 'cli' && prov.kind !== 'cli') continue;
    if (provFilter && provFilter !== 'cli' && prov.id !== provFilter) continue;

    const provMatch = prov.name.toLowerCase().includes(query) || prov.id.toLowerCase().includes(query);
    let matchingModels = (prov.models || []).filter(m => {
      if (priceMode === 'free' && !isModelFree(m)) return false;
      if (priceMode === 'budget5' && !isModelBudget5(m)) return false;
      return !query || provMatch || m.id.toLowerCase().includes(query) || (m.name || '').toLowerCase().includes(query);
    });
    if (!matchingModels.length) continue;

    if (priceMode === 'budget5') {
      matchingModels = [...matchingModels].sort((a, b) => {
        const fa = isModelFree(a) ? -1 : 0;
        const fb = isModelFree(b) ? -1 : 0;
        if (fa !== fb) return fa - fb;
        const pa = typeof a.priceOut1M === 'number' ? a.priceOut1M : 999;
        const pb = typeof b.priceOut1M === 'number' ? b.priceOut1M : 999;
        return pa - pb;
      });
    }

    const head = el('div', '', 'ide-model-group');
    const provLabel = el('span', '', 'brand-title-row');
    provLabel.append(createLogoSvg(prov.id, 14), el('span', `${prov.name} (${matchingModels.length})`));
    head.append(provLabel, el('span', prov.ready ? 'Hazır ✓' : (prov.kind === 'cli' ? 'Oturumsuz' : 'Anahtar gerekli')));
    list.append(head);

    const limit = (query || priceMode !== 'all' || provFilter) ? 120 : 15;
    for (const m of matchingModels.slice(0, limit)) {
      const opt = el('button', '', 'ide-model-opt');
      opt.type = 'button';
      if (prov.id === ideState.selected.provider && m.id === ideState.selected.model) opt.classList.add('active');
      const mMain = el('span', '', 'brand-title-row');
      mMain.append(createLogoSvg(m.id || prov.id, 14), el('span', m.name || m.id));
      const right = el('span', '', 'ide-model-right');
      const tag = formatPriceTag(m);
      if (tag) right.append(el('span', tag.text, tag.cls));
      right.append(el('span', m.id, 'ide-meta'));
      opt.append(mMain, right);
      opt.addEventListener('click', () => selectModel(prov.id, m.id));
      list.append(opt);
    }
  }
  if (!list.children.length) {
    const emptyMsg = priceMode === 'free'
      ? 'Bu filtrede ücretsiz ($0) model bulunamadı.'
      : priceMode === 'budget5'
        ? 'Bu filtrede ≤$5 kredi dostu model bulunamadı.'
        : 'Aramana uyan model bulunamadı.';
    list.append(el('div', emptyMsg, 'ide-section-label'));
  }
}

async function loadUnifiedModels(force = false) {
  try {
    const data = await ideJson(force ? 'ide/models?refresh=1' : 'ide/models');
    ideState.providers = data.providers || [];
    const curProv = ideState.providers.find(p => p.id === ideState.selected.provider);
    if (!curProv || !curProv.models?.length) {
      const firstReady = ideState.providers.find(p => p.ready && p.models?.length) || ideState.providers[0];
      if (firstReady?.models?.[0]) ideState.selected = { provider: firstReady.id, model: firstReady.models[0].id };
    } else if (!curProv.models.some(m => m.id === ideState.selected.model)) {
      ideState.selected.model = curProv.models[0].id;
    }
    updateSelectedModelUI();
    renderSwitcherList();
  } catch (err) {
    get('ide-model-label').textContent = err.message;
  }
}

/* ---------------- AI Native Chat & Code Apply ---------------- */

function applyCodeToEditor(codeText) {
  const tab = activeTab();
  if (!tab) {
    showIdeNotice('Kodu uygulamak için önce soldan bir dosya aç.', true);
    return;
  }
  const editor = get('ide-editor');
  const start = editor.selectionStart;
  const end = editor.selectionEnd;
  if (typeof start === 'number' && typeof end === 'number' && end > start) {
    editor.setRangeText(codeText, start, end, 'select');
  } else {
    editor.value = codeText;
  }
  tab.content = editor.value;
  updateGutter();
  renderTabs();
  showIdeNotice(`Kod ${tab.name} editörüne uygulandı (kaydetmek için Ctrl+S).`);
}

function renderMessageContent(container, text) {
  container.replaceChildren();
  const regex = /```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/g;
  let last = 0;
  let match;
  while ((match = regex.exec(text)) !== null) {
    if (match.index > last) {
      container.append(el('div', text.slice(last, match.index), 'ide-msg-text'));
    }
    const lang = match[1] || 'kod';
    const code = match[2];
    const block = el('div', '', 'ide-code-block');
    const bar = el('div', '', 'ide-code-bar');
    const btns = el('div', '', 'buttons');
    const copyBtn = el('button', 'Kopyala', 'ghost small');
    copyBtn.type = 'button';
    copyBtn.addEventListener('click', () => {
      navigator.clipboard?.writeText(code).catch(() => {});
      showIdeNotice('Kod panoya kopyalandı.');
    });
    const applyBtn = el('button', 'Editöre Uygula', 'small');
    applyBtn.type = 'button';
    applyBtn.addEventListener('click', () => applyCodeToEditor(code));
    btns.append(copyBtn, applyBtn);
    bar.append(el('span', lang), btns);
    const pre = el('pre', code);
    block.append(bar, pre);
    container.append(block);
    last = regex.lastIndex;
  }
  if (last < text.length || !text) {
    container.append(el('div', text.slice(last), 'ide-msg-text'));
  }
}

function renderAiChat() {
  const log = get('ide-chat-log');
  log.replaceChildren();
  if (!ideState.messages.length) {
    const empty = el('div', '', 'ide-msg');
    empty.append(el('div', 'Herhangi bir modeli seç (Codex, Gemini, OpenRouter, Vercel…) ve açık dosyan üzerinde soru sor veya kod ürettir.', 'ide-msg-text'));
    log.append(empty);
    return;
  }
  for (const msg of ideState.messages) {
    const card = el('article', '', `ide-msg${msg.role === 'user' ? ' user' : ''}`);
    const head = el('div', '', 'ide-msg-head');
    head.append(el('strong', msg.role === 'user' ? 'Sen' : (msg.model || 'AI')), el('span', msg.meta || ''));
    const traceBox = el('div', '', 'trace-list');
    if (Array.isArray(msg.traces) && msg.traces.length) {
      for (const tr of msg.traces) traceBox.append(el('span', tr.text, `trace-pill ${tr.kind || ''}`));
    }
    const body = el('div', '');
    renderMessageContent(body, msg.content);
    card.append(head);
    if (msg.traces?.length) card.append(traceBox);
    card.append(body);
    log.append(card);
  }
  log.scrollTop = log.scrollHeight;
}

function renderHarnessControls() {
  const h = ideState.harness;
  if (!h) return;
  const savedEngine = localStorage.getItem(STORAGE_ENGINE);
  const engSel = get('ide-harness-engine');
  if (savedEngine && [...engSel.options].some(o => o.value === savedEngine)) engSel.value = savedEngine;

  const skillSel = get('ide-skill-select');
  const prevSkill = localStorage.getItem(STORAGE_SKILL) || skillSel.value;
  skillSel.replaceChildren(...(h.skills || []).map(s => {
    const opt = el('option', s.name);
    opt.value = s.id;
    opt.title = s.description;
    return opt;
  }));
  if (prevSkill && [...skillSel.options].some(o => o.value === prevSkill)) skillSel.value = prevSkill;

  const activeCount = (h.mcpServers || []).filter(s => s.enabled && s.available).length;
  const totalCount = (h.mcpServers || []).length;
  get('ide-mcp-btn').textContent = `MCP (${activeCount}/${totalCount})`;

  const badges = get('ide-harness-badges');
  badges.replaceChildren(
    el('span', `Hermes PLE: ${h.hermesAvailable ? 'Hazır ✓' : 'Yok'}`, `trace-pill ${h.hermesAvailable ? 'ok' : ''}`),
    el('span', `Pi PLE: ${h.piAvailable ? 'Hazır ✓' : 'Yok'}`, `trace-pill ${h.piAvailable ? 'ok' : ''}`),
    el('span', `Ripgrep: ${h.rgAvailable ? 'Hazır ✓' : 'Fallback'}`, `trace-pill ${h.rgAvailable ? 'ok' : ''}`),
  );

  const list = get('ide-mcp-list');
  list.replaceChildren();
  for (const srv of h.mcpServers || []) {
    const row = el('div', '', 'mcp-row');
    const top = el('div', '', 'mcp-row-top');
    const lbl = el('label', '');
    const chk = document.createElement('input');
    chk.type = 'checkbox';
    chk.checked = Boolean(srv.enabled);
    chk.disabled = !srv.available;
    chk.addEventListener('change', async () => {
      chk.disabled = true;
      try {
        const res = await ideJson('harness/mcp/toggle', { id: srv.id, enabled: chk.checked });
        ideState.harness.mcpServers = res.servers;
        renderHarnessControls();
      } catch (err) {
        showIdeNotice(err.message, true);
        chk.checked = !chk.checked;
      } finally {
        chk.disabled = false;
      }
    });
    lbl.append(chk, el('span', srv.name));

    const badgeText = !srv.available ? 'Yok' : srv.toolsCount ? `${srv.toolsCount} araç ✓` : (srv.connected ? 'Bağlı' : srv.category);
    const statBadge = el('span', badgeText, `trace-pill ${srv.toolsCount ? 'ok' : ''}`);
    const probeBtn = el('button', 'Test Et', 'ghost small');
    probeBtn.type = 'button';
    probeBtn.disabled = !srv.available;
    probeBtn.addEventListener('click', async () => {
      probeBtn.disabled = true;
      probeBtn.textContent = '…';
      try {
        const res = await ideJson('harness/mcp/probe', { id: srv.id, workspace: ideState.workspace });
        const targetSrv = ideState.harness.mcpServers.find(x => x.id === srv.id);
        if (targetSrv) {
          targetSrv.connected = true;
          targetSrv.toolsCount = res.toolsCount;
          targetSrv.tools = res.tools;
        }
        renderHarnessControls();
        showIdeNotice(`${srv.name}: ${res.toolsCount} MCP aracı doğrulandı.`);
      } catch (err) {
        showIdeNotice(err.message, true);
        probeBtn.disabled = false;
        probeBtn.textContent = 'Test Et';
      }
    });
    top.append(lbl, statBadge, probeBtn);
    row.append(top, el('p', srv.description));
    list.append(row);
  }
}

async function loadHarnessInfo() {
  try {
    ideState.harness = await ideJson('harness/info');
    renderHarnessControls();
  } catch {}
}

function persistChat() {
  try { localStorage.setItem(STORAGE_HISTORY, JSON.stringify(ideState.messages.slice(-20))); } catch {}
}

async function sendAiPrompt(event) {
  event.preventDefault();
  if (ideState.chatAbort) return;
  const input = get('ide-ai-input');
  const promptText = input.value.trim();
  if (!promptText) return;

  if (/^\/(status|test|diff|checkpoint|rollback|mcp|reload|restart|help)(?:\s|$)/i.test(promptText)) {
    input.value = '';
    ideState.messages.push({ role: 'user', content: promptText });
    const outMsg = { role: 'assistant', model: 'Self-Control', content: 'Komut yürütülüyor…', meta: 'control-plane', traces: [] };
    ideState.messages.push(outMsg);
    renderAiChat();
    try {
      const ctrl = await ideJson('self/command', { command: promptText });
      outMsg.traces = [{ text: `${ctrl.command} ✓`, kind: 'ok' }];
      outMsg.content = '```json\n' + JSON.stringify(ctrl.data, null, 2) + '\n```';
      renderAiChat();
      persistChat();
      refreshSelfPanel().catch(() => {});
      if (ctrl.command === 'reload') waitForServerReconnect();
    } catch (err) {
      outMsg.content = `Hata: ${err.message}`;
      renderAiChat();
    }
    return;
  }

  const engine = get('ide-harness-engine').value;
  const prov = selectedProviderObj();
  if (!prov || !ideState.selected.model) {
    showIdeNotice('Önce geçerli bir model seç.', true);
    return;
  }
  const canUseHermesOAuth = engine === 'hermes-ple' && ideState.harness?.hermesAvailable && !prov.ready;
  if (!prov.ready && !canUseHermesOAuth) {
    showIdeNotice(`${prov.name} hazır değil: ${prov.authHint}`, true);
    return;
  }

  const tab = activeTab();
  const editor = get('ide-editor');
  const selection = tab && editor.selectionEnd > editor.selectionStart
    ? editor.value.slice(editor.selectionStart, editor.selectionEnd)
    : '';
  const attach = get('ide-attach-file').checked;

  const userMsg = { role: 'user', content: promptText };
  const assistantMsg = {
    role: 'assistant',
    model: canUseHermesOAuth ? 'Hermes PLE (Codex OAuth)' : ideState.selected.model,
    content: 'Yanıt bekleniyor…',
    meta: engine === 'direct' ? prov.name : `${prov.name} · ${engine}`,
    traces: [],
  };
  ideState.messages.push(userMsg, assistantMsg);
  renderAiChat();

  input.value = '';
  const abort = new AbortController();
  ideState.chatAbort = abort;
  get('ide-ai-send').disabled = true;
  get('ide-ai-stop').hidden = false;
  get('ide-ai-status').textContent = `${assistantMsg.model} çalışıyor…`;

  let streamed = '';
  let usage = null;
  let completed = false;
  const log = get('ide-chat-log');
  const lastCard = log.lastElementChild;
  const lastBody = lastCard?.lastElementChild;
  let lastTraceBox = lastCard?.querySelector('.trace-list');
  if (!lastTraceBox && lastCard) {
    lastTraceBox = el('div', '', 'trace-list');
    lastCard.insertBefore(lastTraceBox, lastBody);
  }
  const pushTrace = (text, kind = '') => {
    assistantMsg.traces.push({ text, kind });
    if (lastTraceBox) lastTraceBox.append(el('span', text, `trace-pill ${kind}`));
  };

  try {
    const route = engine === 'direct' ? 'ide/chat' : 'harness/run';
    const payload = {
      engine,
      skill: get('ide-skill-select').value || 'kaggle-swe',
      provider: ideState.selected.provider,
      model: ideState.selected.model,
      workspace: ideState.workspace,
      mode: get('ide-ai-mode').value,
      maxSteps: 10,
      messages: ideState.messages.slice(-13, -1).map(m => ({ role: m.role, content: m.content })),
      activeFile: attach && tab ? { path: tab.path, content: tab.content } : null,
      selection: attach ? selection : '',
    };
    const res = await ideFetch(route, payload, abort.signal);

    let buffer = '';
    for await (const chunk of res.body.pipeThrough(new TextDecoderStream())) {
      buffer += chunk;
      const lines = buffer.split('\n');
      buffer = lines.pop();
      for (const line of lines) {
        if (!line.trim()) continue;
        const evt = JSON.parse(line);
        if (evt.error) throw new Error(evt.error);
        if (evt.harnessStep) {
          get('ide-ai-status').textContent = `Adım ${evt.harnessStep.step}/${evt.harnessStep.maxSteps}…`;
        }
        if (evt.compaction?.savedChars) {
          pushTrace(`🗜️ -${evt.compaction.savedChars} kar.`);
        }
        if (evt.toolCall) {
          pushTrace(`🔧 ${evt.toolCall.name}`);
          get('ide-ai-status').textContent = `Araç çalışıyor: ${evt.toolCall.name}…`;
        }
        if (evt.toolResult) {
          pushTrace(`${evt.toolResult.ok ? '✓' : '✕'} ${evt.toolResult.name} (${evt.toolResult.durationMs}ms)`, evt.toolResult.ok ? 'ok' : 'err');
        }
        if (evt.delta) {
          streamed += evt.delta;
          assistantMsg.content = streamed;
          if (lastBody) renderMessageContent(lastBody, streamed);
          log.scrollTop = log.scrollHeight;
        }
        if (evt.usage) usage = evt.usage;
        if (evt.done) completed = true;
      }
    }
    if (!completed && !streamed) throw new Error('Model yanıt üretemedi.');
    assistantMsg.content = streamed || '(Tamamlandı)';
    if (usage && Number.isFinite(usage.input)) {
      assistantMsg.meta = `${usage.input}↑ ${usage.output || 0}↓`;
    }
    get('ide-ai-status').textContent = 'Hazır';
    persistChat();
    window.dispatchEvent(new Event('agenthub:models-updated'));
    if (get('ide-ai-mode').value === 'edit') {
      ideState.dirCache.clear();
      renderTree().catch(() => {});
      if (tab && !isDirty(tab)) {
        const q = new URLSearchParams({ workspace: ideState.workspace, path: tab.path });
        ideJson(`ide/file?${q}`).then(fresh => {
          tab.content = fresh.content;
          tab.savedContent = fresh.content;
          if (activeTab()?.path === tab.path) {
            get('ide-editor').value = fresh.content;
            updateGutter();
          }
          renderTabs();
        }).catch(() => {});
      }
    }
  } catch (err) {
    assistantMsg.content = err.name === 'AbortError' ? (streamed || 'İptal edildi.') : `Hata: ${err.message}`;
    if (lastBody) renderMessageContent(lastBody, assistantMsg.content);
    get('ide-ai-status').textContent = err.name === 'AbortError' ? 'Durduruldu' : 'Hata';
  } finally {
    ideState.chatAbort = null;
    get('ide-ai-send').disabled = false;
    get('ide-ai-stop').hidden = true;
  }
}

/* ---------------- Panes, Shortcuts & Initialization ---------------- */

function togglePane(paneClass, btnId) {
  const shell = get('ide-shell');
  const hidden = shell.classList.toggle(paneClass);
  const btn = get(btnId);
  if (btn) btn.setAttribute('aria-pressed', String(!hidden));
}

function toggleTerminal() {
  const term = get('ide-terminal');
  term.hidden = !term.hidden;
  get('ide-act-term').setAttribute('aria-pressed', String(!term.hidden));
  if (!term.hidden) {
    setTimeout(() => {
      syncPtySize();
      if (ideState.xterm && !ideState.ptyFallback) ideState.xterm.focus();
      else get('ide-term-in').focus();
    }, 30);
  }
}

function waitForServerReconnect() {
  showIdeNotice('Agent Hub yeniden başlatılıyor…');
  setTimeout(async () => {
    for (let i = 0; i < 25; i++) {
      try {
        const res = await fetch('/health');
        if (res.ok) { location.reload(); return; }
      } catch {}
      await new Promise(r => setTimeout(r, 350));
    }
  }, 900);
}

async function refreshSelfPanel() {
  try {
    const st = await ideJson('self/status');
    const last = st.lastTest ? `Son test: ${st.lastTest.summary}` : 'Henüz test kaydı yok';
    get('ide-self-meta').textContent = `PID ${st.pid} · ${st.branch}@${st.head} · ${st.dirtyCount} değişiklik · ${last}`;
    get('ide-status-self').textContent = `Self: ${st.dirtyCount} mod`;
    const lines = (st.history || []).map(h => `[${h.timestamp.slice(11, 19)}] ${h.kind}: ${h.summary}`).join('\n');
    if (lines) get('ide-self-log').textContent = lines;
  } catch {}
}

function wireEvents() {
  const editor = get('ide-editor');

  get('ide-ws-select').addEventListener('change', async event => {
    ideState.workspace = event.target.value;
    localStorage.setItem(STORAGE_WS, ideState.workspace);
    ideState.dirCache.clear();
    ideState.expandedDirs = new Set(['']);
    ideState.openTabs = [];
    ideState.activeTabPath = '';
    updateWorkspaceUI();
    renderTabs();
    await renderTree();
    startPtySession().catch(() => {});
  });

  get('ide-quick-open').addEventListener('input', () => renderTree());
  get('ide-refresh-tree').addEventListener('click', () => { ideState.dirCache.clear(); renderTree(); });
  get('ide-new-file').addEventListener('click', () => createNewEntry('file'));
  get('ide-new-dir').addEventListener('click', () => createNewEntry('dir'));

  editor.addEventListener('input', () => {
    const tab = activeTab();
    if (!tab) return;
    tab.content = editor.value;
    updateGutter();
    renderTabs();
  });
  editor.addEventListener('scroll', () => { get('ide-gutter').scrollTop = editor.scrollTop; });
  editor.addEventListener('keyup', updateCursorInfo);
  editor.addEventListener('click', updateCursorInfo);
  editor.addEventListener('keydown', event => {
    if (event.key === 'Tab') {
      event.preventDefault();
      editor.setRangeText('  ', editor.selectionStart, editor.selectionEnd, 'end');
      editor.dispatchEvent(new Event('input'));
    }
  });

  get('ide-save').addEventListener('click', saveActiveFile);
  get('ide-ask-selection').addEventListener('click', () => {
    const tab = activeTab();
    if (!tab) return;
    const sel = editor.value.slice(editor.selectionStart, editor.selectionEnd).trim();
    const input = get('ide-ai-input');
    input.value = sel
      ? `Şu seçili kodu açıkla ve iyileştirilecek noktaları göster (${tab.path}):`
      : `${tab.path} dosyasını incele ve özetle:`;
    get('ide-shell').classList.remove('no-ai');
    input.focus();
  });

  get('ide-act-explorer').addEventListener('click', () => togglePane('no-explorer', 'ide-act-explorer'));
  get('ide-act-ai').addEventListener('click', () => togglePane('no-ai', 'ide-act-ai'));
  get('ide-act-term').addEventListener('click', toggleTerminal);
  get('ide-status-term').addEventListener('click', toggleTerminal);
  get('ide-term-hide').addEventListener('click', toggleTerminal);
  get('ide-term-clear').addEventListener('click', () => {
    ideState.xterm?.clear();
    get('ide-term-out').textContent = '';
  });
  get('ide-term-restart')?.addEventListener('click', () => {
    startPtySession().then(() => ideState.xterm?.focus()).catch(() => {});
  });
  get('ide-term-expand')?.addEventListener('click', () => {
    const term = get('ide-terminal');
    term.classList.toggle('expanded');
    setTimeout(syncPtySize, 40);
  });
  get('ide-act-search').addEventListener('click', () => {
    get('ide-shell').classList.remove('no-explorer');
    get('ide-quick-open').focus();
    get('ide-quick-open').select();
  });

  document.querySelectorAll('#ide-terminal [data-cmd]').forEach(btn => {
    btn.addEventListener('click', () => runCommand(btn.dataset.cmd));
  });
  get('ide-term-form').addEventListener('submit', event => {
    event.preventDefault();
    const val = get('ide-term-in').value;
    get('ide-term-in').value = '';
    runCommand(val);
  });
  get('ide-term-in').addEventListener('keydown', event => {
    if (event.key === 'ArrowUp' && ideState.termHistory.length) {
      event.preventDefault();
      ideState.termIdx = Math.min(ideState.termIdx + 1, ideState.termHistory.length - 1);
      event.target.value = ideState.termHistory[ideState.termIdx];
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      ideState.termIdx = Math.max(ideState.termIdx - 1, -1);
      event.target.value = ideState.termIdx >= 0 ? ideState.termHistory[ideState.termIdx] : '';
    }
  });

  const pop = get('ide-switcher-pop');
  const openSwitcher = () => {
    pop.hidden = !pop.hidden;
    if (!pop.hidden) {
      renderSwitcherList();
      get('ide-model-search').focus();
      get('ide-model-search').select();
    }
  };
  get('ide-model-pill').addEventListener('click', openSwitcher);
  get('ide-status-model').addEventListener('click', openSwitcher);
  get('ide-model-search').addEventListener('input', renderSwitcherList);
  const syncPriceButtons = () => {
    const fBtn = get('ide-filter-free');
    const bBtn = get('ide-filter-budget5');
    if (fBtn) {
      fBtn.setAttribute('aria-pressed', String(ideState.priceMode === 'free'));
      fBtn.classList.toggle('active', ideState.priceMode === 'free');
    }
    if (bBtn) {
      bBtn.setAttribute('aria-pressed', String(ideState.priceMode === 'budget5'));
      bBtn.classList.toggle('active', ideState.priceMode === 'budget5');
    }
  };
  get('ide-filter-free')?.addEventListener('click', () => {
    ideState.priceMode = ideState.priceMode === 'free' ? 'all' : 'free';
    syncPriceButtons();
    renderSwitcherList();
  });
  get('ide-filter-budget5')?.addEventListener('click', () => {
    ideState.priceMode = ideState.priceMode === 'budget5' ? 'all' : 'budget5';
    syncPriceButtons();
    renderSwitcherList();
  });
  document.querySelectorAll('[data-prov-filter]').forEach(btn => {
    btn.addEventListener('click', () => {
      const target = btn.dataset.provFilter || '';
      ideState.provFilter = ideState.provFilter === target ? '' : target;
      document.querySelectorAll('[data-prov-filter]').forEach(b => {
        const active = b.dataset.provFilter === ideState.provFilter;
        b.setAttribute('aria-pressed', String(active));
        b.classList.toggle('active', active);
      });
      renderSwitcherList();
    });
  });
  get('ide-ai-refresh-models').addEventListener('click', () => loadUnifiedModels(true));
  get('ide-pin-model').addEventListener('click', () => {
    const prov = selectedProviderObj();
    if (!prov || !ideState.selected.model) return;
    const idx = ideState.pins.findIndex(p => p.provider === prov.id && p.model === ideState.selected.model);
    if (idx >= 0) ideState.pins.splice(idx, 1);
    else ideState.pins.unshift({ provider: prov.id, model: ideState.selected.model, label: ideState.selected.model.split('/').pop().slice(0, 18) });
    ideState.pins = ideState.pins.slice(0, 8);
    localStorage.setItem(STORAGE_PINS, JSON.stringify(ideState.pins));
    updateSelectedModelUI();
  });

  const mcpPop = get('ide-mcp-pop');
  const selfPop = get('ide-self-pop');
  const toggleSelf = () => {
    selfPop.hidden = !selfPop.hidden;
    get('ide-act-self').setAttribute('aria-pressed', String(!selfPop.hidden));
    if (!selfPop.hidden) refreshSelfPanel();
  };
  get('ide-act-self').addEventListener('click', toggleSelf);
  get('ide-status-self').addEventListener('click', toggleSelf);
  get('ide-self-close').addEventListener('click', () => {
    selfPop.hidden = true;
    get('ide-act-self').setAttribute('aria-pressed', 'false');
  });
  get('ide-self-mode').addEventListener('click', async () => {
    const wsSel = get('ide-ws-select');
    const selfOpt = [...wsSel.options].find(o => o.textContent === 'AgentHub');
    if (selfOpt) {
      wsSel.value = selfOpt.value;
      wsSel.dispatchEvent(new Event('change'));
    }
    get('ide-ai-mode').value = 'edit';
    get('ide-harness-engine').value = 'agent-hub-harness';
    localStorage.setItem(STORAGE_ENGINE, 'agent-hub-harness');
    selfPop.hidden = true;
    get('ide-act-self').setAttribute('aria-pressed', 'false');
    get('ide-shell').classList.remove('no-ai');
    get('ide-ai-input').focus();
    showIdeNotice('AgentHub Öz-Yönetim modu aktif: sohbetten veya terminalden kendini geliştirebilirsin.');
  });
  get('ide-self-test').addEventListener('click', async () => {
    get('ide-self-log').textContent = 'Tüm test paketleri çalıştırılıyor…';
    try {
      const res = await ideJson('self/test', {});
      get('ide-self-log').textContent = JSON.stringify(res, null, 2);
      refreshSelfPanel();
      showIdeNotice(res.ok ? `Tüm testler geçti (${res.summary})` : 'Bazı testler başarısız!', !res.ok);
    } catch (err) {
      get('ide-self-log').textContent = err.message;
    }
  });
  get('ide-self-ckpt').addEventListener('click', async () => {
    const msg = window.prompt('Checkpoint açıklaması:', 'self-update') || 'self-update';
    try {
      const res = await ideJson('self/checkpoint', { message: msg });
      get('ide-self-log').textContent = res.message;
      refreshSelfPanel();
      showIdeNotice(res.message);
    } catch (err) {
      showIdeNotice(err.message, true);
    }
  });
  get('ide-self-rollback').addEventListener('click', async () => {
    try {
      const res = await ideJson('self/rollback', { mode: 'auto' });
      get('ide-self-log').textContent = res.message;
      ideState.dirCache.clear();
      renderTree();
      refreshSelfPanel();
      showIdeNotice(res.message);
    } catch (err) {
      showIdeNotice(err.message, true);
    }
  });
  get('ide-self-reload').addEventListener('click', async () => {
    try {
      await ideJson('self/reload', { reason: 'UI Self-Control reload' });
      waitForServerReconnect();
    } catch (err) {
      showIdeNotice(err.message, true);
    }
  });

  get('ide-mcp-btn').addEventListener('click', () => { mcpPop.hidden = !mcpPop.hidden; });
  get('ide-mcp-close').addEventListener('click', () => { mcpPop.hidden = true; });
  get('ide-harness-engine').addEventListener('change', event => {
    localStorage.setItem(STORAGE_ENGINE, event.target.value);
    window.dispatchEvent(new Event('agenthub:harness-updated'));
  });
  get('ide-skill-select').addEventListener('change', event => {
    localStorage.setItem(STORAGE_SKILL, event.target.value);
    window.dispatchEvent(new Event('agenthub:harness-updated'));
  });
  window.addEventListener('agenthub:harness-updated', () => loadHarnessInfo());

  document.addEventListener('click', event => {
    if (!pop.hidden && !pop.contains(event.target) && !get('ide-model-pill').contains(event.target) && !get('ide-status-model').contains(event.target)) {
      pop.hidden = true;
    }
    if (!mcpPop.hidden && !mcpPop.contains(event.target) && !get('ide-mcp-btn').contains(event.target)) {
      mcpPop.hidden = true;
    }
  });

  get('ide-ai-form').addEventListener('submit', sendAiPrompt);
  get('ide-ai-input').addEventListener('keydown', event => {
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      get('ide-ai-form').requestSubmit();
    }
  });
  get('ide-ai-stop').addEventListener('click', () => ideState.chatAbort?.abort());
  get('ide-ai-new').addEventListener('click', () => {
    ideState.messages = [];
    persistChat();
    renderAiChat();
  });

  document.addEventListener('keydown', event => {
    if (get('workspace').hidden) return;
    if (event.ctrlKey && event.key.toLowerCase() === 's') {
      event.preventDefault();
      saveActiveFile();
    } else if (event.ctrlKey && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      get('ide-shell').classList.remove('no-ai');
      openSwitcher();
    } else if (event.ctrlKey && event.key.toLowerCase() === 'p') {
      event.preventDefault();
      get('ide-shell').classList.remove('no-explorer');
      get('ide-quick-open').focus();
    } else if (event.ctrlKey && event.key.toLowerCase() === 'b') {
      event.preventDefault();
      togglePane('no-explorer', 'ide-act-explorer');
    } else if (event.ctrlKey && event.key.toLowerCase() === 'l') {
      event.preventDefault();
      get('ide-shell').classList.remove('no-ai');
      get('ide-ai-input').focus();
    } else if (event.ctrlKey && event.key === '`') {
      event.preventDefault();
      toggleTerminal();
    } else if (event.key === 'Escape' && !pop.hidden) {
      pop.hidden = true;
    }
  });

  window.addEventListener('agenthub:models-updated', () => loadUnifiedModels(true));
  window.addEventListener('agenthub:themechange', () => {
    if (ideState.xterm) ideState.xterm.options.theme = xtermTheme();
  });
  window.addEventListener('agenthub:run-term-cmd', event => {
    const cmd = event.detail?.command;
    if (!cmd) return;
    const term = get('ide-terminal');
    if (term.hidden) toggleTerminal();
    setTimeout(() => runCommand(cmd), 120);
  });
}

async function initIde() {
  if (ideState.initialized) return;
  ideState.initialized = true;
  wireEvents();
  renderAiChat();
  await Promise.all([loadWorkspaces(), loadUnifiedModels(false), loadHarnessInfo(), refreshSelfPanel()]);
  await renderTree();
  startPtySession().catch(() => {});
}

window.addEventListener('agenthub:viewchange', event => {
  if (event.detail?.view === 'workspace') initIde().catch(err => showIdeNotice(err.message, true));
});

if (!get('workspace').hidden) {
  initIde().catch(err => showIdeNotice(err.message, true));
}
