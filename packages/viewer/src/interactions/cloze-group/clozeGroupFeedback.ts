import { stripOuterMathDelimiters } from "../../utils/latex";
import { clozeGroupIgnoresAnswerOrder } from "./clozeGroupFields";

const GROUP_MATCH_CLASS = "rightstack.cloze.group-match";

type MatchFlags = {
  ignoreCase: boolean;
  ignoreSpaces: boolean;
  ignorePunctuation: boolean;
  numericComparison: boolean;
  tolerance: number | null;
};

type GroupMatchSpec = MatchFlags & {
  ignoreAnswerOrder: boolean;
  /** 정답 칸마다 대표 답과 중복 답. */
  items: string[][];
};

function answerList(raw: unknown): string[] {
  const values = Array.isArray(raw) ? raw : [raw];
  return values.filter(
    (value): value is string => typeof value === "string" && value.trim() !== ""
  );
}

function finiteNumber(raw: unknown): number | null {
  return typeof raw === "number" && Number.isFinite(raw) ? raw : null;
}

function slotValues(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((entry) => {
    if (typeof entry === "string") return answerList(entry);
    if (entry && typeof entry === "object" && "value" in entry) {
      return answerList((entry as { value?: unknown }).value);
    }
    return [];
  });
}

function elementsNamed(root: Document | Element, name: string): Element[] {
  const found: Element[] = [];
  const nodes = root.getElementsByTagName("*");
  for (let index = 0; index < nodes.length; index++) {
    const node = nodes[index];
    if (node.localName.toLowerCase() === name) found.push(node);
  }
  return found;
}

function readGroupMatch(element: Element, responseIdentifier: string): GroupMatchSpec | null {
  const doc = element.ownerDocument;
  if (!doc || responseIdentifier === "") return null;

  for (const operator of elementsNamed(doc, "qti-custom-operator")) {
    const className = operator.getAttribute("class") ?? "";
    if (!className.split(/\s+/).includes(GROUP_MATCH_CLASS)) continue;
    const variable = elementsNamed(operator, "qti-variable").find(
      (node) => node.getAttribute("identifier") === responseIdentifier
    );
    if (!variable) continue;

    const text = elementsNamed(operator, "qti-base-value")[0]?.textContent?.trim() ?? "";
    if (text === "") return null;
    try {
      const parsed = JSON.parse(text) as {
        ignoreAnswerOrder?: unknown;
        ignoreCase?: unknown;
        ignoreSpaces?: unknown;
        ignorePunctuation?: unknown;
        numericComparison?: unknown;
        tolerance?: unknown;
        items?: unknown;
      };
      const items = Array.isArray(parsed.items) ? parsed.items.map(slotValues) : [];
      if (items.length === 0 || items.every((slot) => slot.length === 0)) return null;
      return {
        ignoreAnswerOrder: parsed.ignoreAnswerOrder === true,
        ignoreCase: parsed.ignoreCase === true,
        ignoreSpaces: parsed.ignoreSpaces === true,
        ignorePunctuation: parsed.ignorePunctuation === true,
        numericComparison: parsed.numericComparison === true,
        tolerance: finiteNumber(parsed.tolerance),
        items,
      };
    } catch {
      return null;
    }
  }
  return null;
}

/** 연산자가 없으면 대표 정답 배열을 본다. 무순 여부는 인터랙션 속성만 따른다. */
function orderedFallback(
  element: Element,
  correctAnswers: Record<string, unknown> | undefined,
  responseIdentifier: string
): GroupMatchSpec | null {
  const values = answerList(correctAnswers?.[responseIdentifier]);
  if (values.length === 0) return null;
  return {
    ignoreAnswerOrder: clozeGroupIgnoresAnswerOrder(element),
    ignoreCase: false,
    ignoreSpaces: false,
    ignorePunctuation: false,
    numericComparison: false,
    tolerance: null,
    items: values.map((value) => [value]),
  };
}

function normalizeText(value: string, flags: MatchFlags): string {
  let text = stripOuterMathDelimiters(value);
  if (flags.ignoreCase) text = text.toLowerCase();
  if (flags.ignorePunctuation) text = text.replace(/\p{P}/gu, "");
  if (flags.ignoreSpaces) text = text.replace(/\s+/gu, "");
  return text;
}

function answersEqual(input: string, candidate: string, flags: MatchFlags): boolean {
  if (flags.numericComparison) {
    const left = Number(stripOuterMathDelimiters(input));
    const right = Number(stripOuterMathDelimiters(candidate));
    if (Number.isFinite(left) && Number.isFinite(right)) {
      return Math.abs(left - right) <= (flags.tolerance ?? 0);
    }
  }
  return normalizeText(input, flags) === normalizeText(candidate, flags);
}

function slotAccepts(input: string, slot: string[] | undefined, flags: MatchFlags): boolean {
  return slot?.some((candidate) => answersEqual(input, candidate, flags)) ?? false;
}

/** 칸 수와 값이 모두 맞을 때만 그룹 전체가 정답이다. 하나라도 어긋나면 모든 칸이 오답이다. */
function groupIsCorrect(values: readonly string[], spec: GroupMatchSpec): boolean {
  const filled = (value: string) => value.trim() !== "";
  if (values.length !== spec.items.length || values.some((value) => !filled(value))) return false;

  if (!spec.ignoreAnswerOrder) {
    return values.every((value, index) => slotAccepts(value, spec.items[index], spec));
  }

  const matched = new Map<number, number>();
  const match = (inputIndex: number, visited: Set<number>): boolean => {
    for (let answerIndex = 0; answerIndex < spec.items.length; answerIndex++) {
      if (
        visited.has(answerIndex) ||
        !slotAccepts(values[inputIndex], spec.items[answerIndex], spec)
      )
        continue;
      visited.add(answerIndex);
      const previous = matched.get(answerIndex);
      if (previous === undefined || match(previous, visited)) {
        matched.set(answerIndex, inputIndex);
        return true;
      }
    }
    return false;
  };
  values.forEach((_, index) => match(index, new Set()));
  return matched.size === spec.items.length;
}

function fieldFeedback(values: readonly string[], spec: GroupMatchSpec): boolean[] {
  const correct = groupIsCorrect(values, spec);
  return values.map(() => correct);
}

export function getClozeGroupFieldFeedback({
  element,
  responseIdentifier,
  values,
  correctAnswers,
}: {
  element: Element;
  responseIdentifier: string;
  values: readonly string[];
  correctAnswers?: Record<string, unknown>;
}): Array<boolean | undefined> {
  const spec =
    readGroupMatch(element, responseIdentifier) ??
    orderedFallback(element, correctAnswers, responseIdentifier);
  if (!spec) return values.map(() => undefined);
  return fieldFeedback(values, spec);
}
