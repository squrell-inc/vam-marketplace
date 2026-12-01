#!/usr/bin/env bash
# Preview build of one image directory in Docker: the locked apt packages on debian:trixie from
# the lock's snapshot, then the recipe's TEST lines, then a diff of the installed versions
# against packages.txt. pip and npm entries are not built here (the node does that, offline).
#
# Usage: image-preview.sh <image directory>
set -euo pipefail
dir="$(cd "$1" && pwd)"
snapshot="$(jq -r '.apt.snapshot // empty' "$dir/Vamfile.lock")"
if [ -z "$snapshot" ]; then echo "$dir: no apt packages, nothing to preview"; exit 0; fi

docker run --rm -v "$dir:/recipe:ro" -e SNAPSHOT="$snapshot" debian:trixie bash -euo pipefail -c '
  export DEBIAN_FRONTEND=noninteractive
  rm -f /etc/apt/sources.list.d/debian.sources
  echo "deb [check-valid-until=no] http://snapshot.debian.org/archive/debian/$SNAPSHOT/ trixie main" > /etc/apt/sources.list
  apt-get -o Acquire::Check-Valid-Until=false update -qq
  # packages.txt: "<name> <version>" for apt, "pip:" and "npm:" prefixed lines for the others.
  grep -v -E "^(pip|npm):" /recipe/packages.txt | awk "{print \$1\"=\"\$2}" > /tmp/apt-pins
  # The snapshot can be older than the debian:trixie image, so pinned versions may be downgrades.
  xargs -a /tmp/apt-pins apt-get install -y -qq --no-install-recommends --allow-downgrades >/dev/null
  # TEST lines run as written, in order; each must exit 0.
  grep -E "^TEST " /recipe/Vamfile | sed "s/^TEST //" | while IFS= read -r line; do
    echo "TEST: $line"; sh -c "$line"
  done
  # Every locked package is installed at the locked version.
  bad=0
  while read -r name version; do
    have="$(dpkg-query -W -f="\${Version}" "$name" 2>/dev/null || true)"
    if [ "$have" != "$version" ]; then echo "::error::$name: locked $version, installed ${have:-nothing}"; bad=1; fi
  done < <(grep -v -E "^(pip|npm):" /recipe/packages.txt)
  exit $bad
'
echo "$dir: preview build ok"
