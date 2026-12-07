const LANG_KEY = 'agent-hub-lang';
const THEME_KEY = 'agent-hub-theme';

export const dict = {
  tr: {
    nav_workspace: 'Workspace IDE',
    nav_tools: 'Araçlar & MCP',
    nav_agents: 'Ajanlar',
    nav_playground: 'Playground',
    nav_discover: 'Keşfet',
    nav_accounts: 'Hesaplar',
    install_app: '↓ Uygulama olarak yükle',
    local_ws: '● Yerel çalışma alanı',
    theme_dark: 'Koyu Tema',
    theme_light: 'Açık Tema',
    lang_label: 'TR',
    hero_title_1: 'Ajanların.',
    hero_title_2: 'Tek bir yerde.',
    hero_try_model: 'Model dene ↗',
    hero_benchmarks: 'Benchmark’lar ↗',
    agents_heading: 'Ajanlar',
    refresh: '↻ Yenile',
    search_agents: 'Ajan ara',
    favorites: '☆ Favoriler',
    empty_agents: 'Aramana uyan ajan yok.',
    open_btn: 'Aç ↗',
    connect_codex: 'Codex bağla',
    codex_connected: 'Codex bağlı ✓',
    status_running: 'Çalışıyor',
    status_installed: 'Kurulu',
    status_wait: 'Kurulum bekliyor',
    status_bios: 'BIOS VT-x + yeniden başlatma gerekli',
    ide_welcome_title: 'Agent Hub AI IDE',
    ide_welcome_desc: 'Soldan proje klasörünü ve dosyanı seç, sağdaki hızlı değiştiriciden Gemini, Codex, OpenRouter veya Vercel modeline geçip kod yaz.',
    ide_ask: 'AI’a Sor ✦',
    ide_save: 'Kaydet',
    ide_ai_title: 'AI Asistan',
    ide_mode_ask: 'Soru / Analiz',
    ide_mode_edit: 'Düzenle / Ajan',
    ide_engine_direct: 'Hızlı / Doğrudan',
    ide_engine_swe: 'Kaggle SWE Harness (Tool Loop)',
    ide_engine_hermes: 'Hermes Agent (PLE #1)',
    ide_engine_pi: 'Pi Agent (PLE Ref)',
    ide_send: 'Gönder ↗',
    ide_stop: 'Durdur',
    ide_ready: 'Hazır',
    ide_no_file: 'Dosya açık değil',
    ide_term_run: 'Çalıştır',
    ide_term_clear: 'Temizle',
    ide_term_ph: 'Komut çalıştır (örn: node -v, ls, pytest)…',
    ide_ai_ph: 'Kod yaz, açık dosyayı sor veya düzenle… (Enter: gönder · Shift+Enter: yeni satır)',
    tools_heading: 'Araçlar, MCP Sunucuları & Harness Yöneticisi',
    tools_probe_all: '⚡ Tüm MCP’leri Tara',
    tools_search_ph: 'Harness, MCP sunucusu, araç veya CLI ara…',
    tools_h_engines: 'Kaggle Harness Motorları & Skill Profilleri',
    tools_h_mcp: 'MCP Sunucuları ve Canlı Araçlar',
    tools_h_custom: 'Özel Yerel MCP Sunucusu Ekle (Stdio)',
    tools_h_core: 'Yerleşik Kaggle SWE & Code-Graph Araçları',
    tools_h_cli: 'Yüklü Yerel CLI ve İkili Dosya Envanteri',
    tools_h_mem: 'Kalıcı Harness Hafızası (Memory MCP)',
    tools_mem_read: '↻ Hafızayı Oku',
    pg_heading: 'Playground',
    pg_desc: 'Bir sağlayıcı ve model seçip yeni bir sohbet başlat.',
    pg_export: '↓ Dışa aktar',
    pg_new: '＋ Yeni sohbet',
    pg_provider: 'Sağlayıcı',
    pg_filter: 'Model ara',
    pg_free_only: 'Sadece ücretsiz (Free)',
    pg_model: 'Model',
    pg_send: 'Gönder ↗',
    pg_stop: 'Durdur',
    disc_heading: 'Keşfet',
    disc_desc: 'Canlı AI haberlerini ve çoklu benchmark sıralamalarını takip et.',
    disc_refresh: '↻ Tümünü yenile',
    disc_rankings: 'AI Sıralamaları ve Karma Ortalama',
    disc_search_ph: 'Model ara (tüm modeller)…',
    disc_news: 'AI haberleri',
    acc_heading: 'Hesaplar, abonelikler ve API anahtarları',
    acc_desc: 'Oturumlarını kontrol et, DPAPI kasasında API anahtarlarını yönet ve bakiyeni doğrula.',
    acc_check: '↻ Oturumları kontrol et',
    acc_keys_title: 'API Anahtarı Yönetimi (Windows DPAPI Şifreli)',
  },
  en: {
    nav_workspace: 'Workspace IDE',
    nav_tools: 'Tools & MCP',
    nav_agents: 'Agents',
    nav_playground: 'Playground',
    nav_discover: 'Discover',
    nav_accounts: 'Accounts',
    install_app: '↓ Install App',
    local_ws: '● Local Workspace',
    theme_dark: 'Dark Mode',
    theme_light: 'Light Mode',
    lang_label: 'EN',
    hero_title_1: 'Your Agents.',
    hero_title_2: 'All in one place.',
    hero_try_model: 'Try models ↗',
    hero_benchmarks: 'Benchmarks ↗',
    agents_heading: 'Agents',
    refresh: '↻ Refresh',
    search_agents: 'Search agents',
    favorites: '☆ Favorites',
    empty_agents: 'No agents match your search.',
    open_btn: 'Open ↗',
    connect_codex: 'Connect Codex',
    codex_connected: 'Codex linked ✓',
    status_running: 'Running',
    status_installed: 'Installed',
    status_wait: 'Needs setup',
    status_bios: 'Needs BIOS VT-x + reboot',
    ide_welcome_title: 'Agent Hub AI IDE',
    ide_welcome_desc: 'Pick a project folder and file on the left, then switch between Gemini, Codex, OpenRouter, or Vercel models on the right.',
    ide_ask: 'Ask AI ✦',
    ide_save: 'Save',
    ide_ai_title: 'AI Assistant',
    ide_mode_ask: 'Ask / Read-Only',
    ide_mode_edit: 'Edit / Agent',
    ide_engine_direct: 'Fast / Direct',
    ide_engine_swe: 'Kaggle SWE Harness (Tool Loop)',
    ide_engine_hermes: 'Hermes Agent (PLE #1)',
    ide_engine_pi: 'Pi Agent (PLE Ref)',
    ide_send: 'Send ↗',
    ide_stop: 'Stop',
    ide_ready: 'Ready',
    ide_no_file: 'No file open',
    ide_term_run: 'Run',
    ide_term_clear: 'Clear',
    ide_term_ph: 'Run command (e.g. node -v, ls, pytest)…',
    ide_ai_ph: 'Write code, debug, or ask about the active file… (Enter: send · Shift+Enter: newline)',
    tools_heading: 'Tools, MCP Servers & Harness Manager',
    tools_probe_all: '⚡ Probe All MCPs',
    tools_search_ph: 'Search harnesses, MCP servers, tools, or CLIs…',
    tools_h_engines: 'Kaggle Harness Engines & Skill Profiles',
    tools_h_mcp: 'MCP Servers & Live Tools',
    tools_h_custom: 'Add Custom Local MCP Server (Stdio)',
    tools_h_core: 'Built-in Kaggle SWE & Code-Graph Tools',
    tools_h_cli: 'Installed Local CLI & Binary Inventory',
    tools_h_mem: 'Persistent Harness Memory (Memory MCP)',
    tools_mem_read: '↻ Read Memory',
    pg_heading: 'Playground',
    pg_desc: 'Choose a provider and model to start a fresh conversation.',
    pg_export: '↓ Export',
    pg_new: '＋ New chat',
    pg_provider: 'Provider',
    pg_filter: 'Filter models',
    pg_free_only: 'Free models only',
    pg_model: 'Model',
    pg_send: 'Send ↗',
    pg_stop: 'Stop',
    disc_heading: 'Discover',
    disc_desc: 'Track live AI news headlines and multi-benchmark composite rankings.',
    disc_refresh: '↻ Refresh all',
    disc_rankings: 'AI Leaderboards & Composite Average',
    disc_search_ph: 'Search models (all entries)…',
    disc_news: 'AI News',
    acc_heading: 'Accounts, Subscriptions & API Keys',
    acc_desc: 'Check OAuth sessions, manage encrypted Windows DPAPI API keys, and verify balances.',
    acc_check: '↻ Check sessions',
    acc_keys_title: 'API Key Manager (Windows DPAPI Encrypted)',
  },
};

export function getLang() {
  const saved = localStorage.getItem(LANG_KEY);
  return saved === 'en' ? 'en' : 'tr';
}

export function getTheme() {
  const saved = localStorage.getItem(THEME_KEY);
  return saved === 'light' ? 'light' : 'dark';
}

export function t(key) {
  const lang = getLang();
  return dict[lang]?.[key] ?? dict.tr[key] ?? key;
}

export function applyTheme(theme = getTheme()) {
  const clean = theme === 'light' ? 'light' : 'dark';
  localStorage.setItem(THEME_KEY, clean);
  document.documentElement.dataset.theme = clean;
  const metaTheme = document.querySelector('meta[name=theme-color]');
  if (metaTheme) metaTheme.content = clean === 'light' ? '#f5f6fa' : '#10101a';
  const btn = document.getElementById('theme-toggle');
  if (btn) {
    btn.textContent = clean === 'light' ? '☾' : '☀';
    btn.title = clean === 'light' ? t('theme_dark') : t('theme_light');
    btn.setAttribute('aria-label', btn.title);
  }
  window.dispatchEvent(new CustomEvent('agenthub:themechange', { detail: { theme: clean } }));
}

export function applyLanguage(lang = getLang()) {
  const clean = lang === 'en' ? 'en' : 'tr';
  localStorage.setItem(LANG_KEY, clean);
  document.documentElement.lang = clean;

  document.querySelectorAll('[data-i18n]').forEach(el => {
    const k = el.getAttribute('data-i18n');
    if (k && dict[clean]?.[k]) el.textContent = dict[clean][k];
  });
  document.querySelectorAll('[data-i18n-ph]').forEach(el => {
    const k = el.getAttribute('data-i18n-ph');
    if (k && dict[clean]?.[k]) el.setAttribute('placeholder', dict[clean][k]);
  });

  const langBtn = document.getElementById('lang-toggle');
  if (langBtn) langBtn.textContent = clean === 'tr' ? 'TR / EN' : 'EN / TR';
  applyTheme(getTheme());
  window.dispatchEvent(new CustomEvent('agenthub:langchange', { detail: { lang: clean } }));
}

export function initPreferencesUi() {
  applyTheme(getTheme());
  applyLanguage(getLang());
  document.getElementById('theme-toggle')?.addEventListener('click', () => {
    applyTheme(getTheme() === 'light' ? 'dark' : 'light');
  });
  document.getElementById('lang-toggle')?.addEventListener('click', () => {
    applyLanguage(getLang() === 'tr' ? 'en' : 'tr');
  });
}
