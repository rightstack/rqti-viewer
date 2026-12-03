import type { CSSProperties } from "react";
import type { TableBorder, TableElementType } from "./table.types";
import { createTableCssBorderResolver } from "./tableCssBorders";

type Edge = { axis: "horizontal" | "vertical"; row: number; column: number; border: TableBorder };
const key = (axis: string, row: number, column: number) => `${axis}:${row}:${column}`;
const lineWidth = (border: TableBorder) =>
  border.style === "none" ? 0 : border.style === "thick" ? 2 : 1;

/** 양쪽 셀 중 균일한 변에 선을 배분한다. 어느 쪽에도 배분할 수 없는 구간만 SVG로 남긴다. */
export function getTablePresentation(table: TableElementType, widths = table.columnWidths) {
  const resolve = createTableCssBorderResolver(table);
  if (!resolve) throw new Error("잘못된 표 격자");
  const edges = new Map<string, Edge>();
  for (const axis of ["horizontal", "vertical"] as const)
    for (let row = 0; row < table.children.length + (axis === "horizontal" ? 1 : 0); row++)
      for (
        let column = 0;
        column < table.columnWidths.length + (axis === "vertical" ? 1 : 0);
        column++
      ) {
        const border = resolve(axis, row, column);
        if (border) edges.set(key(axis, row, column), { axis, row, column, border });
      }
  const sides = table.children.flatMap((row, r) =>
    row.children.map((cell) => ({
      cell,
      keys: {
        top: Array.from({ length: cell.colSpan }, (_, c) =>
          key("horizontal", r, cell.columnIndex + c)
        ),
        bottom: Array.from({ length: cell.colSpan }, (_, c) =>
          key("horizontal", r + cell.rowSpan, cell.columnIndex + c)
        ),
        left: Array.from({ length: cell.rowSpan }, (_, i) =>
          key("vertical", r + i, cell.columnIndex)
        ),
        right: Array.from({ length: cell.rowSpan }, (_, i) =>
          key("vertical", r + i, cell.columnIndex + cell.colSpan)
        ),
      },
    }))
  );
  const covered = new Set<string>();
  const uniform = (keys: string[]) => {
    const first = edges.get(keys[0])!.border;
    return keys.every((k) => {
      const border = edges.get(k)!.border;
      return (
        first.style === border.style &&
        (first.style === "none" || (border.style !== "none" && first.color === border.color))
      );
    });
  };
  for (const { keys } of sides)
    for (const group of Object.values(keys)) {
      if (uniform(group)) for (const k of group) covered.add(k);
    }
  const overlay = new Set([...edges.keys()].filter((k) => !covered.has(k)));
  const cellStyles = new Map<string, CSSProperties>();
  for (const { cell, keys } of sides) {
    const style: CSSProperties = {};
    for (const side of ["top", "right", "bottom", "left"] as const) {
      const borders = keys[side].map((k) => edges.get(k)!.border);
      const delegated = !uniform(keys[side]);
      const border = borders[0];
      const property = `border${side[0].toUpperCase()}${side.slice(1)}` as
        | "borderTop"
        | "borderRight"
        | "borderBottom"
        | "borderLeft";
      style[property] = delegated
        ? "0 none"
        : border.style === "none"
          ? "0 none"
          : `${lineWidth(border)}px ${border.style === "dotted" ? "dotted" : "solid"} ${border.color === "accent" ? "var(--qti-table-accent)" : "var(--qti-base-text-color, #000)"}`;
    }
    cellStyles.set(cell.cellId, style);
  }
  // collapse 테두리의 바깥쪽 반폭까지 열 너비 합계에 포함한다.
  const left =
    Math.max(
      0,
      ...sides
        .filter(({ cell }) => cell.columnIndex === 0)
        .map(({ cell }) => parseFloat(String(cellStyles.get(cell.cellId)?.borderLeft)) || 0)
    ) / 2;
  const right =
    Math.max(
      0,
      ...sides
        .filter(({ cell }) => cell.columnIndex + cell.colSpan === table.columnWidths.length)
        .map(({ cell }) => parseFloat(String(cellStyles.get(cell.cellId)?.borderRight)) || 0)
    ) / 2;
  const columnWidths = widths.map(
    (width, i) => width - (i === 0 ? left : 0) - (i === widths.length - 1 ? right : 0)
  );
  return {
    columnWidths,
    cellStyles,
    overlay: [...overlay].flatMap((k) => {
      const edge = edges.get(k);
      return edge && edge.border.style !== "none" ? [edge] : [];
    }),
  };
}
