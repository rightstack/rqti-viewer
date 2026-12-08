import type { TableElementType } from "./table.types";
import {
  distributeTableAxisSizes,
  getTableColumnResizeConstraints,
} from "./tableSizeConstraints";

const INPUT_GROUP = [
  ".qti-ext-fraction",
  ".qti-ext-dropdown",
  ".qti-ext-input-blank",
  ".qti-ext-text-entry",
].join(", ");

function horizontalSpacing(style: CSSStyleDeclaration, properties: string[]) {
  return properties.reduce(
    (sum, property) => sum + (parseFloat(style.getPropertyValue(property)) || 0),
    0
  );
}

function measureInputWidth(cell: HTMLTableCellElement, view: Window) {
  let width = 0;
  for (const input of cell.querySelectorAll<HTMLElement>(INPUT_GROUP)) {
    if (input.closest("td") !== cell || input.parentElement?.closest(INPUT_GROUP)) continue;
    const style = view.getComputedStyle(input);
    if (style.display === "none" || !input.offsetWidth) continue;
    const plainInput = input.matches(".qti-text-entry--inline:not(.qti-ext-text-entry-math)")
      ? input.querySelector("textarea.qti-ext-text-entry-input")
      : null;
    // 일반 입력칸은 현재 답안이 늘어난 폭 대신 뷰어의 기본 3글자 폭을 보호한다.
    const minimum = plainInput
      ? 3 * parseFloat(style.fontSize) +
        horizontalSpacing(view.getComputedStyle(plainInput), [
          "padding-left",
          "padding-right",
          "border-left-width",
          "border-right-width",
        ])
      : input.offsetWidth;
    width = Math.max(width, minimum + horizontalSpacing(style, ["margin-left", "margin-right"]));
  }
  // 세로셈과 조판 수식은 줄바꿈되지 않는다. 가운데 정렬된 세로셈의 병합 수식이
  // 자신의 박스 밖으로 그려지는 폭도 양쪽에 확보해 인접 셀 침범을 막는다.
  for (const content of cell.querySelectorAll<HTMLElement>(".qti-ext-vcq-grid, mjx-container")) {
    if (
      content.closest("td") !== cell ||
      content.parentElement?.closest(`.qti-ext-vcq-grid, ${INPUT_GROUP}`)
    )
      continue;
    const contentStyle = view.getComputedStyle(content);
    if (contentStyle.display === "none" || !content.offsetWidth) continue;
    const overflow = Math.max(0, content.scrollWidth - content.offsetWidth);
    width = Math.max(width, content.offsetWidth + overflow * 2);
  }
  if (!width) return 0;
  return Math.ceil(
    width +
      horizontalSpacing(view.getComputedStyle(cell), [
        "padding-left",
        "padding-right",
        "border-left-width",
        "border-right-width",
      ])
  );
}

/** 저장 너비 아래에서만 배분하며, 입력칸·수식 최소 폭에 필요한 스크롤은 유지한다. */
export function getTableViewportColumns(
  table: TableElementType,
  element: HTMLTableElement,
  view: Window,
  available: number
): number[] | null {
  const savedWidth = table.columnWidths.reduce((sum, width) => sum + width, 0);
  if (available <= 0 || available >= savedWidth) return null;
  const minimums = Array.from(element.rows).flatMap((row, r) =>
    Array.from(row.cells, (cell, c) => ({
      cellId: table.children[r].children[c].cellId,
      width: measureInputWidth(cell, view),
    }))
  );
  // 이미 저장 너비에서 넘치는 값은 그대로 두고, 표시 폭 조정으로 더 좁아지는 것을 막는다.
  const constraints = getTableColumnResizeConstraints(table, minimums);
  if (!constraints) return null;
  const distribute = (total: number) =>
    distributeTableAxisSizes("column", table.columnWidths, total, constraints);
  const fitted = distribute(available);
  if (fitted) return fitted;
  let lower = available + 1;
  let upper = savedWidth;
  let widths: number[] | null = null;
  while (lower < upper) {
    const total = Math.floor((lower + upper) / 2);
    const candidate = distribute(total);
    if (candidate) {
      upper = total;
      widths = candidate;
    } else {
      lower = total + 1;
    }
  }
  return widths;
}
