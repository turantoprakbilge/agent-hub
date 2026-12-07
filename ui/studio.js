import { createLogoSvg } from './logos.js';
import { initPreferencesUi } from './i18n.js';

const get = id => document.getElementById(id);
const token = document.querySelector('meta[name=agent-hub-session]').content;
const providerSelect = get('provider-select');
const modelSelect = get('model-select');
const transcript = get('chat-messages');
const prompt = get('chat-prompt');
const chatStatus = get('chat-status');
const historyKey = 'agent-hub-chats-v1';
const providers = {
  'codex-cli': 'Codex CLI (ChatGPT OAuth)',
  'agy-cli': 'Antigravity / Gemini (OAuth)',
  openrouter: 'OpenRouter',
  vercel: 'Vercel AI Gateway',
  openai: 'OpenAI API',
  google: 'Google Gemini API',
  xai: 'xAI Grok API',
  groq: 'Groq API',
};
const providerMeta = {
  vercel: { links: [['Ayarlar ve kullanım ↗', 'https://vercel.com/ai-gateway']], placeholder: 'vck_...' },
  openrouter: { links: [['Anahtarlar ↗', 'https://openrouter.ai/settings/keys'], ['Kullanım ↗', 'https://openrouter.ai/activity']], placeholder: 'sk-or-v1-...' },
  openai: { links: [['API Anahtarları ↗', 'https://platform.openai.com/api-keys'], ['Kullanım ↗', 'https://platform.openai.com/usage']], placeholder: 'sk-proj-...' },
  google: { links: [['AI Studio Anahtarları ↗', 'https://aistudio.google.com/apikey']], placeholder: 'AIza...' },
  anthropic: { links: [['Console Anahtarları ↗', 'https://console.anthropic.com/settings/keys']], placeholder: 'sk-ant-...' },
  xai: { links: [['xAI Console ↗', 'https://console.x.ai/']], placeholder: 'xai-...' },
  groq: { links: [['Groq Console ↗', 'https://console.groq.com/keys']], placeholder: 'gsk_...' },
};

let sessions = loadHistory();
let active = makeChat();
let request;
let catalog = [];
let loadingCatalog = 0;
let discovery;
let discoveryFlight;
let activeSource = '';
let activeBenchTab = 'average';
let installPrompt;

function node(tag, value) {
  const element = document.createElement(tag);
  element.textContent = value;
  return element;
}

function link(text, url) {
  const element = node('a', text);
  element.href = url;
  element.target = '_blank';
  element.rel = 'noreferrer';
  return element;
}

async function requestApi(route, body, signal) {
  const headers = { 'X-Agent-Hub': token };
  const options = { headers, signal };
  if (body !== undefined) {
    options.method = 'POST';
    options.body = JSON.stringify(body);
    headers['Content-Type'] = 'application/json';
  }
  const response = await fetch(`/api/${route}`, options);
  if (!response.ok) throw new Error((await response.json()).error);
  return response;
}

async function json(route, body) {
  return (await requestApi(route, body)).json();
}

function loadHistory() {
  try { return JSON.parse(localStorage.getItem(historyKey) || '[]'); }
  catch { return []; }
}

function makeChat() {
  return { id: crypto.randomUUID(), provider: providerSelect.value, model: '', messages: [], usage: null };
}

function saveHistory() {
  if (!active.messages.some(message => message.role === 'assistant' && message.content)) return;
  sessions = [active, ...sessions.filter(chat => chat.id !== active.id)].slice(0, 12);
  try { localStorage.setItem(historyKey, JSON.stringify(sessions)); }
  catch { chatStatus.textContent = 'Tarayıcıdaki yerel geçmiş deposu dolu.'; }
  showHistory();
}

function showHistory() {
  const history = get('chat-history');
  history.replaceChildren();
  if (!sessions.length) history.append(node('p', 'Tamamlanan sohbetler burada görünür.'));
  for (const chat of sessions) {
    const text = chat.messages.find(message => message.role === 'user')?.content || 'Sohbet';
    const button = node('button', text);
    button.className = 'ghost';
    button.title = `${providers[chat.provider] || chat.provider} · ${chat.model}`;
    button.setAttribute('aria-pressed', String(chat.id === active.id));
    button.addEventListener('click', () => {
      if (request) return;
      active = structuredClone(chat);
      providerSelect.value = active.provider;
      showTranscript();
      showHistory();
      loadModels(active.model);
    });
    history.append(button);
  }
}

function appendMessage(role, text) {
  const tile = node('article', '');
  tile.className = `chat-message ${role}`;
  const body = node('p', text);
  tile.append(node('strong', role === 'user' ? 'Sen' : 'Model'), body);
  transcript.append(tile);
  transcript.scrollTop = transcript.scrollHeight;
  return body;
}

function showUsage(usage) {
  const parts = [];
  if (Number.isFinite(usage?.input) && Number.isFinite(usage?.output)) parts.push(`${usage.input} giriş · ${usage.output} çıkış tokenı`);
  if (Number.isFinite(usage?.cost)) parts.push(`$${usage.cost.toFixed(5)}`);
  chatStatus.textContent = parts.join(' · ') || 'Ctrl + Enter ile gönder';
}

function showTranscript() {
  transcript.replaceChildren();
  for (const message of active.messages) appendMessage(message.role, message.content);
  get('prompt-starters').hidden = active.messages.length > 0;
  get('export-chat').disabled = active.messages.length === 0;
  showUsage(active.usage);
}

function displayPrice(value) {
  const number = Number(value);
  if (value === null || !Number.isFinite(number)) return '—';
  return `$${(number * 1000000).toLocaleString('tr', { maximumFractionDigits: 3 })}`;
}

function modelDetails() {
  const model = catalog.find(entry => entry.id === modelSelect.value);
  get('model-detail').textContent = model ? `1 M token · Giriş ${displayPrice(model.input)} · Çıkış ${displayPrice(model.output)}` : '';
  get('send-chat').disabled = !model || Boolean(request);
}

function renderModelOptions(preferred) {
  const search = get('model-filter').value.trim().toLowerCase();
  const filtered = catalog.filter(model => `${model.name} ${model.id}`.toLowerCase().includes(search));
  modelSelect.replaceChildren(...filtered.map(model => {
    const option = node('option', model.name);
    option.value = model.id;
    return option;
  }));
  if (filtered.some(model => model.id === preferred)) modelSelect.value = preferred;
  modelSelect.disabled = !filtered.length || Boolean(request);
  modelDetails();
  if (!filtered.length && search) get('model-detail').textContent = 'Aramana uyan model yok.';
}

async function loadModels(preferred) {
  const current = ++loadingCatalog;
  modelSelect.disabled = true;
  get('send-chat').disabled = true;
  modelSelect.replaceChildren(node('option', 'Modeller yükleniyor…'));
  try {
    const prov = providerSelect.value;
    let results;
    if (prov === 'codex-cli' || prov === 'agy-cli') {
      const unified = await json('ide/models');
      results = unified.providers.find(p => p.id === prov)?.models || [];
    } else {
      results = await json(`models/${prov}`);
    }
    if (current !== loadingCatalog) return;
    catalog = results;
    renderModelOptions(preferred);
  } catch (error) {
    if (current !== loadingCatalog) return;
    catalog = [];
    modelSelect.replaceChildren(node('option', 'Model kataloğu açılamadı'));
    get('model-detail').textContent = error.message;
  }
}

function setBusy(busy) {
  get('stop-chat').hidden = !busy;
  get('new-chat').disabled = busy;
  providerSelect.disabled = busy;
  get('model-filter').disabled = busy;
  modelSelect.disabled = busy || !catalog.length;
  get('send-chat').disabled = busy || !catalog.length;
}

async function sendChat(event) {
  event.preventDefault();
  const text = prompt.value.trim();
  if (!text || request || !catalog.some(model => model.id === modelSelect.value)) return;
  const userMessage = { role: 'user', content: text };
  const assistantMessage = { role: 'assistant', content: '' };
  const outgoing = [...active.messages.slice(-27), userMessage];
  const provider = providerSelect.value;
  const model = modelSelect.value;
  const controller = new AbortController();
  request = controller;
  setBusy(true);
  appendMessage('user', text);
  const output = appendMessage('assistant', 'Yanıt bekleniyor…');
  get('prompt-starters').hidden = true;
  prompt.value = '';
  chatStatus.textContent = `${providers[provider] || provider} yanıt veriyor…`;
  try {
    const chatRoute = (provider === 'codex-cli' || provider === 'agy-cli') ? 'ide/chat' : 'chat';
    const response = await requestApi(chatRoute, { provider, model, messages: outgoing }, controller.signal);
    let remaining = '';
    let usage;
    let complete = false;
    for await (const chunk of response.body.pipeThrough(new TextDecoderStream())) {
      remaining += chunk;
      const lines = remaining.split('\n');
      remaining = lines.pop();
      for (const line of lines) {
        if (!line) continue;
        const event = JSON.parse(line);
        if (event.error) throw new Error(event.error);
        if (event.delta) {
          assistantMessage.content += event.delta;
          output.textContent = assistantMessage.content;
          transcript.scrollTop = transcript.scrollHeight;
        }
        if (event.usage) usage = event.usage;
        if (event.done) complete = true;
      }
    }
    if (!complete || !assistantMessage.content) throw new Error('Model yanıtı tamamlanmadı.');
    active.provider = provider;
    active.model = model;
    active.messages.push(userMessage, assistantMessage);
    active.usage = usage;
    get('export-chat').disabled = false;
    showUsage(usage);
    saveHistory();
  } catch (error) {
    const message = error.name === 'AbortError' ? 'Yanıt durduruldu.' : error.message;
    showTranscript();
    prompt.value = text;
    chatStatus.textContent = message;
  } finally {
    request = undefined;
    setBusy(false);
  }
}

function renderKeyCards(status) {
  const grid = get('api-keys-grid');
  grid.replaceChildren();
  for (const [id, info] of Object.entries(status)) {
    const meta = providerMeta[id] || { links: [], placeholder: 'API anahtarı' };
    const card = node('article', '');
    card.className = 'card key-card';

    const head = node('div', '');
    head.className = 'card-head';
    const titleWrap = node('h3', '');
    titleWrap.className = 'brand-title-row';
    titleWrap.append(createLogoSvg(id, 18), node('span', info.name));
    const badge = node('span', info.hasKey ? `Kayıtlı (${info.masked})` : 'Anahtar gerekli');
    badge.className = `status ${info.hasKey ? 'good' : 'wait'}`;
    head.append(titleWrap, badge);

    const detail = node('p', info.hasKey
      ? (info.source === 'vault' ? 'Windows DPAPI kasasında şifreli saklanıyor.' : 'Ortam değişkeninden okunuyor.')
      : 'Henüz anahtar kayıtlı değil.');
    detail.className = 'key-detail';

    const form = document.createElement('form');
    form.className = 'key-form';
    const input = document.createElement('input');
    input.type = 'password';
    input.name = 'key';
    input.required = true;
    input.autocomplete = 'off';
    input.placeholder = info.hasKey ? 'Yeni anahtarla güncelle…' : meta.placeholder;
    input.setAttribute('aria-label', `${info.name} API anahtarı`);
    const saveBtn = node('button', info.hasKey ? 'Güncelle' : 'Kaydet');
    saveBtn.type = 'submit';
    form.append(input, saveBtn);

    const actions = node('div', '');
    actions.className = 'buttons';
    const verifyBtn = node('button', 'Doğrula / Bakiye');
    verifyBtn.type = 'button';
    verifyBtn.className = 'ghost';
    verifyBtn.disabled = !info.hasKey;

    const deleteBtn = node('button', 'Sil');
    deleteBtn.type = 'button';
    deleteBtn.className = 'ghost danger';
    deleteBtn.disabled = info.source !== 'vault';

    actions.append(verifyBtn, deleteBtn);
    for (const [label, href] of meta.links) actions.append(link(label, href));

    form.addEventListener('submit', async event => {
      event.preventDefault();
      saveBtn.disabled = true;
      try {
        renderKeyCards(await json('gateway-key', { provider: id, key: input.value }));
        if (id === providerSelect.value) loadModels(active.model);
        window.dispatchEvent(new Event('agenthub:models-updated'));
      } catch (error) {
        detail.textContent = error.message;
      } finally {
        saveBtn.disabled = false;
      }
    });

    verifyBtn.addEventListener('click', async () => {
      verifyBtn.disabled = true;
      detail.textContent = 'Doğrulanıyor…';
      try {
        const res = await json('gateway-key/verify', { provider: id });
        detail.textContent = res.detail;
      } catch (error) {
        detail.textContent = error.message;
      } finally {
        verifyBtn.disabled = false;
      }
    });

    deleteBtn.addEventListener('click', async () => {
      deleteBtn.disabled = true;
      try {
        renderKeyCards(await json('gateway-key/delete', { provider: id }));
        if (id === providerSelect.value) loadModels(active.model);
        window.dispatchEvent(new Event('agenthub:models-updated'));
      } catch (error) {
        detail.textContent = error.message;
        deleteBtn.disabled = false;
      }
    });

    card.append(head, detail, form, actions);
    grid.append(card);
  }
}

async function keyState() {
  const status = await json('gateways');
  renderKeyCards(status);
}

function renderNews() {
  const feed = get('news-feed');
  const filters = get('news-filters');
  feed.replaceChildren();
  filters.replaceChildren();
  for (const source of ['', ...discovery.sources]) {
    const button = node('button', source || 'Tümü');
    button.className = 'ghost';
    button.setAttribute('aria-pressed', String(source === activeSource));
    button.addEventListener('click', () => { activeSource = source; renderNews(); });
    filters.append(button);
  }
  for (const item of discovery.news.filter(article => !activeSource || article.source === activeSource).slice(0, 14)) {
    const row = node('li', '');
    const date = new Date(item.date).toLocaleDateString('tr', { day: 'numeric', month: 'short', year: 'numeric' });
    row.append(link(item.title, item.url), node('p', `${item.source} · ${date}`));
    feed.append(row);
  }
}

const fmtScore = value => (value === null || value === undefined ? '—' : value.toLocaleString('tr', { maximumFractionDigits: 1 }));

function renderBenchmarks() {
  const tabs = get('bench-tabs');
  const list = get('benchmarks');
  const links = get('benchmark-links');
  tabs.replaceChildren();
  list.replaceChildren();
  links.replaceChildren();

  const tabDefs = [
    ['average', 'Karma Ortalama'],
    ['aa', 'Artificial Analysis'],
    ['tbench', 'Terminal-Bench 2.0'],
    ['swebench', 'SWE-bench Verified'],
    ['aider', 'Aider Polyglot'],
  ];

  for (const [id, label] of tabDefs) {
    const btn = node('button', label);
    btn.className = 'ghost';
    btn.type = 'button';
    btn.setAttribute('role', 'tab');
    btn.setAttribute('aria-selected', String(activeBenchTab === id));
    btn.setAttribute('aria-pressed', String(activeBenchTab === id));
    btn.addEventListener('click', () => { activeBenchTab = id; renderBenchmarks(); });
    tabs.append(btn);
  }

  const rows = discovery.leaderboards?.[activeBenchTab] ?? [];
  const table = document.createElement('table');
  table.className = 'benchmark-scores';
  const thead = table.createTHead().insertRow();
  const tbody = table.createTBody();

  if (activeBenchTab === 'average') {
    for (const h of ['#', 'Model ailesi', 'Bileşik', 'Ham Ort.', 'AA', 'TB 2.0', 'SWE', 'Aider', 'Kaynak']) thead.append(node('th', h));
    rows.forEach((r, idx) => {
      const tr = tbody.insertRow();
      tr.insertCell().textContent = String(idx + 1);
      const nameCell = tr.insertCell();
      const nameWrap = node('span', '');
      nameWrap.className = 'brand-title-row';
      nameWrap.append(createLogoSvg(r.name, 15), node('span', r.name));
      nameCell.append(nameWrap);
      const normCell = tr.insertCell();
      normCell.textContent = fmtScore(r.normalized);
      normCell.className = 'score-strong';
      tr.insertCell().textContent = fmtScore(r.average);
      tr.insertCell().textContent = fmtScore(r.aa);
      tr.insertCell().textContent = fmtScore(r.tbench);
      tr.insertCell().textContent = fmtScore(r.swebench);
      tr.insertCell().textContent = fmtScore(r.aider);
      tr.insertCell().textContent = `${r.coverage}/4`;
    });
  } else if (activeBenchTab === 'aa') {
    for (const h of ['#', 'Model', 'Üretici', 'Index', 'Kodlama', 'Hız', 'Çıkış $/M']) thead.append(node('th', h));
    rows.forEach((r, idx) => {
      const tr = tbody.insertRow();
      tr.insertCell().textContent = String(idx + 1);
      const nameCell = tr.insertCell();
      const nameWrap = node('span', '');
      nameWrap.className = 'brand-title-row';
      nameWrap.append(createLogoSvg(r.name, 15), node('span', r.name));
      nameCell.append(nameWrap);
      tr.insertCell().textContent = r.org || '—';
      const sc = tr.insertCell();
      sc.textContent = fmtScore(r.score);
      sc.className = 'score-strong';
      tr.insertCell().textContent = fmtScore(r.coding);
      tr.insertCell().textContent = r.speed !== null ? `${r.speed} t/s` : '—';
      tr.insertCell().textContent = r.priceOut !== null ? `$${r.priceOut}` : '—';
    });
  } else {
    for (const h of ['#', 'Model / Ajan', 'Skor %', 'Ek bilgi']) thead.append(node('th', h));
    rows.forEach((r, idx) => {
      const tr = tbody.insertRow();
      tr.insertCell().textContent = String(idx + 1);
      const nameCell = tr.insertCell();
      const nameWrap = node('span', '');
      nameWrap.className = 'brand-title-row';
      nameWrap.append(createLogoSvg(r.name, 15), node('span', r.name));
      nameCell.append(nameWrap);
      const sc = tr.insertCell();
      sc.textContent = `%${fmtScore(r.score)}`;
      sc.className = 'score-strong';
      tr.insertCell().textContent = r.agent || r.cost || r.date || '—';
    });
  }

  if (!rows.length) {
    list.append(node('p', 'Bu benchmark kaynağından veri alınamadı.'));
  } else {
    const wrap = node('div', '');
    wrap.className = 'table-wrap';
    wrap.append(table);
    list.append(wrap);
  }

  for (const benchmark of discovery.benchmarks) {
    links.append(link(`${benchmark.name} ↗`, benchmark.url));
  }
}

function refreshDiscover(force = false) {
  if (discoveryFlight) return discoveryFlight;
  const button = get('refresh-news');
  button.disabled = true;
  get('news-status').textContent = 'Kaynaklar taranıyor…';
  get('bench-status').textContent = 'Sıralamalar taranıyor…';
  discoveryFlight = json(force ? 'discover?refresh=1' : 'discover').then(data => {
    discovery = data;
    if (activeSource && !data.sources.includes(activeSource)) activeSource = '';
    renderNews();
    renderBenchmarks();
    const time = new Date(data.timestamp).toLocaleTimeString('tr', { hour: '2-digit', minute: '2-digit' });
    get('news-status').textContent = data.news.length ? `${data.sources.length} kaynak · ${data.stale ? 'Önbellek' : 'Son kontrol'} ${time}` : 'Haber kaynaklarına ulaşılamadı.';
    const c = data.crawledCounts || {};
    get('bench-status').textContent = `AA ${c.aa || 0} · TB ${c.tbench || 0} · SWE ${c.swebench || 0} · Aider ${c.aider || 0} model tarandı`;
  }).catch(error => {
    get('news-status').textContent = error.message;
    get('bench-status').textContent = error.message;
  }).finally(() => {
    button.disabled = false;
    discoveryFlight = undefined;
  });
  return discoveryFlight;
}

function showView() {
  const name = location.hash.slice(1);
  const view = ['tools', 'agents', 'playground', 'discover', 'accounts'].includes(name) ? name : 'workspace';
  document.querySelectorAll('[data-view]').forEach(section => { section.hidden = section.dataset.view !== view; });
  document.body.classList.toggle('ide-mode', view === 'workspace');
  document.querySelector('main')?.classList.toggle('ide-full', view === 'workspace');
  document.querySelectorAll('nav a').forEach(item => {
    if (item.hash === `#${view}`) item.setAttribute('aria-current', 'page');
    else item.removeAttribute('aria-current');
  });
  window.scrollTo(0, 0);
  window.dispatchEvent(new CustomEvent('agenthub:viewchange', { detail: { view } }));
  if (view === 'discover' && !discovery) refreshDiscover(false);
  if (view === 'playground' && !catalog.length && !request) loadModels(active.model);
  if (view === 'accounts') keyState().catch(() => {});
}

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch(() => {});
}
window.addEventListener('beforeinstallprompt', event => {
  event.preventDefault();
  installPrompt = event;
  get('install-app').hidden = false;
});
get('install-app').addEventListener('click', async () => {
  if (!installPrompt) return;
  installPrompt.prompt();
  await installPrompt.userChoice;
  installPrompt = undefined;
  get('install-app').hidden = true;
});

get('chat-form').addEventListener('submit', sendChat);
prompt.addEventListener('keydown', event => {
  if (event.ctrlKey && event.key === 'Enter') { event.preventDefault(); get('chat-form').requestSubmit(); }
});
get('prompt-starters').querySelectorAll('button').forEach(button => button.addEventListener('click', () => {
  prompt.value = button.dataset.prompt;
  prompt.focus();
}));
providerSelect.addEventListener('change', () => { get('model-filter').value = ''; loadModels(); });
get('model-filter').addEventListener('input', () => renderModelOptions(modelSelect.value));
modelSelect.addEventListener('change', modelDetails);
get('stop-chat').addEventListener('click', () => request?.abort());
get('new-chat').addEventListener('click', () => {
  active = makeChat();
  prompt.value = '';
  showTranscript();
  showHistory();
  prompt.focus();
});
get('export-chat').addEventListener('click', () => {
  const text = active.messages.map(message => `## ${message.role === 'user' ? 'Sen' : active.model}\n\n${message.content}`).join('\n\n');
  const url = URL.createObjectURL(new Blob([text], { type: 'text/markdown;charset=utf-8' }));
  const download = node('a', '');
  download.href = url;
  download.download = 'agent-hub-sohbet.md';
  download.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});
get('refresh-news').addEventListener('click', () => refreshDiscover(true));
window.addEventListener('hashchange', showView);
initPreferencesUi();
const codexTitle = get('codex-card-title');
if (codexTitle && !codexTitle.querySelector('svg')) codexTitle.prepend(createLogoSvg('openai', 18));
const agyTitle = get('agy-card-title');
if (agyTitle && !agyTitle.querySelector('svg')) agyTitle.prepend(createLogoSvg('google', 18));
showTranscript();
showHistory();
showView();
