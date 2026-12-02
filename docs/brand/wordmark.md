# bleib wordmark

The mark and five outlined letters form one fixed lockup. In the master’s 74.8632 × 25 viewBox, the mark has a 22-unit width and an 8-unit gap leads to the first letter box. The wordmark uses the site’s Inter at weight 600, optical size 21, and tracking −0.84 at 21 units. Letter spacing and proportions are built into the paths. The standalone wordmark has a 44.8632 × 25 viewBox.

Allow clear space of at least eight master units on every side, scaled with the artwork. Use the full lockup at a minimum of 16 CSS pixels high or 48 pixels wide. Where there is less room, use the mark by itself. UI headers use the shared brand size in `design.css`. Product names in normal sentences, accessibility labels and system listing metadata remain readable text.

The site and browser extension use the same monochrome mark with transparent cutouts. The site uses the `currentColor` lockup in ink on light backgrounds and near-white on dark backgrounds. Store artwork uses a white lockup on charcoal `#191919`. Both promotional tiles centre the lockup at 44% of the canvas width. Use the mark on its own for browser and store icons.

## Reproduce

Run `npm --prefix extension ci` and `npm --prefix extension run brand:build`. `test:brand` checks the generated SVGs and PNGs byte for byte. The generator reads the same bundled Latin variable Inter as the website and processes it with pinned, build-only tooling. The source font remains under the [SIL Open Font License](../../site/public/fonts/OFL.txt). The shipped lockup is a set of vector paths that does not load the font.

Use the `-current` SVGs for light and dark surfaces and `bleib-lockup.svg` or `bleib-wordmark.svg` when the artwork needs fixed ink. The `-yellow` variants preserve the previous visual identity. The [website handoff](../../brand/site/README.md) points to the current social images.
