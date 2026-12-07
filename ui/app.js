import { createLogoSvg } from './logos.js';
import { getLang, t } from './i18n.js';

const get = id => document.getElementById(id);
const token = document.querySelector('meta[name=agent-hub-session]').content;
const agents = [
  ['aionui', 'AionUi', 'AI', 'Codex ve Antigravity dahil ajanları tek masaüstü penceresinde kullan.'],
  ['hermes', 'Hermes', 'HE', 'Sohbet, kalıcı hafıza ve arka plan görevleri.', 'hermes-codex'],
  ['nanobot', 'Nanobot', 'NB', 'Kişisel asistan, mesaj kanalları ve zamanlanmış kontroller.', 'nanobot-codex'],
  ['openclaw', 'OpenClaw', 'OC', 'Ajanlar, mesaj kanalları ve otomasyon kontrol paneli.', 'openclaw-codex'],
  ['spacebot', 'Spacebot', 'SB', 'Slack, Discord ve Telegram üzerinden ekip işleri.'],
];

let state = {};
let favoriteOnly = false;
let noticeTimer;
const favorites = new Set(JSON.parse(localStorage.getItem('agent-hub-favorites') || '[]'));
let lastAgent = localStorage.getItem('agent-hub-last-agent');

async function api(path, body) {
  const headers = { 'X-Agent-Hub': token };
  const options = { headers };
  if (body !== undefined) {
    options.method = 'POST';
    options.body = JSON.stringify(body);
    headers['Content-Type'] = 'application/json';
  }
  const reply = await fetch(`/api/${path}`, options);
  const data = await reply.json();
  if (!reply.ok) throw new Error(data.error);
  return data;
}

function notify(message, error = false) {
  const feedback = get('feedback');
  feedback.textContent = message;
  feedback.classList.toggle('error', error);
  feedback.hidden = false;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => { feedback.hidden = true; }, 5500);
}

const report = error => notify(error.message, true);

async function launch(action, button) {
  button.disabled = true;
  try {
    notify((await api('launch', { action })).message);
    if (agents.some(([id]) => id === action)) {
      lastAgent = action;
      localStorage.setItem('agent-hub-last-agent', action);
      renderResume();
    }
    if (action.endsWith('-login')) {
      setTimeout(() => refreshProviders().catch(() => {}), 4500);
      setTimeout(() => refreshProviders().catch(() => {}), 12000);
    }
    setTimeout(() => refreshAgents().catch(report), 2500);
  } catch (error) {
    report(error);
  } finally {
    button.disabled = false;
  }
}

function renderAgents() {
  const search = get('search').value.trim().toLowerCase();
  const grid = get('agent-grid');
  grid.replaceChildren();
  const filtered = agents.filter(([id, name]) => (!favoriteOnly || favorites.has(id)) && name.toLowerCase().includes(search));
  filtered.sort(([left], [right]) => Number(favorites.has(right)) - Number(favorites.has(left)));
  get('empty').hidden = filtered.length !== 0;
  for (const [id, name, icon, description, auth] of filtered) {
    const card = get('agent-template').content.cloneNode(true);
    const info = state[id];
    card.querySelector('.agent').dataset.agent = id;
    card.querySelector('h3').textContent = name;
    card.querySelector('.agent-icon').replaceChildren(createLogoSvg(id, 22));
    card.querySelector('.agent-icon').title = icon;
    card.querySelector('p').textContent = description;
    const status = card.querySelector('.status');
    if (!info) {
      status.textContent = getLang() === 'en' ? 'Checking' : 'Kontrol ediliyor';
    } else if (info.blocker === 'bios_virt') {
      status.textContent = t('status_bios');
      status.classList.add('wait');
    } else {
      status.textContent = info.running ? t('status_running') : info.installed ? t('status_installed') : t('status_wait');
      status.classList.toggle('good', Boolean(info.running));
      status.classList.toggle('wait', info.installed === false);
    }

    const star = card.querySelector('.star');
    star.setAttribute('aria-label', `${name} favori`);
    star.setAttribute('aria-pressed', String(favorites.has(id)));
    star.textContent = favorites.has(id) ? '★' : '☆';
    star.addEventListener('click', () => {
      if (favorites.has(id)) favorites.delete(id);
      else favorites.add(id);
      localStorage.setItem('agent-hub-favorites', JSON.stringify([...favorites]));
      renderAgents();
    });
    const open = card.querySelector('.open');
    const connect = card.querySelector('.connect');
    const needsSpacebotSetup = id === 'spacebot' && info?.installed === false;
    open.textContent = t('open_btn');
    if (needsSpacebotSetup) open.textContent = info?.blocker === 'bios_virt' ? (getLang() === 'en' ? 'WSL / BIOS guide' : 'WSL / BIOS rehberi') : (getLang() === 'en' ? 'Finish WSL setup' : 'WSL kurulumunu tamamla');
    open.disabled = !info?.installed && !needsSpacebotSetup;
    open.addEventListener('click', () => launch(needsSpacebotSetup ? 'spacebot-setup' : id, open));
    connect.hidden = !auth;
    connect.disabled = !info?.installed;
    connect.textContent = t('connect_codex');
    if (info?.codexConnected) {
      connect.textContent = t('codex_connected');
      connect.title = 'Tekrar bağlamak veya hesap değiştirmek için tıkla.';
    } else if (id === 'openclaw') {
      connect.title = 'OpenClaw, bağlantıyı tamamlamak için kısa süreliğine durur.';
    }
    connect.addEventListener('click', () => launch(auth, connect));
    grid.append(card);
  }
}

async function refreshAgents() {
  state = await api('agents');
  const statuses = Object.values(state);
  const inst = statuses.filter(agent => agent.installed).length;
  const run = statuses.filter(agent => agent.running).length;
  get('status-summary').textContent = getLang() === 'en'
    ? `${inst} / ${agents.length} agents installed · ${run} services running`
    : `${inst} / ${agents.length} ajan kurulu · ${run} servis çalışıyor`;
  renderAgents();
  renderResume();
}

function renderResume() {
  const button = get('resume');
  const entry = agents.find(([id]) => id === lastAgent);
  button.hidden = !entry || !state[lastAgent]?.installed;
  if (entry) button.textContent = `${entry[1]} ile devam et ↗`;
}

async function refreshProviders() {
  const button = get('refresh-accounts');
  button.disabled = true;
  try {
    for (const [provider, raw] of Object.entries(await api('providers'))) {
      const info = typeof raw === 'boolean' ? { connected: raw, label: raw ? 'Etkin yerel oturum' : 'Oturum doğrulanamadı', detail: '' } : raw;
      const badge = get(`${provider}-state`);
      const detail = get(`${provider}-detail`);
      if (badge) {
        badge.textContent = info.label || (info.connected ? 'Etkin yerel oturum' : 'Oturum doğrulanamadı');
        badge.classList.toggle('good', Boolean(info.connected));
        badge.classList.toggle('wait', !info.connected);
      }
      if (detail) {
        detail.textContent = info.detail || '';
      }
    }
  } finally {
    button.disabled = false;
  }
}

function renderAccounts(accounts) {
  const list = get('saved-accounts');
  list.replaceChildren();
  for (const account of accounts) {
    const row = document.createElement('li');
    const label = document.createElement('strong');
    const plan = document.createElement('span');
    const remove = document.createElement('button');
    label.textContent = account.label;
    plan.textContent = account.plan;
    remove.type = 'button';
    remove.className = 'ghost';
    remove.textContent = 'Etiketi kaldır';
    remove.addEventListener('click', () => {
      api('accounts/remove', { id: account.id }).then(renderAccounts).catch(report);
    });
    row.append(label, plan, remove);
    list.append(row);
  }
}

get('search').addEventListener('input', renderAgents);
get('resume').addEventListener('click', event => { if (lastAgent) launch(lastAgent, event.currentTarget); });
document.addEventListener('keydown', event => {
  if (event.key === '/' && !get('agents').hidden && !event.target.matches('input, textarea, select, [contenteditable]')) {
    event.preventDefault();
    get('search').focus();
  }
});
get('favorites').addEventListener('click', event => {
  favoriteOnly = !favoriteOnly;
  event.currentTarget.setAttribute('aria-pressed', String(favoriteOnly));
  renderAgents();
});
get('refresh').addEventListener('click', () => refreshAgents().catch(report));
get('refresh-accounts').addEventListener('click', () => refreshProviders().catch(report));
document.querySelectorAll('[data-action]').forEach(button => button.addEventListener('click', () => launch(button.dataset.action, button)));
document.querySelectorAll('[data-term-cmd]').forEach(button => button.addEventListener('click', () => {
  const cmd = button.dataset.termCmd;
  location.hash = '#workspace';
  window.dispatchEvent(new CustomEvent('agenthub:run-term-cmd', { detail: { command: cmd } }));
}));
get('add-account').addEventListener('submit', async event => {
  event.preventDefault();
  try {
    renderAccounts(await api('accounts', { label: get('account-label').value, plan: get('account-plan').value }));
    get('account-label').value = '';
  } catch (error) {
    report(error);
  }
});

renderAgents();
refreshAgents().catch(report);
refreshProviders().catch(report);
api('accounts').then(renderAccounts).catch(report);
window.addEventListener('agenthub:langchange', () => {
  if (Object.keys(state).length) {
    const statuses = Object.values(state);
    const inst = statuses.filter(agent => agent.installed).length;
    const run = statuses.filter(agent => agent.running).length;
    get('status-summary').textContent = getLang() === 'en'
      ? `${inst} / ${agents.length} agents installed · ${run} services running`
      : `${inst} / ${agents.length} ajan kurulu · ${run} servis çalışıyor`;
  }
  renderAgents();
});
