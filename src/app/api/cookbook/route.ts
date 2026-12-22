import { NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { getSessionMember } from '@/lib/passkey-session';
import type { CookNote, FamilyMember, Recipe, RecipeCollection } from '@/lib/types';

export async function GET(request: Request) {
  const session = await getSessionMember(request);
  if (!session) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  try {
    const db = getAdminDb();
    const [recipesSnap, collectionsSnap, notesSnap, membersSnap] = await Promise.all([
      db.collection('recipes').orderBy('updatedAt', 'desc').get(),
      db.collection('collections').orderBy('createdAt', 'asc').get(),
      db.collection('cookNotes').orderBy('createdAt', 'desc').get(),
      db.collection('familyMembers').orderBy('joinedAt', 'asc').get(),
    ]);

    const recipes: Recipe[] = recipesSnap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<Recipe, 'id'>),
    }));
    const collections: RecipeCollection[] = collectionsSnap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<RecipeCollection, 'id'>),
    }));
    const cookNotes: CookNote[] = notesSnap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<CookNote, 'id'>),
    }));
    const members: FamilyMember[] = membersSnap.docs.map((d) => d.data() as FamilyMember);

    return NextResponse.json({ recipes, collections, cookNotes, members });
  } catch (err) {
    console.error('GET /api/cookbook error:', err);
    return NextResponse.json({ error: 'Could not load cookbook data.' }, { status: 500 });
  }
}
