---
quick_id: 261205-0ay
status: complete
commits:
  - e84d463f Build a reproducible, policy-shaped Linux desktop package
  - 4fe071a8 Document the reproducible .deb build and its checks
---

# Quick 261205-0ay: Reproducible Debian-policy .deb — Summary

## What changed

- `wallet/desktop/build.mjs`: Node.js pinned to v24.22.2 (checked before any build step) with the copied binary's SHA-256 printed; `SOURCE_DATE_EPOCH` from the environment or the last commit (refused in a nested or non-Git export); DEP-5 `copyright` (npm packages generated from their manifests, unknown licence expressions stop the build); `changelog.gz`; normalised modes and `lutimes` to the epoch; `DEBIAN/md5sums`; control with `Installed-Size`, `Section`, `Priority`, `Homepage` and a long Description; `dpkg-deb --root-owner-group -Zxz`; output `bleib-wallet_<version>_<arch>.deb`; npm's relative `.bin` links kept (`verbatimSymlinks`) instead of being rewritten to absolute build paths.
- `wallet/desktop/README.md`: how to build twice and compare, and what to check.
- `release/CHECKLIST.md`: new output file name.

## Verification

- `npm run typecheck`, `npm run lint`, `npx eslint desktop/build.mjs`: clean.
- Two clean `git archive` exports of 4fe071a8 (umask 0002 and 0022), `npm ci` in wallet and extension, `SOURCE_DATE_EPOCH=1796426603`: both `.deb` files SHA-256 `4989d1417fbc52c78e5f70eed390a969364adc82a30a2acadca86e3d951b9705`.
- `dpkg-deb --contents`: 5,987 entries, all root/root, all dated 2026-12-04 23:23:23 UTC (data and control tar); 691 dirs 0755, 5,288 files 0644, 5 programs 0755, 3 relative symlinks.
- `md5sum -c DEBIAN/md5sums` in an extracted tree: 5,293 files OK, list equals every regular file outside DEBIAN in C order.
- Without `SOURCE_DATE_EPOCH`, the build takes the commit time in a real checkout and refuses in an export.

## Open

- lintian not installed: run `sudo apt install lintian`, then `lintian bleib-wallet_*.deb`. Likely tags: `dir-or-file-in-opt`, `unstripped-binary-or-object` (the official Node binary has debug info).
- Decision for review: the changelog is `changelog.gz`, not `changelog.Debian.gz`, because version 0.10.0 has no Debian revision (native package; Policy 12.7, lintian `wrong-name-for-changelog-of-native-package`).
