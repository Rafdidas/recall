//! 제목을 바꿀 때 다른 메모의 링크를 고치는 규칙(TC-LINK-11~16).

use super::{read_note, update_note};
use crate::{
    crypto, db,
    error::AppError,
    models::{LinkChange, LinkState, NewSecret, SearchInput, UpdateNoteInput, UpdateNoteResult},
    services::{note_links, search},
};
use rusqlite::Connection;

fn add(c: &Connection, id: i64, title: &str, body: &str, updated: i64) {
    c.execute(
        "INSERT INTO note(id,title,body,created_at,updated_at) VALUES(?1,?2,?3,1,?4)",
        rusqlite::params![id, title, body, updated],
    )
    .unwrap();
}

fn trash(c: &Connection, id: i64) {
    c.execute("UPDATE note SET deleted_at=5 WHERE id=?1", [id])
        .unwrap();
}

// 잠긴 값을 저장할 수 있도록 시험용 열쇠를 넣는다.
fn install_key(c: &Connection) {
    let key = crypto::new_key().unwrap();
    let row = db::vault::VaultRow {
        windows_blob: crate::platform::dpapi::protect(key.as_ref()).unwrap(),
        recovery_blob: vec![0; 48],
        recovery_nonce: vec![0; 24],
        recovery_salt: vec![0; 16],
        kdf_memory_kib: 32,
        kdf_iterations: 2,
        created_at: 1,
        updated_at: 1,
    };
    db::vault::insert(c, &row).unwrap();
}

fn save(
    c: &mut Connection,
    id: i64,
    title: &str,
    body: &str,
    values: Vec<NewSecret>,
) -> Result<UpdateNoteResult, AppError> {
    update_note(
        c,
        UpdateNoteInput {
            id,
            title: title.into(),
            body: body.into(),
            new_secrets: values,
        },
        1000,
    )
}

fn row(c: &Connection, id: i64) -> (String, String, i64) {
    c.query_row(
        "SELECT title, body, updated_at FROM note WHERE id=?1",
        [id],
        |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
    )
    .unwrap()
}

fn body(c: &Connection, id: i64) -> String {
    row(c, id).1
}

// 번호, 메모, nonce, 암호문, 분리 시각
type SecretRow = (i64, i64, Vec<u8>, Vec<u8>, Option<i64>);

// 잠긴 값의 행이 그대로인지 비교하기 위한 목록이다.
fn secrets(c: &Connection) -> Vec<SecretRow> {
    let mut stmt = c
        .prepare("SELECT id,note_id,nonce,ciphertext,detached_at FROM secret ORDER BY id")
        .unwrap();
    let rows = stmt
        .query_map([], |r| {
            Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?))
        })
        .unwrap();
    rows.collect::<rusqlite::Result<_>>().unwrap()
}

fn search_ids(c: &Connection, query: &str) -> Vec<i64> {
    let mut ids: Vec<i64> = search::search_notes(
        c,
        SearchInput {
            query: query.into(),
        },
    )
    .unwrap()
    .items
    .iter()
    .map(|item| item.note.id)
    .collect();
    ids.sort_unstable();
    ids
}

// 저장한 본문을 다시 읽어 모든 링크가 기대한 제목의 메모 하나로 이어지는지 본다.
fn assert_links(c: &Connection, id: i64, titles: &[&str]) {
    let links = read_note(c, id).unwrap().unwrap().links;
    let found: Vec<&str> = links.iter().map(|l| l.title.as_str()).collect();
    assert_eq!(found, titles, "{}", body(c, id));
    assert!(links.iter().all(|l| l.state == LinkState::Found));
}

// TC-LINK-11: 링크의 제목 부분만 바뀌고 보일 글자와 코드, 나머지 본문은 그대로다.
#[test]
fn renames_links_in_other_notes() {
    let mut c = db::open_in_memory_for_test();
    add(&c, 1, "옛이름", "", 1);
    add(&c, 2, "a", "앞 [[옛이름]] 뒤 [[ 옛이름 |보임]] `[[옛이름]]` 옛이름\r\n```\n[[옛이름]]\n```\n[[옛이름2]]", 2);
    let result = save(&mut c, 1, "새이름", "", vec![]).unwrap();
    assert_eq!(result.link_change, LinkChange::Changed { count: 1 });
    assert_eq!(
        body(&c, 2),
        "앞 [[새이름]] 뒤 [[새이름|보임]] `[[옛이름]]` 옛이름\r\n```\n[[옛이름]]\n```\n[[옛이름2]]"
    );
    assert_eq!(search_ids(&c, "[[새이름"), vec![2]);
    assert_eq!(search_ids(&c, "새이름"), vec![1, 2]);
}

// TC-LINK-11: 같은 링크 여러 개와 다른 제목의 링크가 섞여 있고, 새 제목이 옛 제목을 포함한다.
#[test]
fn renames_repeated_links_and_growing_titles() {
    let mut c = db::open_in_memory_for_test();
    add(&c, 1, "서버", "[[서버]] [[서버]]", 1);
    add(&c, 2, "다른", "", 1);
    add(
        &c,
        3,
        "a",
        "[[서버]][[다른]] [[서버|x]] [[SERVER]] [[서버]]",
        1,
    );
    let result = save(&mut c, 1, "서버 2", "[[서버]] [[서버]]", vec![]).unwrap();
    assert_eq!(result.link_change, LinkChange::Changed { count: 1 });
    assert_eq!(result.note.body, "[[서버 2]] [[서버 2]]");
    assert_eq!(
        body(&c, 3),
        "[[서버 2]][[다른]] [[서버 2|x]] [[SERVER]] [[서버 2]]"
    );
    assert_eq!(result.note.links.len(), 2);
    assert!(result
        .note
        .links
        .iter()
        .all(|l| l.title == "서버 2" && l.state == LinkState::Found));
    let links = read_note(&c, 3).unwrap().unwrap().links;
    for link in links.iter().filter(|l| l.title != "SERVER") {
        assert_eq!(link.state, LinkState::Found);
    }
}

// TC-LINK-12: 다른 메모의 수정 시각, 목록 순서, 잠긴 값은 그대로다.
#[test]
fn keeps_other_notes_times_order_and_secrets() {
    let mut c = db::open_in_memory_for_test();
    let mark = "\u{10ff00}\u{10ff11}\u{10ff0f}";
    add(&c, 1, "대상", "", 1);
    add(&c, 2, "a", &format!("{mark} [[대상]] {mark}"), 20);
    add(&c, 3, "b", "[[대상]]", 30);
    c.execute(
        "INSERT INTO secret(id,note_id,nonce,ciphertext,created_at) VALUES(1,2,?1,?2,1)",
        rusqlite::params![vec![1u8; 24], vec![2u8; 32]],
    )
    .unwrap();
    let before = secrets(&c);
    let order = |c: &Connection| -> Vec<i64> {
        db::notes::list_uncategorized(c)
            .unwrap()
            .iter()
            .map(|n| n.id)
            .filter(|id| *id != 1)
            .collect()
    };
    let order_before = order(&c);
    let result = save(&mut c, 1, "새 대상", "", vec![]).unwrap();
    assert_eq!(result.link_change, LinkChange::Changed { count: 2 });
    assert_eq!(row(&c, 2).2, 20);
    assert_eq!(row(&c, 3).2, 30);
    assert_eq!(order(&c), order_before);
    assert_eq!(secrets(&c), before);
    assert_eq!(body(&c, 2), format!("{mark} [[새 대상]] {mark}"));
    assert_links(&c, 2, &["새 대상"]);
    assert_links(&c, 3, &["새 대상"]);
}

// TC-LINK-13: 다른 메모를 이미 바꾼 뒤에 1MB를 넘는 메모가 나오면 모두 되돌린다.
#[test]
fn rolls_back_everything_when_a_note_grows_too_large() {
    let mut c = db::open_in_memory_for_test();
    install_key(&c);
    add(&c, 1, "옛", "", 1);
    let old_value = vec![NewSecret {
        temp_id: 1,
        value: "가상 값".into(),
    }];
    let temp = "\u{10ff01}\u{10ff11}\u{10ff0f}";
    save(&mut c, 1, "옛", &format!("[[옛]] {temp}"), old_value).unwrap();
    add(&c, 2, "앞 정상", "[[옛]] 검색단어", 10);
    let big = format!("[[옛]]{}", "a".repeat(1_048_576 - "[[옛]]".len()));
    add(&c, 3, "큰 메모", &big, 20);
    add(&c, 4, "뒤 정상", "[[옛]] 검색단어", 30);
    let before: Vec<_> = (1..=4).map(|id| row(&c, id)).collect();
    let secrets_before = secrets(&c);

    let stored = body(&c, 1);
    let edited = format!("{stored} 수정 {temp}");
    let new_value = vec![NewSecret {
        temp_id: 1,
        value: "새 가상 값".into(),
    }];
    let error = save(&mut c, 1, "아주 긴 새 제목", &edited, new_value).unwrap_err();
    assert_eq!(
        serde_json::to_value(error).unwrap(),
        serde_json::json!({
            "code": "VALIDATION",
            "message": "링크를 바꾸면 1MB를 넘는 메모가 있어 저장하지 않았습니다. 제목을 줄여 주세요",
            "field": "title"
        })
    );
    let after: Vec<_> = (1..=4).map(|id| row(&c, id)).collect();
    assert_eq!(after, before);
    assert_eq!(secrets(&c), secrets_before);
    assert_eq!(search_ids(&c, "검색단어"), vec![2, 4]);
    assert_eq!(search_ids(&c, "아주 긴 새 제목"), Vec::<i64>::new());
    assert_eq!(search_ids(&c, "[[옛"), vec![1, 2, 3, 4]);
}

// TC-LINK-13: 저장 중인 본문이 링크를 바꿔서 넘치면 본문 길이 오류다.
#[test]
fn edited_body_keeps_the_body_length_error() {
    let mut c = db::open_in_memory_for_test();
    add(&c, 1, "옛", "", 1);
    let big = format!("[[옛]]{}", "a".repeat(1_048_576 - "[[옛]]".len()));
    let error = save(&mut c, 1, "더 긴 제목", &big, vec![]).unwrap_err();
    let value = serde_json::to_value(error).unwrap();
    assert_eq!(value["field"], "body");
    assert_eq!(value["message"], crate::error::BODY_TOO_LONG);
    assert_eq!(row(&c, 1).0, "옛");
}

// TC-LINK-14: 옛 제목의 메모가 또 있으면 링크를 그대로 둔다.
#[test]
fn keeps_links_when_the_old_title_is_shared() {
    let mut c = db::open_in_memory_for_test();
    add(&c, 1, "같은", "", 1);
    add(&c, 2, "같은", "", 1);
    add(&c, 3, "a", "[[같은]]", 1);
    let result = save(&mut c, 1, "새", "", vec![]).unwrap();
    assert_eq!(result.link_change, LinkChange::DuplicateTitle);
    assert_eq!(body(&c, 3), "[[같은]]");
    // 둘 다 해당하면 duplicateTitle이다.
    add(&c, 4, "같은", "", 1);
    let result = save(&mut c, 2, "`x`", "", vec![]).unwrap();
    assert_eq!(result.link_change, LinkChange::DuplicateTitle);
}

// TC-LINK-14: 같은 제목이 휴지통에만 더 있으면 바꾼다.
#[test]
fn trashed_namesake_does_not_block_renaming() {
    let mut c = db::open_in_memory_for_test();
    add(&c, 1, "같은", "", 1);
    add(&c, 2, "같은", "", 1);
    trash(&c, 2);
    add(&c, 3, "a", "[[같은]]", 1);
    let result = save(&mut c, 1, "새", "", vec![]).unwrap();
    assert_eq!(result.link_change, LinkChange::Changed { count: 1 });
    assert_links(&c, 3, &["새"]);
}

// TC-LINK-14: 적을 수 없는 새 제목이면 링크를 그대로 두고, 링크가 없으면 none이다.
#[test]
fn keeps_links_for_unlinkable_titles() {
    let mut c = db::open_in_memory_for_test();
    add(&c, 1, "옛", "", 1);
    add(&c, 2, "a", "[[옛]]", 1);
    add(&c, 3, "혼자", "", 1);
    add(&c, 4, "혼자", "", 1);
    let result = save(&mut c, 1, "Map<String>", "[[옛]]", vec![]).unwrap();
    assert_eq!(result.link_change, LinkChange::UnlinkableTitle);
    assert_eq!(result.note.body, "[[옛]]");
    assert_eq!(body(&c, 2), "[[옛]]");
    for title in ["`x`", "새 혼자"] {
        let result = save(&mut c, 3, title, "", vec![]).unwrap();
        assert_eq!(result.link_change, LinkChange::None, "{title}");
    }
}

// TC-LINK-14: 대소문자와 앞뒤 공백만 바꾸면 링크 처리를 하지 않는다.
#[test]
fn case_only_change_keeps_links() {
    let mut c = db::open_in_memory_for_test();
    add(&c, 1, "server", "[[server]]", 1);
    add(&c, 2, "a", "[[server]]", 1);
    let result = save(&mut c, 1, " Server ", "[[server]]", vec![]).unwrap();
    assert_eq!(result.link_change, LinkChange::None);
    assert_eq!(result.note.title, "Server");
    assert_eq!(body(&c, 1), "[[server]]");
    assert_eq!(body(&c, 2), "[[server]]");
}

// TC-LINK-14: 새 제목이 이미 있는 다른 메모와 같아지면 바꾸되 여러 개가 된다.
#[test]
fn renaming_onto_an_existing_title() {
    let mut c = db::open_in_memory_for_test();
    add(&c, 1, "옛", "", 1);
    add(&c, 2, "있음", "", 1);
    add(&c, 3, "a", "[[옛]] [[있음]]", 1);
    let result = save(&mut c, 1, "있음", "", vec![]).unwrap();
    assert_eq!(result.link_change, LinkChange::Changed { count: 1 });
    assert_eq!(body(&c, 3), "[[있음]] [[있음]]");
    let links = read_note(&c, 3).unwrap().unwrap().links;
    assert!(links.iter().all(|l| l.state == LinkState::Many));
}

// TC-LINK-15: 자기 링크와 휴지통 메모의 링크도 바뀌고 count에 자기 자신은 빠진다.
#[test]
fn renames_self_and_trashed_links() {
    let mut c = db::open_in_memory_for_test();
    add(&c, 1, "옛", "", 1);
    add(&c, 2, "a", "[[옛]]", 1);
    trash(&c, 2);
    let result = save(&mut c, 1, "새", "[[옛|나]]", vec![]).unwrap();
    assert_eq!(result.link_change, LinkChange::Changed { count: 1 });
    assert_eq!(result.note.body, "[[새|나]]");
    assert_eq!(body(&c, 2), "[[새]]");
    assert_eq!(row(&c, 2).2, 1);
    assert_links(&c, 2, &["새"]);
    // 가리키는 메모에는 여전히 휴지통이 나오지 않는다.
    assert!(note_links::list_backlinks(&c, 1).unwrap().is_empty());

    add(&c, 3, "혼자", "", 1);
    let result = save(&mut c, 3, "둘", "[[혼자]]", vec![]).unwrap();
    assert_eq!(result.link_change, LinkChange::None);
    assert_eq!(result.note.body, "[[둘]]");
}

// TC-LINK-15: 임시 표시가 있는 본문에서 제목을 바꾸면 표시와 새 값이 정상 저장된다.
#[test]
fn renames_a_body_with_temporary_marks() {
    let mut c = db::open_in_memory_for_test();
    install_key(&c);
    add(&c, 1, "옛", "", 1);
    let temp = "\u{10ff01}\u{10ff11}\u{10ff0f}";
    let values = vec![NewSecret {
        temp_id: 1,
        value: "가상 값".into(),
    }];
    let result = save(&mut c, 1, "새", &format!("[[옛]] {temp} [[옛]]"), values).unwrap();
    assert_eq!(
        result.note.body,
        "[[새]] \u{10ff00}\u{10ff11}\u{10ff0f} [[새]]"
    );
    assert_eq!(secrets(&c).len(), 1);
}

// TC-LINK-16: 새 제목의 `|`는 표 안에서 `\|`로 적히고 다시 읽으면 이어진다.
#[test]
fn escapes_pipes_inside_tables() {
    let mut c = db::open_in_memory_for_test();
    add(&c, 1, "옛", "", 1);
    add(
        &c,
        2,
        "a",
        "| t | u |\n| - | - |\n| [[옛]] | [[옛\\|보임]] |\n\n[[옛]] [[옛|보임]]",
        1,
    );
    save(&mut c, 1, "A | B", "", vec![]).unwrap();
    assert_eq!(
        body(&c, 2),
        "| t | u |\n| - | - |\n| [[A \\| B]] | [[A \\| B\\|보임]] |\n\n[[A | B]] [[A | B|보임]]"
    );
    assert_links(&c, 2, &["A | B"; 4]);

    // 다시 바꿔도 구분자와 보일 글자는 그대로다.
    save(&mut c, 1, "끝", "", vec![]).unwrap();
    assert_eq!(
        body(&c, 2),
        "| t | u |\n| - | - |\n| [[끝]] | [[끝\\|보임]] |\n\n[[끝]] [[끝|보임]]"
    );
}
