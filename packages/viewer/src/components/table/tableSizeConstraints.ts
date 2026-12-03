import {
  TABLE_MAX_COLUMNS,
  TABLE_MAX_WIDTH,
  TABLE_MIN_COLUMN_WIDTH,
  TABLE_MIN_ROW_HEIGHT,
} from "./table.constants";
import type { TableElementType } from "./table.types";
import { getTableGrid } from "./tableGrid";
import {
  type TableSizeConstraint,
  distributeTableSizes,
  isValidTableColumnWidths,
  satisfiesTableSizeConstraints,
} from "./tableSizeDistribution";

/** 여백·테두리를 포함한 자연 내용 최소 크기. 표시 크기나 지정 height를 전달하지 않는다. */
export interface TableCellMinimumSize {
  cellId: string;
  width: number;
  height: number;
}

export interface TableSizeConstraints {
  columns: TableSizeConstraint[];
  rows: TableSizeConstraint[];
}

/**
 * 측정된 실제 셀의 최소값을 논리 행/열의 합계 제약으로 변환한다.
 * 측정을 생략하면 기본 크기만 검사한다. 전달했다면 모든 실제 셀의 측정값이 필요하다.
 * 내용 최소값의 소수 px은 올리며 잘못된 ID·중복·누락·수치는 거부한다.
 */
export function getTableSizeConstraints(
  table: TableElementType,
  measurements?: readonly TableCellMinimumSize[],
  rowMinimums?: readonly number[]
): TableSizeConstraints | null {
  if (!getTableGrid(table)) return null;
  if (
    rowMinimums &&
    (rowMinimums.length !== table.children.length ||
      rowMinimums.some((value) => !Number.isSafeInteger(value) || value <= 0))
  )
    return null;
  const columns = table.columnWidths.map((_, i) => ({
    start: i,
    end: i + 1,
    minimum: TABLE_MIN_COLUMN_WIDTH,
  }));
  const rows = table.children.map((_, i) => ({
    start: i,
    end: i + 1,
    minimum: rowMinimums?.[i] ?? TABLE_MIN_ROW_HEIGHT,
  }));
  if (measurements === undefined) return { columns, rows };
  const cells = table.children.flatMap((row, rowIndex) =>
    row.children.map((cell) => ({ cell, rowIndex }))
  );
  const minimums = new Map(measurements.map((entry) => [entry.cellId, entry]));
  if (minimums.size !== measurements.length || minimums.size !== cells.length) return null;
  for (const { cell, rowIndex } of cells) {
    const minimum = minimums.get(cell.cellId);
    if (
      !minimum ||
      ![minimum.width, minimum.height].every(
        (value) => Number.isFinite(value) && value >= 0 && Number.isSafeInteger(Math.ceil(value))
      )
    )
      return null;
    columns.push({
      start: cell.columnIndex,
      end: cell.columnIndex + cell.colSpan,
      minimum: Math.ceil(minimum.width),
    });
    rows.push({
      start: rowIndex,
      end: rowIndex + cell.rowSpan,
      minimum: Math.ceil(minimum.height),
    });
  }
  return { columns, rows };
}

/** 손잡이로 조절할 때 기존 넘침을 그대로 두거나 줄일 수 있다. 더 큰 넘침은 허용하지 않는다. */
export function getTableColumnResizeConstraints(
  table: TableElementType,
  minimums?: ReadonlyArray<{ cellId: string; width: number }>
) {
  const constraints = getTableSizeConstraints(
    table,
    minimums?.map((minimum) => ({ ...minimum, height: 0 }))
  );
  return constraints?.columns.map(({ start, end, minimum }) => ({
    start,
    end,
    minimum: Math.min(
      minimum,
      table.columnWidths.slice(start, end).reduce((sum, width) => sum + width, 0)
    ),
  }));
}

/** 숫자 입력 후보 전체를 검사한다. 자동 행은 호출 측에서 해석한 유효 높이를 전달한다. */
export function validateTableSizes(
  table: TableElementType,
  widths: readonly number[],
  heights: readonly number[],
  measurements?: readonly TableCellMinimumSize[]
): boolean {
  const constraints = getTableSizeConstraints(table, measurements);
  return (
    constraints !== null &&
    widths.length === table.columnWidths.length &&
    heights.length === table.children.length &&
    isValidTableColumnWidths(widths) &&
    satisfiesTableSizeConstraints(widths, constraints.columns) &&
    satisfiesTableSizeConstraints(heights, constraints.rows)
  );
}

/** 가로 최대폭은 별도 검사하고 행·열에 같은 배분 계산을 사용한다. */
export function distributeTableAxisSizes(
  axis: "column" | "row",
  weights: readonly number[],
  total: number,
  constraints: readonly TableSizeConstraint[] = []
): number[] | null {
  if (axis === "column" && (total > TABLE_MAX_WIDTH || weights.length > TABLE_MAX_COLUMNS))
    return null;
  return distributeTableSizes(
    weights,
    total,
    weights.map(() => (axis === "column" ? TABLE_MIN_COLUMN_WIDTH : TABLE_MIN_ROW_HEIGHT)),
    constraints
  );
}
