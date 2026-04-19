# Tavril Demo Setup — Quick Reference

YC x DeepMind x Cactus Hackathon | April 18-19 2026

## Aarya: run this the moment you land

```bash
cd /path/to/medbuddy-internal
bash scripts/setup-demo-device.sh
```

That one command handles everything below. Read on only if something breaks.

---

## Prerequisites (must be done before running the script)

| Requirement             | How to check                      | How to install                             |
| ----------------------- | --------------------------------- | ------------------------------------------ |
| Xcode 15+               | `xcode-select -p`                 | App Store                                  |
| iOS 17+ Platform        | Xcode → Preferences → Platforms   | Download from Xcode                        |
| Node 20+                | `node --version`                  | `brew install node@20` or `nvm install 20` |
| CocoaPods               | `pod --version`                   | `sudo gem install cocoapods`               |
| Cactus CLI              | `which cactus`                    | See Cactus install below                   |
| Apple Developer account | Check Xcode → Settings → Accounts | enroll.developer.apple.com                 |

### Cactus CLI install (one-time)

```bash
git clone https://github.com/cactus-compute/cactus ~/cactus
cd ~/cactus && source ./setup
cactus build --python
# Re-open terminal so PATH picks up `cactus`
cactus auth   # paste your key from cactuscompute.com/dashboard/api-keys
```

---

## What the script does (in order)

1. Verifies Xcode, Node 20+, CocoaPods, Cactus CLI
2. Runs `npm install` in the repo
3. Checks `expo doctor`
4. Authenticates with Cactus (interactive prompt if not already done)
5. Downloads all three models to `~/.cactus/weights/` (idempotent — skips if done):
   - `google/functiongemma-270m-it --reconvert` (~270 MB)
   - `google/gemma-4-e2b-it` (~1.5 GB)
   - `openai/whisper-small` (~240 MB)
6. Runs `npx expo prebuild --clean --platform ios`
7. Runs `pod install` inside `ios/`
8. Checks Xcode signing team ID (pauses if missing)
9. Runs `npx tsc --noEmit` (TypeScript check)
10. Runs `pytest tests/` (Python unit tests)
11. Prints the exact `npx expo run:ios --device` command

---

## Run on device

```bash
# iPhone plugged in via USB, trusted on device
npx expo run:ios --device
# Pick "Aarya's iPhone" from the list
```

First build: ~2 minutes. Subsequent incremental builds: ~30 seconds.

---

## If something breaks

### Pod install fails

```bash
cd ios/
pod repo update
pod install
cd ..
```

### "No devices found" error

- Unlock iPhone
- Tap "Trust" on the "Trust This Computer" popup
- `xcrun simctl list devices` to confirm device is visible

### Cactus download stalls / fails

```bash
# Re-run just the download step manually
cactus download google/gemma-4-e2b-it
cactus download google/functiongemma-270m-it --reconvert
cactus download openai/whisper-small
```

### Metro bundler port conflict

```bash
npx expo start --port 8082
# In another terminal:
npx expo run:ios --device
```

### TypeScript errors blocking build

TypeScript errors are warnings during the hackathon — they do not block `expo run:ios`. If build fails for a different reason, check:

```bash
npx expo doctor
```

---

## Model cache locations

```
~/.cactus/weights/         ← Cactus global cache
medbuddy-internal/models/  ← project-local download markers
```

The Cactus runtime reads from `~/.cactus/weights/`. The `models/` markers exist only to make the script idempotent.

---

## Demo checklist (quick version)

See `docs/DEMO_DEVICE_CHECKLIST.md` for the full pre-stage checklist.

Short version:

- iPhone plugged in (power + data cable, not wireless)
- Airplane mode ON before going on stage
- All background apps killed
- Screen brightness 100%, auto-lock set to Never
- Battery > 80%
- Demo profile pre-seeded: lisinopril 10mg, atorvastatin 20mg, aspirin 81mg, sertraline 50mg (all at 8am), grapefruit juice at breakfast
