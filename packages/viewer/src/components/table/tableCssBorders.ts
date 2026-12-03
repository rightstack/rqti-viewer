import type { TableBorder, TableElementType } from "./table.types";
import { getTableGrid } from "./tableGrid";

/** XML의 셀 테두리는 이미 배분된 표시 값이다. none은 맞은편의 선을 막지 않는다. */
export function createTableCssBorderResolver(table: TableElementType) {
  const grid = getTableGrid(table);
  if (!grid) return null;
  const overrides = new Map(
    (table.borderSegments ?? []).map((segment) => {
      const horizontal = segment.axis === "horizontal";
      const row = horizontal
        ? segment.beforeRowId === null
          ? table.children.length
          : table.children.findIndex((r) => r.rowId === segment.beforeRowId)
        : table.children.findIndex((r) => r.rowId === segment.rowId);
      const column = horizontal
        ? table.columnIds!.indexOf(segment.columnId)
        : segment.beforeColumnId === null
          ? table.columnWidths.length
          : table.columnIds!.indexOf(segment.beforeColumnId);
      return [`${segment.axis}:${row}:${column}`, segment.border] as const;
    })
  );
  const rank = (border: TableBorder) =>
    border.style === "none" ? 0 : border.style === "thick" ? 4 : border.style === "solid" ? 3 : 2;
  return (axis: "horizontal" | "vertical", row: number, column: number): TableBorder | null => {
    const horizontal = axis === "horizontal";
    const before = horizontal ? grid[row - 1]?.[column] : grid[row]?.[column - 1];
    const after = grid[row]?.[column];
    if (before && after && before.cell.cellId === after.cell.cellId) return null;
    const override = overrides.get(`${axis}:${row}:${column}`);
    if (override) return override;
    const fallback = table.defaults.border;
    const a = before
      ? ((horizontal ? before.cell.borders?.bottom : before.cell.borders?.right) ?? fallback)
      : undefined;
    const b = after
      ? ((horizontal ? after.cell.borders?.top : after.cell.borders?.left) ?? fallback)
      : undefined;
    if (!a) return b ?? null;
    if (!b) return a;
    return rank(a) >= rank(b) ? a : b;
  };
}
