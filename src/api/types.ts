// Rust 명령과 화면이 공유하는 자료형이다.
export type NoteSummary = {
  id: number;
  title: string;
  updatedAt: number;
  deletedAt: number | null;
  isFavorite: boolean;
};
export type CategoryPath = { id: number; names: string[] };
export type Note = NoteSummary & { body: string; createdAt: number; categories: CategoryPath[]; links: NoteLink[] };
/** 본문 안의 메모 링크 하나. 위치는 UTF-16 단위이고 end는 포함하지 않는다. */
export type NoteLink = {
  start: number;
  end: number;
  target: string;
  title: string;
  label: string;
  state: 'found' | 'many' | 'trashed' | 'missing';
  count: number;
};
export type TitleItem = { id: number; title: string; categories: CategoryPath[]; updatedAt: number };
export type ResolvedLink = { title: string; notes: TitleItem[]; isSelf: boolean; inTrash: boolean };
export type Backlink = { id: number; title: string; line: string };
export type LinkChange =
  | { kind: 'none' }
  /** count는 링크를 바꾼 다른 메모의 수 */
  | { kind: 'changed'; count: number }
  | { kind: 'duplicateTitle' }
  | { kind: 'unlinkableTitle' };
export type UpdateNoteResult = { note: Note; linkChange: LinkChange };
export type Category = { id: number; name: string; parentId: number | null };
export type CategoryNode = Category & { noteCount: number; children: CategoryNode[] };
export type ListRef =
  | { kind: 'home' }
  | { kind: 'category'; categoryId: number }
  | { kind: 'uncategorized' }
  | { kind: 'trash' };
export type Snippet = { before: string; match: string; after: string };
export type SearchResultItem = {
  note: NoteSummary;
  matchIn: 'title' | 'body';
  snippet: Snippet | null;
};
export type SearchResult = { items: SearchResultItem[]; truncated: boolean };
export type Home = { favorites: NoteSummary[]; frequent: NoteSummary[]; totalNotes: number };
export type Sidebar = {
  categories: CategoryNode[];
  uncategorizedCount: number;
  trashCount: number;
};
export type CategoryDeletionPreview = {
  name: string;
  childCount: number;
  descendantCount: number;
  linkedNoteCount: number;
  linkedNoteCountWithDescendants: number;
  renamesIfKeepChildren: { id: number; from: string; to: string }[];
};
export type AppState = { lastList: ListRef | null; lastNoteId: number | null };
export type AppInfo = { version: string; dataFilePath: string };
export type ErrorCode =
  | 'VALIDATION'
  | 'DUPLICATE_NAME'
  | 'INVALID_MOVE'
  | 'NOT_FOUND'
  | 'NOTE_IN_TRASH'
  | 'NOTE_NOT_IN_TRASH'
  | 'INVALID_URL'
  | 'OPEN_FAILED'
  | 'EXPORT_FAILED'
  | 'INTERNAL' | 'VAULT_LOCKED' | 'WRONG_PASSWORD' | 'SECRET_UNREADABLE' | 'CLIPBOARD_FAILED' | 'VAULT_FAILED' | 'CLEANUP_FAILED';
export type AppError = { code: ErrorCode; message: string; field: string | null };

export type NewSecret = { tempId: number; value: string };

export type VaultStatus = { state: 'notSet' | 'ready' | 'needsPassword'; secretCount: number; autoBackupCount: number };
export type DeletedBackups = { deletedCount: number; failedCount: number };
