# bleib wordmark

The mark and five outlined letters form one fixed lockup. In the master’s 74.8632 × 25 viewBox, the mark has a 22-unit width and an 8-unit gap leads to the first letter box. The wordmark uses the site’s Inter at weight 600, optical size 21, and tracking −0.84 at 21 units. Letter spacing and proportions are built into the paths. The standalone wordmark has a 44.8632 × 25 viewBox.

Allow clear space of at least eight master units on every side, scaled with the artwork. Use the full lockup at a minimum of 16 CSS pixels high or 48 pixels wide. Where there is less room, use the mark by itself. UI headers use the shared brand size in `design.css`. Product names in normal sentences, accessibility labels and system listing metadata remain readable text.

The extension artwork set uses ink `#0a0a0a` and yellow `#f6e79a`, with ink on light or yellow backgrounds and yellow on dark backgrounds. The marketing site uses the `currentColor` lockup in ink on light backgrounds and near-white on dark backgrounds. Both extension promotional tiles centre the same lockup at 44% of the canvas width. Keep the tiling logo mark-only.

## Reproduce

Run `npm --prefix extension ci` and `npm --prefix extension run brand:build`. `test:brand` checks the generated SVGs and PNGs byte for byte. The generator reads the same bundled Latin variable Inter as the website and processes it with pinned, build-only tooling. The source font remains under the [SIL Open Font License](../../site/public/fonts/OFL.txt). The shipped lockup is a set of vector paths that does not load the font.

Use `bleib-lockup.svg` and `bleib-wordmark.svg` for ink artwork. The `-yellow` and `-current` files are the other SVG colour variants. The PNGs have fixed ink or yellow fills at 1×, 2× and 4×. The [website handoff](../../brand/site/README.md) includes a component and social image.
