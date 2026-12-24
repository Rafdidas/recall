// 화면 상태와 각 기능을 메인 창의 세 영역에 연결한다.
import { useCallback, useMemo, useRef, useState } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { createQueryClient } from './api/queryClient';
import { useSidebar } from './api/queries';
import { useAppView } from './state/useAppView';
import { MainLayout } from './layouts/MainLayout';
import { Sidebar } from './features/sidebar/Sidebar';
import { CategoryTree } from './features/categories/CategoryTree';
import { useExpandedCategories } from './features/categories/useExpandedCategories';
import { HomeList } from './features/home/HomeList';
import { NoteList } from './features/notes/NoteList';
import { TrashList } from './features/trash/TrashList';
import { ListPane } from './features/workspace/ListPane';
import { DetailPane } from './features/workspace/DetailPane';
import { ErrorBoundary } from './components/ErrorBoundary';
import { QueryError } from './components/QueryError';
import { ToastHost } from './features/workspace/ToastHost';
import { TopBar } from './features/search/TopBar';
import { UnsavedChangesDialog } from './features/workspace/UnsavedChangesDialog';
import { useShortcuts } from './features/workspace/useShortcuts';
import { useCloseGuard } from './features/workspace/useCloseGuard';
import { useDraft } from './state/useDraft';
import { useToasts } from './state/useToasts';
import type { ListRef, Note } from './api/types';

function sameList(a: ListRef, b: ListRef) {
  return a.kind === b.kind && (a.kind !== 'category' || (b.kind === 'category' && a.categoryId === b.categoryId));
}

function View() {
  const view = useAppView();
  const draft = useDraft(view.showNote, view.stopEdit);
  const { showError } = useToasts();
  const latest = useRef({ view, draft });
  latest.current = { view, draft };
  const open = useCallback((id: number) => {
    latest.current.draft.guard(() => { void latest.current.view.openNote(id); });
  }, []);
  const select = useCallback((list: ListRef) => {
    if (sameList(latest.current.view.list, list)) return;
    latest.current.draft.guard(() => latest.current.view.selectList(list));
  }, []);
  const selectCategory = useCallback((id: number) => select({ kind: 'category', categoryId: id }), [select]);
  const create = useCallback(() => {
    latest.current.draft.guard(() => {
      const list = latest.current.view.list;
      latest.current.draft.startNew(list.kind === 'category' ? list.categoryId : null);
      latest.current.view.startNew();
    });
  }, []);
  const edit = useCallback((note: Note) => {
    latest.current.draft.startEdit(note);
    latest.current.view.startEdit();
  }, []);
  const save = useCallback(() => { void latest.current.draft.save(); }, []);
  const status = useCallback(() => latest.current.draft.getStatus(), []);
  const guard = useCallback((action: () => void) => latest.current.draft.guard(action), []);
  const whenStateSaved = useCallback(() => latest.current.view.whenStateSaved(), []);
  const answer = useCallback((choice: 'save' | 'discard' | 'cancel') => {
    latest.current.draft.answer(choice);
    if (choice === 'cancel') setTimeout(() => {
      document.querySelector<HTMLElement>('.cm-content')?.focus();
    }, 0);
  }, []);
  useShortcuts({ confirming: draft.confirming, editing: draft.draft !== null, save, create });
  useCloseGuard(status, guard, showError, whenStateSaved);
  const sidebar = useSidebar();
  const selectedCategory = view.list.kind === 'category' ? view.list.categoryId : null;
  const { expanded, setExpanded, categoryName } =
    useExpandedCategories(sidebar.data?.categories, selectedCategory);
  const listKey = JSON.stringify(view.list);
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
    <MainLayout
      detailId={view.noteId}
      detailMode={view.mode}
      topBar={<TopBar onNew={create} />}
      dialog={<UnsavedChangesDialog open={draft.confirming} title={draft.draft?.title ?? ''} onAnswer={answer} />}
      toast={<ToastHost />}
      sidebar={
        <ErrorBoundary message="화면을 표시하지 못했습니다" retryLabel="다시 표시">
          {sidebar.data ? (
            <Sidebar data={sidebar.data} list={view.list} tree={tree} onSelect={select} />
          ) : sidebar.isError ? (
            <QueryError
              message="분류를 불러오지 못했습니다"
              retryLabel="다시 시도"
              onRetry={() => void sidebar.refetch()}
            />
          ) : null}
        </ErrorBoundary>
      }
      list={
        <ErrorBoundary
          message="화면을 표시하지 못했습니다"
          retryLabel="다시 표시"
          resetKey={listKey}
        >
          {view.ready ? (
            <ListPane>
              {view.list.kind === 'home' ? (
                <HomeList selectedId={view.noteId} onOpen={open} onNew={create} />
              ) : view.list.kind === 'trash' ? (
                <TrashList selectedId={view.noteId} onOpen={open} />
              ) : (
                <NoteList
                  list={view.list}
                  name={view.list.kind === 'category' ? (categoryName ?? '분류') : '미분류'}
                  selectedId={view.noteId}
                  onOpen={open}
                />
              )}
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
              onRetry={open} onSelectList={select} onNew={create} onEdit={edit} />
          ) : null}
        </ErrorBoundary>
      }
    />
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
        <View />
      </QueryClientProvider>
    </ErrorBoundary>
  );
}
