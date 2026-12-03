import { TABLE_MAX_COLUMNS, TABLE_MAX_ROWS } from "./table.constants";
import type { TableCellElementType, TableElementType } from "./table.types";
import { isValidTableFormatting } from "./tableFormatValidation";
import { isValidTableRowHeightPolicy } from "./tableRowHeightPolicy";
import { isValidTableColumnWidths } from "./tableSizeDistribution";

export interface TableGridCell {
  cell: TableCellElementType;
  rowIndex: number;
  cellIndex: number;
}

/** 모든 논리 위치가 정확히 한 실제 셀에 덮이는 격자만 반환한다. */
export function getTableGrid(table: TableElementType): TableGridCell[][] | null {
  const rows = table.children.length;
  const columns = table.columnWidths.length;
  if (
    rows < 1 ||
    rows > TABLE_MAX_ROWS ||
    columns < 1 ||
    columns > TABLE_MAX_COLUMNS ||
    !isValidTableRowHeightPolicy(table) ||
    !isValidTableFormatting(table) ||
    !isValidTableColumnWidths(table.columnWidths)
  )
    return null;
  const grid: TableGridCell[][] = Array.from({ length: rows }, () => []);
  const rowIds = new Set<string>();
  const cellIds = new Set<string>();
  for (const [r, row] of table.children.entries()) {
    if (rowIds.has(row.rowId)) return null;
    rowIds.add(row.rowId);
    for (const [cellIndex, cell] of row.children.entries()) {
      const c = cell.columnIndex;
      if (
        !Number.isInteger(c) ||
        c < 0 ||
        !Number.isInteger(cell.rowSpan) ||
        cell.rowSpan < 1 ||
        !Number.isInteger(cell.colSpan) ||
        cell.colSpan < 1 ||
        r + cell.rowSpan > rows ||
        c + cell.colSpan > columns ||
        cellIds.has(cell.cellId)
      )
        return null;
      cellIds.add(cell.cellId);
      const entry = { cell, rowIndex: r, cellIndex };
      for (let y = r; y < r + cell.rowSpan; y++)
        for (let x = c; x < c + cell.colSpan; x++) {
          if (grid[y][x]) return null;
          grid[y][x] = entry;
        }
    }
  }
  for (let r = 0; r < rows; r++) for (let c = 0; c < columns; c++) if (!grid[r][c]) return null;
  return grid;
}
