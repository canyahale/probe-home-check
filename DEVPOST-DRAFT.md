# Devpost submission draft — Probe: Home Check

**Status:** DRAFT — live hosted URL filled 30 Nov 2026: https://probe-home-check-3e84d.web.app · repo https://github.com/canyahale/probe-home-check · YouTube video filled 30 Nov 2026 17:24 WAT: https://youtu.be/O_ZK22J0T8M (title "Probe home check", channel AI movie house — verified live via oEmbed + watch page 200). Re-check the Devpost gallery before finalising (it was still unpublished on 24 Nov 2026).

---

## Title

Probe: Home Check

## Tagline

Photograph a damp patch, crack or mould spot; your device describes what it sees without the photo ever leaving it, and the cloud tells you how serious it is, what to do, who to call — and whether it's getting worse.

## Description

Renters and homeowners all hit the same moment: a damp patch, a crack, mould on the bathroom wall — and no idea whether it is serious, what caused it, or whether it is getting worse. Probe: Home Check answers that from one photo.

**How it works**

1. You photograph the defect and pick the room, with one optional line of context ("after heavy rain", "noticed two weeks ago").
2. On-device AI reads the photo and returns structured observations as JSON: defect type (damp / mould / crack / peeling paint / water stain / leak mark), location in the frame, visible features, extent, and a confidence score — plus a photo-quality verdict ("retake closer", "retake with more light"). The photo never leaves the device.
3. Cloud AI takes that JSON and returns ranked causes (up to three, each with confidence and why it fits), a severity triage (monitor / act soon / urgent — get a professional), safety flags, a step-by-step plan, who to call (plumber / roofer / damp specialist / structural engineer — never a specific business), and an indicative cost band labelled as rough.
4. Every defect is a "spot". Re-photograph the same spot later and the cloud compares the new observation JSON against the previous one and returns better / stable / worse, with what changed. The decision that matters about a crack is not what it is today — it is whether it is growing.
5. A shareable report link lets a tenant send the findings to a landlord: report text and observation JSON only, never the photo.
6. Offline: the on-device observation works with no connection; the cloud report queues and sends automatically on reconnect.

**How Firebase AI Logic is used**

| Step | Where | Mode / model | Why this side |
|---|---|---|---|
| Photo → structured observations JSON | On-device | PREFER_ON_DEVICE, Gemini Nano (Chrome desktop) / Nano via AICore (Android) | Privacy (photos of a home never leave the device); offline; free; single-turn image→JSON is exactly what on-device supports |
| Photo quality / retake verdict | On-device (same call, field in the schema) | Same | Instant feedback while the user still stands in front of the wall |
| Ranked causes, severity, safety flags, plan, cost band | Cloud | ONLY_IN_CLOUD, Gemini Flash via Firebase AI Logic | Needs multi-step reasoning and safety judgement; Nano hallucinates causes and has no safety reasoning depth |
| Spot progression (better / stable / worse) | Cloud | ONLY_IN_CLOUD, Gemini Flash, fed prior + current JSON only | Needs comparison across visits; Nano has no memory and a tiny context window |
| Follow-up Q&A | Cloud | ONLY_IN_CLOUD (multi-turn chat) | Multi-turn chat is cloud-only per the docs |
| Storage | Device + Firestore JSON | Photos: IndexedDB (web) / app-private storage (Android). JSON only in Firestore | The free Spark plan has no Cloud Storage — photos staying local is the enforceable privacy guarantee, not a limitation to hide |

Every AI call goes through Firebase AI Logic. The UI always shows the real `inferenceSource` badge (On-device · Gemini Nano / Cloud · Gemini / Demo) — never faked. App Check is enforced; anonymous auth only; Firestore rules let a user read and write only their own data.

**What makes it different**

Photo diagnosis itself is not new, and the submission does not pretend otherwise. iFixit FixBot does appliances from 125,000 grounded repair guides. Plantix does crop disease from 150M+ images. homeSurvey AI photographs home defects for UK buyers — but uploads the photo to the cloud, has no privacy story, and does no progression tracking. CrackWatch tracks cracks longitudinally, but measures only, with no diagnosis or triage. Probe: Home Check is the combination none of them does: on-device observation JSON with photos that never leave the device, cloud triage plus longitudinal progression on the same spot, as a free consumer product. The privacy claim is visible in the product, not just in the text: the demo shows the laptop offline while the photo is analysed on-device, with the badge to prove it.

**Safety**

This is triage, not a survey. The product says so on screen and in every report, and the cloud report escalates to a professional whenever the evidence is uncertain or the defect could be structural or hazardous. It never diagnoses people — skin and medical use are explicitly out of scope.

## Built with

Firebase AI Logic (hybrid inference), Firestore, Anonymous Auth, App Check, Firebase Hosting. Web app: Vite + React + TypeScript + Tailwind. Android companion: Kotlin + Jetpack Compose + CameraX.

## What was built

Web app built 24 Nov 2026: capture, on-device observation, cloud triage report, spot history with progression verdicts, shareable report link, offline queue, privacy screen. Android companion: capture + history sync, with the on-device observation live where the phone supports AICore.
