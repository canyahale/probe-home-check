# Demo video script — Probe: Home Check

**Target:** 2 min 45 s, ≤3 min, English, 1280×720 .mp4, live motion only — real screen footage, fresh narration recorded to match. No screenshots, no stills. Record Sun 29 Nov; upload to YouTube as public early (processing can take hours).

**Rules (non-negotiable):**
- Film ONLY defects Nano already read correctly in rehearsal. Never claim "diagnosis" — say "triage, not a survey" on screen and in voiceover.
- Never fake the `inferenceSource` badge. The badge in the video must be the real one the app shows.
- If the phone check fails (likely), the 2:10–2:30 Android segment becomes capture + history-sync only, and the on-device moment must be filmed on a capable desktop (16 GB RAM or a GPU) running Chrome 139+ with the flag enabled. The web app's on-device code path is identical; only the machine changes.
- If Nano is unavailable on every machine at hand, the video shows the cloud-fallback badge honestly and leans on the architecture + privacy design — do not stage an on-device moment that did not happen.

## Shot list + narration

### 0:00–0:15 — Hook (real wall, real defect)
- **Shot:** Close-up of a real damp patch / crack on a real wall, daylight. Then the app open on the same wall.
- **Narration:** "There's a damp patch on my wall. Is it serious? And is it getting worse? This app answers both — from one photo."

### 0:15–0:55 — On-device (the privacy moment)
- **Shot:** Airplane-mode / offline toggle visible on screen. Tap camera, photograph the defect. Observation JSON appears with the **"On-device · Gemini Nano"** badge. Point at the badge.
- **Narration:** "The laptop is offline. The photo is analysed on this device — and the photo never left it. Only this structured description goes anywhere: damp, medium extent, confidence high. That is the whole privacy story, and you can see it."
- **On-screen text:** "Photo stays on device — only JSON leaves."

### 0:55–1:35 — Cloud (the triage)
- **Shot:** Reconnect. Tap "Diagnose deeper". Report appears: ranked causes with confidences, severity "Act soon", safety flag, step-by-step plan, who to call, cost band. Badge flips to **"Cloud · Gemini"** — point at it changing.
- **Narration:** "Back online, the cloud does the thinking the small on-device model can't: three ranked causes, how serious it is, what to do, who to call, and what it roughly costs. This is triage, not a survey — when it's uncertain, it tells you to get a professional."

### 1:35–2:10 — History (the progression verdict)
- **Shot:** Re-photograph the same spot (a second photo, e.g. an older one of the same stain). Timeline view, two photos side by side. Verdict appears: **"Worse — stain has spread"**.
- **Narration:** "The same spot, photographed again later. The cloud compares the two descriptions — not the photos — and says: worse, the stain has spread. That change over time is the decision that matters about a crack or a damp patch."

### 2:10–2:30 — Android (capture on the phone)
- **Shot:** Phone captures the same spot; observation runs; history syncs from Firestore; the spot's timeline updates on the phone.
- **Narration:** "Same spot, on the phone. Capture here, review the plan on the desktop — the history follows you."
- *(If the phone lacks AICore: the phone segment shows capture + sync only, badge honestly on Cloud.)*

### 2:30–2:45 — Architecture + close
- **Shot:** One animated diagram: photo stays on device → JSON only → cloud → report. Then the share-link report page.
- **Narration:** "Photo stays on the device. Only structured JSON leaves it. The cloud turns that into a plan you can send to your landlord. Probe: Home Check — built for #BuildHybridAI."
- **On-screen text:** "Probe: Home Check — photo stays on device · JSON only · free"

## Pre-record checklist
- [ ] Rehearse the full flow end to end; keep the 3–4 defects Nano reads best, drop the rest
- [ ] Fresh Chrome profile test passed (download-progress UI works; cloud fallback badge honest)
- [ ] Phone check result known (decides the 2:10 segment and the on-device filming machine)
- [ ] Firebase live (real observation + real cloud report, not Demo mode)
- [ ] Narration recorded fresh to match the footage; stereo audio, no dead air
- [ ] Watch the finished video all the way through before sending it
