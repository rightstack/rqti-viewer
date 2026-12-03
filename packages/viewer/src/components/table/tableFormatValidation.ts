import type {
  TableBorder,
  TableBorderSegment,
  TableElementType,
  TableShading,
} from "./table.types";

export function isValidTableShading(value: unknown): value is TableShading {
  return (
    typeof value === "string" &&
    [
      "white",
      "none",
      "level1",
      "level2",
      "level3",
      "theme1",
      "theme2",
      "theme3",
      "accent",
    ].includes(value)
  );
}
export function isValidTableBorder(value: unknown): value is TableBorder {
  if (!value || typeof value !== "object" || !("style" in value)) return false;
  const color = "color" in value ? value.color : undefined;
  if (value.style === "none")
    return color === undefined || color === "default" || color === "accent";
  return (
    typeof value.style === "string" &&
    ["solid", "thick", "dotted"].includes(value.style) &&
    (color === "default" || color === "accent")
  );
}
export function tableBorderSegmentKey(segment: TableBorderSegment): string {
  return segment.axis === "horizontal"
    ? JSON.stringify(["horizontal", segment.beforeRowId, segment.columnId])
    : JSON.stringify(["vertical", segment.rowId, segment.beforeColumnId]);
}
/** 행열 격자 계산과 분리해 순환 참조 없이 구/신 서식 데이터를 검증한다. */
export function isValidTableFormatting(table: TableElementType): boolean {
  if (
    table.defaults !== null &&
    table.defaults !== undefined &&
    (typeof table.defaults !== "object" || Array.isArray(table.defaults))
  )
    return false;
  if (
    table.rowShading !== null &&
    table.rowShading !== undefined &&
    (typeof table.rowShading !== "object" || Array.isArray(table.rowShading))
  )
    return false;
  const shading = (value: unknown) =>
    value === null || value === undefined || isValidTableShading(value);
  if (
    !shading(table.defaults?.cellShading) ||
    (table.defaults?.border !== null &&
      table.defaults?.border !== undefined &&
      !isValidTableBorder(table.defaults.border))
  )
    return false;
  if (!shading(table.rowShading?.first) || !shading(table.rowShading?.last)) return false;
  for (const row of table.children)
    for (const cell of row.children) {
      if (!shading(cell.shading)) return false;
      if (cell.borders !== null && cell.borders !== undefined) {
        if (typeof cell.borders !== "object" || Array.isArray(cell.borders)) return false;
        if (
          [cell.borders.top, cell.borders.right, cell.borders.bottom, cell.borders.left].some(
            (border) => border !== null && border !== undefined && !isValidTableBorder(border)
          )
        )
          return false;
      }
    }
  const ids = table.columnIds;
  if (
    ids !== undefined &&
    (!Array.isArray(ids) ||
      ids.length !== table.columnWidths.length ||
      ids.some((id) => typeof id !== "string" || !id) ||
      new Set(ids).size !== ids.length)
  )
    return false;
  if (table.borderSegments === undefined) return true;
  if (
    !ids ||
    !Array.isArray(table.borderSegments) ||
    table.borderSegments.length >
      (table.children.length + 1) * table.columnWidths.length +
        table.children.length * (table.columnWidths.length + 1)
  )
    return false;
  const rows = new Set(table.children.map((row) => row.rowId)),
    columns = new Set(ids),
    keys = new Set<string>();
  for (const segment of table.borderSegments) {
    if (!segment || typeof segment !== "object" || !isValidTableBorder(segment.border))
      return false;
    if (segment.axis === "horizontal") {
      if (
        (segment.beforeRowId !== null && !rows.has(segment.beforeRowId)) ||
        !columns.has(segment.columnId)
      )
        return false;
    } else if (segment.axis === "vertical") {
      if (
        !rows.has(segment.rowId) ||
        (segment.beforeColumnId !== null && !columns.has(segment.beforeColumnId))
      )
        return false;
    } else return false;
    const key = tableBorderSegmentKey(segment);
    if (keys.has(key)) return false;
    keys.add(key);
  }
  return true;
}
