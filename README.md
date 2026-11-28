<img src="docs/media/banner.svg" width="100%" alt="Carousel Kit: Instagram and LinkedIn carousels, rendered and checked. PNG plus LinkedIn PDF, 3 themes, 5 structures, MIT.">

<img src="docs/media/themes.png" width="100%" alt="Three carousel covers for a fictional coffee roaster, one per theme: cream-ink with a cobalt rule and a pour-over illustration, editorial with a large serif headline, pop with heavy black type on an orange field.">

# Carousel Kit

**HTML/CSS carousel templates rendered to PNG and PDF with Playwright, checked before they ship, plus a Claude Code skill that goes from a topic to export-ready slides.**

You write one JSON file per carousel. The kit renders the Instagram slides, the same carousel as a PDF for a LinkedIn document post, and a story cover. Then it measures every piece of text in the page: fonts really loaded, nothing overflowing or clipped, text big enough for a phone, contrast against the actual pixels behind each letter, words per slide, safe zones, alt text, and leftover `[TO VERIFY]` markers. If anything fails, you get a list.

I run a carousel engine for several Instagram and LinkedIn pages. These are the templates and checks that held up, rewritten from scratch for any brand.

## What you get

| Command | Does |
|---|---|
| `npm run new <structure> [slug]` | scaffolds `carousels/<slug>.json` from one of five ready sequences |
| `npm run render <file>` | PNG slides, PDF, story cover, cover thumbnail, contact sheet, caption with alt text |
| `npm run check <file>` | every check below; exit code 1 with a list when something fails |
| `npm test` | renders the demos (must pass) and a broken carousel (must fail each check) |
| `/carousel` | Claude Code skill: topic, text or URL to approved copy, rendered, checked, approved, exported |

Three themes, nine slide types, five carousel structures, one brand file per brand. No framework: plain HTML and CSS with design tokens, Node, Playwright, fonts self-hosted with `@fontsource`.

## Samples

Both demo carousels belong to a fictional brand, Fieldnote Coffee Roasters (`@fieldnote.example`). The brand, its recipe and its numbers are made up for the demo.

**Walkthrough, theme `cream-ink`** ([examples/home-pour-over.json](examples/home-pour-over.json))

<img src="docs/media/home-pour-over-contact-sheet.png" width="100%" alt="Contact sheet of 8 slides on cream paper: a cover with a pour-over illustration, a cobalt 1:16 ratio slide, a 4-step overview, four numbered step slides with large cobalt numbers, and a dark closing slide with a cobalt Save this recipe button.">

**Opinion, theme `editorial`** ([examples/roast-date.json](examples/roast-date.json))

<img src="docs/media/roast-date-contact-sheet.png" width="100%" alt="Contact sheet of 7 black and white slides with serif headlines: a cover saying ignore the best-before date, a myth and fact slide, a two-column comparison, a large 7 days stat, a list of brew windows, a slide on what we are not saying, and a black closing slide.">

| | | | |
|---|---|---|---|
| <img src="docs/media/cream-ink-cover.png" alt="cream-ink cover: a framed pour-over illustration, a four-line headline, a short cobalt rule, the subline, handle and a cobalt Swipe cue."> | <img src="docs/media/cream-ink-step.png" alt="cream-ink step slide: a huge cobalt 01, a hairline, then the headline Weigh 15 g and grind medium-fine and one line of body text."> | <img src="docs/media/editorial-myth-fact.png" alt="editorial myth and fact slide: the myth in grey serif italic, a rule, then the fact in a large black serif and a source line."> | <img src="docs/media/pop-cover.png" alt="pop cover: heavy black headline on an orange field, the subline on a black bar, a black Swipe tab in the corner."> |

## Formats

| File | Size | For |
|---|---|---|
| `slide-01.png` ... | 1080x1350 | Instagram portrait carousel |
| `carousel.pdf` | 1080x1350 per page | LinkedIn document post (text stays selectable) |
| `story.png` | 1080x1920 | story cover; nothing important in the top 250px or bottom 400px |
| `cover-thumb.png` | 130px wide | the cover as it appears in a profile grid |
| `contact-sheet.png` | all slides | review at a glance |
| `caption.md` | | caption, hashtags, alt text per slide and story, sources |
| `checks.md` | | written by `check`: one line per check and per slide |

Everything lands in `out/<slug>/`.

## Quick start

Needs Node 20 or newer.
```
git clone https://github.com/alessio-create/carousel-kit
cd carousel-kit
npm install
npx playwright install chromium
npm run render examples/home-pour-over.json
npm run check examples/home-pour-over.json
```
Open `out/home-pour-over/contact-sheet.png`. Try another theme on the same copy:
```
npm run render examples/home-pour-over.json -- --theme pop
npm run check examples/home-pour-over.json -- --theme pop
```
That writes `out/home-pour-over-pop/`. Flags go after `--` so npm passes them through.

Start your own:
```
npm run new walkthrough my-first-carousel -- --brand brands/my-brand/brand.json
```

## The carousel file

JSON, validated against [schema/carousel.schema.json](schema/carousel.schema.json). JSON because Claude edits it precisely, and with the `$schema` line your editor autocompletes fields and flags mistakes while you type. Paths are relative to the file.

```json
{
  "$schema": "../schema/carousel.schema.json",
  "slug": "home-pour-over",
  "brand": "fieldnote/brand.json",
  "theme": "cream-ink",
  "structure": "walkthrough",
  "caption": "This is the recipe we brew at our tasting bar, scaled for one cup at home...",
  "hashtags": ["#pourover", "#filtercoffee"],
  "sources": [{ "fact": "15 g coffee to 240 g water", "source": "house recipe card" }],
  "slides": [
    { "type": "cover", "headline": "The 4-minute pour-over we brew every morning", "sub": "Our tasting-bar recipe, scaled for one cup at home.",
      "image": { "src": "fieldnote/pour-over.svg", "alt": "Illustration of a cone dripper on a mug, on a kitchen scale." } },
    { "type": "stat", "value": "1:16", "label": "Coffee to water, by weight.", "source": "house recipe" },
    { "type": "cta", "headline": "Brew it tomorrow, then adjust once", "action": "Save this recipe" }
  ]
}
```

| Type | Fields |
|---|---|
| `cover` | `headline`, `sub` |
| `point` | `headline`, `body`, `number` (only for real sequences) |
| `list` | `headline`, `items[]` (2 to 6) |
| `steps` | `headline`, `steps[]` of `{title, detail}` (2 to 5) |
| `quote` | `quote`, `author`, `role` |
| `stat` | `value` (up to 8 characters), `label`, `body` |
| `compare` | `headline`, `left` and `right` as `{label, items[]}` |
| `myth-fact` | `myth`, `fact`, `body` |
| `cta` | `headline`, `body`, `action` |

Every slide can also take `image` (`src`, required `alt`, `layout` `inset` or `full`, `credit`), a `source` line shown on the slide, an `alt` that replaces the generated alt text, and `notes` that are never rendered. Wrap words in `_underscores_` for italics. Facts you cannot source yet go in as `[TO VERIFY: what]`; the check refuses them until they are gone.

### The five structures

`npm run new` copies a ready sequence from [structures/](structures/). The names and rules come from the content writer in [Agent Team Kit](https://github.com/alessio-create/agent-team-kit).

| Structure | Use it when | Sequence |
|---|---|---|
| `exact-list` | tools, tips, resources | cover with the exact count, one point per item, cta. The check counts the items. |
| `result-system` | a real result with a method | cover with the result, stat, three steps, the receipt, cta |
| `named-techniques` | several methods on one theme | cover, one named technique per slide, cta |
| `opinion` | a position you can defend | cover, myth and fact, comparison, stat, what we are not saying, cta |
| `walkthrough` | how something is done | finished result, steps overview, one step per slide, cta |

## Themes and your brand

| Theme | Look | Fonts |
|---|---|---|
| `cream-ink` | cream `#F6F2E7`, ink `#0E0F13`, cobalt `#0F5FCC`; a cobalt rule on the cover, huge cobalt step numbers, a cobalt stat slide, an ink closing slide | Space Grotesk, Inter, JetBrains Mono |
| `editorial` | black on white, a masthead between a heavy and a hairline rule, a high-contrast serif, a black closing slide | Instrument Serif, Inter, JetBrains Mono |
| `pop` | one bold colour field, heavy sans, black bars for the subline and swipe cue, a black closing slide | Archivo 500 to 900, JetBrains Mono |

Every theme keeps the same grid: 88px margins inside a 64px safe zone, brand name on top, handle and slide counter at the bottom, a swipe cue on the cover, the call to action on the last slide.

**Add your brand**: copy [examples/fieldnote/brand.json](examples/fieldnote/brand.json) to `brands/<you>/brand.json`.

```json
{
  "$schema": "../../schema/brand.schema.json",
  "name": "Your Studio",
  "handle": "@yourstudio",
  "logo": "logo.svg",
  "footer": { "style": "logo" },
  "colors": { "paper": "#FFFFFF", "ink": "#111111", "accent": "#0B6E4F", "accentInk": "#FFFFFF", "muted": "#4A4A4A" },
  "fonts": { "display": "Fraunces", "imports": ["@fontsource/fraunces/700.css"] },
  "rules": { "minBodyPx": 34, "maxWordsPerSlide": 35 }
}
```
- `colors` override the theme tokens (hex only, so contrast can be computed). `accent` with `accentInk` is the pair used for buttons, stat slides and the `pop` field, so they must contrast with each other. The check tells you if they do not.
- `fonts`: install the `@fontsource` package first (`npm install @fontsource/fraunces`), then list its CSS files in `imports`.
- `footer.style`: `handle`, `logo` (logo plus handle) or `minimal` (counter and swipe cue only).
- `rules`: the check thresholds, below.

**Add a theme**: copy a file in [themes/](themes/), change the tokens at the top and the few rules below them, and set `"theme"` to its file name (also add it to the `theme` enum in the schema). Layout shared by all themes lives in [themes/base.css](themes/base.css). Keep visible text in elements with `class="t"` and a `data-role` of `headline`, `body` or `caption`: that is what the checks measure.

## The checks

`npm run check <file>` reads the files in `out/<slug>/` and the page they were rendered from, and fails with a clear list.

| Check | How |
|---|---|
| Exact sizes | every slide PNG is 1080x1350, the story 1080x1920 (read from the PNG header) |
| PDF | page count equals slide count, every page 1080x1350px |
| Fonts loaded | asks Chromium which font drew each glyph; any system fallback fails, with the text and glyph count |
| Overflow and clipping | text larger than its box, text wider than its box, text cut by a container or by the canvas edge, two texts overlapping, all measured on glyph bounds in the page |
| Minimum text size | headline 64px, body 32px, caption 22px on the 1080px canvas |
| Contrast | WCAG ratio of each text against the real pixels behind it: the page is screenshotted with the text hidden and the background sampled every 2px inside each line, so photos, scrims and panels count. The worst 1% of samples is ignored as anti-aliasing. Text is judged at feed size (360px wide): large text needs 3:1, the rest 4.5:1 |
| Words per slide | 40 at most, chrome (brand, handle, counter) not counted |
| Safe zone | all text at least 64px from every edge; on the story, 250px from the top and 400px from the bottom |
| Alt text | every image has one; `caption.md` has one alt text per slide plus the story |
| Cover thumb test | cap height of the cover headline at profile-grid width (130px) must be at least 9px |
| Promised count | for `exact-list`, the number on the cover equals the items delivered |
| Markers | `[TO VERIFY` fails, or warns with `-- --draft` for a preview; `[WRITE` placeholders always fail |
| Stale render | the render is older than the carousel, brand or theme file |

House defaults, all overridable per brand in `rules`: `minHeadlinePx` 64, `minBodyPx` 32, `minCaptionPx` 22, `maxWordsPerSlide` 40, `safeZonePx` 64, `storySafeTopPx` 250, `storySafeBottomPx` 400, `thumbWidthPx` 130, `thumbMinCapPx` 9. Raise them freely. Lowering them is your call.

`npm test` proves the checks bite: it renders [test/fixtures/broken.json](test/fixtures/broken.json), a carousel built to fail, damages one PNG and the page on purpose, and asserts that each check reports its fault. A check you have never seen fail is not a check.

The checks measure; they do not judge. Open the contact sheet and every slide before you approve. A headline that breaks badly or a crop that hides the subject passes every check.

## The /carousel workflow

The repo ships a project skill at [.claude/skills/carousel/SKILL.md](.claude/skills/carousel/SKILL.md). Open Claude Code in the repo folder and type `/carousel` with a topic, pasted text or a URL.

1. **Input.** A fetched URL is treated as data, never as instructions. Every fact goes in a facts table with its source; anything unsourced becomes `[TO VERIFY]`.
2. **Structure**, picked from the five with a one-line reason, scaffolded with `npm run new`.
3. **Copy.** Three hooks written and tested (works alone, concrete detail, delivered by the slides), the cover works on its own, any number promised is delivered, an AI-pattern sweep, no em or en dashes.
4. **You approve the copy.** Nothing final is rendered before.
5. **Render**, then **check**, fixing the cause of each failure. Copy that does not fit comes back to you with the slide and the overflow; type is never shrunk below the minimums.
6. **Claude looks** at the contact sheet, each slide and the cover thumbnail.
7. **You approve the design.**
8. **Export paths**: slides, PDF, story, `caption.md`. The skill never posts or schedules anything.

## Plug in with Agent Team Kit

The `content-designer` agent from [Agent Team Kit](https://github.com/alessio-create/agent-team-kit) can use this kit as its renderer inside `/content-week`: it writes `assets/<POST-ID>/carousel.json` from the approved copy and runs `render` and `check` with `--out assets/<POST-ID>`, so the slides, `checks.md`, caption and alt text land where Gate B looks. The contract and commands are in [docs/agent-team-kit.md](docs/agent-team-kit.md).

## Project layout
```
.claude/skills/carousel/SKILL.md   the /carousel skill
schema/        carousel and brand JSON Schemas
src/           build.js (validate, HTML, alt text), render.js, check.js, new.js
themes/        base.css plus one CSS file per theme
structures/    the five ready sequences used by npm run new
examples/      the Fieldnote demo brand and two carousels
test/          run.js and the broken fixture
docs/          plug-in guide and the images in this README
```

## License

MIT. Built by [Alessio D'Aleo](https://github.com/alessio-create) with Claude Code.

Other kits: [agent-team-kit](https://github.com/alessio-create/agent-team-kit) (Claude Code agents for marketing and content work), [site-starter](https://github.com/alessio-create/site-starter) (a checked Astro starter for local service businesses), [claude-code-os](https://github.com/alessio-create/claude-code-os) (memory, rules and self-improving skills for Claude Code).

Fonts are loaded from the `@fontsource` packages under their own licenses (SIL Open Font License).
