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
  extension/test/chrome-journey.mjs extension/test/import-calm.mjs extension/test/composer-receipt-journey.mjs \
  extension/test/gemini-model-fixture.mjs extension/test/stale-card-journey.mjs \
  extension/test/keyed-input-journey.mjs extension/test/policy-keys.mjs extension/test/fixtures.mjs \
  extension/test/chrome-session.mjs extension/test/component-bounds.mjs extension/test/design-check.mjs extension/test/design-tokens.mjs \
  extension/test/firefox.mjs extension/test/first-import.mjs extension/test/geometry.mjs extension/test/import-paste.mjs \
  extension/test/import-reveal.mjs extension/test/marionette.mjs extension/test/owner-design-check.mjs \
  extension/test/private-ask-helpers.mjs extension/test/setup-helpers.mjs extension/test/title-case.mjs \
  extension/test/firefox-ap-fixture.js extension/test/firefox-owner-fixture.js extension/test/firefox-session-fixture.js \
  wallet/LICENSE wallet/src wallet/package.json wallet/package-lock.json wallet/tools/bundled-licences.mjs \
  wallet/docs/LICENSE-BIP39.txt wallet/picker/LICENSE-ONNXRUNTIME

printf '%s\n' "$out"
