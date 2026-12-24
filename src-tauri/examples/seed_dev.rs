//! 개발용 DB에 성능 측정용 메모를 넣는 도구.

use recall_lib::db;
use rusqlite::{params, Connection, TransactionBehavior};
use std::{
    ffi::OsString,
    path::{Path, PathBuf},
    time::{Instant, SystemTime, UNIX_EPOCH},
};

const USAGE: &str = "사용법: cargo run --release --example seed_dev -- <데이터 폴더> [메모 수]
  데이터 폴더: 이름이 .dev로 끝나는, 이미 있는 폴더
  메모 수: 1~20000 (기본값 5000)";

const DEFAULT_COUNT: usize = 5000;
const MAX_COUNT: usize = 20000;
const FAVORITE_COUNT: usize = 10;
const DAY_MS: i64 = 86_400_000;

// 검색 측정에 쓰는 낱말.
// 앞의 둘은 모든 메모에, RARE_WORD는 약 1%에만, MISSING_WORD는 어디에도 넣지 않는다.
const COMMON_TWO: &str = "메모";
const COMMON_THREE: &str = "데이터";
const RARE_WORD: &str = "은하수";
const MISSING_WORD: &str = "무지개떡";

// 본문 길이(글자 수)를 번호 순서대로 돌려 쓴다. 목표 평균은 2,000이다.
const BODY_LENGTHS: [usize; 10] = [200, 500, 800, 1000, 1500, 2000, 2500, 3000, 3500, 5000];

const TOPICS: [&str; 7] = [
    "server", "deploy", "query", "cache", "network", "build", "test",
];

const SENTENCES: [&str; 6] = [
    "작업 전에 설정 값을 확인하고 변경한 내용을 기록해 둔다. ",
    "문제가 생기면 로그의 시간 순서를 먼저 살펴본다. ",
    "The retry policy keeps the request queue stable. ",
    "같은 절차를 다시 실행해도 결과가 달라지지 않아야 한다. ",
    "Check the config file before you restart the service. ",
    "예시 주소는 https://example.com/docs 를 사용한다. ",
];

/// 넣은 결과.
#[derive(Debug)]
struct Report {
    note_count: usize,
    average_chars: usize,
}

/// 인자를 해석한다. 폴더는 반드시 받아야 하며 틀리면 None이다.
fn parse_args(args: &[OsString]) -> Option<(PathBuf, usize)> {
    if args.is_empty() || args.len() > 2 || args[0].is_empty() {
        return None;
    }
    let count = match args.get(1) {
        Some(text) => text.to_str()?.parse().ok()?,
        None => DEFAULT_COUNT,
    };
    if !(1..=MAX_COUNT).contains(&count) {
        return None;
    }
    Some((PathBuf::from(&args[0]), count))
}

/// DB를 만들거나 열기 전에 폴더를 검사하고 DB 파일 경로를 돌려준다.
/// 실제 메모 DB를 건드리지 않도록, 적힌 경로가 아니라 실제 경로로 판단한다.
fn check_folder(folder: &Path) -> Result<PathBuf, String> {
    // canonicalize는 `..`, 심볼릭 링크, 정션을 모두 풀어 실제 경로를 돌려준다.
    let real = folder
        .canonicalize()
        .map_err(|_| "폴더가 없거나 확인할 수 없습니다.".to_string())?;
    if !real.is_dir() {
        return Err("폴더가 아닙니다.".into());
    }
    let is_dev = real
        .file_name()
        .is_some_and(|name| name.to_string_lossy().to_lowercase().ends_with(".dev"));
    if !is_dev {
        return Err("실제 폴더 이름이 .dev로 끝나지 않습니다.".into());
    }

    let database = real.join("recall.db");
    // symlink_metadata는 링크를 따라가지 않아, 대상이 없는 링크도 알아볼 수 있다.
    let is_link = database
        .symlink_metadata()
        .is_ok_and(|info| info.file_type().is_symlink());
    if is_link {
        // 대상을 확인할 수 없는 링크는 SQLite가 밖에 파일을 만들 수 있어 거부한다.
        let inside = database
            .canonicalize()
            .is_ok_and(|target| target.parent() == Some(real.as_path()));
        if !inside {
            return Err("recall.db가 폴더 밖을 가리키는 링크입니다.".into());
        }
    }
    Ok(database)
}

fn make_title(index: usize) -> String {
    let topic = TOPICS[index % TOPICS.len()];
    format!("성능 메모 {:05} {topic}", index + 1)
}

/// 번호만으로 본문을 만들어 실행할 때마다 같은 자료가 나오게 한다.
fn make_body(index: usize) -> String {
    let target = BODY_LENGTHS[index % BODY_LENGTHS.len()];
    let mut body = format!("이 {COMMON_TWO}는 성능 측정용 {COMMON_THREE}입니다.\n");
    if index % 100 == 7 {
        body.push_str(&format!("드문 낱말: {RARE_WORD}\n"));
    }
    let mut section = 0;
    // 목표 길이를 넘을 때까지 단락을 붙인다. 코드 블록이 잘리지 않게 단락 단위로 더한다.
    // len()은 바이트 수라서, 한글이 섞인 글자 수는 chars().count()로 센다.
    while body.chars().count() < target {
        body.push_str(&make_section(index, section));
        section += 1;
    }
    body
}

// 네 단락마다 하나는 코드 블록, 나머지는 문장 단락이다. 네 단락의 첫 단락에는 소제목이 붙는다.
fn make_section(index: usize, section: usize) -> String {
    let topic = TOPICS[(index + section) % TOPICS.len()];
    if section % 4 == 2 {
        return format!("\n```bash\n{topic} --id {index} --step {section}\n```\n");
    }
    let mut part = String::new();
    if section.is_multiple_of(4) {
        part.push_str(&format!("\n## {topic} 정리 {}\n", section / 4 + 1));
    }
    part.push('\n');
    for offset in 0..3 {
        part.push_str(SENTENCES[(index + section + offset) % SENTENCES.len()]);
    }
    part.push('\n');
    part
}

/// 빈 DB에 메모, 분류, 즐겨찾기를 넣는다.
/// DB는 앱과 같은 함수로 열어 마이그레이션과 설정을 맞춘다.
fn seed(folder: &Path, count: usize, now: i64) -> Result<Report, String> {
    let database = check_folder(folder)?;
    let mut conn =
        db::open(&database, now).map_err(|error| format!("DB를 열 수 없습니다: {error:?}"))?;
    insert_all(&mut conn, count, now)
}

fn sql_error(error: rusqlite::Error) -> String {
    format!("DB에 넣지 못했습니다: {error}")
}

// 하나의 트랜잭션으로 넣는다. 중간에 `?`로 빠져나가면 tx가 버려지며 자동으로 롤백된다.
// 메모가 하나라도 있으면(휴지통 포함) 아무것도 넣지 않는다.
fn insert_all(conn: &mut Connection, count: usize, now: i64) -> Result<Report, String> {
    // Immediate는 시작할 때 쓰기 잠금을 잡아, 개수 확인 뒤에 다른 연결이 메모를 넣지 못하게 한다.
    let tx = conn
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .map_err(sql_error)?;
    let existing: i64 = tx
        .query_row("SELECT COUNT(*) FROM note", [], |row| row.get(0))
        .map_err(sql_error)?;
    if existing > 0 {
        return Err(format!(
            "이미 메모가 {existing}개 있습니다. 메모가 없는 DB에만 넣을 수 있습니다."
        ));
    }

    let total_chars = insert_notes(&tx, count, now)?;
    insert_categories(&tx, now)?;
    tx.commit().map_err(sql_error)?;
    Ok(Report {
        note_count: count,
        average_chars: total_chars / count,
    })
}

// 메모를 넣고 본문의 전체 글자 수를 돌려준다.
fn insert_notes(conn: &Connection, count: usize, now: i64) -> Result<usize, String> {
    // 서비스 함수는 각자 트랜잭션을 열어 여기서 쓸 수 없고, 만든 시각과 수정 시각을
    // 따로 정할 수도 없어 SQL을 직접 쓴다. 검색 색인은 DB 트리거가 채운다.
    let mut statement = conn
        .prepare("INSERT INTO note(title, body, created_at, updated_at) VALUES(?1, ?2, ?3, ?4)")
        .map_err(sql_error)?;
    // 수정 시각을 최근 1년에 고르게 퍼뜨린다.
    let step = 365 * DAY_MS / count as i64;
    let mut total_chars = 0;
    for index in 0..count {
        let body = make_body(index);
        total_chars += body.chars().count();
        let updated_at = now - step * index as i64;
        let created_at = updated_at - DAY_MS * (index % 30) as i64;
        statement
            .execute(params![make_title(index), body, created_at, updated_at])
            .map_err(sql_error)?;
        // 앞의 몇 개만 즐겨찾기한다.
        if index < FAVORITE_COUNT {
            db::notes::set_favorite(conn, conn.last_insert_rowid(), Some(now))
                .map_err(sql_error)?;
        }
    }
    Ok(total_chars)
}

// 최상위 5개와 각각의 하위 3개, 모두 20개를 만든다. 메모에는 연결하지 않는다.
fn insert_categories(conn: &Connection, now: i64) -> Result<(), String> {
    for top in 1..=5 {
        let name = format!("성능 분류 {top}");
        let parent = db::categories::insert(conn, &name, None, now).map_err(sql_error)?;
        for child in 1..=3 {
            let name = format!("성능 하위 {top}-{child}");
            db::categories::insert(conn, &name, Some(parent), now).map_err(sql_error)?;
        }
    }
    Ok(())
}

// 현재 시각을 UTC 밀리초로 구한다.
fn now_ms() -> Result<i64, String> {
    let elapsed = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|_| "시스템 시각을 확인할 수 없습니다.".to_string())?;
    i64::try_from(elapsed.as_millis()).map_err(|_| "시스템 시각이 너무 큽니다.".to_string())
}

fn main() {
    let args: Vec<OsString> = std::env::args_os().skip(1).collect();
    let Some((folder, count)) = parse_args(&args) else {
        eprintln!("{USAGE}");
        std::process::exit(1);
    };
    let started = Instant::now();
    match now_ms().and_then(|now| seed(&folder, count, now)) {
        Ok(report) => {
            println!("넣은 메모: {}개", report.note_count);
            println!("본문 평균: {}자", report.average_chars);
            println!("걸린 시간: {:.1}초", started.elapsed().as_secs_f64());
            println!("검색 낱말");
            println!("  거의 모든 메모 (2글자): {COMMON_TWO}");
            println!("  거의 모든 메모 (3글자): {COMMON_THREE}");
            println!("  약 1%의 메모: {RARE_WORD}");
            println!("  없는 낱말: {MISSING_WORD}");
        }
        Err(message) => {
            eprintln!("{message}\n\n{USAGE}");
            std::process::exit(1);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use rusqlite::Connection;
    use std::fs;
    use tempfile::{tempdir, TempDir};

    const NOW: i64 = 1_800_000_000_000;

    // 임시 폴더 안에 지정한 이름의 폴더를 만든다.
    fn folder(root: &TempDir, name: &str) -> PathBuf {
        let path = root.path().join(name);
        fs::create_dir_all(&path).unwrap();
        path
    }

    fn count(conn: &Connection, sql: &str) -> i64 {
        conn.query_row(sql, [], |r| r.get(0)).unwrap()
    }

    fn open(folder: &Path) -> Connection {
        Connection::open(folder.join("recall.db")).unwrap()
    }

    // 번호, 제목, 본문, 만든 시각, 수정 시각
    fn rows(conn: &Connection) -> Vec<(i64, String, String, i64, i64)> {
        let mut stmt = conn
            .prepare("SELECT id, title, body, created_at, updated_at FROM note ORDER BY id")
            .unwrap();
        stmt.query_map([], |r| {
            Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?))
        })
        .unwrap()
        .collect::<Result<_, _>>()
        .unwrap()
    }

    // 거부되어야 하며 DB 파일이 생기지 않아야 한다.
    fn assert_refused(path: &Path, real: &Path) {
        assert!(check_folder(path).is_err());
        assert!(seed(path, 1, NOW).is_err());
        assert!(!real.join("recall.db").exists());
    }

    // TC-PERF(자료 도구): 이름이 .dev로 끝나는 폴더는 대소문자와 관계없이 허용한다.
    #[test]
    fn allows_dev_folder() {
        let root = tempdir().unwrap();
        assert!(check_folder(&folder(&root, "seed.dev")).is_ok());
        assert!(check_folder(&folder(&root, "other.DEV")).is_ok());
    }

    // TC-PERF(자료 도구): 실제 앱 폴더 이름은 거부한다.
    #[test]
    fn refuses_release_folder() {
        let root = tempdir().unwrap();
        let path = folder(&root, "com.recall.desktop");
        assert_refused(&path, &path);
    }

    // TC-PERF(자료 도구): 상위 폴더에만 .dev가 있으면 거부한다.
    #[test]
    fn refuses_dev_parent_only() {
        let root = tempdir().unwrap();
        let path = folder(&root, "parent.dev/data");
        assert_refused(&path, &path);
    }

    // TC-PERF(자료 도구): ..로 돌려 적어도 실제 폴더 이름으로 판단한다.
    #[test]
    fn refuses_dot_dot_path() {
        let root = tempdir().unwrap();
        folder(&root, "seed.dev");
        let real = folder(&root, "com.recall.desktop");
        let path = root
            .path()
            .join("seed.dev")
            .join("..")
            .join("com.recall.desktop");
        assert_refused(&path, &real);
    }

    // TC-PERF(자료 도구): 정션 이름이 .dev여도 실제 폴더 이름으로 판단한다.
    #[cfg(windows)]
    #[test]
    fn refuses_junction_to_release_folder() {
        let root = tempdir().unwrap();
        let real = folder(&root, "com.recall.desktop");
        let junction = root.path().join("fake.dev");
        let status = std::process::Command::new("cmd")
            .args(["/C", "mklink", "/J"])
            .arg(&junction)
            .arg(&real)
            .output()
            .unwrap()
            .status;
        assert!(status.success());
        assert_refused(&junction, &real);
    }

    // TC-PERF(자료 도구): recall.db가 폴더 밖을 가리키는 링크면 거부한다.
    #[cfg(windows)]
    #[test]
    fn refuses_database_link_to_outside() {
        let root = tempdir().unwrap();
        let path = folder(&root, "seed.dev");
        let outside = folder(&root, "com.recall.desktop").join("recall.db");
        // 파일 심볼릭 링크는 개발자 모드나 관리자 권한이 필요해 만들 수 없으면 건너뛴다.
        if std::os::windows::fs::symlink_file(&outside, path.join("recall.db")).is_err() {
            eprintln!("심볼릭 링크 권한이 없어 건너뜀");
            return;
        }
        assert!(seed(&path, 1, NOW).is_err());
        assert!(!outside.exists());
    }

    // TC-PERF(자료 도구): 폴더가 없거나 파일이면 거부한다.
    #[test]
    fn refuses_missing_folder_and_file() {
        let root = tempdir().unwrap();
        let missing = root.path().join("missing.dev");
        assert!(seed(&missing, 1, NOW).is_err());
        assert!(!missing.exists());
        let file = root.path().join("file.dev");
        fs::write(&file, "x").unwrap();
        assert!(seed(&file, 1, NOW).is_err());
    }

    // TC-PERF(자료 도구): 휴지통 메모 하나만 있어도 거부하고 내용을 바꾸지 않는다.
    #[test]
    fn refuses_database_with_notes() {
        let root = tempdir().unwrap();
        let path = folder(&root, "seed.dev");
        let conn = recall_lib::db::open(&path.join("recall.db"), NOW).unwrap();
        conn.execute(
            "INSERT INTO note(title, body, created_at, updated_at, deleted_at) VALUES('기존', '본문', 1, 1, 2)",
            [],
        )
        .unwrap();
        let before = rows(&conn);
        drop(conn);

        assert!(seed(&path, 5, NOW).is_err());

        let conn = open(&path);
        assert_eq!(rows(&conn), before);
        assert_eq!(count(&conn, "SELECT COUNT(*) FROM category"), 0);
    }

    // TC-PERF-03 자료: 수, 시각 규칙, 미분류, 분류 2단계, 즐겨찾기를 확인한다.
    #[test]
    fn inserts_expected_data() {
        let root = tempdir().unwrap();
        let path = folder(&root, "seed.dev");
        let report = seed(&path, 200, NOW).unwrap();
        assert_eq!(report.note_count, 200);
        assert!((1800..=2300).contains(&report.average_chars));

        let conn = open(&path);
        assert_eq!(count(&conn, "SELECT COUNT(*) FROM note"), 200);
        assert_eq!(
            count(
                &conn,
                "SELECT COUNT(*) FROM note WHERE created_at > updated_at OR updated_at > 1800000000000 OR deleted_at IS NOT NULL",
            ),
            0
        );
        assert_eq!(
            count(&conn, "SELECT COUNT(DISTINCT updated_at) FROM note"),
            200
        );
        assert_eq!(count(&conn, "SELECT COUNT(DISTINCT title) FROM note"), 200);
        assert_eq!(count(&conn, "SELECT COUNT(*) FROM note_category"), 0);
        assert_eq!(count(&conn, "SELECT COUNT(*) FROM note_view"), 0);
        assert_eq!(
            count(
                &conn,
                "SELECT COUNT(*) FROM note WHERE favorited_at IS NOT NULL"
            ),
            10
        );
        assert_eq!(count(&conn, "SELECT COUNT(*) FROM category"), 20);
        assert_eq!(
            count(
                &conn,
                "SELECT COUNT(*) FROM category c JOIN category p ON p.id = c.parent_id WHERE p.parent_id IS NULL",
            ),
            15
        );
    }

    // TC-PERF-01 자료: 검색 낱말의 출현 비율을 확인한다.
    #[test]
    fn search_words_appear_as_planned() {
        let root = tempdir().unwrap();
        let path = folder(&root, "seed.dev");
        seed(&path, 200, NOW).unwrap();
        let conn = open(&path);
        let matches = |word: &str| -> i64 {
            conn.query_row(
                "SELECT COUNT(*) FROM note WHERE instr(title || body, ?1) > 0",
                [word],
                |r| r.get(0),
            )
            .unwrap()
        };
        assert_eq!(matches(COMMON_TWO), 200);
        assert_eq!(matches(COMMON_THREE), 200);
        assert_eq!(matches(RARE_WORD), 2);
        assert_eq!(matches(MISSING_WORD), 0);
    }

    // TC-PERF(자료 도구): 같은 입력이면 같은 자료가 만들어진다.
    #[test]
    fn same_input_makes_same_data() {
        let root = tempdir().unwrap();
        let first = folder(&root, "first.dev");
        let second = folder(&root, "second.dev");
        seed(&first, 50, NOW).unwrap();
        seed(&second, 50, NOW).unwrap();
        assert_eq!(rows(&open(&first)), rows(&open(&second)));
    }

    // TC-PERF(자료 도구): 도중에 실패하면 넣던 메모까지 모두 취소한다.
    #[test]
    fn failure_leaves_nothing() {
        let root = tempdir().unwrap();
        let path = folder(&root, "seed.dev");
        let conn = recall_lib::db::open(&path.join("recall.db"), NOW).unwrap();
        // 도구가 만들 분류와 같은 이름을 미리 넣어 메모를 넣은 뒤에 실패하게 한다.
        conn.execute(
            "INSERT INTO category(name, created_at, updated_at) VALUES('성능 분류 1', 1, 1)",
            [],
        )
        .unwrap();
        drop(conn);

        assert!(seed(&path, 20, NOW).is_err());

        let conn = open(&path);
        assert_eq!(count(&conn, "SELECT COUNT(*) FROM note"), 0);
        assert_eq!(count(&conn, "SELECT COUNT(*) FROM category"), 1);
    }

    // TC-PERF(자료 도구): 본문에 소제목과 코드 블록이 섞이고 길이가 다양하다.
    #[test]
    fn bodies_vary() {
        let lengths: Vec<usize> = (0..10).map(|i| make_body(i).chars().count()).collect();
        assert!(lengths.iter().any(|&n| n < 500));
        assert!(lengths.iter().any(|&n| n > 4000));
        let long = make_body(9);
        assert!(long.contains("## ") && long.contains("```"));
    }

    // TC-PERF(자료 도구): 메모 수는 1~20000만 받고 폴더는 반드시 받는다.
    #[test]
    fn parses_arguments() {
        let parse = |args: &[&str]| {
            let args: Vec<std::ffi::OsString> = args.iter().map(Into::into).collect();
            parse_args(&args)
        };
        assert_eq!(parse(&["a.dev"]).unwrap(), (PathBuf::from("a.dev"), 5000));
        assert_eq!(parse(&["a.dev", "1"]).unwrap().1, 1);
        assert_eq!(parse(&["a.dev", "20000"]).unwrap().1, 20000);
        assert!(parse(&[]).is_none());
        assert!(parse(&["a.dev", "0"]).is_none());
        assert!(parse(&["a.dev", "20001"]).is_none());
        assert!(parse(&["a.dev", "abc"]).is_none());
        assert!(parse(&["a.dev", "1", "2"]).is_none());
    }
}
