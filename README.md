# Probe: Home Check

**Photograph a damp patch, crack or mould spot. Your device describes what it
sees without the photo ever leaving it; the cloud tells you how serious it is,
what to do, who to call — and whether it's getting worse.**

Built for **#BuildHybridAI 2026** (Google Firebase, Devpost). Target prize:
Best Web/Chrome. Deadline: Mon 30 Nov 2026, 23:00 WAT.

## What it is

A privacy-first visual triage companion for **home defects only** — damp,
mould, cracks, peeling paint, water stains, leaks.

1. **Capture** — one photo (camera or upload, JPEG/PNG), a room, one optional
   line of context.
2. **Observe (on-device)** — Gemini Nano on the device reads the photo and
   returns structured observations as JSON: defect type, location in frame,
   visible features, extent, colours/pattern, confidence, and a photo-quality
   verdict. The photo never leaves the device.
3. **Triage (cloud)** — Gemini in the cloud turns the observation JSON into
   ranked causes, a severity level, safety flags, a step-by-step plan, who to
   call, and an indicative cost band.
4. **Spots (history)** — each defect is a "spot". Re-photograph it later and
   the cloud compares the new observation with the previous one:
   **better / stable / worse**, plus what changed.
5. **Share** — a public read-only report link a tenant can send to a
   landlord. The link carries the report text and observation JSON only —
   the photo stays on the owner's device.
6. **Offline queue** — observation works offline on-device; the cloud report
   is queued and sent when the connection returns.
7. **Privacy screen** — one screen, in plain language, showing exactly what
   leaves the device (the JSON observation + typed context) and what never
   does (the photo).

> **Triage, not a survey.** This app is not a professional survey and never
> claims a diagnosis. When in doubt it says so and tells you to get a
> professional.

## How the hybrid split works

| Step | Where | Mode / model | Why this side |
|---|---|---|---|
| Photo → structured observations JSON | On-device | `PREFER_ON_DEVICE`, Gemini Nano (Chrome desktop) | Privacy (photos of a home never leave the device); offline; free; single-turn image→JSON is exactly what on-device supports |
| Photo quality / retake verdict | On-device (same call) | Same | Instant feedback while you still stand in front of the wall |
| Ranked causes, severity, safety flags, plan, cost band | Cloud | `ONLY_IN_CLOUD`, Gemini Flash via Firebase AI Logic | Needs multi-step reasoning and safety judgement Nano can't do |
| Spot progression (better/stable/worse) | Cloud | `ONLY_IN_CLOUD`, Gemini Flash, fed prior + current JSON only | Needs comparison across visits; Nano has no memory |
| Storage | Device + Firestore JSON | Photos: IndexedDB on the device. JSON: Firestore | Firebase Spark has no Cloud Storage — photos staying local is the enforceable privacy guarantee, not a limitation |

The badge on every observation shows the **real** inference source read from
the response (`ON_DEVICE` / `IN_CLOUD`), or `Demo` when no AI is configured.
It is never faked: if Nano is absent the badge says Cloud, and if no Firebase
project is configured the badge says Demo.

## What it is NOT

- No plants, cars, appliances or skin — home defects only. (Plants lose to
  Plantix's 40M-download specialist models, appliances to iFixit FixBot,
  cars need OBD hardware, and skin is a medical risk.)
- No chat on-device, no multi-photo per check, no AR, no accounts (anonymous
  auth only), no parts marketplace, no PDF export, no iOS.
- No photos in Firestore, no Cloud Storage, no Cloud Functions.

## Differentiation

The general idea (photo → AI diagnosis) is seen before in every vertical.
What is not seen before is this combination: (a) on-device observation JSON
with photos that never leave the device, (b) cloud triage + longitudinal
progression on the same spot, (c) a free consumer/renter product. Closest
consumer clone: homeSurvey AI (UK-buyer-focused, cloud photo upload, no
privacy story, no progression tracking). Closest progression-only prior art:
CrackWatch (measurement only, no triage).

## Tech

- Web (primary): Vite + React 19 + TypeScript (strict) + Tailwind CSS 4
- Firebase JS SDK 13.x — `firebase/ai` (hybrid + cloud), `firebase/auth`
  (anonymous), `firebase/firestore` (JSON only), `firebase/app-check`
  (reCAPTCHA Enterprise / Fraud Defense, debug provider on localhost)
- Zod for schema validation of every AI response
- Photos: IndexedDB (`idb`), never uploaded anywhere

## Run it locally

```bash
npm install
npm run dev
```

Without Firebase config the app runs in **Demo mode**: the full flow works
end to end (capture → observation → report → spots → share → offline queue)
with locally simulated AI, every result badged `Demo`.

To connect real AI:

1. Create a Firebase project on the **Spark plan** (no billing, no card).
   See `FIREBASE-SETUP.md` for the exact steps (needs a Google account).
2. Copy `.env.example` to `.env` and fill in the web config + reCAPTCHA key.
3. Restart the dev server.

## What was built, 24–30 Nov 2026

- 24 Nov: idea verified (research in `../research_notes/probe-fixlens-verdict-20261124-1659/`);
  Day-1 spike — Gemini Nano is **unavailable on this VM's Chrome**
  (`LanguageModel.availability()` → `"unavailable"`, `create()` →
  `NotSupportedError`, no GPU / 8 GB RAM); see `SPIKE-RESULT.md`.
  On-device proof therefore comes from a capable machine or the Android
  phone (see `PHONE-CHECK.md` — phone check still pending).
- 24 Nov (evening): scaffold (Vite + React 19 + TS strict + Tailwind 4 +
  Firebase SDK 13 + Zod) + all 7 features in Demo mode + 26/26 headless
  E2E checks pass, zero console errors (`npm run build` clean, `node e2e/test.mjs`).
- 25 Nov: Firebase project (Isaiah's Google account — see `FIREBASE-SETUP.md`)
  + verify live hybrid observation + cloud report end to end.
- 26 Nov: test on real defect photos; keep the 3–4 best Nano reads for the demo.
- 27 Nov: Android companion / polish + rehearsal.
- 28 Nov: video.
- 30 Nov: submit on Devpost by 18:00 WAT.

## License

Apache License 2.0 — see `LICENSE`.
