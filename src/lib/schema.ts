// Zod schemas for every AI response. Every observation and every report is
// validated against these before the UI ever shows it. Invalid JSON from the
// model -> one retry -> cloud fallback with an honest badge. Never a
// confident guess from malformed data.
import { z } from 'zod';

export const DEFECT_TYPES = [
  'damp',
  'mould',
  'crack',
  'peeling_paint',
  'water_stain',
  'leak_mark',
  'other',
] as const;
export type DefectType = (typeof DEFECT_TYPES)[number];

export const DEFECT_LABELS: Record<DefectType, string> = {
  damp: 'Damp',
  mould: 'Mould',
  crack: 'Crack',
  peeling_paint: 'Peeling paint',
  water_stain: 'Water stain',
  leak_mark: 'Leak mark',
  other: 'Other defect',
};

export const EXTENTS = ['small', 'medium', 'large'] as const;
export type Extent = (typeof EXTENTS)[number];

export const PHOTO_QUALITY = ['good', 'retake_closer', 'retake_more_light'] as const;
export type PhotoQuality = (typeof PHOTO_QUALITY)[number];

export const PHOTO_QUALITY_LABELS: Record<PhotoQuality, string> = {
  good: 'Good — usable',
  retake_closer: 'Retake closer',
  retake_more_light: 'Retake with more light',
};

/** What the on-device model returns for one photo. Single-turn image->JSON. */
export const ObservationSchema = z.object({
  defectType: z.enum(DEFECT_TYPES),
  locationInFrame: z.string().max(120),
  visibleFeatures: z.string().max(300),
  extent: z.enum(EXTENTS),
  coloursAndPattern: z.string().max(200),
  confidence: z.number().min(0).max(1),
  photoQuality: z.enum(PHOTO_QUALITY),
});
export type Observation = z.infer<typeof ObservationSchema>;

/** Where an observation actually came from. Read from the response, never assumed. */
export const InferenceSourceSchema = z.enum(['on_device', 'in_cloud', 'demo']);
export type InferenceSource = z.infer<typeof InferenceSourceSchema>;

export const INFERENCE_SOURCE_LABELS: Record<InferenceSource, string> = {
  on_device: 'On-device · Gemini Nano',
  in_cloud: 'Cloud · Gemini',
  demo: 'Demo — simulated',
};

export const SEVERITIES = ['low', 'act_soon', 'urgent'] as const;
export type Severity = (typeof SEVERITIES)[number];

export const SEVERITY_LABELS: Record<Severity, { label: string; detail: string }> = {
  low: { label: 'Low — monitor', detail: 'Keep an eye on it; no rush.' },
  act_soon: { label: 'Act soon', detail: 'Deal with it in the next few weeks.' },
  urgent: { label: 'Urgent — get a professional', detail: 'Do not leave this; call someone qualified.' },
};

export const PROFESSIONS = [
  'plumber',
  'roofer',
  'damp_specialist',
  'structural_engineer',
  'general_builder',
  'electrician',
  'none_needed',
] as const;
export type Profession = (typeof PROFESSIONS)[number];

export const PROFESSION_LABELS: Record<Profession, string> = {
  plumber: 'Plumber',
  roofer: 'Roofer',
  damp_specialist: 'Damp specialist',
  structural_engineer: 'Structural engineer',
  general_builder: 'General builder',
  electrician: 'Electrician',
  none_needed: 'No professional needed yet',
};

/** What the cloud model returns for one observation (or a progression pair). */
export const CloudReportSchema = z.object({
  causes: z
    .array(
      z.object({
        cause: z.string().max(160),
        confidence: z.number().min(0).max(1),
        whyItFits: z.string().max(240),
      }),
    )
    .min(1)
    .max(3),
  severity: z.enum(SEVERITIES),
  safetyFlags: z.array(z.string().max(200)).max(4),
  plan: z.array(z.string().max(200)).min(1).max(6),
  whoToCall: z.enum(PROFESSIONS),
  costBand: z.string().max(120),
  whatNotToDo: z.array(z.string().max(200)).max(3),
  followUpQuestions: z.array(z.string().max(160)).min(1).max(2),
});
export type CloudReport = z.infer<typeof CloudReportSchema>;

export const PROGRESSIONS = ['better', 'stable', 'worse'] as const;
export type Progression = (typeof PROGRESSIONS)[number];

export const PROGRESSION_LABELS: Record<Progression, string> = {
  better: 'Better — it is improving',
  stable: 'Stable — no clear change',
  worse: 'Worse — it has spread or deepened',
};

/** Cloud verdict comparing the latest observation with the previous one. */
export const ProgressionReportSchema = z.object({
  progression: z.enum(PROGRESSIONS),
  whatChanged: z.string().max(300),
  advice: z.string().max(300),
});
export type ProgressionReport = z.infer<typeof ProgressionReportSchema>;

// ---- Stored records (local + Firestore share the same shape) ----

export const VisitSchema = z.object({
  id: z.string(),
  spotId: z.string(),
  createdAt: z.number(),
  room: z.string(),
  context: z.string(),
  photoId: z.string(), // IndexedDB key; photo never leaves the device
  photoMime: z.string(),
  observation: ObservationSchema,
  inferenceSource: InferenceSourceSchema,
  report: CloudReportSchema.nullable(),
  reportSource: InferenceSourceSchema.nullable(),
  progression: ProgressionReportSchema.nullable(),
  queued: z.boolean(), // true while the cloud report is waiting for connection
});
export type Visit = z.infer<typeof VisitSchema>;

export const SpotSchema = z.object({
  id: z.string(),
  name: z.string(),
  room: z.string(),
  createdAt: z.number(),
  visitIds: z.array(z.string()),
});
export type Spot = z.infer<typeof SpotSchema>;

export const ROOMS = [
  'Living room',
  'Bedroom',
  'Bathroom',
  'Kitchen',
  'Hallway',
  'Basement',
  'Attic',
  'Exterior wall',
  'Other',
] as const;
