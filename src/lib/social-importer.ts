import * as cheerio from 'cheerio';
import { parseRecipeFromHtml } from './recipe-html-parser';
import {
  isBlockedHostname,
  safeFetchText,
  safeResolveRedirectUrl,
  type SafeFetchTextResult,
} from './safe-fetch';
import {
  detectSocialPlatform,
  extractFirstUrlFromText,
  extractYouTubeVideoId,
  parseRecipeFromSocialText,
} from './social-recipe-parser';
import type { ImportedRecipeDraft } from './types';

export { isBlockedHostname };

const FETCH_TIMEOUT_MS = 10_000;
const BROWSER_USER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

async function fetchWithTimeout(
  url: string,
  headers: Record<string, string> = {}
): Promise<SafeFetchTextResult> {
  return safeFetchText(url, {
    timeoutMs: FETCH_TIMEOUT_MS,
    maxBytes: 4_000_000,
    maxRedirects: 5,
    headers: {
      'User-Agent': BROWSER_USER_AGENT,
      'Accept-Language': 'en-US,en;q=0.9',
      ...headers,
    },
  });
}

function extractBalancedJsonObject(source: string, marker: string): Record<string, unknown> | null {
  const markerIdx = source.indexOf(marker);
  if (markerIdx === -1) return null;
  const start = source.indexOf('{', markerIdx + marker.length);
  if (start === -1) return null;

  let depth = 0;
  let inString = false;
  let escaped = false;
  const limit = Math.min(source.length, start + 600_000);

  for (let i = start; i < limit; i++) {
    const ch = source[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
    } else if (ch === '{') {
      depth++;
    } else if (ch === '}') {
      depth--;
      if (depth === 0) {
        try {
          return JSON.parse(source.slice(start, i + 1)) as Record<string, unknown>;
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

async function fetchYouTubeCaptionTranscript(
  playerResponse: Record<string, unknown>
): Promise<string> {
  try {
    const captions = playerResponse.captions as
      | {
          playerCaptionsTracklistRenderer?: {
            captionTracks?: Array<{
              baseUrl?: string;
              languageCode?: string;
              kind?: string;
            }>;
          };
        }
      | undefined;

    const tracks = captions?.playerCaptionsTracklistRenderer?.captionTracks;
    if (!Array.isArray(tracks) || tracks.length === 0) return '';

    // Prefer manual English captions, then auto English, then first available
    const chosen =
      tracks.find((t) => t.languageCode?.startsWith('en') && t.kind !== 'asr') ||
      tracks.find((t) => t.languageCode?.startsWith('en')) ||
      tracks[0];

    if (!chosen?.baseUrl) return '';

    const capUrl = new URL(chosen.baseUrl);
    if (isBlockedHostname(capUrl.hostname)) return '';

    const res = await fetchWithTimeout(capUrl.toString(), {
      Accept: 'application/xml,text/xml,*/*',
    });
    if (!res.ok) return '';

    const xml = res.text;
    const $ = cheerio.load(xml, { xmlMode: true });
    const parts: string[] = [];
    $('text, s, p').each((_, el) => {
      const txt = $(el).text().replace(/\s+/g, ' ').trim();
      if (txt) parts.push(txt);
    });
    if (parts.length === 0) return '';

    // Decode any nested HTML entities inside YouTube caption XML
    const joined = parts.join(' ');
    return cheerio.load(`<span>${joined}</span>`).text().replace(/\s+/g, ' ').trim();
  } catch {
    return '';
  }
}

async function importFromYouTube(
  rawUrl: string,
  extraCaptionText: string
): Promise<ImportedRecipeDraft> {
  const yt = extractYouTubeVideoId(rawUrl);
  const canonicalUrl = yt ? `https://www.youtube.com/watch?v=${yt.videoId}` : rawUrl;
  const platformLabel = yt?.isShort ? 'YouTube Shorts' : 'YouTube';

  let titleHint = '';
  let authorHint = '';
  let description = '';
  let heroImageUrl = yt ? `https://i.ytimg.com/vi/${yt.videoId}/hqdefault.jpg` : '';
  let playerResponse: Record<string, unknown> | null = null;

  // 1. Fetch public YouTube watch page for full description + caption tracks
  try {
    const res = await fetchWithTimeout(canonicalUrl, {
      Accept: 'text/html,application/xhtml+xml',
    });
    if (res.ok) {
      const html = res.text;
      playerResponse =
        extractBalancedJsonObject(html, 'var ytInitialPlayerResponse =') ||
        extractBalancedJsonObject(html, 'ytInitialPlayerResponse =');

      const videoDetails = playerResponse?.videoDetails as
        | {
            title?: string;
            author?: string;
            shortDescription?: string;
            thumbnail?: { thumbnails?: Array<{ url?: string; width?: number }> };
          }
        | undefined;

      if (videoDetails) {
        if (videoDetails.title) titleHint = videoDetails.title;
        if (videoDetails.author) authorHint = videoDetails.author;
        if (videoDetails.shortDescription) description = videoDetails.shortDescription;
        const thumbs = videoDetails.thumbnail?.thumbnails;
        if (Array.isArray(thumbs) && thumbs.length > 0) {
          const best = [...thumbs].sort((a, b) => (b.width || 0) - (a.width || 0))[0];
          if (best?.url) heroImageUrl = best.url;
        }
      } else {
        const $ = cheerio.load(html);
        titleHint = $('meta[property="og:title"]').attr('content') || $('title').text() || '';
        description =
          $('meta[property="og:description"]').attr('content') ||
          $('meta[name="description"]').attr('content') ||
          '';
        heroImageUrl = $('meta[property="og:image"]').attr('content') || heroImageUrl;
      }
    }
  } catch {
    // Fall back to oEmbed below
  }

  // 2. Fallback to YouTube's public oEmbed endpoint for title/author/thumbnail
  if (!titleHint || !authorHint) {
    try {
      const oembedRes = await fetchWithTimeout(
        `https://www.youtube.com/oembed?url=${encodeURIComponent(canonicalUrl)}&format=json`,
        { Accept: 'application/json' }
      );
      if (oembedRes.ok) {
        const oembed = JSON.parse(oembedRes.text) as {
          title?: string;
          author_name?: string;
          thumbnail_url?: string;
        };
        if (!titleHint && oembed.title) titleHint = oembed.title;
        if (!authorHint && oembed.author_name) authorHint = oembed.author_name;
        if (!heroImageUrl && oembed.thumbnail_url) heroImageUrl = oembed.thumbnail_url;
      }
    } catch {
      // Ignore oEmbed failure
    }
  }

  const combinedText = [extraCaptionText, description].filter(Boolean).join('\n\n');
  const firstPass = parseRecipeFromSocialText({
    text: combinedText,
    titleHint,
    authorHint,
    sourceUrl: rawUrl,
    heroImageUrl,
    platformLabel,
  });

  // 3. If the description lacked ingredients, try fetching public video captions/transcript
  if (!firstPass.ingredientsText && playerResponse) {
    const transcript = await fetchYouTubeCaptionTranscript(playerResponse);
    if (transcript) {
      const transcriptDraft = parseRecipeFromSocialText({
        text: transcript,
        titleHint: firstPass.title || titleHint,
        authorHint,
        sourceUrl: rawUrl,
        heroImageUrl,
        platformLabel,
        usedTranscript: true,
      });
      if (transcriptDraft.ingredientsText || transcriptDraft.steps.some((s) => s.trim())) {
        return {
          ...transcriptDraft,
          summary: firstPass.summary || transcriptDraft.summary,
          tags: Array.from(new Set([...firstPass.tags, ...transcriptDraft.tags])).slice(0, 8),
        };
      }
    }
  }

  return firstPass;
}

async function importFromTikTok(
  rawUrl: string,
  extraCaptionText: string
): Promise<ImportedRecipeDraft> {
  let targetUrl = rawUrl;
  let titleHint = '';
  let authorHint = '';
  let caption = '';
  let heroImageUrl = '';

  // Resolve short TikTok redirect links (vm.tiktok.com / vt.tiktok.com) if needed
  try {
    const parsed = new URL(rawUrl);
    if (/^(?:vm|vt)\.tiktok\.com$/i.test(parsed.hostname)) {
      const resolved = await safeResolveRedirectUrl(rawUrl, {
        timeoutMs: FETCH_TIMEOUT_MS,
        headers: { 'User-Agent': BROWSER_USER_AGENT, Accept: 'text/html' },
      });
      if (resolved && !isBlockedHostname(new URL(resolved).hostname)) {
        targetUrl = resolved;
      }
    }
  } catch {
    // Keep original URL
  }

  // TikTok's official public oEmbed endpoint returns full post caption, creator, and thumbnail
  try {
    const oembedRes = await fetchWithTimeout(
      `https://www.tiktok.com/oembed?url=${encodeURIComponent(targetUrl)}`,
      { Accept: 'application/json' }
    );
    if (oembedRes.ok) {
      const data = JSON.parse(oembedRes.text) as {
        title?: string;
        author_name?: string;
        author_unique_id?: string;
        thumbnail_url?: string;
      };
      caption = (data.title || '').trim();
      authorHint = data.author_unique_id
        ? `@${data.author_unique_id}`
        : data.author_name || '';
      heroImageUrl = data.thumbnail_url || '';
    }
  } catch {
    // Ignore oEmbed errors
  }

  // Use first line/sentence of TikTok caption as title hint when short
  if (caption) {
    const firstLine = caption.split('\n')[0]?.replace(/#[a-z0-9_]+/gi, '').trim() || '';
    if (firstLine.length >= 4 && firstLine.length <= 90) {
      titleHint = firstLine;
    }
  }

  const combinedText = [extraCaptionText, caption].filter(Boolean).join('\n\n');
  const draft = parseRecipeFromSocialText({
    text: combinedText,
    titleHint,
    authorHint,
    sourceUrl: rawUrl,
    heroImageUrl,
    platformLabel: 'TikTok',
  });

  if (!draft.ingredientsText && !extraCaptionText) {
    draft.warning =
      caption
        ? 'Pulled the TikTok video caption and cover image. Many creators put the full recipe in a pinned comment — copy and paste it into the Caption box to parse automatically, or fill in the card below.'
        : 'Saved the TikTok video link. Copy the post caption or pinned comment and paste it into the Caption box to extract ingredients and steps automatically.';
  }

  return draft;
}

async function importFromReddit(
  rawUrl: string,
  extraCaptionText: string
): Promise<ImportedRecipeDraft> {
  let titleHint = '';
  let authorHint = '';
  let bodyText = '';
  let heroImageUrl = '';

  try {
    let targetUrl = rawUrl;
    const initialParsed = new URL(rawUrl);
    const initialHost = initialParsed.hostname.toLowerCase().replace(/^www\./, '');
    if (initialHost === 'redd.it' || /\/s\/[a-zA-Z0-9]+/.test(initialParsed.pathname)) {
      try {
        const resolved = await safeResolveRedirectUrl(rawUrl, {
          timeoutMs: FETCH_TIMEOUT_MS,
          headers: {
            'User-Agent': 'FamilyTableCookbook/1.0 (personal family recipe box)',
            Accept: 'text/html',
          },
        });
        if (resolved) targetUrl = resolved;
      } catch {
        // Keep original URL
      }
    }

    const parsed = new URL(targetUrl);
    const cleanPath = parsed.pathname.replace(/\/+$/, '');
    const jsonUrl = `https://www.reddit.com${cleanPath}.json?raw_json=1`;
    const res = await fetchWithTimeout(jsonUrl, {
      'User-Agent': 'FamilyTableCookbook/1.0 (personal family recipe box)',
      Accept: 'application/json',
    });

    if (res.ok) {
      const listings = JSON.parse(res.text) as Array<{
        data?: {
          children?: Array<{
            data?: {
              title?: string;
              selftext?: string;
              author?: string;
              subreddit_name_prefixed?: string;
              body?: string;
              url_overridden_by_dest?: string;
              preview?: { images?: Array<{ source?: { url?: string } }> };
            };
          }>;
        };
      }>;

      const post = listings?.[0]?.data?.children?.[0]?.data;
      if (post) {
        titleHint = post.title || '';
        authorHint = post.author
          ? `u/${post.author}${post.subreddit_name_prefixed ? ` · ${post.subreddit_name_prefixed}` : ''}`
          : post.subreddit_name_prefixed || 'Reddit';
        bodyText = post.selftext || '';
        heroImageUrl =
          post.preview?.images?.[0]?.source?.url ||
          (post.url_overridden_by_dest && /\.(?:jpg|jpeg|png|webp)$/i.test(post.url_overridden_by_dest)
            ? post.url_overridden_by_dest
            : '');

        // On r/GifRecipes, r/food, r/recipes, the OP frequently posts the recipe in a top comment
        const comments = listings?.[1]?.data?.children || [];
        const opComments = comments
          .map((c) => c.data)
          .filter(
            (c): c is NonNullable<typeof c> =>
              Boolean(c?.body && post.author && c.author === post.author && c.body.length > 60)
          );
        if (opComments.length > 0) {
          bodyText = [bodyText, ...opComments.map((c) => c.body || '')].filter(Boolean).join('\n\n');
        }
      }
    }
  } catch {
    // Fall back gracefully
  }

  const combinedText = [extraCaptionText, bodyText].filter(Boolean).join('\n\n');
  return parseRecipeFromSocialText({
    text: combinedText,
    titleHint,
    authorHint,
    sourceUrl: rawUrl,
    heroImageUrl,
    platformLabel: 'Reddit',
  });
}

async function importFromGenericSocialHtml(
  rawUrl: string,
  platformLabel: string,
  extraCaptionText: string
): Promise<ImportedRecipeDraft> {
  let titleHint = '';
  let authorHint = '';
  let metaText = '';
  let heroImageUrl = '';

  try {
    const res = await fetchWithTimeout(rawUrl, {
      Accept: 'text/html,application/xhtml+xml',
    });
    if (res.ok) {
      const html = res.text;

      // First check if the page embeds standard Schema.org Recipe JSON-LD (common on Pinterest or linked posts)
      const htmlDraft = parseRecipeFromHtml(html, { sourceUrl: rawUrl });
      if (htmlDraft.ingredientsText && htmlDraft.steps.some((s) => s.trim())) {
        if (!extraCaptionText) return htmlDraft;
      }

      const $ = cheerio.load(html);
      const ogTitle =
        $('meta[property="og:title"]').attr('content') ||
        $('meta[name="twitter:title"]').attr('content') ||
        $('title').text() ||
        '';
      const ogDesc =
        $('meta[property="og:description"]').attr('content') ||
        $('meta[name="twitter:description"]').attr('content') ||
        $('meta[name="description"]').attr('content') ||
        '';
      heroImageUrl =
        $('meta[property="og:image"]').attr('content') ||
        $('meta[name="twitter:image"]').attr('content') ||
        '';

      // Extract creator name from Instagram/Facebook/Pinterest titles like "Chef Name on Instagram: \"...\""
      const igMatch = ogTitle.match(/^(.+?)\s+on\s+(?:Instagram|Threads|Facebook)\s*:\s*["“]?([\s\S]+?)["”]?$/i);
      if (igMatch) {
        authorHint = igMatch[1].trim();
        metaText = [igMatch[2].trim(), ogDesc].filter(Boolean).join('\n\n');
      } else {
        titleHint = ogTitle;
        metaText = ogDesc;
      }

      // Check JSON-LD VideoObject or SocialMediaPosting for richer captions
      $('script[type="application/ld+json"]').each((_, el) => {
        const rawJson = $(el).contents().text();
        if (!rawJson) return;
        try {
          const parsed = JSON.parse(rawJson) as Record<string, unknown>;
          const items = Array.isArray(parsed) ? parsed : [parsed];
          for (const item of items) {
            if (!item || typeof item !== 'object') continue;
            const obj = item as Record<string, unknown>;
            const body =
              (typeof obj.articleBody === 'string' && obj.articleBody) ||
              (typeof obj.caption === 'string' && obj.caption) ||
              (typeof obj.description === 'string' && obj.description) ||
              '';
            if (body.length > metaText.length) {
              metaText = body;
            }
            if (!titleHint && typeof obj.name === 'string') {
              titleHint = obj.name;
            }
            if (!authorHint && obj.author && typeof obj.author === 'object') {
              const authorName = (obj.author as Record<string, unknown>).name;
              if (typeof authorName === 'string') authorHint = authorName;
            }
          }
        } catch {
          // Ignore invalid JSON-LD
        }
      });

      // Ignore generic login wall titles like "Instagram", "Log in or sign up to view"
      if (/^(?:instagram|facebook|log\s*in|sign\s*up|pinterest|tiktok|x)\b/i.test(titleHint.trim())) {
        titleHint = '';
      }
      if (/log\s*in\s+or\s+sign\s*up|see\s+posts,\s*photos\s+and\s+more\s+on\s+facebook/i.test(metaText)) {
        metaText = '';
      }
    }
  } catch {
    // Graceful fallback below
  }

  const combinedText = [extraCaptionText, metaText].filter(Boolean).join('\n\n');
  const draft = parseRecipeFromSocialText({
    text: combinedText,
    titleHint,
    authorHint,
    sourceUrl: rawUrl,
    heroImageUrl,
    platformLabel,
  });

  if (!draft.ingredientsText && !extraCaptionText) {
    draft.warning = `${platformLabel} often hides full post captions behind a sign-in screen. Copy the caption or recipe comment from ${platformLabel} and paste it into the Caption box to extract ingredients & steps automatically.`;
  }

  return draft;
}

export async function importRecipeFromSocialOrVideo(params: {
  url?: string;
  captionText?: string;
}): Promise<ImportedRecipeDraft> {
  const captionText = (params.captionText || '').trim().slice(0, 25_000);
  let rawUrl = (params.url || '').trim();

  // If the user pasted a share snippet containing a link inside captionText, pull the URL automatically
  if (!rawUrl && captionText) {
    const embeddedUrl = extractFirstUrlFromText(captionText);
    if (embeddedUrl) rawUrl = embeddedUrl;
  }

  // Caption-only mode (no URL provided)
  if (!rawUrl) {
    return parseRecipeFromSocialText({
      text: captionText,
      platformLabel: 'Social Post',
    });
  }

  const parsedUrl = new URL(rawUrl);
  if (!['http:', 'https:'].includes(parsedUrl.protocol) || isBlockedHostname(parsedUrl.hostname)) {
    throw new Error('Please enter a valid public social media or video URL.');
  }

  const platformInfo = detectSocialPlatform(parsedUrl.toString());

  if (platformInfo?.platform === 'youtube') {
    return importFromYouTube(parsedUrl.toString(), captionText);
  }
  if (platformInfo?.platform === 'tiktok') {
    return importFromTikTok(parsedUrl.toString(), captionText);
  }
  if (platformInfo?.platform === 'reddit') {
    return importFromReddit(parsedUrl.toString(), captionText);
  }

  return importFromGenericSocialHtml(
    parsedUrl.toString(),
    platformInfo?.label || parsedUrl.hostname.replace(/^www\./i, ''),
    captionText
  );
}
