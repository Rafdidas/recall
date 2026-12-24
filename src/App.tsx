// 화면 상태와 각 기능을 메인 창의 세 영역에 연결한다.
import { useState } from 'react';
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

function View() {
  const view = useAppView();
  const sidebar = useSidebar();
  const selectedCategory = view.list.kind === 'category' ? view.list.categoryId : null;
  const { expanded, setExpanded, categoryName } =
    useExpandedCategories(sidebar.data?.categories, selectedCategory);
  const listKey = JSON.stringify(view.list);
  const open = (id: number) => {
    void view.openNote(id);
  };
  const tree = sidebar.data ? (
    <CategoryTree
      categories={sidebar.data.categories}
      selectedId={selectedCategory}
      expandedIds={expanded}
      onExpandedChange={setExpanded}
      onSelect={(id) => view.selectList({ kind: 'category', categoryId: id })}
    />
  ) : null;
  return (
    <MainLayout
      detailId={view.noteId}
      toast={<ToastHost />}
      sidebar={
        <ErrorBoundary message="화면을 표시하지 못했습니다" retryLabel="다시 표시">
          {sidebar.data ? (
            <Sidebar data={sidebar.data} list={view.list} tree={tree} onSelect={view.selectList} />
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
                <HomeList selectedId={view.noteId} onOpen={open} />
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
            <DetailPane noteId={view.noteId} failure={view.openFailure} onRetry={open}
              onSelectList={(list) => { view.selectList(list); view.closeDetail(); }} />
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
