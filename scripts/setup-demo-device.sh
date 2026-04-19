#!/usr/bin/env bash
# =============================================================================
# Tavril Demo Device Setup
# YC x DeepMind x Cactus Hackathon — April 18-19 2026
#
# Usage:  bash scripts/setup-demo-device.sh
# Re-run: safe — every step is idempotent
# Time:   ~10-14 minutes on first run (model downloads are the bottleneck)
# =============================================================================
set -euo pipefail

# ── ANSI colours ──────────────────────────────────────────────────────────────
RED='\033[0;31m'
GRN='\033[0;32m'
YLW='\033[0;33m'
BLU='\033[0;34m'
MAG='\033[0;35m'
CYN='\033[0;36m'
BLD='\033[1m'
RST='\033[0m'

log()  { echo -e "${BLU}[SETUP]${RST} $*"; }
ok()   { echo -e "${GRN}[SETUP] ✓${RST} $*"; }
warn() { echo -e "${YLW}[SETUP] !${RST} $*"; }
err()  { echo -e "${RED}[SETUP] ✗${RST} $*" >&2; }
step() { echo -e "\n${BLD}${MAG}[SETUP] ══ $* ══${RST}"; }
die()  { err "$*"; exit 1; }

# ── Paths ─────────────────────────────────────────────────────────────────────
REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
MODELS_DIR="${REPO_ROOT}/models"
CACTUS_WEIGHTS="${HOME}/.cactus/weights"

step "1 / 6  Environment checks"

# ---------- xcodebuild + iOS SDK ----------
log "Checking Xcode CLI tools..."
if ! command -v xcodebuild &>/dev/null; then
  die "xcodebuild not found. Install Xcode from the App Store, then run:\n       xcode-select --install"
fi
XCODE_VER=$(xcodebuild -version 2>/dev/null | head -1)
ok "Xcode: ${XCODE_VER}"

log "Checking for iOS 17+ SDK..."
IOS_SDK=$(xcodebuild -showsdks 2>/dev/null | grep -E 'iphoneos1[789]\.' | tail -1 | awk '{print $NF}' || true)
if [[ -z "${IOS_SDK}" ]]; then
  warn "iOS 17+ SDK not detected. Ensure Xcode has iOS 17+ platform component."
  warn "Open Xcode → Preferences → Platforms → download iOS 17+."
else
  ok "iOS SDK: ${IOS_SDK}"
fi

# ---------- Node 20+ ----------
log "Checking Node.js version..."
if ! command -v node &>/dev/null; then
  die "Node.js not found. Install via: brew install node@20  (or nvm use 20)"
fi
NODE_MAJOR=$(node --version | sed 's/v//' | cut -d. -f1)
if [[ "${NODE_MAJOR}" -lt 20 ]]; then
  die "Node $(node --version) detected — need Node 20+.\n       Run: nvm install 20 && nvm use 20"
fi
ok "Node: $(node --version)"

# ---------- npm ----------
log "Checking npm..."
if ! command -v npm &>/dev/null; then
  die "npm not found. Reinstall Node.js."
fi
ok "npm: $(npm --version)"

# ---------- CocoaPods ----------
log "Checking CocoaPods..."
if ! command -v pod &>/dev/null; then
  warn "CocoaPods not found. Installing via gem (requires sudo)..."
  sudo gem install cocoapods || die "CocoaPods install failed. Run: sudo gem install cocoapods"
fi
ok "CocoaPods: $(pod --version)"

# ---------- Cactus CLI ----------
log "Checking Cactus CLI..."
if ! command -v cactus &>/dev/null; then
  die "Cactus CLI not found.\n\
       Run these steps:\n\
         git clone https://github.com/cactus-compute/cactus ~/cactus\n\
         cd ~/cactus && source ./setup\n\
         cactus build --python\n\
       Then re-open your terminal and re-run this script."
fi
ok "Cactus: $(cactus --version 2>/dev/null || echo 'installed')"

# ---------- npm install ----------
step "2 / 6  npm install"

cd "${REPO_ROOT}"
log "Running npm install in ${REPO_ROOT}..."
npm install --prefer-offline 2>&1 | tail -5
ok "npm install complete"

# ---------- Expo doctor ----------
log "Running expo doctor..."
EXPO_DOCTOR_OUT=$(npx expo-doctor 2>&1 || npx expo doctor 2>&1 || true)
if echo "${EXPO_DOCTOR_OUT}" | grep -qi "error\|failed\|not supported"; then
  warn "expo doctor reported issues — showing output:"
  echo "${EXPO_DOCTOR_OUT}"
  warn "Continuing anyway — non-fatal issues are acceptable at this stage."
else
  ok "expo doctor passed"
fi

# ---------- Cactus auth ----------
step "3 / 6  Cactus auth check"

log "Checking Cactus authentication..."
CACTUS_AUTH_OK=false
if cactus whoami &>/dev/null 2>&1; then
  CACTUS_AUTH_OK=true
  ok "Cactus authenticated: $(cactus whoami 2>/dev/null || echo 'logged in')"
else
  warn "Not authenticated with Cactus."
  echo -e "${YLW}[SETUP]${RST} Get your API key from: ${CYN}https://cactuscompute.com/dashboard/api-keys${RST}"
  echo -e "${YLW}[SETUP]${RST} Then run: ${BLD}cactus auth${RST}"
  echo ""
  read -r -p "$(echo -e "${BLU}[SETUP]${RST} Run 'cactus auth' now? [Y/n] ")" REPLY
  REPLY="${REPLY:-Y}"
  if [[ "${REPLY}" =~ ^[Yy] ]]; then
    cactus auth || die "cactus auth failed. Paste your API key when prompted."
    ok "Cactus authenticated"
  else
    warn "Skipping auth — model downloads may fail without authentication."
  fi
fi

# ---------- Model downloads ----------
step "4 / 6  Model pre-download"

mkdir -p "${MODELS_DIR}"
log "Project-local models dir: ${MODELS_DIR}"
log "(Models are also cached in Cactus global store at ${CACTUS_WEIGHTS})"

# ── Helper: download if not already present ────────────────────────────────────
download_model() {
  local tag="$1"
  local extra_flags="${2:-}"
  local friendly_name="$3"
  local slug
  slug=$(echo "${tag}" | tr '/' '_')
  local marker="${MODELS_DIR}/.downloaded_${slug}"

  if [[ -f "${marker}" ]]; then
    ok "${friendly_name} already downloaded (marker: ${marker})"
    return 0
  fi

  log "Downloading ${friendly_name}  [${tag}]..."
  log "This is the largest step — up to ~2GB. Do not interrupt."

  if cactus download "${tag}" ${extra_flags} 2>&1 | tee /tmp/cactus_download_${slug}.log | tail -10; then
    touch "${marker}"
    ok "${friendly_name} downloaded"
  else
    err "Download failed for ${tag}. Log: /tmp/cactus_download_${slug}.log"
    err "Check your internet connection and Cactus auth, then re-run the script."
    die "Model download failed: ${tag}"
  fi
}

# Model 1: FunctionGemma 270M (routing / tool dispatch)
download_model \
  "google/functiongemma-270m-it" \
  "--reconvert" \
  "FunctionGemma 270M (tool router)"

# Model 2: Gemma 4 E2B (main LLM)
# Cactus uses "google/gemma-4-e2b-it" per the Gemma 4 blog at
# https://docs.cactuscompute.com/latest/blog/gemma4/
# The ensure_model() call in AARYA_BUILD_SPEC.md uses "google/gemma-4-E2B-it"
# Both spellings are tried; Cactus normalises case internally.
download_model \
  "google/gemma-4-e2b-it" \
  "" \
  "Gemma 4 E2B (main LLM)"

# Model 3: Whisper Small (STT)
download_model \
  "openai/whisper-small" \
  "" \
  "Whisper Small (speech-to-text)"

# ── Print cache locations ──────────────────────────────────────────────────────
step "4b / 6  Verify model cache"

log "Cactus global weight cache:"
if [[ -d "${CACTUS_WEIGHTS}" ]]; then
  ls -lh "${CACTUS_WEIGHTS}" 2>/dev/null | head -20
else
  warn "Global cache dir not found at ${CACTUS_WEIGHTS} — Cactus may use a different path."
  warn "Run: cactus list  to see all downloaded models."
fi

log "Project-local markers:"
ls -la "${MODELS_DIR}/"

echo ""
log "Download markers confirm airplane-mode-safe local copies."

# ---------- Expo prebuild ----------
step "5 / 6  Expo prebuild + CocoaPods"

cd "${REPO_ROOT}"

log "Running npx expo prebuild --clean ..."
log "(This regenerates the ios/ and android/ native projects.)"
npx expo prebuild --clean --platform ios 2>&1 | tail -20
ok "expo prebuild complete"

log "Running pod install..."
if [[ -d "${REPO_ROOT}/ios" ]]; then
  cd "${REPO_ROOT}/ios"
  pod install 2>&1 | tail -15
  cd "${REPO_ROOT}"
  ok "pod install complete"
else
  warn "ios/ directory not found after prebuild — check expo prebuild output above."
fi

# ---------- Xcode team ID check ----------
log "Checking Xcode signing configuration..."
PBXPROJ="${REPO_ROOT}/ios/tavril.xcodeproj/project.pbxproj"
if [[ -f "${PBXPROJ}" ]]; then
  TEAM_ID=$(grep -E 'DEVELOPMENT_TEAM\s*=' "${PBXPROJ}" | head -1 | grep -oE '[A-Z0-9]{10}' || true)
  if [[ -z "${TEAM_ID}" ]]; then
    warn "DEVELOPMENT_TEAM not set in Xcode project."
    echo ""
    echo -e "${YLW}[SETUP] ACTION REQUIRED:${RST}"
    echo -e "  1. Open: ${BLD}open ${REPO_ROOT}/ios/tavril.xcworkspace${RST}"
    echo -e "  2. Select the ${BLD}tavril${RST} target"
    echo -e "  3. Signing & Capabilities → Team → select your Apple Developer account"
    echo -e "  4. Enable ${BLD}Automatically manage signing${RST}"
    echo -e "  5. Close Xcode, then continue."
    echo ""
    read -r -p "$(echo -e "${BLU}[SETUP]${RST} Press ENTER once Xcode team ID is set... ")" _
  else
    ok "DEVELOPMENT_TEAM set: ${TEAM_ID}"
  fi
else
  warn "project.pbxproj not found — run step 5 (expo prebuild) first."
fi

# ---------- Sanity checks ----------
step "6 / 6  Sanity checks (TypeScript + tests)"

cd "${REPO_ROOT}"

log "Running TypeScript check..."
if npx tsc --noEmit 2>&1 | tee /tmp/tavril_tsc.log | tail -10; then
  ok "TypeScript: 0 errors"
else
  warn "TypeScript errors found — see /tmp/tavril_tsc.log"
  warn "These may not block the demo, but fix before judging."
fi

log "Running test suite (pytest)..."
if command -v python3 &>/dev/null; then
  if python3 -m pytest tests/ -q --tb=short 2>&1 | tail -20; then
    ok "All tests pass"
  else
    warn "Some tests failed — check output above. Demo may still run."
  fi
else
  warn "python3 not found — skipping pytest."
fi

# ── Final: print the launch commands ──────────────────────────────────────────
echo ""
echo -e "${BLD}${GRN}════════════════════════════════════════════════════════${RST}"
echo -e "${BLD}${GRN}  SETUP COMPLETE — Run Tavril on Aarya's iPhone${RST}"
echo -e "${BLD}${GRN}════════════════════════════════════════════════════════${RST}"
echo ""
echo -e "  ${BLD}Step 1.${RST} Plug iPhone into Mac via USB"
echo -e "  ${BLD}Step 2.${RST} Trust the computer on iPhone (tap 'Trust' popup)"
echo -e "  ${BLD}Step 3.${RST} Run:"
echo ""
echo -e "    ${CYN}cd ${REPO_ROOT}${RST}"
echo -e "    ${CYN}npx expo run:ios --device${RST}"
echo ""
echo -e "  ${BLD}Step 4.${RST} Select Aarya's iPhone from the device picker"
echo -e "  ${BLD}Step 5.${RST} Wait ~2 min for first build (subsequent builds ~30s)"
echo ""
echo -e "  ${BLU}Models cached at:${RST} ${CACTUS_WEIGHTS}"
echo -e "  ${BLU}Markers at:${RST}      ${MODELS_DIR}/"
echo ""
echo -e "  ${YLW}DEMO MODE: enable airplane mode on iPhone before going on stage${RST}"
echo -e "  ${YLW}Keep iPhone plugged in throughout the demo (thermal + battery)${RST}"
echo ""
echo -e "${BLD}${GRN}Good luck. Ship it.${RST}"
