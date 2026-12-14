#!/bin/sh
# Type-checks dist/apple/OuroTokens.swift in Swift 6 mode, then compiles it with
# apple/check/main.swift and runs that: named tokens must resolve to web's values. macOS only.
set -eu
cd "$(dirname "$0")/.."
swiftc -typecheck -swift-version 6 dist/apple/OuroTokens.swift
echo "ok    swiftc -typecheck -swift-version 6 dist/apple/OuroTokens.swift"
mkdir -p apple/check/.build
swiftc -swift-version 6 dist/apple/OuroTokens.swift apple/check/main.swift -o apple/check/.build/ouro-tokens-check
apple/check/.build/ouro-tokens-check

# The one action model: build the shopping fixture's generated Swift (App Intents, Button(intent:), Reins) against
# OuroReins from a pinned ouro-ui-apple release, with warnings as errors, and run its checks (apple/actions-check).
# Not quiet: a quiet build hides the line that failed it.
rm -rf apple/actions-check/Sources/ActionsCheck/Generated
mkdir -p apple/actions-check/Sources/ActionsCheck/Generated
cp test/fixtures/actions/generated/OuroActions.swift test/fixtures/actions/generated/OuroActionsReins.swift apple/actions-check/Sources/ActionsCheck/Generated/
(cd apple/actions-check && swift run ActionsCheck)

# Type-check OuroActions.swift with the fixture's entity: for iOS 18 with no warning, as the build above does for
# macOS 15, and for iOS 17 and macOS 14, the guide's floor, where it must build and its fallback warns once (#214).
actions=test/fixtures/actions/generated/OuroActions.swift
entity=apple/actions-check/Sources/ActionsCheck/Entity.swift
ios=$(xcrun --sdk iphoneos --show-sdk-path)
swiftc -typecheck -swift-version 6 -warnings-as-errors -sdk "$ios" -target arm64-apple-ios18.0 "$actions" "$entity"
echo "ok    OuroActions.swift builds for iOS 18 with no warning"
swiftc -typecheck -swift-version 6 -suppress-warnings -sdk "$ios" -target arm64-apple-ios17.0 "$actions" "$entity"
swiftc -typecheck -swift-version 6 -suppress-warnings -target arm64-apple-macos14.0 "$actions" "$entity"
echo "ok    OuroActions.swift builds for iOS 17 and macOS 14"
