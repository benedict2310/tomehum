#!/bin/sh
# Builds the voice engine, Gradium's Phonon runtime, into vendor/lib. Needs Rust.
set -eu
cd "$(dirname "$0")/.."
commit=c2d75f7
src=vendor/xn-ptts
mkdir -p vendor/lib
if [ ! -d "$src" ]; then
    git clone -q https://github.com/gradium-ai/xn-ptts "$src"
    git -C "$src" checkout -q "$commit"
    git -C "$src" apply "$PWD/engine/ptts-cpu.patch"
fi
(cd "$src" && cargo build --release --locked -p ptts-ffi --features cpu-engine,accelerate,kai)
cp "$src/target/release/libptts_ffi.a" vendor/lib/
