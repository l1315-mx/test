'use client';

import { parseRecipeFromSocialText } from './social-recipe-parser';
import { analyzeRecipeForTagsAndGroup, mergeSmartTags } from './smart-tagging';
import type { ImportedRecipeDraft } from './types';

export interface MlCardReadProgress {
  percent: number;
  status: string;
}

export interface MlCardReadResult {
  draft: ImportedRecipeDraft;
  rawText: string;
  confidence: number;
  pageCount: number;
}

/**
 * Enhances a recipe card image on an offscreen canvas before OCR:
 * - Applies optional rotation (from the scan viewer)
 * - Boosts luminance contrast so pale-blue / pink 3x5 card ruled lines fade
 *   to white while dark ink remains crisp and legible.
 */
async function preprocessCardImageForOcr(
  dataUrl: string,
  rotationDeg = 0
): Promise<string> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return dataUrl;
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const maxDim = 2000;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const normRot = ((rotationDeg % 360) + 360) % 360;
        const swap = normRot === 90 || normRot === 270;

        const canvas = document.createElement('canvas');
        canvas.width = swap ? h : w;
        canvas.height = swap ? w : h;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) {
          resolve(dataUrl);
          return;
        }

        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        ctx.save();
        ctx.translate(canvas.width / 2, canvas.height / 2);
        if (normRot !== 0) {
          ctx.rotate((normRot * Math.PI) / 180);
        }
        ctx.drawImage(img, -w / 2, -h / 2, w, h);
        ctx.restore();

        // Luminance + gentle contrast stretch to suppress pale 3x5 card lines
        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const data = imageData.data;
        const contrast = 1.35;
        const intercept = 128 * (1 - contrast) + 12;

        for (let i = 0; i < data.length; i += 4) {
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          // Weight blue slightly higher so pale-blue horizontal card lines wash out
          const lum = 0.28 * r + 0.52 * g + 0.2 * b;
          let adj = lum * contrast + intercept;
          if (adj > 224) adj = 255;
          else if (adj < 0) adj = 0;
          const v = Math.round(adj);
          data[i] = v;
          data[i + 1] = v;
          data[i + 2] = v;
        }
        ctx.putImageData(imageData, 0, 0);
        resolve(canvas.toDataURL('image/png'));
      } catch {
        resolve(dataUrl);
      }
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

/**
 * Cleans common OCR artifacts found on scanned 3x5 recipe cards & cookbook pages.
 */
export function cleanRecipeCardOcrText(raw: string): string {
  return raw
    .replace(/\r\n?/g, '\n')
    // Remove stray horizontal rule artifacts from 3x5 lines
    .replace(/^[_\-=~|•·]{3,}\s*$/gm, '')
    // Fix common fraction OCR glitches like "l/2", "I/4", "1 / 2"
    .replace(/\b[lI|]\s*\/\s*([2348])\b/g, '1/$1')
    .replace(/\b([1-9])\s*\/\s*([2348])\b/g, '$1/$2')
    // Fix "l tsp" / "l cup" / "l tbsp"
    .replace(/(^|\s)[lI|]\s+(tsp|tbsp|cup|cups|oz|lb|lbs|clove|cloves|pinch|can|pkg)\b/gi, '$11 $2')
    // Normalize oven temperatures like "350 F" or "350° F"
    .replace(/\b([2-5][0-9]{2})\s*[°º]?\s*([FC])\b/g, '$1°$2')
    // Collapse excessive blank lines
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Parses unstructured recipe text (from OCR, pasted notes, or voice dictation)
 * into a structured ImportedRecipeDraft completely offline.
 */
export function parseFreeformRecipeCardText(
  rawText: string,
  options?: {
    sourceNote?: string;
    titleHint?: string;
  }
): ImportedRecipeDraft {
  const cleaned = cleanRecipeCardOcrText(rawText);
  const parsed = parseRecipeFromSocialText({
    text: cleaned,
    titleHint: options?.titleHint,
    platformLabel: options?.sourceNote || 'Scanned Recipe Card',
  });

  // Enrich with intelligent culinary tags
  const smart = analyzeRecipeForTagsAndGroup({
    title: parsed.title,
    summary: parsed.summary,
    ingredientsText: parsed.ingredientsText,
    steps: parsed.steps,
    tags: parsed.tags,
  });

  return {
    ...parsed,
    sourceName: options?.sourceNote?.trim() || parsed.sourceName || 'Scanned Recipe Card',
    tags: mergeSmartTags(parsed.tags, smart.suggestedTags).slice(0, 12),
  };
}

/**
 * Runs on-device ML OCR (Tesseract.js WASM) across one or more recipe card
 * images and parses the extracted text into a structured recipe card draft.
 * Dynamically imports tesseract.js so it adds 0 kB to initial page load.
 */
export async function readRecipeCardsWithMl(
  images: Array<{ dataUrl: string; rotationDeg?: number }>,
  onProgress?: (progress: MlCardReadProgress) => void
): Promise<MlCardReadResult> {
  if (images.length === 0) {
    throw new Error('Upload at least one recipe card photo first.');
  }

  onProgress?.({ percent: 5, status: 'Loading on-device ML text reader…' });

  // Dynamic import keeps initial bundle tiny
  const { createWorker } = await import('tesseract.js');

  let currentPageIndex = 0;
  const totalPages = images.length;

  const worker = await createWorker('eng', 1, {
    logger: (msg: { status?: string; progress?: number }) => {
      if (!onProgress) return;
      const p = typeof msg.progress === 'number' ? msg.progress : 0;
      if (msg.status === 'loading tesseract core' || msg.status === 'initializing tesseract') {
        onProgress({ percent: Math.round(5 + p * 10), status: 'Starting on-device ML engine…' });
      } else if (msg.status === 'loading language traineddata') {
        onProgress({
          percent: Math.round(15 + p * 15),
          status: 'Loading English reading model (cached for offline use)…',
        });
      } else if (msg.status === 'recognizing text') {
        const pageSpan = 65 / totalPages;
        const base = 30 + currentPageIndex * pageSpan;
        onProgress({
          percent: Math.min(95, Math.round(base + p * pageSpan)),
          status:
            totalPages > 1
              ? `Reading card photo ${currentPageIndex + 1} of ${totalPages}…`
              : 'Reading recipe card text…',
        });
      }
    },
  });

  try {
    const pageTexts: string[] = [];
    let confidenceSum = 0;

    for (let i = 0; i < images.length; i++) {
      currentPageIndex = i;
      onProgress?.({
        percent: Math.round(28 + (i / totalPages) * 65),
        status:
          totalPages > 1
            ? `Enhancing & reading photo ${i + 1} of ${totalPages}…`
            : 'Enhancing & reading recipe card…',
      });

      const prepared = await preprocessCardImageForOcr(
        images[i].dataUrl,
        images[i].rotationDeg || 0
      );
      const { data } = await worker.recognize(prepared);
      const text = (data.text || '').trim();
      if (text) {
        pageTexts.push(text);
      }
      if (typeof data.confidence === 'number') {
        confidenceSum += data.confidence;
      }
    }

    onProgress?.({ percent: 97, status: 'Organizing ingredients & steps onto your 3×5 card…' });

    const combinedRaw = pageTexts.join('\n\n').trim();
    const avgConfidence = totalPages > 0 ? Math.round(confidenceSum / totalPages) : 0;

    if (!combinedRaw) {
      throw new Error(
        'On-device ML could not detect readable text on this image. Try better lighting, rotating the card upright, or connecting Google Gemini in Settings for handwritten cursive cards.'
      );
    }

    const draft = parseFreeformRecipeCardText(combinedRaw, {
      sourceNote: 'Scanned Recipe Card',
    });

    if (avgConfidence < 55) {
      draft.warning =
        'Handwriting or lighting made some lines uncertain—review the side-by-side card and tweak any measurements. (Tip: connect Google Gemini in Settings for cursive handwriting.)';
    }

    onProgress?.({ percent: 100, status: 'Done!' });

    return {
      draft,
      rawText: combinedRaw,
      confidence: avgConfidence,
      pageCount: totalPages,
    };
  } finally {
    await worker.terminate();
  }
}
