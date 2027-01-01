#!/bin/sh
# Builds and locally signs build/Tomehum.app.
set -eu
cd "$(dirname "$0")"
export PATH="$HOME/.blood/bin:$PATH"
app=build/Tomehum.app
rm -rf "$app"
mkdir -p "$app/Contents/MacOS"
cp Info.plist "$app/Contents/"
blood build tomehum.main --opt 1 --lto thin -o "$app/Contents/MacOS/tomehum"
codesign --force --sign - "$app"
