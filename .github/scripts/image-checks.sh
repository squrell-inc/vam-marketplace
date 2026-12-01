#!/usr/bin/env bash
# Checks every `image` artifact the index lists.
#   1. `vam image check`: grammar, image.json, lock and packages.txt agree, COPY sources exist.
#   2. The lock is current: `vam image lock` on a copy (it reuses the lock's snapshot) must
#      reproduce Vamfile.lock and packages.txt byte for byte.
#   3. A preview build in Docker (apt packages only): install the locked versions on
#      debian:trixie from the lock's snapshot, run TEST, and diff the installed versions
#      against packages.txt. The runner is disposable; a node never builds from here.
#
# Usage: image-checks.sh <marketplace root> <path to the vam CLI> [--no-docker]
set -euo pipefail
root="$1"; vam="$2"; docker_preview=1
[ "${3:-}" = "--no-docker" ] && docker_preview=0

paths="$(jq -r '.listings[].artifacts[]? | select(.kind == "image") | .path' "$root/marketplace.json")"
if [ -z "$paths" ]; then echo "no image artifacts"; exit 0; fi

fail=0
for rel in $paths; do
  dir="$root/$rel"
  echo "== $rel"
  if ! "$vam" image check "$dir"; then fail=1; continue; fi

  tmp="$(mktemp -d)"
  cp -R "$dir/." "$tmp"
  if "$vam" image lock "$tmp" >/dev/null; then
    for f in Vamfile.lock packages.txt; do
      if ! diff -u "$dir/$f" "$tmp/$f"; then
        echo "::error::$rel: $f is out of date; run 'vam image lock' and commit the result"; fail=1
      fi
    done
  else
    echo "::error::$rel: 'vam image lock' failed"; fail=1
  fi
  rm -rf "$tmp"

  if [ "$docker_preview" = 1 ]; then
    .github/scripts/image-preview.sh "$dir" || fail=1
  fi
done
exit $fail
