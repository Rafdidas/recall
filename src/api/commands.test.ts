// 모든 명령의 이름과 입력 포장을 확인한다.
import { it, expect, vi } from 'vitest';
import * as notes from './notes';
import * as categories from './categories';
import * as search from './search';
import * as app from './app';
import { invoke } from '@tauri-apps/api/core';
vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));

it('24개 명령의 계약을 지킨다', async () => {
  const input = { id: 1 };
  const cases: [string, (input: never) => unknown, boolean][] = [
    ['create_note', notes.createNote, true],
    ['update_note', notes.updateNote, true],
    ['get_note', notes.getNote, true],
    ['list_notes', notes.listNotes, true],
    ['set_favorite', notes.setFavorite, true],
    ['set_note_categories', notes.setNoteCategories, true],
    ['remove_note_from_category', notes.removeNoteFromCategory, true],
    ['trash_note', notes.trashNote, true],
    ['restore_note', notes.restoreNote, true],
    ['delete_note_permanently', notes.deleteNotePermanently, true],
    ['empty_trash', notes.emptyTrash, false],
    ['search_notes', search.searchNotes, true],
    ['get_home', search.getHome, false],
    ['get_sidebar', categories.getSidebar, false],
    ['create_category', categories.createCategory, true],
    ['rename_category', categories.renameCategory, true],
    ['move_category', categories.moveCategory, true],
    ['preview_category_deletion', categories.previewCategoryDeletion, true],
    ['delete_category', categories.deleteCategory, true],
    ['get_app_state', app.getAppState, false],
    ['save_app_state', app.saveAppState, true],
    ['get_app_info', app.getAppInfo, false],
    ['export_database', app.exportDatabase, false],
    ['open_external_url', app.openExternalUrl, true],
  ];
  for (const [name, fn, hasInput] of cases) {
    vi.mocked(invoke).mockClear();
    await fn(input as never);
    if (hasInput) expect(invoke).toHaveBeenCalledWith(name, { input });
    else expect(invoke).toHaveBeenCalledWith(name);
  }
});
