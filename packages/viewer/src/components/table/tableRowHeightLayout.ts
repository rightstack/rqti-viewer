import type { TableElementType, TableRowHeightRule } from "./table.types";
import type { TableRowHeightMeasurement } from "./tableRowHeightInput";
import { getTableSizeConstraints } from "./tableSizeConstraints";

export function getTableRowThemeMetrics(
  table: TableElementType,
  measurement?: TableRowHeightMeasurement
) {
  const count = table.children.length;
  const lineHeights = measurement?.rowLineHeights ?? table.children.map(() => 32);
  const insets = measurement?.rowInsets ?? table.children.map(() => 0);
  if (
    lineHeights.length !== count ||
    insets.length !== count ||
    lineHeights.some((value) => !Number.isFinite(value) || value <= 0) ||
    insets.some((value) => !Number.isFinite(value) || value < 0)
  )
    return null;
  const bases = lineHeights.map((line, i) => Math.ceil(line + insets[i]));
  return { lineHeights, insets, bases };
}
export function getTableRuleRows(table: TableElementType, rule: TableRowHeightRule): number[] {
  return table.children.flatMap((row, i) =>
    rule.scope === "table" || rule.rowIds.includes(row.rowId) ? [i] : []
  );
}

/** 저작/읽기 전용/뷰어가 공유하는 순수 계산. 반환 px은 표시용이며 JSON에 저장하지 않는다. */
export function resolveTableRowHeights(
  table: TableElementType,
  measurement: TableRowHeightMeasurement
): number[] | null {
  const metrics = getTableRowThemeMetrics(table, measurement);
  if (!metrics) return null;
  const constraints = getTableSizeConstraints(table, measurement.minimums, metrics.bases);
  if (!constraints) return null;
  const heights = table.children.map((row, i) =>
    Math.max(
      metrics.bases[i],
      row.height ?? Math.ceil((row.minLines ?? 1) * metrics.lineHeights[i] + metrics.insets[i])
    )
  );
  const groups = (table.rowHeightRules ?? []).map((rule) => getTableRuleRows(table, rule));
  const memberships = table.children.map(
    (_, i) => groups.find((group) => group.includes(i)) ?? [i]
  );
  for (const group of groups) {
    const height = Math.max(...group.map((i) => heights[i]));
    for (const i of group) heights[i] = height;
  }
  const ordered = [...constraints.rows].sort(
    (a, b) => a.end - a.start - (b.end - b.start) || a.start - b.start
  );
  for (const { start, end, minimum } of ordered) {
    const total = heights.slice(start, end).reduce((sum, value) => sum + value, 0);
    if (total >= minimum) continue;
    const increase = Math.ceil((minimum - total) / (end - start));
    const touched = new Set(memberships.slice(start, end).flat());
    for (const i of touched) heights[i] += increase;
  }
  if (
    heights.some((value) => !Number.isSafeInteger(value) || value <= 0) ||
    !Number.isSafeInteger(heights.reduce((sum, value) => sum + value, 0))
  )
    return null;
  return heights;
}
