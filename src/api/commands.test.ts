// 모든 명령의 이름과 입력 포장을 확인한다.
import { it, expect, vi } from 'vitest';
import * as notes from './notes';
import * as categories from './categories';
import * as search from './search';
import * as app from './app';
import * as vault from './vault';
import * as secrets from './secrets';
import { invoke } from '@tauri-apps/api/core';
vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));

// TC-SEC-40: 자동 백업 지우기는 인자 없이 부른다.
it('34개 명령의 계약을 지킨다', async () => {
  const input = { id: 1 };
  const cases: [string, (input: never) => unknown, boolean][] = [
    ['get_vault_status', vault.getVaultStatus, false],
    ['set_recovery_password', vault.setRecoveryPassword, true],
    ['unlock_vault', vault.unlockVault, true],
    ['delete_auto_backups', vault.deleteAutoBackups, false],
    ['copy_with_secrets', secrets.copyWithSecrets, true],
    ['reveal_secret', secrets.revealSecret, true],
    ['clean_old_text', secrets.cleanOldText, false],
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
    ['search_titles', notes.searchTitles, true],
    ['resolve_note_link', notes.resolveNoteLink, true],
    ['list_backlinks', notes.listBacklinks, true],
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
