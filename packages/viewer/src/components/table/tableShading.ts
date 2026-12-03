import { TABLE_DEFAULT_SHADING } from "./table.constants";
import type {
  TableCellElementType,
  TableElementType,
  TableShading,
  TableShadingFamily,
  TableShadingLevel,
} from "./table.types";
import { isValidTableShading } from "./tableFormatValidation";

export function createTableShading(
  family: TableShadingFamily,
  level: TableShadingLevel
): TableShading | null {
  if (![1, 2, 3].includes(level) || !["gray", "theme"].includes(family)) return null;
  return `${family === "gray" ? "level" : "theme"}${level}` as TableShading;
}
export function describeTableShading(value: TableShading) {
  if (!isValidTableShading(value)) return null;
  if (value === TABLE_DEFAULT_SHADING)
    return { value, family: "gray" as const, level: null, legacy: false, label: "회색 기본" };
  if (value === "none")
    return { value, family: null, level: null, legacy: false, label: "채우기 없음" };
  if (value === "accent")
    return { value, family: "theme" as const, level: null, legacy: true, label: "기존 테마 음영" };
  const family = value.startsWith("theme") ? ("theme" as const) : ("gray" as const);
  const level = Number(value.at(-1)) as TableShadingLevel;
  return {
    value,
    family,
    level,
    legacy: false,
    label: `${family === "gray" ? "회색" : "테마 컬러"} ${level}단계`,
  };
}
/** 구형 표 기본값 none은 흰색으로 표시하고, 셀과 행에 지정된 음영은 그대로 사용한다. */
export function resolveTableCellShading(
  table: TableElementType,
  rowIndex: number,
  cell: TableCellElementType
) {
  if (cell.shading !== null && cell.shading !== undefined)
    return { value: cell.shading, source: "cell" as const };
  if (rowIndex === 0 && table.rowShading?.first !== null && table.rowShading?.first !== undefined)
    return { value: table.rowShading.first, source: "first-row" as const };
  if (
    rowIndex === table.children.length - 1 &&
    table.rowShading?.last !== null &&
    table.rowShading?.last !== undefined
  )
    return { value: table.rowShading.last, source: "last-row" as const };
  const fallback = table.defaults?.cellShading;
  return {
    value: fallback && fallback !== "none" ? fallback : TABLE_DEFAULT_SHADING,
    source: "default" as const,
  };
}
export function getTableShadingState(table: TableElementType, cellIds: readonly string[]) {
  const ids = new Set(cellIds);
  if (!ids.size || ids.size !== cellIds.length) return null;
  const values = table.children.flatMap((row, rowIndex) =>
    row.children
      .filter((cell) => ids.has(cell.cellId))
      .map((cell) => resolveTableCellShading(table, rowIndex, cell))
  );
  if (values.length !== ids.size || values.some((item) => !isValidTableShading(item.value)))
    return null;
  const value = values.every((item) => item.value === values[0].value)
    ? values[0].value
    : ("mixed" as const);
  return {
    value,
    count: values.length,
    // 상속 여부와 관계없이 실제 표시값이 같으면 선택 표시한다.
    selectedValue: value === "mixed" ? null : value,
    inherited: values.some((item) => item.source !== "cell"),
    sources: [...new Set(values.map((item) => item.source))],
    description: value === "mixed" ? null : describeTableShading(value),
  };
}
