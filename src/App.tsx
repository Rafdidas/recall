// 화면 상태와 각 기능을 메인 창의 세 영역에 연결한다.
import { VaultProvider, useVault } from './features/vault/VaultProvider';
import { useCallback, useMemo, useRef, useState } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { createQueryClient } from './api/queryClient';
import { useSidebar } from './api/queries';
import { useAppView } from './state/useAppView';
import { MainLayout } from './layouts/MainLayout';
import { Sidebar } from './features/sidebar/Sidebar';
import { CategoryTree } from './features/categories/CategoryTree';
import { useExpandedCategories } from './features/categories/useExpandedCategories';
import { useCategoryDialogs } from './features/categories/useCategoryDialogs';
import { CategoryDialogs } from './features/categories/CategoryDialogs';
import { CategoryContextMenu } from './features/categories/CategoryContextMenu';
import { ListContent } from './features/workspace/ListContent';
import { ListPane } from './features/workspace/ListPane';
import { DetailPane } from './features/workspace/DetailPane';
import { ErrorBoundary } from './components/ErrorBoundary';
import { QueryError } from './components/QueryError';
import { ToastHost } from './features/workspace/ToastHost';
import { TopBar } from './features/search/TopBar';
import { SearchBox } from './features/search/SearchBox';
import { SearchProvider, type SearchControl } from './features/search/SearchProvider';
import { SearchResults } from './features/search/SearchResults';
import { SidebarSelection } from './features/sidebar/SidebarSelection';
import { UnsavedChangesDialog } from './features/workspace/UnsavedChangesDialog';
import { useShortcuts } from './features/workspace/useShortcuts';
import { useCloseGuard } from './features/workspace/useCloseGuard';
import { useNavigation } from './features/workspace/useNavigation';
import { useNoteLinks } from './features/notes/useNoteLinks';
import { LinkChoiceDialog } from './features/notes/LinkChoiceDialog';
import { useTrashActions } from './features/trash/useTrashActions';
import { TrashDialogs } from './features/trash/TrashDialogs';
import { SettingsDialog } from './features/settings/SettingsDialog';
import { useSettings } from './features/settings/useSettings';
import { SidebarFrame } from './features/sidebar/SidebarFrame';
import { useDraft } from './state/useDraft';
import { useToasts } from './state/useToasts';
import type { ListRef, Note } from './api/types';

function View() {
  const view = useAppView();
  const draft = useDraft(view.showNote, view.stopEdit);
  const { showError } = useToasts();
  const latest = useRef({ view, draft });
  latest.current = { view, draft };
  const search = useRef<SearchControl>(null);
  const { open, retry, follow, goBack, canGoBack, select, create, createFromLink, cancelEdit, edit } =
    useNavigation(view, draft, search);
  const blocked = useRef(false);
  const isBlocked = useCallback(() => blocked.current || latest.current.draft.getStatus().confirming, []);
  const links = useNoteLinks({ view, open: follow, createTitled: createFromLink, isBlocked });
  const selectCategory = useCallback((id: number) => select({ kind: 'category', categoryId: id }), [select]);
  const save = useCallback(() => { void latest.current.draft.save(); }, []);
  const guard = useCallback((action: () => void) => latest.current.draft.guard(action), []);
  const whenStateSaved = useCallback(() => latest.current.view.whenStateSaved(), []);
  const answer = useCallback((choice: 'save' | 'discard' | 'cancel') => {
    latest.current.draft.answer(choice);
    if (choice === 'cancel') setTimeout(() => {
      document.querySelector<HTMLElement>('.cm-content')?.focus();
    }, 0);
  }, []);
  const sidebar = useSidebar();
  const selectedCategory = view.list.kind === 'category' ? view.list.categoryId : null;
  const { expanded, setExpanded, expand, categoryName } =
    useExpandedCategories(sidebar.data?.categories, selectedCategory);
  // 메모가 지금 목록에서 빠졌을 때 상세를 비운다(06 · M-5). 쓰던 글이 있으면 그대로 둔다.
  const removeFromDetail = useCallback((noteId: number) => {
    const { view, draft } = latest.current;
    // 렌더된 noteId는 방금 끝난 열기를 아직 모를 수 있어 보지 않는다. closeNote가 최신 값을 비교한다.
    if (draft.draft?.noteId === noteId) {
      const status = draft.getStatus();
      if (status.isDirty || status.isSaving) return;
      draft.guard(() => {});
    }
    view.closeNote(noteId);
  }, []);
  const dialogs = useCategoryDialogs({
    categories: sidebar.data?.categories ?? [],
    view,
    draft,
    expand,
    onNoteGone: removeFromDetail,
  });
  const trashCount = sidebar.data?.trashCount ?? 0;
  const trash = useTrashActions({ view, draft, trashCount, onNoteGone: removeFromDetail });
  const trashDetail = useCallback((id: number) => trash.trash(id, true), [trash.trash]);
  const latestDialogs = useRef(dialogs);
  latestDialogs.current = dialogs;
  const latestTrash = useRef(trash);
  latestTrash.current = trash;
  const settings = useSettings();
  // 다른 대화상자와 동시에 열지 않는다. 늦게 올 분류 삭제 미리보기도 close가 버린다.
  const showSettings = useCallback(() => {
    if (latest.current.draft.getStatus().confirming) return;
    if (latestDialogs.current.isRunning() || latestTrash.current.isRunning()) return;
    latestDialogs.current.close();
    latestTrash.current.close();
    links.close();
    settings.show();
  }, [settings.show, links.close]);
  // 내보내는 중에는 쓰다 만 임시 파일이 남지 않게 앱 창 닫기를 무시한다.
  const status = useCallback(() => ({ ...latest.current.draft.getStatus(), isBusy: settings.exporting.isRunning() }),
    [settings.exporting.isRunning]);
  const vault = useVault();
  const dialogOpen = dialogs.dialog !== null || trash.dialog !== null || settings.open || vault.open ||
    links.choice !== null;
  blocked.current = dialogOpen;
  // 창 닫기의 저장 확인(DLG-1)이 분류·휴지통 대화상자와 겹치지 않게 먼저 닫는다.
  const guardClose = useCallback((action: () => void) => {
    if (latestDialogs.current.isRunning() || latestTrash.current.isRunning()) return;
    latestDialogs.current.close();
    latestTrash.current.close();
    settings.close();
    links.close();
    vault.cancel();
    guard(action);
  }, [guard, settings.close, links.close, vault.cancel]);
  const focusSearch = useCallback(() => search.current?.focus(), []);
  // 돌아갈 메모가 있고 보기 모드일 때만 [←]와 Alt+←가 동작한다.
  const back = view.mode === 'view' && canGoBack ? () => { void goBack(); } : undefined;
  useShortcuts({ confirming: draft.confirming, dialogOpen, back,
    editing: draft.draft !== null, save, create, search: focusSearch,
    remove: view.mode === 'view' && view.noteId !== null ? () => trashDetail(view.noteId!) : undefined });
  useCloseGuard(status, guardClose, showError, whenStateSaved);
  const createCategory = useCallback((parentId: number | null) => latestDialogs.current.openCreate(parentId), []);
  const newCategory = useCallback(() => createCategory(null), [createCategory]);
  const renameCategory = useCallback((id: number) => latestDialogs.current.openRename(id), []);
  const moveCategory = useCallback((id: number) => latestDialogs.current.openMove(id), []);
  const deleteCategory = useCallback((id: number) => { void latestDialogs.current.openDelete(id); }, []);
  const editCategories = useCallback((note: Note) => latestDialogs.current.openAssign(note), []);
  const listKey = JSON.stringify(view.list);
  const [searching, setSearching] = useState(false);
  const tree = useMemo(() => sidebar.data ? (
    <CategoryTree
      categories={sidebar.data.categories}
      selectedId={selectedCategory}
      expandedIds={expanded}
      onExpandedChange={setExpanded}
      onSelect={selectCategory}
    />
  ) : null, [sidebar.data, selectedCategory, expanded, setExpanded, selectCategory]);
  return (
    <SearchProvider control={search} blocked={draft.confirming || dialogOpen} onOpen={open}
      onSearchingChange={setSearching}>
      <MainLayout
        detailId={view.noteId}
        detailMode={view.mode}
        topBar={<TopBar onNew={create}><SearchBox /></TopBar>}
        dialog={
          <>
            <UnsavedChangesDialog open={draft.confirming} title={draft.draft?.title ?? ''} onAnswer={answer} />
            <CategoryDialogs control={dialogs} />
            {links.choice ? (
              <LinkChoiceDialog choice={links.choice} onChoose={links.choose} onCancel={links.close} />
            ) : null}
            <TrashDialogs dialog={trash.dialog} pending={trash.pending}
              onCancel={trash.close} onConfirm={trash.confirm} />
            {settings.open ? (
              <SettingsDialog exportState={settings.exporting.state} onClose={settings.close}
                onExport={() => void settings.exporting.start()} />
            ) : null}
          </>
        }
        toast={<ToastHost />}
        sidebar={
          <SidebarSelection dimmed={searching}>
            <SidebarFrame onOpenSettings={showSettings}>
              <ErrorBoundary message="화면을 표시하지 못했습니다" retryLabel="다시 표시">
                {sidebar.data ? (
                  <CategoryContextMenu selectedId={selectedCategory} onCreate={createCategory}
                    onRename={renameCategory} onMove={moveCategory} onDelete={deleteCategory}>
                    <Sidebar data={sidebar.data} list={view.list} tree={tree} onSelect={select}
                      onNewCategory={newCategory} />
                  </CategoryContextMenu>
                ) : sidebar.isError ? (
                  <QueryError
                    message="분류를 불러오지 못했습니다"
                    retryLabel="다시 시도"
                    onRetry={() => void sidebar.refetch()}
                  />
                ) : null}
              </ErrorBoundary>
            </SidebarFrame>
          </SidebarSelection>
        }
        list={
          <ErrorBoundary
            message="화면을 표시하지 못했습니다"
            retryLabel="다시 표시"
            resetKey={listKey}
          >
            {view.ready ? (
              <ListPane>
                <SearchResults currentId={view.noteId} onOpen={open} onTrash={trash.trash}>
                  <ListContent list={view.list} categoryName={categoryName} selectedId={view.noteId}
                    onOpen={open} onNew={create} onRemoved={removeFromDetail}
                    onTrash={trash.trash} trashControls={trash.controls} />
                </SearchResults>
              </ListPane>
            ) : null}
          </ErrorBoundary>
        }
        detail={
          <ErrorBoundary
            message="화면을 표시하지 못했습니다"
            retryLabel="다시 표시"
            resetKey={`${listKey}:${view.noteId}`}
          >
            {view.ready ? (
              <DetailPane noteId={view.noteId} mode={view.mode} draft={draft} failure={view.openFailure}
                onRetry={retry} onSelectList={select} onNew={create} onEdit={edit}
                onEditCategories={editCategories} onTrash={trashDetail}
                trashControls={trash.controls} onOpenNoteLink={links.openLink}
                onOpenBacklink={follow} onBack={back} onCancelEdit={cancelEdit} />
            ) : null}
          </ErrorBoundary>
        }
      />
    </SearchProvider>
  );
}

export default function App() {
  const [client] = useState(createQueryClient);
  return (
    <ErrorBoundary
      message="화면을 표시하지 못했습니다"
      retryLabel="다시 시작"
      restart={() => window.location.reload()}
    >
      <QueryClientProvider client={client}>
        <VaultProvider><View /></VaultProvider>
      </QueryClientProvider>
    </ErrorBoundary>
  );
}
