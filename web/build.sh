#!/bin/sh
# Builds the browser version into build/web, as plain files for any web server. Needs Blood, wasm-ld (Homebrew's lld) and npm.
set -eu
cd "$(dirname "$0")/.."
export PATH="$HOME/.blood/bin:/opt/homebrew/opt/lld/bin:$PATH"
src=build/web-src
out=build/web
rm -rf "$src" "$out"
mkdir -p "$src/book" "$out"
cp web/src/* "$src/"
cp book/*.blood "$src/book/"
rm -f "$src"/book/*_tests.blood "$src/book/pdf.blood"
(cd "$src" && blood check $(ls *.blood book/*.blood | grep -v "^package.blood"))
(cd "$src" && blood build tomehum --release --target wasm32-unknown --emit cdylib -o "../web/book.wasm")

# The page, and what it brings along.
(cd web && npm ci --silent --ignore-scripts --omit=optional)
cp web/*.html web/*.css web/*.js web/*.svg web/*.png web/*.webmanifest "$out/"
mkdir -p "$out/phonon" "$out/pdf"
voice=web/node_modules/phonon-tts
cp -R "$voice"/*.js "$voice"/gpu "$voice"/wasm "$voice"/wasm-threads "$out/phonon/"
pdf=web/node_modules/pdfjs-dist
cp "$pdf"/build/pdf.min.mjs "$pdf"/build/pdf.worker.min.mjs "$out/pdf/"
cp -R "$pdf"/wasm "$out/pdf/"
# QuickJS runs scripts inside PDFs, which the page never does.
rm "$out"/pdf/wasm/quickjs-eval.* "$out"/pdf/wasm/LICENSE*

# Every licence in one file, because a web server would offer the separate ones as downloads.
for f in LICENSE third_party/README.md third_party/[!R]* "$voice"/LICENSE-* "$voice"/THIRD_PARTY_LICENSES.md "$pdf"/LICENSE "$pdf"/wasm/LICENSE*; do
    printf '\n======== %s ========\n\n' "${f#web/node_modules/}"
    cat "$f"
done > "$out/licences.txt"

# The service worker keeps these from the first visit on, and the voice's own builds once one is used.
cd "$out"
files=$(find . -type f ! -name sw.js ! -path './phonon/wasm*' ! -path './pdf/wasm/*' ! -name licences.txt | sed 's|^\./||' | sort)
list=$(printf '"%s",' ./ $files)
version=tomehum-$(cat $files | shasum -a 256 | cut -c1-12)
sed -e "s|%VERSION%|$version|" -e "s|%FILES%|[${list%,}]|" sw.js > sw.new
mv sw.new sw.js
echo "ok: build/web, $(du -sh . | cut -f1 | tr -d ' ')"
