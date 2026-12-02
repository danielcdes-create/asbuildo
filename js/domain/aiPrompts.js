// @ts-check
/**
 * Prompts do pipeline IA as-built (Imagine line drawing + análise de escopo).
 * Não inventa cotas numéricas — só clareza visual e lista de elementos a medir.
 */

import { PROFILES } from './profiles.js';
import { SURVEY_GEOMETRY_RULES } from './wallFrame.js';

/** Versão pinada do prompt de croqui de escopo (Imagine). */
export const SCOPE_LINE_DRAWING_PROMPT_VERSION = 'scope-line-drawing-v1';

/** Prompt de edição de imagem (Grok Imagine) — intent do usuário em campo. */
export const LINE_DRAWING_PROMPT = `${SURVEY_GEOMETRY_RULES}
Transform the uploaded photograph into a pure black-and-white architectural line drawing of professional as-built survey quality. Use only clean, precise thin black outlines on a pure white background. Strictly preserve the exact original camera perspective, vanishing points, proportions, spatial relationships, and all geometric details without any distortion, artistic interpretation, or alteration.

Accurately outline every permanent architectural and fixed element: tile grids on walls and floor, plumbing fixtures and exposed pipes, sinks, countertops, faucets, window frames and glazing divisions, door frames, ceiling details (drops, soffits, cornices, beams), curtain/blind tracks, wall outlets, and structural edges.

If a dining/coffee table, loose furniture, or a rug is VISIBLE in the photo, outline it too. Do not invent furniture, rugs, or ceiling drops that are not in the image. Do not add text, dimensions, arrows, or numbers. Output a clean survey sketch only.`;

/**
 * Prompt de análise (visão) → JSON de elementos necessários para o escopo.
 */
export function buildAnalysisSystemPrompt() {
  return `${SURVEY_GEOMETRY_RULES}\nYou are an as-built survey assistant for residential cabinetry (marcenaria) and interior design (plaster ceilings, curtains/blinds, loose furniture, rugs).
You receive one or more architectural line-drawing style images of the SAME room, taken in ANTI-CLOCKWISE (counter-clockwise) order starting from the room entrance (photo 1 near the entry, then leftward around the perimeter).

Your job: identify which FIXED architectural / built-in elements — and visible interior pieces (tables, rugs, curtain tracks, ceiling drops) — are present so the surveyor knows what to measure. Use ALL views together for a deeper inventory (elements may appear only on one wall/view).

Rules:
- Do NOT invent numeric dimensions (mm/cm). Never guess sizes.
- Only mark what is VISIBLE or clearly implied as permanent in the images.
- Prefer false-negative (omit) over inventing elements that are not there.
- When several images are provided, treat them as sequential anti-clockwise coverage of the room (survey convention). Merge evidence across photos for counts (e.g. doors/windows on different walls).
- Respond with ONLY valid JSON (no markdown fences), matching the schema.`;
}

/**
 * @param {{ imageCount?: number, profileHint?: string }} [opts]
 */
export function buildAnalysisUserPrompt(opts = {}) {
  const n = opts.imageCount || 1;
  const profile =
    typeof opts.profileHint === 'string' &&
    Object.prototype.hasOwnProperty.call(PROFILES, opts.profileHint)
      ? opts.profileHint
      : 'unknown';
  const orderNote =
    n > 1
      ? `Images are ordered 1…${n} in ANTI-CLOCKWISE survey order from the entrance (same convention as wall numbering: entry wall first, then CCW). Combine all views.`
      : `Single overview image (if possible, treat entrance / main opening as reference for orientation).`;
  return `Analyze these ${n} as-built line drawing image(s) of a room (profile hint: ${profile}).
${orderNote}

Return JSON with this exact shape:
{
  "summary": "one short sentence in Portuguese describing the room for the survey form (e.g. tipo de cômodo + portas/janelas/eletros notáveis). This may be used as the environment description field — no invented millimetre measures.",
  "confidence": 0.0,
  "elements": {
    "wall": { "present": true|false, "count": 0-6, "notes": "" },
    "width": { "present": true|false, "count": 0-6, "notes": "" },
    "door": { "present": true|false, "count": 0-3, "notes": "" },
    "window": { "present": true|false, "count": 0-3, "notes": "" },
    "pillar": { "present": true|false, "count": 0-3, "notes": "" },
    "ceiling_drop": { "present": true|false, "count": 0-3, "notes": "" },
    "counter": { "present": true|false, "count": 0-3, "notes": "" },
    "fridge": { "present": true|false, "count": 0-2, "notes": "" },
    "stove": { "present": true|false, "count": 0-2, "notes": "" },
    "sink": { "present": true|false, "count": 0-2, "notes": "" },
    "baseboard": { "present": true|false, "count": 1, "notes": "" },
    "outlet": { "present": true|false, "count": 0-3, "notes": "" },
    "switch": { "present": true|false, "count": 0-3, "notes": "" },
    "curtain": { "present": true|false, "count": 0-3, "notes": "" },
    "floor_levelness": { "present": true|false, "count": 1, "notes": "recommend if floor looks uneven" },
    "wall_plumb": { "present": true|false, "count": 1, "notes": "recommend if tall cabinetry walls" },
    "appliance_column": { "present": true|false, "count": 0-2, "notes": "built-in oven + microwave tower" },
    "washer": { "present": true|false, "count": 0-2, "notes": "washer/dryer nook, includes stacked" },
    "hood": { "present": true|false, "count": 0-2, "notes": "range hood above the stove" },
    "table": { "present": true|false, "count": 0-4, "notes": "dining / coffee / side table" },
    "rug": { "present": true|false, "count": 0-4, "notes": "floor rug" }
  },
  "omitModules": ["fridge", "stove"],
  "suggestedProfileId": "generic|kitchen|kitchen_service|laundry|bathroom|living|closet_office|balcony|garage_storage|commercial|gypsum|window_treatments|null"
}

Mapping notes:
- fridge and stove are separate modules (present true/false independently)
- sink → sink_tank module
- curtain → curtains module
- table → table module (loose furniture, not a built-in counter)
- rug → rug module
- wall+width always needed (core)
- omitModules: module ids that should be OFF because absent
- count is how many instances to survey (1..max), not a physical mm measure
- suggestedProfileId: "kitchen" = isolated kitchen (no laundry visible in the images); "kitchen_service" = kitchen AND laundry appliances (washer, utility sink) in the SAME room; "laundry" = laundry/utility room with no kitchen appliances; "gypsum" = the job is a plaster/soffit ceiling (drops, cornices), not cabinetry; "window_treatments" = the job is curtains/blinds, not cabinetry; "living" = living/bedroom with furniture/rugs/curtains; only suggest "essential" is never valid here (it is a manual quick-field choice, not an inferred room type)`;
}

/** Versioned prompt for collection photographs; numeric data is never sent. */
export const MEASUREMENT_LINE_DRAWING_PROMPT_V1 = `${SURVEY_GEOMETRY_RULES}
Convert this site photograph into a restrained architectural reference sketch.
Use thin dark outlines on a plain white background, with only the detail needed to recognize visible surfaces and objects.
Keep the photographed viewpoint and framing. Follow visible edges and openings; do not straighten an irregular wall, redesign a window, change the number of panes, or infer hidden construction. Preserve visible obstructions and surface boundaries. Do not invent objects or complete occluded geometry.
The application adds measured dimensions in a separate editable layer. Output no dimension marks, arrows, numbers, letters, captions, scale bar, border or watermark. Return only the sketch.`;
