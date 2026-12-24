import { NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { getSessionMember } from '@/lib/passkey-session';

export async function PATCH(request: Request) {
  const session = await getSessionMember(request);
  if (!session) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  try {
    const body = (await request.json()) as {
      cookbookName?: string;
      joinCode?: string;
      aiProvider?: string;
      aiApiKey?: string;
      clearAiKey?: boolean;
    };

    const updates: Record<string, string> = {
      updatedAt: new Date().toISOString(),
    };

    if (typeof body.cookbookName === 'string') {
      const name = body.cookbookName.trim();
      if (name.length < 1 || name.length > 80) {
        return NextResponse.json(
          { error: 'Cookbook name must be between 1 and 80 characters.' },
          { status: 400 }
        );
      }
      updates.cookbookName = name;
    }

    if (typeof body.joinCode === 'string') {
      const code = body.joinCode.trim();
      if (code.length < 4 || code.length > 40) {
        return NextResponse.json(
          { error: 'Join code must be between 4 and 40 characters.' },
          { status: 400 }
        );
      }
      updates.joinCode = code;
    }

    if (body.clearAiKey) {
      updates.aiProvider = '';
      updates.aiApiKey = '';
    } else {
      if (typeof body.aiProvider === 'string') {
        const provider = body.aiProvider.trim().toLowerCase();
        if (provider !== '' && provider !== 'gemini' && provider !== 'openai') {
          return NextResponse.json(
            { error: 'AI provider must be Gemini or OpenAI.' },
            { status: 400 }
          );
        }
        updates.aiProvider = provider;
      }

      if (typeof body.aiApiKey === 'string') {
        const key = body.aiApiKey.trim();
        if (key.length > 300) {
          return NextResponse.json(
            { error: 'API key looks too long.' },
            { status: 400 }
          );
        }
        if (key.length > 0 && key.length < 10) {
          return NextResponse.json(
            { error: 'API key looks too short.' },
            { status: 400 }
          );
        }
        if (key.length > 0) {
          updates.aiApiKey = key;
          if (!updates.aiProvider) {
            updates.aiProvider = key.startsWith('sk-') ? 'openai' : 'gemini';
          }
        }
      }
    }

    const db = getAdminDb();
    const configRef = db.collection('familyConfig').doc('main');
    await configRef.update(updates);
    const updatedSnap = await configRef.get();
    const data = updatedSnap.data() as {
      cookbookName: string;
      joinCode: string;
      aiProvider?: string;
      aiApiKey?: string;
    };

    const activeKey = (data.aiApiKey || '').trim();
    const activeProvider =
      activeKey && (data.aiProvider === 'gemini' || data.aiProvider === 'openai')
        ? data.aiProvider
        : '';
    const aiKeyHint =
      activeKey.length >= 8
        ? `${activeKey.slice(0, 4)}••••${activeKey.slice(-4)}`
        : activeKey
        ? '••••••••'
        : '';

    return NextResponse.json({
      cookbookName: data.cookbookName,
      joinCode: data.joinCode,
      aiProvider: activeProvider,
      aiConfigured: Boolean(activeProvider && activeKey),
      aiKeyHint,
    });
  } catch (err) {
    console.error('PATCH /api/family/settings error:', err);
    return NextResponse.json(
      { error: 'Could not update family settings.' },
      { status: 500 }
    );
  }
}
