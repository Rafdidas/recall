use crate::{
    db,
    error::AppError,
    models::{SearchInput, SearchResult, SearchResultItem, Snippet},
};
use rusqlite::Connection;

const MAX_RESULTS: usize = 100;
const SNIPPET_CONTEXT_CHARS: usize = 40;
const SNIPPET_FALLBACK_CHARS: usize = 80;

/// 검색어 길이에 맞는 조회를 고르고 결과를 최대 100개로 정리한다.
pub fn search_notes(conn: &Connection, input: SearchInput) -> Result<SearchResult, AppError> {
    let query = input.query.trim();
    if query.is_empty() {
        return Ok(SearchResult {
            items: Vec::new(),
            truncated: false,
        });
    }
    // trigram 색인은 세 글자부터 찾을 수 있다.
    let mut rows = if query.chars().count() < 3 {
        db::search::search_like(conn, query)?
    } else {
        db::search::search_fts(conn, query)?
    };
    let truncated = rows.len() > MAX_RESULTS;
    rows.truncate(MAX_RESULTS);
    let items = rows
        .into_iter()
        .map(|row| {
            let snippet = if row.in_title {
                None
            } else {
                Some(make_snippet(&super::secrets::mask(&row.body), query))
            };
            SearchResultItem {
                note: row.note,
                match_in: if row.in_title { "title" } else { "body" }.into(),
                snippet,
            }
        })
        .collect();
    Ok(SearchResult { items, truncated })
}

// 원문의 문자 경계에서 비교해 소문자 변환으로 바뀐 바이트 위치를 사용하지 않는다.
fn make_snippet(body: &str, query: &str) -> Snippet {
    let position = body.char_indices().find_map(|(i, _)| {
        let end = i.checked_add(query.len())?;
        body.get(i..end)
            .filter(|part| part.eq_ignore_ascii_case(query))
            .map(|_| (i, end))
    });
    // CRLF는 한 칸으로 바꾼 다음 글자 단위로 앞뒤 길이를 제한한다.
    let normalize = |s: &str| s.replace("\r\n", " ").replace(['\r', '\n'], " ");
    if let Some((start, end)) = position {
        let before = normalize(body.get(..start).unwrap_or_default());
        let after = normalize(body.get(end..).unwrap_or_default());
        let before: String = before
            .chars()
            .rev()
            .take(SNIPPET_CONTEXT_CHARS)
            .collect::<Vec<_>>()
            .into_iter()
            .rev()
            .collect();
        Snippet {
            before,
            matched: normalize(body.get(start..end).unwrap_or_default()),
            after: after.chars().take(SNIPPET_CONTEXT_CHARS).collect(),
        }
    } else {
        Snippet {
            before: normalize(body)
                .chars()
                .take(SNIPPET_FALLBACK_CHARS)
                .collect(),
            matched: String::new(),
            after: String::new(),
        }
    }
}

#[cfg(test)]
#[path = "search_tests.rs"]
mod search_tests;
