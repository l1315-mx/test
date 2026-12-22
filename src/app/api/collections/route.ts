import { NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { getSessionMember } from '@/lib/passkey-session';

export async function POST(request: Request) {
  const session = await getSessionMember(request);
  if (!session) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  try {
    const body = (await request.json()) as { name?: string; description?: string };
    const name = (body.name || '').trim().slice(0, 60);
    if (!name) {
      return NextResponse.json({ error: 'Collection name is required.' }, { status: 400 });
    }
    const payload = {
      name,
      description: (body.description || '').trim().slice(0, 200),
      createdBy: session.member.uid,
      createdByName: session.member.displayName,
      createdAt: new Date().toISOString(),
    };
    const ref = await getAdminDb().collection('collections').add(payload);
    return NextResponse.json({ id: ref.id, ...payload }, { status: 201 });
  } catch (err) {
    console.error('POST /api/collections error:', err);
    return NextResponse.json({ error: 'Could not create collection.' }, { status: 500 });
  }
}
