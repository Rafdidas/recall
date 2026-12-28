import {
  acceptCompletion, autocompletion, closeCompletion, moveCompletionSelection, pickedCompletion,
  type Completion, type CompletionContext, type CompletionResult,
} from '@codemirror/autocomplete';
import { markdownLanguage } from '@codemirror/lang-markdown';
import { ensureSyntaxTree, syntaxTree } from '@codemirror/language';
import { EditorState, Prec, type Extension } from '@codemirror/state';
import { EditorView, keymap, type Command } from '@codemirror/view';

/** 목록에 보일 메모 하나 */
export type TitleChoice = { title: string; categories: { names: string[] }[] };
/** 찾을 수 없는 상황이면 null을 돌려준다. */
export type SearchTitles = (query: string) => Promise<TitleChoice[]> | null;

const LIST = '.cm-tooltip-autocomplete';
const EMPTY = 'cm-noteLink-empty';
const EMPTY_TYPE = 'note-link-empty';
const SECRET_START = /[\u{10ff00}\u{10ff01}]/u;

// pos가 코드 블록이나 인라인 코드 안인지 편집기의 문법 정보로 확인한다.
function inCode(state: EditorState, pos: number): boolean {
  const tree = ensureSyntaxTree(state, pos, 100) ?? syntaxTree(state);
  for (let node: ReturnType<typeof tree.resolveInner> | null = tree.resolveInner(pos, -1); node; node = node.parent) {
    // 코드 블록은 끝 위치도 안이다. 인라인 코드는 닫는 백틱 바로 뒤가 밖이다.
    if (node.name === 'FencedCode' || node.name === 'CodeBlock') return true;
    if (node.name === 'InlineCode' && node.from < pos && pos < node.to) return true;
  }
  return false;
}

// 커서 앞의 「[[찾을 글자」를 구한다. 목록이 나오면 안 되는 자리면 null이다.
function findLinkQuery(state: EditorState): { open: number; query: string } | null {
  const { empty, head } = state.selection.main;
  if (!empty || state.readOnly) return null;
  const line = state.doc.lineAt(head);
  const before = line.text.slice(0, head - line.from);
  let open = before.lastIndexOf('[[');
  if (open < 0) return null;
  // [가 이어져 있으면 맨 앞 두 개가 여는 표시다.
  while (open > 0 && before[open - 1] === '[') open -= 1;
  const query = before.slice(open + 2);
  if (query.includes(']]') || query.includes('|') || SECRET_START.test(query) || Array.from(query).length > 200) return null;
  let slashes = 0;
  while (before[open - 1 - slashes] === '\\') slashes += 1;
  if (slashes % 2 === 1) return null;
  if (inCode(state, line.from + open + 2) || inCode(state, head)) return null;
  return { open: line.from + open, query };
}

// 편집기의 문법은 표를 모르므로, 표를 아는 문법으로 따로 읽어 확인한다.
function inTable(state: EditorState, pos: number): boolean {
  const tree = markdownLanguage.parser.parse(state.doc.toString());
  for (let node: ReturnType<typeof tree.resolveInner> | null = tree.resolveInner(pos, 1); node; node = node.parent) {
    if (node.name === 'Table') return true;
  }
  return false;
}

// 고른 제목을 [[제목]]으로 넣는다. 이미 닫혀 있는 링크면 제목 부분만 바꾼다.
function insertLink(view: EditorView, completion: Completion, title: string, from: number, head: number) {
  const { state } = view;
  const text = title.includes('|') && inTable(state, from) ? title.replaceAll('|', '\\|') : title;
  const line = state.doc.lineAt(head);
  const rest = line.text.slice(head - line.from);
  const close = rest.indexOf(']]');
  const nextOpen = rest.indexOf('[[');
  let to = head;
  let insert = `[[${text}]]`;
  // 커서가 갈 곳: 넣은 글자 뒤, 남겨 둔 「|보일 글자]]」가 있으면 그 뒤
  let kept = 0;
  if (close >= 0 && (nextOpen < 0 || nextOpen > close)) {
    let end = close + 2;
    while (rest[end] === ']') end += 1;
    let pipe = rest.slice(0, end - 2).indexOf('|');
    if (pipe > 0 && rest[pipe - 1] === '\\') pipe -= 1;
    const replaced = rest.slice(0, pipe < 0 ? end : pipe);
    // 잠긴 값은 링크의 글자가 아니므로 덮어쓰지 않는다.
    if (!SECRET_START.test(replaced)) {
      to = head + replaced.length;
      if (pipe >= 0) {
        insert = `[[${text}`;
        kept = end - pipe;
      }
    }
  }
  view.dispatch({
    changes: { from, to, insert },
    selection: { anchor: from + insert.length + kept },
    annotations: pickedCompletion.of(completion),
    scrollIntoView: true,
    userEvent: 'input.complete',
  });
}

function categoryText(categories: TitleChoice['categories']): string {
  if (categories.length === 0) return '';
  const first = categories[0].names.join(' › ');
  return categories.length > 1 ? `${first} +${categories.length - 1}` : first;
}

function toOption(item: TitleChoice): Completion {
  return {
    label: item.title,
    detail: categoryText(item.categories) || undefined,
    apply: (view, completion, from, to) => insertLink(view, completion, item.title, from, to),
  };
}

// 고를 수 없는 안내 줄. 눌러도 본문을 바꾸지 않는다.
const NO_MATCH: Completion = { label: '일치하는 메모가 없습니다', type: EMPTY_TYPE, apply: () => {} };

function linkSource(search: SearchTitles) {
  return async (context: CompletionContext): Promise<CompletionResult | null> => {
    const found = findLinkQuery(context.state);
    if (!found) return null;
    // 글자가 바뀌면 이 요청은 버리고 새로 찾는다. 늦게 온 결과는 쓰지 않는다.
    context.addEventListener('abort', () => {}, { onDocChange: true });
    let items: TitleChoice[] | null;
    try {
      items = await search(found.query);
    } catch {
      // 글자를 칠 때마다 알림이 나오면 안 되므로 목록만 닫는다.
      return null;
    }
    if (!items || context.aborted) return null;
    return { from: found.open, filter: false, options: items.length ? items.map(toOption) : [NO_MATCH] };
  };
}

// ↑ ↓ Enter. 목록이 보이는데 아직 고를 수 없으면(command가 false) 삼킨다.
function listKey(command: Command): Command {
  return (view) => {
    const list = view.dom.querySelector(LIST);
    if (!list) return false;
    // 안내만 있거나, ]]나 |를 쳐서 곧 닫힐 목록이면 닫고 원래 편집 동작을 한다.
    if (list.querySelector(`.${EMPTY}`) || !findLinkQuery(view.state)) {
      closeCompletion(view);
      return false;
    }
    command(view);
    return true;
  };
}

const closeList: Command = (view) => {
  if (!view.dom.querySelector(LIST)) return false;
  closeCompletion(view);
  return true;
};

/** [[를 치면 메모 제목 목록을 보여 주는 확장 */
export function noteLinkComplete(search: SearchTitles): Extension {
  return [
    Prec.highest(keymap.of([
      { key: 'ArrowDown', run: listKey(moveCompletionSelection(true)) },
      { key: 'ArrowUp', run: listKey(moveCompletionSelection(false)) },
      { key: 'Enter', run: listKey(acceptCompletion) },
      { key: 'Escape', run: closeList, stopPropagation: true },
    ])),
    autocompletion({
      override: [linkSource(search)],
      defaultKeymap: false,
      icons: false,
      optionClass: (completion) => completion.type === EMPTY_TYPE ? EMPTY : '',
    }),
    EditorState.phrases.of({ Completions: '메모 제목' }),
  ];
}
