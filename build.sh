#!/bin/sh
# Builds and locally signs build/Audibook.app.
set -eu
cd "$(dirname "$0")"
export PATH="$HOME/.blood/bin:$PATH"
app=build/Audibook.app
rm -rf "$app"
mkdir -p "$app/Contents/MacOS"
cp Info.plist "$app/Contents/"
blood build bloodbook.main --opt 1 --lto thin -o "$app/Contents/MacOS/audibook"
codesign --force --sign - "$app"
