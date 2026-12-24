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
