#!/bin/sh
# Builds both voice engines into vendor/lib for this Mac's processor. Needs Rust and CMake.
set -eu
cd "$(dirname "$0")/.."
export MACOSX_DEPLOYMENT_TARGET=15.0
root=$PWD
# Outside the package, because Blood refuses the symbolic links in these sources.
cache=${BLOODBOOK_ENGINES:-$HOME/Library/Caches/bloodbook-engines}
mkdir -p vendor/lib "$cache"

# fetch FOLDER URL COMMIT
fetch() {
    [ -d "$1" ] && return
    git clone -q "$2" "$1"
    git -C "$1" checkout -q "$3"
}

# The fast voice: Gradium's Phonon runtime.
fast=$cache/xn-ptts
if [ ! -d "$fast" ]; then
    fetch "$fast" https://github.com/gradium-ai/xn-ptts c2d75f7
    git -C "$fast" apply "$root/engine/ptts-cpu.patch"
fi
(cd "$fast" && cargo build --release --locked -p ptts-ffi --features cpu-engine,accelerate,kai)
cp "$fast/target/release/libptts_ffi.a" vendor/lib/

# The rich voice: ZONOS3-Mini in audio.cpp.
rich=$cache/audio.cpp
fetch "$rich" https://github.com/0xShug0/audio.cpp 6c13bcf
cmake -S "$rich" -B "$rich/build" -DCMAKE_BUILD_TYPE=Release -DCMAKE_OSX_DEPLOYMENT_TARGET=15.0 \
    -DAUDIOCPP_BUILD_C_API=ON -DAUDIOCPP_BUILD_C_API_STATIC=ON -DAUDIOCPP_MODEL_SET=custom -DAUDIOCPP_MODELS=zonos3 -DAUDIOCPP_DEPLOYMENT_BUILD=ON \
    -DBUILD_SHARED_LIBS=OFF -DENGINE_ENABLE_OPENMP=OFF -DGGML_OPENMP=OFF -DENGINE_ENABLE_METAL=OFF
cmake --build "$rich/build" --target audiocpp_static -j 6
find "$rich/build" -name '*.a' -exec libtool -static -o vendor/lib/libaudiocpp.a {} +
