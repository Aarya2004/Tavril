#!/usr/bin/env bash
# generate-screenshots.sh — Capture App Store screenshots via Simulator
# Usage: bash scripts/generate-screenshots.sh
#
# Requires: Xcode + Simulator, xcrun simctl, Expo dev build on simulator
# Screenshots saved to: screenshots/ directory

set -euo pipefail

BLUE='\033[0;34m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m'

step()  { echo -e "\n${BLUE}==> $1${NC}"; }
ok()    { echo -e "${GREEN}  OK: $1${NC}"; }
warn()  { echo -e "${YELLOW}  WARN: $1${NC}"; }

SCREENSHOT_DIR="./screenshots"
mkdir -p "$SCREENSHOT_DIR"

# iPhone 15 Pro simulator UDID (or "booted" to use whatever is running)
DEVICE="iPhone 15 Pro"

step "Finding $DEVICE simulator"
UDID=$(xcrun simctl list devices available | grep "$DEVICE" | grep -v "Plus\|Max" | head -1 | awk -F '[()]' '{print $2}')
if [[ -z "$UDID" ]]; then
  warn "Could not find '$DEVICE'. Falling back to booted device."
  UDID="booted"
else
  ok "Found simulator: $UDID"
fi

step "Booting simulator"
xcrun simctl boot "$UDID" 2>/dev/null || true
open -a Simulator 2>/dev/null || true
sleep 3

take_screenshot() {
  local name="$1"
  local path="$SCREENSHOT_DIR/${name}.png"
  xcrun simctl io "$UDID" screenshot "$path"
  ok "Saved: $path"
}

step "Instructions"
echo ""
echo "The Simulator is now open. For each screenshot listed below:"
echo "  1. Navigate to the described screen in Tavril"
echo "  2. Press ENTER in this terminal to capture"
echo ""
echo "Screens to capture:"
echo "  1. Welcome / loading screen"
echo "  2. Wellness disclaimer modal"
echo "  3. Main call screen (idle state)"
echo "  4. Active call with interaction alert visible"
echo "  5. Function trace panel showing reasoning steps"
echo ""

SCREENS=(
  "01_welcome"
  "02_wellness_disclaimer"
  "03_call_idle"
  "04_interaction_alert"
  "05_function_trace"
)

LABELS=(
  "Welcome / loading screen"
  "Wellness disclaimer modal"
  "Main call screen — idle"
  "Active call with interaction alert"
  "Function trace panel"
)

for i in "${!SCREENS[@]}"; do
  echo -e "${BLUE}Screen $((i+1))/5: ${LABELS[$i]}${NC}"
  echo -n "  Navigate to this screen, then press ENTER to capture... "
  read -r _
  take_screenshot "${SCREENS[$i]}"
done

step "Done!"
echo ""
echo "Screenshots saved to: $SCREENSHOT_DIR/"
echo ""
echo "Upload specs for App Store Connect:"
echo "  iPhone 6.7\" (iPhone 15 Pro Max): 1290x2796 px"
echo "  iPad Pro 12.9\" (6th gen):        2048x2732 px"
echo ""
echo "If your screenshots need resizing, use ImageMagick:"
echo "  brew install imagemagick"
echo "  convert input.png -resize 1290x2796^ -gravity center -extent 1290x2796 output.png"
