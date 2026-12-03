export type GapSelectionsByResponse = Record<string, Record<string, string>>;

export interface SharedGapAssignResult {
  next: GapSelectionsByResponse;
  changedResponseIds: string[];
}

/** 속성이 없으면 1(한 번만). 0과 파싱 실패는 무제한. */
export function parseGapMatchMax(raw: string | null | undefined): number {
  if (raw === null || raw === undefined) return 1;
  return Number.parseInt(raw, 10) || 0;
}

export function sameGapSelections(a: Record<string, string>, b: Record<string, string>): boolean {
  const aKeys = Object.keys(a);
  const bKeys = Object.keys(b);
  return aKeys.length === bKeys.length && bKeys.every((key) => a[key] === b[key]);
}

export function sharedChoiceUsage(
  selectionsByResponse: GapSelectionsByResponse,
  choiceId: string
): number {
  let count = 0;
  for (const selections of Object.values(selectionsByResponse)) {
    for (const placed of Object.values(selections)) {
      if (placed === choiceId) count += 1;
    }
  }
  return count;
}

export function isSharedChoiceExhausted(
  selectionsByResponse: GapSelectionsByResponse,
  choiceId: string,
  matchMax: number
): boolean {
  if (matchMax === 0) return false;
  return sharedChoiceUsage(selectionsByResponse, choiceId) >= matchMax;
}

function cloneSelections(source: GapSelectionsByResponse): GapSelectionsByResponse {
  const next: GapSelectionsByResponse = {};
  for (const [responseId, selections] of Object.entries(source)) {
    next[responseId] = { ...selections };
  }
  return next;
}

function changedResponseIds(
  previous: GapSelectionsByResponse,
  next: GapSelectionsByResponse
): string[] {
  const ids = new Set([...Object.keys(previous), ...Object.keys(next)]);
  return [...ids].filter(
    (responseId) => !sameGapSelections(previous[responseId] ?? {}, next[responseId] ?? {})
  );
}

/**
 * 소문항 전체에 보기를 배치한다.
 * - 0: 다른 빈칸의 같은 보기는 유지한다. 드래그 출발 빈칸만 비운다.
 * - 1: 다른 응답의 같은 보기를 비운 뒤 대상 빈칸으로 옮긴다.
 * - 1보다 크면 전체 사용 수가 최대치일 때 배치하지 않는다.
 */
export function assignSharedGapChoice(
  selectionsByResponse: GapSelectionsByResponse,
  responseId: string,
  gapId: string,
  choiceId: string,
  matchMax: number,
  sourceGapId?: string
): SharedGapAssignResult | null {
  const next = cloneSelections(selectionsByResponse);
  next[responseId] ??= {};

  if (sourceGapId) {
    for (const selections of Object.values(next)) {
      if (sourceGapId in selections) delete selections[sourceGapId];
    }
  }

  if (matchMax !== 0) {
    let countExcludingTarget = 0;
    for (const [candidateResponseId, selections] of Object.entries(next)) {
      for (const [candidateGapId, placed] of Object.entries(selections)) {
        if (candidateResponseId === responseId && candidateGapId === gapId) continue;
        if (placed === choiceId) countExcludingTarget += 1;
      }
    }
    if (countExcludingTarget >= matchMax) {
      if (matchMax !== 1) return null;
      for (const [candidateResponseId, selections] of Object.entries(next)) {
        for (const candidateGapId of Object.keys(selections)) {
          if (candidateResponseId === responseId && candidateGapId === gapId) continue;
          if (selections[candidateGapId] === choiceId) delete selections[candidateGapId];
        }
      }
    }
  }

  next[responseId][gapId] = choiceId;
  return { next, changedResponseIds: changedResponseIds(selectionsByResponse, next) };
}

export function clearSharedGapChoice(
  selectionsByResponse: GapSelectionsByResponse,
  responseId: string,
  gapId: string
): SharedGapAssignResult {
  if (!selectionsByResponse[responseId]?.[gapId]) {
    return { next: selectionsByResponse, changedResponseIds: [] };
  }
  const next = cloneSelections(selectionsByResponse);
  delete next[responseId][gapId];
  return { next, changedResponseIds: [responseId] };
}
