#!/bin/sh
# Builds and locally signs build/Bloodbook.app.
set -eu
cd "$(dirname "$0")"
export PATH="$HOME/.blood/bin:$PATH"
app=build/Bloodbook.app
rm -rf "$app"
mkdir -p "$app/Contents/MacOS"
cp Info.plist "$app/Contents/"
blood build bloodbook.main --opt 1 --lto thin -o "$app/Contents/MacOS/bloodbook"
codesign --force --sign - "$app"
