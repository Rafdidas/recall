//! 메모 링크 `[[제목]]`을 찾고 해석하는 곳은 여기 하나뿐이다(p5_08 · A-5).

use crate::{
    db,
    error::{AppError, LINK_BODY_TOO_LONG, NOTE_NOT_FOUND},
    models::{Backlink, LinkChange, LinkState, NoteLink, ResolvedLink, TitleItem},
};
use pulldown_cmark::{Event, Options, Parser, Tag};
use rusqlite::Connection;
use std::{collections::HashMap, ops::Range};

// 메모 제목의 길이 제한과 같다. 링크의 제목 부분에만 둔다.
const MAX_TITLE_CHARS: usize = 200;
const MAX_TITLE_RESULTS: usize = 20;
// 저장할 수 있는 본문의 최대 크기(1MB)다.
const MAX_BODY_BYTES: usize = 1_048_576;
const MAX_LINE_CHARS: usize = 120;
// 긴 줄을 줄일 때 링크 앞에 남기려는 글자 수다.
const LINE_LEAD_CHARS: usize = 30;

/// 본문에서 찾은 링크 하나. start와 end는 바이트 위치이고 `[[`, `]]`를 포함한다.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RawLink {
    pub start: usize,
    pub end: usize,
    pub inner: String,
    pub in_table: bool,
}

// 본문 규칙만 지킨 링크 후보다. 코드 안인지는 아직 모른다.
fn scan(body: &str) -> Vec<Range<usize>> {
    let bytes = body.as_bytes();
    let mut found = Vec::new();
    // 지금 열려 있는 [[의 위치. None이면 링크로 인정할 수 없거나 열려 있지 않다.
    let mut open: Option<usize> = None;
    let mut backslashes = 0usize;
    // 마지막 공백 뒤에 웹 주소가 시작했는지 기억해 앞을 다시 읽지 않는다.
    let mut url_seen = false;
    let mut i = 0;
    while let Some(ch) = body[i..].chars().next() {
        if ch == '[' || ch == ']' {
            let run = bytes[i..].iter().take_while(|b| **b == bytes[i]).count();
            if run >= 2 {
                if ch == '[' {
                    // 뒤에 나온 [[가 앞의 것을 대신한다.
                    let usable = backslashes.is_multiple_of(2) && !url_seen;
                    open = usable.then_some(i);
                } else if let Some(start) = open.take() {
                    found.push(start..i + run);
                    // 링크 안에 있던 주소는 뒤에 붙은 다음 링크와 상관없다.
                    url_seen = false;
                }
            }
            backslashes = 0;
            i += run;
            continue;
        }
        if ch == '\n' || ch == '\r' {
            open = None;
        }
        if ch.is_whitespace() {
            url_seen = false;
        } else if starts_url(&bytes[i..]) {
            url_seen = true;
        }
        backslashes = if ch == '\\' { backslashes + 1 } else { 0 };
        i += ch.len_utf8();
    }
    found
}

fn starts_url(rest: &[u8]) -> bool {
    ["http://", "https://", "www."].iter().any(|prefix| {
        rest.get(..prefix.len())
            .is_some_and(|head| head.eq_ignore_ascii_case(prefix.as_bytes()))
    })
}

// 코드, HTML, 웹 링크, 이미지의 범위(겹치면 합침)와 표의 범위를 Markdown 해석기로 구한다.
fn markdown_ranges(body: &str) -> (Vec<Range<usize>>, Vec<Range<usize>>) {
    let options = Options::ENABLE_TABLES
        | Options::ENABLE_FOOTNOTES
        | Options::ENABLE_STRIKETHROUGH
        | Options::ENABLE_TASKLISTS;
    let mut excluded = Vec::new();
    let mut tables = Vec::new();
    let mut events = Parser::new_ext(body, options).into_offset_iter();
    for (event, range) in &mut events {
        match event {
            Event::Code(_) | Event::Html(_) | Event::InlineHtml(_) => excluded.push(range),
            Event::Start(
                Tag::CodeBlock(_) | Tag::HtmlBlock | Tag::Link { .. } | Tag::Image { .. },
            ) => excluded.push(range),
            Event::Start(Tag::Table(_)) => tables.push(range),
            _ => {}
        }
    }
    // `[이름]: 주소 "설명"` 줄은 사건이 나오지 않으므로 따로 더한다.
    for (_, definition) in events.reference_definitions().iter() {
        excluded.push(definition.span.clone());
    }
    excluded.sort_by_key(|r| r.start);
    let mut merged: Vec<Range<usize>> = Vec::with_capacity(excluded.len());
    for range in excluded {
        match merged.last_mut() {
            Some(last) if range.start <= last.end => last.end = last.end.max(range.end),
            _ => merged.push(range),
        }
    }
    (merged, tables)
}

/// 본문의 링크를 앞에서부터 찾는다. DB를 모르는 함수다(p5_08 · 2.1).
pub fn find_links(body: &str) -> Vec<RawLink> {
    // 대부분의 메모에는 링크가 없으므로 해석기를 돌리지 않는다.
    if !body.contains("[[") {
        return Vec::new();
    }
    let candidates = scan(body);
    if candidates.is_empty() {
        return Vec::new();
    }
    let (excluded, tables) = markdown_ranges(body);
    // 후보와 범위가 모두 시작 순서이므로 번호를 앞으로만 옮긴다.
    let mut next_excluded = 0;
    let mut next_table = 0;
    let mut links = Vec::new();
    for range in candidates {
        while excluded
            .get(next_excluded)
            .is_some_and(|r| r.end <= range.start)
        {
            next_excluded += 1;
        }
        if excluded
            .get(next_excluded)
            .is_some_and(|r| r.start < range.end)
        {
            continue;
        }
        let inner = &body[range.start + 2..range.end - 2];
        // 길이는 첫 번째 `|` 앞만 본다. 보일 글자는 얼마든지 길어도 된다.
        let title = first_candidate(inner).title;
        if title.is_empty()
            || title.chars().count() > MAX_TITLE_CHARS
            || super::secrets::has_mark(inner)
        {
            continue;
        }
        while tables.get(next_table).is_some_and(|r| r.end <= range.start) {
            next_table += 1;
        }
        links.push(RawLink {
            start: range.start,
            end: range.end,
            inner: inner.to_string(),
            in_table: tables
                .get(next_table)
                .is_some_and(|r| r.start <= range.start),
        });
    }
    links
}

// 제목을 비교할 때 쓰는 열쇠. 앞뒤 공백을 빼고 영문 대문자만 소문자로 바꾼다.
fn title_key(title: &str) -> String {
    title.trim().to_ascii_lowercase()
}

fn unescape_pipes(text: &str) -> String {
    text.replace("\\|", "|")
}

// 안쪽 글자를 한 곳에서 나눈 제목 후보다. 보일 글자는 복사하지 않고 위치만 둔다.
struct Candidate {
    // 앞뒤 공백을 빼고 `\|`를 `|`로 바꾼 제목
    title: String,
    // inner에서 제목 부분이 끝나는 바이트 위치
    end: usize,
    // inner에서 보일 글자가 시작하는 바이트 위치. 구분자가 없으면 None
    label_start: Option<usize>,
}

// pipe 위치의 `|`를 구분자로 나눈다. None이면 전체가 제목이다.
fn candidate_at(inner: &str, pipe: Option<usize>) -> Candidate {
    let end = match pipe {
        // 표 안의 `\|`는 `\`부터가 구분자다.
        Some(pipe) if inner[..pipe].ends_with('\\') => pipe - 1,
        Some(pipe) => pipe,
        None => inner.len(),
    };
    Candidate {
        title: unescape_pipes(inner[..end].trim()),
        end,
        label_start: pipe.map(|p| p + 1),
    }
}

// 첫 번째 `|` 앞이 제목인 후보다. 링크인지 정할 때와 맞는 메모가 없을 때 쓴다.
fn first_candidate(inner: &str) -> Candidate {
    candidate_at(inner, inner.find('|'))
}

// 제목이 200자 이하인 후보만 긴 것부터 돌려준다.
fn title_candidates(inner: &str) -> Vec<Candidate> {
    // 앞의 공백을 후보마다 다시 읽지 않도록 한 번만 건너뛴다.
    let trimmed = inner.trim_start();
    let skipped = inner.len() - trimmed.len();
    let mut result = Vec::new();
    let pipes = trimmed.match_indices('|').map(|(i, _)| Some(i));
    for pipe in pipes.chain(std::iter::once(None)) {
        let mut candidate = candidate_at(trimmed, pipe);
        // 뒤의 후보일수록 제목이 길어지므로 처음 넘는 곳에서 그만둔다.
        if candidate.title.chars().count() > MAX_TITLE_CHARS {
            break;
        }
        candidate.end += skipped;
        candidate.label_start = candidate.label_start.map(|start| start + skipped);
        result.push(candidate);
    }
    result.reverse();
    result
}

/// `[[제목]]`으로 적었을 때 그 제목으로 다시 읽히는지 답한다(p5_08 · 2.3).
pub fn can_link(title: &str) -> bool {
    // 백틱은 본문의 다른 백틱과 짝을 이뤄 코드가 될 수 있다.
    if title.contains('`') {
        return false;
    }
    let key = title_key(title);
    [format!("[[{title}]]"), format!("[[{title}|x]]")]
        .iter()
        .all(|text| {
            let links = find_links(text);
            matches!(links.as_slice(), [link]
                if link.start == 0
                    && link.end == text.len()
                    && title_candidates(&link.inner)
                        .iter()
                        .any(|candidate| title_key(&candidate.title) == key))
        })
}

// 같은 제목을 가진 메모들의 ID를 휴지통 안팎으로 나눠 담는다.
#[derive(Default)]
struct SameTitle {
    alive: Vec<i64>,
    trashed: Vec<i64>,
}

struct TitleIndex(HashMap<String, SameTitle>);

impl TitleIndex {
    fn load(conn: &Connection) -> rusqlite::Result<Self> {
        let mut map: HashMap<String, SameTitle> = HashMap::new();
        for row in db::note_links::all_titles(conn)? {
            let same = map.entry(title_key(&row.title)).or_default();
            if row.trashed {
                same.trashed.push(row.id);
            } else {
                same.alive.push(row.id);
            }
        }
        Ok(Self(map))
    }

    fn get(&self, title: &str) -> Option<&SameTitle> {
        self.0.get(&title_key(title))
    }
}

// 안쪽 글자 하나를 해석한 결과다. title_len은 inner에서 제목 부분의 바이트 길이다.
struct Resolved {
    title: String,
    title_len: usize,
    label: String,
}

// 휴지통 밖 → 휴지통 → 첫 번째 `|` 앞의 순서로 제목을 정한다(p5_08 · 2.2).
fn resolve(inner: &str, index: &TitleIndex) -> Resolved {
    let mut candidates = title_candidates(inner);
    let position = candidates
        .iter()
        .position(|c| index.get(&c.title).is_some_and(|s| !s.alive.is_empty()))
        .or_else(|| {
            candidates
                .iter()
                .position(|c| index.get(&c.title).is_some())
        });
    let chosen = match position {
        Some(position) => candidates.swap_remove(position),
        None => first_candidate(inner),
    };
    // 정해진 후보의 보일 글자만 만든다.
    let label = chosen
        .label_start
        .map(|start| unescape_pipes(inner[start..].trim()))
        .filter(|label| !label.is_empty())
        .unwrap_or_else(|| chosen.title.clone());
    Resolved {
        title: chosen.title,
        title_len: chosen.end,
        label,
    }
}

/// 원문 위치까지 남긴 해석 결과다. 제목 바꾸기는 title_end까지만 바꿔 보일 글자를 지킨다.
struct BodyLink {
    raw: RawLink,
    title: String,
    // 본문에서 제목 부분이 끝나는 바이트 위치
    title_end: usize,
    label: String,
    state: LinkState,
    count: usize,
}

fn resolve_links(raw: Vec<RawLink>, index: &TitleIndex) -> Vec<BodyLink> {
    raw.into_iter()
        .map(|raw| {
            let resolved = resolve(&raw.inner, index);
            let (alive, trashed) = index
                .get(&resolved.title)
                .map_or((0, 0), |s| (s.alive.len(), s.trashed.len()));
            let state = match (alive, trashed) {
                (1, _) => LinkState::Found,
                (0, 0) => LinkState::Missing,
                (0, _) => LinkState::Trashed,
                _ => LinkState::Many,
            };
            BodyLink {
                title_end: raw.start + 2 + resolved.title_len,
                title: resolved.title,
                label: resolved.label,
                state,
                count: alive,
                raw,
            }
        })
        .collect()
}

/// 두 제목이 링크에서 같은 제목인지 본다. 앞뒤 공백과 영문 대소문자만 다르면 같다.
pub fn same_title(a: &str, b: &str) -> bool {
    title_key(a) == title_key(b)
}

/// 제목을 바꾸기 전에 정해 둔 링크 고치기 계획이다.
pub struct RenamePlan {
    /// 편집 중인 메모의 본문. 자기 자신을 가리키는 링크가 고쳐져 있다.
    pub body: String,
    // 고쳐 저장할 다른 메모의 (ID, 새 본문)
    others: Vec<(i64, String)>,
    // 링크를 고치지 않는 까닭. 고치면 None
    skipped: Option<LinkChange>,
}

impl RenamePlan {
    /// 다른 메모를 저장한다. 1MB를 넘는 메모가 있으면 오류를 돌려줘 전체가 되돌아가게 한다.
    pub fn save_others(self, conn: &Connection) -> Result<LinkChange, AppError> {
        if let Some(change) = self.skipped {
            return Ok(change);
        }
        for (id, body) in &self.others {
            if body.len() > MAX_BODY_BYTES {
                return Err(AppError::Validation {
                    message: LINK_BODY_TOO_LONG.into(),
                    field: Some("title"),
                });
            }
            db::note_links::update_body(conn, *id, body)?;
        }
        Ok(match self.others.len() {
            0 => LinkChange::None,
            count => LinkChange::Changed { count },
        })
    }
}

// 본문의 링크 가운데 옛 제목으로 해석되는 것만 고른다.
fn links_to(body: &str, index: &TitleIndex, key: &str) -> Vec<BodyLink> {
    let mut links = resolve_links(find_links(body), index);
    links.retain(|link| title_key(&link.title) == key);
    links
}

// 링크 사이의 원문을 이어 붙이며 제목 부분만 바꾼다. 구분자와 보일 글자는 원문 그대로다.
fn replace_titles(body: &str, links: &[BodyLink], new_title: &str) -> String {
    let mut result = String::new();
    let mut position = 0;
    for link in links {
        result.push_str(&body[position..link.raw.start + 2]);
        if link.raw.in_table {
            // 표 안의 `|`는 칸을 나누므로 `\|`로 적는다.
            result.push_str(&new_title.replace('|', "\\|"));
        } else {
            result.push_str(new_title);
        }
        position = link.title_end;
    }
    result.push_str(&body[position..]);
    result
}

/// 옛 제목을 가리키는 링크를 찾아 무엇을 고칠지 정한다(p5_08 · 3.4).
/// 옛 제목으로 해석해야 하므로 제목을 저장하기 전에 불러야 한다.
pub fn plan_rename(
    conn: &Connection,
    id: i64,
    old_title: &str,
    new_title: &str,
    body: &str,
) -> Result<RenamePlan, AppError> {
    let index = TitleIndex::load(conn)?;
    let key = title_key(old_title);
    let own = links_to(body, &index, &key);
    let title_part = old_title.split('|').next().unwrap_or_default();
    let mut found = Vec::new();
    for candidate in db::note_links::rename_candidates(conn, id, title_part)? {
        let links = links_to(&candidate.body, &index, &key);
        if !links.is_empty() {
            found.push((candidate.id, candidate.body, links));
        }
    }
    // 옛 제목의 다른 메모가 휴지통 밖에 있으면 어느 메모를 가리킨 것인지 알 수 없다.
    let duplicated = index
        .get(old_title)
        .is_some_and(|same| same.alive.iter().any(|other| *other != id));
    let skipped = if own.is_empty() && found.is_empty() {
        Some(LinkChange::None)
    } else if duplicated {
        Some(LinkChange::DuplicateTitle)
    } else if !can_link(new_title) {
        Some(LinkChange::UnlinkableTitle)
    } else {
        None
    };
    if skipped.is_some() {
        return Ok(RenamePlan {
            body: body.to_string(),
            others: Vec::new(),
            skipped,
        });
    }
    Ok(RenamePlan {
        body: replace_titles(body, &own, new_title),
        others: found
            .into_iter()
            .map(|(id, body, links)| (id, replace_titles(&body, &links, new_title)))
            .collect(),
        skipped,
    })
}

/// 화면에 보낼 링크 목록. 링크가 없으면 제목을 읽지 않는다.
pub fn links_of(conn: &Connection, body: &str) -> rusqlite::Result<Vec<NoteLink>> {
    let raw = find_links(body);
    if raw.is_empty() {
        return Ok(Vec::new());
    }
    let links = resolve_links(raw, &TitleIndex::load(conn)?);
    // 화면(JavaScript)은 UTF-16 단위로 센다. 본문을 한 번만 지나가며 바꾼다.
    let mut byte = 0;
    let mut unit = 0;
    let mut result = Vec::with_capacity(links.len());
    for link in links {
        let start = unit + body[byte..link.raw.start].encode_utf16().count();
        let end = start + body[link.raw.start..link.raw.end].encode_utf16().count();
        byte = link.raw.end;
        unit = end;
        result.push(NoteLink {
            start,
            end,
            target: link.raw.inner,
            title: link.title,
            label: link.label,
            state: link.state,
            count: link.count,
        });
    }
    Ok(result)
}

/// 앞부분이 맞는 제목부터 링크로 적을 수 있는 것만 20개까지 돌려준다.
pub fn search_titles(
    conn: &Connection,
    query: &str,
    exclude_id: Option<i64>,
) -> Result<Vec<TitleItem>, AppError> {
    let rows = db::note_links::search_titles(conn, query.trim(), exclude_id)?;
    let categories = db::categories::list_all(conn)?;
    let mut items = Vec::new();
    for row in rows
        .into_iter()
        .filter(|row| can_link(&row.title))
        .take(MAX_TITLE_RESULTS)
    {
        items.push(title_item(
            conn,
            &categories,
            row.id,
            row.title,
            row.updated_at,
        )?);
    }
    Ok(items)
}

fn title_item(
    conn: &Connection,
    categories: &[crate::models::Category],
    id: i64,
    title: String,
    updated_at: i64,
) -> rusqlite::Result<TitleItem> {
    let ids = db::notes::category_ids(conn, id)?;
    Ok(TitleItem {
        id,
        title,
        categories: super::notes::category_paths(categories, ids),
        updated_at,
    })
}

/// 링크를 누른 순간의 상태로 다시 해석한다(p5_08 · K-12).
pub fn resolve_note_link(
    conn: &Connection,
    target: &str,
    from_id: i64,
) -> Result<ResolvedLink, AppError> {
    let index = TitleIndex::load(conn)?;
    let resolved = resolve(target, &index);
    let same = index.get(&resolved.title);
    let is_self = same.is_some_and(|s| s.alive.contains(&from_id) || s.trashed.contains(&from_id));
    let in_trash = same.is_some_and(|s| s.trashed.iter().any(|id| *id != from_id));
    let categories = db::categories::list_all(conn)?;
    let mut notes = Vec::new();
    for id in same.map(|s| s.alive.as_slice()).unwrap_or_default() {
        if *id == from_id {
            continue;
        }
        if let Some(note) = db::notes::find(conn, *id)? {
            notes.push(title_item(
                conn,
                &categories,
                note.id,
                note.title,
                note.updated_at,
            )?);
        }
    }
    notes.sort_by(|a, b| b.updated_at.cmp(&a.updated_at).then(b.id.cmp(&a.id)));
    Ok(ResolvedLink {
        title: resolved.title,
        notes,
        is_self,
        in_trash,
    })
}

/// 이 메모를 가리키는 메모와, 처음 가리키는 줄을 돌려준다(p5_08 · 3.3).
pub fn list_backlinks(conn: &Connection, id: i64) -> Result<Vec<Backlink>, AppError> {
    let note =
        db::notes::find(conn, id)?.ok_or_else(|| AppError::NotFound(NOTE_NOT_FOUND.into()))?;
    if note.deleted_at.is_some() {
        return Ok(Vec::new());
    }
    // 표 안에는 `|`가 `\|`로 적혀 있으므로 첫 `|` 앞부분만으로 고른다.
    let title_part = note.title.split('|').next().unwrap_or_default();
    let candidates = db::note_links::backlink_candidates(conn, id, title_part)?;
    if candidates.is_empty() {
        return Ok(Vec::new());
    }
    let index = TitleIndex::load(conn)?;
    let key = title_key(&note.title);
    let mut result = Vec::new();
    for candidate in candidates {
        let links = resolve_links(find_links(&candidate.body), &index);
        if let Some(target) = links.iter().position(|l| title_key(&l.title) == key) {
            result.push(Backlink {
                id: candidate.id,
                title: candidate.title,
                line: backlink_line(&candidate.body, &links, target),
            });
        }
    }
    Ok(result)
}

// 링크가 있는 줄에서 링크는 보일 글자로, 잠긴 값은 점으로 바꾼 뒤에 길이를 줄인다.
fn backlink_line(body: &str, links: &[BodyLink], target: usize) -> String {
    let at = links[target].raw.start;
    let line_start = body[..at].rfind(['\n', '\r']).map_or(0, |i| i + 1);
    let line_end = body[at..].find(['\n', '\r']).map_or(body.len(), |i| at + i);
    // 바꾸면 위치가 달라지므로 조각을 이어 붙이며 링크 위치를 새로 기억한다.
    let mut line = String::new();
    let mut position = line_start;
    let mut link_at = 0;
    let mut link_len = 0;
    for link in links
        .iter()
        .filter(|l| l.raw.start >= line_start && l.raw.end <= line_end)
    {
        line.push_str(&super::secrets::mask(&body[position..link.raw.start]));
        if link.raw.start == at {
            link_at = line.chars().count();
            link_len = link.label.chars().count();
        }
        line.push_str(&link.label);
        position = link.raw.end;
    }
    line.push_str(&super::secrets::mask(&body[position..line_end]));
    let leading = line.chars().count() - line.trim_start().chars().count();
    shorten(line.trim(), link_at.saturating_sub(leading), link_len)
}

// 글자 단위로 줄여 `…`을 포함해 120자 이하로 만들고 링크가 보이게 한다.
fn shorten(line: &str, link_at: usize, link_len: usize) -> String {
    let chars: Vec<char> = line.chars().collect();
    if chars.len() <= MAX_LINE_CHARS {
        return line.to_string();
    }
    // 앞뒤 `…` 자리를 뺀 길이다.
    let room = MAX_LINE_CHARS - 2;
    let start = if link_at + link_len < MAX_LINE_CHARS {
        0
    } else {
        let lead = LINE_LEAD_CHARS.min(room.saturating_sub(link_len));
        // 줄 끝에 가까우면 앞을 더 보여 준다.
        (link_at - lead).min(chars.len() - (MAX_LINE_CHARS - 1))
    };
    let mut result = String::new();
    if start > 0 {
        result.push('…');
    }
    let available = MAX_LINE_CHARS - usize::from(start > 0);
    if chars.len() - start <= available {
        result.extend(&chars[start..]);
    } else {
        result.extend(&chars[start..start + available - 1]);
        result.push('…');
    }
    result
}

#[cfg(test)]
#[path = "note_links_tests.rs"]
mod tests;
