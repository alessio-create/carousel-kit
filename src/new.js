// npm run new <structure> [slug] [-- --brand path/to/brand.json]
// Copies a ready sequence from structures/ into carousels/<slug>.json.
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './build.js';

const structures = fs.readdirSync(path.join(ROOT, 'structures')).map((f) => f.replace('.json', ''));
const args = process.argv.slice(2);
const brandAt = args.indexOf('--brand');
const brand = path.resolve(brandAt >= 0 ? args[brandAt + 1] : path.join(ROOT, 'examples', 'fieldnote', 'brand.json'));
const [structure, slugArg] = args.filter((a, i) => !a.startsWith('--') && (brandAt < 0 || i !== brandAt + 1));

if (!structures.includes(structure)) {
  console.error(`Usage: npm run new <structure> [slug] [-- --brand path/to/brand.json]\nStructures: ${structures.join(', ')}`);
  process.exit(2);
}
const slug = slugArg || `${structure}-${new Date().toISOString().slice(0, 10)}`;
if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) {
  console.error(`Slug must be lowercase words joined by hyphens: ${slug}`);
  process.exit(2);
}
const dir = path.join(process.cwd(), 'carousels');
const file = path.join(dir, `${slug}.json`);
if (fs.existsSync(file)) {
  console.error(`${path.relative(process.cwd(), file)} already exists. Pick another slug.`);
  process.exit(1);
}
const seq = JSON.parse(fs.readFileSync(path.join(ROOT, 'structures', `${structure}.json`), 'utf8'));
const rel = (p) => path.relative(dir, p).split(path.sep).join('/');
const carousel = {
  $schema: rel(path.join(ROOT, 'schema', 'carousel.schema.json')),
  slug,
  title: '[WRITE: working title]',
  brand: rel(brand),
  ...seq,
};
fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(file, `${JSON.stringify(carousel, null, 2)}\n`);
console.log(`Created ${path.relative(process.cwd(), file)} (${structure}, ${seq.slides.length} slides, theme ${seq.theme})`);
console.log(`Replace every [WRITE: ...]. Facts you cannot source stay [TO VERIFY: ...] and block the check until verified.`);
console.log(`Then: npm run render ${path.relative(process.cwd(), file).split(path.sep).join('/')}`);
