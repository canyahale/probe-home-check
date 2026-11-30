# Day-1 Spike Result — Gemini Nano on this VM

**Date:** Tue 24 Nov 2026, ~18:10 WAT
**Chrome:** Google Chrome for Testing 156.0.8078.4 (Playwright cache), headless=new
**Method:** local page over http://127.0.0.1, flags `PromptAPI,PromptApiForGeminiNano,PromptApiForGeminiNanoMultimodalInput,OptimizationGuideModelExecution,ModelExecutionCapability` + chrome://flags experiments pre-seeded in the profile. Driven via CDP (node script `spike/nano-check2.mjs`, `spike/nano-confirm.mjs`).

## Result: NANO WILL NOT RUN ON THIS VM — confirmed, not a fluke

| Check | Result |
|---|---|
| `typeof LanguageModel` | `"function"` — the Prompt API surface EXISTS in Chrome 156 |
| `typeof Summarizer` | `"function"` |
| `LanguageModel.availability()` (text) | `"unavailable"` |
| `LanguageModel.availability()` (image input) | `"unavailable"` |
| `Summarizer.availability()` | `"unavailable"` |
| `LanguageModel.create()` (text) | `NotSupportedError: "The model was available but there was not an execution config available for the feature."` |
| `LanguageModel.create()` (text+image) | same NotSupportedError |
| `navigator.hardwareConcurrency` | 4 (1.5 shared cores) |
| RAM | 7.9 GB total, ~2 GB available (shared host) |

**Cause:** hardware gate. Nano needs a GPU with >4 GB VRAM, or 16 GB RAM + 4 cores. This VM has no GPU and ~8 GB RAM. The API is present, the model is present in principle, but Chrome has no execution config for this hardware. Waiting or retrying will not change this — `"unavailable"` is a capability verdict, not a download state.

## Consequences for the build (agreed with the report's kill criteria)

1. **Web on-device cannot be demonstrated from this VM.** The on-device code path must still be built (it runs on a judge's capable Chrome), and the app must show the real `inferenceSource` badge — never fake it.
2. **The demo's on-device proof moves to Isaiah's phone** (Android AICore check still pending — see `PHONE-CHECK.md`). If the phone also lacks Nano, the on-device moment must be filmed on a capable desktop, or the video shows the cloud-fallback badge honestly and the submission leans on the architecture + privacy design.
3. **A labelled Demo mode is required** for local development and rehearsal: the app can produce the structured observation from a local simulation, badged `Demo` — never badged as on-device. This is already in the plan (badge enum: On-device · Gemini Nano / Cloud · Gemini / Demo).
4. **Cloud path is unaffected** — Firebase AI Logic cloud inference runs server-side; the VM only needs the API key/config, not local hardware.
5. **No model download was attempted** — there is nothing to download; availability is `"unavailable"` before any download step.

## How to re-run the spike

```bash
cd ~/workspace/probe-home-check
node spike/nano-check2.mjs        # availability check
node spike/nano-confirm.mjs       # create() attempt + Summarizer
```

On a capable machine (16 GB RAM or GPU >4 GB VRAM), `availability()` should return `"downloadable"` or `"available"`, and `create()` triggers the ~4 GB model download.
