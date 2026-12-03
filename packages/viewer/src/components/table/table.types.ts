/** 뷰어는 셀 내용을 공통 XML 파서로 그린다. 크기 계산에는 구조만 필요하다. */
interface TableContentNode {
  type: string;
  children: Array<TableContentNode | { text: string }>;
  align?: "left" | "center" | "right" | "justify";
}

export interface CreateTableOptions {
  rowCount?: number;
  columnCount?: number;
  /** 편집 영역의 px 너비. 최소 열 너비와 최대 표 너비 범위로 보정한다. */
  width?: number;
}

/** 에디터 인스턴스별 임시 선택 상태. 표 JSON에는 저장하지 않는다. */
export interface TableSelectionState {
  /** 문서 전체 선택의 표시 상태. 셀 범위 작업 대상으로 사용하지 않는다. */
  documentSelected: boolean;
  /** 외곽/라벨로 선택한 표 블록. 셀 편집/셀 범위와 분리한다. */
  blockTableId: string | null;
  activeTableId: string | null;
  activeCell: TableCellPosition | null;
  cellRange: TableCellRange | null;
}

/** 현재 셀의 식별자와 위치. 행·논리 열은 0부터 시작하며 Slate 경로는 보관하지 않는다. */
export interface TableCellPosition {
  tableId: string;
  rowId: string;
  cellId: string;
  rowIndex: number;
  columnIndex: number;
}

export type TableCellReference = Pick<TableCellPosition, "tableId" | "cellId">;

export type TableMergeMode = "all" | "vertical" | "horizontal";

/** 0부터 시작하는 논리 좌표. 끝 행·열을 포함한다. */
export interface TableCellRangeBounds {
  startRow: number;
  endRow: number;
  startColumn: number;
  endColumn: number;
}

/** 텍스트 선택과 별개인 셀 범위 선택. anchor·focus는 선택 방향을 유지한다. */
export interface TableCellRange {
  tableId: string;
  anchor: TableCellPosition;
  focus: TableCellPosition;
  bounds: TableCellRangeBounds;
}

export type TableAlign = "left" | "center" | "right";
export type TableVerticalAlign = "top" | "middle" | "bottom";
export type TableShadingLevel = 1 | 2 | 3;
export type TableShadingFamily = "gray" | "theme";
/** level1~3은 회색, theme1~3은 테마 컬러다. accent는 구형 단일 테마 음영을 그대로 읽는다. */
export type TableShading =
  | "white"
  | "none"
  | "level1"
  | "level2"
  | "level3"
  | "theme1"
  | "theme2"
  | "theme3"
  | "accent";
export type TableFormatScope = "selection" | "row" | "column" | "table";
export type TableBorderPlacement =
  | "all"
  | "outside"
  | "inside"
  | "inside-horizontal"
  | "inside-vertical"
  | "top"
  | "bottom"
  | "left"
  | "right"
  | "none";
export type TableBorderStyle = "solid" | "thick" | "dotted" | "none";
export type TableBorderColor = "default" | "accent";

/** 색상은 실제 색 값 대신 문항 테마의 의미 값으로 저장한다. */
export type TableBorder =
  | { style: "none" }
  | { style: Exclude<TableBorderStyle, "none">; color: TableBorderColor };

/** 단위 구간을 행/열 ID로 식별한다. null은 마지막 외곽, 생략은 구형 값/기본값 상속. */
export type TableBorderSegment =
  | { axis: "horizontal"; beforeRowId: string | null; columnId: string; border: TableBorder }
  | { axis: "vertical"; rowId: string; beforeColumnId: string | null; border: TableBorder };

/** 셀에 적용한 방향별 설정. 구형 렌더링의 생략 방향은 표 기본선을 따르고, 신규 팝업은 명시 방향만 읽는다. */
export interface TableCellBorders {
  top?: TableBorder;
  right?: TableBorder;
  bottom?: TableBorder;
  left?: TableBorder;
}

export interface TableDefaults {
  cellAlign: TableAlign;
  cellVerticalAlign: TableVerticalAlign;
  cellShading: TableShading;
  border: TableBorder;
}

/** @deprecated 구데이터 읽기 호환용. 신규 자동 행 음영 설정은 만들지 않는다. */
export interface TableRowShading {
  /** 현재 첫 행에 적용하는 규칙. null이면 비활성이다. */
  first: TableShading | null;
  /** 현재 마지막 행에 적용하는 규칙. null이면 비활성이다. */
  last: TableShading | null;
}

/** 전체 모드는 신규 행도 포함하며, 선택 모드는 저장된 rowId들에만 적용한다. */
export type TableRowHeightRule = { scope: "table" } | { scope: "rows"; rowIds: string[] };

export interface TableElementType extends TableContentNode {
  type: "table";
  schemaVersion: 1;
  tableId: string;
  align: TableAlign;
  /** 논리 열 순서의 px 너비. 표 너비는 합계로 계산한다. */
  columnWidths: number[];
  /** 구간 테두리를 처음 편집할 때 추가하는 논리 열 ID. 기존 너비 전용 데이터에는 없어도 된다. */
  columnIds?: string[];
  /** 공유 선의 명시적 단위 구간. 내부 병합선은 표시하지 않는다. */
  borderSegments?: TableBorderSegment[];
  defaults: TableDefaults;
  rowShading: TableRowShading;
  /** 균등 높이 의도만 저장한다. 테마별 계산 px은 저장하지 않는다. */
  rowHeightRules?: TableRowHeightRule[];
  children: TableRowElementType[];
}

export interface TableRowElementType extends TableContentNode {
  type: "table_row";
  rowId: string;
  /** 테마 줄 높이의 최소 배수. 1 이상, 0.1줄 단위. 생략하면 내용에 맞춘 자동 높이. */
  minLines?: number;
  /** @deprecated 기존 px 초안 읽기 호환용. 높이 편집 시 현재 테마 기준 minLines로 전환한다. */
  height?: number;
  /** 병합으로 덮인 위치의 셀은 저장하지 않는다. */
  children: TableCellElementType[];
}

export interface TableCellElementType extends TableContentNode {
  type: "table_cell";
  cellId: string;
  /** 셀이 시작하는 논리 열 번호. 0부터 시작한다. */
  columnIndex: number;
  rowSpan: number;
  colSpan: number;
  align?: TableAlign;
  verticalAlign?: TableVerticalAlign;
  /** 생략하면 행 규칙·표 기본값을 따르고, none은 자동 음영도 해제한다. */
  shading?: TableShading;
  /** 셀에 직접 적용한 방향별 설정. 공유 선의 최종 표시값은 borderSegments가 우선한다. */
  borders?: TableCellBorders;
  children: TableContentNode[];
}

/** 행 드래그의 표시 초안. 문서 JSON에는 저장하지 않는다. */
export interface TableRowHeightPreview {
  rowId: string;
  height: number;
  minLines: number;
  heights: number[];
}
