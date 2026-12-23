import { NextResponse } from 'next/server';
import { getSessionMember } from '@/lib/passkey-session';
import { importRecipeFromSocialOrVideo } from '@/lib/social-importer';

export async function POST(request: Request) {
  const session = await getSessionMember(request);
  if (!session) {
    return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  }

  try {
    const body = (await request.json()) as {
      url?: string;
      captionText?: string;
    };

    const url = (body.url || '').trim();
    const captionText = (body.captionText || '').trim();

    if (!url && !captionText) {
      return NextResponse.json(
        { error: 'Please paste a social media/video URL or a recipe caption/transcript.' },
        { status: 400 }
      );
    }

    const draft = await importRecipeFromSocialOrVideo({ url, captionText });
    return NextResponse.json(draft);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Could not import recipe from that post or video.';
    const status = /valid|please/i.test(message) ? 400 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
