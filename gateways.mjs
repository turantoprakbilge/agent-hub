import { spawn } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { existsSync } from 'node:fs';

const root = dirname(fileURLToPath(import.meta.url));
const gatewayMap = {
  vercel: {
    name: 'Vercel AI Gateway',
    base: 'https://ai-gateway.vercel.sh/v1',
    env: 'AI_GATEWAY_API_KEY',
    chat: true,
    creditsUrl: 'https://ai-gateway.vercel.sh/v1/credits',
  },
  openrouter: {
    name: 'OpenRouter',
    base: 'https://openrouter.ai/api/v1',
    env: 'OPENROUTER_API_KEY',
    chat: true,
    creditsUrl: 'https://openrouter.ai/api/v1/key',
  },
  openai: {
    name: 'OpenAI API',
    base: 'https://api.openai.com/v1',
    env: 'OPENAI_API_KEY',
    chat: true,
  },
  google: {
    name: 'Google Gemini API',
    base: 'https://generativelanguage.googleapis.com/v1beta/openai',
    env: 'GEMINI_API_KEY',
    chat: true,
  },
  anthropic: {
    name: 'Anthropic API',
    base: 'https://api.anthropic.com/v1',
    env: 'ANTHROPIC_API_KEY',
    chat: false,
  },
  xai: {
    name: 'xAI Grok API',
    base: 'https://api.x.ai/v1',
    env: 'XAI_API_KEY',
    chat: true,
  },
  groq: {
    name: 'Groq API',
    base: 'https://api.groq.com/openai/v1',
    env: 'GROQ_API_KEY',
    chat: true,
  },
};

const validModel = /^[a-zA-Z0-9._:/-]{1,160}$/;
const modelCache = new Map();
let capacityCache = null;

function isFreeModel(model) {
  const id = typeof model?.id === 'string' ? model.id : '';
  if (/:free$/i.test(id) || /-free(?:$|-|:)/i.test(id)) return true;
  const inVal = model?.pricing?.prompt ?? model?.pricing?.input ?? model?.input ?? null;
  const outVal = model?.pricing?.completion ?? model?.pricing?.output ?? model?.output ?? null;
  const inNum = inVal === null || inVal === '' ? NaN : Number(inVal);
  const outNum = outVal === null || outVal === '' ? NaN : Number(outVal);
  return Number.isFinite(inNum) && inNum === 0 && Number.isFinite(outNum) && outNum === 0;
}

function gateway(id) {
  if (!Object.hasOwn(gatewayMap, id)) throw new Error('Bilinmeyen API sağlayıcısı.');
  return gatewayMap[id];
}

function vault(action, id, key = '') {
  gateway(id);
  return new Promise((resolve, reject) => {
    const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-File', join(root, 'vault.ps1'), action, id], {
      cwd: root, windowsHide: true,
    });
    let output = '';
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', chunk => { output += chunk; });
    child.stderr.resume();
    child.stdin.on('error', () => {});
    child.stdin.end(key);
    child.once('error', reject);
    child.once('close', code => {
      if (code === 0) resolve(output.trim());
      else reject(new Error('Windows güvenli anahtar deposuna erişilemedi.'));
    });
  });
}

function maskKey(key) {
  if (!key) return '';
  if (key.length <= 10) return '••••';
  return `${key.slice(0, 4)}••••${key.slice(-4)}`;
}

async function keyFor(id) {
  const config = gateway(id);
  if (existsSync(join(root, 'runtime', 'vault', `${id}.dpapi`))) return vault('Read', id);
  return process.env[config.env] || '';
}

export async function gatewayStatus() {
  const entries = await Promise.all(Object.entries(gatewayMap).map(async ([id, config]) => {
    const inVault = existsSync(join(root, 'runtime', 'vault', `${id}.dpapi`));
    const envVal = process.env[config.env] || '';
    const hasKey = Boolean(inVault || envVal);
    let masked = '';
    if (inVault) {
      try { masked = maskKey(await vault('Read', id)); } catch { masked = 'DPAPI'; }
    } else if (envVal) {
      masked = maskKey(envVal);
    }
    return [id, {
      id,
      name: config.name,
      chat: config.chat,
      hasKey,
      source: inVault ? 'vault' : (envVal ? 'env' : 'none'),
      masked,
    }];
  }));
  return Object.fromEntries(entries);
}

export async function saveGatewayKey(id, key) {
  if (typeof key !== 'string' || !/^[\x21-\x7e]{12,512}$/.test(key.trim())) throw new Error('Geçerli bir API anahtarı gir.');
  await vault('Protect', id, key.trim());
  modelCache.delete(id);
  capacityCache = null;
  return gatewayStatus();
}

export async function deleteGatewayKey(id) {
  gateway(id);
  await vault('Delete', id);
  modelCache.delete(id);
  capacityCache = null;
  return gatewayStatus();
}

export async function verifyGatewayKey(id) {
  const config = gateway(id);
  const key = await keyFor(id);
  if (!key) throw new Error('Önce bu sağlayıcı için bir API anahtarı kaydet.');

  if (id === 'vercel') {
    const res = await fetch(config.creditsUrl, {
      headers: { Authorization: `Bearer ${key}` },
      redirect: 'error', signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) throw new Error(`Vercel doğrulaması başarısız (HTTP ${res.status}).`);
    const body = await res.json();
    const balance = Number(body.balance);
    const totalUsed = Number(body.total_used);
    return {
      ok: true,
      detail: Number.isFinite(balance)
        ? `Bakiye: $${balance.toFixed(2)} · Kullanılan: $${Number.isFinite(totalUsed) ? totalUsed.toFixed(2) : '0.00'}`
        : 'Anahtar doğrulandı',
    };
  }

  if (id === 'openrouter') {
    const res = await fetch(config.creditsUrl, {
      headers: { Authorization: `Bearer ${key}` },
      redirect: 'error', signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) throw new Error(`OpenRouter doğrulaması başarısız (HTTP ${res.status}).`);
    const body = await res.json();
    const data = body?.data || {};
    const usage = Number(data.usage);
    const limit = data.limit !== null && data.limit !== undefined ? Number(data.limit) : null;
    return {
      ok: true,
      detail: limit !== null && Number.isFinite(limit)
        ? `Kullanım: $${(usage || 0).toFixed(2)} / Limit: $${limit.toFixed(2)}`
        : `Kullanım: $${Number.isFinite(usage) ? usage.toFixed(3) : '0.000'}${data.is_free_tier ? ' (Ücretsiz katman)' : ''}`,
    };
  }

  const headers = id === 'anthropic'
    ? { 'x-api-key': key, 'anthropic-version': '2023-06-01' }
    : { Authorization: `Bearer ${key}` };
  const res = await fetch(`${config.base}/models`, {
    headers, redirect: 'error', signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) throw new Error(`${config.name} doğrulaması başarısız (HTTP ${res.status}).`);
  const body = await res.json().catch(() => ({}));
  const count = Array.isArray(body?.data) ? body.data.length : null;
  return {
    ok: true,
    detail: count !== null ? `Anahtar geçerli · ${count} model erişilebilir` : 'Anahtar doğrulandı',
  };
}

export async function listModels(id) {
  const config = gateway(id);
  const previous = modelCache.get(id);
  if (previous && Date.now() - previous.timestamp < 300000) return previous.models;
  const key = await keyFor(id);
  if (!key && !['openrouter', 'vercel'].includes(id)) {
    throw new Error(`${config.name} modellerini listelemek için Hesaplar sekmesinden API anahtarı gir.`);
  }
  const headers = id === 'anthropic'
    ? (key ? { 'x-api-key': key, 'anthropic-version': '2023-06-01' } : {})
    : (key ? { Authorization: `Bearer ${key}` } : {});
  const response = await fetch(`${config.base}/models`, {
    headers,
    redirect: 'error', signal: AbortSignal.timeout(14000),
  });
  if (!response.ok) throw new Error(`Model kataloğu açılamadı (HTTP ${response.status}).`);
  const body = await response.json();
  if (!Array.isArray(body.data)) throw new Error('Model kataloğunun biçimi değişti.');
  const models = body.data.filter(model => typeof model?.id === 'string' && validModel.test(model.id)
    && (!Array.isArray(model.architecture?.output_modalities) || model.architecture.output_modalities.includes('text'))
    && (!model.type || model.type === 'language')).map(model => {
    const inVal = model.pricing?.prompt ?? model.pricing?.input ?? null;
    const outVal = model.pricing?.completion ?? model.pricing?.output ?? null;
    const inNum = inVal === null || inVal === '' ? NaN : Number(inVal);
    const outNum = outVal === null || outVal === '' ? NaN : Number(outVal);
    const priceIn1M = Number.isFinite(inNum) ? Number((inNum * 1e6).toFixed(4)) : null;
    const priceOut1M = Number.isFinite(outNum) ? Number((outNum * 1e6).toFixed(4)) : null;
    const free = isFreeModel(model);
    const isBudget5 = free || (priceOut1M !== null && priceOut1M <= 5 && (priceIn1M === null || priceIn1M <= 2));
    return {
      id: model.id, name: typeof model.name === 'string' ? model.name : model.id,
      input: inVal,
      output: outVal,
      priceIn1M,
      priceOut1M,
      context: model.context_length ?? null,
      isFree: free,
      isBudget5,
    };
  }).sort((a, b) => a.name.localeCompare(b.name));
  modelCache.set(id, { models, timestamp: Date.now() });
  return models;
}

async function fetchOpenRouterCapacity(key, freeCount, budget5Count) {
  try {
    const [keyRes, credRes] = await Promise.all([
      fetch('https://openrouter.ai/api/v1/key', {
        headers: { Authorization: `Bearer ${key}` },
        redirect: 'error', signal: AbortSignal.timeout(8000),
      }),
      fetch('https://openrouter.ai/api/v1/credits', {
        headers: { Authorization: `Bearer ${key}` },
        redirect: 'error', signal: AbortSignal.timeout(8000),
      }).catch(() => null),
    ]);
    if (!keyRes.ok) {
      return {
        id: 'openrouter', name: 'OpenRouter', kind: 'api', ready: false, status: 'error',
        remaining: null, limit: null, used: null, pct: null, unit: 'USD', freeCount, budget5Count,
        detail: `Doğrulama hatası (HTTP ${keyRes.status})`,
      };
    }
    const keyBody = await keyRes.json().catch(() => ({}));
    const d = keyBody?.data || {};
    const credBody = credRes && credRes.ok ? await credRes.json().catch(() => ({})) : {};
    const cd = credBody?.data || {};

    const totalCredits = Number.isFinite(Number(cd.total_credits)) ? Number(cd.total_credits) : null;
    const totalUsage = Number.isFinite(Number(cd.total_usage)) ? Number(cd.total_usage) : null;
    const keyUsage = Number.isFinite(Number(d.usage)) ? Number(d.usage) : null;
    const keyLimit = d.limit !== null && d.limit !== undefined && Number.isFinite(Number(d.limit)) ? Number(d.limit) : null;
    const keyRem = d.limit_remaining !== null && d.limit_remaining !== undefined && Number.isFinite(Number(d.limit_remaining)) ? Number(d.limit_remaining) : null;

    const credRem = totalCredits !== null && totalUsage !== null ? Math.max(0, totalCredits - totalUsage) : null;
    const remaining = keyRem ?? credRem ?? (keyLimit !== null && keyUsage !== null ? Math.max(0, keyLimit - keyUsage) : null);
    const limit = keyLimit ?? totalCredits;
    const used = keyUsage ?? totalUsage;
    const pct = limit && limit > 0 && remaining !== null ? Math.max(0, Math.min(100, Math.round((remaining / limit) * 100))) : null;

    let detail = '';
    if (remaining !== null && limit !== null) detail = `$${remaining.toFixed(2)} / $${limit.toFixed(2)} kalan`;
    else if (remaining !== null) detail = `$${remaining.toFixed(2)} kredi kalan`;
    else if (used !== null) detail = `Kullanılan: $${used.toFixed(3)}${d.is_free_tier ? ' · Ücretsiz katman' : ''}`;
    else detail = d.is_free_tier ? 'Ücretsiz katman aktif' : 'Anahtar aktif';

    return {
      id: 'openrouter', name: 'OpenRouter', kind: 'api', ready: true, status: 'live',
      remaining, limit, used, pct, unit: 'USD', isFreeTier: Boolean(d.is_free_tier), freeCount, budget5Count, detail,
    };
  } catch {
    return {
      id: 'openrouter', name: 'OpenRouter', kind: 'api', ready: true, status: 'degraded',
      remaining: null, limit: null, used: null, pct: null, unit: 'USD', freeCount, budget5Count,
      detail: 'Bakiye şu an okunamadı',
    };
  }
}

async function fetchVercelCapacity(key, freeCount, budget5Count) {
  try {
    const res = await fetch(gatewayMap.vercel.creditsUrl, {
      headers: { Authorization: `Bearer ${key}` },
      redirect: 'error', signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) {
      return {
        id: 'vercel', name: 'Vercel AI Gateway', kind: 'api', ready: false, status: 'error',
        remaining: null, limit: null, used: null, pct: null, unit: 'USD', freeCount, budget5Count,
        detail: `Doğrulama hatası (HTTP ${res.status})`,
      };
    }
    const body = await res.json().catch(() => ({}));
    const balance = Number.isFinite(Number(body.balance)) ? Number(body.balance) : null;
    const used = Number.isFinite(Number(body.total_used)) ? Number(body.total_used) : null;
    const limit = balance !== null && used !== null ? balance + used : null;
    const pct = limit && limit > 0 && balance !== null ? Math.max(0, Math.min(100, Math.round((balance / limit) * 100))) : null;
    const detail = balance !== null
      ? `$${balance.toFixed(2)} kalan${used !== null ? ` · $${used.toFixed(2)} harcandı` : ''}`
      : 'Anahtar aktif';
    return {
      id: 'vercel', name: 'Vercel AI Gateway', kind: 'api', ready: true, status: 'live',
      remaining: balance, limit, used, pct, unit: 'USD', freeCount, budget5Count, detail,
    };
  } catch {
    return {
      id: 'vercel', name: 'Vercel AI Gateway', kind: 'api', ready: true, status: 'degraded',
      remaining: null, limit: null, used: null, pct: null, unit: 'USD', freeCount, budget5Count,
      detail: 'Kredi şu an okunamadı',
    };
  }
}

/** Collect live remaining credits, free-tier info, and readiness for all API gateways. */
export async function gatewayCapacity(force = false) {
  if (!force && capacityCache && Date.now() - capacityCache.ts < 25000) return capacityCache.items;
  const statuses = await gatewayStatus();
  const items = await Promise.all(Object.values(statuses).map(async gw => {
    let freeCount = 0;
    let budget5Count = 0;
    let totalCount = null;
    if (gw.hasKey || gw.id === 'openrouter' || gw.id === 'vercel') {
      try {
        const models = await listModels(gw.id);
        totalCount = models.length;
        freeCount = models.filter(m => m.isFree).length;
        budget5Count = models.filter(m => m.isBudget5).length;
      } catch {}
    }

    if (!gw.hasKey) {
      const hintParts = [];
      if (freeCount) hintParts.push(`${freeCount} ücretsiz`);
      if (budget5Count) hintParts.push(`${budget5Count} ≤$5`);
      return {
        id: gw.id, name: gw.name, kind: 'api', ready: false, status: 'no_key',
        remaining: null, limit: null, used: null, pct: null, unit: 'USD', freeCount, budget5Count,
        detail: hintParts.length ? `Anahtar yok · ${hintParts.join(' · ')}` : 'Anahtar kayıtlı değil',
      };
    }

    const key = await keyFor(gw.id);
    if (gw.id === 'openrouter') return fetchOpenRouterCapacity(key, freeCount, budget5Count);
    if (gw.id === 'vercel') return fetchVercelCapacity(key, freeCount, budget5Count);

    return {
      id: gw.id, name: gw.name, kind: 'api', ready: true, status: 'ready',
      remaining: null, limit: null, used: null, pct: 100, unit: 'KEY', freeCount, budget5Count,
      detail: totalCount !== null ? `Aktif · ${totalCount} model (${gw.masked})` : `Anahtar aktif (${gw.masked})`,
    };
  }));

  capacityCache = { ts: Date.now(), items };
  return items;
}

export async function streamChat(body, res) {
  const config = gateway(body.provider);
  if (!config.chat) throw new Error(`${config.name} sohbet akışı henüz Playground’da desteklenmiyor.`);
  if (typeof body.model !== 'string' || !validModel.test(body.model)) throw new Error('Bir model seç.');
  if (!Array.isArray(body.messages) || body.messages.length < 1 || body.messages.length > 30
    || body.messages.some(message => !['system', 'user', 'assistant'].includes(message?.role)
      || typeof message.content !== 'string' || message.content.length > 16000)
    || body.messages.at(-1)?.role !== 'user') throw new Error('Sohbet istemi geçersiz veya çok uzun.');
  const key = await keyFor(body.provider);
  if (!key) throw new Error('Önce bu sağlayıcının API anahtarını kaydet.');
  const controller = new AbortController();
  res.once('close', () => controller.abort());
  const response = await fetch(`${config.base}/chat/completions`, {
    method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: body.model, messages: body.messages, stream: true, stream_options: { include_usage: true }, max_tokens: 2048 }),
    redirect: 'error', signal: AbortSignal.any([controller.signal, AbortSignal.timeout(120000)]),
  });
  if (!response.ok) {
    await response.body?.cancel();
    const explanations = { 401: 'API anahtarı kabul edilmedi.', 402: 'Sağlayıcı kredi veya ödeme bilgisi istiyor.', 403: 'Bu anahtarın modele erişimi yok.', 429: 'Sağlayıcı kota veya hız sınırına ulaştı.' };
    throw new Error(explanations[response.status] || `Sağlayıcı yanıt veremedi (HTTP ${response.status}).`);
  }
  await forwardChatStream(response, res, controller.signal);
}

export async function forwardChatStream(response, res, signal) {
  res.writeHead(200, { 'Content-Type': 'application/x-ndjson; charset=utf-8' });
  const emit = event => res.write(`${JSON.stringify(event)}\n`);
  const decoder = new TextDecoder();
  let buffer = '';
  let done = false;
  let finished = false;

  function processLine(line) {
    if (!line.startsWith('data:')) return;
    const data = line.slice(5).trim();
    if (data === '[DONE]') {
      done = true;
      return;
    }
    if (!data) return;
    let event;
    try { event = JSON.parse(data); }
    catch { throw new Error('Sağlayıcı geçersiz bir akış verisi gönderdi.'); }
    const choice = event.choices?.[0];
    if (event.error || choice?.finish_reason === 'error') throw new Error('Sağlayıcı akışı bir hata ile kapattı.');
    if (choice?.finish_reason) finished = true;
    const delta = choice?.delta?.content;
    if (typeof delta === 'string' && delta) emit({ delta });
    if (event.usage) emit({ usage: {
      input: event.usage.prompt_tokens ?? null,
      output: event.usage.completion_tokens ?? null,
      cost: typeof event.usage.cost === 'number' ? event.usage.cost : null,
    } });
  }

  try {
    if (!response.body) throw new Error('Sağlayıcı boş bir akış gönderdi.');
    for await (const chunk of response.body) {
      buffer += decoder.decode(chunk, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop();
      for (const line of lines) {
        processLine(line);
        if (done) break;
      }
      if (done) break;
      if (buffer.length > 1024 * 1024) throw new Error('Sağlayıcı tek seferde işlenemeyecek kadar büyük veri gönderdi.');
    }
    if (!done) processLine(buffer + decoder.decode());
    if (!done && !finished) throw new Error('Yanıt tamamlanmadan bağlantı kesildi. Mesajı yeniden gönderebilirsin.');
    emit({ done: true });
  } catch (error) {
    if (!signal.aborted) emit({ error: error.message });
  } finally {
    res.end();
  }
}
