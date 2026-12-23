#!/bin/bash
set -eu
cd "$(dirname "$0")/.."
mkdir -p build
xcrun swiftc -module-cache-path "${SWIFT_MODULECACHE_PATH:-build/swift-modules}" -parse-as-library \
    -D STUDY_TESTS macos/WindowSizeControl.swift macos/StudyWindow.swift macos/tests/WindowTest.swift -o build/StudyWindowTest
python3 macos/tests/window_fixture.py
