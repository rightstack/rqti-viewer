export const TABLE_MAX_ROWS = 20;
export const TABLE_GRID_ROWS = 8;
export const TABLE_MAX_COLUMNS = 10;
export const TABLE_MAX_WIDTH = 520;
export const TABLE_MIN_COLUMN_WIDTH = 24;
export const TABLE_MIN_ROW_HEIGHT = 32;

export const TABLE_DEFAULT_ROWS = 2;
export const TABLE_DEFAULT_COLUMNS = 2;
export const TABLE_DEFAULT_SHADING = "white";

export const TABLE_COLUMN_INSERT_MESSAGES = {
  measure: "기존 입력칸의 너비를 측정할 수 없습니다. 잠시 후 다시 시도하세요.",
  width:
    "기존 입력칸에 필요한 최소 너비를 확보할 수 없어 열을 추가할 수 없습니다. 표 너비를 늘린 후 다시 시도하세요.",
};

export const TABLE_MERGE_DESCRIPTIONS = {
  ready: "선택한 셀을 병합할 수 있습니다",
  "no-range": "병합할 셀을 두 개 이상 선택하세요",
  "single-cell": "병합할 셀을 두 개 이상 선택하세요",
  "invalid-range": "같은 표 안에서 병합할 셀을 다시 선택하세요",
  "invalid-table": "표의 셀 구조를 확인하세요",
  "partial-merged-cell": "기존 병합 셀을 모두 포함하도록 선택하세요",
  "read-only": "읽기 전용 표는 병합할 수 없습니다",
  "needs-rows": "세로 병합은 두 행 이상 선택하세요",
  "needs-columns": "가로 병합은 두 열 이상 선택하세요",
  "cross-column-merge": "여러 열에 걸친 셀을 먼저 병합 해제하세요",
  "cross-row-merge": "여러 행에 걸친 셀을 먼저 병합 해제하세요",
  "creates-empty-row": "병합하면 셀이 시작하지 않는 행이 생겨 병합할 수 없습니다",
  "already-merged": "선택한 방향으로 이미 병합되어 있습니다",
};

export const TABLE_MERGE_MODES = [
  { mode: "all", label: "전체 병합" },
  { mode: "vertical", label: "세로 병합" },
  { mode: "horizontal", label: "가로 병합" },
] as const;

export const TABLE_SPLIT_DESCRIPTIONS = {
  ...TABLE_MERGE_DESCRIPTIONS,
  ready: "선택한 셀의 병합을 해제합니다",
  "no-range": "병합 해제할 셀을 선택하세요",
  "single-cell": "병합 해제할 셀을 선택하세요",
  "no-merged-cell": "병합 해제할 셀을 선택하세요",
  "invalid-range": "같은 표 안에서 병합 해제할 셀을 다시 선택하세요",
  "read-only": "읽기 전용 표는 병합 해제할 수 없습니다",
};
