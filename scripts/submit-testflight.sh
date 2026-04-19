#!/usr/bin/env bash
# submit-testflight.sh — One-command TestFlight submission for Tavril
# Usage: bash scripts/submit-testflight.sh
set -euo pipefail

BLUE='\033[0;34m'
GREEN='\033[0;32m'
RED='\033[0;31m'
YELLOW='\033[1;33m'
NC='\033[0m'

step() { echo -e "\n${BLUE}==> $1${NC}"; }
ok()   { echo -e "${GREEN}  OK: $1${NC}"; }
warn() { echo -e "${YELLOW}  WARN: $1${NC}"; }
die()  { echo -e "${RED}  ERROR: $1${NC}"; exit 1; }

step "Checking prerequisites"

if ! command -v eas &>/dev/null; then
  die "EAS CLI not found. Install with: npm install -g eas-cli"
fi

EAS_VERSION=$(eas --version 2>/dev/null | head -1 || echo "unknown")
ok "EAS CLI found: $EAS_VERSION"

step "Verifying EAS authentication"
if ! eas whoami &>/dev/null; then
  echo "Not logged in. Running 'eas login'..."
  eas login
fi
EAS_USER=$(eas whoami 2>/dev/null || echo "unknown")
ok "Authenticated as: $EAS_USER"

step "Pre-flight checks"

if [[ ! -f "app.json" ]]; then
  die "app.json not found. Run this script from the repo root."
fi

if [[ ! -f "eas.json" ]]; then
  die "eas.json not found. Run this script from the repo root."
fi

BUNDLE_ID=$(node -e "const a=require('./app.json'); console.log(a.expo.ios.bundleIdentifier)" 2>/dev/null || echo "unknown")
VERSION=$(node -e "const a=require('./app.json'); console.log(a.expo.version)" 2>/dev/null || echo "unknown")
BUILD_NUM=$(node -e "const a=require('./app.json'); console.log(a.expo.ios.buildNumber)" 2>/dev/null || echo "unknown")

ok "Bundle ID : $BUNDLE_ID"
ok "Version   : $VERSION ($BUILD_NUM)"

# Warn if ASC App ID is still TBD
if grep -q '"TBD' eas.json; then
  warn "eas.json still has TBD placeholders for ascAppId / appleTeamId."
  warn "Fill them in before submitting to App Store Connect."
  warn "Continuing with build only — submit step may fail if TBD values remain."
fi

step "Building for production (iOS)"
echo "This will take 10–20 minutes. Grab a coffee."
echo ""
eas build --platform ios --profile production --non-interactive

step "Submitting to TestFlight"
echo "Uploading the latest build to App Store Connect / TestFlight..."
eas submit --platform ios --latest --non-interactive || {
  warn "Submit failed — likely because ascAppId or appleTeamId is TBD in eas.json."
  warn "Steps to fix:"
  warn "  1. Go to appstoreconnect.apple.com and create a new App record for Tavril."
  warn "  2. Copy the App ID (10-digit number) into eas.json > submit.production.ios.ascAppId"
  warn "  3. Get your Team ID from developer.apple.com > Account > Membership"
  warn "  4. Copy it into eas.json > submit.production.ios.appleTeamId"
  warn "  5. Re-run: eas submit --platform ios --latest"
  exit 1
}

step "Done!"
echo ""
echo -e "${GREEN}Build submitted to TestFlight.${NC}"
echo ""
echo "Next steps:"
echo "  1. Go to appstoreconnect.apple.com > TestFlight"
echo "  2. Wait ~15 minutes for Apple processing"
echo "  3. Add yourself as an internal tester"
echo "  4. For external testers: Add > TestFlight Public Link"
echo ""
echo "TestFlight public link URL is shown in App Store Connect > TestFlight > Public Link."
