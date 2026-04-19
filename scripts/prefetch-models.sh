#!/usr/bin/env bash
# prefetch-models.sh — download + unzip Cactus models on your Mac so you can
# side-load them into the iPhone app container via Xcode (avoids on-device
# download which keeps getting interrupted).
#
# Output layout (matches what Cactus's iOS HybridCactusFileSystem expects):
#   models-prefetched/
#     gemma-4-e2b-it-int4/        ← unzipped contents
#     functiongemma-270m-it-int8/
#     whisper-small-int8/
#
# After running: see the side-load instructions printed at the end.

set -euo pipefail

# Resolve repo root from this script's location
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
OUT_DIR="$REPO_ROOT/models-prefetched"

# Cactus HF registry uses tag vX.Y (not X.Y.Z). Bump if Cactus SDK updates.
TAG="v1.12"

# model_dir_name|hf_repo|weight_zip_filename
MODELS=(
  "gemma-4-e2b-it-int4|Cactus-Compute/gemma-4-E2B-it|gemma-4-e2b-it-int4.zip"
  "functiongemma-270m-it-int8|Cactus-Compute/functiongemma-270m-it|functiongemma-270m-it-int8.zip"
  "whisper-small-int8|Cactus-Compute/whisper-small|whisper-small-int8.zip"
)

command -v curl >/dev/null || { echo "curl not found"; exit 1; }
command -v unzip >/dev/null || { echo "unzip not found"; exit 1; }

mkdir -p "$OUT_DIR"

for entry in "${MODELS[@]}"; do
  IFS='|' read -r DIR_NAME HF_REPO ZIP_NAME <<< "$entry"
  TARGET_DIR="$OUT_DIR/$DIR_NAME"
  ZIP_PATH="$OUT_DIR/$ZIP_NAME"
  URL="https://huggingface.co/$HF_REPO/resolve/$TAG/weights/$ZIP_NAME"

  if [[ -d "$TARGET_DIR" && -n "$(ls -A "$TARGET_DIR" 2>/dev/null)" ]]; then
    echo "[skip] $DIR_NAME already unzipped"
    continue
  fi

  echo "[fetch] $DIR_NAME"
  echo "        $URL"
  # -L follow redirects, -f fail on HTTP errors, -C - resume partial downloads
  curl -L -f -C - -o "$ZIP_PATH" "$URL"

  echo "[unzip] $ZIP_NAME → $TARGET_DIR"
  rm -rf "$TARGET_DIR"
  mkdir -p "$TARGET_DIR"
  unzip -q "$ZIP_PATH" -d "$TARGET_DIR"

  rm -f "$ZIP_PATH"
done

cat <<EOF

=============================================================
All 3 models downloaded + unzipped in:
  $OUT_DIR

Side-load into iPhone (Xcode):
  1. Connect iPhone, open Xcode
  2. Window → Devices and Simulators
  3. Select your iPhone → Installed Apps → Tavril
  4. Click the gear icon below the app list → "Download Container…"
  5. Wait for .xcappdata download to finish
  6. Right-click the .xcappdata in Finder → "Show Package Contents"
  7. Navigate into: AppData/Documents/
  8. Create "cactus/models/" if missing
  9. Copy each subdirectory from $OUT_DIR
     into AppData/Documents/cactus/models/
  10. Close the package, return to Xcode Devices window
  11. Gear icon → "Replace Container…" → pick the edited .xcappdata
  12. Relaunch the app — Cactus sees models already unzipped, no download.
=============================================================
EOF
