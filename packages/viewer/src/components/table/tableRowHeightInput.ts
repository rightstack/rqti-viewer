import type { TableElementType } from "./table.types";
import { getTableGrid } from "./tableGrid";
import {
  getTableRowThemeMetrics,
  getTableRuleRows,
  resolveTableRowHeights,
} from "./tableRowHeightLayout";
import {
  ceilTableRowLines,
  isValidTableRowMinLines,
} from "./tableRowHeightPolicy";
import type { TableCellMinimumSize } from "./tableSizeConstraints";

export interface TableRowHeightMeasurement {
  rowHeights: number[];
  minimums: TableCellMinimumSize[];
  rowLineHeights?: number[];
  rowInsets?: number[];
}
export function getTableRowHeightInputState(
  table: TableElementType,
  rows: readonly number[],
  measurement?: TableRowHeightMeasurement
) {
  const metrics = getTableRowThemeMetrics(table, measurement);
  if (
    !getTableGrid(table) ||
    !metrics ||
    !rows.length ||
    new Set(rows).size !== rows.length ||
    rows.some((i) => !Number.isInteger(i) || i < 0 || i >= table.children.length)
  )
    return null;
  const effective =
    measurement?.rowHeights ??
    table.children.map(
      (row, i) =>
        row.height ?? Math.ceil((row.minLines ?? 1) * metrics.lineHeights[i] + metrics.insets[i])
    );
  if (
    effective.length !== table.children.length ||
    effective.some((value) => !Number.isSafeInteger(value) || value <= 0) ||
    !Number.isSafeInteger(effective.reduce((sum, value) => sum + value, 0))
  )
    return null;
  const groups = (table.rowHeightRules ?? []).map((rule) => getTableRuleRows(table, rule));
  const group = groups.find((indices) => rows.every((i) => indices.includes(i)));
  const grouped = rows.some((i) => groups.some((indices) => indices.includes(i)));
  const values = rows.map(
    (i) =>
      table.children[i].minLines ??
      (table.children[i].height !== undefined
        ? Math.max(
            1,
            ceilTableRowLines(
              (table.children[i].height - metrics.insets[i]) / metrics.lineHeights[i]
            )
          )
        : undefined)
  );
  const status = group
    ? "equal"
    : grouped
      ? "mixed"
      : values.every((value) => value === undefined)
        ? "auto"
        : values.every((value) => value === values[0])
          ? "fixed"
          : "mixed";
  const resolved = measurement && resolveTableRowHeights(table, measurement);
  if (measurement && !resolved) return null;
  const displayed = rows.map((i) => effective[i]);
  return {
    status,
    current: status === "fixed" ? values[0]! : null,
    minimum: 1,
    label:
      rows.length === 1
        ? `${rows[0] + 1}행`
        : `${Math.min(...rows) + 1} - ${Math.max(...rows) + 1}행`,
    displayMin: Math.min(...displayed),
    displayMax: Math.max(...displayed),
  };
}
export function validateTableRowHeightInput(input: string, _minimum = 1) {
  if (!/^\d+(?:\.\d)?$/.test(input.trim()) || !isValidTableRowMinLines(Number(input)))
    return { value: null, error: "1줄 이상, 0.1줄 단위로 입력하세요." };
  return { value: Number(input), error: null };
}
