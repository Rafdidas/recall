use crate::models::Category;
use rusqlite::Connection;

/// 전체 분류를 읽어 서비스가 부모 경로를 조립할 수 있게 한다.
pub fn list_all(conn: &Connection) -> rusqlite::Result<Vec<Category>> {
    let mut stmt = conn.prepare("SELECT id, name, parent_id FROM category")?;
    let rows = stmt.query_map([], |r| {
        Ok(Category {
            id: r.get(0)?,
            name: r.get(1)?,
            parent_id: r.get(2)?,
        })
    })?;
    rows.collect()
}

/// 분류가 삭제되었는지 확인할 수 있도록 존재 여부를 조회한다.
pub fn exists(conn: &Connection, id: i64) -> rusqlite::Result<bool> {
    conn.query_row(
        "SELECT EXISTS(SELECT 1 FROM category WHERE id = ?1)",
        [id],
        |r| r.get(0),
    )
}

/// 분류를 추가한다.
pub fn insert(
    conn: &Connection,
    name: &str,
    parent: Option<i64>,
    now: i64,
) -> rusqlite::Result<i64> {
    conn.execute(
        "INSERT INTO category(name,parent_id,created_at,updated_at) VALUES(?1,?2,?3,?3)",
        rusqlite::params![name, parent, now],
    )?;
    Ok(conn.last_insert_rowid())
}

/// 이름과 위치를 갱신한다.
pub fn update(
    conn: &Connection,
    id: i64,
    name: &str,
    parent: Option<i64>,
    now: i64,
) -> rusqlite::Result<()> {
    conn.execute(
        "UPDATE category SET name=?1,parent_id=?2,updated_at=max(?3,created_at) WHERE id=?4",
        rusqlite::params![name, parent, now, id],
    )?;
    Ok(())
}

/// 직접 연결된 활성 메모 수를 읽는다.
pub fn counts(conn: &Connection) -> rusqlite::Result<Vec<(i64, i64)>> {
    let mut stmt=conn.prepare("SELECT nc.category_id, COUNT(*) FROM note_category nc JOIN note n ON n.id=nc.note_id WHERE n.deleted_at IS NULL GROUP BY nc.category_id")?;
    let rows = stmt.query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?;
    rows.collect()
}

/// 삭제할 분류의 메모 연결을 휴지통 여부와 관계없이 제거한다.
pub fn unlink_all(conn: &Connection, id: i64) -> rusqlite::Result<()> {
    conn.execute("DELETE FROM note_category WHERE category_id=?1", [id])?;
    Ok(())
}

/// 자식과 연결이 정리된 분류를 지운다.
pub fn delete(conn: &Connection, id: i64) -> rusqlite::Result<()> {
    conn.execute("DELETE FROM category WHERE id=?1", [id])?;
    Ok(())
}

/// 올라올 자식과의 이름 충돌을 피하도록 대상에 임시 이름을 붙인다.
pub fn set_temporary_name(conn: &Connection, id: i64, name: &str) -> rusqlite::Result<()> {
    conn.execute(
        "UPDATE category SET name=?1 WHERE id=?2",
        rusqlite::params![name, id],
    )?;
    Ok(())
}

/// 활성 메모의 분류 연결을 읽어 중복 없는 영향 메모 수를 계산하게 한다.
pub fn active_note_links(conn: &Connection) -> rusqlite::Result<Vec<(i64, i64)>> {
    let mut stmt = conn.prepare("SELECT nc.category_id,nc.note_id FROM note_category nc JOIN note n ON n.id=nc.note_id WHERE n.deleted_at IS NULL")?;
    let rows = stmt.query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?;
    rows.collect()
}

#[cfg(test)]
mod tests {
    #[test]
    fn finds_categories() {
        let c = crate::db::open_in_memory_for_test();
        c.execute(
            "INSERT INTO category(name, created_at, updated_at) VALUES('Root', 1, 1)",
            [],
        )
        .unwrap();
        assert!(super::exists(&c, 1).unwrap());
        assert!(!super::exists(&c, 2).unwrap());
        assert_eq!(super::list_all(&c).unwrap()[0].name, "Root");
    }
}
