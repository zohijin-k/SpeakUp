#!/bin/bash
set -eu
cd "$(dirname "$0")/.."
app=build/SpeakUp.app
mkdir -p "$app/Contents/MacOS" "$app/Contents/Resources" build/SpeakUp.iconset
cache=${SWIFT_MODULECACHE_PATH:-"$PWD/build/swift-modules"}
xcrun swift -module-cache-path "$cache" macos/icon.swift build/SpeakUp.iconset
iconutil -c icns build/SpeakUp.iconset -o "$app/Contents/Resources/SpeakUp.icns"
xcrun swiftc -module-cache-path "$cache" -parse-as-library macos/WindowSizeControl.swift macos/StudyWindow.swift macos/SpeakUp.swift -o "$app/Contents/MacOS/SpeakUp"
cat > "$app/Contents/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
 <key>CFBundleExecutable</key><string>SpeakUp</string>
 <key>CFBundleName</key><string>SpeakUp</string>
 <key>CFBundleIdentifier</key><string>io.github.zohijink.speakup</string>
 <key>CFBundleVersion</key><string>2</string>
 <key>CFBundleShortVersionString</key><string>1.1</string>
 <key>CFBundlePackageType</key><string>APPL</string>
 <key>CFBundleIconFile</key><string>SpeakUp.icns</string>
 <key>NSMicrophoneUsageDescription</key><string>말하기 연습에서 시작한 답변을 녹음하고 이 Mac에서 분석합니다.</string>
 <key>NSCameraUsageDescription</key><string>카메라 또는 아바타 연습을 선택하면 영상 입력을 사용합니다.</string>
 <key>NSHighResolutionCapable</key><true/>
</dict></plist>
PLIST
plutil -insert SpeakUpRoot -string "$PWD" "$app/Contents/Info.plist"
codesign --force --sign - "$app"
codesign --verify --strict "$app"
