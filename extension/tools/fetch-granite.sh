#!/bin/sh
# SPDX-License-Identifier: AGPL-3.0-or-later
set -eu

commit=aaaada9618297bc73f4b995011379138e0370cf9
bundle=granite-97m-a-int8-96
dir=${BLEIB_GRANITE_DIR:-"$HOME/.cache/bleib-codex-tmp/granite/$bundle"}

if [ "${1:-}" = --cache-info ]; then
  printf 'key=granite-%s\npath=%s\n' "$commit" "$dir"
  exit 0
fi

verify() (
  cd "$1" || exit 1
  # Authenticate the manifest before following any paths in a restored cache.
  printf '%s  SHA256SUMS\n' 168a3d32dd22c05b5fb7c690338beb652d9607b60b974a477dc0adb8ddc286be |
    sha256sum --quiet -c - && sha256sum --strict -c SHA256SUMS
)

if verify "$dir" >/dev/null 2>&1; then
  echo "Granite verified in $dir. Skipping download."
  exit 0
fi

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
# Fetch the pinned models commit even if the branch has advanced.
git init --quiet --bare "$tmp/models.git"
git --git-dir="$tmp/models.git" fetch --depth=1 https://github.com/rouxdutoit/bleib.git "$commit"
# Use the public media URLs below even on runners with Git LFS installed.
GIT_LFS_SKIP_SMUDGE=1 git --git-dir="$tmp/models.git" archive --output="$tmp/bundle.tar" "$commit" "$bundle"
tar -xf "$tmp/bundle.tar" -C "$tmp"
for name in onnx/model_dynamic.onnx request-int8.onnx save-int8.onnx; do
  curl --disable --fail --location --silent --show-error --retry 3 \
    "https://media.githubusercontent.com/media/rouxdutoit/bleib/$commit/$bundle/$name" \
    -o "$tmp/$bundle/$name"
done

verify "$tmp/$bundle"
mkdir -p "$dir"
cp -R "$tmp/$bundle/." "$dir/"
