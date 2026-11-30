# Phone AICore Check — steps for Isaiah's Android phone

**Why:** the web on-device proof cannot be filmed on the VM (Nano is `"unavailable"` there — see `SPIKE-RESULT.md`). The phone is now the only on-device proof we have. This check decides whether the demo video can show a real on-device moment, and whether the Android companion app is full hybrid or capture + sync only.

**Phone:** realme Note 70T (Android 14/15). AICore / Gemini Nano on Android needs a recent flagship-class device (Pixel 10/11, Galaxy S25/S26, OnePlus 13/15 class; 12 GB RAM floor for Gemini Intelligence features). A realme Note 70T is a budget phone — **expect this check to FAIL**, but it must be run, not assumed.

## What Isaiah does (on his phone, ~5 minutes, no app install)

1. Open **Chrome** on the phone and go to: `chrome://flags`
2. Search for **"Prompt API for Gemini Nano"** — if the flag exists, set it to **Enabled** and relaunch Chrome when asked. If the flag is not there at all, note that and stop — Nano is not available on this phone.
3. After relaunch, open a new tab and go to: `https://ai.google.dev/gemini-api/docs/prompt-api` (any https page works — this is just a page to run code on)
4. Tap the address bar, type `javascript:` then paste exactly:
   `void(async()=>{alert('LanguageModel: '+(typeof LanguageModel)+' | availability: '+(typeof LanguageModel!=='undefined'?await LanguageModel.availability():'n/a'))})()`
   and press Go. (Chrome strips the `javascript:` prefix when pasting — type those 11 characters by hand first, then paste the rest.)
5. Read the popup and report back exactly what it says:
   - `"available"` → Nano runs on the phone. Full Android hybrid is a go.
   - `"downloadable"` / `"downloading"` → Nano can run; the model (~4 GB) needs to download on Wi-Fi. Leave Chrome open on Wi-Fi and re-check in 30 minutes.
   - `"unavailable"` → Nano does not run on this phone. Android becomes capture + history-sync only; the on-device moment must be filmed on a capable desktop instead.
   - `LanguageModel: undefined` → the Prompt API is not on this phone at all. Same outcome as `"unavailable"`.

## If the phone check fails (likely)

- The Android companion is still worth building: capture + on-device-attempt + history sync + offline queue, with the badge showing Cloud honestly when Nano is absent.
- The video's on-device moment then needs a capable desktop (16 GB RAM or a GPU) — any laptop that meets the bar, running Chrome 139+ with the flag enabled. The web app's on-device code path is identical; only the machine changes.
- Do NOT fake the on-device badge in the video. A judge who re-runs the app on a capable machine will see the real badge; a faked one in the video is a credibility loss.

## What Everest needs back from Isaiah

One line: the exact popup text (`available` / `downloadable` / `unavailable` / `undefined`), plus whether the flag existed in `chrome://flags`.
