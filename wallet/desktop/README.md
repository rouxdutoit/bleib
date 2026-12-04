# Desktop builds

`npm run build:desktop` in `wallet/` builds the desktop app for the system it runs on. On Linux it writes `extension/dist/desktop/bleib-wallet_<version>_<arch>.deb`. An npm prerelease such as `1.0.0-beta.1` becomes the Debian version `1.0.0~beta.1`, so it sorts before `1.0.0`.

The build copies the running Node.js binary into the app, so it stops unless Node.js is the version pinned at the top of `build.mjs`. Use the official build from nodejs.org: download `node-v24.22.2-linux-x64.tar.xz`, check it against that release's `SHASUMS256.txt`, and run the build with its `bin/node`. The build prints the SHA-256 of the copied binary. For linux-x64 it must be `904a6d3484241d466989f9df9ba3aab822b1496191bdb28230eb491a55c32a52`.

## Reproducible Linux package

Every file in the `.deb` carries the date in `SOURCE_DATE_EPOCH`. Without it, the build uses the time of the last commit, and refuses to guess outside a bleib Git checkout. The build runs its child steps with `LC_ALL=C.UTF-8` and `TZ=UTC`, so your locale and timezone do not change the output. Two builds of one commit with the same Node.js, npm and dpkg-deb versions produce the same file. To check, build twice from clean exports and compare:

```sh
BUILDS="$(mktemp -d)"
export SOURCE_DATE_EPOCH="$(git log -1 --format=%ct)"
for slot in a b; do
  mkdir -p "$BUILDS/$slot" && git archive HEAD | tar -x -C "$BUILDS/$slot"
  (cd "$BUILDS/$slot/wallet" && npm ci) && (cd "$BUILDS/$slot/extension" && npm ci)
  node "$BUILDS/$slot/wallet/desktop/build.mjs"
done
sha256sum "$BUILDS"/*/extension/dist/desktop/bleib-wallet_*.deb
```

Both lines must show the same SHA-256. If they differ, extract both with `dpkg-deb -R` and compare the trees, or run `diffoscope` on the two files.

Then check the package:

- `dpkg-deb --info` shows the control fields.
- `dpkg-deb --contents` lists every path as `root/root` with the same date. Directories and programs show `rwxr-xr-x`, other files `rw-r--r--`. npm's command links in `node_modules/.bin` stay relative symlinks and show `rwxrwxrwx`, as every symlink does.
- In a tree extracted with `dpkg-deb -R`, `md5sum -c DEBIAN/md5sums` passes.
- `lintian bleib-wallet_*.deb` reports policy problems. A self-contained app in `/opt/bleib` expects some tags, such as `dir-or-file-in-opt`.

## Open before release

- ONNX Runtime's native library contains third-party code such as Protocol Buffers and Abseil. The `onnxruntime-node` npm package does not include ONNX Runtime's `ThirdPartyNotices.txt`, so the `.deb` does not ship it yet. The copyright file points to the upstream copy.
