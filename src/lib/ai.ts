// Hybrid AI client — the only place that talks to a model.
// On-device: Firebase AI Logic hybrid model, PREFER_ON_DEVICE, single-turn
// image -> structured JSON. Cloud: ONLY_IN_CLOUD Gemini Flash, structured
// JSON. Every response is Zod-validated; the inference source badge is read
// from the response (or derived honestly) and never assumed.
// No Firebase config -> Demo mode (src/lib/demo.ts), badged `Demo`.
import {
  getAI,
  getGenerativeModel,
  GoogleAIBackend,
  InferenceMode,
  Schema,
  type GenerativeModel,
  type InlineDataPart,
} from 'firebase/ai';
import { getFirebaseApp, isFirebaseConfigured } from './firebase';
import {
  CloudReportSchema,
  ObservationSchema,
  ProgressionReportSchema,
  type CloudReport,
  type DefectType,
  type InferenceSource,
  type Observation,
  type ProgressionReport,
} from './schema';
import { demoObservation, demoProgression, demoReport } from './demo';

const CLOUD_MODEL = (import.meta.env.VITE_CLOUD_MODEL as string | undefined) ?? 'gemini-3.5-flash-lite';

const observationResponseSchema = Schema.object({
  properties: {
    defectType: Schema.enumString({
      enum: ['damp', 'mould', 'crack', 'peeling_paint', 'water_stain', 'leak_mark', 'other'],
    }),
    locationInFrame: Schema.string(),
    visibleFeatures: Schema.string(),
    extent: Schema.enumString({ enum: ['small', 'medium', 'large'] }),
    coloursAndPattern: Schema.string(),
    confidence: Schema.number(),
    photoQuality: Schema.enumString({ enum: ['good', 'retake_closer', 'retake_more_light'] }),
  },
});

const cloudReportResponseSchema = Schema.object({
  properties: {
    causes: Schema.array({
      items: Schema.object({
        properties: {
          cause: Schema.string(),
          confidence: Schema.number(),
          whyItFits: Schema.string(),
        },
      }),
    }),
    severity: Schema.enumString({ enum: ['low', 'act_soon', 'urgent'] }),
    safetyFlags: Schema.array({ items: Schema.string() }),
    plan: Schema.array({ items: Schema.string() }),
    whoToCall: Schema.enumString({
      enum: ['plumber', 'roofer', 'damp_specialist', 'structural_engineer', 'general_builder', 'electrician', 'none_needed'],
    }),
    costBand: Schema.string(),
    whatNotToDo: Schema.array({ items: Schema.string() }),
    followUpQuestions: Schema.array({ items: Schema.string() }),
  },
});

const progressionResponseSchema = Schema.object({
  properties: {
    progression: Schema.enumString({ enum: ['better', 'stable', 'worse'] }),
    whatChanged: Schema.string(),
    advice: Schema.string(),
  },
});

const OBSERVE_PROMPT = `You are looking at a photo of a home defect (damp, mould, a crack, peeling paint, a water stain or a leak mark).
Describe ONLY what is visibly in the photo. Do not guess causes. Do not diagnose.
Return JSON with exactly these fields:
- defectType: one of damp, mould, crack, peeling_paint, water_stain, leak_mark, other
- locationInFrame: where in the photo the defect is, in a few words
- visibleFeatures: what the defect looks like, max 300 characters
- extent: small, medium or large (how much of the surface it covers)
- coloursAndPattern: colours and pattern, max 200 characters
- confidence: 0 to 1 — how sure you are about the defect type. If you are not sure, say so with a low number, never a confident guess.
- photoQuality: good, retake_closer or retake_more_light`;

function fileToPart(file: File): Promise<InlineDataPart> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () =>
      resolve({
        type: 'inlineData',
        inlineData: {
          data: String(reader.result).split(',')[1],
          mimeType: file.type || 'image/jpeg',
        },
      });
    reader.onerror = () => reject(new Error('Could not read the photo file'));
    reader.readAsDataURL(file);
  });
}

function parseJsonText(text: string): unknown {
  const cleaned = text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
  return JSON.parse(cleaned);
}

function mapInferenceSource(raw: unknown): InferenceSource | null {
  if (raw === 'ON_DEVICE') return 'on_device';
  if (raw === 'IN_CLOUD') return 'in_cloud';
  return null;
}

/** Best-effort check of the device's own Prompt API (Chrome desktop only). */
export async function getNanoAvailability(): Promise<string> {
  try {
    const lm = (globalThis as unknown as { LanguageModel?: { availability: (o?: unknown) => Promise<string> } }).LanguageModel;
    if (!lm) return 'not-present';
    return await lm.availability({ expectedInputs: [{ type: 'image' }] });
  } catch {
    return 'unknown';
  }
}

/** Rejects if the model call never settles (no network, hung download): the UI
 * must show an error, never spin forever. */
function withTimeout<T>(p: Promise<T>, ms: number, label: string): Promise<T> {
  return Promise.race([
    p,
    new Promise<T>((_, reject) =>
      setTimeout(() => reject(new Error(`${label} timed out after ${ms / 1000}s — check the connection and try again`)), ms),
    ),
  ]);
}

let hybridModel: GenerativeModel | null = null;
let cloudModel: GenerativeModel | null = null;

function getModels(): { hybrid: GenerativeModel; cloud: GenerativeModel } | null {
  const app = getFirebaseApp();
  if (!app) return null;
  const ai = getAI(app, { backend: new GoogleAIBackend() });
  if (!hybridModel) {
    // Hybrid modes ignore top-level generationConfig/model (the SDK logs a
    // warning and drops them). The on-device side takes its JSON constraint
    // via onDeviceParams.promptOptions.responseConstraint; the cloud side
    // (used when Nano is absent) via inCloudParams.
    hybridModel = getGenerativeModel(ai, {
      mode: InferenceMode.PREFER_ON_DEVICE,
      onDeviceParams: {
        promptOptions: { responseConstraint: JSON.parse(JSON.stringify(observationResponseSchema)) },
      },
      inCloudParams: {
        model: CLOUD_MODEL,
        generationConfig: { responseMimeType: 'application/json', responseSchema: observationResponseSchema },
      },
    });
  }
  if (!cloudModel) {
    cloudModel = getGenerativeModel(ai, {
      mode: InferenceMode.ONLY_IN_CLOUD,
      inCloudParams: { model: CLOUD_MODEL },
    });
  }
  return { hybrid: hybridModel, cloud: cloudModel };
}

export interface ObserveResult {
  observation: Observation;
  source: InferenceSource;
  /** True when the observation fell back to the cloud after an on-device failure. */
  fellBack: boolean;
}

export async function observePhoto(
  file: File,
  context: string,
  opts: {
    demoDefectType?: DefectType;
    onDownloadProgress?: (fraction: number) => void;
  } = {},
): Promise<ObserveResult> {
  // No Firebase project -> Demo mode (badged Demo, user picks the defect type).
  if (!isFirebaseConfigured()) {
    return {
      observation: demoObservation(opts.demoDefectType ?? 'damp'),
      source: 'demo',
      fellBack: false,
    };
  }
  const models = getModels();
  if (!models) {
    return { observation: demoObservation(opts.demoDefectType ?? 'damp'), source: 'demo', fellBack: false };
  }

  const prompt = context.trim()
    ? `${OBSERVE_PROMPT}\nUser context: ${context.trim().slice(0, 200)}`
    : OBSERVE_PROMPT;
  const imagePart = await fileToPart(file);

  // initializeDeviceModel must run on/after a user interaction (the capture
  // button click) and before the first request. On a machine without Nano it
  // resolves without a download; generateContent then falls back to cloud.
  try {
    models.hybrid.initializeDeviceModel((v: number) => opts.onDownloadProgress?.(v));
  } catch {
    // non-fatal — the request below still runs and can fall back
  }

  const nanoAvail = await getNanoAvailability();
  let lastError: unknown = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const result = await withTimeout(
        models.hybrid.generateContent([prompt, imagePart]),
        120000,
        'Observation',
      );
      const response = result.response as unknown as { text: () => string; inferenceSource?: unknown };
      const parsed = parseJsonText(response.text());
      const observation = ObservationSchema.parse(parsed);
      const fromResponse = mapInferenceSource(response.inferenceSource);
      const source: InferenceSource =
        fromResponse ?? (nanoAvail === 'available' ? 'on_device' : 'in_cloud');
      return { observation, source, fellBack: source === 'in_cloud' && nanoAvail === 'available' };
    } catch (e) {
      lastError = e;
    }
  }

  // On-device failed twice (bad JSON or model error) -> cloud observation,
  // same schema, badge says Cloud honestly.
  try {
    const cloudObsModel = getGenerativeModel(getAI(getFirebaseApp()!, { backend: new GoogleAIBackend() }), {
      mode: InferenceMode.ONLY_IN_CLOUD,
      inCloudParams: {
        model: CLOUD_MODEL,
        generationConfig: { responseMimeType: 'application/json', responseSchema: observationResponseSchema },
      },
    });
    const result = await withTimeout(cloudObsModel.generateContent([prompt, imagePart]), 120000, 'Cloud observation');
    const response = result.response as unknown as { text: () => string };
    const observation = ObservationSchema.parse(parseJsonText(response.text()));
    return { observation, source: 'in_cloud', fellBack: true };
  } catch {
    throw lastError instanceof Error ? lastError : new Error('Observation failed');
  }
}

export async function getCloudReport(
  observation: Observation,
  context: string,
): Promise<{ report: CloudReport; source: InferenceSource }> {
  if (!isFirebaseConfigured()) {
    return { report: demoReport(observation), source: 'demo' };
  }
  const models = getModels();
  if (!models) return { report: demoReport(observation), source: 'demo' };
  const prompt = `You are a home-maintenance triage assistant. You are NOT a surveyor and you do NOT diagnose.
Given this structured observation of a home defect (JSON only — no photo was sent), return JSON with:
- causes: at most 3 ranked possible causes, each with confidence 0-1 and whyItFits (why this cause fits the observation)
- severity: low (monitor), act_soon (deal with it in the next few weeks) or urgent (get a professional)
- safetyFlags: up to 4 short safety warnings (for mould mention ventilation and keeping children out; never tell the user to do anything dangerous)
- plan: 1-6 concrete next steps, in order
- whoToCall: one of plumber, roofer, damp_specialist, structural_engineer, general_builder, electrician, none_needed — never a specific business
- costBand: an indicative cost band in the user's local currency, labelled rough, check locally
- whatNotToDo: up to 3 things to avoid
- followUpQuestions: 1-2 questions that would help narrow the cause
If the observation confidence is below 0.5, say so in the plan and recommend a professional look instead of guessing.
Observation: ${JSON.stringify(observation)}
User context: ${context.trim().slice(0, 200) || 'none'}`;
  const model = getGenerativeModel(getAI(getFirebaseApp()!, { backend: new GoogleAIBackend() }), {
    mode: InferenceMode.ONLY_IN_CLOUD,
    inCloudParams: {
      model: CLOUD_MODEL,
      generationConfig: { responseMimeType: 'application/json', responseSchema: cloudReportResponseSchema },
    },
  });
  const result = await withTimeout(model.generateContent(prompt), 90000, 'Triage report');
  const response = result.response as unknown as { text: () => string };
  const report = CloudReportSchema.parse(parseJsonText(response.text()));
  return { report, source: 'in_cloud' };
}

export async function getProgressionReport(
  prev: Observation,
  curr: Observation,
): Promise<{ progression: ProgressionReport; source: InferenceSource }> {
  if (!isFirebaseConfigured()) {
    return { progression: demoProgression(prev, curr), source: 'demo' };
  }
  const prompt = `Compare two structured observations of the SAME home defect spot, taken at different times.
Previous: ${JSON.stringify(prev)}
Latest: ${JSON.stringify(curr)}
Return JSON with:
- progression: better (it is improving), stable (no clear change) or worse (it has spread or deepened)
- whatChanged: one or two sentences on what is different between the two observations
- advice: one or two sentences on what to do next
Base the verdict ONLY on the two observations. If they look like different defects, say stable and explain why.`;
  const model = getGenerativeModel(getAI(getFirebaseApp()!, { backend: new GoogleAIBackend() }), {
    mode: InferenceMode.ONLY_IN_CLOUD,
    inCloudParams: {
      model: CLOUD_MODEL,
      generationConfig: { responseMimeType: 'application/json', responseSchema: progressionResponseSchema },
    },
  });
  const result = await withTimeout(model.generateContent(prompt), 90000, 'Progression report');
  const response = result.response as unknown as { text: () => string };
  const progression = ProgressionReportSchema.parse(parseJsonText(response.text()));
  return { progression, source: 'in_cloud' };
}
