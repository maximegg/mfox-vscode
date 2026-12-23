#!/bin/sh
# Copies the English documentation of mfox into the Copilot skill of the extension.
#   scripts/update-reference.sh <path of the mfox repository>
set -eu
src="${1:?usage: scripts/update-reference.sh <path of the mfox repository>}/doc/source.en.md"
[ -f "$src" ] || { echo "not found: $src"; exit 1; }
cp "$src" "$(dirname "$0")/../copilot/mfox-language/reference.md"
echo "copilot/mfox-language/reference.md updated from $src"
