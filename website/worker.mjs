const plans = [
  { id: 'free', name: 'Ücretsiz', enName: 'Free', price: '$0', desc: 'Kendi bilgisayarında tüm yerel ajanlarla ve API anahtarlarınla başla.', enDesc: 'Start locally on your own machine with all CLI agents and BYO API keys.', features: ['VS Code tarzı yerel Workspace AI IDE', 'Kaggle SWE & Hermes/Pi Harness + MCP', 'OpenRouter, Vercel, Codex ve Gemini geçişi'] },
  { id: 'pro', name: 'Pro', enName: 'Pro', price: '$19', desc: 'Günlük çoklu-model geliştirme ve bulut senkronizasyonu için.', enDesc: 'For daily multi-model engineering, synced workspaces, and cloud backups.', features: ['Ücretsiz planın tüm yerel özellikleri', 'Şifreli profil ve MCP yapılandırma eşitlemesi', 'Öncelikli yeni harness ve benchmark akışları'] },
  { id: 'team', name: 'Ekip', enName: 'Team', price: '$49', desc: 'Ortak benchmark ve ajan iş akışları yürüten mühendislik ekipleri.', enDesc: 'For engineering teams sharing benchmarks, harness skills, and MCP setups.', features: ['Pro planının tüm özellikleri', 'Paylaşılan Skill ve MCP kütüphaneleri', 'Merkezi ekip erişim ve denetim yönetimi'] },
];

const logos = {
  openai: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="#10a37f" d="M12 2.2c2.1 0 4 1.1 4.9 2.9 2-.3 4 .6 5 2.4 1 1.8.8 4-.5 5.6 1 1.7.8 3.9-.4 5.4-1.2 1.6-3.3 2.2-5.2 1.6-.9 1.7-2.8 2.7-4.8 2.7-2.1 0-4-1.1-4.9-2.9-2 .3-4-.6-5-2.4-1-1.8-.8-4 .5-5.6-1-1.7-.8-3.9.4-5.4 1.2-1.6 3.3-2.2 5.2-1.6C8.1 3.2 10 2.2 12 2.2Zm0 4.6-4.4 2.5v5.1L12 17l4.4-2.6V9.3L12 6.8Z"/></svg>',
  google: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="#4285f4" d="M12 2c.7 4.7 4.3 8.3 9 9-4.7.7-8.3 4.3-9 9-.7-4.7-4.3-8.3-9-9 4.7-.7 8.3-4.3 9-9Z"/></svg>',
  anthropic: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="#d97757" d="M14.1 4h2.8L22 20h-2.9l-1.1-3.3h-4.9L12 20H9.2L14.1 4Zm.4 5.1-1.7 5.2h3.4l-1.7-5.2ZM7.3 4h2.5L4.7 20H2L7.3 4Z"/></svg>',
  vercel: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M12 3.5 22 20.5H2L12 3.5Z"/></svg>',
  openrouter: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="none" stroke="#8b7dff" stroke-width="2" stroke-linecap="round" d="M4 12a3 3 0 1 1 6 0 3 3 0 0 1-6 0Zm11-6a2.5 2.5 0 1 1 5 0 2.5 2.5 0 0 1-5 0Zm0 12a2.5 2.5 0 1 1 5 0 2.5 2.5 0 0 1-5 0ZM9.5 10.6l5.9-3.6m-5.9 6.4 5.9 3.6"/></svg>',
  kaggle: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="#20beff" d="M6 3v18h3v-6.2l6.2 6.2H19l-7.2-7.3L18.5 3h-3.9L9 9.1V3H6Z"/></svg>',
  github: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M12 2a10 10 0 0 0-3.2 19.5c.5.1.7-.2.7-.5v-1.8c-2.8.6-3.4-1.2-3.4-1.2-.5-1.1-1.1-1.4-1.1-1.4-.9-.6.1-.6.1-.6 1 .1 1.5 1 1.5 1 .9 1.5 2.4 1.1 3 .8.1-.7.4-1.1.6-1.4-2.2-.3-4.6-1.1-4.6-5 0-1.1.4-2 1-2.7-.1-.3-.4-1.3.1-2.7 0 0 .9-.3 2.8 1a9.6 9.6 0 0 1 5 0c1.9-1.3 2.8-1 2.8-1 .5 1.4.2 2.4.1 2.7.7.7 1 1.6 1 2.7 0 3.9-2.4 4.7-4.6 5 .4.3.7.9.7 1.9V21c0 .3.2.6.7.5A10 10 0 0 0 12 2Z"/></svg>',
  hermes: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="#7fe38b" d="M13.5 2.5 5 13h6l-1.5 8.5L19 10.5h-6l.5-8Z"/></svg>',
  playwright: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="#45ba4b" d="M3 5c3-1.2 6.3-1.2 9 0v8.4c0 3-2.1 5.6-4.5 6.4C5.1 19 3 16.4 3 13.4V5Zm9 2c2.7-1.2 6-1.2 9 0v6.4c0 3-2.1 5.6-4.5 6.4-2.4-.8-4.5-3.4-4.5-6.4V7Z"/></svg>',
};

const style = `
  :root {
    --bg: #0b0d12;
    --surface: #12151e;
    --surface-2: #181c28;
    --border: #232938;
    --text: #f3f5f8;
    --muted: #939cad;
    --accent: #34d399;
    --accent-ink: #062116;
    --violet: #93c5fd;
    --code-bg: #080a0f;
    --code-str: #6ee7b7;
    color-scheme: dark;
    font: 16px/1.6 'Segoe UI Variable', 'Inter', 'Segoe UI', system-ui, sans-serif;
  }
  :root[data-theme='light'] {
    --bg: #f8f9fb;
    --surface: #ffffff;
    --surface-2: #f0f2f7;
    --border: #dfe3ed;
    --text: #0f172a;
    --muted: #586174;
    --accent: #0f7644;
    --accent-ink: #ffffff;
    --violet: #2563eb;
    --code-bg: #f3f5fa;
    --code-str: #0f7644;
    color-scheme: light;
  }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; background: var(--bg); color: var(--text); }
  body { min-height: 100vh; }
  a { color: inherit; text-decoration: none; }
  .shell { width: 100%; max-width: min(1380px, 100%); margin: 0 auto; padding-inline: clamp(16px, 3vw, 40px); }
  header { position: sticky; top: 0; z-index: 20; backdrop-filter: blur(12px); background: color-mix(in srgb, var(--bg), transparent 12%); border-bottom: 1px solid var(--border); }
  nav { display: flex; align-items: center; justify-content: space-between; gap: 16px; padding-block: 14px; }
  .brand { display: inline-flex; align-items: center; gap: 10px; font-weight: 800; font-size: 1.05rem; letter-spacing: -.02em; }
  .brand-mark { width: 32px; height: 32px; border-radius: 9px; display: grid; place-items: center; background: linear-gradient(135deg, #c6ffad, #b69dff); color: #161224; font-size: 0.82rem; font-weight: 900; }
  .nav-links { display: flex; align-items: center; gap: 18px; color: var(--muted); font-size: .92rem; font-weight: 600; }
  .nav-links a:hover { color: var(--text); }
  .nav-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
  .btn, button { display: inline-flex; align-items: center; gap: 8px; font: inherit; font-weight: 650; font-size: .9rem; padding: 8px 14px; border-radius: 9px; border: 1px solid transparent; cursor: pointer; background: var(--accent); color: var(--accent-ink); transition: transform .14s, filter .14s; }
  .btn:hover, button:hover { filter: brightness(.94); transform: translateY(-1px); }
  .btn.ghost, button.ghost { background: var(--surface-2); color: var(--text); border-color: var(--border); }
  .pill-btn { padding: 6px 10px; font-size: .8rem; }
  main { padding-block: clamp(28px, 4vw, 56px) 72px; }
  .hero { display: grid; grid-template-columns: minmax(0, 1.05fr) minmax(0, 1.15fr); gap: clamp(24px, 4vw, 52px); align-items: center; padding: clamp(24px, 4vw, 48px); border-radius: 24px; background: var(--surface); border: 1px solid var(--border); box-shadow: 0 24px 60px #00000024; }
  .eyebrow { display: inline-flex; align-items: center; gap: 8px; padding: 4px 11px; border-radius: 999px; font-size: .8rem; font-weight: 650; background: color-mix(in srgb, var(--violet), transparent 84%); color: var(--violet); border: 1px solid color-mix(in srgb, var(--violet), transparent 65%); margin-bottom: 14px; }
  h1 { margin: 0; font-size: clamp(2.1rem, 4.4vw, 3.6rem); line-height: 1.06; letter-spacing: -.045em; }
  h1 em { font-style: normal; color: var(--violet); }
  .hero-lead { margin: 16px 0 22px; color: var(--muted); font-size: 1.04rem; max-width: 52ch; }
  .actions { display: flex; gap: 10px; flex-wrap: wrap; }
  .ide-preview { border-radius: 16px; border: 1px solid var(--border); background: var(--code-bg); overflow: hidden; box-shadow: 0 18px 40px #00000033; }
  .ide-topbar { display: flex; align-items: center; justify-content: space-between; padding: 10px 14px; background: var(--surface-2); border-bottom: 1px solid var(--border); font-size: .78rem; color: var(--muted); }
  .ide-dots { display: inline-flex; gap: 6px; }
  .ide-dots i { width: 9px; height: 9px; border-radius: 50%; background: var(--border); display: block; }
  .ide-body { display: grid; grid-template-columns: 145px minmax(0, 1fr) 195px; min-height: 265px; font-size: .76rem; }
  .ide-tree { border-right: 1px solid var(--border); padding: 10px; color: var(--muted); display: grid; align-content: start; gap: 5px; }
  .ide-tree .active { color: var(--accent); font-weight: 700; }
  .ide-code { padding: 12px; font-family: ui-monospace, Consolas, monospace; line-height: 1.55; overflow: hidden; }
  .ide-ai { border-left: 1px solid var(--border); padding: 10px; background: var(--surface); display: grid; align-content: start; gap: 8px; }
  .ai-pill { display: inline-flex; align-items: center; gap: 6px; padding: 4px 8px; border-radius: 7px; border: 1px solid var(--border); background: var(--surface-2); font-weight: 650; }
  .trace { font-size: .7rem; padding: 4px 6px; border-radius: 6px; background: color-mix(in srgb, var(--accent), transparent 88%); color: var(--accent); border: 1px solid color-mix(in srgb, var(--accent), transparent 65%); }
  .strip { margin-top: 28px; padding: 16px 20px; border-radius: 16px; background: var(--surface); border: 1px solid var(--border); display: flex; align-items: center; justify-content: space-between; gap: 14px; flex-wrap: wrap; }
  .strip-label { font-size: .82rem; font-weight: 700; color: var(--muted); text-transform: uppercase; letter-spacing: .06em; }
  .logo-row { display: flex; align-items: center; gap: 18px; flex-wrap: wrap; }
  .logo-item { display: inline-flex; align-items: center; gap: 7px; font-size: .88rem; font-weight: 600; color: var(--text); }
  .section { margin-top: 56px; }
  .section-head h2 { margin: 0; font-size: clamp(1.5rem, 2.8vw, 2.15rem); letter-spacing: -.03em; }
  .section-head p { margin: 6px 0 0; color: var(--muted); }
  .grid-4 { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 16px; margin-top: 22px; }
  .grid-3 { display: grid; grid-template-columns: repeat(auto-fit, minmax(290px, 1fr)); gap: 16px; margin-top: 22px; }
  .card { background: var(--surface); border: 1px solid var(--border); border-radius: 16px; padding: 22px; display: flex; flex-direction: column; gap: 10px; }
  .card h3 { margin: 0; font-size: 1.1rem; display: flex; align-items: center; gap: 9px; }
  .card p, .card li { margin: 0; color: var(--muted); font-size: .92rem; }
  .card ul { margin: 8px 0 12px; padding-left: 18px; display: grid; gap: 6px; flex: 1; }
  .price { font-size: 2rem; font-weight: 800; letter-spacing: -.04em; color: var(--text); }
  .price small { font-size: .88rem; color: var(--muted); font-weight: 500; }
  .account { max-width: 720px; margin: 24px auto; background: var(--surface); border: 1px solid var(--border); border-radius: 18px; padding: 28px; }
  .account form { margin-top: 16px; display: flex; gap: 10px; flex-wrap: wrap; align-items: center; }
  select { font: inherit; border: 1px solid var(--border); border-radius: 8px; padding: 8px 12px; background: var(--surface-2); color: var(--text); }
  .notice { padding: 10px 14px; border-radius: 9px; background: color-mix(in srgb, var(--accent), transparent 86%); color: var(--text); border: 1px solid color-mix(in srgb, var(--accent), transparent 55%); }
  footer { border-top: 1px solid var(--border); padding-block: 26px; color: var(--muted); font-size: .88rem; }
  .foot-row { display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap; }
  @media (max-width: 980px) {
    .hero { grid-template-columns: 1fr; }
    .ide-body { grid-template-columns: minmax(0, 1fr); }
    .ide-tree, .ide-ai { display: none; }
    .nav-links { display: none; }
  }
`;

const clientScript = `
(() => {
  const trEn = {
    nav_features: ['Özellikler', 'Features'],
    nav_harness: ['Kaggle Harness', 'Kaggle Harness'],
    nav_plans: ['Planlar', 'Plans'],
    nav_account: ['Üyeliğim', 'Account'],
    eyebrow: ['Yerel AI Geliştirme Ortamı + Kaggle PLE Harness', 'Local AI Development Studio + Kaggle PLE Harness'],
    h1: ['Modellerin, Ajanların ve <em>AI IDE’n.</em> Tek Merkezde.', 'Your Models, Agents & <em>AI IDE.</em> One Workspace.'],
    lead: ['OpenAI Codex, Google Gemini Antigravity, OpenRouter ve Vercel AI Gateway arasında anında geçiş yap. Kaggle SWE & PLE harness motorları ve 8 MCP sunucusuyla kodla, test et.', 'Switch seamlessly between OpenAI Codex, Google Gemini Antigravity, OpenRouter, and Vercel AI Gateway. Build and verify autonomously with Kaggle SWE/PLE harnesses and 8 MCP servers.'],
    cta_start: ['Ücretsiz başla', 'Start free'],
    cta_plans: ['Planları gör', 'Compare plans'],
    strip: ['Resmi Destekli Modeller & Araçlar', 'Supported Providers & Tools'],
    feat_h2: ['Geliştiriciler İçin Sıfır Ödünlü Yerel Stüdyo', 'Zero-Compromise Local Studio for Engineers'],
    feat_p: ['Tarayıcı sekmesinden tam ekran AI masaüstü uygulamasına kadar aynı güçlü çekirdek.', 'From full-screen desktop PWA IDE to multi-provider tool loops and live benchmarks.'],
    c1_t: ['VS Code Benzeri AI IDE', 'VS Code-Style AI IDE'],
    c1_p: ['Dosya ağacı, çoklu sekme editörü, entegre PowerShell terminali ve tek tıkla editöre kod uygulama.', 'Project explorer, multi-tab code editor, integrated terminal, and one-click apply-to-editor blocks.'],
    c2_t: ['Kaggle PLE & SWE Harness', 'Kaggle PLE & SWE Harness'],
    c2_p: ['Hermes (#1 PLE), Pi Coding Agent, Code-Graph komşuluk arama ve bağlam sıkıştırma döngüsü.', 'Hermes (#1 PLE), Pi Coding Agent, Code-Graph neighbor discovery, and context compaction.'],
    c3_t: ['Canlı MCP Sunucu Köprüsü', 'Live MCP Server Bridge'],
    c3_p: ['Sequential Thinking, Memory, Filesystem, Context7, Fetch, Playwright ve Kaggle MCP entegre.', 'Built-in client for Sequential Thinking, Memory, Filesystem, Context7, Fetch, Playwright, and Kaggle.'],
    c4_t: ['Çoklu Benchmark & DPAPI Kasa', 'Benchmarks & Encrypted Vault'],
    c4_p: ['Artificial Analysis, Terminal-Bench 2.0, SWE-bench, Aider Karma Ortalama ve DPAPI anahtar yönetimi.', 'Composite leaderboards across AA, Terminal-Bench, SWE-bench, Aider plus encrypted DPAPI keys.'],
    plans_h2: ['Üyelik Planları', 'Membership Plans'],
    plans_p: ['Yerel çekirdek tamamen ücretsizdir. Ekip eşitlemesi için Pro veya Ekip betasına katıl.', 'Core local IDE and BYO-key workflows are free forever. Join Pro or Team beta for sync.'],
  };
  const root = document.documentElement;
  let lang = localStorage.getItem('agent-hub-site-lang') || 'tr';
  let theme = localStorage.getItem('agent-hub-site-theme') || 'dark';
  function applyTheme(next) {
    theme = next === 'light' ? 'light' : 'dark';
    localStorage.setItem('agent-hub-site-theme', theme);
    root.dataset.theme = theme;
    const tb = document.getElementById('site-theme');
    if (tb) tb.textContent = theme === 'light' ? '☾' : '☀';
  }
  function applyLang(next) {
    lang = next === 'en' ? 'en' : 'tr';
    localStorage.setItem('agent-hub-site-lang', lang);
    root.lang = lang;
    const idx = lang === 'en' ? 1 : 0;
    document.querySelectorAll('[data-t]').forEach(el => {
      const k = el.getAttribute('data-t');
      if (trEn[k]) el.innerHTML = trEn[k][idx];
    });
    const lb = document.getElementById('site-lang');
    if (lb) lb.textContent = lang === 'tr' ? 'TR / EN' : 'EN / TR';
  }
  applyTheme(theme);
  applyLang(lang);
  document.getElementById('site-theme')?.addEventListener('click', () => applyTheme(theme === 'light' ? 'dark' : 'light'));
  document.getElementById('site-lang')?.addEventListener('click', () => applyLang(lang === 'tr' ? 'en' : 'tr'));
})();
`;

function html(title, content, status = 200) {
  const headers = {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
    'X-Content-Type-Options': 'nosniff',
  };
  return new Response(`<!doctype html><html lang="tr"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="description" content="Agent Hub Studio: Çok modelli AI IDE, Kaggle PLE/SWE harness ve MCP kontrol merkezi."><title>${title} · Agent Hub Studio</title><style>${style}</style>
  <header><div class="shell"><nav aria-label="Ana menü">
    <a class="brand" href="/"><span class="brand-mark">AH</span><span>Agent Hub Studio</span></a>
    <div class="nav-links"><a href="/#features" data-t="nav_features">Özellikler</a><a href="/#harness" data-t="nav_harness">Kaggle Harness</a><a href="/#plans" data-t="nav_plans">Planlar</a><a href="/account" data-t="nav_account">Üyeliğim</a></div>
    <div class="nav-actions">
      <button type="button" id="site-lang" class="ghost pill-btn">TR / EN</button>
      <button type="button" id="site-theme" class="ghost pill-btn" title="Tema">☀</button>
      <a class="btn" href="/account" data-t="cta_start">Ücretsiz başla</a>
    </div>
  </nav></div></header>
  <main class="shell">${content}</main>
  <footer><div class="shell foot-row"><span>Agent Hub Studio · Yerel AI IDE &amp; Agent Harness</span><span>Windows · Edge/Chrome PWA · Local-First</span></div></footer>
  <script>${clientScript}</script></html>`, { status, headers });
}

function landing() {
  const tiers = plans.map(plan => `
    <article class="card">
      <h3>${plan.name}</h3>
      <div class="price">${plan.price}<small> / ay</small></div>
      <p>${plan.desc}</p>
      <ul>${plan.features.map(f => `<li>${f}</li>`).join('')}</ul>
      <a class="btn ${plan.id === 'free' ? '' : 'ghost'}" href="/account${plan.id === 'free' ? '' : `?plan=${plan.id}`}">${plan.id === 'free' ? 'Ücretsiz başla' : 'İlgi bildir'}</a>
    </article>`).join('');

  return html('AI-Native Workspace & Kaggle Harness Studio', `
    <section class="hero">
      <div>
        <span class="eyebrow" data-t="eyebrow">Yerel AI Geliştirme Ortamı + Kaggle PLE Harness</span>
        <h1 data-t="h1">Modellerin, Ajanların ve <em>AI IDE’n.</em> Tek Merkezde.</h1>
        <p class="hero-lead" data-t="lead">OpenAI Codex, Google Gemini Antigravity, OpenRouter ve Vercel AI Gateway arasında anında geçiş yap. Kaggle SWE &amp; PLE harness motorları ve 8 MCP sunucusuyla kodla, test et.</p>
        <div class="actions">
          <a class="btn" href="/account" data-t="cta_start">Ücretsiz başla</a>
          <a class="btn ghost" href="#plans" data-t="cta_plans">Planları gör</a>
        </div>
      </div>
      <div class="ide-preview" aria-label="Agent Hub AI IDE Önizleme">
        <div class="ide-topbar">
          <span class="ide-dots"><i></i><i></i><i></i></span>
          <span>Agent Hub Studio · Workspace IDE</span>
          <span>Ctrl+K Model Switch</span>
        </div>
        <div class="ide-body">
          <div class="ide-tree">
            <strong>AgentHub</strong>
            <span class="active">server.mjs</span>
            <span>harness.mjs</span>
            <span>mcp-bridge.mjs</span>
            <span>discover.mjs</span>
            <span>ui/ide.js</span>
          </div>
          <div class="ide-code">
            <div><span style="color:var(--violet)">import</span> { runAgentHarness } <span style="color:var(--violet)">from</span> <span style="color:var(--code-str)">'./harness.mjs'</span>;</div>
            <div><span style="color:var(--violet)">import</span> { getEnabledMcpTools } <span style="color:var(--violet)">from</span> <span style="color:var(--code-str)">'./mcp-bridge.mjs'</span>;</div>
            <br>
            <div><span style="color:var(--violet)">export async function</span> solveTask(ws) {</div>
            <div>&nbsp;&nbsp;<span style="color:var(--muted)">// Code-Graph + Verification Loop</span></div>
            <div>&nbsp;&nbsp;<span style="color:var(--violet)">return</span> runAgentHarness({ engine: <span style="color:var(--code-str)">'hermes-ple'</span> });</div>
            <div>}</div>
          </div>
          <div class="ide-ai">
            <div class="ai-pill">${logos.google}<span>Gemini 4 · OAuth</span></div>
            <div class="ai-pill">${logos.openai}<span>Codex · gpt-6.2-sol</span></div>
            <div class="trace">🔧 get_code_neighbors ✓ 11ms</div>
            <div class="trace">✓ sequentialthinking · 29 MCP</div>
          </div>
        </div>
      </div>
    </section>

    <section class="strip" aria-label="Desteklenen Sağlayıcılar">
      <span class="strip-label" data-t="strip">Resmi Destekli Modeller &amp; Araçlar</span>
      <div class="logo-row">
        <span class="logo-item">${logos.openai} Codex / OpenAI</span>
        <span class="logo-item">${logos.google} Gemini / Antigravity</span>
        <span class="logo-item">${logos.anthropic} Claude</span>
        <span class="logo-item">${logos.openrouter} OpenRouter</span>
        <span class="logo-item">${logos.vercel} Vercel AI Gateway</span>
        <span class="logo-item">${logos.hermes} Hermes PLE</span>
        <span class="logo-item">${logos.kaggle} Kaggle MCP</span>
        <span class="logo-item">${logos.playwright} Playwright</span>
        <span class="logo-item">${logos.github} GitHub</span>
      </div>
    </section>

    <section class="section" id="features">
      <div class="section-head">
        <h2 data-t="feat_h2">Geliştiriciler İçin Sıfır Ödünlü Yerel Stüdyo</h2>
        <p data-t="feat_p">Tarayıcı sekmesinden tam ekran AI masaüstü uygulamasına kadar aynı güçlü çekirdek.</p>
      </div>
      <div class="grid-4" id="harness">
        <article class="card"><h3>${logos.vercel} <span data-t="c1_t">VS Code Benzeri AI IDE</span></h3><p data-t="c1_p">Dosya ağacı, çoklu sekme editörü, entegre PowerShell terminali ve tek tıkla editöre kod uygulama.</p></article>
        <article class="card"><h3>${logos.hermes} <span data-t="c2_t">Kaggle PLE &amp; SWE Harness</span></h3><p data-t="c2_p">Hermes (#1 PLE), Pi Coding Agent, Code-Graph komşuluk arama ve bağlam sıkıştırma döngüsü.</p></article>
        <article class="card"><h3>${logos.kaggle} <span data-t="c3_t">Canlı MCP Sunucu Köprüsü</span></h3><p data-t="c3_p">Sequential Thinking, Memory, Filesystem, Context7, Fetch, Playwright ve Kaggle MCP entegre.</p></article>
        <article class="card"><h3>${logos.openrouter} <span data-t="c4_t">Öz-Yönetim &amp; DPAPI Kasa</span></h3><p data-t="c4_p">/test, /checkpoint, /rollback ile kendini geliştiren kontrol düzlemi, karma benchmarklar ve DPAPI kasa.</p></article>
      </div>
    </section>

    <section class="section" id="plans">
      <div class="section-head">
        <h2 data-t="plans_h2">Üyelik Planları</h2>
        <p data-t="plans_p">Yerel çekirdek tamamen ücretsizdir. Ekip eşitlemesi için Pro veya Ekip betasına katıl.</p>
      </div>
      <div class="grid-3">${tiers}</div>
    </section>
  `);
}

function requestedPlan(value) {
  return value === 'pro' || value === 'team' ? value : null;
}

function userId(request) {
  const id = request.headers.get('oai-authenticated-user-id');
  return id && id.length <= 256 ? id : null;
}

function signIn(url) {
  const returnTo = `/account${url.searchParams.has('plan') && requestedPlan(url.searchParams.get('plan')) ? `?plan=${url.searchParams.get('plan')}` : ''}`;
  return Response.redirect(new URL(`/signin-with-chatgpt?return_to=${encodeURIComponent(returnTo)}`, url), 302);
}

async function memberPage(request, url, env) {
  const id = userId(request);
  if (!id) return signIn(url);
  if (!env.DB) return html('Üyelik', '<section class="account"><h1>Üyelik</h1><p>Üyelik veri deposu henüz bağlı değil.</p></section>', 503);

  if (request.method === 'POST') {
    if (request.headers.get('origin') !== url.origin) return new Response('Geçersiz istek', { status: 403 });
    const form = await request.formData();
    if (form.get('action') === 'join') {
      await env.DB.prepare('INSERT INTO memberships (user_id) VALUES (?) ON CONFLICT (user_id) DO NOTHING').bind(id).run();
    } else {
      const requestPlan = requestedPlan(form.get('plan'));
      if (!requestPlan) return new Response('Geçersiz plan', { status: 400 });
      await env.DB.prepare('INSERT INTO memberships (user_id, requested_plan) VALUES (?, ?) ON CONFLICT (user_id) DO UPDATE SET requested_plan = excluded.requested_plan, updated_at = CURRENT_TIMESTAMP').bind(id, requestPlan).run();
    }
    return Response.redirect(new URL('/account', url), 303);
  }

  const row = await env.DB.prepare('SELECT plan, requested_plan FROM memberships WHERE user_id = ?').bind(id).first();
  const plan = plans.find(item => item.id === row?.plan);
  const earlierRequest = plans.find(item => item.id === row?.requested_plan);
  const selection = requestedPlan(url.searchParams.get('plan')) || earlierRequest?.id || 'pro';
  return html('Üyeliğim', `<section class="account"><h1>Üyeliğim</h1><p>${plan ? `Etkin planın <strong>${plan.name}</strong>.` : 'Ücretsiz üyelik oluşturarak başlayabilirsin.'}</p>${plan ? '' : '<form method="post"><button name="action" value="join">Ücretsiz üyeliği oluştur</button></form>'}${earlierRequest ? `<p class="notice">${earlierRequest.name} beta ilgin kaydedildi.</p>` : ''}<form method="post"><label for="plan">Ücretli plan betası</label><select id="plan" name="plan"><option value="pro"${selection === 'pro' ? ' selected' : ''}>Pro</option><option value="team"${selection === 'team' ? ' selected' : ''}>Ekip</option></select> <button type="submit">İlgi bildir</button></form><p>Beta başvurusunda ödeme alınmaz.</p></section>`);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/' && request.method === 'GET') return landing();
    if (url.pathname === '/account' && ['GET', 'POST'].includes(request.method)) return memberPage(request, url, env);
    return new Response('Sayfa bulunamadı', { status: 404 });
  },
};
