#!/bin/sh
# Checks, lints and tests everything. `blood check` on its own also reaches unused parts of the objc package.
set -eu
cd "$(dirname "$0")"
export PATH="$HOME/.blood/bin:$PATH"
files=$(ls *.blood kit/*.blood book/*.blood | grep -v "^package.blood")
blood check $files
blood test voice_tests.blood kit/*_tests.blood book/*_tests.blood
# Last, because it fails on seven definitions in Blood's own objc package (see BloodKit's AGENTS.md).
blood lint $files
