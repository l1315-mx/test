import { NextResponse } from 'next/server';
import { getSessionMember } from '@/lib/passkey-session';
import { parseRecipeFromHtml } from '@/lib/recipe-html-parser';

const MAX_HTML_CHARS = 4_000_000;

export async function POST(request: Request) {
  const session = await getSessionMember(request);
  if (!session) {
    return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  }

  try {
    const body = (await request.json()) as {
      html?: string;
      fileName?: string;
      sourceUrl?: string;
    };

    const rawHtml = typeof body.html === 'string' ? body.html.trim() : '';
    if (!rawHtml) {
      return NextResponse.json(
        { error: 'Please upload an HTML file or paste HTML markup.' },
        { status: 400 }
      );
    }

    if (rawHtml.length > MAX_HTML_CHARS) {
      return NextResponse.json(
        { error: 'HTML content is too large (max 4 MB).' },
        { status: 413 }
      );
    }

    let safeSourceUrl = '';
    if (typeof body.sourceUrl === 'string' && body.sourceUrl.trim()) {
      try {
        const u = new URL(body.sourceUrl.trim());
        if (u.protocol === 'http:' || u.protocol === 'https:') {
          safeSourceUrl = u.toString();
        }
      } catch {
        // Ignore invalid optional source URL
      }
    }

    const draft = parseRecipeFromHtml(rawHtml, {
      fileName: typeof body.fileName === 'string' ? body.fileName : undefined,
      sourceUrl: safeSourceUrl || undefined,
    });

    return NextResponse.json(draft);
  } catch (err) {
    console.error('HTML import error:', err);
    return NextResponse.json(
      { error: 'Could not parse the provided HTML.' },
      { status: 500 }
    );
  }
}
