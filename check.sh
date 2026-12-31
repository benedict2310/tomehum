#!/bin/sh
# Checks, lints and tests everything. `blood check` on its own also reaches unused parts of the objc package.
set -eu
cd "$(dirname "$0")"
export PATH="$HOME/.blood/bin:$PATH"
files=$(ls *.blood kit/*.blood book/*.blood | grep -v "^package.blood")
blood check $files
# The voice test needs the fast voice, 65 MB.
voice=vendor/voices/en
mkdir -p "$voice"
for f in config.json tokenizer.json default-voice.safetensors model.q8.gguf; do
    [ -f "$voice/$f" ] && continue
    curl -fsSL -o "$voice/$f.part" "https://huggingface.co/gradium/phonon-31m-en/resolve/92741c5b07d085ff840e26fea8ce43110b87852f/$f"
    mv "$voice/$f.part" "$voice/$f"
done
blood test voice_tests.blood kit/*_tests.blood book/*_tests.blood
# Last, because it fails on seven definitions in Blood's own objc package (see BloodKit's AGENTS.md).
blood lint $files
