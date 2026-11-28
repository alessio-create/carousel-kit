// npm run render <carousel.json> [-- --theme pop]
// Writes out/<slug>/: slide-NN.png, carousel.pdf, story.png, cover-thumb.png,
// contact-sheet.png, caption.md and the carousel.html they were rendered from.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import { load, buildHtml, captionMd } from './build.js';

export async function openPage(browser, htmlFile) {
  const page = await browser.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 });
  await page.goto(pathToFileURL(htmlFile).href, { waitUntil: 'load' });
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all([...document.images].map((i) => i.decode().catch(() => {})));
  });
  return page;
}

// <file> [--theme name] [--out dir] [--draft]
export function cliArgs(args) {
  const value = (flag) => (args.includes(flag) ? args[args.indexOf(flag) + 1] : undefined);
  const file = args.find((a, i) => !a.startsWith('--') && !['--theme', '--out'].includes(args[i - 1]));
  return { file, theme: value('--theme'), out: value('--out'), draft: args.includes('--draft') };
}

const dataUrl = (file) => `data:image/png;base64,${fs.readFileSync(file).toString('base64')}`;

async function imagePage(browser, html, file, size) {
  const page = await browser.newPage({ viewport: size, deviceScaleFactor: 1 });
  await page.setContent(html, { waitUntil: 'load' });
  await page.screenshot({ path: file, fullPage: true });
  await page.close();
}

export async function render(file, opts = {}) {
  const ctx = load(file, opts);
  const { outDir, carousel, rules } = ctx;
  fs.mkdirSync(outDir, { recursive: true });
  for (const f of fs.readdirSync(outDir)) if (/^slide-\d+\.png$/.test(f)) fs.rmSync(path.join(outDir, f));

  const htmlFile = path.join(outDir, 'carousel.html');
  fs.writeFileSync(htmlFile, buildHtml(ctx));

  const browser = await chromium.launch();
  try {
    const page = await openPage(browser, htmlFile);
    const files = [];
    for (let i = 1; i <= carousel.slides.length; i++) {
      const out = path.join(outDir, `slide-${String(i).padStart(2, '0')}.png`);
      await page.locator(`#s${i}`).screenshot({ path: out });
      files.push(out);
    }
    await page.locator('#story').screenshot({ path: path.join(outDir, 'story.png') });
    await page.pdf({ path: path.join(outDir, 'carousel.pdf'), width: '1080px', height: '1350px', printBackground: true, preferCSSPageSize: true });
    await page.close();

    // The cover at profile-grid size, for the thumb test by eye.
    const w = rules.thumbWidthPx;
    await imagePage(browser, `<body style="margin:0"><img src="${dataUrl(files[0])}" style="width:${w}px;display:block"></body>`,
      path.join(outDir, 'cover-thumb.png'), { width: w, height: Math.round(w * 1.25) });

    // Contact sheet: every slide in order, at 300px wide, numbered.
    const cols = Math.min(4, files.length);
    const cells = files.map((f, i) => `<figure><img src="${dataUrl(f)}"><figcaption>${i + 1}</figcaption></figure>`).join('');
    await imagePage(browser, `<body style="margin:0;background:#1b1b1d;font:500 18px monospace;color:#bbb">
<div style="display:grid;grid-template-columns:repeat(${cols},300px);gap:24px;padding:32px">${cells}</div>
<style>figure{margin:0}img{width:300px;height:375px;display:block}figcaption{padding-top:8px}</style></body>`,
      path.join(outDir, 'contact-sheet.png'), { width: cols * 300 + (cols - 1) * 24 + 64, height: 400 });

    fs.writeFileSync(path.join(outDir, 'caption.md'), captionMd(ctx));
  } finally {
    await browser.close();
  }
  return ctx;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { file, theme, out } = cliArgs(process.argv.slice(2));
  if (!file) {
    console.error('Usage: npm run render <carousel.json> [-- --theme cream-ink|editorial|pop] [-- --out <dir>]');
    process.exit(2);
  }
  try {
    const ctx = await render(file, { theme, out });
    const rel = path.relative(process.cwd(), ctx.outDir);
    console.log(`Rendered ${ctx.carousel.slides.length} slides with theme ${ctx.theme} to ${rel}${path.sep}`);
    console.log('  slide-NN.png  carousel.pdf  story.png  cover-thumb.png  contact-sheet.png  caption.md');
    const flags = [theme && `--theme ${theme}`, out && `--out ${out}`].filter(Boolean).join(' ');
    console.log(`Next: npm run check ${file}${flags ? ` -- ${flags}` : ''}`);
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}
