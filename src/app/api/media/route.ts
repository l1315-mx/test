import { NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { getSessionMember } from '@/lib/passkey-session';

const ALLOWED_KINDS = new Set(['hero', 'scan', 'note']);
const ALLOWED_MIMES = new Set(['image/jpeg', 'image/webp', 'image/png']);

export async function POST(request: Request) {
  const session = await getSessionMember(request);
  if (!session) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  try {
    const body = (await request.json()) as {
      kind?: string;
      dataUrl?: string;
      mimeType?: string;
      caption?: string;
    };

    const kind = body.kind || '';
    const mimeType = body.mimeType || '';
    const dataUrl = typeof body.dataUrl === 'string' ? body.dataUrl : '';
    const caption = typeof body.caption === 'string' ? body.caption.trim().slice(0, 140) : '';

    if (!ALLOWED_KINDS.has(kind) || !ALLOWED_MIMES.has(mimeType)) {
      return NextResponse.json({ error: 'Invalid media format.' }, { status: 400 });
    }

    const expectedPrefix = `data:${mimeType};base64,`;
    if (dataUrl.length < 30 || dataUrl.length > 850_000 || !dataUrl.startsWith(expectedPrefix)) {
      return NextResponse.json({ error: 'Image payload is invalid or too large.' }, { status: 400 });
    }

    const ref = await getAdminDb().collection('media').add({
      kind,
      dataUrl,
      mimeType,
      caption,
      uploadedBy: session.member.uid,
      createdAt: new Date().toISOString(),
    });

    return NextResponse.json({ id: ref.id }, { status: 201 });
  } catch (err) {
    console.error('POST /api/media error:', err);
    return NextResponse.json({ error: 'Could not upload image.' }, { status: 500 });
  }
}
