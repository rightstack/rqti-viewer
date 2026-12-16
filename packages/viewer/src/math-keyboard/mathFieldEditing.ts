export interface MathFieldSelection {
  ranges: Array<[number, number]>;
  direction?: "forward" | "backward" | "none";
}

export interface EditableMathField {
  value: string;
  position: number;
  selection: MathFieldSelection;
  insert: (latex: string, options?: Record<string, unknown>) => void;
  executeCommand: (command: string | [string, ...unknown[]]) => void;
  getValue: (start: number, end: number, format?: string) => string;
}

/**
 * MathLive accent 원자. 본문 칸의 span에 `data-atom-id`가 없어 선택 박스가 그려지지 않고,
 * 방향키가 본문을 건너뛴다. 아래 `moveHorizontally`와 `ensureAccentSelectionStyle`이 보정한다.
 */
const ACCENT_ATOM_RE = /^\\(?:dot|vec|bar|hat)\{(?:[^{}]|\\placeholder\{\}|\{\})*\}$/;

const SLOT_COMMANDS = [
  "\\overrightarrow",
  "\\overleftarrow",
  "\\overleftrightarrow",
  "\\overline",
  "\\overset",
  "\\dot",
  "\\vec",
  "\\bar",
  "\\hat",
] as const;

const ACCENT_SELECTION_STYLE_ATTRIBUTE = "data-qti-accent-selection";

/**
 * accent 본문(`\vec{▢}` 등)에서 선택된 칸에 선택 박스를 그린다.
 * MathLive는 본문 span에 `data-atom-id`를 달지 않아 `.ML__selection`을 만들지 못한다.
 * 호스트가 포커스일 때만, id 없는 선택 span에 기본 선택 박스와 같은 색을 입힌다.
 */
export function ensureAccentSelectionStyle(root: ShadowRoot | null | undefined): void {
  if (!root || root.querySelector(`style[${ACCENT_SELECTION_STYLE_ATTRIBUTE}]`)) return;
  const style = document.createElement("style");
  style.setAttribute(ACCENT_SELECTION_STYLE_ATTRIBUTE, "");
  style.textContent = `
    :host(:focus) .ML__selected:not([data-atom-id]) {
      display: inline-block;
      border-radius: 2px;
      background: var(--selection-background-color, rgb(224 231 255));
      color: var(--selection-color, inherit);
      line-height: 1;
    }
  `;
  root.append(style);
}

const GUARDED_TOKENS = [
  ...SLOT_COMMANDS,
  "\\begin{cases}",
  "\\equiv",
  "\\sim",
  "\\sslash",
  "\\perp",
  "\\triangle",
  "\\square",
  "\\angle",
  "\\prime",
  "\\circ",
] as const;

function matchingBrace(latex: string, openIndex: number): number {
  if (latex[openIndex] !== "{") return -1;
  let depth = 0;
  for (let i = openIndex; i < latex.length; i++) {
    if (latex[i] === "\\") {
      i += 1;
      continue;
    }
    if (latex[i] === "{") depth += 1;
    else if (latex[i] === "}") {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function matchingCasesEnd(latex: string, beginIndex: number): number {
  const begin = "\\begin{cases}";
  const end = "\\end{cases}";
  let depth = 0;
  for (let i = beginIndex; i < latex.length; i++) {
    if (latex.startsWith(begin, i)) {
      depth += 1;
      i += begin.length - 1;
      continue;
    }
    if (latex.startsWith(end, i)) {
      depth -= 1;
      if (depth === 0) return i;
      i += end.length - 1;
    }
  }
  return -1;
}

function hasGuardedToken(latex: string): boolean {
  return GUARDED_TOKENS.some((token) => {
    let from = 0;
    while (from < latex.length) {
      const at = latex.indexOf(token, from);
      if (at < 0) return false;
      const next = latex[at + token.length] ?? "";
      if (!/[a-zA-Z]/.test(next)) return true;
      from = at + token.length;
    }
    return false;
  });
}

/** 칸 있는 기호 안에 같은 종류의 키가 다시 들어간 경우. */
function isNestedStructure(latex: string): boolean {
  if (/\^\{(?:\\prime|\\circ)\}\^\{(?:\\prime|\\circ)\}/.test(latex)) return true;
  if (/\^\{(?:\\prime|\\circ)(?!\})/.test(latex)) return true;
  // 윗첨자 안(°·′ 앞 포함)에서 같은 키를 또 눌러 `^{▢^{\circ}\circ}`가 된 경우.
  if (/\^\{(?:\\placeholder\{\}|\\circ|\\prime|[^{}\\^])*\^\{\\(?:circ|prime)\}/.test(latex)) {
    return true;
  }

  for (let i = 0; i < latex.length; i++) {
    if (latex.startsWith("\\begin{cases}", i)) {
      const end = matchingCasesEnd(latex, i);
      if (end < 0) continue;
      const body = latex.slice(i + "\\begin{cases}".length, end);
      if (body.includes("\\begin{cases}") || hasGuardedToken(body)) return true;
      i = end + "\\end{cases}".length - 1;
      continue;
    }
    if (latex.startsWith("\\overset", i) && !/[a-zA-Z]/.test(latex[i + "\\overset".length] ?? "")) {
      const firstOpen = latex.indexOf("{", i);
      const firstClose = matchingBrace(latex, firstOpen);
      const secondOpen = firstClose < 0 ? -1 : latex.indexOf("{", firstClose + 1);
      const secondClose = secondOpen < 0 ? -1 : matchingBrace(latex, secondOpen);
      if (secondClose > 0) {
        const base = latex.slice(secondOpen + 1, secondClose);
        if (/\\overset(?![a-zA-Z])/.test(base) || hasGuardedToken(base)) return true;
        i = secondClose;
      }
      continue;
    }
    const command = SLOT_COMMANDS.find(
      (token) =>
        token !== "\\overset" &&
        latex.startsWith(token, i) &&
        !/[a-zA-Z]/.test(latex[i + token.length] ?? "")
    );
    if (!command) continue;
    const open = latex.indexOf("{", i + command.length);
    const close = matchingBrace(latex, open);
    if (close < 0) continue;
    if (hasGuardedToken(latex.slice(open + 1, close))) return true;
    i = close;
  }
  return false;
}

function isGuardedInsert(latex: string): boolean {
  return (
    /^(?:\\vert)?\\(?:dot|vec|bar|hat|overline|overrightarrow|overleftarrow|overleftrightarrow|overset)\s*\{/.test(
      latex
    ) ||
    /^\\begin\{cases\}/.test(latex) ||
    /^\{#\?\}\^\{\\(?:prime|circ)\}$/.test(latex) ||
    /^\\(?:equiv|sim|sslash|perp|triangle|square|angle)(?![a-zA-Z])/.test(latex)
  );
}

function prefixEndsStructure(prefix: string): boolean {
  return (
    /\^\{(?:\\prime|\\circ)\}$/.test(prefix) ||
    /\\end\{cases\}$/.test(prefix) ||
    /\\(?:dot|vec|bar|hat|overline|overrightarrow|overleftarrow|overleftrightarrow)\{(?:[^{}]|\\placeholder\{\}|\{\})*\}$/.test(
      prefix
    ) ||
    /\\overset\{[^{}]*\}\{(?:[^{}]|\\placeholder\{\})*\}$/.test(prefix)
  );
}

/** 칸 바로 뒤로 커서를 옮긴다. 프라임·각도는 위첨자 끝까지 간다. */
function exitStructure(field: EditableMathField): boolean {
  const start = field.position;
  field.executeCommand("moveAfterParent");
  if (field.position !== start) return true;

  let previous = field.position;
  for (let step = 0; step < 8; step++) {
    field.executeCommand("moveToNextChar");
    if (field.position === previous) return false;
    previous = field.position;
    if (prefixEndsStructure(field.getValue(0, field.position, "latex"))) return true;
  }
  return false;
}

function isOverfullDotBody(body: string): boolean {
  if (/\\dot(?![a-zA-Z])/.test(body)) return true;
  const normalized = body.replace(/\\placeholder\{\}/g, "P").replace(/\{\}/g, "P");
  const tokens = normalized.match(/\\[a-zA-Z]+|\\.|\{[^{}]*\}|[^\s]/g);
  return (tokens?.length ?? 0) > 1;
}

function hasOverfullDot(latex: string): boolean {
  for (let i = 0; i < latex.length; i++) {
    if (!latex.startsWith("\\dot{", i) && !latex.startsWith("\\dot {", i)) continue;
    const open = latex.indexOf("{", i);
    const close = matchingBrace(latex, open);
    if (close < 0) continue;
    if (isOverfullDotBody(latex.slice(open + 1, close))) return true;
  }
  return false;
}

export function insertIntoMathField(field: EditableMathField, rawLatex: string): void {
  const latex = isCaretInMatrixCell(field) ? displayTopLevelFractions(rawLatex) : rawLatex;
  const guarded = isGuardedInsert(latex);

  for (let attempt = 0; attempt < 4; attempt++) {
    const beforeValue = field.value;
    const beforeSelection = field.selection;
    const nestedBefore = isNestedStructure(beforeValue);
    const overfullBefore = hasOverfullDot(beforeValue);
    field.insert(latex, { focus: true });
    const nestedNow = guarded && !nestedBefore && isNestedStructure(field.value);
    const overfullNow = !overfullBefore && hasOverfullDot(field.value);
    if (!nestedNow && !overfullNow) return;

    field.value = beforeValue;
    field.selection = beforeSelection;
    if (!exitStructure(field)) return;
    skipPairedVert(field, latex);
  }
}

/**
 * `|벡터|` 키를 `|\vec{▢}|` 안에서 또 누르면 벡터 칸만 빠져나와 닫는 `|` 앞에 들어간다.
 * 짝이 되는 `|`까지 넘어가야 `|a||b|`처럼 나란히 놓인다.
 */
function skipPairedVert(field: EditableMathField, latex: string): void {
  if (!latex.startsWith("\\vert\\vec")) return;
  const position = field.position;
  const before = field.getValue(0, position, "latex");
  if (!/\\vert\\vec\{(?:[^{}]|\\placeholder\{\}|\{\})*\}$/.test(before)) return;
  if (!field.getValue(position, position + 1, "latex").startsWith("\\vert")) return;
  field.executeCommand("moveToNextChar");
}

/**
 * 행렬 칸 안의 분수는 `\frac`(본문 크기 아래 첨자 크기)가 아니라 `\dfrac` 크기로 보여야 한다.
 * `\frac{..}{..}` 가운데 다른 분수 안에 들어 있지 않은 것만 `\dfrac`로 바꾼다.
 * 안쪽 분수까지 키우면 분자·분모가 오히려 커 보인다.
 */
function displayTopLevelFractions(latex: string): string {
  const fraction = /\\([dt]?)frac(?![a-zA-Z])/g;
  let result = "";
  let i = 0;
  let match: RegExpExecArray | null;
  while ((match = fraction.exec(latex))) {
    // `\dfrac`·`\tfrac`는 그대로 두되, 인자 안의 분수가 바깥으로 오인되지 않게 함께 건너뛴다.
    result += latex.slice(i, match.index) + (match[1] ? match[0] : "\\dfrac");
    i = match.index + match[0].length;
    for (let arg = 0; arg < 2; arg++) {
      let open = i;
      while (/\s/.test(latex[open] ?? "")) open += 1;
      if (latex[open] !== "{") break;
      const close = matchingBrace(latex, open);
      if (close < 0) break;
      result += latex.slice(i, close + 1);
      i = close + 1;
    }
    fraction.lastIndex = i;
  }
  return result + latex.slice(i);
}

const MATRIX_ENV_RE = /\\begin\{([pbBvV]?matrix)\}/g;

/** 행렬 환경 안의 분수를 `\dfrac`로. 환경 밖은 건드리지 않는다. */
function displayFractionsInMatrices(latex: string): string {
  let result = "";
  let last = 0;
  let match: RegExpExecArray | null;
  MATRIX_ENV_RE.lastIndex = 0;
  while ((match = MATRIX_ENV_RE.exec(latex))) {
    const bodyStart = match.index + match[0].length;
    const endToken = `\\end{${match[1]}}`;
    const bodyEnd = latex.indexOf(endToken, bodyStart);
    if (bodyEnd < 0) break;
    result +=
      latex.slice(last, bodyStart) + displayTopLevelFractions(latex.slice(bodyStart, bodyEnd));
    last = bodyEnd;
    MATRIX_ENV_RE.lastIndex = bodyEnd;
  }
  return result + latex.slice(last);
}

/** 커서가 행렬 칸 안이고 다른 분수 안은 아닐 때. 모델을 읽을 수 없으면 false. */
function isCaretInMatrixCell(field: EditableMathField): boolean {
  const model = readModel(field);
  if (!model) return false;
  const position = field.position;
  if (position < 0 || position > model.lastOffset) return false;
  for (let atom: ModelAtom | null | undefined = model.at(position); atom; atom = atom.parent) {
    if (atom.type === "genfrac") return false;
    if (atom.type === "array") return true;
  }
  return false;
}

interface ModelAtom {
  type: string;
  command?: string;
  parent?: ModelAtom | null;
  parentBranch?: unknown;
  superscript?: ModelAtom[];
  branches?: string[];
  captureSelection?: boolean;
  skipBoundary?: boolean;
  isFirstSibling?: boolean;
  isLastSibling?: boolean;
}

interface MathModel {
  lastOffset: number;
  at: (offset: number) => ModelAtom;
  offsetOf: (atom: ModelAtom) => number;
  setPositionHandlingPlaceholder?: (offset: number) => void;
}

/** MathLive 내부 모델. 공개 API에 없어 없거나 모양이 다르면 null이고, 그땐 문자열 기반 보정으로 돌아간다. */
function readModel(field: EditableMathField): MathModel | null {
  const model = (field as unknown as { _mathfield?: { model?: Partial<MathModel> } })._mathfield
    ?.model;
  if (
    !model ||
    typeof model.at !== "function" ||
    typeof model.offsetOf !== "function" ||
    typeof model.lastOffset !== "number"
  ) {
    return null;
  }
  return model as MathModel;
}

/** 본문 위치를 건너뛰게 하는 accent 원자(`\vec`, `\bar`, `\hat`, `\dot` 등). */
function isAccentAtom(atom: ModelAtom | null | undefined): boolean {
  return !!atom && atom.type === "accent" && atom.captureSelection === true;
}

/**
 * MathLive의 `isValidPosition`에서 accent 조상만 허용으로 바꾼 판정.
 * 기본 판정은 captureSelection 조상이 하나라도 있으면 그 안의 위치를 모두 무효로 본다.
 * accent 본문 안(분수 등 중첩 구조 포함)은 다른 구조와 똑같이 드나들 수 있어야 하므로 accent만 예외로 둔다.
 */
function isValidPositionInAccent(model: MathModel, pos: number): boolean {
  const atom = model.at(pos);
  for (let parent: ModelAtom | null | undefined = atom.parent; parent; parent = parent.parent) {
    if (parent.captureSelection && !isAccentAtom(parent)) return false;
  }
  // accent는 skipBoundary라 본문 처음·끝 위치도 무효지만, 본문 안팎 경계를 직접 다루므로 예외다.
  if (atom.parent?.skipBoundary && !isAccentAtom(atom.parent)) {
    if (!atom.isFirstSibling && atom.isLastSibling) return false;
    if (atom.type === "first") return false;
  }
  return true;
}

function isInsideAccent(atom: ModelAtom): boolean {
  for (let parent: ModelAtom | null | undefined = atom.parent; parent; parent = parent.parent) {
    if (isAccentAtom(parent)) return true;
  }
  return false;
}

/**
 * accent 본문 안팎을 한 칸씩 이동한다. MathLive는 본문 위치를 모두 무효로 보고 건너뛴다.
 * 이동 방향의 다음 위치가 accent 본문 안이거나 지금 본문 안이면 직접 옮기고,
 * 본문과 무관한 이동은 false를 돌려 기본 이동에 맡긴다.
 * 원자 순서는 `first, 본문…, accent`라 accent 오프셋이 곧 "accent 뒤"다.
 * 빈 칸(placeholder)은 기본 이동과 같이 도착하면 선택되고, 선택된 채 이동하면 칸 끝에서 출발한다.
 */
function moveAccentBody(
  field: EditableMathField,
  model: MathModel,
  command: "moveToPreviousChar" | "moveToNextChar"
): boolean {
  const forward = command === "moveToNextChar";
  const origin = resolveMoveOrigin(field, model, forward);
  if (origin === null) return false;

  let target = origin;
  do {
    target += forward ? 1 : -1;
  } while (target >= 0 && target <= model.lastOffset && !isValidPositionInAccent(model, target));
  if (target < 0 || target > model.lastOffset) return false;

  if (!isInsideAccent(model.at(origin)) && !isInsideAccent(model.at(target))) return false;

  moveTo(field, model, target);
  return true;
}

/**
 * 이동을 시작할 위치. 범위 선택은 기본 이동이 한쪽 끝으로 접으므로 맡기고(null),
 * 빈 칸(placeholder) 선택만 직접 다룬다. 선택된 칸에서는 이동 방향 쪽 끝에서 출발한다.
 */
function resolveMoveOrigin(
  field: EditableMathField,
  model: MathModel,
  forward: boolean
): number | null {
  const [range] = field.selection.ranges;
  let origin = field.position;
  if (range && range[0] !== range[1]) {
    const isPlaceholder = range[1] - range[0] === 1 && model.at(range[1]).type === "placeholder";
    if (!isPlaceholder) return null;
    origin = forward ? range[1] : range[0];
  }
  if (origin < 0 || origin > model.lastOffset) return null;
  return origin;
}

/** 기본 이동처럼 도착한 곳이 빈 칸이면 선택한다. */
function moveTo(field: EditableMathField, model: MathModel, target: number): void {
  if (model.setPositionHandlingPlaceholder) {
    model.setPositionHandlingPlaceholder(target);
    // 모델만 바꾸면 화면이 다시 그려지지 않는다. 공개 setter로 한 번 더 넣어 갱신시킨다.
    const selection = field.selection;
    field.selection = selection;
  } else {
    field.position = target;
  }
}

/** 윗첨자가 `°`(`^{\circ}`)나 `′`(`^{\prime}`) 하나뿐인 첨자 원자. 각도·프라임 키가 만든다. */
function isMarkSuperscript(atom: ModelAtom | null | undefined): atom is ModelAtom {
  if (!atom || atom.type !== "subsup") return false;
  const branches = atom.branches;
  const superscript = atom.superscript;
  if (!branches || branches.length !== 1 || branches[0] !== "superscript") return false;
  if (!superscript || superscript.length !== 2) return false;
  return superscript[1].command === "\\circ" || superscript[1].command === "\\prime";
}

/**
 * 각도·프라임 윗첨자는 `밑 | ° |` 사이의 중간 정지(윗첨자 안)를 건너뛰고 한 번에 넘는다.
 * 중간에 멈추면 거기서 같은 키를 또 눌러 `^{▢^{\circ}\circ}`처럼 겹치기 쉽다.
 * 오프셋은 `first, °, subsup` 순이라 subsup 오프셋이 곧 "윗첨자 뒤"다.
 */
function moveMarkSuperscript(
  field: EditableMathField,
  model: MathModel,
  command: "moveToPreviousChar" | "moveToNextChar"
): boolean {
  const forward = command === "moveToNextChar";
  const origin = resolveMoveOrigin(field, model, forward);
  if (origin === null) return false;
  const mark = markSuperscriptAt(model, origin, forward);
  if (!mark) return false;

  const { before, after } = markSuperscriptRange(model, mark);
  moveTo(field, model, forward ? after : before);
  return true;
}

/** `origin`에서 `forward` 방향으로 닿는 각도·프라임 윗첨자. 윗첨자 안에 있으면 그 윗첨자다. */
function markSuperscriptAt(model: MathModel, origin: number, forward: boolean): ModelAtom | null {
  const here = model.at(origin);
  if (isMarkSuperscript(here.parent)) return here.parent;
  if (forward) {
    const next = origin + 1 <= model.lastOffset ? model.at(origin + 1) : null;
    return next && next.type === "first" && isMarkSuperscript(next.parent) ? next.parent : null;
  }
  return isMarkSuperscript(here) ? here : null;
}

/** 윗첨자 앞(밑 뒤)과 뒤 위치. `first, °, subsup` 순이라 subsup 오프셋이 뒤 위치다. */
function markSuperscriptRange(
  model: MathModel,
  mark: ModelAtom
): { before: number; after: number } {
  const after = model.offsetOf(mark);
  return { before: after - (mark.superscript?.length ?? 0) - 1, after };
}

/**
 * `30°`에서 지우기를 누르면 MathLive는 °를 윗첨자에서 꺼내 보통 글자로 만들고 한 번 더 눌러야 지워져
 * 세 번을 눌러야 한다. 각도·프라임 윗첨자는 지우기 한 번에 통째로 지운다.
 */
function deleteMarkSuperscript(field: EditableMathField, model: MathModel): boolean {
  const [range] = field.selection.ranges;
  if (range && range[0] !== range[1]) return false;
  const origin = field.position;
  if (origin < 0 || origin > model.lastOffset) return false;
  const mark = markSuperscriptAt(model, origin, false);
  if (!mark) return false;

  const { before, after } = markSuperscriptRange(model, mark);
  field.selection = { ranges: [[before, after]], direction: "backward" };
  field.executeCommand("deleteBackward");
  const rebuilt = readModel(field);
  if (rebuilt && before <= rebuilt.lastOffset) moveTo(field, rebuilt, before);
  return true;
}

/** 본문 하나뿐인 위 선·화살표. 원자 type이 제각각이라 명령으로 가른다. */
const OVER_BODY_COMMANDS = new Set([
  "\\overline",
  "\\overrightarrow",
  "\\overleftarrow",
  "\\overleftrightarrow",
]);

/**
 * 본문을 글자 단위로 지우다 비면 `\bar{}`·`\overline{}`만 남아 선 하나가 덩그러니 보이고 더 지워지지도 않는다.
 * 키를 막 눌렀을 때처럼 빈 칸을 다시 세워, 한 번 더 지우면 구조 전체가 지워지게 한다.
 * accent(`\bar` 등)와 위·아래 선·화살표(`\overline`, `\overrightarrow` 등)의 본문이 대상이다.
 */
function restoreEmptyAccentBody(field: EditableMathField): void {
  const model = readModel(field);
  if (!model) return;
  const position = field.position;
  if (position < 0 || position > model.lastOffset) return;
  const here = model.at(position);
  const owner = here.parent;
  if (here.type !== "first" || !owner) return;
  if (!isAccentAtom(owner) && !(owner.command && OVER_BODY_COMMANDS.has(owner.command))) return;
  if (here.parentBranch !== "body") return;
  if (model.offsetOf(owner) !== position + 1) return;
  field.insert("#?", { focus: true });
}

function moveHorizontally(
  field: EditableMathField,
  command: "moveToPreviousChar" | "moveToNextChar"
): void {
  const model = readModel(field);
  if (
    model &&
    (moveAccentBody(field, model, command) || moveMarkSuperscript(field, model, command))
  )
    return;

  const from = field.position;
  field.executeCommand(command);
  const to = field.position;
  const start = Math.min(from, to);
  const end = Math.max(from, to);
  const crossed = field.getValue(start, end, "latex");
  if (!ACCENT_ATOM_RE.test(crossed)) return;

  const emptyBody = crossed.includes("\\placeholder{}");
  if (command === "moveToNextChar") {
    field.position = start + 1;
    if (emptyBody) field.selection = { ranges: [[start + 1, start + 2]], direction: "none" };
    return;
  }
  field.position = end - 1;
  if (emptyBody) field.selection = { ranges: [[end - 2, end - 1]], direction: "none" };
}

/** 단일 토큰: 숫자 한 자리, 문자 하나, 또는 `\command` 하나. MathLive가 이 인자들의 중괄호를 뺀다. */
const SINGLE_TOKEN = "(\\\\[a-zA-Z]+|[0-9A-Za-z])";

/** 뷰어 insert가 `\cmd{#?}` 형태인 명령. MathLive가 단일 토큰 인자의 중괄호를 빼면 되돌린다. */
const SINGLE_ARG_COMMANDS = [
  "sqrt",
  "dot",
  "vec",
  "bar",
  "hat",
  "overline",
  "overrightarrow",
  "overleftarrow",
  "overleftrightarrow",
  "sin",
  "cos",
  "tan",
  "sec",
  "csc",
  "cot",
  "log",
  "ln",
] as const;

/** `\sqrt2` → `\sqrt{2}`, `\dot x` → `\dot{x}` 처럼 `\cmd` 바로 뒤의 단일 토큰 인자를 감싼다. */
function braceSingleArgCommand(latex: string): string {
  const names = SINGLE_ARG_COMMANDS.join("|");
  return latex.replace(
    new RegExp(`\\\\(${names})(?![a-zA-Z])\\s*${SINGLE_TOKEN}`, "g"),
    "\\$1{$2}"
  );
}

/** 접두 그룹을 가진 명령의 단일 토큰 본문 인자를 감싼다: n제곱근, overset, 밑 있는 log. */
function braceTrailingArg(latex: string): string {
  return latex
    .replace(new RegExp(`(\\\\sqrt\\[[^\\]]*\\])\\s*${SINGLE_TOKEN}`, "g"), "$1{$2}")
    .replace(new RegExp(`(\\\\overset\\{[^{}]*\\})\\s*${SINGLE_TOKEN}`, "g"), "$1{$2}")
    .replace(new RegExp(`(\\\\log_\\{[^{}]*\\})\\s*${SINGLE_TOKEN}`, "g"), "$1{$2}");
}

/** `\frac12` → `\frac{1}{2}`, `\frac a b`·`\frac{ab}c` 등 단일 토큰 인자를 감싼다. */
function braceFracArgs(latex: string): string {
  const cmd = "(dfrac|tfrac|dbinom|tbinom|binom|frac)";
  return latex
    .replace(new RegExp(`\\\\${cmd}\\s*${SINGLE_TOKEN}\\s*${SINGLE_TOKEN}`, "g"), "\\$1{$2}{$3}")
    .replace(new RegExp(`\\\\${cmd}(\\{[^{}]*\\})\\s*${SINGLE_TOKEN}`, "g"), "\\$1$2{$3}")
    .replace(new RegExp(`\\\\${cmd}\\s*${SINGLE_TOKEN}(\\{[^{}]*\\})`, "g"), "\\$1{$2}$3");
}

/** MathLive가 `^\prime `처럼 중괄호 없이 내보내는 위첨자를 키 형태로 되돌린다. */
function bracePrimeAndCirc(latex: string): string {
  return latex.replace(/\^\\prime\s*/g, "^{\\prime}").replace(/\^\\circ\s*/g, "^{\\circ}");
}

/** 위·아래 한계(`_{}`·`^{}`)를 기호 위아래에 쌓는 연산자. */
const LIMITS_OPERATORS = new Set([
  "\\sum",
  "\\prod",
  "\\coprod",
  "\\bigcup",
  "\\bigcap",
  "\\lim",
  "\\limsup",
  "\\liminf",
  "\\max",
  "\\min",
  "\\sup",
  "\\inf",
]);

/**
 * `2^3` → `{2}^{3}`, `2_3` → `{2}_{3}`, `x^n` → `{x}^{n}`.
 * 이미 `{2}^{3}`이면 밑 앞의 `{` 때문에 다시 감싸지 않는다.
 */
function braceScript(latex: string, op: "^" | "_"): string {
  const marker = op === "^" ? "\\^" : "_";
  const withArgBraces = latex.replace(
    new RegExp(`${marker}(?!\\{)${SINGLE_TOKEN}(?![0-9A-Za-z])`, "g"),
    `${op}{$1}`
  );
  return withArgBraces.replace(
    new RegExp(`(^|[^\\\\{])(\\d+(?:\\.\\d+)?|[A-Za-z]|\\\\[a-zA-Z]+)${marker}\\{`, "g"),
    (match, prefix: string, base: string) =>
      // 위·아래 한계를 쌓는 연산자는 `{\sum}`으로 감싸면 일반 글자처럼 오른쪽에 붙으므로 그대로 둔다.
      LIMITS_OPERATORS.has(base) ? match : `${prefix}{${base}}${op}{`
  );
}

/**
 * MathLive placeholder를 키 insert와 같은 `#?`로 남긴다.
 * `{}`로 지우면 다시 열 때 빈 칸 선택이 사라져 수정이 불편하다.
 */
function replacePlaceholders(latex: string): string {
  return latex
    .replace(/\{\\placeholder(?:\[[^\]]*\])?\{\}\}/g, "{#?}")
    .replace(/\\placeholder(?:\[[^\]]*\])?\{\}/g, "#?");
}

/**
 * 저장된 수식을 MathLive 편집용으로 만든다.
 * 예전 커밋이 남긴 빈 `{}`와 MathLive `\placeholder{}`를 `#?`로 되살린다.
 */
export function latexForMathFieldEditing(latex: string): string {
  return (
    latex
      .replace(/\\placeholder(?:\[[^\]]*\])?\{\}/g, "#?")
      // `{}_{n}P_{r}`처럼 첨자의 밑으로 붙인 빈 그룹은 빈 칸이 아니므로 그대로 둔다.
      .replace(/\{\}(?![_^])/g, "{#?}")
  );
}

function tightenCases(latex: string): string {
  return latex.replace(
    /\\begin\{cases\}([\s\S]*?)\\end\{cases\}/g,
    (_match, body: string) => `\\begin{cases}${body.replace(/\s*\\\\\s*/g, "\\\\")}\\end{cases}`
  );
}

/**
 * 경우의 수 `{}_{n}P_{r}`·`C`·`H`·`\Pi`.
 * 키 insert는 `\mathrm`인데 MathLive가 저장할 때 빼서 MathJax에서 기울어지므로 되돌린다.
 */
function restoreMathrmComboLetters(latex: string): string {
  return latex.replace(
    /(\{\}_\{(?:[^{}]|\{[^{}]*\})*\})(?:\\mathrm\{)?(?:\{)?(\\Pi|[PCH])(?:\})?(?=_\{)/g,
    "$1\\mathrm{$2}"
  );
}

/** 닫을 때 MathLive가 줄인 중괄호·placeholder를 키 insert(`#?`) 형태로 되돌린다. */
export function normalizeCommittedMathLatex(latex: string): string {
  let braced = bracePrimeAndCirc(latex);
  braced = braceSingleArgCommand(braced);
  braced = braceTrailingArg(braced);
  braced = braceFracArgs(braced);
  braced = braceScript(braceScript(braced, "^"), "_");
  braced = restoreMathrmComboLetters(braced);
  braced = displayFractionsInMatrices(braced);
  return tightenCases(replacePlaceholders(braced));
}

export function runMathFieldCommand(
  field: EditableMathField,
  command: string | [string, ...unknown[]]
): void {
  if (command === "moveToPreviousChar" || command === "moveToNextChar") {
    moveHorizontally(field, command);
    return;
  }
  if (command === "deleteBackward") {
    const model = readModel(field);
    if (model && deleteMarkSuperscript(field, model)) return;
    field.executeCommand(command);
    restoreEmptyAccentBody(field);
    return;
  }
  field.executeCommand(command);
}
