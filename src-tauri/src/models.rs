use serde::{Deserialize, Serialize};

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

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateNoteInput {
    pub title: String,
    pub body: String,
    pub category_id: Option<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateNoteInput {
    pub id: i64,
    pub title: String,
    pub body: String,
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

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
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
        };
        assert_eq!(
            serde_json::to_value(note).unwrap(),
            json!({"id":1,"title":"t","body":"","createdAt":1,"updatedAt":2,"deletedAt":null,"isFavorite":false,"categories":[{"id":3,"names":["a"]}]})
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
        let create: CreateNoteInput =
            serde_json::from_value(json!({"title":"t","body":"","categoryId":null})).unwrap();
        assert_eq!(
            serde_json::to_value(create).unwrap(),
            json!({"title":"t","body":"","categoryId":null})
        );
        let update: UpdateNoteInput =
            serde_json::from_value(json!({"id":1,"title":"t","body":"b"})).unwrap();
        assert_eq!(
            serde_json::to_value(update).unwrap(),
            json!({"id":1,"title":"t","body":"b"})
        );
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
