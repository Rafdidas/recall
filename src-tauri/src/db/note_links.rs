use rusqlite::{params, Connection};

/// 링크 해석에 필요한 메모 한 건의 ID, 제목, 휴지통 여부다.
pub struct TitleRow {
    pub id: i64,
    pub title: String,
    pub trashed: bool,
}

/// 제목 찾기와 가리키는 메모에 쓰는 행이다.
pub struct FoundTitle {
    pub id: i64,
    pub title: String,
    pub updated_at: i64,
}

/// 가리키는 메모일 수 있어 본문을 직접 읽어 봐야 하는 메모다.
pub struct Candidate {
    pub id: i64,
    pub title: String,
    pub body: String,
}

// LIKE의 와일드카드와 이스케이프 문자를 글자 그대로 찾게 한다.
fn escape_like(text: &str) -> String {
    text.replace('\\', "\\\\")
        .replace('%', "\\%")
        .replace('_', "\\_")
}

/// 링크마다 SQL을 부르지 않도록 모든 제목을 한 번에 읽는다.
pub fn all_titles(conn: &Connection) -> rusqlite::Result<Vec<TitleRow>> {
    let mut stmt = conn.prepare("SELECT id, title, deleted_at IS NOT NULL FROM note")?;
    let rows = stmt.query_map([], |r| {
        Ok(TitleRow {
            id: r.get(0)?,
            title: r.get(1)?,
            trashed: r.get(2)?,
        })
    })?;
    rows.collect()
}

/// 제목에 query가 든 휴지통 밖 메모를 앞부분이 맞는 것, 최신순으로 읽는다.
/// 개수는 서비스가 쓸 수 없는 제목을 거른 뒤에 정하므로 여기서 제한하지 않는다.
pub fn search_titles(
    conn: &Connection,
    query: &str,
    exclude_id: Option<i64>,
) -> rusqlite::Result<Vec<FoundTitle>> {
    let escaped = escape_like(query);
    let prefix = format!("{escaped}%");
    let contains = format!("%{escaped}%");
    let mut stmt = conn.prepare(
        r"SELECT id, title, updated_at FROM note
          WHERE deleted_at IS NULL AND (?3 IS NULL OR id <> ?3) AND title LIKE ?1 ESCAPE '\'
          ORDER BY title LIKE ?2 ESCAPE '\' DESC, updated_at DESC, id DESC",
    )?;
    let rows = stmt.query_map(params![contains, prefix, exclude_id], |r| {
        Ok(FoundTitle {
            id: r.get(0)?,
            title: r.get(1)?,
            updated_at: r.get(2)?,
        })
    })?;
    rows.collect()
}

/// 본문에 `[[`와 제목 글자가 모두 있는 다른 메모(휴지통 제외)를 최신순으로 고른다.
pub fn backlink_candidates(
    conn: &Connection,
    id: i64,
    title_part: &str,
) -> rusqlite::Result<Vec<Candidate>> {
    let pattern = format!("%{}%", escape_like(title_part));
    let mut stmt = conn.prepare(
        r"SELECT id, title, body FROM note
          WHERE deleted_at IS NULL AND id <> ?1 AND body LIKE '%[[%' AND body LIKE ?2 ESCAPE '\'
          ORDER BY updated_at DESC, id DESC",
    )?;
    let rows = stmt.query_map(params![id, pattern], |r| {
        Ok(Candidate {
            id: r.get(0)?,
            title: r.get(1)?,
            body: r.get(2)?,
        })
    })?;
    rows.collect()
}
