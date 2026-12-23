import type { CookNote, Recipe, RecipeCollection } from './types';

function downloadFile(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function slugify(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'family-cookbook'
  );
}

export function exportCookbookJson(
  cookbookName: string,
  recipes: Recipe[],
  collections: RecipeCollection[],
  cookNotes: CookNote[]
) {
  const payload = {
    cookbookName,
    exportedAt: new Date().toISOString(),
    collections,
    recipes: recipes.map((r) => ({
      ...r,
      cookNotes: cookNotes.filter((n) => n.recipeId === r.id),
    })),
  };
  const dateStr = new Date().toISOString().slice(0, 10);
  downloadFile(
    `${slugify(cookbookName)}-${dateStr}.json`,
    JSON.stringify(payload, null, 2),
    'application/json'
  );
}

export function exportCookbookMarkdown(
  cookbookName: string,
  recipes: Recipe[],
  collections: RecipeCollection[],
  cookNotes: CookNote[]
) {
  const collectionMap = new Map(collections.map((c) => [c.id, c.name]));
  const lines: string[] = [
    `# ${cookbookName}`,
    '',
    `_Exported on ${new Date().toLocaleDateString()} — ${recipes.length} recipes_`,
    '',
    '---',
    '',
  ];

  for (const recipe of recipes) {
    lines.push(`## ${recipe.title}`);
    lines.push('');

    const meta: string[] = [];
    if (recipe.createdByName) meta.push(`**Added by:** ${recipe.createdByName}`);
    if (recipe.sourceName) meta.push(`**Source:** ${recipe.sourceName}`);
    if (recipe.prepMinutes) meta.push(`**Prep:** ${recipe.prepMinutes} min`);
    if (recipe.cookMinutes) meta.push(`**Cook:** ${recipe.cookMinutes} min`);
    if (recipe.servings) {
      meta.push(`**Yield:** ${recipe.servings} ${recipe.servingsLabel || 'servings'}`);
    }
    if (meta.length) {
      lines.push(meta.join(' · '));
      lines.push('');
    }

    if (recipe.summary) {
      lines.push(recipe.summary);
      lines.push('');
    }

    if (recipe.sourceUrl) {
      lines.push(`Source URL: ${recipe.sourceUrl}`);
      lines.push('');
    }

    const colNames = recipe.collections
      .map((id) => collectionMap.get(id))
      .filter(Boolean);
    if (colNames.length) {
      lines.push(`**Collections:** ${colNames.join(', ')}`);
    }
    if (recipe.tags.length) {
      lines.push(`**Tags:** ${recipe.tags.map((t) => `#${t}`).join(' ')}`);
    }
    if (colNames.length || recipe.tags.length) lines.push('');

    lines.push('### Ingredients');
    lines.push('');
    for (const rawLine of recipe.ingredientsText.split(/\r?\n/)) {
      const trimmed = rawLine.trim();
      if (!trimmed) continue;
      if (trimmed.startsWith('##')) {
        lines.push('');
        lines.push(`#### ${trimmed.replace(/^#+\s*/, '')}`);
      } else {
        lines.push(`- ${trimmed.replace(/^[-*•]\s*/, '')}`);
      }
    }
    lines.push('');

    lines.push('### Instructions');
    lines.push('');
    recipe.steps.forEach((step, idx) => {
      lines.push(`${idx + 1}. ${step}`);
    });
    lines.push('');

    const notes = cookNotes.filter((n) => n.recipeId === recipe.id);
    if (notes.length > 0) {
      lines.push('### Family Cook Reviews & Notes');
      lines.push('');
      for (const note of notes) {
        const date = note.cookedAt || new Date(note.createdAt).toLocaleDateString();
        const stars = note.rating ? ` (${'★'.repeat(note.rating)}${'☆'.repeat(5 - note.rating)})` : '';
        const again =
          note.wouldMakeAgain === true
            ? ' · Would make again'
            : note.wouldMakeAgain === false
              ? ' · Needs tweaks'
              : '';
        lines.push(`- **${note.authorName}**${stars} (${date}${again})${note.text ? `: ${note.text}` : ''}`);
      }
      lines.push('');
    }

    lines.push('---');
    lines.push('');
  }

  const dateStr = new Date().toISOString().slice(0, 10);
  downloadFile(
    `${slugify(cookbookName)}-${dateStr}.md`,
    lines.join('\n'),
    'text/markdown;charset=utf-8'
  );
}
