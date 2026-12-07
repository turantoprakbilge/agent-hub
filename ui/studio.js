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

function isFreeModel(model) {
  if (!model) return false;
  if (model.isFree) return true;
  const id = String(model.id || '');
  if (/:free$/i.test(id) || /-free(?:$|-|:)/i.test(id)) return true;
  const inNum = model.input === null || model.input === undefined || model.input === '' ? NaN : Number(model.input);
  const outNum = model.output === null || model.output === undefined || model.output === '' ? NaN : Number(model.output);
  return Number.isFinite(inNum) && inNum === 0 && Number.isFinite(outNum) && outNum === 0;
}

function isBudget5Model(model) {
  if (!model) return false;
  if (isFreeModel(model) || model.isBudget5) return true;
  const out1M = typeof model.priceOut1M === 'number' ? model.priceOut1M : (model.output !== null && model.output !== undefined && model.output !== '' ? Number(model.output) * 1e6 : NaN);
  const in1M = typeof model.priceIn1M === 'number' ? model.priceIn1M : (model.input !== null && model.input !== undefined && model.input !== '' ? Number(model.input) * 1e6 : NaN);
  return Number.isFinite(out1M) && out1M <= 5 && (!Number.isFinite(in1M) || in1M <= 2);
}

function displayPrice(value) {
  const number = Number(value);
  if (value === null || value === undefined || value === '' || !Number.isFinite(number)) return '—';
  return `$${(number * 1000000).toLocaleString('tr', { maximumFractionDigits: 3 })}`;
}

function modelDetails() {
  const model = catalog.find(entry => entry.id === modelSelect.value);
  if (!model) {
    get('model-detail').textContent = '';
  } else if (isFreeModel(model)) {
    get('model-detail').textContent = 'Ücretsiz ($0) · 1 M token · Giriş $0 · Çıkış $0';
  } else {
    get('model-detail').textContent = `1 M token · Giriş ${displayPrice(model.input)} · Çıkış ${displayPrice(model.output)}`;
  }
  get('send-chat').disabled = !model || Boolean(request);
}

function renderModelOptions(preferred) {
  const search = get('model-filter').value.trim().toLowerCase();
  const priceMode = get('model-price-filter')?.value || 'all';
  let filtered = catalog.filter(model => {
    if (priceMode === 'free' && !isFreeModel(model)) return false;
    if (priceMode === 'budget5' && !isBudget5Model(model)) return false;
    return `${model.name} ${model.id}`.toLowerCase().includes(search);
  });
  if (priceMode === 'budget5') {
    filtered = [...filtered].sort((a, b) => {
      const fa = isFreeModel(a) ? -1 : 0;
      const fb = isFreeModel(b) ? -1 : 0;
      if (fa !== fb) return fa - fb;
      return (a.priceOut1M ?? 999) - (b.priceOut1M ?? 999);
    });
  }
  modelSelect.replaceChildren(...filtered.map(model => {
    let suffix = '';
    if (isFreeModel(model) && !/free/i.test(model.name)) suffix = ' · FREE';
    else if (typeof model.priceOut1M === 'number' && model.priceOut1M > 0) suffix = ` · $${model.priceOut1M.toFixed(model.priceOut1M < 1 ? 2 : 1)}/M`;
    const option = node('option', `${model.name}${suffix}`);
    option.value = model.id;
    return option;
  }));
  if (filtered.some(model => model.id === preferred)) modelSelect.value = preferred;
  modelSelect.disabled = !filtered.length || Boolean(request);
  modelDetails();
  if (!filtered.length && (search || priceMode !== 'all')) {
    get('model-detail').textContent = priceMode === 'free'
      ? 'Bu sağlayıcıda eşleşen ücretsiz ($0) model yok.'
      : priceMode === 'budget5'
        ? 'Bu sağlayıcıda eşleşen ≤$5 kredi dostu model yok.'
        : 'Aramana uyan model yok.';
  }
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
    refreshCapacity(true).catch(() => {});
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
        refreshCapacity(true).catch(() => {});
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
const fmtUsd = value => (value === null || value === undefined ? '—' : (value === 0 ? 'FREE' : `$${value < 0.1 ? value.toFixed(3) : value.toFixed(2)}`));
const fmtCtx = value => (!value ? '—' : (value >= 1000000 ? `${(value / 1000000).toFixed(1)}M` : `${Math.round(value / 1000)}K`));

const benchWatchlistKey = 'agent-hub-bench-watchlist-v1';
const defaultBenchWatchlist = [
  'claude fable 5.2',
  'claude opus 5.5',
  'gpt-6.2 astra',
  'gemini 4 carbon',
  'gemini 4 neon',
  'gpt-6.2 sol',
  'claude sonnet 5.5',
  'gemini 4 hydrogen',
  'kimi k3.1 pro',
  'qwen4',
];
let benchWatchlist = loadBenchWatchlist();
let benchWatchlistOnly = false;

function loadBenchWatchlist() {
  try {
    const saved = JSON.parse(localStorage.getItem(benchWatchlistKey) || 'null');
    if (Array.isArray(saved) && saved.length) return new Set(saved.map(s => String(s).toLowerCase()));
  } catch {}
  return new Set(defaultBenchWatchlist);
}

function saveBenchWatchlist() {
  try { localStorage.setItem(benchWatchlistKey, JSON.stringify([...benchWatchlist])); } catch {}
}

function modelKey(r) {
  return String(r.name || r.id || '').toLowerCase().trim();
}

function isWatchlisted(r) {
  const k = modelKey(r);
  if (benchWatchlist.has(k)) return true;
  for (const w of benchWatchlist) {
    if (k === w || (w.length >= 5 && k.startsWith(w))) return true;
  }
  return false;
}

function toggleWatchlistModel(r) {
  const k = modelKey(r);
  if (!k) return;
  if (benchWatchlist.has(k)) {
    benchWatchlist.delete(k);
  } else {
    let removed = false;
    for (const w of [...benchWatchlist]) {
      if (w.length >= 5 && k.startsWith(w)) { benchWatchlist.delete(w); removed = true; }
    }
    if (!removed) benchWatchlist.add(k);
  }
  saveBenchWatchlist();
  renderBenchmarks();
}

function renderStocks() {
  const strip = get('stocks-strip');
  const statusEl = get('stocks-status');
  if (!strip) return;
  const stocks = discovery?.stocks || [];
  strip.replaceChildren();
  if (!stocks.length) {
    if (statusEl) statusEl.textContent = 'Canlı hisse verisi şu an alınamadı.';
    return;
  }
  if (statusEl) statusEl.textContent = `${stocks.length} teknoloji & AI hissesi · 1 günlük değişim`;
  for (const s of stocks) {
    const tile = node('div', '');
    tile.className = 'stock-tile';
    const top = node('div', '');
    top.className = 'stock-top';
    top.append(node('strong', s.symbol), node('span', s.name));
    const bot = node('div', '');
    bot.className = 'stock-bot';
    const price = node('span', `$${s.price.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
    price.className = 'stock-price';
    const chgText = s.changePct === null ? '—' : `${s.changePct >= 0 ? '+' : ''}${s.changePct.toFixed(2)}%`;
    const chg = node('span', chgText);
    chg.className = `stock-chg ${s.changePct > 0 ? 'up' : s.changePct < 0 ? 'down' : ''}`;
    bot.append(price, chg);
    tile.append(top, bot);
    strip.append(tile);
  }
}

function renderBenchmarks() {
  const tabs = get('bench-tabs');
  const list = get('benchmarks');
  const links = get('benchmark-links');
  tabs.replaceChildren();
  list.replaceChildren();
  links.replaceChildren();

  const tabDefs = [
    ['average', 'Karma Ortalama'],
    ['swe', 'Software Eng'],
    ['frontiercode', 'FrontierCode 2.0'],
    ['reasoning', 'GPQA & HLE'],
    ['speed', 'Hız (tok/s)'],
    ['cost', 'Maliyet ($/1M)'],
    ['aa', 'Artificial Analysis'],
    ['tbench', 'Terminal-Bench 2.0'],
    ['swebench', 'SWE-bench'],
    ['all', `Tüm Modeller (${discovery.leaderboards?.all?.length || 880}+)`],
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

  const wlBtn = get('bench-watchlist-btn');
  if (wlBtn) {
    wlBtn.textContent = `★ Seçililerim (${benchWatchlist.size})`;
    wlBtn.setAttribute('aria-pressed', String(benchWatchlistOnly));
  }

  const rows = discovery.leaderboards?.[activeBenchTab] ?? [];
  const benchQuery = (get('bench-search')?.value || '').trim().toLowerCase();
  const indexed = rows.map((r, idx) => ({ r, rank: idx + 1 }));
  const filtered = indexed.filter(({ r }) => {
    if (benchWatchlistOnly && !isWatchlisted(r)) return false;
    if (!benchQuery) return true;
    return `${r.name || ''} ${r.id || ''} ${r.org || ''} ${r.agent || ''} ${(r.sources || []).join(' ')}`.toLowerCase().includes(benchQuery);
  });

  const makeNameCell = (tr, r) => {
    const cell = tr.insertCell();
    const wrap = node('span', '');
    wrap.className = 'brand-title-row';
    const starBtn = node('button', isWatchlisted(r) ? '★' : '☆');
    starBtn.type = 'button';
    starBtn.className = `bench-star${isWatchlisted(r) ? ' active' : ''}`;
    starBtn.title = isWatchlisted(r) ? 'Seçililerden çıkar' : 'Seçililerime ekle';
    starBtn.addEventListener('click', () => toggleWatchlistModel(r));
    wrap.append(starBtn, createLogoSvg(r.name || r.id, 15), node('span', r.name));
    cell.append(wrap);
  };

  const table = document.createElement('table');
  table.className = 'benchmark-scores';
  const thead = table.createTHead().insertRow();
  const tbody = table.createTBody();

  if (activeBenchTab === 'average') {
    for (const h of ['#', 'Model ailesi', 'Bileşik', 'AA', 'TB 2.0', 'FrontierCode', 'SWE', 'Hız', 'Çıkış $/M', 'Kaynak']) thead.append(node('th', h));
    filtered.forEach(({ r, rank }) => {
      const tr = tbody.insertRow();
      tr.insertCell().textContent = String(rank);
      makeNameCell(tr, r);
      const normCell = tr.insertCell();
      normCell.textContent = fmtScore(r.normalized);
      normCell.className = 'score-strong';
      tr.insertCell().textContent = fmtScore(r.aa);
      tr.insertCell().textContent = fmtScore(r.tbench);
      tr.insertCell().textContent = r.frontiercode !== null ? `%${fmtScore(r.frontiercode)}` : '—';
      tr.insertCell().textContent = fmtScore(r.swebench);
      tr.insertCell().textContent = r.speed !== null ? `${r.speed} t/s` : '—';
      tr.insertCell().textContent = fmtUsd(r.priceOut);
      tr.insertCell().textContent = `${r.coverage}/4`;
    });
  } else if (activeBenchTab === 'swe') {
    for (const h of ['#', 'Model', 'SWE Skor', 'FrontierCode', 'TB 2.0', 'SWE-bench', 'Hız', 'Çıkış $/M']) thead.append(node('th', h));
    filtered.forEach(({ r, rank }) => {
      const tr = tbody.insertRow();
      tr.insertCell().textContent = String(rank);
      makeNameCell(tr, r);
      const sc = tr.insertCell();
      sc.textContent = fmtScore(r.sweScore);
      sc.className = 'score-strong';
      tr.insertCell().textContent = r.frontierCode !== null ? `%${fmtScore(r.frontierCode)}` : '—';
      tr.insertCell().textContent = r.tbench !== null ? `%${fmtScore(r.tbench)}` : '—';
      tr.insertCell().textContent = r.swebench !== null ? `%${fmtScore(r.swebench)}` : '—';
      tr.insertCell().textContent = r.speed !== null ? `${r.speed} t/s` : '—';
      tr.insertCell().textContent = fmtUsd(r.priceOut);
    });
  } else if (activeBenchTab === 'frontiercode') {
    for (const h of ['#', 'Model', 'Üretici', 'FrontierCode %', 'AA Index', 'Hız', 'Çıkış $/M']) thead.append(node('th', h));
    filtered.forEach(({ r, rank }) => {
      const tr = tbody.insertRow();
      tr.insertCell().textContent = String(rank);
      makeNameCell(tr, r);
      tr.insertCell().textContent = r.org || '—';
      const sc = tr.insertCell();
      sc.textContent = `%${fmtScore(r.score)}`;
      sc.className = 'score-strong';
      tr.insertCell().textContent = fmtScore(r.aaScore);
      tr.insertCell().textContent = r.speed !== null ? `${r.speed} t/s` : '—';
      tr.insertCell().textContent = fmtUsd(r.priceOut);
    });
  } else if (activeBenchTab === 'reasoning') {
    for (const h of ['#', 'Model', 'Üretici', 'GPQA %', 'HLE %', 'Skor', 'Çıkış $/M']) thead.append(node('th', h));
    filtered.forEach(({ r, rank }) => {
      const tr = tbody.insertRow();
      tr.insertCell().textContent = String(rank);
      makeNameCell(tr, r);
      tr.insertCell().textContent = r.org || '—';
      tr.insertCell().textContent = r.gpqa !== null ? `%${fmtScore(r.gpqa)}` : '—';
      tr.insertCell().textContent = r.hle !== null ? `%${fmtScore(r.hle)}` : '—';
      const sc = tr.insertCell();
      sc.textContent = fmtScore(r.score);
      sc.className = 'score-strong';
      tr.insertCell().textContent = fmtUsd(r.priceOut);
    });
  } else if (activeBenchTab === 'speed') {
    for (const h of ['#', 'Model', 'Üretici', 'Hız (t/s)', 'TTFT (sn)', 'Index', 'Kodlama', 'Çıkış $/M']) thead.append(node('th', h));
    filtered.forEach(({ r, rank }) => {
      const tr = tbody.insertRow();
      tr.insertCell().textContent = String(rank);
      makeNameCell(tr, r);
      tr.insertCell().textContent = r.org || '—';
      const sc = tr.insertCell();
      sc.textContent = `${r.speed} t/s`;
      sc.className = 'score-strong';
      tr.insertCell().textContent = r.ttft !== null ? `${r.ttft}s` : '—';
      tr.insertCell().textContent = fmtScore(r.score);
      tr.insertCell().textContent = r.coding !== null ? `%${fmtScore(r.coding)}` : '—';
      tr.insertCell().textContent = fmtUsd(r.priceOut);
    });
  } else if (activeBenchTab === 'cost') {
    for (const h of ['#', 'Model', 'Üretici', 'Giriş $/M', 'Çıkış $/M', 'Bağlam', 'Index', 'Kaynak']) thead.append(node('th', h));
    filtered.slice(0, 400).forEach(({ r, rank }) => {
      const tr = tbody.insertRow();
      tr.insertCell().textContent = String(rank);
      makeNameCell(tr, r);
      tr.insertCell().textContent = r.org || '—';
      tr.insertCell().textContent = fmtUsd(r.priceIn);
      const sc = tr.insertCell();
      sc.textContent = fmtUsd(r.priceOut);
      sc.className = 'score-strong';
      tr.insertCell().textContent = fmtCtx(r.context);
      tr.insertCell().textContent = fmtScore(r.score);
      tr.insertCell().textContent = (r.sources || []).join(', ') || '—';
    });
  } else if (activeBenchTab === 'all') {
    for (const h of ['#', 'Model', 'Üretici', 'Index', 'Kodlama', 'Hız', 'Çıkış $/M', 'Bağlam', 'Kaynak']) thead.append(node('th', h));
    filtered.slice(0, 450).forEach(({ r, rank }) => {
      const tr = tbody.insertRow();
      tr.insertCell().textContent = String(rank);
      makeNameCell(tr, r);
      tr.insertCell().textContent = r.org || '—';
      const sc = tr.insertCell();
      sc.textContent = fmtScore(r.score);
      sc.className = 'score-strong';
      tr.insertCell().textContent = r.coding !== null ? `%${fmtScore(r.coding)}` : '—';
      tr.insertCell().textContent = r.speed !== null ? `${r.speed} t/s` : '—';
      tr.insertCell().textContent = fmtUsd(r.priceOut);
      tr.insertCell().textContent = fmtCtx(r.context);
      tr.insertCell().textContent = (r.sources || []).join(', ') || '—';
    });
  } else if (activeBenchTab === 'aa') {
    for (const h of ['#', 'Model', 'Üretici', 'Index', 'Kodlama', 'Hız', 'Çıkış $/M']) thead.append(node('th', h));
    filtered.forEach(({ r, rank }) => {
      const tr = tbody.insertRow();
      tr.insertCell().textContent = String(rank);
      makeNameCell(tr, r);
      tr.insertCell().textContent = r.org || '—';
      const sc = tr.insertCell();
      sc.textContent = fmtScore(r.score);
      sc.className = 'score-strong';
      tr.insertCell().textContent = fmtScore(r.coding);
      tr.insertCell().textContent = r.speed !== null ? `${r.speed} t/s` : '—';
      tr.insertCell().textContent = fmtUsd(r.priceOut);
    });
  } else {
    for (const h of ['#', 'Model / Ajan', 'Skor %', 'Ek bilgi']) thead.append(node('th', h));
    filtered.forEach(({ r, rank }) => {
      const tr = tbody.insertRow();
      tr.insertCell().textContent = String(rank);
      makeNameCell(tr, r);
      const sc = tr.insertCell();
      sc.textContent = `%${fmtScore(r.score)}`;
      sc.className = 'score-strong';
      tr.insertCell().textContent = r.agent || r.cost || r.date || '—';
    });
  }

  if (!rows.length) {
    list.append(node('p', 'Bu benchmark kaynağından veri alınamadı.'));
  } else if (!filtered.length) {
    list.append(node('p', benchWatchlistOnly ? 'Seçililerim listesinde bu kritere uyan model yok. Yıldız simgesine basarak model ekleyebilirsin.' : 'Aramana uyan model bulunamadı.'));
  } else {
    const wrap = node('div', '');
    wrap.className = 'table-wrap';
    wrap.append(table);
    list.append(wrap);
  }

  const c = discovery.crawledCounts || {};
  const compCount = discovery.leaderboards?.average?.length || 0;
  if (c.aa || c.tbench || c.swebench || c.frontiercode || compCount) {
    const matchInfo = (benchQuery || benchWatchlistOnly) ? ` · ${filtered.length}/${rows.length} gösteriliyor` : ` · ${rows.length} kayıt`;
    get('bench-status').textContent = `${c.all || 0} toplam model · AA ${c.aa || 0} · FC ${c.frontiercode || 0} · TB ${c.tbench || 0} · SWE ${c.swebench || 0}${matchInfo}`;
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
    renderStocks();
    renderNews();
    renderBenchmarks();
    const time = new Date(data.timestamp).toLocaleTimeString('tr', { hour: '2-digit', minute: '2-digit' });
    get('news-status').textContent = data.news.length ? `${data.sources.length} kaynak · ${data.stale ? 'Önbellek' : 'Son kontrol'} ${time}` : 'Haber kaynaklarına ulaşılamadı.';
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
  if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
    event.preventDefault();
    get('chat-form').requestSubmit();
  }
});
get('prompt-starters').querySelectorAll('button').forEach(button => button.addEventListener('click', () => {
  prompt.value = button.dataset.prompt;
  prompt.focus();
}));
let capacityFlight;

function formatShortCap(item) {
  if (item.id === 'codex-cli') {
    if (!item.ready) return 'Codex ✕';
    return item.remaining !== null ? `Codex %${item.remaining}` : 'Codex ✓';
  }
  if (item.id === 'agy-cli') {
    if (!item.ready) return 'Gemini ✕';
    return item.remaining !== null ? `Gemini %${item.remaining}` : 'Gemini ✓';
  }
  if (item.id === 'openrouter') {
    if (item.remaining !== null) return `OR $${item.remaining.toFixed(2)}`;
    if (item.ready) return 'OR ✓';
    return item.freeCount ? `OR ${item.freeCount} Free` : 'OR —';
  }
  if (item.id === 'vercel') {
    if (item.remaining !== null) return `Vercel $${item.remaining.toFixed(2)}`;
    if (item.ready) return 'Vercel ✓';
    return item.freeCount ? `Vercel ${item.freeCount} Free` : 'Vercel —';
  }
  return item.ready ? `${item.name.replace(/\s+API$/i, '')} ✓` : '';
}

function renderCapacity(data) {
  const items = data?.items || [];
  const summaryEl = get('capacity-summary');
  const listEl = get('capacity-list');
  const updatedEl = get('capacity-updated');
  const pill = get('capacity-pill');
  if (!summaryEl || !listEl) return;

  const priority = ['codex-cli', 'agy-cli', 'openrouter', 'vercel'];
  const summaryParts = [];
  for (const id of priority) {
    const it = items.find(x => x.id === id);
    if (it) {
      const txt = formatShortCap(it);
      if (txt) summaryParts.push(txt);
    }
  }
  const extraReady = items.filter(x => !priority.includes(x.id) && x.ready).length;
  if (extraReady) summaryParts.push(`+${extraReady} API`);

  summaryEl.textContent = summaryParts.join(' · ') || 'Kapasite hazır';
  const hasLow = items.some(x => x.status === 'low' || (x.pct !== null && x.ready && x.pct <= 10));
  pill?.classList.toggle('low', hasLow);

  if (updatedEl && data?.updatedAt) {
    updatedEl.textContent = new Date(data.updatedAt).toLocaleTimeString('tr', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  }

  listEl.replaceChildren();
  for (const item of items) {
    const row = node('div', '');
    row.className = 'cap-row';

    const top = node('div', '');
    top.className = 'cap-row-top';
    const nameWrap = node('span', '');
    nameWrap.className = 'brand-title-row';
    nameWrap.append(createLogoSvg(item.id, 15), node('strong', item.name));

    const badges = node('span', '');
    badges.className = 'cap-badges';
    if (item.freeCount > 0) {
      const freeBadge = node('span', `${item.freeCount} Free`);
      freeBadge.className = 'free-pill';
      badges.append(freeBadge);
    }
    if (item.budget5Count > 0) {
      const bBadge = node('span', `${item.budget5Count} ≤$5`);
      bBadge.className = 'budget-pill';
      badges.append(bBadge);
    }
    const statusLabel = item.status === 'live' ? 'Canlı'
      : item.status === 'low' ? 'Düşük'
      : item.status === 'ready' ? 'Hazır'
      : item.status === 'no_key' ? 'Anahtar yok'
      : item.status === 'error' ? 'Hata'
      : 'Kapalı';
    const stBadge = node('span', statusLabel);
    stBadge.className = `status ${item.ready ? (item.status === 'low' ? 'wait' : 'good') : 'wait'}`;
    badges.append(stBadge);
    top.append(nameWrap, badges);
    row.append(top);

    const detailLine = node('div', item.detail || '');
    detailLine.className = 'cap-detail';
    if (item.resetsAt) {
      const resetTime = new Date(item.resetsAt).toLocaleTimeString('tr', { hour: '2-digit', minute: '2-digit' });
      detailLine.textContent += ` · Sıfırlanma ${resetTime}`;
    }
    row.append(detailLine);

    if (item.pct !== null && Number.isFinite(item.pct)) {
      const bar = node('div', '');
      bar.className = 'cap-bar';
      const fill = node('div', '');
      fill.className = `cap-bar-fill${item.pct <= 15 ? ' low' : item.pct <= 40 ? ' mid' : ''}`;
      fill.style.width = `${Math.max(2, Math.min(100, item.pct))}%`;
      bar.append(fill);
      row.append(bar);
    }

    listEl.append(row);
  }
}

function setCapacitySpinning(active) {
  get('capacity-spinner')?.classList.toggle('fetching', active);
  get('capacity-pop-spinner')?.classList.toggle('fetching', active);
  const btn = get('capacity-refresh');
  if (btn) btn.disabled = active;
}

function refreshCapacity(force = false) {
  if (capacityFlight) return capacityFlight;
  setCapacitySpinning(true);
  capacityFlight = json(force ? 'capacity?refresh=1' : 'capacity').then(data => {
    renderCapacity(data);
    return data;
  }).catch(err => {
    const summaryEl = get('capacity-summary');
    if (summaryEl) summaryEl.textContent = err.message || 'Kapasite hatası';
  }).finally(() => {
    setCapacitySpinning(false);
    capacityFlight = undefined;
  });
  return capacityFlight;
}

providerSelect.addEventListener('change', () => { get('model-filter').value = ''; loadModels(); });
get('model-filter').addEventListener('input', () => renderModelOptions(modelSelect.value));
get('model-price-filter')?.addEventListener('change', () => renderModelOptions(modelSelect.value));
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
get('bench-search')?.addEventListener('input', () => { if (discovery) renderBenchmarks(); });
get('bench-watchlist-btn')?.addEventListener('click', () => {
  benchWatchlistOnly = !benchWatchlistOnly;
  if (discovery) renderBenchmarks();
});

const capPill = get('capacity-pill');
const capPop = get('capacity-pop');
capPill?.addEventListener('click', () => {
  const willOpen = capPop.hidden;
  capPop.hidden = !willOpen;
  capPill.setAttribute('aria-expanded', String(willOpen));
  if (willOpen) refreshCapacity(true).catch(() => {});
});
get('capacity-refresh')?.addEventListener('click', () => refreshCapacity(true).catch(() => {}));
document.addEventListener('click', event => {
  const wrap = get('capacity-wrap');
  if (capPop && !capPop.hidden && wrap && !wrap.contains(event.target)) {
    capPop.hidden = true;
    capPill?.setAttribute('aria-expanded', 'false');
  }
});
window.addEventListener('agenthub:models-updated', () => refreshCapacity(true).catch(() => {}));
refreshCapacity(false).catch(() => {});
setInterval(() => {
  if (!document.hidden) refreshCapacity(false).catch(() => {});
}, 30000);
window.addEventListener('hashchange', showView);
initPreferencesUi();
const codexTitle = get('codex-card-title');
if (codexTitle && !codexTitle.querySelector('svg')) codexTitle.prepend(createLogoSvg('openai', 18));
const agyTitle = get('agy-card-title');
if (agyTitle && !agyTitle.querySelector('svg')) agyTitle.prepend(createLogoSvg('google', 18));
showTranscript();
showHistory();
showView();
