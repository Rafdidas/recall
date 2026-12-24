// 열린 분류 대화상자 하나를 골라 그린다.
import { CategoryDeleteDialog } from './CategoryDeleteDialog';
import { CategoryMoveDialog } from './CategoryMoveDialog';
import { CategoryNameDialog } from './CategoryNameDialog';
import { CategoryPickerDialog } from './CategoryPickerDialog';
import type { CategoryDialogControl } from './useCategoryDialogs';

export function CategoryDialogs({ control }: { control: CategoryDialogControl }) {
  const { dialog, target, close, fail } = control;
  if (!dialog) return null;
  if (dialog.kind === 'create') {
    return (
      <CategoryNameDialog
        category={null}
        parentPath={control.parentPath}
        onCancel={close}
        onSubmit={(name) => control.create(dialog.parentId, name)}
        onError={fail}
      />
    );
  }
  if (dialog.kind === 'delete') {
    return (
      <CategoryDeleteDialog
        preview={dialog.preview}
        onCancel={close}
        onSubmit={(mode) => control.remove(dialog.id, mode)}
        onError={fail}
      />
    );
  }
  if (dialog.kind === 'assign') {
    return (
      <CategoryPickerDialog
        categories={control.categories}
        selectedIds={dialog.categoryIds}
        onCancel={close}
        onSubmit={(categoryIds) => control.assign(dialog.noteId, categoryIds)}
      />
    );
  }
  if (!target) return null;
  if (dialog.kind === 'rename') {
    return (
      <CategoryNameDialog
        category={target}
        parentPath={[]}
        onCancel={close}
        onSubmit={(name) => control.rename(target.id, name)}
        onError={fail}
      />
    );
  }
  return (
    <CategoryMoveDialog
      category={target}
      categories={control.categories}
      onCancel={close}
      onSubmit={(parentId) => control.move(target.id, parentId)}
      onError={fail}
    />
  );
}
