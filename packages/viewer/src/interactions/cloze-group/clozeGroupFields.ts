import type { ResponseValueMap } from "../../types";

export const CLOZE_GROUP_INPUT_TYPE = "cloze-group-input";
export const CLOZE_GROUP_MAX_FIELDS = 20;

export function clozeGroupInitialCount(element: Element): number {
  const raw = Number.parseInt(element.getAttribute("data-initial-input-count") ?? "1", 10);
  if (!Number.isFinite(raw)) return 1;
  return Math.min(CLOZE_GROUP_MAX_FIELDS, Math.max(1, raw));
}

export function clozeGroupShowsAnswerBlanks(element: Element): boolean {
  return element.getAttribute("data-show-answer-blanks") !== "false";
}

/** 값이 true일 때만 무순이다. 속성이 없으면 유순이다. */
export function clozeGroupIgnoresAnswerOrder(element: Element): boolean {
  return element.getAttribute("data-ignore-answer-order") === "true";
}

export function clozeGroupExpectedLength(element: Element): number | undefined {
  const raw = element.getAttribute("data-cloze-group-settings");
  if (!raw) return undefined;
  try {
    const parsed = JSON.parse(raw) as { expectedLength?: unknown };
    const length = Number(parsed.expectedLength);
    return Number.isFinite(length) ? length : undefined;
  } catch {
    return undefined;
  }
}

function responseStrings(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((value) => String(value));
}

export function readClozeGroupValues(
  responses: ResponseValueMap | undefined,
  responseIdentifier: string,
  count: number,
  fixed = false
): string[] {
  const restored = responseStrings(responses?.[responseIdentifier]).slice(
    0,
    CLOZE_GROUP_MAX_FIELDS
  );
  const minimum = Math.min(CLOZE_GROUP_MAX_FIELDS, Math.max(1, count));
  // 응답이 있으면 그 배열 길이만큼 연다. 없을 때만 초기 칸 수를 쓴다.
  const size =
    restored.length > 0 ? (fixed ? restored.length : Math.max(minimum, restored.length)) : minimum;
  return Array.from({ length: size }, (_, index) => restored[index] ?? "");
}

export function clozeGroupResponseValue(values: readonly string[]): string[] {
  if (values.some((value) => value.trim() === "")) return [];
  return values.map((value) => value.trim());
}
