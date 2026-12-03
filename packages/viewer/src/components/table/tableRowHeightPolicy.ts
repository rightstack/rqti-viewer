import type {
  TableElementType,
  TableRowElementType,
  TableRowHeightRule,
} from "./table.types";

export function isValidTableRowMinLines(value: unknown): value is number | undefined {
  return (
    value === undefined ||
    (typeof value === "number" &&
      Number.isFinite(value) &&
      value >= 1 &&
      Number.isSafeInteger(Math.round(value * 10)) &&
      Math.abs(value * 10 - Math.round(value * 10)) < 1e-7)
  );
}
export function roundTableRowLines(value: number) {
  return Math.round(value * 10) / 10;
}
export function ceilTableRowLines(value: number) {
  return Math.ceil(value * 10 - 1e-8) / 10;
}

export function isValidTableRowHeightPolicy(table: TableElementType): boolean {
  if (
    table.children.some(
      (row) =>
        !isValidTableRowMinLines(row.minLines) ||
        (row.height !== undefined && (!Number.isSafeInteger(row.height) || row.height < 32)) ||
        (row.height !== undefined && row.minLines !== undefined)
    )
  )
    return false;
  if (
    !Number.isSafeInteger(table.children.reduce((sum, row) => sum + (row.height ?? 0), 0)) ||
    !Number.isSafeInteger(
      table.children.reduce((sum, row) => sum + Math.round((row.minLines ?? 1) * 10), 0)
    )
  )
    return false;
  const rules = table.rowHeightRules;
  if (rules === undefined) return true;
  if (!Array.isArray(rules)) return false;
  const ids = new Set(table.children.map((row) => row.rowId));
  const used = new Set<string>();
  for (const rule of rules) {
    if (!rule || typeof rule !== "object") return false;
    if (rule.scope === "table") return rules.length === 1;
    if (rule.scope !== "rows" || !Array.isArray(rule.rowIds) || rule.rowIds.length < 2)
      return false;
    for (const id of rule.rowIds) {
      if (!ids.has(id) || used.has(id)) return false;
      used.add(id);
    }
  }
  return true;
}

/** 구조 변경 후 사라진 ID를 정리한다. 선택 그룹에 신규 행을 임의로 넣지 않는다. */
export function projectTableRowHeightRules(
  rules: TableRowHeightRule[] | undefined,
  rows: TableRowElementType[]
): TableRowHeightRule[] | undefined {
  if (!rules) return undefined;
  const ids = new Set(rows.map((row) => row.rowId));
  const next = rules.flatMap((rule): TableRowHeightRule[] => {
    if (rule.scope === "table") return [{ scope: "table" }];
    const rowIds = rule.rowIds.filter((id) => ids.has(id));
    return rowIds.length >= 2 ? [{ scope: "rows", rowIds }] : [];
  });
  return next.length ? next : undefined;
}

/** 수동 변경/자동 전환 대상만 균등 그룹에서 제외한다. */
export function excludeTableRowHeightRules(
  table: TableElementType,
  excluded: readonly string[]
): TableRowHeightRule[] {
  const omitted = new Set(excluded);
  return (table.rowHeightRules ?? []).flatMap((rule): TableRowHeightRule[] => {
    const rowIds = (
      rule.scope === "table" ? table.children.map((row) => row.rowId) : rule.rowIds
    ).filter((id) => !omitted.has(id));
    return rowIds.length >= 2 ? [{ scope: "rows", rowIds }] : [];
  });
}
