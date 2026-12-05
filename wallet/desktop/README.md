# Desktop builds

`npm run build:desktop` in `wallet/` builds the desktop app for the system it runs on. On Linux it writes `extension/dist/desktop/bleib-wallet_<version>_<arch>.deb`; on macOS it writes `extension/dist/desktop/bleib.app` (see [macOS app](#macos-app)). An npm prerelease such as `1.0.0-beta.1` becomes the Debian version `1.0.0~beta.1`, so it sorts before `1.0.0`.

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

## macOS app

The Mac app needs macOS 14 Sonoma or later. macOS 13 and older are not supported on any Mac. Intel Macs on macOS 14 or later run bleib, but without the local picker: ONNX Runtime 1.31.1 ships no Intel Mac library.

The minimum comes from ONNX Runtime 1.31.1, whose Mac libraries are built for macOS 14.0; Node.js 24 alone would need 13.5 and the Swift helpers 12. The build writes that minimum into `bleib.app`'s Info.plist, from `macos/Info.plist.in`, and builds both Swift helpers for it. Mac builds run their child steps with `LC_ALL=en_US.UTF-8`, because macOS has no `C.UTF-8`.

A release is always universal: one app with arm64 and x86_64 code, built from both official Node.js tarballs. `macos/sign.sh` then signs the app, packs it in a disk image, has Apple notarise both, and writes `SHA256SUMS`. It refuses a real run unless `node` and both helpers contain arm64 and x86_64.

What gets signed, and why:

- Every Mach-O file in the app, found with `file`, is signed with your Developer ID, the hardened runtime and a secure timestamp. The order is inside out: the ONNX Runtime libraries, any other programs, `bleib-keychain` and `bleib-owner`, `node`, then the app itself.
- Only `node` gets entitlements, from `macos/entitlements.plist`, and only `com.apple.security.cs.allow-jit`. V8 turns JavaScript and WebAssembly into machine code while it runs, and the hardened runtime allows that only with this key. The helpers and libraries need no exceptions. WebKit runs its own JIT in Apple's separate web process, so `bleib-owner` needs none either.
- There is no `disable-library-validation`: every library is signed with the same identity as `node`, so the hardened runtime loads it.

### Steps on the Mac

You need an Apple silicon Mac with macOS 14 or later, Rosetta (`softwareupdate --install-rosetta`) to test the Intel half, the Xcode Command Line Tools (`xcode-select --install`), GnuPG for `gpgv` (`brew install gnupg`) and an Apple Developer Program membership. The signing certificate can only be created by the account holder.

1. **Put a Developer ID Application certificate in your login keychain.** In Xcode, open Settings, then Accounts, select your team and choose Manage Certificates. Click + and choose Developer ID Application. Without Xcode, create a certificate signing request in Keychain Access (Certificate Assistant, then Request a Certificate From a Certificate Authority, saved to disk), upload it under Certificates at developer.apple.com, choose Developer ID Application, then download the certificate and double-click it. Check that it arrived:

   ```sh
   security find-identity -v -p codesigning
   ```

   One line must read `"Developer ID Application: <your name> (<team ID>)"`. Copy that text without the quotes; it is your signing identity.

2. **Create an App Store Connect API key for notarisation.** In App Store Connect, open Users and Access, then Integrations, then App Store Connect API, and generate a team key with the Developer role. Download the `AuthKey_<key ID>.p8` file (Apple offers it only once) and keep it outside the repository, readable only by you:

   ```sh
   mkdir -p ~/.private_keys && mv ~/Downloads/AuthKey_*.p8 ~/.private_keys/ && chmod 600 ~/.private_keys/AuthKey_*.p8
   ```

   Note the key ID and the issuer ID shown on that page.

3. **Download both official Node.js tarballs and check the list of their checksums.** The signature on `SHASUMS256.txt.asc` comes from the Node.js release team, and `gpgv` checks it against their published keys. The build later checks each tarball against the signed list and takes `node` out of it itself. You unpack the arm64 tarball only to run the build:

   ```sh
   mkdir -p ~/bleib-node && cd ~/bleib-node
   for file in SHASUMS256.txt.asc node-v24.22.2-darwin-arm64.tar.gz node-v24.22.2-darwin-x64.tar.gz; do
     curl -fsSLO "https://nodejs.org/dist/v24.22.2/$file"
   done
   curl -fsSLo nodejs-keyring.kbx https://github.com/nodejs/release-keys/raw/HEAD/gpg/pubring.kbx
   gpgv --keyring="$PWD/nodejs-keyring.kbx" --output SHASUMS256.txt < SHASUMS256.txt.asc
   tar -xzf node-v24.22.2-darwin-arm64.tar.gz
   ```

   `gpgv` must say `Good signature`.

4. **Build the universal app.** Set the Chrome extension ID from the Chrome Web Store, so the app connects to Chrome:

   ```sh
   cd <your bleib checkout>
   export PATH="$HOME/bleib-node/node-v24.22.2-darwin-arm64/bin:$PATH"
   export BLEIB_NODE_ARM64="$HOME/bleib-node/node-v24.22.2-darwin-arm64.tar.gz"
   export BLEIB_NODE_X64="$HOME/bleib-node/node-v24.22.2-darwin-x64.tar.gz"
   export BLEIB_NODE_SHASUMS="$HOME/bleib-node/SHASUMS256.txt"
   export BLEIB_CHROME_EXTENSION_ID=<32-letter Chrome extension ID>
   (cd wallet && npm ci) && (cd extension && npm ci)
   npm --prefix wallet run build:desktop
   ```

   For each tarball the build prints that its SHA-256 matches `SHASUMS256.txt`, then the SHA-256 of the `node` inside and who signed it. Both `Authority=` lists must name the same Developer ID Application certificate of the Node.js project. Then it prints the SHA-256 of the joined `node`, and `plutil` reports the app's `Info.plist` as `OK`. Keep those lines with the release record.

5. **Sign: a dry run first, then for real.** The dry run signs ad hoc, needs no certificate and contacts nobody. Then check that the signed `node` runs JavaScript and WebAssembly at full speed on both processors, loads ONNX Runtime and runs the local picker:

   ```sh
   wallet/desktop/macos/sign.sh --dry-run
   cd extension/dist/desktop/bleib.app/Contents/Resources
   jit='const w = new Uint8Array([0,97,115,109,1,0,0,0,1,5,1,96,0,1,127,3,2,1,0,7,5,1,1,102,0,0,10,6,1,4,0,65,42,11]); let s = 0; for (let i = 0; i < 1e8; i++) s += i % 7; console.log("JIT works", new WebAssembly.Instance(new WebAssembly.Module(w)).exports.f())'
   ./node -e "$jit"
   arch -x86_64 ./node -e "$jit"
   ./node -e 'require("onnxruntime-node"); console.log("ONNX Runtime loads")'
   ./node -e 'import("./dist/minilm.js").then(m => m.openMiniLM()).then(p => p.needs("Recommend a hotel in Lisbon", "en")).then(() => console.log("The local picker works"))'
   cd -
   ```

   `codesign` must say `valid on disk` and `satisfies its Designated Requirement`. Gatekeeper (`spctl`) rejects the ad-hoc signature; that is expected, because it trusts only Developer ID. Each check must print its line. The ONNX Runtime line also proves the hardened runtime accepts the library's signature. Then sign for real:

   ```sh
   export BLEIB_SIGN_IDENTITY="Developer ID Application: <your name> (<team ID>)"
   export BLEIB_NOTARY_KEY="$HOME/.private_keys/AuthKey_<key ID>.p8"
   export BLEIB_NOTARY_KEY_ID=<key ID>
   export BLEIB_NOTARY_ISSUER=<issuer ID>
   wallet/desktop/macos/sign.sh
   rm -f extension/dist/desktop/*-adhoc.dmg extension/dist/desktop/SHA256SUMS-adhoc
   ```

   This checks that the app and the disk image carry your Developer ID, sends the app to Apple, staples the ticket to it, builds `bleib-<version>-universal.dmg` with the app and an Applications link, then sends, staples and checks the disk image too. Each round usually takes a few minutes. The app goes first, so the copy inside the disk image carries its own ticket and opens even without a network connection. Both `spctl` checks must say `accepted` and `source=Notarized Developer ID`. `extension/dist/desktop/SHA256SUMS` holds the disk image's SHA-256; a dry run writes `SHA256SUMS-adhoc` instead. Run the four `node` checks again on the signed app.

6. **Test the first run on a clean Mac account.** This test needs the pending Keychain decision (see below). Until then, bleib may not offer Touch ID unlock, but it must still open. In System Settings, open Users & Groups, add a standard user and log in as that user.
   - Download the disk image in Safari, from wherever you will publish it, so macOS marks it as downloaded.
   - Open it and drag bleib to Applications in Finder. Don't copy it with `cp`: the copy keeps the download mark, macOS runs it from a temporary folder, and bleib asks to be moved.
   - Open bleib from Applications. The only question macOS may ask is whether you want to open an app downloaded from the internet. There must be no warning that the developer cannot be verified or that Apple could not check it for malicious software.
   - Also try opening bleib directly from the disk image: it must ask you to move it to Applications.
   - The bleib window opens. Set up a wallet; the prompts read in plain words, in English and German.
   - Install the bleib extension in Chrome and accept "Connect bleib to your browser?". `~/Library/Application Support/Google/Chrome/NativeMessagingHosts/dev.bleib.wallet.json` now exists, the launcher it names refers to `/Applications/bleib.app/Contents/Resources/node`, and the extension shows bleib as connected.
   - The local picker works: in a chat, ask for something one of your saved details answers, and bleib suggests that detail.
   - In Terminal, `spctl --assess --type execute -vv /Applications/bleib.app` says `accepted` and `source=Notarized Developer ID`.

### If a step fails

- **Notarisation is not Accepted:** `sign.sh` prints Apple's log. It names each file it rejects, for example a Mach-O file without a signature or timestamp.
- **`node` crashes after signing,** with "Code Signature Invalid" or a V8 error about executable memory: add `com.apple.security.cs.allow-unsigned-executable-memory` to `macos/entitlements.plist` (Node.js's own release builds carry it) and sign again. Add it only if `node` fails without it.
- **"different Team IDs" or "library load disallowed by system policy":** a library was not signed with your identity. Find out why `sign.sh` missed it instead of adding `disable-library-validation`.
- **bleib opens but never offers Touch ID unlock:** the Keychain refused the item. Started from Terminal (`/Applications/bleib.app/Contents/MacOS/bleib`), bleib prints `bleib could not save your unlock in the Keychain, so it will ask for your passphrase next time.` See the Keychain item below.

## Open before release

- The app has no icon yet. The repository has no square bleib mark larger than 300 px (`extension/store/edge/logo-300.png`), and a Mac icon needs a 1024 px master. With one, make `AppIcon.icns` on the Mac with `sips` and `iconutil` (sizes 16, 32, 128, 256 and 512, each also at double size), copy it to `Contents/Resources` in the build and add `CFBundleIconFile` `AppIcon` to `macos/Info.plist.in`.
- Keychain decision, pending: `bleib-keychain` stores the unlock in the data protection keychain. macOS lets a program use it only with a keychain access group entitlement, which must be backed by a provisioning profile; without one, Keychain calls fail with `errSecMissingEntitlement` (-34018). bleib then skips remembering the unlock and still opens. The fix is either a Developer ID provisioning profile for `dev.bleib.wallet` with an app-like wrapper for the helper, or the login keychain behind a Touch ID or password check.
- An app opened from Finder gets no `LANG`, and the desktop dialogs choose German from `LANG`, so they may stay English on a German Mac. Check this in the first-run test.
- The app's main executable is a shell script. `codesign` stores its signature in `Contents/_CodeSignature`, and notarisation accepts it, but Apple recommends a Mach-O main executable. If Gatekeeper or the Dock misbehaves in the first-run test, replace the script with a small Swift launcher.
- ONNX Runtime's native library contains third-party code such as Protocol Buffers and Abseil. The `onnxruntime-node` npm package does not include ONNX Runtime's `ThirdPartyNotices.txt`, so the `.deb` does not ship it yet. The copyright file points to the upstream copy.
