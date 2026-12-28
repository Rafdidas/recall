use serde::{Deserialize, Serialize};

/// 검색할 문자열이다.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SearchInput {
    pub query: String,
}

/// 일치 부분의 앞뒤 본문이다.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct Snippet {
    pub before: String,
    #[serde(rename = "match")]
    pub matched: String,
    pub after: String,
}

/// 메모와 일치 위치를 함께 전달한다.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct SearchResultItem {
    pub note: NoteSummary,
    pub match_in: String,
    pub snippet: Option<Snippet>,
}

/// 검색 결과와 생략된 결과 존재 여부다.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct SearchResult {
    pub items: Vec<SearchResultItem>,
    pub truncated: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Note {
    pub id: i64,
    pub title: String,
    pub body: String,
    pub created_at: i64,
    pub updated_at: i64,
    pub deleted_at: Option<i64>,
    pub is_favorite: bool,
    pub categories: Vec<CategoryPath>,
    /// 본문 안의 메모 링크. 본문에 `[[`가 없으면 비어 있다.
    pub links: Vec<NoteLink>,
}

/// 링크가 가리키는 메모의 상태다.
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum LinkState {
    Found,
    Many,
    Trashed,
    Missing,
}

/// 본문 안의 메모 링크 하나. start와 end는 UTF-16 단위이고 end는 포함하지 않는다.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct NoteLink {
    pub start: usize,
    pub end: usize,
    pub target: String,
    pub title: String,
    pub label: String,
    pub state: LinkState,
    pub count: usize,
}

/// 자동 완성과 고르기 창의 메모 하나다.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct TitleItem {
    pub id: i64,
    pub title: String,
    pub categories: Vec<CategoryPath>,
    pub updated_at: i64,
}

/// 누른 링크를 지금 상태로 해석한 결과다.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ResolvedLink {
    pub title: String,
    pub notes: Vec<TitleItem>,
    pub is_self: bool,
    pub in_trash: bool,
}

/// 이 메모를 가리키는 메모 하나와 그 줄이다.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct Backlink {
    pub id: i64,
    pub title: String,
    pub line: String,
}

/// 제목 찾기의 입력이다.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchTitlesInput {
    pub query: String,
    pub exclude_id: Option<i64>,
}

/// 누른 링크의 안쪽 글자와 보고 있던 메모다.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ResolveNoteLinkInput {
    pub target: String,
    pub from_id: i64,
}

/// 제목을 바꿀 때 다른 메모의 링크를 어떻게 했는지다.
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum LinkChange {
    None,
    /// count는 링크를 바꾼 다른 메모의 수
    Changed {
        count: usize,
    },
    DuplicateTitle,
    UnlinkableTitle,
}

/// 메모 수정의 결과다.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct UpdateNoteResult {
    pub note: Note,
    pub link_change: LinkChange,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct NoteSummary {
    pub id: i64,
    pub title: String,
    pub updated_at: i64,
    pub deleted_at: Option<i64>,
    pub is_favorite: bool,
}

/// 휴지통에서 실제 삭제된 메모 수다.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct EmptyTrashResult {
    pub deleted_count: usize,
}

/// 메모 한 건을 지정하는 명령 입력이다.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NoteIdInput {
    pub id: i64,
}

/// 첫 화면의 즐겨찾기와 자주 본 메모, 전체 메모 수다.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Home {
    pub favorites: Vec<NoteSummary>,
    pub frequent: Vec<NoteSummary>,
    pub total_notes: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct CategoryPath {
    pub id: i64,
    pub names: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Category {
    pub id: i64,
    pub name: String,
    pub parent_id: Option<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(
    tag = "kind",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
pub enum ListRef {
    Home,
    Category { category_id: i64 },
    Uncategorized,
    Trash,
}

/// 마지막으로 선택한 목록과 열었던 메모다.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct SavedAppState {
    pub last_list: Option<ListRef>,
    pub last_note_id: Option<i64>,
}

/// 실제 데이터 파일과 앱 버전이다.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct AppInfo {
    pub version: String,
    pub data_file_path: String,
}

/// 내보낸 파일의 경로다.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct ExportResult {
    pub path: String,
}

/// 외부 브라우저로 열 주소다.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct OpenExternalUrlInput {
    pub url: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateNoteInput {
    pub title: String,
    pub body: String,
    pub category_id: Option<i64>,
    pub new_secrets: Vec<NewSecret>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateNoteInput {
    pub id: i64,
    pub title: String,
    pub body: String,
    pub new_secrets: Vec<NewSecret>,
}

/// 저장 전의 값은 사용 후 메모리에서 지운다.
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NewSecret {
    pub temp_id: i64,
    pub value: String,
}

/// 복사할 글자와 아직 저장하지 않은 잠긴 값이다.
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CopyWithSecretsInput {
    pub text: String,
    pub new_secrets: Vec<NewSecret>,
}
impl Drop for CopyWithSecretsInput {
    fn drop(&mut self) {
        zeroize::Zeroize::zeroize(&mut self.text);
    }
}

/// 값 하나만 화면에 반환한다.
#[derive(Serialize)]
pub struct RevealedSecret {
    pub value: String,
}
impl Drop for NewSecret {
    fn drop(&mut self) {
        zeroize::Zeroize::zeroize(&mut self.value);
    }
}
impl Drop for RevealedSecret {
    fn drop(&mut self) {
        zeroize::Zeroize::zeroize(&mut self.value);
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GetNoteInput {
    pub id: i64,
    pub record_view: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ListNotesInput {
    pub list: ListRef,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SetFavoriteInput {
    pub id: i64,
    pub favorite: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct CategoryNode {
    pub id: i64,
    pub name: String,
    pub parent_id: Option<i64>,
    pub note_count: i64,
    pub children: Vec<CategoryNode>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Sidebar {
    pub categories: Vec<CategoryNode>,
    pub uncategorized_count: i64,
    pub trash_count: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateCategoryInput {
    pub name: String,
    pub parent_id: Option<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RenameCategoryInput {
    pub id: i64,
    pub name: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MoveCategoryInput {
    pub id: i64,
    pub new_parent_id: Option<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SetNoteCategoriesInput {
    pub note_id: i64,
    pub category_ids: Vec<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NoteCategoryInput {
    pub note_id: i64,
    pub category_id: i64,
}

/// 하위 분류를 올릴 때 충돌을 피하려 바꾸는 이름이다.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct CategoryRename {
    pub id: i64,
    pub from: String,
    pub to: String,
}

/// 삭제 확인창에서 보여 줄 영향 범위다.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct CategoryDeletionPreview {
    pub name: String,
    pub child_count: usize,
    pub descendant_count: usize,
    pub linked_note_count: i64,
    pub linked_note_count_with_descendants: i64,
    pub renames_if_keep_children: Vec<CategoryRename>,
}

/// 하위 분류를 함께 삭제할지 유지할지 나타낸다.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum DeletionMode {
    WithDescendants,
    KeepChildren,
}

/// 미리보기 대상 분류다.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CategoryIdInput {
    pub id: i64,
}

/// 삭제 대상과 하위 분류 처리 방법이다.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DeleteCategoryInput {
    pub id: i64,
    pub mode: DeletionMode,
}

/// 잠금 상태와 잠긴 값 및 자동 백업의 개수다.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VaultStatus {
    pub state: &'static str,
    pub secret_count: i64,
    pub auto_backup_count: usize,
}

/// 자동 백업을 지운 결과다.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DeletedBackups {
    pub deleted_count: usize,
    pub failed_count: usize,
}

/// 복구 비밀번호 명령의 입력이다.
#[derive(Deserialize)]
pub struct RecoveryPasswordInput {
    pub password: String,
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    /// TC-SEC-03 상태와 비밀번호 입력의 JSON 계약을 확인한다.
    #[test]
    fn vault_json_contract() {
        for state in ["notSet", "ready", "needsPassword"] {
            let status = VaultStatus {
                state,
                secret_count: 2,
                auto_backup_count: 3,
            };
            assert_eq!(
                serde_json::to_value(status).unwrap(),
                json!({"state": state, "secretCount": 2, "autoBackupCount": 3})
            );
        }
        let input: RecoveryPasswordInput =
            serde_json::from_value(json!({"password": "examplepassword"})).unwrap();
        assert_eq!(input.password, "examplepassword");
    }

    // TC-APP-09: 아직 전체 JSON으로 확인하지 않은 결과 타입의 필드와 null을 확인한다.
    #[test]
    fn remaining_result_json_contract() {
        assert_eq!(
            serde_json::to_value(Category {
                id: 1,
                name: "A".into(),
                parent_id: None
            })
            .unwrap(),
            json!({"id":1,"name":"A","parentId":null})
        );
        assert_eq!(
            serde_json::to_value(CategoryNode {
                id: 1,
                name: "A".into(),
                parent_id: None,
                note_count: 2,
                children: vec![]
            })
            .unwrap(),
            json!({"id":1,"name":"A","parentId":null,"noteCount":2,"children":[]})
        );
        let summary = NoteSummary {
            id: 1,
            title: "t".into(),
            updated_at: 2,
            deleted_at: None,
            is_favorite: false,
        };
        let result = SearchResult {
            items: vec![SearchResultItem {
                note: summary,
                match_in: "body".into(),
                snippet: Some(Snippet {
                    before: "a".into(),
                    matched: "b".into(),
                    after: "c".into(),
                }),
            }],
            truncated: false,
        };
        assert_eq!(
            serde_json::to_value(result).unwrap(),
            json!({"items":[{"note":{"id":1,"title":"t","updatedAt":2,"deletedAt":null,"isFavorite":false},"matchIn":"body","snippet":{"before":"a","match":"b","after":"c"}}],"truncated":false})
        );
        assert_eq!(
            serde_json::to_value(SavedAppState {
                last_list: None,
                last_note_id: None
            })
            .unwrap(),
            json!({"lastList":null,"lastNoteId":null})
        );
        assert_eq!(
            serde_json::to_value(SavedAppState {
                last_list: Some(ListRef::Category { category_id: 3 }),
                last_note_id: Some(4)
            })
            .unwrap(),
            json!({"lastList":{"kind":"category","categoryId":3},"lastNoteId":4})
        );
        assert_eq!(
            serde_json::to_value(AppInfo {
                version: "1.0".into(),
                data_file_path: "example.db".into()
            })
            .unwrap(),
            json!({"version":"1.0","dataFilePath":"example.db"})
        );
        assert_eq!(
            serde_json::to_value(Some(ExportResult {
                path: "backup.db".into()
            }))
            .unwrap(),
            json!({"path":"backup.db"})
        );
        assert_eq!(
            serde_json::to_value(None::<ExportResult>).unwrap(),
            json!(null)
        );
    }

    // 삭제 미리보기와 두 삭제 방식의 JSON 계약을 확인한다.
    #[test]
    fn deletion_json_contract() {
        let preview = CategoryDeletionPreview {
            name: "A".into(),
            child_count: 1,
            descendant_count: 2,
            linked_note_count: 3,
            linked_note_count_with_descendants: 4,
            renames_if_keep_children: vec![CategoryRename {
                id: 1,
                from: "A".into(),
                to: "A (2)".into(),
            }],
        };
        assert_eq!(
            serde_json::to_value(preview).unwrap(),
            json!({"name":"A","childCount":1,"descendantCount":2,"linkedNoteCount":3,"linkedNoteCountWithDescendants":4,"renamesIfKeepChildren":[{"id":1,"from":"A","to":"A (2)"}]})
        );
        for (mode, value) in [
            (DeletionMode::WithDescendants, "withDescendants"),
            (DeletionMode::KeepChildren, "keepChildren"),
        ] {
            let input: DeleteCategoryInput =
                serde_json::from_value(json!({"id":1,"mode":value})).unwrap();
            assert_eq!(input.mode, mode);
            assert_eq!(
                serde_json::to_value(input).unwrap(),
                json!({"id":1,"mode":value})
            );
        }
        let input: CategoryIdInput = serde_json::from_value(json!({"id":1})).unwrap();
        assert_eq!(serde_json::to_value(input).unwrap(), json!({"id":1}));
    }
    // TC-LINK-05, 08: 링크 명령의 입력과 결과가 API 계약의 모양인지 확인한다.
    #[test]
    fn link_json_contract() {
        let link = NoteLink {
            start: 1,
            end: 6,
            target: "a".into(),
            title: "a".into(),
            label: "a".into(),
            state: LinkState::Found,
            count: 1,
        };
        assert_eq!(
            serde_json::to_value(link).unwrap(),
            json!({"start":1,"end":6,"target":"a","title":"a","label":"a","state":"found","count":1})
        );
        for (state, value) in [
            (LinkState::Many, "many"),
            (LinkState::Trashed, "trashed"),
            (LinkState::Missing, "missing"),
        ] {
            assert_eq!(serde_json::to_value(state).unwrap(), json!(value));
        }
        let resolved = ResolvedLink {
            title: "a".into(),
            notes: vec![TitleItem {
                id: 1,
                title: "a".into(),
                categories: vec![],
                updated_at: 2,
            }],
            is_self: false,
            in_trash: true,
        };
        assert_eq!(
            serde_json::to_value(resolved).unwrap(),
            json!({"title":"a","notes":[{"id":1,"title":"a","categories":[],"updatedAt":2}],"isSelf":false,"inTrash":true})
        );
        let search: SearchTitlesInput =
            serde_json::from_value(json!({"query":"a","excludeId":null})).unwrap();
        assert!(search.exclude_id.is_none());
        let resolve: ResolveNoteLinkInput =
            serde_json::from_value(json!({"target":"a","fromId":3})).unwrap();
        assert_eq!(resolve.from_id, 3);
    }

    // TC-LINK-14: 저장 결과의 링크 처리 종류가 API 계약의 모양인지 확인한다.
    #[test]
    fn link_change_json_contract() {
        for (change, value) in [
            (LinkChange::None, json!({"kind":"none"})),
            (
                LinkChange::Changed { count: 2 },
                json!({"kind":"changed","count":2}),
            ),
            (LinkChange::DuplicateTitle, json!({"kind":"duplicateTitle"})),
            (
                LinkChange::UnlinkableTitle,
                json!({"kind":"unlinkableTitle"}),
            ),
        ] {
            assert_eq!(serde_json::to_value(change).unwrap(), value);
        }
        let result = UpdateNoteResult {
            note: Note {
                id: 1,
                title: "t".into(),
                body: "".into(),
                created_at: 1,
                updated_at: 2,
                deleted_at: None,
                is_favorite: false,
                categories: vec![],
                links: vec![],
            },
            link_change: LinkChange::None,
        };
        let value = serde_json::to_value(result).unwrap();
        assert_eq!(value["linkChange"], json!({"kind":"none"}));
        assert_eq!(value["note"]["id"], json!(1));
    }

    // 분류와 연결 입력이 API의 camelCase 형태를 유지하는지 확인한다.
    #[test]
    fn category_json_contract() {
        let input: MoveCategoryInput =
            serde_json::from_value(json!({"id":1,"newParentId":null})).unwrap();
        assert_eq!(
            serde_json::to_value(input).unwrap(),
            json!({"id":1,"newParentId":null})
        );
        let input: SetNoteCategoriesInput =
            serde_json::from_value(json!({"noteId":1,"categoryIds":[2]})).unwrap();
        assert_eq!(
            serde_json::to_value(input).unwrap(),
            json!({"noteId":1,"categoryIds":[2]})
        );
        let sidebar = Sidebar {
            categories: vec![],
            uncategorized_count: 1,
            trash_count: 2,
        };
        assert_eq!(
            serde_json::to_value(sidebar).unwrap(),
            json!({"categories":[],"uncategorizedCount":1,"trashCount":2})
        );
    }
    #[test]
    fn json_contract() {
        let note = Note {
            id: 1,
            title: "t".into(),
            body: "".into(),
            created_at: 1,
            updated_at: 2,
            deleted_at: None,
            is_favorite: false,
            categories: vec![CategoryPath {
                id: 3,
                names: vec!["a".into()],
            }],
            links: vec![],
        };
        assert_eq!(
            serde_json::to_value(note).unwrap(),
            json!({"id":1,"title":"t","body":"","createdAt":1,"updatedAt":2,"deletedAt":null,"isFavorite":false,"categories":[{"id":3,"names":["a"]}],"links":[]})
        );
        let summary = NoteSummary {
            id: 1,
            title: "t".into(),
            updated_at: 2,
            deleted_at: None,
            is_favorite: true,
        };
        assert_eq!(
            serde_json::to_value(summary).unwrap(),
            json!({"id":1,"title":"t","updatedAt":2,"deletedAt":null,"isFavorite":true})
        );
        for (list, value) in [
            (ListRef::Home, json!({"kind":"home"})),
            (
                ListRef::Category { category_id: 3 },
                json!({"kind":"category","categoryId":3}),
            ),
            (ListRef::Uncategorized, json!({"kind":"uncategorized"})),
            (ListRef::Trash, json!({"kind":"trash"})),
        ] {
            assert_eq!(serde_json::to_value(list).unwrap(), value);
        }
        let create: CreateNoteInput = serde_json::from_value(
            json!({"title":"t","body":"","categoryId":null,"newSecrets":[]}),
        )
        .unwrap();
        assert!(create.new_secrets.is_empty());
        let update: UpdateNoteInput =
            serde_json::from_value(json!({"id":1,"title":"t","body":"b","newSecrets":[]})).unwrap();
        assert!(update.new_secrets.is_empty());
        assert!(serde_json::from_value::<CreateNoteInput>(json!({"title":"t","body":""})).is_err());
        let get: GetNoteInput = serde_json::from_value(json!({"id":1,"recordView":false})).unwrap();
        assert_eq!(
            serde_json::to_value(get).unwrap(),
            json!({"id":1,"recordView":false})
        );
        let list: ListNotesInput = serde_json::from_value(json!({"list":{"kind":"home"}})).unwrap();
        assert_eq!(
            serde_json::to_value(list).unwrap(),
            json!({"list":{"kind":"home"}})
        );
        let favorite: SetFavoriteInput =
            serde_json::from_value(json!({"id":1,"favorite":true})).unwrap();
        assert_eq!(
            serde_json::to_value(favorite).unwrap(),
            json!({"id":1,"favorite":true})
        );
    }
}
