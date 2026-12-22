import { NextResponse } from 'next/server';
import { getAdminDb, verifyRequestUser } from '@/lib/firebase-admin';
import { parseRecipeFromHtml } from '@/lib/recipe-html-parser';
import type { ImportedRecipeDraft } from '@/lib/types';

function isBlockedHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (
    lower === 'localhost' ||
    lower === '::1' ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal')
  ) {
    return true;
  }
  const ipv4 = lower.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if (ipv4) {
    const [a, b] = [Number(ipv4[1]), Number(ipv4[2])];
    if (
      a === 10 ||
      a === 127 ||
      a === 0 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168)
    ) {
      return true;
    }
  }
  return false;
}

export async function POST(request: Request) {
  const user = await verifyRequestUser(request);
  if (!user) {
    return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  }

  const db = getAdminDb();
  const memberSnap = await db.collection('familyMembers').doc(user.uid).get();
  if (!memberSnap.exists) {
    return NextResponse.json({ error: 'Family membership required.' }, { status: 403 });
  }

  let parsedUrl: URL;
  try {
    const body = (await request.json()) as { url?: string };
    const rawUrl = (body.url || '').trim();
    parsedUrl = new URL(rawUrl);
    if (!['http:', 'https:'].includes(parsedUrl.protocol)) {
      throw new Error('Only http and https URLs are supported.');
    }
    if (isBlockedHostname(parsedUrl.hostname)) {
      return NextResponse.json({ error: 'Invalid recipe URL.' }, { status: 400 });
    }
  } catch {
    return NextResponse.json({ error: 'Please enter a valid recipe URL.' }, { status: 400 });
  }

  const fallbackDraft = (warning: string): ImportedRecipeDraft => ({
    title: '',
    summary: '',
    sourceName: parsedUrl.hostname.replace(/^www\./i, ''),
    sourceUrl: parsedUrl.toString(),
    prepMinutes: 15,
    cookMinutes: 30,
    servings: 4,
    servingsLabel: 'servings',
    ingredientsText: '',
    steps: [''],
    tags: [],
    heroImageUrl: '',
    warning,
  });

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10_000);
    const res = await fetch(parsedUrl.toString(), {
      signal: controller.signal,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (compatible; FamilyTableCookbook/1.0; +https://familytable.local)',
        Accept: 'text/html,application/xhtml+xml',
      },
      redirect: 'follow',
    });
    clearTimeout(timeout);

    if (!res.ok) {
      return NextResponse.json(
        fallbackDraft(
          `The website returned status ${res.status}. You can save the page as HTML and use Import HTML, or paste the recipe below.`
        )
      );
    }

    const html = await res.text();
    const draft = parseRecipeFromHtml(html, { sourceUrl: parsedUrl.toString() });
    return NextResponse.json(draft);
  } catch (err) {
    console.error('URL import error:', err);
    return NextResponse.json(
      fallbackDraft(
        'Could not automatically fetch that website (it may block automated readers). Try saving the page and using Import HTML, or paste the details below.'
      )
    );
  }
}
