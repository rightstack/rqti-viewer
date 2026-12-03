import { type ReactNode, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { TableElementType } from "./table.types";
import { resolveTableRowHeights } from "./tableRowHeightLayout";
import { resolveTableCellShading } from "./tableShading";
import "./table.css";
import { getTablePresentation } from "./tablePresentation";
import { getTableViewportColumns } from "./tableViewportColumns";

export function QtiTable({
  table,
  contents,
}: {
  table: TableElementType;
  contents: ReactNode[][];
}) {
  const ref = useRef<HTMLTableElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const [layout, setLayout] = useState<{ table: TableElementType; widths: number[] } | null>(null);
  const [geometry, setGeometry] = useState<{
    x: number[];
    y: number[];
    width: number;
    height: number;
  } | null>(null);
  const widths = layout?.table === table ? layout.widths : table.columnWidths;
  const width = widths.reduce((sum, w) => sum + w, 0);
  const presentation = useMemo(() => getTablePresentation(table, widths), [table, widths]);

  useLayoutEffect(() => {
    const el = ref.current;
    const viewport = viewportRef.current;
    const doc = el?.ownerDocument;
    const view = doc?.defaultView;
    if (!el || !viewport || !doc || !view) return;
    let frame = 0;
    let disposed = false;
    const measure = () => {
      const nextWidths = getTableViewportColumns(table, el, view, viewport.clientWidth);
      setLayout((current) => {
        if (!nextWidths) return null;
        if (current?.table === table && nextWidths.every((size, i) => size === current.widths[i]))
          return current;
        return { table, widths: nextWidths };
      });
      const rows = Array.from(el.rows);
      const minimums: Array<{ cellId: string; width: number; height: number }> = [];
      const base = view.getComputedStyle(el);
      const baseLine = parseFloat(base.lineHeight) || parseFloat(base.fontSize) * 1.5;
      const rowLineHeights = rows.map(() => baseLine);
      const rowInsets = rows.map(() => 0);
      rows.forEach((row, r) => {
        Array.from(row.cells).forEach((cell, c) => {
          const content = cell.firstElementChild as HTMLElement | null;
          if (!content) return;
          const style = view.getComputedStyle(content);
          const line = parseFloat(style.lineHeight) || baseLine;
          const css = view.getComputedStyle(cell);
          const padding =
            parseFloat(css.paddingTop) +
            parseFloat(css.paddingBottom) +
            (parseFloat(css.borderTopWidth) + parseFloat(css.borderBottomWidth)) / 2;
          // 시작 셀이 없는 기존 행도 자신을 덮는 셀의 현재 테마 여백을 사용한다.
          for (let i = r; i < Math.min(rows.length, r + cell.rowSpan); i++) {
            rowLineHeights[i] = Math.max(rowLineHeights[i], line);
            rowInsets[i] = Math.max(rowInsets[i], padding);
          }
          minimums.push({
            cellId: table.children[r].children[c].cellId,
            width: 0,
            height: content.getBoundingClientRect().height + padding,
          });
        });
      });
      const heights = resolveTableRowHeights(table, {
        rowHeights: rows.map((row) => row.getBoundingClientRect().height),
        minimums,
        rowLineHeights,
        rowInsets,
      });
      if (heights)
        rows.forEach((row, i) => {
          const height = `${heights[i]}px`;
          if (row.style.height !== height) row.style.height = height;
        });
      const origin = el.getBoundingClientRect();
      const cols = Array.from(el.querySelectorAll("col"));
      const x = cols.map((col) => col.getBoundingClientRect().left - origin.left);
      x.push(cols[cols.length - 1].getBoundingClientRect().right - origin.left);
      const y = rows.map((row) => row.getBoundingClientRect().top - origin.top);
      y.push(rows[rows.length - 1].getBoundingClientRect().bottom - origin.top);
      const next = { x, y, width: origin.width, height: origin.height };
      setGeometry((old) => (JSON.stringify(old) === JSON.stringify(next) ? old : next));
    };
    const schedule = () => {
      if (disposed || frame) return;
      frame = view.requestAnimationFrame(() => {
        frame = 0;
        measure();
      });
    };
    measure();
    // 표시 행 높이 자체의 변경으로 재측정을 반복하지 않는다.
    const sizes = new WeakMap<Element, { width: number; height: number }>();
    const observer = new ResizeObserver((entries) => {
      let changed = false;
      for (const { target } of entries) {
        const { width: measuredWidth, height: measuredHeight } = target.getBoundingClientRect();
        const previous = sizes.get(target);
        sizes.set(target, { width: measuredWidth, height: measuredHeight });
        if (
          previous &&
          (previous.width !== measuredWidth ||
            (target !== el && target !== viewport && previous.height !== measuredHeight))
        )
          changed = true;
      }
      if (changed) schedule();
    });
    const observe = (target: Element) => {
      const { width: measuredWidth, height: measuredHeight } = target.getBoundingClientRect();
      sizes.set(target, { width: measuredWidth, height: measuredHeight });
      observer.observe(target);
    };
    observe(el);
    observe(viewport);
    const observedContents = new Set<Element>();
    const observeContents = () => {
      for (const content of observedContents) {
        if (el.contains(content)) continue;
        observer.unobserve(content);
        observedContents.delete(content);
      }
      el.querySelectorAll(".qti-ext-table-cell-content").forEach((content) => {
        if (observedContents.has(content)) return;
        observedContents.add(content);
        observe(content);
      });
    };
    observeContents();
    const oldStyle = doc.createElement("div").style;
    const mutation = new MutationObserver((records) => {
      const relevant = records.some((record) => {
        if (record.type !== "attributes" || record.attributeName !== "style") return true;
        const target = record.target as HTMLElement;
        oldStyle.cssText = record.oldValue ?? "";
        const properties = new Set([...Array.from(oldStyle), ...Array.from(target.style)]);
        // 이 계산이 쓴 tr.height만의 변경은 새 테마 변경이 아니다.
        return [...properties].some(
          (property) =>
            !(target.tagName === "TR" && property === "height") &&
            (oldStyle.getPropertyValue(property) !== target.style.getPropertyValue(property) ||
              oldStyle.getPropertyPriority(property) !== target.style.getPropertyPriority(property))
        );
      });
      if (!relevant) return;
      observeContents();
      schedule();
    });
    mutation.observe(el, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: ["style", "class", "data-theme", "rowspan", "colspan"],
      attributeOldValue: true,
    });
    for (let parent = el.parentElement; parent; parent = parent.parentElement)
      mutation.observe(parent, {
        attributes: true,
        attributeFilter: ["style", "class", "data-theme"],
        attributeOldValue: true,
      });
    doc.fonts.addEventListener("loadingdone", schedule);
    void doc.fonts.ready.then(() => {
      if (!disposed) schedule();
    });
    el.addEventListener("load", schedule, true);
    view.addEventListener("resize", schedule);
    return () => {
      disposed = true;
      mutation.disconnect();
      observer.disconnect();
      view.cancelAnimationFrame(frame);
      doc.fonts.removeEventListener("loadingdone", schedule);
      el.removeEventListener("load", schedule, true);
      view.removeEventListener("resize", schedule);
    };
  }, [table]);

  const lines = geometry
    ? presentation.overlay.map(({ axis, row, column, border }) => {
        if (border.style === "none") return null;
        const horizontal = axis === "horizontal";
        const stroke = border.style === "thick" ? 2 : 1;
        const snap = (n: number) =>
          border.style === "dotted" ? n : Math.round(n - stroke / 2) + stroke / 2;
        return (
          <line
            key={`${axis}-${row}-${column}`}
            x1={snap(geometry.x[column])}
            y1={snap(geometry.y[row])}
            x2={snap(geometry.x[column + (horizontal ? 1 : 0)])}
            y2={snap(geometry.y[row + (horizontal ? 0 : 1)])}
            stroke={
              border.color === "accent"
                ? "var(--qti-table-accent)"
                : "var(--qti-base-text-color, #000)"
            }
            strokeWidth={stroke}
            strokeDasharray={border.style === "dotted" ? "1 2" : undefined}
            shapeRendering={border.style === "dotted" ? undefined : "crispEdges"}
          />
        );
      })
    : [];

  return (
    // 키보드 사용자도 표 영역을 가로 스크롤할 수 있도록 포커스를 제공한다.
    <div
      ref={viewportRef}
      className="qti-ext-table-scroll"
      role="region"
      aria-label="표"
      // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
      tabIndex={0}
    >
      <div
        className="qti-ext-table-layout"
        style={{
          width,
          marginLeft: table.align === "left" ? 0 : "auto",
          marginRight: table.align === "right" ? 0 : "auto",
        }}
      >
        <table ref={ref} className="qti-ext-table" style={{ width }}>
          <colgroup>
            {presentation.columnWidths.map((w, i) => (
              <col key={table.columnIds![i]} style={{ width: w }} />
            ))}
          </colgroup>
          <tbody>
            {table.children.map((row, r) => (
              <tr key={row.rowId}>
                {row.children.map((cell, c) => {
                  const shading = resolveTableCellShading(table, r, cell).value;
                  const align = cell.align ?? table.defaults.cellAlign;
                  return (
                    <td
                      key={cell.cellId}
                      rowSpan={cell.rowSpan}
                      colSpan={cell.colSpan}
                      data-shading={shading}
                      data-align={align}
                      style={{
                        ...presentation.cellStyles.get(cell.cellId),
                        textAlign: align,
                        verticalAlign: cell.verticalAlign ?? table.defaults.cellVerticalAlign,
                      }}
                    >
                      {contents[r][c]}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
        {presentation.overlay.length > 0 && (
          <svg
            className="qti-ext-table-lines"
            width={geometry?.width ?? 0}
            height={geometry?.height ?? 0}
            aria-hidden="true"
          >
            {lines}
          </svg>
        )}
      </div>
    </div>
  );
}
