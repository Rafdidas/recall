use super::*;
use crate::{db, models::LinkState};
use rusqlite::Connection;
use std::time::Instant;

// 찾은 링크를 원문 글자로 보여 주면 비교하기 쉽다.
fn found(body: &str) -> Vec<&str> {
    find_links(body)
        .iter()
        .map(|l| &body[l.start..l.end])
        .collect()
}

fn inners(body: &str) -> Vec<String> {
    find_links(body).into_iter().map(|l| l.inner).collect()
}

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

fn secret_mark() -> String {
    "\u{10ff00}\u{10ff11}\u{10ff0f}".to_string()
}

// TC-LINK-01: 08 · 2.1 표의 예시와 여러 Markdown 자리의 링크를 표대로 찾는다.
#[test]
fn finds_links_by_the_table() {
    for (body, expected) in [
        ("[[[운영] 서버]]", "[운영] 서버"),
        ("[[서버 [운영]]]", "서버 [운영]"),
        ("[[A [[B]]", "B"),
        ("([[A]])", "A"),
        ("> [[인용]]", "인용"),
        ("- [[목록]]", "목록"),
        ("- [ ] [[할 일]]", "할 일"),
        ("## [[제목 줄]]", "제목 줄"),
        ("**[[굵게]]** ~~[[x]]~~", "굵게"),
        ("각주[^1]\n\n[^1]: 설명 [[각주]]", "각주"),
    ] {
        assert_eq!(inners(body)[0], expected, "{body}");
    }
    assert_eq!(found("[[A]][[B]]"), vec!["[[A]]", "[[B]]"]);
    assert_eq!(found("[[[[A]]]]"), vec!["[[[[A]]]]"]);
    assert_eq!(found("[[[운영] 서버]]"), vec!["[[[운영] 서버]]"]);

    let table = "| 이름 | 값 |\n| --- | --- |\n| [[A\\|보임]] | b |\n\n[[B]]";
    let links = find_links(table);
    assert_eq!(links[0].inner, "A\\|보임");
    assert!(links[0].in_table);
    assert!(!links[1].in_table);

    for body in [
        "[[]]",
        "[[줄\n바꿈]]",
        "[[A]",
        "[A]]",
        "\\[[글자]]",
        "\\\\\\[[글자]]",
        "https://a.com/[[x]]",
        "HTTP://a.com/[[x]]",
        "Www.a.com/?q=[[x]]",
        "http://a.com/[[x]]/[[y]]",
    ] {
        assert!(find_links(body).is_empty(), "{body}");
    }
    assert_eq!(found("\\\\[[글자]]"), vec!["[[글자]]"]);
    assert_eq!(found("https://a.com [[x]]"), vec!["[[x]]"]);
    assert_eq!(found("https://a.com\u{3000}[[x]]"), vec!["[[x]]"]);
}

// TC-LINK-02: 코드, HTML, 웹 링크, 이미지와 겹치면 링크가 아니다.
#[test]
fn skips_code_html_links_and_images() {
    for body in [
        "```\n[[x]]\n```",
        "~~~sh\nif [[ -f a ]]; then\n~~~",
        "    [[x]]",
        "`[[ -f a ]]`",
        "``a ` [[x]]``",
        "<div>\n[[x]]\n</div>",
        "<span title=\"[[x]]\">a</span>",
        "<!-- [[x]] -->",
        "[[제목]](https://a.com)",
        "[보임 [[x]]](https://a.com)",
        "![[[x]]](a.png)",
        "[a](https://a.com \"[[x]]\")",
        "[ref]: https://a.com \"[[x]]\"",
        "[[`x`]]",
        "> ```\n> [[x]]\n> ```",
        "| a |\n| - |\n| `[[x]]` |",
    ] {
        assert!(find_links(body).is_empty(), "{body}");
    }
    assert_eq!(found("`a` [[x]] <br> [b](c)"), vec!["[[x]]"]);
    assert_eq!(found("```\n[[x]]\n```\n[[y]]"), vec!["[[y]]"]);
}

// TC-LINK-03: 잠긴 값의 자리 표시가 든 것은 링크가 아니다.
#[test]
fn skips_secret_marks() {
    let mark = secret_mark();
    assert!(find_links(&format!("[[a{mark}]]")).is_empty());
    assert!(find_links("[[\u{10ff01}\u{10ff11}\u{10ff0f}]]").is_empty());
    assert_eq!(found(&format!("{mark} [[a]]")), vec!["[[a]]"]);
}

// TC-LINK-04: 200자까지만 링크이고 빈 것, 공백뿐인 것, 줄이 바뀐 것은 아니다.
#[test]
fn limits_inner_length() {
    let ok = "가".repeat(200);
    assert_eq!(inners(&format!("[[{ok}]]")), vec![ok.clone()]);
    assert!(find_links(&format!("[[{ok}나]]")).is_empty());
    let emoji = "😀".repeat(200);
    assert_eq!(find_links(&format!("[[{emoji}]]")).len(), 1);
    for body in ["[[]]", "[[   ]]", "[[\u{3000}]]", "[[a\nb]]", "[[a\r\nb]]"] {
        assert!(find_links(body).is_empty(), "{body:?}");
    }
}

// TC-LINK-04: 200자 제한은 제목 부분에만 있고 첫 `|` 앞이 비면 링크가 아니다.
#[test]
fn limits_only_the_title_part() {
    let ok = "가".repeat(200);
    let label = "나".repeat(300);
    for body in [
        format!("[[{ok}]]"),
        format!("[[{ok}|{label}]]"),
        format!("[[  {ok}  |x]]"),
        format!("[[{ok}\\|{label}]]"),
    ] {
        assert_eq!(find_links(&body).len(), 1, "{body}");
    }
    for body in [
        format!("[[{ok}나]]"),
        format!("[[{ok}나|x]]"),
        "[[|x]]".to_string(),
        "[[ |x]]".to_string(),
        "[[\\|x]]".to_string(),
    ] {
        assert!(find_links(&body).is_empty(), "{body}");
    }
    assert!(can_link(&ok));
    assert!(!can_link(&format!("{ok}나")));
    assert!(!can_link("|x"));

    let c = db::open_in_memory_for_test();
    add(&c, 1, &ok, "", 1);
    let link = links_of(&c, &format!("[[{ok}|{label}]]"))
        .unwrap()
        .remove(0);
    assert_eq!(link.title, ok);
    assert_eq!(link.label, label);
}

// TC-LINK-07: 200자를 넘는 제목 후보는 만들지 않는다.
#[test]
fn makes_only_short_title_candidates() {
    let inner = format!("  a{}", "|".repeat(1000));
    let candidates = title_candidates(&inner);
    assert_eq!(candidates.len(), 200);
    assert_eq!(candidates[0].title.chars().count(), 200);
    assert_eq!(candidates[199].title, "a");
    assert_eq!(candidates[199].end, 3);
    assert_eq!(candidates[199].label_start, Some(4));
}

// TC-LINK-01: 링크가 닫히면 그 안의 웹 주소는 잊고, 링크 밖의 주소는 이어진 것을 모두 막는다.
#[test]
fn forgets_addresses_inside_a_link() {
    assert_eq!(found("[[www.a]][[B]]"), vec!["[[www.a]]", "[[B]]"]);
    assert!(find_links("https://a.com/[[x]][[y]]").is_empty());
}

// TC-LINK-05: 화면에 보내는 위치는 UTF-16 단위다.
#[test]
fn sends_utf16_positions() {
    let c = db::open_in_memory_for_test();
    let body = "가 😀[[나😀]] 다 [[b|보임]]";
    let links = links_of(&c, body).unwrap();
    let units: Vec<u16> = body.encode_utf16().collect();
    let cut = |l: &NoteLink| String::from_utf16(&units[l.start..l.end]).unwrap();
    assert_eq!(links[0].start, 4);
    assert_eq!(cut(&links[0]), "[[나😀]]");
    assert_eq!(cut(&links[1]), "[[b|보임]]");
    assert_eq!(links[1].target, "b|보임");
    assert_eq!(links[1].title, "b");
    assert_eq!(links[1].label, "보임");
}

// TC-LINK-06: 앞뒤 공백과 영문 대소문자만 다르면 이어지고 일부만 같으면 이어지지 않는다.
#[test]
fn compares_titles_ignoring_case_and_spaces() {
    let c = db::open_in_memory_for_test();
    add(&c, 1, "Server 운영", "", 1);
    let links = links_of(&c, "[[  server 운영 ]] [[Server]] [[Server 운영2]]").unwrap();
    assert_eq!(links[0].state, LinkState::Found);
    assert_eq!(links[0].label, "server 운영");
    assert_eq!(links[1].state, LinkState::Missing);
    assert_eq!(links[2].state, LinkState::Missing);
}

// TC-LINK-07: `|`가 든 제목은 긴 후보부터 찾고, 표 안의 `\|`도 읽는다.
#[test]
fn resolves_titles_with_pipes() {
    let c = db::open_in_memory_for_test();
    let link = |c: &Connection, body: &str| links_of(c, body).unwrap().remove(0);
    let missing = link(&c, "[[A | B]]");
    assert_eq!((missing.title.as_str(), missing.label.as_str()), ("A", "B"));
    add(&c, 1, "A", "", 1);
    assert_eq!(link(&c, "[[A|B|C]]").label, "B|C");
    add(&c, 2, "A|B", "", 1);
    let two = link(&c, "[[A|B|C]]");
    assert_eq!((two.title.as_str(), two.label.as_str()), ("A|B", "C"));
    add(&c, 3, "A | B", "", 1);
    for body in ["[[A | B]]", "| t |\n| - |\n| [[A \\| B]] |"] {
        let found = link(&c, body);
        assert_eq!(found.title, "A | B", "{body}");
        assert_eq!(found.label, "A | B");
        assert_eq!(found.state, LinkState::Found);
    }
    let escaped = link(&c, "| t |\n| - |\n| [[A\\|보임]] |");
    assert_eq!(
        (escaped.title.as_str(), escaped.label.as_str()),
        ("A", "보임")
    );
    assert_eq!(link(&c, "[[A|  ]]").label, "A");
}

// TC-LINK-07: 제목 바꾸기에 쓸 제목 부분의 원문 끝은 구분자 앞이다.
#[test]
fn keeps_the_raw_title_range() {
    let c = db::open_in_memory_for_test();
    let body = "가 [[A\\|보임]] [[B|x]] [[C]]";
    let index = TitleIndex::load(&c).unwrap();
    let parts: Vec<&str> = resolve_links(find_links(body), &index)
        .iter()
        .map(|l| &body[l.raw.start + 2..l.title_end])
        .collect();
    assert_eq!(parts, vec!["A", "B", "C"]);
}

// TC-LINK-08: 하나, 여러 개, 휴지통에만, 없음. 휴지통 밖이 있으면 밖의 것을 쓴다.
#[test]
fn reports_link_states() {
    let c = db::open_in_memory_for_test();
    add(&c, 1, "one", "", 1);
    add(&c, 2, "two", "", 1);
    add(&c, 3, "Two", "", 1);
    add(&c, 4, "gone", "", 1);
    add(&c, 5, "one", "", 1);
    add(&c, 6, "x|y", "", 1);
    add(&c, 7, "x", "", 1);
    for id in [4, 5, 6] {
        trash(&c, id);
    }
    let links = links_of(&c, "[[one]] [[two]] [[gone]] [[none]] [[x|y]]").unwrap();
    let states: Vec<(LinkState, usize)> = links.iter().map(|l| (l.state, l.count)).collect();
    assert_eq!(
        states,
        vec![
            (LinkState::Found, 1),
            (LinkState::Many, 2),
            (LinkState::Trashed, 0),
            (LinkState::Missing, 0),
            (LinkState::Found, 1),
        ]
    );
    // 긴 제목이 휴지통에만 있으면 밖에 있는 짧은 제목이 이긴다.
    assert_eq!(links[4].title, "x");
}

// TC-LINK-08: 누를 때의 해석은 자기 자신과 휴지통을 빼고 최신순으로 알려 준다.
#[test]
fn resolves_a_clicked_link() {
    let c = db::open_in_memory_for_test();
    c.execute_batch("INSERT INTO category(id,name,parent_id,created_at,updated_at) VALUES(1,'상위',NULL,1,1),(2,'하위',1,1,1)").unwrap();
    add(&c, 1, "같은", "", 10);
    add(&c, 2, "같은", "", 30);
    add(&c, 3, "같은", "", 20);
    add(&c, 4, "같은", "", 40);
    trash(&c, 4);
    c.execute("INSERT INTO note_category VALUES(2,2,1)", [])
        .unwrap();
    let result = resolve_note_link(&c, "같은|보임", 1).unwrap();
    assert_eq!(result.title, "같은");
    assert_eq!(
        result.notes.iter().map(|n| n.id).collect::<Vec<_>>(),
        vec![2, 3]
    );
    assert_eq!(result.notes[0].categories[0].names, vec!["상위", "하위"]);
    assert!(result.is_self);
    assert!(result.in_trash);
    let none = resolve_note_link(&c, "없는|글자", 1).unwrap();
    assert_eq!(none.title, "없는");
    assert!(none.notes.is_empty() && !none.is_self && !none.in_trash);
}

// TC-LINK-09: 링크로 적을 수 있는 제목과 없는 제목을 가른다.
#[test]
fn knows_which_titles_can_be_linked() {
    for title in [
        "[운영] 서버",
        "서버 [운영]",
        "A | B",
        "a < b",
        "C# 메모",
        "a*b_c",
        "see http://example.com",
    ] {
        assert!(can_link(title), "{title}");
    }
    for title in [
        "a[[b",
        "a]]b",
        "[[a]]",
        "코드 `x`",
        "하나`",
        "Map<String>",
        "끝\\",
        "a\\|b",
        "[a](b)",
        "a\nb",
        "|x",
    ] {
        assert!(!can_link(title), "{title}");
    }
}

// TC-LINK-10: 공백 없이 긴 1MB 본문도 빨리 끝난다.
#[test]
fn stays_fast_on_long_bodies() {
    const SIZE: usize = 1_048_000;
    let backslashes = format!("{}[[a]]", "\\".repeat(SIZE));
    let pipes = format!("[[a{}]]", "|".repeat(SIZE));
    for (name, body) in [
        ("[[a]] 반복", "[[a]]".repeat(SIZE / 5)),
        ("[[a 반복", "[[a".repeat(SIZE / 3)),
        ("[ 반복", "[".repeat(SIZE)),
        ("\\ 반복", backslashes),
        ("| 반복", pipes),
        ("[[a|b]] 반복", "[[a|b]]".repeat(SIZE / 7)),
    ] {
        let c = db::open_in_memory_for_test();
        add(&c, 1, "a", "", 1);
        add(&c, 2, "a|b", "", 1);
        let start = Instant::now();
        let links = links_of(&c, &body).unwrap();
        let elapsed = start.elapsed();
        println!("{name}: {elapsed:?}, 링크 {}개", links.len());
        assert!(elapsed.as_secs_f64() < 2.0, "{name}: {elapsed:?}");
    }
}

// TC-LINK-17: 휴지통, 자기 자신, 코드 안은 빠지고 한 메모는 한 번, 최신순이다.
#[test]
fn lists_backlinks() {
    let c = db::open_in_memory_for_test();
    add(&c, 1, "대상", "[[대상]]", 100);
    add(&c, 2, "a", "  앞 [[대상]] 뒤 [[대상|또]]  \n[[대상]]", 10);
    add(&c, 3, "b", "`[[대상]]` 대상 [[다른]]", 20);
    add(&c, 4, "c", "[[대상]]", 30);
    add(&c, 5, "d", "첫 줄\r\n- [[ 대상 |이름]] 참고\r\n끝", 30);
    add(&c, 6, "e", "[[대상 2]] 대상", 50);
    trash(&c, 4);
    let result = list_backlinks(&c, 1).unwrap();
    assert_eq!(result.iter().map(|b| b.id).collect::<Vec<_>>(), vec![5, 2]);
    assert_eq!(result[0].line, "- 이름 참고");
    assert_eq!(result[1].line, "앞 대상 뒤 또");
    assert_eq!(result[1].title, "a");

    trash(&c, 1);
    assert!(list_backlinks(&c, 1).unwrap().is_empty());
    let error = serde_json::to_value(list_backlinks(&c, 99).unwrap_err()).unwrap();
    assert_eq!(error["code"], "NOT_FOUND");
    assert_eq!(error["message"], crate::error::NOTE_NOT_FOUND);
}

// TC-LINK-17: 제목에 `|`나 `%`가 있어도 표 안의 `\|`까지 찾는다.
#[test]
fn lists_backlinks_for_special_titles() {
    let c = db::open_in_memory_for_test();
    add(&c, 1, "100% | 정리", "", 1);
    add(&c, 2, "a", "| t |\n| - |\n| [[100% \\| 정리]] |", 2);
    add(&c, 3, "b", "[[1000 | 정리]]", 3);
    let result = list_backlinks(&c, 1).unwrap();
    assert_eq!(result.len(), 1);
    assert_eq!(result[0].line, "| 100% | 정리 |");
}

// TC-LINK-17: 줄은 120자까지이고 링크가 보이며, 잠긴 값은 자르기 전에 가린다.
#[test]
fn shortens_and_masks_backlink_lines() {
    let c = db::open_in_memory_for_test();
    add(&c, 1, "대상", "", 1);
    let mark = secret_mark();
    // 가리기 전에 자르면 자리 표시가 잘려 특수 글자가 남는 위치다.
    let start_cut = format!("{}{mark} [[대상]]", "가".repeat(118));
    let middle = format!("{}[[대상]]{}", "가".repeat(300), "나".repeat(300));
    let end = format!("{}[[대상]]", "가".repeat(300));
    let early = format!("{mark}[[대상]]{}{mark}", "나".repeat(300));
    let long_label = format!("{}[[대상|{}]]뒤", "가".repeat(100), "라".repeat(150));
    for (id, body) in [&start_cut, &middle, &end, &early, &long_label]
        .iter()
        .enumerate()
    {
        add(&c, id as i64 + 2, "a", body, 100 - id as i64);
    }
    let lines: Vec<String> = list_backlinks(&c, 1)
        .unwrap()
        .into_iter()
        .map(|b| b.line)
        .collect();
    assert_eq!(lines.len(), 5);
    for line in &lines {
        assert!(line.chars().count() <= 120, "{line}");
        assert!(
            !line
                .chars()
                .any(|c| ('\u{10ff00}'..='\u{10ff1f}').contains(&c)),
            "{line:?}"
        );
    }
    assert!(lines[0].starts_with('…') && lines[0].ends_with("•••••••• 대상"));
    assert!(lines[1].starts_with('…') && lines[1].ends_with('…'));
    assert!(lines[1].contains("대상"));
    assert_eq!(lines[1].chars().count(), 120);
    assert!(lines[2].ends_with("대상"));
    assert_eq!(lines[2].chars().count(), 120);
    assert!(lines[3].starts_with("••••••••대상"));
    assert!(lines[3].ends_with('…'));
    assert!(lines[4].starts_with("…라"));
}

// TC-LINK-18: 앞부분이 맞는 것 먼저, 20개, 제외 대상, 와일드카드는 글자 그대로다.
#[test]
fn searches_titles() {
    let c = db::open_in_memory_for_test();
    add(&c, 1, "서버 점검", "", 10);
    add(&c, 2, "운영 서버", "", 90);
    add(&c, 3, "서버 목록", "", 20);
    add(&c, 4, "서버 버림", "", 99);
    add(&c, 5, "서버 `x`", "", 99);
    add(&c, 6, "서버 편집 중", "", 99);
    add(&c, 7, "100%", "", 1);
    add(&c, 8, "100x", "", 2);
    add(&c, 9, "a_b", "", 1);
    add(&c, 10, "axb", "", 2);
    trash(&c, 4);
    let ids = |query: &str, exclude| -> Vec<i64> {
        search_titles(&c, query, exclude)
            .unwrap()
            .iter()
            .map(|n| n.id)
            .collect()
    };
    assert_eq!(ids(" 서버 ", Some(6)), vec![3, 1, 2]);
    assert_eq!(ids("%", None), vec![7]);
    assert_eq!(ids("_", None), vec![9]);
    assert_eq!(ids("\\", None), Vec::<i64>::new());
    assert_eq!(ids("A_B", None), vec![9]);
    assert_eq!(ids("", None)[..3], [6, 2, 3]);

    // 쓸 수 없는 제목이 앞에 있어도 20개를 채운다.
    for n in 0..25 {
        add(&c, 100 + n, &format!("묶음 {n}"), "", 100 + n);
        add(&c, 200 + n, &format!("묶음 `{n}`"), "", 500 + n);
    }
    let result = search_titles(&c, "묶음", None).unwrap();
    assert_eq!(result.len(), 20);
    assert_eq!(result[0].id, 124);
    assert_eq!(result[19].id, 105);
    assert_eq!(result[0].updated_at, 124);
}
