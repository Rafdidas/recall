// 분류와 사이드바 명령을 호출한다.
import { call } from './client';
import type { Category, CategoryDeletionPreview, Sidebar } from './types';

export const getSidebar = () => call<Sidebar>('get_sidebar');

export const createCategory = (input: { name: string; parentId: number | null }) =>
  call<Category>('create_category', input);

export const renameCategory = (input: { id: number; name: string }) =>
  call<Category>('rename_category', input);

export const moveCategory = (input: { id: number; newParentId: number | null }) =>
  call<Category>('move_category', input);

export const previewCategoryDeletion = (input: { id: number }) =>
  call<CategoryDeletionPreview>('preview_category_deletion', input);

export const deleteCategory = (input: { id: number; mode: 'withDescendants' | 'keepChildren' }) =>
  call<void>('delete_category', input);
