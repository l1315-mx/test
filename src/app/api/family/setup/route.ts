import { NextResponse } from 'next/server';
import { getAdminDb, verifyRequestUser } from '@/lib/firebase-admin';
import { STARTER_COLLECTIONS, STARTER_RECIPES } from '@/lib/starter-recipes';
import type { FamilyMember } from '@/lib/types';

export async function POST(request: Request) {
  const user = await verifyRequestUser(request);
  if (!user) {
    return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  }

  try {
    const body = (await request.json()) as {
      cookbookName?: string;
      joinCode?: string;
      seedStarterRecipes?: boolean;
    };

    const cookbookName = (body.cookbookName || 'Family Table').trim().slice(0, 80);
    const joinCode = (body.joinCode || '').trim();
    const seedStarterRecipes = body.seedStarterRecipes !== false;

    if (cookbookName.length < 1) {
      return NextResponse.json({ error: 'Please enter a cookbook name.' }, { status: 400 });
    }
    if (joinCode.length < 4 || joinCode.length > 40) {
      return NextResponse.json(
        { error: 'Join code must be between 4 and 40 characters.' },
        { status: 400 }
      );
    }

    const db = getAdminDb();
    const now = new Date().toISOString();
    const displayName = (user.name || user.email?.split('@')[0] || 'Family Chef').slice(0, 100);
    const member: FamilyMember = {
      uid: user.uid,
      displayName,
      photoURL: (user.picture || '').slice(0, 500),
      role: 'founder',
      joinedAt: now,
    };

    const configRef = db.collection('familyConfig').doc('main');
    const memberRef = db.collection('familyMembers').doc(user.uid);

    let alreadyInitialized = false;
    await db.runTransaction(async (tx) => {
      const existing = await tx.get(configRef);
      if (existing.exists) {
        alreadyInitialized = true;
        return;
      }
      tx.set(configRef, {
        cookbookName,
        joinCode,
        founderUid: user.uid,
        createdAt: now,
        updatedAt: now,
      });
      tx.set(memberRef, member);
    });

    if (alreadyInitialized) {
      return NextResponse.json(
        { error: 'This family cookbook is already set up. Please enter the family join code.' },
        { status: 409 }
      );
    }

    if (seedStarterRecipes) {
      const batch = db.batch();
      const slugToCollectionId = new Map<string, string>();

      for (const col of STARTER_COLLECTIONS) {
        const colRef = db.collection('collections').doc();
        slugToCollectionId.set(col.slug, colRef.id);
        batch.set(colRef, {
          name: col.name,
          description: col.description,
          createdBy: user.uid,
          createdByName: displayName,
          createdAt: now,
        });
      }

      for (const seed of STARTER_RECIPES) {
        const recipeRef = db.collection('recipes').doc();
        const collectionIds = seed.collectionSlugs
          .map((s) => slugToCollectionId.get(s))
          .filter((id): id is string => Boolean(id));

        batch.set(recipeRef, {
          ...seed.data,
          collections: collectionIds,
          createdBy: user.uid,
          createdByName: displayName,
          updatedBy: user.uid,
          updatedByName: displayName,
          createdAt: now,
          updatedAt: now,
        });

        if (seed.starterNote) {
          const noteRef = db.collection('cookNotes').doc();
          batch.set(noteRef, {
            recipeId: recipeRef.id,
            text: seed.starterNote,
            photoMediaId: '',
            authorId: user.uid,
            authorName: displayName,
            authorPhotoURL: (user.picture || '').slice(0, 500),
            createdAt: now,
          });
        }
      }

      await batch.commit();
    }

    return NextResponse.json({
      initialized: true,
      isMember: true,
      cookbookName,
      joinCode,
      member,
      memberCount: 1,
    });
  } catch (err) {
    console.error('POST /api/family/setup error:', err);
    return NextResponse.json(
      { error: 'Failed to initialize family cookbook.' },
      { status: 500 }
    );
  }
}
