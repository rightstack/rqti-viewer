import type { CSSProperties } from "react";

/** 묶인 표의 고정 열 너비는 비율로 표시해 묶음 여백을 뺀 가용 폭에 맞춘다. */
export function getParagraphGroupColumnStyle(element: Element): CSSProperties | undefined {
  if (element.tagName.toLowerCase() !== "col") return undefined;
  const table = element.closest("table");
  if (table?.parentElement?.getAttribute("data-mqti-group-kind") !== "block") return undefined;
  const columns = Array.from(table.querySelectorAll(":scope > colgroup > col"));
  const widths = columns.map((column) => {
    const width = column
      .getAttribute("style")
      ?.match(/(?:^|;)\s*width\s*:\s*([\d.]+)px\s*(?:;|$)/i);
    return width ? Number(width[1]) : 0;
  });
  if (!widths.length || widths.some((width) => !Number.isFinite(width) || width <= 0))
    return undefined;
  const index = columns.indexOf(element);
  if (index < 0) return undefined;
  const total = widths.reduce(
    (sum, width, columnIndex) =>
      sum + width * Math.max(1, Number(columns[columnIndex].getAttribute("span")) || 1),
    0
  );
  return { width: `${(widths[index] / total) * 100}%` };
}
