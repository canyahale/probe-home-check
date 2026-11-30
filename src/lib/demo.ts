// Deterministic Demo-mode AI. Used ONLY when no Firebase project is
// configured (or the cloud is unreachable). Every result is badged `Demo` —
// never presented as a real model read. The demo observation needs the user
// to pick what they photographed, because a simulation cannot see the photo.
import {
  type CloudReport,
  type DefectType,
  type Extent,
  type Observation,
  type ProgressionReport,
  DEFECT_LABELS,
} from './schema';

const FEATURES: Record<DefectType, { features: string; colours: string }> = {
  damp: {
    features: 'Dark discoloured patch, edges feather outwards, surface feels cold and slightly soft',
    colours: 'Brown-grey stain with a darker centre, lighter halo at the edge',
  },
  mould: {
    features: 'Cluster of small dark spots spreading from the corner, surface looks powdery in places',
    colours: 'Black and dark green speckles on pale plaster',
  },
  crack: {
    features: 'Single jagged line running diagonally, slightly wider at the top, no loose plaster',
    colours: 'Dark line on off-white plaster, hairline at the lower end',
  },
  peeling_paint: {
    features: 'Paint curling away from the wall in flakes, bare plaster showing underneath',
    colours: 'White paint peeling to reveal grey plaster',
  },
  water_stain: {
    features: 'Roughly circular stain with a darker ring, surface dry to the touch',
    colours: 'Yellow-brown ring stain on a white ceiling',
  },
  leak_mark: {
    features: 'Wet streak running down from a pipe joint, small drip marks below',
    colours: 'Dark wet streak, lighter dried residue around it',
  },
  other: {
    features: 'Visible surface defect, edges and pattern unclear from this photo',
    colours: 'Discolouration on the wall surface',
  },
};

export function demoObservation(defectType: DefectType, extent: Extent = 'medium'): Observation {
  return {
    defectType,
    locationInFrame: 'Centre of the photo, on the wall',
    visibleFeatures: FEATURES[defectType].features,
    extent,
    coloursAndPattern: FEATURES[defectType].colours,
    confidence: 0.6,
    photoQuality: 'good',
  };
}

const REPORTS: Record<DefectType, Omit<CloudReport, 'severity' | 'costBand'>> = {
  damp: {
    causes: [
      { cause: 'Rising damp from ground level', confidence: 0.5, whyItFits: 'Stain starts low on the wall and spreads upwards' },
      { cause: 'Condensation in a poorly ventilated room', confidence: 0.35, whyItFits: 'Patch is on a cold external wall' },
      { cause: 'Slow leak from a pipe inside the wall', confidence: 0.15, whyItFits: 'Localised patch with no obvious external source' },
    ],
    safetyFlags: ['Keep the room ventilated; do not seal the patch with paint until the cause is fixed'],
    plan: [
      'Check outside the wall for blocked gutters or damaged render',
      'Improve ventilation in the room for two weeks and watch the patch',
      'If it grows or the wall feels wet, get a damp specialist to test it',
    ],
    whoToCall: 'damp_specialist',
    whatNotToDo: ['Do not paint over it — that hides the problem, not the cause'],
    followUpQuestions: ['Does the patch feel wet to the touch?', 'Is it on an outside wall or an inside wall?'],
  },
  mould: {
    causes: [
      { cause: 'Condensation mould from poor ventilation', confidence: 0.6, whyItFits: 'Spots cluster in a cold corner where air does not move' },
      { cause: 'Ongoing damp feeding the mould', confidence: 0.4, whyItFits: 'Mould returns quickly after cleaning' },
    ],
    safetyFlags: [
      'Possible black mould — ventilate the room, keep children out, do not bleach-spray blindly',
      'This is triage, not a survey — if anyone in the house has breathing problems, get a professional',
    ],
    plan: [
      'Ventilate the room daily and keep furniture a few centimetres from the wall',
      'Clean the area with a mould cleaner while wearing gloves and a mask',
      'If it comes back within weeks, the cause is damp, not just condensation — get a damp specialist',
    ],
    whoToCall: 'damp_specialist',
    whatNotToDo: ['Do not just wipe it and forget it', 'Do not use a dehumidifier as the only fix without finding the moisture source'],
    followUpQuestions: ['Does the mould come back after cleaning?', 'Is there a bathroom or kitchen on the other side of this wall?'],
  },
  crack: {
    causes: [
      { cause: 'Normal settlement of the building', confidence: 0.55, whyItFits: 'Thin, even crack with no displacement' },
      { cause: 'Plaster shrinkage after drying', confidence: 0.3, whyItFits: 'Crack follows the plaster, not the brickwork' },
      { cause: 'Movement in the structure', confidence: 0.15, whyItFits: 'Cannot be ruled out from one photo' },
    ],
    safetyFlags: ['If the crack is wider than a coin, runs through the wall, or doors nearby stick, get a structural engineer'],
    plan: [
      'Mark both ends of the crack with pencil and the date',
      'Photograph it again in two weeks to see if it has grown',
      'If it is stable, fill and repaint; if it grows, call a structural engineer before repairing',
    ],
    whoToCall: 'structural_engineer',
    whatNotToDo: ['Do not fill a growing crack and assume it is fixed'],
    followUpQuestions: ['How wide is the crack at its widest point?', 'Do doors or windows near it stick?'],
  },
  peeling_paint: {
    causes: [
      { cause: 'Moisture behind the paint', confidence: 0.5, whyItFits: 'Paint lifts in sheets, which points to water underneath' },
      { cause: 'Poor surface preparation when last painted', confidence: 0.35, whyItFits: 'Peeling is patchy rather than tied to a wet area' },
      { cause: 'Age and heat', confidence: 0.15, whyItFits: 'Paint is old and the room gets hot' },
    ],
    safetyFlags: ['If the house was built before 1980, old paint may contain lead — do not sand it dry'],
    plan: [
      'Scrape the loose paint and check whether the plaster underneath is damp',
      'If damp, find the moisture source first (see the damp guidance)',
      'Prime the bare plaster, then repaint',
    ],
    whoToCall: 'general_builder',
    whatNotToDo: ['Do not paint over loose paint'],
    followUpQuestions: ['Is the plaster underneath damp?', 'How old is the paint?'],
  },
  water_stain: {
    causes: [
      { cause: 'Old leak that has since dried', confidence: 0.5, whyItFits: 'Stain is dry with a clear ring, no active wetness' },
      { cause: 'Roof or pipe leak above', confidence: 0.35, whyItFits: 'Stain is on a ceiling below a roof or bathroom' },
      { cause: 'Condensation dripping', confidence: 0.15, whyItFits: 'Stain sits below a cold surface' },
    ],
    safetyFlags: ['If the stain is wet or growing, treat it as an active leak'],
    plan: [
      'Touch the stain — if it is wet, find the source above it now',
      'Check the roof or the room above for leaks',
      'Mark the edge of the stain and re-photograph in a week',
    ],
    whoToCall: 'roofer',
    whatNotToDo: ['Do not repaint a stain while the leak above is still active'],
    followUpQuestions: ['Is the stain wet or dry?', 'What is directly above this spot?'],
  },
  leak_mark: {
    causes: [
      { cause: 'Leaking pipe joint', confidence: 0.6, whyItFits: 'Streak starts at a joint and runs down' },
      { cause: 'Failed seal around a fitting', confidence: 0.4, whyItFits: 'Mark is localised to one fitting' },
    ],
    safetyFlags: ['Turn off the water supply to that pipe if the leak is active and you cannot contain it'],
    plan: [
      'Put a container under the drip and note how fast it fills',
      'Tighten or replace the fitting if you know how — otherwise call a plumber',
      'Dry the area and re-photograph in a few days to confirm it stopped',
    ],
    whoToCall: 'plumber',
    whatNotToDo: ['Do not ignore a slow drip — it rots timber and feeds mould'],
    followUpQuestions: ['Is it dripping now?', 'Can you see which joint it comes from?'],
  },
  other: {
    causes: [
      { cause: 'Surface wear or age', confidence: 0.5, whyItFits: 'No clear pattern pointing to water or movement' },
      { cause: 'Unknown — needs a closer look', confidence: 0.5, whyItFits: 'One photo is not enough to rank causes' },
    ],
    safetyFlags: ['If the defect is growing, get a professional to look at it in person'],
    plan: [
      'Take a closer photo in good light',
      'Note when you first saw it and whether it has changed',
      'Re-photograph in two weeks to check for change',
    ],
    whoToCall: 'general_builder',
    whatNotToDo: ['Do not assume it is cosmetic without watching it'],
    followUpQuestions: ['When did you first notice it?', 'Has it changed since then?'],
  },
};

export function demoReport(observation: Observation): CloudReport {
  const base = REPORTS[observation.defectType];
  const severity = observation.extent === 'large' ? 'act_soon' : observation.extent === 'small' ? 'low' : 'act_soon';
  const costBand =
    observation.defectType === 'crack'
      ? 'Rough band: minor fill and repaint is cheap; a structural visit costs more — check locally'
      : 'Rough band: a specialist visit and repair varies widely by area — check locally';
  return { ...base, severity, costBand };
}

export function demoProgression(prev: Observation, curr: Observation): ProgressionReport {
  const order = { small: 0, medium: 1, large: 2 };
  const label = DEFECT_LABELS[curr.defectType];
  if (curr.defectType !== prev.defectType) {
    return {
      progression: 'stable',
      whatChanged: `The latest photo looks like a different defect (${label}) than the first one — re-take the photo of the same spot.`,
      advice: 'Make sure both photos show the same spot from a similar distance, then check again.',
    };
  }
  if (order[curr.extent] > order[prev.extent]) {
    return {
      progression: 'worse',
      whatChanged: `The ${label.toLowerCase()} has grown from ${prev.extent} to ${curr.extent} since the last photo.`,
      advice: 'It is getting worse — do not wait. Follow the report plan and call the recommended professional.',
    };
  }
  if (order[curr.extent] < order[prev.extent]) {
    return {
      progression: 'better',
      whatChanged: `The ${label.toLowerCase()} has shrunk from ${prev.extent} to ${curr.extent} since the last photo.`,
      advice: 'It is improving. Keep monitoring it with another photo in a few weeks.',
    };
  }
  return {
    progression: 'stable',
    whatChanged: `The ${label.toLowerCase()} looks about the same size as the last photo (${curr.extent}).`,
    advice: 'No clear change. Keep the spot on watch and re-photograph in a few weeks.',
  };
}
