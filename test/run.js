// npm test: the demos must pass every check, and a broken carousel must fail
// each check it was built to fail. A guard you never saw fail is not a guard.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { render } from '../src/render.js';
import { check } from '../src/check.js';

let failed = 0;
const assert = (ok, msg) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}`); if (!ok) failed++; };

for (const f of ['examples/home-pour-over.json', 'examples/roast-date.json']) {
  await render(f);
  const r = await check(f);
  assert(r.errors.length === 0, `${f} passes${r.errors.length ? `:\n  ${r.errors.join('\n  ')}` : ''}`);
}

const broken = 'test/fixtures/broken.json';
const ctx = await render(broken);
fs.copyFileSync(path.join(ctx.outDir, 'story.png'), path.join(ctx.outDir, 'slide-02.png')); // wrong size on purpose
// Layout faults no carousel file can cause with the shipped themes, but a custom theme can:
// the check measures carousel.html, so edit it the way a bad theme would.
const html = path.join(ctx.outDir, 'carousel.html');
fs.writeFileSync(html, fs.readFileSync(html, 'utf8').replace('</head>', '<style>#s1 .sub { margin-top: -150px; } #s5 .frame { inset: 30px; }</style></head>'));
const { errors } = await check(broken);
const expected = {
  'wrong PNG size': /slide-02\.png is 1080x1920, expected 1080x1350/,
  'font fallback': /system fallback font/,
  'text wider than its box': /slide 02 point: text is wider than its box/,
  'text clipped (overflow)': /slide 04 list: text is clipped by its container/,
  'words per slide': /slide 04 list: \d+ words, the limit is 40/,
  'contrast on a flat colour': /slide 05 cta: contrast [\d.]+:1, needs 4\.5:1 at feed size: "White on yellow/,
  'contrast over a photo': /slide 01 cover: contrast [\d.]+:1, needs [\d.]+:1 at feed size/,
  'minimum text size': /below the body minimum of 44px/,
  'cover thumb test': /cover thumb test: headline cap height [\d.]+px at 100px wide/,
  'promised count delivered': /exact-list: the cover promises 5, the slides deliver 1/,
  '[TO VERIFY] marker': /unverified fact left in/,
  'texts overlap': /slide 01 cover: texts overlap: "5 mistakes on a pale photo" and "White text/,
  'safe zone': /slide 05 cta: text is \d+px outside the safe zone/,
};
for (const [name, re] of Object.entries(expected)) assert(errors.some((e) => re.test(e)), `broken carousel fails: ${name}`);

const draft = await check(broken, { draft: true });
assert(!draft.errors.some((e) => /unverified fact/.test(e)) && draft.warnings.some((w) => /unverified fact/.test(w)), '--draft turns [TO VERIFY] into a warning');

// An image without alt text is refused before anything renders.
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'carousel-kit-'));
const noAlt = JSON.parse(fs.readFileSync(broken, 'utf8'));
noAlt.brand = path.resolve('test/fixtures/brand.json');
delete noAlt.slides[0].image.alt;
fs.writeFileSync(path.join(tmp, 'no-alt.json'), JSON.stringify(noAlt));
const r = await check(path.join(tmp, 'no-alt.json'));
assert(r.errors.some((e) => /required property 'alt'/.test(e)), 'missing alt text is refused');
fs.rmSync(tmp, { recursive: true, force: true });

if (failed) {
  console.log(`\nAll errors from the broken carousel:\n  ${errors.join('\n  ')}`);
  console.log(`\n${failed} test(s) failed`);
  process.exit(1);
}
console.log('\nAll tests passed');
