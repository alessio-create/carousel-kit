// npm run check <carousel.json> [-- --draft] [-- --theme pop]
// Checks the rendered files in out/<slug>/ and measures every text in the page.
// Exit code 1 with a list of problems, 0 when everything passes.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import { load, ROOT } from './build.js';
import { openPage, cliArgs } from './render.js';

const FEED_WIDTH = 360; // a phone feed shows the 1080px slide at about a third of its size

const pad = (i) => String(i).padStart(2, '0');

function pngSize(file) {
  const b = fs.readFileSync(file);
  if (b.toString('ascii', 1, 4) !== 'PNG') return null;
  return [b.readUInt32BE(16), b.readUInt32BE(20)];
}

function pdfPages(file) {
  const s = fs.readFileSync(file).toString('latin1');
  const pages = (s.match(/\/Type\s*\/Page(?![A-Za-z])/g) || []).length;
  const boxes = [...s.matchAll(/\/MediaBox\s*\[\s*([-\d.\s]+)\]/g)].map((m) => m[1].trim().split(/\s+/).map(Number));
  return { pages, boxes };
}

function strings(v, at = '', out = []) {
  if (typeof v === 'string') out.push([at, v]);
  else if (Array.isArray(v)) v.forEach((x, i) => strings(x, `${at}[${i}]`, out));
  else if (v && typeof v === 'object') Object.entries(v).forEach(([k, x]) => strings(x, at ? `${at}.${k}` : k, out));
  return out;
}

// ---------- checks on the carousel file ----------

function fileChecks(ctx, { draft }, err, warn) {
  const { carousel } = ctx;
  for (const [at, s] of strings(carousel)) {
    if (/\[TO VERIFY/i.test(s)) (draft ? warn : err)(`${at}: unverified fact left in: "${s.slice(0, 70)}"`);
    if (/\[WRITE/i.test(s)) err(`${at}: placeholder copy left in: "${s.slice(0, 70)}"`);
  }
  carousel.slides.forEach((s, i) => {
    if (s.image && !(s.image.alt || '').trim()) err(`slide ${pad(i + 1)}: image ${s.image.src} has no alt text`);
  });
  if (!carousel.caption) err('caption is missing: write the post caption in the carousel file');
  if (carousel.structure === 'exact-list') {
    const promised = (carousel.slides[0].headline.match(/\b(\d+)\b/) || [])[1];
    const points = carousel.slides.filter((s) => s.type === 'point').length;
    const listed = carousel.slides.reduce((n, s) => n + (s.items?.length || 0) + (s.steps?.length || 0), 0);
    const delivered = points || listed;
    if (!promised) err('exact-list: the cover must state the exact count');
    else if (Number(promised) !== delivered) err(`exact-list: the cover promises ${promised}, the slides deliver ${delivered}`);
  }
}

// ---------- checks on the rendered files ----------

function outputChecks(ctx, err, ok) {
  const { outDir, carousel, carouselFile, brandFile, theme } = ctx;
  const n = carousel.slides.length;
  const html = path.join(outDir, 'carousel.html');
  if (!fs.existsSync(html)) {
    err(`not rendered yet: run npm run render ${path.relative(process.cwd(), carouselFile)}`);
    return false;
  }
  const inputs = [carouselFile, brandFile, path.join(ROOT, 'themes', 'base.css'), path.join(ROOT, 'themes', `${theme}.css`)];
  const newest = inputs.reduce((a, f) => Math.max(a, fs.statSync(f).mtimeMs), 0);
  if (newest > fs.statSync(html).mtimeMs) err('the render is older than the carousel, brand or theme files: run render again');

  let bad = 0;
  for (let i = 1; i <= n; i++) {
    const f = path.join(outDir, `slide-${pad(i)}.png`);
    if (!fs.existsSync(f)) { err(`slide-${pad(i)}.png is missing`); bad++; continue; }
    const size = pngSize(f);
    if (!size || size[0] !== 1080 || size[1] !== 1350) { err(`slide-${pad(i)}.png is ${size ? size.join('x') : 'not a PNG'}, expected 1080x1350`); bad++; }
  }
  const extra = fs.readdirSync(outDir).filter((f) => /^slide-\d+\.png$/.test(f) && Number(f.slice(6, -4)) > n);
  if (extra.length) err(`extra slide files from an older render: ${extra.join(', ')}`);
  const story = path.join(outDir, 'story.png');
  const ss = fs.existsSync(story) && pngSize(story);
  if (!ss || ss[0] !== 1080 || ss[1] !== 1920) { err(`story.png is ${ss ? ss.join('x') : 'missing'}, expected 1080x1920`); bad++; }
  const pdf = path.join(outDir, 'carousel.pdf');
  if (!fs.existsSync(pdf)) { err('carousel.pdf is missing'); bad++; } else {
    const { pages, boxes } = pdfPages(pdf);
    if (pages !== n) { err(`carousel.pdf has ${pages} pages, the carousel has ${n} slides`); bad++; }
    const off = boxes.filter((b) => Math.abs(b[2] - b[0] - 810) > 1 || Math.abs(b[3] - b[1] - 1012.5) > 1);
    if (off.length) { err(`carousel.pdf has ${off.length} page(s) not at 1080x1350px (810x1012.5pt): ${off[0].join(' ')}`); bad++; }
  }
  for (const f of ['contact-sheet.png', 'cover-thumb.png', 'caption.md']) if (!fs.existsSync(path.join(outDir, f))) { err(`${f} is missing`); bad++; }
  if (fs.existsSync(path.join(outDir, 'caption.md'))) {
    const alts = fs.readFileSync(path.join(outDir, 'caption.md'), 'utf8').split('\n').filter((l) => /^- (slide-\d+|story)\.png: \S/.test(l)).length;
    if (alts !== n + 1) { err(`caption.md has ${alts} alt texts, expected ${n + 1} (every slide and the story)`); bad++; }
  }
  if (!bad) ok(`files: ${n} PNG at 1080x1350, story 1080x1920, PDF ${n} pages at 1080x1350, contact sheet, cover thumb, caption with ${n + 1} alt texts`);
  return true;
}

// ---------- checks in the page ----------

// Runs in the browser. png is a full-page screenshot taken with all text hidden,
// so each pixel behind a letter is the real background: colour, panel or photo.
async function measure({ rules, png, feedScale }) {
  const img = await createImageBitmap(await (await fetch(`data:image/png;base64,${png}`)).blob());
  const cv = document.createElement('canvas');
  cv.width = img.width; cv.height = img.height;
  const c2 = cv.getContext('2d', { willReadFrequently: true });
  c2.drawImage(img, 0, 0);
  const px = c2.getImageData(0, 0, img.width, img.height).data;
  const W = img.width, H = img.height;

  const lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  const lum = (r, g, b) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  const parse = (s) => { const m = s.match(/[\d.]+/g).map(Number); return [m[0], m[1], m[2], m.length > 3 ? m[3] : 1]; };
  const words = (s) => (s.match(/\S+/g) || []).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
  const measureCanvas = document.createElement('canvas').getContext('2d');

  const result = [];
  for (const slide of document.querySelectorAll('.slide')) {
    const story = slide.classList.contains('story');
    const sr = slide.getBoundingClientRect();
    const oy = window.scrollY, ox = window.scrollX;
    const safe = {
      left: sr.left + rules.safeZonePx, right: sr.right - rules.safeZonePx,
      top: sr.top + (story ? rules.storySafeTopPx : rules.safeZonePx),
      bottom: sr.bottom - (story ? rules.storySafeBottomPx : rules.safeZonePx),
    };
    const issues = [];
    const boxes = [];
    let count = 0, minContrast = Infinity, minFont = Infinity;
    for (const el of slide.querySelectorAll('.t')) {
      const cs = getComputedStyle(el);
      if (!el.getClientRects().length || cs.visibility === 'hidden') continue;
      const label = `"${el.textContent.trim().replace(/\s+/g, ' ').slice(0, 48)}"`;
      if (!el.closest('.chrome')) count += words(el.textContent);
      const er = el.getBoundingClientRect();
      // tight display leading lets glyphs poke out of the line box a little: allow a third of the size
      const slack = Math.max(2, 0.33 * parseFloat(cs.fontSize));
      if (cs.display !== 'inline' && (el.scrollWidth > el.clientWidth + 2 || el.scrollHeight > el.clientHeight + slack)) {
        issues.push(`text overflows its box: ${label}`);
      }
      const min = { headline: rules.minHeadlinePx, body: rules.minBodyPx, caption: rules.minCaptionPx }[el.dataset.role];
      let union = null, sizeFlag = false, clipFlag = '', edgeFlag = false, safeFlag = 0, wideFlag = false;
      let worst = Infinity, need = 0;
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      for (let tn = walker.nextNode(); tn; tn = walker.nextNode()) {
        if (!tn.textContent.trim()) continue;
        const pe = tn.parentElement;
        const pcs = getComputedStyle(pe);
        const size = parseFloat(pcs.fontSize);
        const weight = parseInt(pcs.fontWeight, 10);
        minFont = Math.min(minFont, size);
        if (size < min) sizeFlag = size;
        const shown = size * feedScale;
        const req = shown >= 24 || (shown >= 18.66 && weight >= 700) ? 3 : 4.5;
        const [fr, fg, fb, fa] = parse(pcs.color);
        // Range rects are the font's content area, taller than the letters with tight leading.
        // Trim each one to the ink of this string: baseline minus its ascent, plus its descent.
        measureCanvas.font = `${pcs.fontStyle} ${pcs.fontWeight} ${pcs.fontSize} ${pcs.fontFamily}`;
        const m = measureCanvas.measureText(tn.textContent.trim());
        const range = document.createRange();
        range.selectNodeContents(tn);
        const ratios = [];
        for (const cr of range.getClientRects()) {
          if (cr.width < 1 || cr.height < 1) continue;
          const base = cr.top + m.fontBoundingBoxAscent;
          const r = { left: cr.left, right: cr.right, top: base - m.actualBoundingBoxAscent, bottom: base + m.actualBoundingBoxDescent };
          union = union ? { left: Math.min(union.left, r.left), top: Math.min(union.top, r.top), right: Math.max(union.right, r.right), bottom: Math.max(union.bottom, r.bottom) } : { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
          if (r.left < sr.left - 0.5 || r.right > sr.right + 0.5 || r.top < sr.top - 0.5 || r.bottom > sr.bottom + 0.5) edgeFlag = true;
          safeFlag = Math.max(safeFlag, safe.left - r.left, r.right - safe.right, safe.top - r.top, r.bottom - safe.bottom);
          if (er.width && (r.right > er.right + 2 || r.left < er.left - 2)) wideFlag = true;
          for (let a = pe; a && a !== slide; a = a.parentElement) {
            const acs = getComputedStyle(a);
            if (acs.overflowX === 'visible' && acs.overflowY === 'visible') continue;
            const ar = a.getBoundingClientRect();
            if (r.bottom > ar.bottom + 1 || r.top < ar.top - 1 || r.right > ar.right + 1 || r.left < ar.left - 1) clipFlag = a.className || a.tagName.toLowerCase();
          }
          // sample the background behind this line every 2px
          const x0 = Math.max(0, Math.floor(r.left + ox)), x1 = Math.min(W - 1, Math.ceil(r.right + ox));
          const y0 = Math.max(0, Math.floor(r.top + oy)), y1 = Math.min(H - 1, Math.ceil(r.bottom + oy));
          for (let y = y0; y <= y1; y += 2) for (let x = x0; x <= x1; x += 2) {
            const k = (y * W + x) * 4;
            const br = px[k], bg = px[k + 1], bb = px[k + 2];
            const L1 = lum(fr * fa + br * (1 - fa), fg * fa + bg * (1 - fa), fb * fa + bb * (1 - fa));
            const L2 = lum(br, bg, bb);
            ratios.push((Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05));
          }
        }
        if (ratios.length) {
          ratios.sort((a, b) => a - b);
          const r = ratios[Math.floor(ratios.length * 0.01)]; // ignore the worst 1%: anti-aliasing at shape edges
          if (r / req < worst / (need || 1)) { worst = r; need = req; }
          minContrast = Math.min(minContrast, r);
        }
      }
      if (sizeFlag) issues.push(`text is ${sizeFlag}px, below the ${el.dataset.role} minimum of ${min}px: ${label}`);
      if (edgeFlag) issues.push(`text is cut off by the canvas edge: ${label}`);
      else if (safeFlag > 0.5) issues.push(`text is ${Math.ceil(safeFlag)}px outside the safe zone: ${label}`);
      if (clipFlag) issues.push(`text is clipped by its container (.${clipFlag.split(' ')[0]}): ${label}`);
      if (wideFlag) issues.push(`text is wider than its box: ${label}`);
      if (worst < need) issues.push(`contrast ${worst.toFixed(2)}:1, needs ${need}:1 at feed size: ${label}`);
      if (union) boxes.push({ label, r: union });
    }
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i].r, b = boxes[j].r;
      const w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
      const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      if (w > 4 && h > 4) issues.push(`texts overlap: ${boxes[i].label} and ${boxes[j].label}`);
    }
    if (!story && count > rules.maxWordsPerSlide) issues.push(`${count} words, the limit is ${rules.maxWordsPerSlide}`);

    let thumb = null;
    if (slide.id === 's1') {
      const h = slide.querySelector('.t[data-role="headline"]');
      if (h) {
        const hs = getComputedStyle(h);
        measureCanvas.font = `${hs.fontStyle} ${hs.fontWeight} 200px ${hs.fontFamily}`;
        const cap = measureCanvas.measureText('H').actualBoundingBoxAscent / 200;
        thumb = parseFloat(hs.fontSize) * cap * rules.thumbWidthPx / 1080;
      }
    }
    result.push({ id: slide.id, type: slide.dataset.type, story, words: count, minContrast, minFont, issues, thumb });
  }
  return result;
}

async function fontChecks(page) {
  await page.evaluate(() => document.querySelectorAll('.slide').forEach((s) =>
    s.querySelectorAll('.t').forEach((t) => [t, ...t.querySelectorAll('*')].forEach((e) =>
      e.setAttribute('data-ck', `${s.id === 'story' ? 'story' : `slide ${s.id.slice(1).padStart(2, '0')}`}|${t.textContent.trim().slice(0, 40)}`)))));
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('DOM.enable');
  await cdp.send('CSS.enable');
  const { root } = await cdp.send('DOM.getDocument', { depth: -1 });
  const { nodeIds } = await cdp.send('DOM.querySelectorAll', { nodeId: root.nodeId, selector: '[data-ck]' });
  const used = new Set();
  const fallbacks = [];
  for (const nodeId of nodeIds) {
    const { fonts } = await cdp.send('CSS.getPlatformFontsForNode', { nodeId });
    const { attributes } = await cdp.send('DOM.getAttributes', { nodeId });
    const where = attributes[attributes.indexOf('data-ck') + 1];
    for (const f of fonts) {
      if (f.isCustomFont) used.add(f.familyName);
      else fallbacks.push(`${where.split('|')[0]}: "${where.split('|')[1]}" has ${f.glyphCount} glyph(s) in ${f.familyName}, a system fallback font`);
    }
  }
  await cdp.detach();
  return { used: [...used].sort(), fallbacks };
}

export async function check(file, { draft = false, theme, out } = {}) {
  const errors = [], warnings = [], lines = [];
  const err = (m) => { errors.push(m); lines.push(`FAIL ${m}`); };
  const warn = (m) => { warnings.push(m); lines.push(`warn ${m}`); };
  const ok = (m) => lines.push(`ok   ${m}`);
  let ctx;
  try {
    ctx = load(file, { theme, out });
  } catch (e) {
    err(e.message);
    return { errors, warnings, lines };
  }
  fileChecks(ctx, { draft }, err, warn);
  if (!outputChecks(ctx, err, ok)) return { errors, warnings, lines, ctx };

  const browser = await chromium.launch();
  try {
    const page = await openPage(browser, path.join(ctx.outDir, 'carousel.html'));
    const { used, fallbacks } = await fontChecks(page);
    fallbacks.forEach(err);
    if (!fallbacks.length) ok(`fonts: ${used.join(', ')} loaded, no fallback glyphs`);

    const hide = await page.addStyleTag({ content: '.t, .t * { color: transparent !important; text-shadow: none !important; }' });
    const png = (await page.screenshot({ fullPage: true })).toString('base64');
    await hide.evaluate((e) => e.remove());
    const slides = await page.evaluate(measure, { rules: ctx.rules, png, feedScale: FEED_WIDTH / 1080 });
    for (const s of slides) {
      const name = s.story ? 'story' : `slide ${s.id.slice(1).padStart(2, '0')} ${s.type}`;
      if (s.issues.length) s.issues.forEach((m) => err(`${name}: ${m}`));
      else ok(`${name}: ${s.story ? '' : `${s.words} words, `}smallest text ${s.minFont}px, lowest contrast ${s.minContrast.toFixed(2)}:1`);
      if (s.thumb !== null) {
        const t = `cover thumb test: headline cap height ${s.thumb.toFixed(1)}px at ${ctx.rules.thumbWidthPx}px wide (min ${ctx.rules.thumbMinCapPx}px)`;
        if (s.thumb < ctx.rules.thumbMinCapPx) err(`${t}: make the cover headline bigger or shorter`); else ok(t);
      }
    }
  } finally {
    await browser.close();
  }
  const status = errors.length ? `FAIL: ${errors.length} error(s), ${warnings.length} warning(s)` : `PASS: 0 errors, ${warnings.length} warning(s)`;
  fs.writeFileSync(path.join(ctx.outDir, 'checks.md'), `# Checks: ${ctx.carousel.slug} (${ctx.theme})\n\n${status}\n\n${lines.map((l) => `- ${l}`).join('\n')}\n`);
  return { errors, warnings, lines, ctx };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { file, ...opts } = cliArgs(process.argv.slice(2));
  if (!file) {
    console.error('Usage: npm run check <carousel.json> [-- --draft] [-- --theme <name>] [-- --out <dir>]');
    process.exit(2);
  }
  const { errors, warnings, lines } = await check(file, opts);
  console.log(`Checking ${file}`);
  lines.forEach((l) => console.log(`  ${l}`));
  console.log(errors.length ? `\nFAIL: ${errors.length} error(s), ${warnings.length} warning(s)` : `\nPASS: 0 errors, ${warnings.length} warning(s)`);
  process.exit(errors.length ? 1 : 0);
}
