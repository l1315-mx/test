import { NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { getSessionMember } from '@/lib/passkey-session';
import { analyzeRecipeForTagsAndGroup, mergeSmartTags } from '@/lib/smart-tagging';
import type { ImportedRecipeDraft } from '@/lib/types';

const MAX_IMAGES = 6;
const MAX_IMAGE_DATA_URL_LENGTH = 4_500_000; // ~3.3 MB base64 per image
const PREFERRED_GEMINI_MODELS = [
  'gemini-3.8-flash',
  'gemini-flash-latest',
  'gemini-3.5-flash',
  'gemini-3.0-flash',
  'gemini-2.5-flash',
] as const;

let cachedDiscoveredModel: { name: string; expiresAt: number } | null = null;

async function discoverLatestGeminiFlashModel(apiKey: string): Promise<string | null> {
  if (cachedDiscoveredModel && cachedDiscoveredModel.expiresAt > Date.now()) {
    return cachedDiscoveredModel.name;
  }

  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}&pageSize=100`,
      { signal: AbortSignal.timeout(15_000) }
    );
    if (!res.ok) return null;

    const data = (await res.json()) as {
      models?: Array<{
        name?: string;
        supportedGenerationMethods?: string[];
      }>;
    };

    const candidates = (data.models || [])
      .filter(
        (m) =>
          typeof m.name === 'string' &&
          Array.isArray(m.supportedGenerationMethods) &&
          m.supportedGenerationMethods.includes('generateContent')
      )
      .map((m) => (m.name || '').replace(/^models\//, ''))
      .filter((id) => /^gemini-/i.test(id) && !/embedding|imagen|veo|tts|audio|live|aqa/i.test(id));

    if (candidates.length === 0) return null;

    // Score flash models highest, preferring newest version numbers and stable (non-preview/exp) names
    const scoreModel = (id: string): number => {
      let score = 0;
      if (/flash/i.test(id)) score += 1000;
      if (/lite/i.test(id)) score -= 50;
      if (/preview|exp|experimental/i.test(id)) score -= 25;
      if (/latest/i.test(id)) score += 80;
      const verMatch = id.match(/gemini-(\d+)(?:\.(\d+))?/i);
      if (verMatch) {
        const major = Number(verMatch[1]) || 0;
        const minor = Number(verMatch[2]) || 0;
        score += major * 100 + minor * 10;
      }
      return score;
    };

    candidates.sort((a, b) => scoreModel(b) - scoreModel(a));
    const best = candidates[0];
    if (best) {
      cachedDiscoveredModel = {
        name: best,
        expiresAt: Date.now() + 60 * 60 * 1000, // 1 hour
      };
      return best;
    }
    return null;
  } catch {
    return null;
  }
}

interface ExtractRequestBody {
  images?: Array<{
    dataUrl: string;
    mimeType?: string;
  }>;
  rawText?: string;
  sourceNote?: string;
}

interface GeminiExtractedPayload {
  title?: unknown;
  summary?: unknown;
  sourceName?: unknown;
  prepMinutes?: unknown;
  cookMinutes?: unknown;
  servings?: unknown;
  servingsLabel?: unknown;
  ingredients?: unknown;
  ingredientsText?: unknown;
  steps?: unknown;
  tags?: unknown;
  warning?: unknown;
}

function parseDataUrl(dataUrl: string, fallbackMime?: string): { mimeType: string; base64: string } | null {
  const match = dataUrl.match(/^data:(image\/(?:jpeg|jpg|png|webp|heic|heif));base64,([A-Za-z0-9+/=\s]+)$/i);
  if (!match) return null;
  const mimeType = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
  const base64 = match[2].replace(/\s+/g, '');
  if (!base64) return null;
  return { mimeType: mimeType || fallbackMime || 'image/jpeg', base64 };
}

function clampInt(val: unknown, min: number, max: number, fallback: number): number {
  const n = typeof val === 'number' ? val : typeof val === 'string' ? Number(val) : NaN;
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

function normalizeGeminiDraft(
  parsed: GeminiExtractedPayload,
  fallbackSourceNote: string
): ImportedRecipeDraft {
  const title =
    typeof parsed.title === 'string' && parsed.title.trim()
      ? parsed.title.trim().slice(0, 140)
      : 'Untitled Recipe Card';

  const summary =
    typeof parsed.summary === 'string' ? parsed.summary.trim().slice(0, 320) : '';

  const sourceName =
    typeof parsed.sourceName === 'string' && parsed.sourceName.trim()
      ? parsed.sourceName.trim().slice(0, 100)
      : fallbackSourceNote.trim().slice(0, 100);

  let ingredientsText = '';
  if (typeof parsed.ingredientsText === 'string' && parsed.ingredientsText.trim()) {
    ingredientsText = parsed.ingredientsText.replace(/\r\n?/g, '\n').trim();
  } else if (Array.isArray(parsed.ingredients)) {
    ingredientsText = parsed.ingredients
      .map((item) => (typeof item === 'string' ? item.trim() : ''))
      .filter(Boolean)
      .join('\n');
  }

  const steps: string[] = Array.isArray(parsed.steps)
    ? parsed.steps
        .map((s) => (typeof s === 'string' ? s.trim().replace(/^\d+[\.)]\s+/, '') : ''))
        .filter(Boolean)
        .slice(0, 60)
    : [];

  const rawTags: string[] = Array.isArray(parsed.tags)
    ? parsed.tags
        .map((t) => (typeof t === 'string' ? t.trim().toLowerCase() : ''))
        .filter(Boolean)
    : [];

  const smart = analyzeRecipeForTagsAndGroup({
    title,
    summary,
    ingredientsText,
    steps,
    tags: rawTags,
  });

  const tags = mergeSmartTags(rawTags, smart.suggestedTags).slice(0, 12);

  const warning =
    typeof parsed.warning === 'string' && parsed.warning.trim()
      ? parsed.warning.trim().slice(0, 260)
      : undefined;

  return {
    title,
    summary,
    sourceName,
    sourceUrl: '',
    prepMinutes: clampInt(parsed.prepMinutes, 0, 1440, 0),
    cookMinutes: clampInt(parsed.cookMinutes, 0, 2880, 0),
    servings: clampInt(parsed.servings, 1, 200, 4),
    servingsLabel:
      typeof parsed.servingsLabel === 'string' && parsed.servingsLabel.trim()
        ? parsed.servingsLabel.trim().slice(0, 30)
        : 'servings',
    ingredientsText,
    steps,
    tags,
    heroImageUrl: '',
    warning,
  };
}

function buildRecipeExtractionPrompt(hasImages: boolean, rawText: string): string {
  const inputDesc = hasImages && rawText
    ? 'the attached recipe card photo(s) AND the accompanying notes/text'
    : hasImages
    ? 'the attached recipe card photo(s) (which may be handwritten cursive, printed 3x5 index cards, front and back, or cookbook pages)'
    : 'the provided unstructured recipe text or voice dictation';

  return [
    `You are an expert family cookbook archivist. Carefully transcribe and structure ${inputDesc} into a clean JSON recipe card.`,
    '',
    'Rules:',
    '- Preserve exact family measurements, fractions (e.g. "1/2 cup", "1 1/2 tsp"), oven temperatures, pan sizes, and personal notes accurately.',
    '- If multiple images are provided (e.g. front and back of a card), combine them seamlessly into one complete recipe.',
    '- Put each ingredient on its own line in "ingredients" (use section headers ending with ":" like "For the glaze:" if the card has sub-sections).',
    '- Put each direction step as a clear, concise string in "steps" without leading step numbers.',
    '- Infer "prepMinutes", "cookMinutes", and "servings" as integers (use 0 if time is not mentioned, 4 if servings are not mentioned).',
    '- Put any attribution written on the card (e.g. "Grandma Rose", "NYT Cooking", "Better Homes & Gardens") in "sourceName", or "" if none.',
    '- If any word or measurement on a handwritten card is smudged or hard to read, make your best guess and mention it briefly in "warning" so the user can double-check.',
    '',
    'Return ONLY a valid JSON object matching this exact schema:',
    '{',
    '  "title": "string",',
    '  "summary": "1-2 sentence warm description of the dish",',
    '  "sourceName": "string (cookbook, website, or family attribution written on the card, or empty string)",',
    '  "prepMinutes": 0,',
    '  "cookMinutes": 0,',
    '  "servings": 4,',
    '  "servingsLabel": "servings | cookies | loaves | etc.",',
    '  "ingredients": ["1 cup all-purpose flour", "..."],',
    '  "steps": ["Preheat oven to 350°F...", "..."],',
    '  "tags": ["baking", "dessert"],',
    '  "warning": "optional short note if any handwritten text was hard to read, otherwise empty string"',
    '}',
    rawText ? `\nAdditional text / notes from the user:\n"""\n${rawText.slice(0, 12000)}\n"""` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

async function trySingleGeminiModel(
  apiKey: string,
  model: string,
  parts: Array<{ text: string } | { inline_data: { mime_type: string; data: string } }>
): Promise<
  | { ok: true; payload: GeminiExtractedPayload; model: string }
  | { ok: false; retryableModelError: boolean; message: string }
> {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ role: 'user', parts }],
      generationConfig: {
        temperature: 0.15,
        responseMimeType: 'application/json',
      },
    }),
    signal: AbortSignal.timeout(45_000),
  });

  if (!res.ok) {
    const errBody = (await res.json().catch(() => ({}))) as {
      error?: { message?: string; status?: string };
    };
    const msg = errBody?.error?.message || `HTTP ${res.status}`;
    const isModelUnavailable =
      res.status === 404 ||
      res.status === 410 ||
      res.status === 503 ||
      /no longer available|not found|is not supported|deprecated/i.test(msg);

    if (isModelUnavailable) {
      return { ok: false, retryableModelError: true, message: msg };
    }
    if (res.status === 400 || res.status === 401 || res.status === 403) {
      return {
        ok: false,
        retryableModelError: false,
        message: `Google Gemini rejected the API key or request (${msg}). Check your Gemini API key in Family Settings.`,
      };
    }
    if (res.status === 429) {
      return {
        ok: false,
        retryableModelError: false,
        message:
          'Google Gemini rate limit reached. Wait a moment and try again, or use On-Device ML.',
      };
    }
    return {
      ok: false,
      retryableModelError: false,
      message: `Google Gemini error: ${msg}`,
    };
  }

  const data = (await res.json()) as {
    candidates?: Array<{
      content?: { parts?: Array<{ text?: string }> };
    }>;
  };

  const textOut =
    data.candidates?.[0]?.content?.parts
      ?.map((p) => p.text || '')
      .join('')
      .trim() || '';

  if (!textOut) {
    return { ok: false, retryableModelError: true, message: 'Gemini returned an empty response.' };
  }

  const jsonText = textOut
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  try {
    const payload = JSON.parse(jsonText) as GeminiExtractedPayload;
    return { ok: true, payload, model };
  } catch {
    return { ok: false, retryableModelError: true, message: 'Gemini returned invalid JSON.' };
  }
}

async function callGemini(
  apiKey: string,
  prompt: string,
  parsedImages: Array<{ mimeType: string; base64: string }>
): Promise<{ payload: GeminiExtractedPayload; model: string }> {
  const parts: Array<
    | { text: string }
    | { inline_data: { mime_type: string; data: string } }
  > = [{ text: prompt }];

  for (const img of parsedImages) {
    parts.push({
      inline_data: {
        mime_type: img.mimeType,
        data: img.base64,
      },
    });
  }

  const tried = new Set<string>();
  const initialCandidates: string[] = [];
  if (cachedDiscoveredModel && cachedDiscoveredModel.expiresAt > Date.now()) {
    initialCandidates.push(cachedDiscoveredModel.name);
  }
  for (const m of PREFERRED_GEMINI_MODELS) {
    if (!initialCandidates.includes(m)) initialCandidates.push(m);
  }

  let lastError = 'Gemini request failed.';

  for (const model of initialCandidates) {
    tried.add(model);
    const result = await trySingleGeminiModel(apiKey, model, parts);
    if (result.ok) {
      cachedDiscoveredModel = {
        name: result.model,
        expiresAt: Date.now() + 60 * 60 * 1000,
      };
      return { payload: result.payload, model: result.model };
    }
    lastError = result.message;
    if (!result.retryableModelError) {
      throw new Error(result.message);
    }
  }

  // Fallback: query the Gemini models list API to auto-discover the newest active Flash model
  cachedDiscoveredModel = null;
  const discovered = await discoverLatestGeminiFlashModel(apiKey);
  if (discovered && !tried.has(discovered)) {
    const result = await trySingleGeminiModel(apiKey, discovered, parts);
    if (result.ok) {
      return { payload: result.payload, model: result.model };
    }
    lastError = result.message;
  }

  throw new Error(lastError);
}

export async function POST(request: Request) {
  const session = await getSessionMember(request);
  if (!session) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  try {
    const body = (await request.json()) as ExtractRequestBody;
    const rawImages = Array.isArray(body.images) ? body.images.slice(0, MAX_IMAGES) : [];
    const rawText = typeof body.rawText === 'string' ? body.rawText.trim() : '';
    const sourceNote = typeof body.sourceNote === 'string' ? body.sourceNote.trim() : '';

    if (rawImages.length === 0 && !rawText) {
      return NextResponse.json(
        { error: 'Provide at least one recipe card photo or some recipe text.' },
        { status: 400 }
      );
    }

    const parsedImages: Array<{ mimeType: string; base64: string }> = [];
    for (const img of rawImages) {
      if (!img || typeof img.dataUrl !== 'string') continue;
      if (img.dataUrl.length > MAX_IMAGE_DATA_URL_LENGTH) {
        return NextResponse.json(
          { error: 'One of the card photos is too large. Please try a smaller photo.' },
          { status: 413 }
        );
      }
      const parsed = parseDataUrl(img.dataUrl, img.mimeType);
      if (parsed) {
        parsedImages.push(parsed);
      }
    }

    if (parsedImages.length === 0 && !rawText) {
      return NextResponse.json(
        { error: 'Could not read image data. Supported formats: JPEG, PNG, WebP.' },
        { status: 400 }
      );
    }

    // Load Gemini API key from Family Settings (Firestore) or Cloud Run env
    const db = getAdminDb();
    const configSnap = await db.collection('familyConfig').doc('main').get();
    const configData = (configSnap.data() || {}) as {
      aiApiKey?: string;
    };

    const apiKey =
      (configData.aiApiKey || '').trim() ||
      (process.env.GEMINI_API_KEY || '').trim();

    if (!apiKey) {
      return NextResponse.json(
        {
          error:
            'Google Gemini is not connected yet. Add your free Gemini API key in Family Settings, or use On-Device ML (works offline with no key).',
          needsKey: true,
        },
        { status: 422 }
      );
    }

    const prompt = buildRecipeExtractionPrompt(parsedImages.length > 0, rawText);
    const { payload, model } = await callGemini(apiKey, prompt, parsedImages);
    const draft = normalizeGeminiDraft(
      payload,
      sourceNote || (parsedImages.length > 0 ? 'Scanned Recipe Card' : '')
    );

    return NextResponse.json({
      draft,
      engine: 'gemini',
      model,
    });
  } catch (err) {
    console.error('POST /api/recipes/ai-extract error:', err);
    const message =
      err instanceof Error ? err.message : 'Could not extract recipe card with Gemini.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
