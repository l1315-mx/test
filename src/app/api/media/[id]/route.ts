import { NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { getSessionMember } from '@/lib/passkey-session';

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getSessionMember(request);
  if (!session) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  try {
    const { id } = await context.params;
    const snap = await getAdminDb().collection('media').doc(id).get();
    if (!snap.exists) {
      return NextResponse.json({ error: 'Image not found.' }, { status: 404 });
    }
    const data = snap.data() as { dataUrl?: string; mimeType?: string };
    return NextResponse.json(
      { id, dataUrl: data.dataUrl || '', mimeType: data.mimeType || 'image/jpeg' },
      { headers: { 'Cache-Control': 'private, max-age=3600' } }
    );
  } catch (err) {
    console.error('GET /api/media/[id] error:', err);
    return NextResponse.json({ error: 'Could not load image.' }, { status: 500 });
  }
}
