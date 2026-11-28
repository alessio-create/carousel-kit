# Using Carousel Kit inside Agent Team Kit

[Agent Team Kit](https://github.com/alessio-create/agent-team-kit) runs one brand's content week with `/content-week`: the writer drafts, the fact-checker passes the copy, the `content-designer` renders, and a human approves each post at Gate B. The designer can use this kit as its renderer. You get the same slides, plus checks that measure what the designer's method asks it to check by eye: exact sizes, fonts loaded, overflow, minimum text sizes, contrast against the real pixels, safe zones, words per slide, alt text.

Nothing in Agent Team Kit needs to change. This page is the contract between the two.

## Setup, once
```
git clone https://github.com/alessio-create/carousel-kit
cd carousel-kit
npm install
npx playwright install chromium
```
Keep the clone anywhere. Below, `<kit>` is its absolute path.

For each brand, add a `brand.json` next to the files `/content-week` already keeps:
```
brands/<brand>/
  brand-voice.md
  design-system.md   (optional)
  brand.json         (new: name, handle, colours, fonts, logo, footer, rules)
```
Take the colours and fonts from `design-system.md`. If the brand has no approved system, the designer proposes one there first, as its own instructions say, and fills `brand.json` only after approval. The schema is `<kit>/schema/brand.schema.json`.

## The carousel file contract
For each carousel post that passed the fact-check, the designer writes one file:
```
runs/<brand>-<date>/assets/<POST-ID>/carousel.json
```
- `brand`: path to `brands/<brand>/brand.json`, relative to the carousel file (from the asset folder: `../../../../brands/<brand>/brand.json`) or absolute.
- `theme`: the theme the brand's design system maps to (`cream-ink`, `editorial`, `pop`, or a theme added to the kit).
- `structure`: the one the writer named in the draft (`exact-list`, `result-system`, `named-techniques`, `opinion`, `walkthrough`).
- `slides[]`: the approved copy, **character for character**. The designer never edits it. Each slide gets the type that fits its role in the draft: `cover`, `point`, `list`, `steps`, `quote`, `stat`, `compare`, `myth-fact`, `cta`.
- `caption`, `hashtags`: from the draft.
- `sources[]`: the draft's facts table, row by row.
- Images: `image.src` relative to the carousel file, `image.alt` required, `image.credit` when the license asks for it.

Every field is described in `<kit>/schema/carousel.schema.json`. Add `"$schema": "<kit>/schema/carousel.schema.json"` at the top and most editors will validate while you type.

## The commands
Run from the run folder, with `--out` pointing at the post's asset folder, so every output lands where Gate B looks:
```
cd runs/<brand>-<date>
node <kit>/src/render.js assets/<POST-ID>/carousel.json --out assets/<POST-ID>
node <kit>/src/check.js  assets/<POST-ID>/carousel.json --out assets/<POST-ID>
```
`render` writes into `assets/<POST-ID>/`:

| File | Use |
|---|---|
| `slide-01.png` ... | the Instagram slides, 1080x1350, the names the designer already uses |
| `carousel.pdf` | the same slides as one PDF, for a LinkedIn document post |
| `story.png` | 1080x1920 story cover |
| `cover-thumb.png` | the cover at profile-grid size, for the thumb test |
| `contact-sheet.png` | all slides on one image, for the design-critic and for Gate B |
| `caption.md` | caption, hashtags, alt text per slide and story, sources |
| `carousel.html` | the page the PNGs were rendered from |

`check` exits 0 or 1 and writes `checks.md` in the same folder, one line per check and per slide. That is the designer's `checks.md`.

`alt.md`: the designer copies the "Alt text" section of `caption.md` into `alt.md`, or the orchestrator points the publisher at `caption.md`. The alt text is generated from the slide copy when a slide has no `alt` field; write one when the visual says more than the words.

## How it fits the loop
1. **Step 5, design.** `content-designer` writes `carousel.json`, runs `render`, runs `check`, then opens every PNG with Read, as its method requires. A check failure is fixed and re-rendered. Copy that does not fit is never shortened by the designer: the check output names the slide and the overflow, and it goes back to `content-writer`, then to `fact-checker` for the changed lines.
2. **design-critic** can review `contact-sheet.png` and the slides; its findings go back to the designer, max two rounds.
3. **Gate B.** Show `contact-sheet.png`, `checks.md` and `caption.md` with the post. Run `check` without `--draft`: an open `[TO VERIFY]` fails it, and `/content-week` already refuses to approve a post with one.
4. **The hash.** Everything in `assets/<POST-ID>/` is part of the Gate B hash. A re-render, even an identical-looking one, changes the files, so an approved post is never re-rendered. Change means a new Gate B.
5. **The publisher** schedules the PNGs (or the PDF on LinkedIn) only after Gate B, as before. This kit never posts anything.

## What stays with the agents
The kit measures; it does not judge. Whether the hook is good, whether the cover image says something about the topic, whether a slide is dull: that is still the writer's, the designer's and the human's call.
