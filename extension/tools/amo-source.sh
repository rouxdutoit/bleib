#!/bin/sh
set -eu

cd "$(git rev-parse --show-toplevel)"
candidate=$(git rev-parse --verify "${1:-HEAD}^{commit}")
version=$(git show "$candidate:extension/package.json" | node -p 'JSON.parse(require("node:fs").readFileSync(0)).version')
out="extension/dist/store/bleib-$version-firefox-source.zip"
mkdir -p "$(dirname "$out")"

git archive --format=zip --output="$out" \
  --add-virtual-file="README.md:Firefox build and review instructions are in extension/store/AMO-SOURCE.md. Source commit: $candidate" \
  "$candidate" LICENSE LICENSE-APACHE brand/bleib-lockup-current.svg docs/brand/wordmark.md \
  site/src/assets/fonts/inter-latin-variable.woff2 site/public/fonts/OFL.txt site/src/components/markPath.ts \
  extension/README.md extension/CHANGELOG.md extension/CHROMEWEBSTORE.md extension/THIRD-PARTY-NOTICES.txt extension/assets extension/picker extension/src \
  extension/build.mjs extension/granite-build.mjs extension/package.mjs extension/package.json extension/package-lock.json extension/tsconfig.json \
  extension/tools/amo-source.sh extension/tools/store-archives.py extension/tools/third-party.mjs extension/tools/brand/build-lockup.mjs \
  extension/store/AMO-SOURCE.md extension/store/AMO-EN.md extension/store/AMO-DE.md extension/store/edge/EDGE-SUBMISSION.md \
  wallet/LICENSE wallet/src wallet/package.json wallet/package-lock.json wallet/tools/bundled-licences.mjs

printf '%s\n' "$out"
