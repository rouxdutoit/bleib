#!/bin/bash
# Signs bleib.app inside out, packs it in a disk image, notarises both and writes SHA256SUMS.
# Run it on a Mac after `npm run build:desktop`; wallet/desktop/README.md has the steps.
#
#   sign.sh [--dry-run] [path/to/bleib.app]
#
# A real run needs a universal app, BLEIB_SIGN_IDENTITY (the full "Developer ID Application: ..." name)
# and BLEIB_NOTARY_KEY, BLEIB_NOTARY_KEY_ID and BLEIB_NOTARY_ISSUER (an App Store Connect API key).
# --dry-run, or BLEIB_SIGN_IDENTITY=-, signs ad hoc with no timestamp and skips notarisation.
# Written for the bash 3.2 that ships with macOS: no arrays, and no "$@" or ${!name} under set -u.
set -eu
set -o pipefail

fail() { printf 'sign.sh: %s\n' "$*" >&2; exit 1; }
step() { printf '\n== %s\n' "$*"; }

here=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
dry_run=0
app=$here/../../../extension/dist/desktop/bleib.app
while [ $# -gt 0 ]; do
  case $1 in
    --dry-run) dry_run=1 ;;
    -*) fail "Unknown option $1." ;;
    *) app=$1 ;;
  esac
  shift
done

[ "$(uname -s)" = Darwin ] || fail 'Run this on a Mac.'
[ -f "$app/Contents/Info.plist" ] || fail "No app at $app. Run npm run build:desktop in wallet first."
app=$(CDPATH= cd -- "$app" && pwd)
contents=$app/Contents
resources=$contents/Resources
for tool in node bleib-keychain bleib-owner; do
  [ -x "$resources/$tool" ] || fail "The app has no $tool. Build it again."
done

identity=${BLEIB_SIGN_IDENTITY:-}
[ "$identity" = - ] && dry_run=1
if [ "$dry_run" = 1 ]; then
  identity=-
  # Ad-hoc signatures cannot carry a secure timestamp.
  timestamp=--timestamp=none
else
  timestamp=--timestamp
  case $identity in
    'Developer ID Application: '*) ;;
    *) fail 'Set BLEIB_SIGN_IDENTITY to your full "Developer ID Application: <name> (<team ID>)" identity, or use --dry-run.' ;;
  esac
  for setting in "BLEIB_NOTARY_KEY=${BLEIB_NOTARY_KEY:-}" "BLEIB_NOTARY_KEY_ID=${BLEIB_NOTARY_KEY_ID:-}" \
    "BLEIB_NOTARY_ISSUER=${BLEIB_NOTARY_ISSUER:-}"; do
    [ -n "${setting#*=}" ] || fail "Set ${setting%%=*} for notarisation, or use --dry-run."
  done
  [ -f "$BLEIB_NOTARY_KEY" ] || fail "BLEIB_NOTARY_KEY must be the path of the .p8 key file."
  # find-identity quotes each full name, so this matches the whole identity, not part of another one.
  identities=$(security find-identity -v -p codesigning)
  case $identities in
    *"\"$identity\""*) ;;
    *) fail "Your keychain has no valid identity named $identity." ;;
  esac
fi

# A release runs on every Mac; a dry run may test a single-architecture build.
single=
for tool in node bleib-keychain bleib-owner; do
  architectures=" $(lipo -archs "$resources/$tool") "
  case $architectures in
    *' arm64 '*) ;;
    *) single="$single $tool"; continue ;;
  esac
  case $architectures in
    *' x86_64 '*) ;;
    *) single="$single $tool" ;;
  esac
done
if [ -n "$single" ]; then
  [ "$dry_run" = 1 ] || fail "A release needs arm64 and x86_64 in node and both helpers; these lack one:$single. Build with BLEIB_NODE_ARM64, BLEIB_NODE_X64 and BLEIB_NODE_SHASUMS."
  echo "Warning: single architecture in$single. A dry run may test that; a release must be universal."
fi

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

# Every Mach-O file gets the hardened runtime. Only node gets entitlements: V8 needs allow-jit.
sign() {
  if [ $# -gt 1 ]; then
    codesign --force --options runtime "$timestamp" --entitlements "$2" --sign "$identity" "$1"
  else
    codesign --force --options runtime "$timestamp" --sign "$identity" "$1"
  fi
}

# A release must carry the Developer ID signature, not an older or ad-hoc one.
signed_by_identity() {
  case $(codesign -dvv "$1" 2>&1) in
    *"Authority=$identity"*) ;;
    *) fail "$(basename -- "$1") is not signed by $identity." ;;
  esac
}

notarise() {
  local result=$work/notary.plist status id
  xcrun notarytool submit "$1" --key "$BLEIB_NOTARY_KEY" --key-id "$BLEIB_NOTARY_KEY_ID" \
    --issuer "$BLEIB_NOTARY_ISSUER" --wait --output-format plist > "$result" || true
  status=$(plutil -extract status raw -o - "$result" 2>/dev/null || echo unknown)
  if [ "$status" != Accepted ]; then
    id=$(plutil -extract id raw -o - "$result" 2>/dev/null || true)
    if [ -n "$id" ]; then
      xcrun notarytool log "$id" --key "$BLEIB_NOTARY_KEY" --key-id "$BLEIB_NOTARY_KEY_ID" --issuer "$BLEIB_NOTARY_ISSUER" || true
    fi
    fail "Notarisation of $(basename -- "$1") ended with status $status."
  fi
}

# Finder information and resource forks make codesign refuse a file. Some attributes,
# such as com.apple.provenance, cannot be removed and do not matter, so this is best effort.
xattr -cr "$app" 2>/dev/null || true

step 'Finding Mach-O code with file'
: > "$work/libraries"
: > "$work/programs"
find "$contents" -type f ! -path "$contents/_CodeSignature/*" -print0 | while IFS= read -r -d '' path; do
  case $(file -b "$path") in
    *Mach-O*) ;;
    *) continue ;;
  esac
  case $path in
    "$resources/node" | "$resources/bleib-keychain" | "$resources/bleib-owner") ;;
    *.node | *.dylib | *.so) printf '%s\n' "$path" >> "$work/libraries" ;;
    *) printf '%s\n' "$path" >> "$work/programs" ;;
  esac
done
echo "Libraries: $(wc -l < "$work/libraries" | tr -d ' '). Other programs: $(wc -l < "$work/programs" | tr -d ' '). Then the two helpers, node and the app."

step 'Signing inside out'
while IFS= read -r path; do sign "$path"; done < "$work/libraries"
while IFS= read -r path; do sign "$path"; done < "$work/programs"
sign "$resources/bleib-keychain"
sign "$resources/bleib-owner"
sign "$resources/node" "$here/entitlements.plist"
sign "$app"

step 'Checking the signature'
codesign --verify --deep --strict --verbose=2 "$app"
codesign --display --entitlements - "$resources/node"
[ "$dry_run" = 1 ] || signed_by_identity "$app"
if [ "$dry_run" = 1 ]; then
  echo 'Gatekeeper trusts only Developer ID signatures, so it should reject this ad-hoc one:'
  spctl --assess --type execute -vv "$app" || echo 'Rejected, as expected for a dry run.'
else
  # The disk image then holds a stapled app, which opens without a network check.
  step 'Notarising the app'
  ditto -c -k --keepParent "$app" "$work/bleib.zip"
  notarise "$work/bleib.zip"
  xcrun stapler staple "$app"
  xcrun stapler validate "$app"
  spctl --assess --type execute -vv "$app"
fi

# The full npm version, so a prerelease image never takes its release's name.
version=$(plutil -extract version raw -o - "$resources/package.json")
architectures=$(lipo -archs "$resources/node")
case $architectures in
  *' '*) architecture=universal ;;
  *) architecture=$architectures ;;
esac
name=bleib-$version-$architecture
[ "$dry_run" = 1 ] && name=$name-adhoc
out=$(dirname -- "$app")
dmg=$out/$name.dmg

step "Building $name.dmg"
mkdir "$work/dmg"
ditto "$app" "$work/dmg/bleib.app"
ln -s /Applications "$work/dmg/Applications"
# temporaryAppLocation in wallet/src/desktop.ts recognises this volume name.
hdiutil create -volname bleib -srcfolder "$work/dmg" -format UDZO -ov "$dmg"
codesign --force "$timestamp" --sign "$identity" "$dmg"
codesign --verify --strict --verbose=2 "$dmg"
if [ "$dry_run" = 0 ]; then
  signed_by_identity "$dmg"
  step "Notarising $name.dmg"
  notarise "$dmg"
  xcrun stapler staple "$dmg"
  xcrun stapler validate "$dmg"
  spctl --assess --type open --context context:primary-signature -vv "$dmg"
fi

sums=SHA256SUMS
[ "$dry_run" = 1 ] && sums=SHA256SUMS-adhoc
(cd "$out" && shasum -a 256 "$name.dmg" > "$sums")
step 'Done'
cat "$out/$sums"
[ "$dry_run" = 0 ] || echo 'This is a dry run: do not publish the -adhoc disk image.'
