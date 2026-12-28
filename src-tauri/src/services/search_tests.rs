use crate::{
    db::{self, search},
    models::{SearchInput, UpdateNoteInput},
    services::{notes, search as service},
};

fn add(conn: &rusqlite::Connection, title: &str, body: &str, time: i64) -> i64 {
    conn.execute(
        "INSERT INTO note(title,body,created_at,updated_at) VALUES(?1,?2,1,?3)",
        rusqlite::params![title, body, time],
    )
    .unwrap();
    conn.last_insert_rowid()
}

fn find(conn: &rusqlite::Connection, query: &str) -> crate::models::SearchResult {
    service::search_notes(
        conn,
        SearchInput {
            query: query.into(),
        },
    )
    .unwrap()
}

// TC-SRCH-03 한글, 영문과 기호를 포함하는 메모만 두 방식이 똑같이 찾는다.
#[test]
fn both_search_methods_match_expected_ids() {
    let conn = db::open_in_memory_for_test();
    add(&conn, "제목", "api 재시작 100% a_b a\\b a\"b", 1);
    add(&conn, "제목", "API 재시작", 1);
    add(&conn, "제목 전용단어", "다른 본문", 1);
    add(&conn, "제목", "100원 aXb 다른 메모", 1);
    for (query, expected) in [
        ("api", vec![2, 1]),
        ("재시작", vec![2, 1]),
        ("전용단어", vec![3]),
        ("100%", vec![1]),
        ("a_b", vec![1]),
        ("a\\b", vec![1]),
        ("a\"b", vec![1]),
    ] {
        let like: Vec<_> = search::search_like(&conn, query)
            .unwrap()
            .into_iter()
            .map(|r| r.note.id)
            .collect();
        let fts: Vec<_> = search::search_fts(&conn, query)
            .unwrap()
            .into_iter()
            .map(|r| r.note.id)
            .collect();
        assert_eq!(like, expected);
        assert_eq!(fts, expected);
    }
}

// TC-SRCH-01, 02 본문 부분 문자열과 영문 대소문자를 무시하여 찾는다.
#[test]
fn body_and_case() {
    let conn = db::open_in_memory_for_test();
    for body in [
        "api 호출",
        "JAVA_HOME 설정",
        "mvn 실행",
        "서버 관리",
        "재시작 절차",
        "API 추가",
    ] {
        add(&conn, "제목", body, 1);
    }
    for (q, expected) in [
        ("api", vec![6, 1]),
        ("JAVA_HOME", vec![2]),
        ("java_home", vec![2]),
        ("mvn", vec![3]),
        ("MVN", vec![3]),
        ("서버", vec![4]),
        ("재시작", vec![5]),
    ] {
        assert_eq!(
            find(&conn, q)
                .items
                .iter()
                .map(|item| item.note.id)
                .collect::<Vec<_>>(),
            expected
        );
    }
}

// TC-SRCH-04, 05 LIKE 와일드카드와 FTS 연산자는 글자 그대로 찾는다.
#[test]
fn special_characters_are_literal() {
    let conn = db::open_in_memory_for_test();
    add(
        &conn,
        "대상",
        "100% a_b 역\\슬래시 \"별\" a*b AND a-b (abc",
        1,
    );
    add(&conn, "비대상", "100원 aXb 역슬래시 별 ab a b abc", 1);
    for q in ["%", "_", "\\", "\"별\"", "a*b", "AND", "a-b", "(abc"] {
        assert_eq!(
            find(&conn, q)
                .items
                .iter()
                .map(|i| i.note.id)
                .collect::<Vec<_>>(),
            vec![1],
            "{q}"
        );
    }
}

// TC-SRCH-06 제목 일치가 앞서고 같은 시각이면 ID가 큰 순이다.
#[test]
fn ordering_and_title_precedence() {
    let conn = db::open_in_memory_for_test();
    add(&conn, "검색어", "검색어", 3);
    add(&conn, "검색어", "", 2);
    add(&conn, "검색어", "", 2);
    add(&conn, "다른 제목", "검색어", 3);
    add(&conn, "다른 제목", "검색어", 2);
    add(&conn, "다른 제목", "검색어", 2);
    for query in ["검색", "검색어"] {
        let result = find(&conn, query);
        assert_eq!(
            result.items.iter().map(|i| i.note.id).collect::<Vec<_>>(),
            vec![1, 3, 2, 4, 6, 5]
        );
        assert_eq!(result.items[0].match_in, "title");
        assert!(result.items[0].snippet.is_none());
    }
}

// TC-SRCH-07 두 검색 방식 모두 101개째를 감지하고 100개만 반환한다.
#[test]
fn truncation_for_both_methods() {
    let conn = db::open_in_memory_for_test();
    for _ in 0..100 {
        add(&conn, "제목", "가나다", 1);
    }
    for q in ["가", "가나다"] {
        let r = find(&conn, q);
        assert_eq!(r.items.len(), 100);
        assert!(!r.truncated);
    }
    add(&conn, "제목", "가나다", 1);
    for q in ["가", "가나다"] {
        let r = find(&conn, q);
        assert_eq!(r.items.len(), 100);
        assert!(r.truncated);
    }
}

// TC-SRCH-08 휴지통과 복원, 수정이 두 검색 방식에 반영된다.
#[test]
fn trash_restore_and_index_updates() {
    let mut conn = db::open_in_memory_for_test();
    let id = add(&conn, "제목", "옛단어", 1);
    notes::trash_note(&mut conn, id, 2).unwrap();
    for q in ["옛", "옛단어"] {
        assert!(find(&conn, q).items.is_empty());
    }
    notes::restore_note(&mut conn, id).unwrap();
    for q in ["옛", "옛단어"] {
        assert_eq!(find(&conn, q).items.len(), 1);
    }
    notes::update_note(
        &mut conn,
        UpdateNoteInput {
            id,
            title: "제목".into(),
            body: "새단어".into(),
            new_secrets: vec![],
        },
        3,
    )
    .unwrap();
    for q in ["옛", "옛단어"] {
        assert!(find(&conn, q).items.is_empty());
    }
    for q in ["새", "새단어"] {
        assert_eq!(find(&conn, q).items.len(), 1);
    }
}

// TC-SRCH-09 글자 경계와 줄바꿈, 본문 양끝 및 40자 제한을 지킨다.
#[test]
fn snippet_boundaries() {
    let conn = db::open_in_memory_for_test();
    let body = format!("İ{}😀한ABC글{}\r\n끝\n줄", "앞".repeat(41), "뒤".repeat(41));
    add(&conn, "제목", &body, 1);
    let r = find(&conn, "abc");
    let s = r.items[0].snippet.as_ref().unwrap();
    assert_eq!(s.before, format!("{}😀한", "앞".repeat(38)));
    assert_eq!(s.matched, "ABC");
    assert_eq!(s.after, format!("글{}", "뒤".repeat(39)));
    let s = find(&conn, "İ").items[0].snippet.clone().unwrap();
    assert_eq!(s.before, "");
    let s = find(&conn, "줄").items[0].snippet.clone().unwrap();
    assert_eq!(s.after, "");
    assert!(s.before.ends_with(" 끝 "));
    let conn = db::open_in_memory_for_test();
    add(
        &conn,
        "제목",
        &format!("{}abc{}", "가".repeat(40), "나".repeat(40)),
        1,
    );
    let s = find(&conn, "abc").items[0].snippet.clone().unwrap();
    assert_eq!(s.before, "가".repeat(40));
    assert_eq!(s.after, "나".repeat(40));
    let s = super::make_snippet(&format!("{}abc{}", "가".repeat(41), "나".repeat(41)), "abc");
    assert_eq!(s.before, "가".repeat(40));
    assert_eq!(s.after, "나".repeat(40));
    let s = super::make_snippet("İİabc", "abc");
    assert_eq!(s.before, "İİ");
    let s = super::make_snippet("앞\r\n중간ABC뒤\r\n끝", "abc");
    assert_eq!(s.before, "앞 중간");
    assert_eq!(s.after, "뒤 끝");
    let s = super::make_snippet("앞\n중간ABC뒤\n끝", "abc");
    assert_eq!(s.before, "앞 중간");
    assert_eq!(s.after, "뒤 끝");
}

// TC-SRCH-10 색인만 대소문자를 무시한 경우에도 안전한 대체 스니펫을 준다.
#[test]
fn unicode_case_fallback() {
    let conn = db::open_in_memory_for_test();
    add(&conn, "제목", "CAFÉ", 1);
    let s = find(&conn, "café").items[0].snippet.clone().unwrap();
    assert_eq!(s.before, "CAFÉ");
    assert_eq!(s.matched, "");
    assert_eq!(s.after, "");
    let body = format!("CAFÉ\r\n{}\n끝", "가".repeat(90));
    let conn = db::open_in_memory_for_test();
    add(&conn, "제목", &body, 1);
    let s = find(&conn, "café").items[0].snippet.clone().unwrap();
    assert_eq!(s.before, format!("CAFÉ {}", "가".repeat(75)));
    assert_eq!(s.matched, "");
    assert_eq!(s.after, "");
}

// 빈 입력, 공백 정리와 연속 검색 및 JSON 필드 계약을 확인한다.
#[test]
fn input_and_json_contract() {
    let conn = db::open_in_memory_for_test();
    add(&conn, "빈 제목", "", 1);
    add(&conn, "제목", "api start", 1);
    add(&conn, "제목", "api x start", 1);
    for q in ["", "   "] {
        let r = find(&conn, q);
        assert!(r.items.is_empty());
        assert!(!r.truncated);
    }
    assert_eq!(find(&conn, " api start ").items.len(), 1);
    let v = serde_json::to_value(find(&conn, "빈 제목")).unwrap();
    assert_eq!(v["items"][0]["matchIn"], "title");
    assert!(v["items"][0]["snippet"].is_null());
    let v = serde_json::to_value(find(&conn, "api start")).unwrap();
    assert_eq!(v["items"][0]["matchIn"], "body");
    assert_eq!(v["items"][0]["snippet"]["match"], "api start");
}
