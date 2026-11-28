// Load a carousel file, validate it, and turn it into one HTML document:
// every slide as a 1080x1350 <section>, plus the 1080x1920 story cover.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import Ajv from 'ajv';

const require = createRequire(import.meta.url);
export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export const DEFAULT_RULES = {
  minHeadlinePx: 64,
  minBodyPx: 32,
  minCaptionPx: 22,
  maxWordsPerSlide: 40,
  safeZonePx: 64,
  storySafeTopPx: 250,
  storySafeBottomPx: 400,
  thumbWidthPx: 130,
  thumbMinCapPx: 9,
};

const ajv = new Ajv({ allErrors: true, strict: false, useDefaults: true });
const schema = (name) => JSON.parse(fs.readFileSync(path.join(ROOT, 'schema', name), 'utf8'));
const validateCarousel = ajv.compile(schema('carousel.schema.json'));
const validateBrand = ajv.compile(schema('brand.schema.json'));

function readJson(file, what) {
  if (!fs.existsSync(file)) throw new Error(`${what} not found: ${file}`);
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    throw new Error(`${what} is not valid JSON (${file}): ${e.message}`);
  }
}

function schemaErrors(validate, file) {
  // Keep the messages a human can act on: drop the if/then noise ajv adds.
  return validate.errors
    .filter((e) => e.keyword !== 'if')
    .map((e) => `${path.basename(file)} ${e.instancePath || '/'} ${e.message}` +
      (e.params?.additionalProperty ? `: "${e.params.additionalProperty}"` : '') +
      (e.params?.allowedValues ? `: ${e.params.allowedValues.join(', ')}` : ''));
}

export function load(file, { theme, out } = {}) {
  const carouselFile = path.resolve(file);
  const carousel = readJson(carouselFile, 'Carousel file');
  if (!validateCarousel(carousel)) {
    throw new Error('Carousel file does not match the schema:\n  ' + schemaErrors(validateCarousel, carouselFile).join('\n  '));
  }
  const brandFile = path.resolve(path.dirname(carouselFile), carousel.brand);
  const brand = readJson(brandFile, 'Brand file');
  if (!validateBrand(brand)) {
    throw new Error('Brand file does not match the schema:\n  ' + schemaErrors(validateBrand, brandFile).join('\n  '));
  }
  const themeName = theme || carousel.theme;
  if (!fs.existsSync(path.join(ROOT, 'themes', `${themeName}.css`))) throw new Error(`Unknown theme: ${themeName}`);
  const rules = { ...DEFAULT_RULES, ...(brand.rules || {}) };
  const outName = theme && theme !== carousel.theme ? `${carousel.slug}-${theme}` : carousel.slug;
  return {
    carousel, brand, rules, theme: themeName, carouselFile, brandFile,
    outDir: out ? path.resolve(out) : path.join(process.cwd(), 'out', outName),
  };
}

// ---------- HTML ----------

const esc = (s = '') => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
// _like this_ becomes italic. Nothing else is parsed.
const inline = (s) => esc(s).replace(/_([^_]+)_/g, '<em>$1</em>');
const plain = (s = '') => String(s).replace(/_([^_]+)_/g, '$1');
const url = (p) => pathToFileURL(p).href;

const t = (role, text, cls = '', tag = 'p') => text ? `<${tag} class="t ${cls}" data-role="${role}">${inline(text)}</${tag}>` : '';

const ARROW = '<svg class="arrow" viewBox="0 0 40 24" aria-hidden="true"><path d="M0 12h36M26 2l10 10-10 10" fill="none" stroke="currentColor" stroke-width="3"/></svg>';

function figure(img, ctx) {
  if (!img || img.layout === 'full') return '';
  const credit = img.credit ? t('caption', img.credit, 'credit') : '';
  return `<figure class="figure"><img src="${url(path.resolve(path.dirname(ctx.carouselFile), img.src))}" alt="${esc(img.alt)}"></figure>${credit}`;
}

function background(img, ctx) {
  if (!img || img.layout !== 'full') return '';
  return `<div class="bg"><img src="${url(path.resolve(path.dirname(ctx.carouselFile), img.src))}" alt="${esc(img.alt)}"></div><div class="scrim"></div>`;
}

const LAYOUTS = {
  cover: (s, ctx) => `${figure(s.image, ctx)}<div class="stack">${t('headline', s.headline, 'h-cover', 'h1')}${t('body', s.sub, 'sub')}</div>`,
  point: (s, ctx) => `${s.number ? t('headline', s.number, 'index', 'div') : ''}${figure(s.image, ctx)}<div class="stack">${t('headline', s.headline, 'h', 'h2')}${t('body', s.body, 'body')}</div>`,
  list: (s, ctx) => `${t('headline', s.headline, 'h', 'h2')}${figure(s.image, ctx)}<ul class="items">${s.items.map((i) => `<li>${t('body', i, 'item', 'span')}</li>`).join('')}</ul>`,
  steps: (s, ctx) => `${t('headline', s.headline, 'h', 'h2')}${figure(s.image, ctx)}<ol class="steps">${s.steps.map((st, i) =>
    `<li><span class="t step-n" data-role="body">${String(i + 1).padStart(2, '0')}</span><div>${t('body', st.title, 'step-title')}${t('body', st.detail, 'step-detail')}</div></li>`).join('')}</ol>`,
  quote: (s, ctx) => `${figure(s.image, ctx)}<blockquote class="stack">${t('headline', s.quote, 'quote')}<div class="by">${t('body', s.author, 'author')}${t('caption', s.role, 'role')}</div></blockquote>`,
  stat: (s, ctx) => `${figure(s.image, ctx)}<div class="stack">${t('headline', s.value, 'stat-value', 'div')}${t('body', s.label, 'stat-label')}${t('body', s.body, 'body')}</div>`,
  compare: (s, ctx) => `${t('headline', s.headline, 'h', 'h2')}${figure(s.image, ctx)}<div class="compare">${[['left', s.left], ['right', s.right]].map(([k, side]) =>
    `<div class="side side-${k}">${t('caption', side.label, 'side-label')}<ul>${side.items.map((i) => `<li>${t('body', i, 'item', 'span')}</li>`).join('')}</ul></div>`).join('')}</div>`,
  'myth-fact': (s, ctx) => `${figure(s.image, ctx)}<div class="myth">${t('caption', 'Myth', 'label')}${t('body', s.myth, 'myth-text')}</div><div class="fact">${t('caption', 'Fact', 'label')}${t('headline', s.fact, 'h', 'h2')}${t('body', s.body, 'body')}</div>`,
  cta: (s, ctx) => `${figure(s.image, ctx)}<div class="stack">${t('headline', s.headline, 'h', 'h2')}${t('body', s.body, 'body')}</div>${t('body', s.action, 'action')}`,
};

function chrome(ctx, i, n, { story = false } = {}) {
  const { brand } = ctx;
  const style = brand.footer?.style || 'handle';
  const logo = style === 'logo' && brand.logo ? `<img class="logo" src="${url(path.resolve(path.dirname(ctx.brandFile), brand.logo))}" alt="">` : '';
  const left = style === 'minimal' ? '' : `${logo}${t('caption', brand.handle, 'handle', 'span')}`;
  const counter = `${String(i).padStart(2, '0')}/${String(n).padStart(2, '0')}`;
  const right = story
    ? `<span class="t cue" data-role="caption">New post ${ARROW}</span>`
    : i === 1
      ? `<span class="t cue" data-role="caption">Swipe ${ARROW}</span>`
      : `<span class="t counter" data-role="caption">${counter}</span>`;
  return {
    top: `<header class="top chrome">${t('caption', brand.name, 'brand', 'span')}</header>`,
    foot: `<footer class="foot chrome"><div class="foot-left">${left}</div>${right}</footer>`,
  };
}

function slideHtml(s, i, n, ctx) {
  const { top, foot } = chrome(ctx, i, n);
  const full = s.image?.layout === 'full' ? ' has-bg' : '';
  const inset = s.image && s.image.layout !== 'full' ? ' has-figure' : '';
  const last = i === n ? ' is-last' : '';
  return `<section class="slide slide--${s.type}${full}${inset}${last}" id="s${i}" data-index="${i}" data-type="${s.type}">
${background(s.image, ctx)}<div class="frame">${top}<main class="main">${LAYOUTS[s.type](s, ctx)}</main>${t('caption', s.source ? `Source: ${s.source}` : '', 'source')}${foot}</div></section>`;
}

function storyHtml(ctx) {
  const cover = ctx.carousel.slides[0];
  const { top, foot } = chrome(ctx, 1, 1, { story: true });
  const full = cover.image?.layout === 'full' ? ' has-bg' : '';
  return `<section class="slide story slide--cover${full}" id="story" data-type="story">
${background(cover.image, ctx)}<div class="frame">${top}<main class="main">${LAYOUTS.cover(cover, ctx)}</main>${foot}</div></section>`;
}

function brandStyle(ctx) {
  const { brand, rules } = ctx;
  const map = { paper: '--paper', ink: '--ink', accent: '--accent', accentInk: '--accent-ink', muted: '--muted' };
  const vars = Object.entries(brand.colors || {}).map(([k, v]) => `${map[k]}:${v};`);
  const f = brand.fonts || {};
  if (f.display) vars.push(`--font-display:"${f.display}";`);
  if (f.text) vars.push(`--font-text:"${f.text}";`);
  if (f.mono) vars.push(`--font-mono:"${f.mono}";`);
  vars.push(`--safe:${rules.safeZonePx}px;--story-top:${rules.storySafeTopPx}px;--story-bottom:${rules.storySafeBottomPx}px;`);
  return `<style>:root{${vars.join('')}}</style>`;
}

export function buildHtml(ctx) {
  const { carousel, theme, brand } = ctx;
  const n = carousel.slides.length;
  const fontLinks = (brand.fonts?.imports || []).map((imp) => `<link rel="stylesheet" href="${url(require.resolve(imp))}">`).join('');
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>${esc(carousel.title || carousel.slug)}</title>
<link rel="stylesheet" href="${url(path.join(ROOT, 'themes', 'base.css'))}">
<link rel="stylesheet" href="${url(path.join(ROOT, 'themes', `${theme}.css`))}">
${fontLinks}${brandStyle(ctx)}
</head><body class="theme-${theme} structure-${carousel.structure}">
${carousel.slides.map((s, i) => slideHtml(s, i + 1, n, ctx)).join('\n')}
${storyHtml(ctx)}
</body></html>`;
}

// ---------- alt text and caption ----------

function slideWords(s) {
  const parts = {
    cover: [s.headline, s.sub],
    point: [s.number, s.headline, s.body],
    list: [s.headline, ...(s.items || [])],
    steps: [s.headline, ...(s.steps || []).map((st, i) => `${i + 1}. ${st.title}${st.detail ? `: ${st.detail}` : ''}`)],
    quote: [s.quote && `"${s.quote}"`, s.author, s.role],
    stat: [s.value && `${s.value} ${s.label}`, s.body],
    compare: [s.headline, s.left && `${s.left.label}: ${s.left.items.join('; ')}`, s.right && `${s.right.label}: ${s.right.items.join('; ')}`],
    'myth-fact': [s.myth && `Myth: ${s.myth}`, s.fact && `Fact: ${s.fact}`, s.body],
    cta: [s.headline, s.body, s.action],
  }[s.type];
  return parts.filter(Boolean).map(plain).map((p) => /[.!?:"]$/.test(p) ? p : `${p}.`).join(' ');
}

export function slideAlt(s, i, n) {
  if (s.alt) return s.alt;
  const img = s.image ? ` Image: ${s.image.alt}` : '';
  return `Slide ${i} of ${n}. ${slideWords(s)}${img}`;
}

export function captionMd(ctx) {
  const { carousel, brand } = ctx;
  const n = carousel.slides.length;
  const lines = [
    `# ${carousel.title || carousel.slug}`,
    '',
    `Draft for ${brand.name} (${brand.handle}). Not posted: a human approves before anything is scheduled.`,
    '',
    '## Caption',
    '',
    carousel.caption || '[WRITE: caption, its own hook plus context, then one call to action]',
    '',
  ];
  if (carousel.hashtags?.length) lines.push(carousel.hashtags.join(' '), '');
  lines.push('## Alt text', '');
  carousel.slides.forEach((s, i) => lines.push(`- slide-${String(i + 1).padStart(2, '0')}.png: ${slideAlt(s, i + 1, n)}`));
  lines.push(`- story.png: Story cover. ${slideWords(carousel.slides[0])}${carousel.slides[0].image ? ` Image: ${carousel.slides[0].image.alt}` : ''}`, '');
  if (carousel.sources?.length) {
    lines.push('## Sources', '', '| Fact | Source |', '|---|---|');
    carousel.sources.forEach((f) => lines.push(`| ${f.fact} | ${f.source} |`));
    lines.push('');
  }
  return lines.join('\n');
}
