use super::notes::summary;
use crate::models::NoteSummary;
use rusqlite::{params, Connection};

/// 검색 결과의 요약과 본문, 제목 일치 여부다.
pub struct SearchRow {
    pub note: NoteSummary,
    pub body: String,
    pub in_title: bool,
}

// 두 조회가 같은 열 순서로 메모를 변환한다.
fn row_to_search(row: &rusqlite::Row<'_>) -> rusqlite::Result<SearchRow> {
    Ok(SearchRow {
        note: summary(row)?,
        body: row.get(5)?,
        in_title: row.get(6)?,
    })
}

/// 짧은 검색어는 trigram 색인이 찾지 못하므로 LIKE로 찾는다.
pub fn search_like(conn: &Connection, query: &str) -> rusqlite::Result<Vec<SearchRow>> {
    // 와일드카드와 이스케이프 문자를 실제 글자로 찾는다.
    let escaped = query
        .replace('\\', "\\\\")
        .replace('%', "\\%")
        .replace('_', "\\_");
    let pattern = format!("%{escaped}%");
    let mut stmt = conn.prepare(r"SELECT n.id,n.title,n.updated_at,n.deleted_at,n.favorited_at IS NOT NULL,n.body,instr(lower(n.title),lower(?2)) > 0 AS in_title FROM note n WHERE n.deleted_at IS NULL AND (n.title LIKE ?1 ESCAPE '\' OR n.body LIKE ?1 ESCAPE '\') ORDER BY in_title DESC,n.updated_at DESC,n.id DESC LIMIT 101")?;
    let rows = stmt.query_map(params![pattern, query], row_to_search)?;
    rows.collect()
}

/// 세 글자 이상은 trigram 색인에서 연속된 문자열을 찾는다.
pub fn search_fts(conn: &Connection, query: &str) -> rusqlite::Result<Vec<SearchRow>> {
    // 따옴표를 이스케이프하고 전체를 감싸 FTS 연산자가 아닌 문자열로 처리한다.
    let phrase = format!("\"{}\"", query.replace('"', "\"\""));
    let mut stmt = conn.prepare("SELECT n.id,n.title,n.updated_at,n.deleted_at,n.favorited_at IS NOT NULL,n.body,instr(lower(n.title),lower(?2)) > 0 AS in_title FROM note_fts f JOIN note n ON n.id=f.rowid WHERE note_fts MATCH ?1 AND n.deleted_at IS NULL ORDER BY in_title DESC,n.updated_at DESC,n.id DESC LIMIT 101")?;
    let rows = stmt.query_map(params![phrase, query], row_to_search)?;
    rows.collect()
}
