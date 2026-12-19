#!/usr/bin/env bash
set -euo pipefail
mkdir -p proof
if [[ $BPS_PLATFORM == android ]]; then
  ANDROID_DEVICE_ID=$(adb get-serialno)
  export ANDROID_DEVICE_ID
  digest=${ANDROID_SHA256:?}
else
  IOS_DEVICE_ID=$(xcrun simctl list devices available -j | jq -er '[.devices | to_entries[] | select(.key | contains("iOS")) | .value[] | select(.name | startswith("iPhone"))][0].udid')
  export IOS_DEVICE_ID
  xcrun simctl bootstatus "$IOS_DEVICE_ID" -b
  digest=${IOS_SHA256:?}
fi
for theme in light dark; do
  if [[ $BPS_PLATFORM == android ]]; then
    mode=no
    if [[ $theme == dark ]]; then mode=yes; fi
    adb shell cmd uimode night "$mode"
  else
    xcrun simctl ui "$IOS_DEVICE_ID" appearance "$theme"
  fi
  export COMPANION_THEME=$theme
  BPS_RUN_DIR=$(mktemp -d)
  export BPS_RUN_DIR
  result=0
  pnpm exec wdio run ./wdio.companion.conf.ts || result=$?
  if [[ -f $BPS_RUN_DIR/failures.ndjson ]]; then
    cp "$BPS_RUN_DIR/failures.ndjson" "proof/$theme.ndjson"
    result=1
  fi
  jq -n --arg sha "$GITHUB_SHA" --arg build "$digest" --arg theme "$theme" --arg platform "$BPS_PLATFORM" --argjson code "$result" '{sha:$sha,build:$build,platform:$platform,theme:$theme,exitCode:$code}' >"proof/$theme.json"
  if (( result != 0 )); then exit "$result"; fi
done
