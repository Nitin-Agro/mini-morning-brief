/**
 * Hands a chosen file from the Import page to the review page. Kept in memory, and in
 * sessionStorage so a refresh of the review page doesn't lose it (best effort: very large
 * files may not fit, and then only the in-memory copy is used).
 */
export interface ImportDraft {
  fileName: string;
  content: string;
}

const KEY = "mmb-import-draft";
let current: ImportDraft | null = null;

export function setImportDraft(draft: ImportDraft): void {
  current = draft;
  try {
    sessionStorage.setItem(KEY, JSON.stringify(draft));
  } catch {
    sessionStorage.removeItem(KEY);
  }
}

export function getImportDraft(): ImportDraft | null {
  if (current) return current;
  try {
    const stored = sessionStorage.getItem(KEY);
    current = stored ? (JSON.parse(stored) as ImportDraft) : null;
  } catch {
    current = null;
  }
  return current;
}

export function clearImportDraft(): void {
  current = null;
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // Storage unavailable; nothing to clear.
  }
}
