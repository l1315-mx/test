export interface FamilyMember {
  uid: string;
  displayName: string;
  photoURL?: string;
  role: 'founder' | 'member';
  joinedAt: string;
}

export interface PasskeyInfo {
  id: string;
  label: string;
  deviceType: string;
  backedUp: boolean;
  createdAt: string;
  lastUsedAt: string;
}

export type AiProvider = 'gemini' | 'openai' | '';

export interface FamilyStatus {
  initialized: boolean;
  isMember: boolean;
  cookbookName: string;
  member?: FamilyMember;
  joinCode?: string;
  memberCount?: number;
  passkeys?: PasskeyInfo[];
  aiProvider?: AiProvider;
  aiConfigured?: boolean;
  aiKeyHint?: string;
}

export interface Recipe {
  id: string;
  title: string;
  summary: string;
  sourceName: string;
  sourceUrl: string;
  prepMinutes: number;
  cookMinutes: number;
  servings: number;
  servingsLabel: string;
  ingredientsText: string;
  ingredientKeys: string[];
  steps: string[];
  tags: string[];
  collections: string[];
  heroImageUrl: string;
  heroMediaId: string;
  scanMediaIds: string[];
  createdBy: string;
  createdByName: string;
  updatedBy: string;
  updatedByName: string;
  createdAt: string;
  updatedAt: string;
}

export type RecipeInput = Omit<
  Recipe,
  'id' | 'createdBy' | 'createdByName' | 'updatedBy' | 'updatedByName' | 'createdAt' | 'updatedAt'
>;

export interface CookNote {
  id: string;
  recipeId: string;
  text: string;
  rating?: number; // 1..5 stars
  wouldMakeAgain?: boolean;
  cookedAt?: string; // YYYY-MM-DD
  photoMediaId: string;
  authorId: string;
  authorName: string;
  authorPhotoURL: string;
  createdAt: string;
}

export interface RecipeCollection {
  id: string;
  name: string;
  description: string;
  createdBy: string;
  createdByName: string;
  createdAt: string;
}

export interface MediaAsset {
  id: string;
  kind: 'hero' | 'scan' | 'note';
  dataUrl: string;
  mimeType: 'image/jpeg' | 'image/webp' | 'image/png';
  caption: string;
  uploadedBy: string;
  createdAt: string;
}

export interface ParsedIngredientLine {
  index: number;
  raw: string;
  isHeader: boolean;
  headerText?: string;
  amountMin?: number;
  amountMax?: number;
  amountRaw?: string;
  restText: string;
  coreIngredient?: string;
}

export interface TimerSegment {
  type: 'text' | 'timer';
  text: string;
  seconds?: number;
  label?: string;
}

export interface ActiveTimer {
  id: string;
  label: string;
  recipeTitle: string;
  totalSeconds: number;
  remainingSeconds: number;
  running: boolean;
  finished: boolean;
}

export interface ImportedRecipeDraft {
  title: string;
  summary: string;
  sourceName: string;
  sourceUrl: string;
  prepMinutes: number;
  cookMinutes: number;
  servings: number;
  servingsLabel: string;
  ingredientsText: string;
  steps: string[];
  tags: string[];
  heroImageUrl: string;
  warning?: string;
}
