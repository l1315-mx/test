export interface QueuedHtmlRecipeFile {
  id: string;
  file: File;
  fileName: string;
  relativePath: string;
  subfolderName: string;
  matchedImageFile?: File;
}

export interface FolderScanResult {
  htmlFiles: QueuedHtmlRecipeFile[];
  rootFolderName: string;
  subfolders: string[];
  matchedImageCount: number;
  ignoredCount: number;
}

const IMAGE_EXT_RE = /\.(jpe?g|png|webp|gif|avif|heic)$/i;
const HTML_EXT_RE = /\.html?$/i;

function normalizePath(raw: string): string {
  return raw.replace(/\\/g, '/').replace(/^\/+/, '');
}

function isIgnoredEntry(relPath: string, fileName: string): boolean {
  if (!fileName || fileName.startsWith('.') || fileName.startsWith('._')) return true;
  const lower = relPath.toLowerCase();
  if (lower.includes('__macosx/')) return true;
  // Ignore browser "Webpage, Complete" companion asset folders like "Recipe_files/"
  if (/_files\//i.test(relPath)) return true;
  return false;
}

function isImageCompanionPath(relPath: string, fileName: string): boolean {
  if (!fileName || fileName.startsWith('.') || fileName.startsWith('._')) return false;
  if (relPath.toLowerCase().includes('__macosx/')) return false;
  return IMAGE_EXT_RE.test(fileName);
}

function extractSubfolderFromRelativePath(relPath: string): string {
  const parts = normalizePath(relPath).split('/').filter(Boolean);
  // e.g. ["My Recipes", "Desserts", "Apple Pie.html"] -> "Desserts"
  // e.g. ["My Recipes", "Desserts", "Pies", "Apple Pie.html"] -> "Desserts / Pies"
  if (parts.length <= 2) return '';
  const middle = parts.slice(1, -1);
  // Ignore generic wrapper folders like "Recipes" if there's a deeper folder
  const filtered =
    middle.length > 1 && /^recipes?$/i.test(middle[0]) ? middle.slice(1) : middle;
  return filtered.join(' / ').replace(/[_-]+/g, ' ').trim().slice(0, 60);
}

function resolveRelativePath(baseDir: string, relativeRef: string): string {
  const cleanRef = relativeRef.split('?')[0].split('#')[0];
  let decoded = cleanRef;
  try {
    decoded = decodeURIComponent(cleanRef);
  } catch {
    // Keep original if malformed URI encoding
  }
  const baseParts = baseDir ? normalizePath(baseDir).split('/').filter(Boolean) : [];
  const refParts = normalizePath(decoded).split('/').filter(Boolean);
  const stack = [...baseParts];
  for (const part of refParts) {
    if (part === '.') continue;
    if (part === '..') {
      stack.pop();
    } else {
      stack.push(part);
    }
  }
  return stack.join('/').toLowerCase();
}

/**
 * Finds a local image file in the uploaded folder referenced by an HTML file's <img> tags.
 */
export function matchLocalImageInHtml(
  htmlText: string,
  htmlRelPath: string,
  imageByRelPath: Map<string, File>,
  imageByBaseName: Map<string, File>
): File | undefined {
  if (imageByRelPath.size === 0) return undefined;

  const dir = normalizePath(htmlRelPath).split('/').slice(0, -1).join('/');
  const imgSrcMatches = Array.from(
    htmlText.matchAll(/<img\b[^>]*?\bsrc=["']([^"']+)["']/gi)
  ).map((m) => m[1]);

  for (const src of imgSrcMatches) {
    const trimmed = src.trim();
    if (!trimmed || /^https?:\/\//i.test(trimmed) || trimmed.startsWith('data:')) continue;
    const resolved = resolveRelativePath(dir, trimmed);
    const exact = imageByRelPath.get(resolved);
    if (exact) return exact;

    const base = resolved.split('/').pop() || '';
    if (base) {
      const byName = imageByBaseName.get(base);
      if (byName) return byName;
    }
  }
  return undefined;
}

/**
 * Filters a flat or folder File list into HTML recipe files, subfolder names, and local image lookups.
 */
export async function scanSelectedRecipeFiles(
  entries: Array<{ file: File; relativePath?: string }>
): Promise<FolderScanResult> {
  const imageByRelPath = new Map<string, File>();
  const imageByBaseName = new Map<string, File>();
  const baseNameCounts = new Map<string, number>();

  for (const entry of entries) {
    const relPath = normalizePath(
      entry.relativePath ||
        (entry.file as File & { webkitRelativePath?: string }).webkitRelativePath ||
        entry.file.name
    );
    if (isImageCompanionPath(relPath, entry.file.name) && entry.file.size <= 15 * 1024 * 1024) {
      imageByRelPath.set(relPath.toLowerCase(), entry.file);
      const base = entry.file.name.toLowerCase();
      baseNameCounts.set(base, (baseNameCounts.get(base) || 0) + 1);
      imageByBaseName.set(base, entry.file);
    }
  }

  // Only keep unique basenames in fallback map so we don't accidentally attach the wrong "photo.jpg"
  for (const [base, count] of baseNameCounts.entries()) {
    if (count > 1) imageByBaseName.delete(base);
  }

  const rawHtmlEntries: Array<{ file: File; relPath: string; subfolder: string }> = [];
  const rootFolders = new Set<string>();
  let ignoredCount = 0;

  for (const entry of entries) {
    const file = entry.file;
    const relPath = normalizePath(
      entry.relativePath ||
        (file as File & { webkitRelativePath?: string }).webkitRelativePath ||
        file.name
    );

    if (!HTML_EXT_RE.test(file.name) || isIgnoredEntry(relPath, file.name)) {
      ignoredCount += 1;
      continue;
    }

    const parts = relPath.split('/').filter(Boolean);
    if (parts.length >= 2) {
      rootFolders.add(parts[0]);
    }
    rawHtmlEntries.push({
      file,
      relPath,
      subfolder: extractSubfolderFromRelativePath(relPath),
    });
  }

  // Sort alphabetically by relative path for predictable import order
  rawHtmlEntries.sort((a, b) => a.relPath.localeCompare(b.relPath));

  const htmlFiles: QueuedHtmlRecipeFile[] = [];
  const subfolderSet = new Set<string>();
  let matchedImageCount = 0;

  for (let i = 0; i < rawHtmlEntries.length; i += 1) {
    const { file, relPath, subfolder } = rawHtmlEntries[i];
    if (subfolder) subfolderSet.add(subfolder);

    let matchedImageFile: File | undefined;
    if (imageByRelPath.size > 0 && file.size <= 4_000_000) {
      try {
        const text = await file.text();
        matchedImageFile = matchLocalImageInHtml(text, relPath, imageByRelPath, imageByBaseName);
        if (matchedImageFile) matchedImageCount += 1;
      } catch {
        // Ignore read error here; handled during import
      }
    }

    htmlFiles.push({
      id: `${i}-${relPath}`,
      file,
      fileName: file.name,
      relativePath: relPath,
      subfolderName: subfolder,
      matchedImageFile,
    });
  }

  const rootFolderName =
    rootFolders.size === 1
      ? Array.from(rootFolders)[0].replace(/[_-]+/g, ' ').trim().slice(0, 60)
      : '';

  return {
    htmlFiles,
    rootFolderName,
    subfolders: Array.from(subfolderSet).sort((a, b) => a.localeCompare(b)),
    matchedImageCount,
    ignoredCount,
  };
}

// Browser FileSystemEntry types for folder drag-and-drop
interface WebkitEntry {
  isFile: boolean;
  isDirectory: boolean;
  name: string;
  fullPath?: string;
  file?: (success: (file: File) => void, error?: (err: unknown) => void) => void;
  createReader?: () => {
    readEntries: (
      success: (entries: WebkitEntry[]) => void,
      error?: (err: unknown) => void
    ) => void;
  };
}

async function readDirectoryRecursive(
  entry: WebkitEntry,
  parentPath: string
): Promise<Array<{ file: File; relativePath: string }>> {
  const currentPath = parentPath ? `${parentPath}/${entry.name}` : entry.name;

  if (entry.isFile && entry.file) {
    return new Promise((resolve) => {
      entry.file!(
        (file) => resolve([{ file, relativePath: currentPath }]),
        () => resolve([])
      );
    });
  }

  if (entry.isDirectory && entry.createReader) {
    const reader = entry.createReader();
    const allChildEntries: WebkitEntry[] = [];

    // readEntries may return batches of 100 at a time until an empty array is returned
    await new Promise<void>((resolve) => {
      const readBatch = () => {
        reader.readEntries(
          (batch) => {
            if (!batch || batch.length === 0) {
              resolve();
              return;
            }
            allChildEntries.push(...batch);
            readBatch();
          },
          () => resolve()
        );
      };
      readBatch();
    });

    const nested = await Promise.all(
      allChildEntries.map((child) => readDirectoryRecursive(child, currentPath))
    );
    return nested.flat();
  }

  return [];
}

/**
 * Extracts all files (including recursively from dropped folders) from a DragEvent's DataTransfer.
 */
export async function collectDroppedRecipeFiles(
  dataTransfer: DataTransfer
): Promise<Array<{ file: File; relativePath?: string }>> {
  const items = Array.from(dataTransfer.items || []);
  const webkitEntries = items
    .map((item) => {
      const fn = (
        item as DataTransferItem & {
          webkitGetAsEntry?: () => unknown;
        }
      ).webkitGetAsEntry;
      return (fn ? fn.call(item) : null) as WebkitEntry | null;
    })
    .filter((entry): entry is WebkitEntry => entry !== null);

  if (webkitEntries.length > 0) {
    const nested = await Promise.all(
      webkitEntries.map((entry) => readDirectoryRecursive(entry, ''))
    );
    return nested.flat();
  }

  return Array.from(dataTransfer.files || []).map((file) => ({
    file,
    relativePath:
      (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name,
  }));
}
