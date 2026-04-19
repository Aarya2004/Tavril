#!/usr/bin/env bash
# sideload-models.sh
#
# Download Cactus models via direct HuggingFace URLs at MAX laptop speed
# (with aria2c parallel chunks if installed, else curl -C - resume),
# then unzip into the iOS Simulator's Documents/cactus/models/ folder.
#
# The running app will then find every model already on disk and skip its
# own download flow. No product code changes, no bypass — this just pre-
# populates the exact files Cactus would have pulled, but faster + with
# resume support that the in-app SDK doesn't have.
#
# Usage:
#   ./scripts/sideload-models.sh
#
# Prereqs: Simulator must have Tavril installed at least once (so the app
# sandbox exists). If you haven't built yet, run `npx expo run:ios` once
# to install, let it crash on the download screen, then kill it + run this.

set -euo pipefail

BUNDLE_ID="com.medporthealth.tavril"

# ---- 1. Find the simulator sandbox ----------------------------------------

echo "[sideload] Locating simulator sandbox for $BUNDLE_ID..."
APP_DATA=$(xcrun simctl get_app_container booted "$BUNDLE_ID" data 2>/dev/null || true)
if [[ -z "$APP_DATA" ]]; then
  echo "[sideload] ERROR: Tavril not installed on booted simulator."
  echo "           Run 'npx expo run:ios' once to install, then retry."
  exit 1
fi
MODELS_DIR="$APP_DATA/Documents/cactus/models"
mkdir -p "$MODELS_DIR"
echo "[sideload] Models will go to: $MODELS_DIR"

# ---- 2. Model URLs (pinned to the tag Cactus RN 1.13.1 resolves to) -------
# These are Cactus's public Apple-optimized weights.

GEMMA_ID="Cactus-Compute/gemma-4-E2B-it"
GEMMA_TAG="v1.13"
GEMMA_FILE="gemma-4-e2b-it-int4-apple.zip"

FG_ID="Cactus-Compute/functiongemma-270m-it"
FG_TAG="v1.12"
FG_FILE="functiongemma-270m-it-int8.zip"

WH_ID="Cactus-Compute/whisper-small"
WH_TAG="v1.12"
WH_FILE="whisper-small-int8-apple.zip"

STAGE="$(mktemp -d)"
trap 'rm -rf "$STAGE"' EXIT

download() {
  local id="$1" tag="$2" file="$3"
  local url="https://huggingface.co/$id/resolve/$tag/weights/$file"
  local out="$STAGE/$file"
  echo ""
  echo "[sideload] Downloading $file"
  echo "           URL: $url"
  if command -v aria2c >/dev/null 2>&1; then
    # 16 parallel chunks, resume, auto-retry.
    aria2c \
      --file-allocation=none \
      --continue=true \
      --max-connection-per-server=16 \
      --split=16 \
      --min-split-size=1M \
      --max-tries=0 \
      --retry-wait=3 \
      --summary-interval=5 \
      --allow-overwrite=true \
      -d "$STAGE" -o "$file" \
      "$url"
  else
    # curl fallback: single connection but with resume (-C -).
    curl -L --retry 20 --retry-delay 3 --retry-all-errors \
      -C - -o "$out" "$url"
  fi
}

extract() {
  local file="$1"
  local stem="${file%.zip}"
  # Cactus stores under Documents/cactus/models/<stem>/ where stem already
  # includes the -int4/-int8/-apple suffix. But Cactus's native
  # modelExists() checks the NON-apple folder name (e.g. `gemma-4-e2b-it-int4`
  # not `gemma-4-e2b-it-int4-apple`). Strip "-apple" from the folder name
  # so the native check sees it.
  local folder="${stem%-apple}"
  local dest="$MODELS_DIR/$folder"
  echo "[sideload] Unzipping to $dest"
  rm -rf "$dest"
  mkdir -p "$dest"
  unzip -q -o "$STAGE/$file" -d "$dest"
}

# ---- 3. Download + extract all three --------------------------------------

download "$WH_ID" "$WH_TAG" "$WH_FILE"
extract "$WH_FILE"

download "$FG_ID" "$FG_TAG" "$FG_FILE"
extract "$FG_FILE"

download "$GEMMA_ID" "$GEMMA_TAG" "$GEMMA_FILE"
extract "$GEMMA_FILE"

# ---- 4. Verify --------------------------------------------------------------

echo ""
echo "[sideload] Final contents of $MODELS_DIR:"
ls -la "$MODELS_DIR"
echo ""
echo "[sideload] Done. Launch Tavril — Cactus will see these models and skip download."
echo "           Tip: install aria2c for 16x faster downloads next time: brew install aria2"
