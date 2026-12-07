const SVG_NS = 'http://www.w3.org/2000/svg';

const BRAND_SPECS = {
  openai: {
    color: '#10a37f',
    paths: [
      'M12 2.2c2.1 0 4 1.1 4.9 2.9 2-.3 4 .6 5 2.4 1 1.8.8 4-.5 5.6 1 1.7.8 3.9-.4 5.4-1.2 1.6-3.3 2.2-5.2 1.6-.9 1.7-2.8 2.7-4.8 2.7-2.1 0-4-1.1-4.9-2.9-2 .3-4-.6-5-2.4-1-1.8-.8-4 .5-5.6-1-1.7-.8-3.9.4-5.4 1.2-1.6 3.3-2.2 5.2-1.6C8.1 3.2 10 2.2 12 2.2Zm0 4.6-4.4 2.5v5.1L12 17l4.4-2.6V9.3L12 6.8Z',
    ],
  },
  google: {
    color: '#4285f4',
    paths: [
      'M12 2c.7 4.7 4.3 8.3 9 9-4.7.7-8.3 4.3-9 9-.7-4.7-4.3-8.3-9-9 4.7-.7 8.3-4.3 9-9Z',
    ],
  },
  anthropic: {
    color: '#d97757',
    paths: [
      'M14.1 4h2.8L22 20h-2.9l-1.1-3.3h-4.9L12 20H9.2L14.1 4Zm.4 5.1-1.7 5.2h3.4l-1.7-5.2ZM7.3 4h2.5L4.7 20H2L7.3 4Z',
    ],
  },
  openrouter: {
    color: '#7c6ff6',
    paths: [
      'M4 12a3 3 0 1 1 6 0 3 3 0 0 1-6 0Zm11-6a2.5 2.5 0 1 1 5 0 2.5 2.5 0 0 1-5 0Zm0 12a2.5 2.5 0 1 1 5 0 2.5 2.5 0 0 1-5 0ZM9.5 10.6l5.9-3.6m-5.9 6.4 5.9 3.6',
    ],
    stroke: true,
  },
  vercel: {
    color: 'currentColor',
    paths: ['M12 3.5 22 20.5H2L12 3.5Z'],
  },
  xai: {
    color: 'currentColor',
    paths: ['M4 4h3.2l5 6.8L17.3 4H20l-6.4 8.5L20.5 20h-3.2l-5.3-7.1L6.6 20H3.9l6.7-8.9L4 4Z'],
  },
  groq: {
    color: '#f55036',
    paths: ['M12 3a9 9 0 1 0 8.5 11.9h-2.8A6.3 6.3 0 1 1 12 5.7c2 0 3.7.9 4.8 2.3H12v2.6h8.7V3.2h-2.4v2A8.9 8.9 0 0 0 12 3Z'],
  },
  meta: {
    color: '#0081fb',
    paths: ['M4.2 15.8c-1.5-2.1-1.2-5.4.9-7.4 2.1-2 4.7-1.1 6.9 2.1 2.2-3.2 4.8-4.1 6.9-2.1 2.1 2 2.4 5.3.9 7.4-1.3 1.8-3.8 2-5.7-.2L12 13l-2.1 2.6c-1.9 2.2-4.4 2-5.7.2Z'],
    stroke: true,
  },
  deepseek: {
    color: '#4d6bfe',
    paths: ['M12 3c4.9 0 9 3.6 9 8.5 0 4.6-3.7 8.5-8.4 8.5-2.2 0-4.2-.8-5.8-2.2l-2.8.8.9-2.8A8.3 8.3 0 0 1 3 11.5C3 6.6 7.1 3 12 3Zm-1.5 5.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3Zm4 2a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3Z'],
  },
  qwen: {
    color: '#635bff',
    paths: ['M12 2.5 20.5 7.3v9.4L12 21.5 3.5 16.7V7.3L12 2.5Zm0 4.2a5.3 5.3 0 1 0 0 10.6 5.3 5.3 0 0 0 0-10.6Z'],
  },
  kaggle: {
    color: '#20beff',
    paths: ['M6 3v18h3v-6.2l6.2 6.2H19l-7.2-7.3L18.5 3h-3.9L9 9.1V3H6Z'],
  },
  github: {
    color: 'currentColor',
    paths: ['M12 2a10 10 0 0 0-3.2 19.5c.5.1.7-.2.7-.5v-1.8c-2.8.6-3.4-1.2-3.4-1.2-.5-1.1-1.1-1.4-1.1-1.4-.9-.6.1-.6.1-.6 1 .1 1.5 1 1.5 1 .9 1.5 2.4 1.1 3 .8.1-.7.4-1.1.6-1.4-2.2-.3-4.6-1.1-4.6-5 0-1.1.4-2 1-2.7-.1-.3-.4-1.3.1-2.7 0 0 .9-.3 2.8 1a9.6 9.6 0 0 1 5 0c1.9-1.3 2.8-1 2.8-1 .5 1.4.2 2.4.1 2.7.7.7 1 1.6 1 2.7 0 3.9-2.4 4.7-4.6 5 .4.3.7.9.7 1.9V21c0 .3.2.6.7.5A10 10 0 0 0 12 2Z'],
  },
  playwright: {
    color: '#45ba4b',
    paths: ['M3 5c3-1.2 6.3-1.2 9 0v8.4c0 3-2.1 5.6-4.5 6.4C5.1 19 3 16.4 3 13.4V5Zm9 2c2.7-1.2 6-1.2 9 0v6.4c0 3-2.1 5.6-4.5 6.4-2.4-.8-4.5-3.4-4.5-6.4V7Z'],
  },
  hermes: {
    color: '#7fe38b',
    paths: ['M13.5 2.5 5 13h6l-1.5 8.5L19 10.5h-6l.5-8Z'],
  },
  aionui: {
    color: '#a892ff',
    paths: ['M12 3 20 8v8l-8 5-8-5V8l8-5Zm0 4.5a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9Z'],
  },
  nanobot: {
    color: '#ffba75',
    paths: ['M5 7h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2Zm4-4v4m6-4v4M8.5 13a1.3 1.3 0 1 0 0 .1m7 0a1.3 1.3 0 1 0 0 .1'],
    stroke: true,
  },
  openclaw: {
    color: '#ff8db1',
    paths: ['M12 3c4.9 0 9 4 9 9s-4.1 9-9 9-9-4-9-9 4.1-9 9-9Zm-3.5 5.5 3.5 3.5-3.5 3.5m7-7L12 12l3.5 3.5'],
    stroke: true,
  },
  spacebot: {
    color: '#63daf7',
    paths: ['M12 6a6 6 0 1 0 0 12 6 6 0 0 0 0-12Zm-9 8.5c2.2 2.4 15.8-2.6 18-5'],
    stroke: true,
  },
  pi: {
    color: '#a7f3d0',
    paths: ['M5 6h14v2.3h-3V18h-2.5V8.3H10V18H7.5V8.3H5V6Z'],
  },
  ripgrep: {
    color: '#f59e0b',
    paths: ['M10.5 3.5a7 7 0 1 0 4.4 12.4l4.8 4.8 1.8-1.8-4.8-4.8A7 7 0 0 0 10.5 3.5Zm0 2.5a4.5 4.5 0 1 1 0 9 4.5 4.5 0 0 1 0-9Z'],
  },
  mcp: {
    color: '#b8a8ff',
    paths: ['M5 15V9a4 4 0 0 1 8 0v6m0-6a4 4 0 0 1 8 0v6M3 15h18'],
    stroke: true,
  },
};

export function inferBrandKey(raw = '') {
  const s = String(raw).toLowerCase();
  if (s.includes('codex') || s.includes('openai') || s.includes('gpt') || s.includes('chatgpt') || /^o[134]/.test(s)) return 'openai';
  if (s.includes('agy') || s.includes('antigravity') || s.includes('gemini') || s.includes('google') || s.includes('gemma')) return 'google';
  if (s.includes('anthropic') || s.includes('claude')) return 'anthropic';
  if (s.includes('openrouter')) return 'openrouter';
  if (s.includes('vercel')) return 'vercel';
  if (s.includes('xai') || s.includes('grok')) return 'xai';
  if (s.includes('groq')) return 'groq';
  if (s.includes('llama') || s.includes('meta')) return 'meta';
  if (s.includes('deepseek')) return 'deepseek';
  if (s.includes('qwen')) return 'qwen';
  if (s.includes('kaggle')) return 'kaggle';
  if (s.includes('github') || s === 'gh') return 'github';
  if (s.includes('playwright')) return 'playwright';
  if (s.includes('hermes')) return 'hermes';
  if (s.includes('aionui')) return 'aionui';
  if (s.includes('nanobot')) return 'nanobot';
  if (s.includes('openclaw')) return 'openclaw';
  if (s.includes('spacebot')) return 'spacebot';
  if (s === 'pi' || s.includes('pi-ple') || s.includes('pi coding')) return 'pi';
  if (s.includes('ripgrep') || s === 'rg') return 'ripgrep';
  return 'mcp';
}

/** Build a crisp inline SVG brand logo node safe under strict CSP. */
export function createLogoSvg(nameOrKey, size = 18) {
  const key = BRAND_SPECS[nameOrKey] ? nameOrKey : inferBrandKey(nameOrKey);
  const spec = BRAND_SPECS[key] || BRAND_SPECS.mcp;
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add('brand-svg');
  svg.style.color = spec.color;

  for (const d of spec.paths) {
    const p = document.createElementNS(SVG_NS, 'path');
    p.setAttribute('d', d);
    if (spec.stroke) {
      p.setAttribute('fill', 'none');
      p.setAttribute('stroke', 'currentColor');
      p.setAttribute('stroke-width', '2');
      p.setAttribute('stroke-linecap', 'round');
      p.setAttribute('stroke-linejoin', 'round');
    } else {
      p.setAttribute('fill', 'currentColor');
    }
    svg.append(p);
  }
  return svg;
}
