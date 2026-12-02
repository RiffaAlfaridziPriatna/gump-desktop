#!/usr/bin/env bash
set -euo pipefail
# Keep 022 so xcodebuild/codesign emit world-readable bundle files for App Store .pkg;
# RUN_DIR stays 0700 via mktemp -d.
umask 022

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "${SCRIPT_DIR}/common.sh"

ARCHIVE_ONLY=false
if [[ "$#" -gt 0 ]]; then
  [[ "$#" -eq 1 && "$1" == --archive-only ]] || die "App Store builds accept only --archive-only; staging/local are not supported."
  ARCHIVE_ONLY=true
fi
[[ "${GUMP_ENV:-prod}" == prod ]] || die "App Store builds require GUMP_ENV=prod."
load_gump_env prod
[[ "${GUMP_ENV:-}" == prod ]] || die "The production env file must not override GUMP_ENV."
[[ -n "${API_BASE_URL:-}" ]] || die "API_BASE_URL is required for App Store builds."
[[ -z "${SKIP_BUNDLING:-}" ]] || die "SKIP_BUNDLING must be unset for App Store builds."
export NODE_ENV=production FORCE_BUNDLING=1
export APP_BUILD_NUMBER="${APP_BUILD_NUMBER:-1}"
[[ "$APP_BUILD_NUMBER" =~ ^[1-9][0-9]{0,3}(\.[0-9]{1,2}){0,2}$ ]] || die "APP_BUILD_NUMBER must have a positive 1-4 digit major and up to two 1-2 digit components."
ensure_app_build_identity macos
[[ "$APP_VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || die "VERSION.macos must be a three-component numeric version."

[[ "$(uname -s)" == Darwin ]] || die "App Store archives require macOS."
for command_name in xcodebuild xcrun python3 security codesign otool; do
  require_command "$command_name"
done
[[ -f "${ROOT_DIR}/macos/Pods/Target Support Files/Pods-GumpDesktop-macOS/Pods-GumpDesktop-macOS.appstore.xcconfig" ]] || die "AppStore Pods configuration missing. Run: pod install --project-directory=macos"
cmp -s "${ROOT_DIR}/macos/Podfile.lock" "${ROOT_DIR}/macos/Pods/Manifest.lock" || die "Pods are out of sync. Run: pod install --project-directory=macos"
security find-identity -v -p codesigning | grep -Eq 'Apple Development:|Apple Distribution:|3rd Party Mac Developer Application:' || die "No usable Apple signing identity found. Configure the company team in Xcode Settings > Accounts."

AUTH_ARGS=(-allowProvisioningUpdates)
if [[ -n "${APPLE_API_KEY_PATH:-}${APPLE_API_KEY_ID:-}${APPLE_API_ISSUER_ID:-}" ]]; then
  [[ -n "${APPLE_API_KEY_PATH:-}" && -n "${APPLE_API_KEY_ID:-}" && -n "${APPLE_API_ISSUER_ID:-}" ]] || die "API authentication requires APPLE_API_KEY_PATH, APPLE_API_KEY_ID and APPLE_API_ISSUER_ID together."
  [[ -f "$APPLE_API_KEY_PATH" && -r "$APPLE_API_KEY_PATH" ]] || die "The configured App Store Connect API key file is not readable."
  [[ "$APPLE_API_KEY_ID" =~ ^[A-Za-z0-9]{10}$ ]] || die "Invalid App Store Connect API key identifier."
  [[ "$APPLE_API_ISSUER_ID" =~ ^[A-Fa-f0-9]{8}-[A-Fa-f0-9]{4}-[A-Fa-f0-9]{4}-[A-Fa-f0-9]{4}-[A-Fa-f0-9]{12}$ ]] || die "Invalid App Store Connect API issuer identifier."
  AUTH_ARGS+=(-authenticationKeyPath "$APPLE_API_KEY_PATH" -authenticationKeyID "$APPLE_API_KEY_ID" -authenticationKeyIssuerID "$APPLE_API_ISSUER_ID")
  log "Using configured App Store Connect API authentication."
else
  log "Using the company account configured in Xcode Settings > Accounts."
fi

TEAM_ID="${APPLE_TEAM_ID:-FWQ2YTUNN4}"
[[ "$TEAM_ID" == FWQ2YTUNN4 ]] || die "This App Store workflow requires the Gump company team."
bash "${SCRIPT_DIR}/verify-macos-resources.sh"
STORE_OUT="${GUMP_DIST_DIR}/appstore"
ensure_dir "$STORE_OUT"
RUN_DIR="$(mktemp -d "${STORE_OUT}/run.XXXXXX")"
ARCHIVE_PATH="${RUN_DIR}/Gump.xcarchive"
export APPSTORE_EXPECTED_VERSION="$APP_VERSION"

run_xcode() {
  local phase="$1"
  shift
  local raw_log="${RUN_DIR}/${phase}.raw.log"
  local log_file="${RUN_DIR}/${phase}.log"
  local status=0
  log "${phase} started; log: ${log_file}"
  xcodebuild "$@" >"$raw_log" 2>&1 || status=$?
  python3 - "$raw_log" "$log_file" <<'PY'
import os
from pathlib import Path
import sys

raw = Path(sys.argv[1])
text = raw.read_text(errors="replace")
for key in ("APPLE_API_KEY_PATH", "APPLE_API_KEY_ID", "APPLE_API_ISSUER_ID", "APPLE_APP_SPECIFIC_PASSWORD"):
    value = os.environ.get(key)
    if value:
        text = text.replace(value, "[REDACTED]")
Path(sys.argv[2]).write_text(text)
raw.unlink()
PY
  if [[ "$status" -ne 0 ]]; then
    tail -n 35 "$log_file"
    die "${phase} failed (exit ${status}). Archive/logs retained at ${RUN_DIR}; no subsequent stage ran."
  fi
  log "${phase} succeeded."
}

run_xcode archive \
  -workspace "${ROOT_DIR}/macos/GumpDesktop.xcworkspace" \
  -scheme GumpDesktop-macOS -configuration AppStore \
  -destination 'generic/platform=macOS' \
  -derivedDataPath "${BUILD_DIR}/macos-appstore" \
  -archivePath "$ARCHIVE_PATH" \
  "${AUTH_ARGS[@]}" -quiet \
  DEVELOPMENT_TEAM="$TEAM_ID" CODE_SIGN_STYLE=Automatic \
  CURRENT_PROJECT_VERSION="$APP_BUILD_NUMBER" MARKETING_VERSION="$APP_VERSION" \
  APP_VERSION="$APP_VERSION" APP_BUILD_ID=prod GIT_SHA="$GIT_SHA" \
  EXTRA_PACKAGER_ARGS="$EXTRA_PACKAGER_ARGS" archive

python3 "${SCRIPT_DIR}/verify-macos-appstore.py" "$ARCHIVE_PATH"
if [[ "$ARCHIVE_ONLY" == true ]]; then
  log "Validated archive retained at ${ARCHIVE_PATH}. No upload requested."
  exit 0
fi

python3 - "${RUN_DIR}/ExportOptions.plist" "$TEAM_ID" <<'PY'
import plistlib
import sys

with open(sys.argv[1], "wb") as output:
    plistlib.dump({
        "method": "app-store-connect",
        "destination": "upload",
        "teamID": sys.argv[2],
        "signingStyle": "automatic",
        "manageAppVersionAndBuildNumber": True,
        "testFlightInternalTestingOnly": False,
        "uploadSymbols": True,
    }, output)
PY

run_xcode upload -exportArchive -archivePath "$ARCHIVE_PATH" \
  -exportOptionsPlist "${RUN_DIR}/ExportOptions.plist" \
  -exportPath "${RUN_DIR}/export" "${AUTH_ARGS[@]}" -quiet

log "Upload accepted. Apple must finish processing before the build appears in TestFlight/App Store Connect."
log "Xcode manages the uploaded build number; consult App Store Connect and ${RUN_DIR}/upload.log for the final value."
log "No App Review submission or publication was performed. Artifacts: ${RUN_DIR}"
