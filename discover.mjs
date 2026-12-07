import { listModels } from './gateways.mjs';

const feeds = [
  { name: 'OpenAI', feed: 'https://openai.com/news/rss.xml', domains: ['openai.com'] },
  { name: 'Google DeepMind', feed: 'https://deepmind.google/blog/rss.xml', domains: ['deepmind.google'] },
  { name: 'Hugging Face', feed: 'https://huggingface.co/blog/feed.xml', domains: ['huggingface.co'] },
  { name: 'Ars Technica', feed: 'https://arstechnica.com/ai/feed/', domains: ['arstechnica.com'] },
];

const benchmarks = [
  { id: 'average', name: 'Karma Ortalama', url: 'https://artificialanalysis.ai/leaderboards/models', description: 'Güncel frontier modeller için Artificial Analysis, Terminal-Bench 2.0, FrontierCode 2.0 ve SWE-bench bileşik ortalaması.' },
  { id: 'swe', name: 'Software Engineering', url: 'https://www.tbench.ai/leaderboard/terminal-bench/2.0', description: 'FrontierCode 2.0, Terminal-Bench 2.0 ve SWE-bench kodlama benchmark birleşimi.' },
  { id: 'frontiercode', name: 'FrontierCode 2.0', url: 'https://artificialanalysis.ai/leaderboards/models', description: 'Gerçek dünya kodlama ve agentic yazılım mühendisliği skoru (2026 güncel).' },
  { id: 'reasoning', name: 'Akıl Yürütme (GPQA & HLE)', url: 'https://artificialanalysis.ai/leaderboards/models', description: 'GPQA Diamond ve Humanity’s Last Exam güncel akıl yürütme sıralaması.' },
  { id: 'speed', name: 'Hız (tok/s)', url: 'https://artificialanalysis.ai/leaderboards/models', description: 'Çıkış hızı (tokens/sn) ve ilk token gecikmesi (TTFT) sıralaması.' },
  { id: 'cost', name: 'Maliyet ($/1M)', url: 'https://openrouter.ai/models', description: 'Ücretsiz ($0) ve $5 kredi dostu modeller dahil milyon token maliyet sıralaması.' },
  { id: 'aa', name: 'Artificial Analysis', url: 'https://artificialanalysis.ai/leaderboards/models', description: 'Intelligence Index, hız, fiyat ve alt test skorları.' },
  { id: 'tbench', name: 'Terminal-Bench 2.0', url: 'https://www.tbench.ai/leaderboard/terminal-bench/2.0', description: 'Gerçek terminal ve CLI görevlerinde ajanların çözüm oranı.' },
  { id: 'swebench', name: 'SWE-bench Verified', url: 'https://www.swebench.com/#verified', description: 'Doğrulanmış yazılım sorunları çözüm oranı.' },
  { id: 'all', name: 'Tüm Modeller (880+)', url: 'https://artificialanalysis.ai/models', description: 'Artificial Analysis, OpenRouter ve Vercel AI Gateway birleşik tam model dizini.' },
];

const stockSymbols = [
  ['NVDA', 'NVIDIA'],
  ['MSFT', 'Microsoft'],
  ['GOOGL', 'Alphabet'],
  ['AAPL', 'Apple'],
  ['AMZN', 'Amazon'],
  ['META', 'Meta'],
  ['AMD', 'AMD'],
  ['TSM', 'TSMC'],
  ['AVGO', 'Broadcom'],
  ['PLTR', 'Palantir'],
  ['ORCL', 'Oracle'],
  ['TSLA', 'Tesla'],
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

function toNum(v) {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

async function fetchArtificialAnalysisAll() {
  const html = await download('https://artificialanalysis.ai/leaderboards/models');
  const decoded = decodeNextFlight(html);
  const marker = decoded.indexOf('"intelligenceIndex"');
  if (marker === -1) throw new Error('Artificial Analysis verisi bulunamadı.');
  const arrStart = decoded.lastIndexOf('[{"id":', marker);
  if (arrStart === -1) throw new Error('Artificial Analysis dizi başı bulunamadı.');
  const rawJson = extractJsonSlice(decoded, arrStart);
  const rows = JSON.parse(rawJson);
  return rows
    .filter(row => typeof row?.shortName === 'string' && row.shortName.trim())
    .map(row => {
      const fc = toNum(row.scores?.['frontiercode-2-0']);
      const lcb = toNum(row.scores?.['livecodebench']);
      const tbHard = toNum(row.scores?.['terminalbench-hard']);
      const gpqa = toNum(row.scores?.['gpqa-diamond']);
      const hle = toNum(row.scores?.['humanitys-last-exam']);
      return {
        name: row.shortName.trim(),
        org: row.modelCreatorName || '',
        score: toNum(row.intelligenceIndex) !== null ? Number(row.intelligenceIndex.toFixed(1)) : null,
        coding: fc !== null ? Number((fc * 100).toFixed(1)) : null,
        livecode: lcb !== null ? Number((lcb * 100).toFixed(1)) : null,
        tbHard: tbHard !== null ? Number((tbHard * 100).toFixed(1)) : null,
        gpqa: gpqa !== null ? Number((gpqa * 100).toFixed(1)) : null,
        hle: hle !== null ? Number((hle * 100).toFixed(1)) : null,
        speed: toNum(row.outputSpeed) !== null ? Math.round(row.outputSpeed) : null,
        ttft: toNum(row.timeToFirstToken) !== null ? Number(row.timeToFirstToken.toFixed(2)) : null,
        priceIn: toNum(row.price1mInputTokens) !== null ? Number(row.price1mInputTokens.toFixed(3)) : null,
        priceOut: toNum(row.price1mOutputTokens) !== null ? Number(row.price1mOutputTokens.toFixed(3)) : null,
        context: toNum(row.contextWindowTokens),
        deprecated: Boolean(row.deprecated),
        openWeights: Boolean(row.isOpenWeights),
      };
    });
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

async function fetchStocks() {
  const results = await Promise.allSettled(stockSymbols.map(async ([symbol, name]) => {
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${symbol}?interval=1d&range=5d`;
    const res = await fetch(url, {
      signal: AbortSignal.timeout(6500),
      headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AgentHub/1.0' },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const body = await res.json();
    const chart = body?.chart?.result?.[0];
    const meta = chart?.meta || {};
    const closes = (chart?.indicators?.quote?.[0]?.close || []).filter(v => typeof v === 'number' && Number.isFinite(v));
    const price = toNum(meta.regularMarketPrice) ?? (closes.length ? closes.at(-1) : null);
    const prevClose = closes.length >= 2 ? closes[closes.length - 2] : toNum(meta.chartPreviousClose);
    const changePct = price !== null && prevClose ? Number((((price - prevClose) / prevClose) * 100).toFixed(2)) : null;
    if (price === null) throw new Error('Fiyat yok');
    return {
      symbol,
      name,
      price: Number(price.toFixed(2)),
      changePct,
      currency: meta.currency || 'USD',
    };
  }));
  return results.filter(r => r.status === 'fulfilled').map(r => r.value);
}

const claudePrefix = /^(opus|sonnet|haiku|fable)\s+\d/i;
function canonicalModel(rawName) {
  let clean = String(rawName || '')
    .replace(/^[^/]+\//, '')
    .replace(/:free$/i, '')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\b20\d{2}[-/]?\d{2}(?:[-/]?\d{2})?\b/g, ' ')
    .replace(/\b(preview|experimental|exp|instruct|chat|latest|non-reasoning|reasoning|adaptive|thinking|think|no-think|batch)\b/gi, ' ')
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

  const add = (sourceKey, rows, getModelName, getScore, getMeta = () => ({})) => {
    for (const row of rows) {
      const raw = getModelName(row);
      const score = getScore(row);
      if (!raw || !Number.isFinite(score)) continue;
      const { key, label } = canonicalModel(raw);
      if (!key) continue;
      let entry = map.get(key);
      if (!entry) {
        entry = { key, name: label, org: '', scores: {}, speed: null, priceOut: null, coding: null };
        map.set(key, entry);
      }
      const meta = getMeta(row);
      if (!entry.org && meta.org) entry.org = meta.org;
      if (entry.speed === null && meta.speed !== null && meta.speed !== undefined) entry.speed = meta.speed;
      if (entry.priceOut === null && meta.priceOut !== null && meta.priceOut !== undefined) entry.priceOut = meta.priceOut;
      if (entry.coding === null && meta.coding !== null && meta.coding !== undefined) entry.coding = meta.coding;
      if (label.length > entry.name.length && label.toLowerCase().includes(entry.name.toLowerCase())) {
        entry.name = label;
      }
      if (entry.scores[sourceKey] === undefined || score > entry.scores[sourceKey]) {
        entry.scores[sourceKey] = score;
      }
    }
  };

  add('aa', sources.aa, r => r.name, r => r.score, r => ({ org: r.org, speed: r.speed, priceOut: r.priceOut, coding: r.coding }));
  add('tbench', sources.tbench, r => r.model || r.name, r => r.score);
  add('frontiercode', sources.frontiercode, r => r.name, r => r.score);
  add('swebench', sources.swebench, r => r.model || r.name, r => r.score);

  const weights = { aa: 1.4, tbench: 1.35, frontiercode: 1.25, swebench: 0.55 };
  const list = [];
  for (const entry of map.values()) {
    const entries = Object.entries(entry.scores);
    if (!entries.length) continue;
    const hasModern = entry.scores.aa !== undefined || entry.scores.tbench !== undefined || entry.scores.frontiercode !== undefined;
    if (!hasModern) continue;

    const avg = entries.reduce((sum, [, n]) => sum + n, 0) / entries.length;
    let wSum = 0;
    let wTotal = 0;
    for (const [k, n] of entries) {
      const w = weights[k] || 1;
      wSum += ((n / maxBySource[k]) * 100) * w;
      wTotal += w;
    }
    const norm = wTotal > 0 ? wSum / wTotal : 0;
    list.push({
      name: entry.name,
      org: entry.org || '',
      average: Number(avg.toFixed(1)),
      normalized: Number(norm.toFixed(1)),
      coverage: entries.length,
      aa: entry.scores.aa ?? null,
      tbench: entry.scores.tbench ?? null,
      frontiercode: entry.scores.frontiercode ?? null,
      swebench: entry.scores.swebench ?? null,
      coding: entry.coding ?? null,
      speed: entry.speed ?? null,
      priceOut: entry.priceOut ?? null,
    });
  }
  const multi = list.filter(item => item.coverage >= 2).sort((a, b) => (b.normalized - a.normalized) || (b.coverage - a.coverage));
  const single = list.filter(item => item.coverage === 1).sort((a, b) => b.normalized - a.normalized);
  return [...multi, ...single];
}

function buildSoftwareEng(aaAll, tbRes, sweRes) {
  const map = new Map();
  const upsert = (rawName, patch) => {
    const { key, label } = canonicalModel(rawName);
    if (!key) return;
    let item = map.get(key);
    if (!item) {
      item = { name: label, org: '', frontierCode: null, tbench: null, swebench: null, speed: null, priceOut: null };
      map.set(key, item);
    }
    if (patch.org && !item.org) item.org = patch.org;
    if (patch.speed !== null && patch.speed !== undefined && item.speed === null) item.speed = patch.speed;
    if (patch.priceOut !== null && patch.priceOut !== undefined && item.priceOut === null) item.priceOut = patch.priceOut;
    for (const k of ['frontierCode', 'tbench', 'swebench']) {
      if (typeof patch[k] === 'number' && (item[k] === null || patch[k] > item[k])) item[k] = patch[k];
    }
  };

  for (const r of aaAll) {
    if (r.coding !== null) {
      upsert(r.name, { org: r.org, frontierCode: r.coding, speed: r.speed, priceOut: r.priceOut });
    }
  }
  for (const r of tbRes) upsert(r.model || r.name, { tbench: r.score });
  for (const r of sweRes) upsert(r.model || r.name, { swebench: r.score });

  const items = Array.from(map.values());
  const maxFc = Math.max(1, ...items.map(i => i.frontierCode ?? 0));
  const maxTb = Math.max(1, ...items.map(i => i.tbench ?? 0));
  const maxSwe = Math.max(1, ...items.map(i => i.swebench ?? 0));

  const out = [];
  for (const item of items) {
    const parts = [];
    if (item.frontierCode !== null) parts.push([(item.frontierCode / maxFc) * 100, 1.5]);
    if (item.tbench !== null) parts.push([(item.tbench / maxTb) * 100, 1.4]);
    if (item.swebench !== null) parts.push([(item.swebench / maxSwe) * 100, 0.45]);
    if (!parts.length) continue;
    const hasModernSwe = item.frontierCode !== null || item.tbench !== null;
    if (!hasModernSwe) continue;
    const sweScore = Number((parts.reduce((s, [v, w]) => s + v * w, 0) / parts.reduce((s, [, w]) => s + w, 0)).toFixed(1));
    out.push({
      ...item,
      sweScore,
      hasModernSwe,
      coverage: parts.length,
    });
  }
  return out.sort((a, b) => (b.sweScore - a.sweScore) || (b.coverage - a.coverage));
}

function buildAllModelsCatalog(aaAll, orModels, vercelModels) {
  const map = new Map();
  const upsert = (key, data) => {
    const prev = map.get(key);
    if (!prev) {
      map.set(key, {
        id: data.id || key,
        name: data.name,
        org: data.org || '',
        score: data.score ?? null,
        coding: data.coding ?? null,
        speed: data.speed ?? null,
        ttft: data.ttft ?? null,
        priceIn: data.priceIn ?? null,
        priceOut: data.priceOut ?? null,
        context: data.context ?? null,
        sources: new Set(data.sources || []),
      });
      return;
    }
    if (data.id && !prev.id.includes('/')) prev.id = data.id;
    if (data.org && !prev.org) prev.org = data.org;
    if (data.score !== null && data.score !== undefined && (prev.score === null || data.score > prev.score)) prev.score = data.score;
    if (data.coding !== null && data.coding !== undefined && prev.coding === null) prev.coding = data.coding;
    if (data.speed !== null && data.speed !== undefined && prev.speed === null) prev.speed = data.speed;
    if (data.ttft !== null && data.ttft !== undefined && prev.ttft === null) prev.ttft = data.ttft;
    if (data.priceIn !== null && data.priceIn !== undefined && prev.priceIn === null) prev.priceIn = data.priceIn;
    if (data.priceOut !== null && data.priceOut !== undefined && prev.priceOut === null) prev.priceOut = data.priceOut;
    if (data.context !== null && data.context !== undefined && (prev.context === null || data.context > prev.context)) prev.context = data.context;
    for (const s of data.sources || []) prev.sources.add(s);
  };

  for (const r of aaAll) {
    const { key } = canonicalModel(r.name);
    if (!key) continue;
    upsert(`aa:${r.name.toLowerCase()}`, {
      id: r.name,
      name: r.name,
      org: r.org,
      score: r.score,
      coding: r.coding,
      speed: r.speed,
      ttft: r.ttft,
      priceIn: r.priceIn,
      priceOut: r.priceOut,
      context: r.context,
      sources: ['AA'],
    });
    // Also index canonical key lookup table separately if needed; keep distinct variants for 700+ breadth
    map.get(`aa:${r.name.toLowerCase()}`)._canon = key;
  }

  const canonIndex = new Map();
  for (const [k, v] of map.entries()) {
    if (v._canon && !canonIndex.has(v._canon)) canonIndex.set(v._canon, k);
  }

  const addGateway = (list, sourceTag) => {
    for (const m of list) {
      const priceIn = m.input !== null && m.input !== undefined && m.input !== '' && Number.isFinite(Number(m.input))
        ? Number((Number(m.input) * 1e6).toFixed(3)) : null;
      const priceOut = m.output !== null && m.output !== undefined && m.output !== '' && Number.isFinite(Number(m.output))
        ? Number((Number(m.output) * 1e6).toFixed(3)) : null;
      const org = m.id.includes('/') ? m.id.split('/')[0] : '';
      const { key } = canonicalModel(m.name || m.id);
      const existingKey = canonIndex.get(key);
      if (existingKey && !/:free$/i.test(m.id)) {
        upsert(existingKey, {
          id: m.id, name: m.name, org, priceIn, priceOut, context: m.context, sources: [sourceTag],
        });
      } else {
        const entryKey = `gw:${m.id}`;
        upsert(entryKey, {
          id: m.id, name: m.name || m.id, org, priceIn, priceOut, context: m.context, sources: [sourceTag],
        });
      }
    }
  };

  addGateway(orModels, 'OpenRouter');
  addGateway(vercelModels, 'Vercel');

  return Array.from(map.values()).map(({ _canon, sources, ...rest }) => ({
    ...rest,
    sources: [...sources],
    isFree: rest.priceIn === 0 && rest.priceOut === 0,
    isBudget5: rest.priceOut !== null && rest.priceOut <= 5 && (rest.priceIn === null || rest.priceIn <= 2),
  })).sort((a, b) => {
    const sa = a.score ?? -1;
    const sb = b.score ?? -1;
    if (sb !== sa) return sb - sa;
    return a.name.localeCompare(b.name);
  });
}

let cache;
let inFlight;
export function loadDiscover(force = false) {
  if (!force && cache && Date.now() - cache.timestamp < 300000) return cache;
  if (!inFlight) inFlight = (async () => {
    const [feedResults, aaAll, tbRes, sweRes, orModels, vercelModels, stocks] = await Promise.all([
      Promise.allSettled(feeds.map(readFeed)),
      fetchArtificialAnalysisAll().catch(() => []),
      fetchTerminalBench().catch(() => []),
      fetchSweBench().catch(() => []),
      listModels('openrouter').catch(() => []),
      listModels('vercel').catch(() => []),
      fetchStocks().catch(() => []),
    ]);
    const unique = new Map(feedResults.flatMap(item => item.status === 'fulfilled' ? item.value : [])
      .map(article => [article.url, article]));
    const news = Array.from(unique.values()).sort((a, b) => b.date.localeCompare(a.date));
    const aaScored = aaAll.filter(r => r.score !== null).sort((a, b) => b.score - a.score);
    const frontierCodeRanking = aaAll
      .filter(r => r.coding !== null)
      .map(r => ({ ...r, aaScore: r.score, score: r.coding }))
      .sort((a, b) => b.score - a.score);
    const reasoningRanking = aaAll
      .filter(r => r.gpqa !== null || r.hle !== null)
      .map(r => {
        const gpqa = r.gpqa ?? 0;
        const hle = r.hle ?? 0;
        const parts = [];
        if (r.gpqa !== null) parts.push(gpqa);
        if (r.hle !== null) parts.push(hle * 1.6);
        const rScore = Number((parts.reduce((a, b) => a + b, 0) / parts.length).toFixed(1));
        return { ...r, score: rScore };
      })
      .sort((a, b) => b.score - a.score);

    const leaderboardSources = {
      aa: aaScored,
      tbench: tbRes,
      frontiercode: frontierCodeRanking,
      swebench: sweRes,
    };
    const composite = buildComposite(leaderboardSources);
    const sweRanking = buildSoftwareEng(aaAll, tbRes, sweRes);
    const speedRanking = aaAll.filter(r => r.speed !== null && r.speed > 0).sort((a, b) => b.speed - a.speed);
    const allModels = buildAllModelsCatalog(aaAll, orModels, vercelModels);
    const costRanking = allModels
      .filter(m => m.priceOut !== null && m.priceOut >= 0)
      .sort((a, b) => (a.priceOut - b.priceOut) || ((a.priceIn ?? 0) - (b.priceIn ?? 0)) || ((b.score ?? -1) - (a.score ?? -1)));

    const scores = sweRes.slice(0, 5).map(r => ({ name: r.name, resolved: r.score, date: r.date }));
    if (!news.length && !composite.length && cache) return { ...cache, stale: true };
    cache = {
      news,
      stocks,
      scores,
      benchmarks,
      leaderboards: {
        average: composite,
        swe: sweRanking,
        frontiercode: frontierCodeRanking,
        reasoning: reasoningRanking,
        speed: speedRanking,
        cost: costRanking,
        aa: aaScored,
        tbench: tbRes,
        swebench: sweRes,
        all: allModels,
      },
      crawledCounts: {
        aa: aaAll.length,
        tbench: tbRes.length,
        frontiercode: frontierCodeRanking.length,
        swebench: sweRes.length,
        all: allModels.length,
      },
      timestamp: Date.now(),
      sources: [...new Set(news.map(item => item.source))],
    };
    return cache;
  })().finally(() => { inFlight = undefined; });
  return inFlight;
}
