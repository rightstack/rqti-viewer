import { TABLE_DEFAULT_SHADING } from "./table.constants";
import type {
  TableAlign,
  TableBorder,
  TableCellBorders,
  TableElementType,
  TableShading,
  TableVerticalAlign,
} from "./table.types";
import { getTableGrid } from "./tableGrid";

const value = (el: Element, key: string) => el.getAttribute(`data-${key}`) ?? undefined;
const number = (el: Element, key: string, fallback: number) => {
  const raw = value(el, key);
  return raw === undefined ? fallback : Number(raw);
};
const rowId = (index: number) => `row-${index}`;
const columnId = (index: number) => `column-${index}`;
function border(el: Element, key: string): TableBorder | undefined {
  const style = value(el, `${key}-style`);
  if (style === undefined) return undefined;
  if (style === "none") return { style };
  return { style, color: value(el, `${key}-color`) ?? "default" } as TableBorder;
}
function count(el: Element, key: string) {
  const n = number(el, `${key}-count`, 0);
  if (!Number.isInteger(n) || n < 0 || n > 10000) throw new Error("잘못된 표 배열 크기");
  return n;
}

/** XML에는 편집 ID가 없다. 공유 계산기에만 쓰는 지역 키를 위치에서 만든다. */
export function parseTable(element: Element) {
  const widths = Array.from(element.children)
    .filter((el) => el.localName === "colgroup")
    .flatMap((group) => Array.from(group.children).filter((col) => col.localName === "col"))
    .map((col) => {
      const match = /(?:^|;)\s*width\s*:\s*(\d+(?:\.\d+)?)px\s*(?:;|$)/i.exec(
        col.getAttribute("style") ?? ""
      );
      if (!match) throw new Error("열 너비 누락");
      return Number(match[1]);
    });
  const rowElements = Array.from(element.children)
    .filter((el) => el.localName === "tbody")
    .flatMap((el) => Array.from(el.children).filter((row) => row.localName === "tr"));
  const cellElements = rowElements.map((row) =>
    Array.from(row.children).filter((el) => el.localName === "td" || el.localName === "th")
  );
  const table: TableElementType = {
    type: "table",
    schemaVersion: 1,
    tableId: "xml-table",
    align: (value(element, "align") ?? "left") as TableAlign,
    columnWidths: widths,
    columnIds: widths.map((_, i) => columnId(i)),
    defaults: {
      cellAlign: (value(element, "default-cell-align") ?? "left") as TableAlign,
      cellVerticalAlign: (value(element, "default-cell-vertical-align") ??
        "middle") as TableVerticalAlign,
      cellShading: (value(element, "default-cell-shading") ??
        TABLE_DEFAULT_SHADING) as TableShading,
      border: border(element, "default-border") ?? { style: "solid", color: "default" },
    },
    rowShading: { first: null, last: null },
    children: rowElements.map((row, r) => ({
      type: "table_row",
      rowId: rowId(r),
      ...(row.hasAttribute("data-min-lines") ? { minLines: number(row, "min-lines", 1) } : {}),
      ...(row.hasAttribute("data-height") ? { height: number(row, "height", 32) } : {}),
      children: cellElements[r].map((cell, c) => {
        const borders: TableCellBorders = {};
        for (const side of ["top", "right", "bottom", "left"] as const) {
          const b = border(cell, `border-${side}`);
          if (b) borders[side] = b;
        }
        return {
          type: "table_cell",
          cellId: `cell-${r}-${c}`,
          columnIndex: number(cell, "column-index", c),
          rowSpan: Number(cell.getAttribute("rowspan") ?? 1),
          colSpan: Number(cell.getAttribute("colspan") ?? 1),
          align: value(cell, "align") as TableAlign | undefined,
          verticalAlign: value(cell, "vertical-align") as TableVerticalAlign | undefined,
          shading: value(cell, "shading") as TableShading | undefined,
          borders,
          // 실제 콘텐츠는 XML 공통 파서에서 처리한다. 크기·선 계산에는 구조만 필요하다.
          children: [{ type: "p", children: [{ text: "" }] }],
        };
      }),
    })),
  };
  table.borderSegments = Array.from({ length: count(element, "border-segment") }, (_, i) => {
    const key = `border-segment-${i}`;
    const b = border(element, `${key}-border`);
    if (!b) throw new Error("구간 테두리 누락");
    if (value(element, `${key}-axis`) === "horizontal") {
      const boundary = number(element, `${key}-row-boundary`, NaN);
      if (!Number.isInteger(boundary) || boundary < 0 || boundary > rowElements.length)
        throw new Error("행 경계 오류");
      return {
        axis: "horizontal",
        beforeRowId: boundary === rowElements.length ? null : rowId(boundary),
        columnId: columnId(number(element, `${key}-column-index`, NaN)),
        border: b,
      };
    }
    if (value(element, `${key}-axis`) !== "vertical") throw new Error("구간 방향 오류");
    const boundary = number(element, `${key}-column-boundary`, NaN);
    if (!Number.isInteger(boundary) || boundary < 0 || boundary > widths.length)
      throw new Error("열 경계 오류");
    return {
      axis: "vertical",
      rowId: rowId(number(element, `${key}-row-index`, NaN)),
      beforeColumnId: boundary === widths.length ? null : columnId(boundary),
      border: b,
    };
  });
  const rules = Array.from({ length: count(element, "row-height-rule") }, (_, i) => {
    const key = `row-height-rule-${i}`;
    if (value(element, `${key}-scope`) === "table") return { scope: "table" as const };
    if (value(element, `${key}-scope`) !== "rows") throw new Error("높이 범위 오류");
    return {
      scope: "rows" as const,
      rowIds: Array.from({ length: count(element, `${key}-row-index`) }, (_entry, j) =>
        rowId(number(element, `${key}-row-index-${j}`, NaN))
      ),
    };
  });
  if (rules.length) table.rowHeightRules = rules;
  if (!getTableGrid(table)) throw new Error("표 병합·크기·서식 정보를 확인해 주세요.");
  return { table, cellElements };
}
