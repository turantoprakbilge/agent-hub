const feeds = [
  { name: 'OpenAI', feed: 'https://openai.com/news/rss.xml', domains: ['openai.com'] },
  { name: 'Google DeepMind', feed: 'https://deepmind.google/blog/rss.xml', domains: ['deepmind.google'] },
  { name: 'Hugging Face', feed: 'https://huggingface.co/blog/feed.xml', domains: ['huggingface.co'] },
  { name: 'Ars Technica', feed: 'https://arstechnica.com/ai/feed/', domains: ['arstechnica.com'] },
];

const benchmarks = [
  { id: 'average', name: 'Karma Ortalama', url: 'https://artificialanalysis.ai/leaderboards/models', description: 'Artificial Analysis, Terminal-Bench 2.0, SWE-bench Verified ve Aider verilerinin model ailesi bazlı birleşik ortalaması.' },
  { id: 'aa', name: 'Artificial Analysis', url: 'https://artificialanalysis.ai/leaderboards/models', description: 'Intelligence Index, hız, fiyat ve alt test skorları.' },
  { id: 'tbench', name: 'Terminal-Bench 2.0', url: 'https://www.tbench.ai/leaderboard/terminal-bench/2.0', description: 'Gerçek terminal ve CLI görevlerinde ajanların çözüm oranı.' },
  { id: 'swebench', name: 'SWE-bench Verified', url: 'https://www.swebench.com/#verified', description: 'Gerçek yazılım sorunlarında doğrulanmış ajan ve model çözüm oranı.' },
  { id: 'aider', name: 'Aider Polyglot', url: 'https://aider.chat/docs/leaderboards/', description: 'Çok dilli kod düzenleme testinde model başarı oranı.' },
  { id: 'arena', name: 'Arena Text', url: 'https://arena.ai/leaderboard/chat/text', description: 'İnsan tercihlerine dayalı kör karşılaştırma sıralaması (harici bağlantı).' },
];

const entities = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
function decodeXml(value) {
  return value.trim().replace(/^<!\[CDATA\[([\s\S]*)\]\]>$/, '$1').replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (match, entity) => {
    if (entity.startsWith('#')) {
      const codePoint = entity.toLowerCase().startsWith('#x') ? Number.parseInt(entity.slice(2), 16) : Number(entity.slice(1));
      return codePoint > 0 && codePoint <= 0x10ffff ? String.fromCodePoint(codePoint) : match;
    }
    return entities[entity.toLowerCase()] ?? match;
  });
}

function field(item, tag) {
  const expression = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, 'i');
  return decodeXml(expression.exec(item)?.[1] || '');
}

async function download(url) {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(12500),
    headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AgentHub/1.0' },
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.text();
}

async function readFeed(source) {
  const xml = await download(source.feed);
  return Array.from(xml.matchAll(/<item(?:\s[^>]*)?>([\s\S]*?)<\/item>/gi)).slice(0, 9).flatMap(([, item]) => {
    const title = field(item, 'title');
    const time = Date.parse(field(item, 'pubDate') || field(item, 'dc:date'));
    try {
      const link = new URL(field(item, 'link'), source.feed);
      const goodHost = source.domains.some(domain => link.hostname === domain || link.hostname === `www.${domain}`);
      if (!title || !Number.isFinite(time) || link.protocol !== 'https:' || !goodHost || !field(item, 'link')) return [];
      return [{ title, date: new Date(time).toISOString(), url: link.href, source: source.name }];
    } catch { return []; }
  });
}

function decodeNextFlight(html) {
  const chunks = [];
  const pattern = /self\.__next_f\.push\(\[1,"([\s\S]*?)"\]\)<\/script>/g;
  for (const match of html.matchAll(pattern)) {
    try { chunks.push(JSON.parse(`"${match[1]}"`)); } catch {}
  }
  return chunks.join('\n');
}

function extractJsonSlice(text, startIndex) {
  const open = text[startIndex];
  const close = open === '[' ? ']' : '}';
  let depth = 0;
  let inString = false;
  let escape = false;
  for (let i = startIndex; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (escape) escape = false;
      else if (ch === '\\') escape = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === open) depth++;
    else if (ch === close && --depth === 0) return text.slice(startIndex, i + 1);
  }
  return '';
}

async function fetchArtificialAnalysis() {
  const html = await download('https://artificialanalysis.ai/leaderboards/models');
  const decoded = decodeNextFlight(html);
  const marker = decoded.indexOf('"intelligenceIndex"');
  if (marker === -1) throw new Error('Artificial Analysis verisi bulunamadı.');
  const arrStart = decoded.lastIndexOf('[{"id":', marker);
  if (arrStart === -1) throw new Error('Artificial Analysis dizi başı bulunamadı.');
  const rawJson = extractJsonSlice(decoded, arrStart);
  const rows = JSON.parse(rawJson);
  return rows
    .filter(row => typeof row?.shortName === 'string' && typeof row?.intelligenceIndex === 'number' && Number.isFinite(row.intelligenceIndex))
    .map(row => ({
      name: row.shortName.trim(),
      org: row.modelCreatorName || '',
      score: Number(row.intelligenceIndex.toFixed(1)),
      coding: typeof row.scores?.['frontiercode-2-0'] === 'number' ? Number((row.scores['frontiercode-2-0'] * 100).toFixed(1)) : null,
      speed: typeof row.outputSpeed === 'number' ? Math.round(row.outputSpeed) : null,
      priceOut: typeof row.price1mOutputTokens === 'number' ? Number(row.price1mOutputTokens.toFixed(2)) : null,
    }))
    .sort((a, b) => b.score - a.score);
}

async function fetchTerminalBench() {
  const html = await download('https://www.tbench.ai/leaderboard/terminal-bench/2.0');
  const decoded = decodeNextFlight(html);
  const marker = decoded.indexOf('"accuracy"');
  if (marker === -1) throw new Error('Terminal-Bench verisi bulunamadı.');
  const arrStart = decoded.lastIndexOf('[{"', marker);
  if (arrStart === -1) throw new Error('Terminal-Bench dizi başı bulunamadı.');
  const wrap = JSON.parse(extractJsonSlice(decoded, arrStart));
  const rows = wrap?.[0]?.state?.data?.rows ?? [];
  return rows
    .filter(row => typeof row?.metrics?.accuracy === 'number' && row?.metadata?.model_display?.label)
    .map(row => {
      const model = row.metadata.model_display.label.trim();
      const agent = row.metadata.agent_display?.label?.trim() || '';
      const effort = row.metadata.reasoning_effort && row.metadata.reasoning_effort !== 'none' ? ` (${row.metadata.reasoning_effort})` : '';
      return {
        name: `${model}${effort}`,
        model,
        agent,
        score: Number(row.metrics.accuracy.toFixed(1)),
        date: row.metadata.date || '',
      };
    })
    .sort((a, b) => b.score - a.score);
}

async function fetchSweBench() {
  const html = await download('https://www.swebench.com/');
  const rows = /<script\s+type="application\/json"\s+id="leaderboard-data">([\s\S]*?)<\/script>/i.exec(html)?.[1];
  if (!rows) throw new Error('SWE-bench verisi bulunamadı.');
  const verified = JSON.parse(rows).find(board => board.name === 'Verified');
  return (verified?.results ?? [])
    .filter(row => row.checked && typeof row.name === 'string' && typeof row.resolved === 'number' && row.resolved >= 0 && row.resolved <= 100)
    .sort((a, b) => b.resolved - a.resolved)
    .map(row => ({
      name: row.name.trim(),
      model: (row.model_display || row.name).trim(),
      agent: row.agent || '',
      score: Number(row.resolved.toFixed(1)),
      date: row.date || '',
    }));
}

async function fetchAider() {
  const html = await download('https://aider.chat/docs/leaderboards/');
  const rows = [];
  for (const [, rowHtml] of html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const cells = Array.from(rowHtml.matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi))
      .map(([, cell]) => decodeXml(cell.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')));
    if (cells.length >= 3 && cells[0] === '▶' && cells[2].endsWith('%')) {
      const score = Number.parseFloat(cells[2].slice(0, -1));
      if (Number.isFinite(score)) {
        rows.push({
          name: cells[1],
          score: Number(score.toFixed(1)),
          cost: cells[3] || '',
        });
      }
    }
  }
  return rows.sort((a, b) => b.score - a.score);
}

const claudePrefix = /^(opus|sonnet|haiku|fable)\s+\d/i;
function canonicalModel(rawName) {
  let clean = String(rawName || '')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\b20\d{2}[-/]?\d{2}(?:[-/]?\d{2})?\b/g, ' ')
    .replace(/\b(preview|experimental|exp|instruct|chat|latest|non-reasoning|reasoning|adaptive|thinking|think|no-think)\b/gi, ' ')
    .replace(/\b(high|xhigh|max|medium|low|minimal|none)\b/gi, ' ')
    .replace(/[-_]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (claudePrefix.test(clean)) clean = `Claude ${clean}`;
  clean = clean.replace(/\bclaude\s+(\d+(?:\.\d+)?)\s+(opus|sonnet|haiku|fable)\b/i, 'Claude $2 $1');
  clean = clean.replace(/\bgpt\s+/gi, 'GPT-');
  const key = clean.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  return { key, label: clean || rawName };
}

function buildComposite(sources) {
  const map = new Map();
  const maxBySource = {};
  for (const [k, rows] of Object.entries(sources)) {
    let max = 0;
    for (const r of rows) {
      if (typeof r.score === 'number' && r.score > max) max = r.score;
    }
    maxBySource[k] = max || 100;
  }

  const add = (sourceKey, rows, getModelName, getScore) => {
    for (const row of rows) {
      const raw = getModelName(row);
      const score = getScore(row);
      if (!raw || !Number.isFinite(score)) continue;
      const { key, label } = canonicalModel(raw);
      if (!key) continue;
      let entry = map.get(key);
      if (!entry) {
        entry = { key, name: label, scores: {} };
        map.set(key, entry);
      }
      if (label.length > entry.name.length && label.toLowerCase().includes(entry.name.toLowerCase())) {
        entry.name = label;
      }
      if (entry.scores[sourceKey] === undefined || score > entry.scores[sourceKey]) {
        entry.scores[sourceKey] = score;
      }
    }
  };

  add('aa', sources.aa, r => r.name, r => r.score);
  add('tbench', sources.tbench, r => r.model || r.name, r => r.score);
  add('swebench', sources.swebench, r => r.model || r.name, r => r.score);
  add('aider', sources.aider, r => r.name, r => r.score);

  const list = [];
  for (const entry of map.values()) {
    const entries = Object.entries(entry.scores);
    if (!entries.length) continue;
    const avg = entries.reduce((sum, [, n]) => sum + n, 0) / entries.length;
    const norm = entries.reduce((sum, [k, n]) => sum + (n / maxBySource[k]) * 100, 0) / entries.length;
    list.push({
      name: entry.name,
      average: Number(avg.toFixed(1)),
      normalized: Number(norm.toFixed(1)),
      coverage: entries.length,
      aa: entry.scores.aa ?? null,
      tbench: entry.scores.tbench ?? null,
      swebench: entry.scores.swebench ?? null,
      aider: entry.scores.aider ?? null,
    });
  }
  const multi = list.filter(item => item.coverage >= 2).sort((a, b) => (b.normalized - a.normalized) || (b.coverage - a.coverage));
  const single = list.filter(item => item.coverage === 1).sort((a, b) => b.normalized - a.normalized);
  return [...multi, ...single].slice(0, 40);
}

let cache;
let inFlight;
export function loadDiscover(force = false) {
  if (!force && cache && Date.now() - cache.timestamp < 300000) return cache;
  if (!inFlight) inFlight = (async () => {
    const [feedResults, aaRes, tbRes, sweRes, aiderRes] = await Promise.all([
      Promise.allSettled(feeds.map(readFeed)),
      fetchArtificialAnalysis().catch(() => []),
      fetchTerminalBench().catch(() => []),
      fetchSweBench().catch(() => []),
      fetchAider().catch(() => []),
    ]);
    const unique = new Map(feedResults.flatMap(item => item.status === 'fulfilled' ? item.value : [])
      .map(article => [article.url, article]));
    const news = Array.from(unique.values()).sort((a, b) => b.date.localeCompare(a.date));
    const leaderboardSources = {
      aa: aaRes,
      tbench: tbRes,
      swebench: sweRes,
      aider: aiderRes,
    };
    const composite = buildComposite(leaderboardSources);
    const scores = sweRes.slice(0, 5).map(r => ({ name: r.name, resolved: r.score, date: r.date }));
    if (!news.length && !composite.length && cache) return { ...cache, stale: true };
    cache = {
      news,
      scores,
      benchmarks,
      leaderboards: {
        average: composite,
        aa: aaRes.slice(0, 30),
        tbench: tbRes.slice(0, 25),
        swebench: sweRes.slice(0, 25),
        aider: aiderRes.slice(0, 25),
      },
      crawledCounts: {
        aa: aaRes.length,
        tbench: tbRes.length,
        swebench: sweRes.length,
        aider: aiderRes.length,
      },
      timestamp: Date.now(),
      sources: [...new Set(news.map(item => item.source))],
    };
    return cache;
  })().finally(() => { inFlight = undefined; });
  return inFlight;
}
