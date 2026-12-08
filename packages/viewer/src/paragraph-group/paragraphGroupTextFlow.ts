import { type ParagraphGroupDisplayTarget } from "./paragraphGroupGeometry";

export const PARAGRAPH_GROUP_FLOW_PROPERTIES = [
  "--qti-pg-flow-height",
  "--qti-pg-flow-left-width",
  "--qti-pg-flow-right-width",
  "--qti-pg-flow-left-shape",
  "--qti-pg-flow-right-shape",
] as const;

interface Band {
  top: number;
  bottom: number;
  width: number;
}

function polygon(bands: Band[], width: number, height: number, right: boolean) {
  const ys = [...new Set([0, height, ...bands.flatMap((band) => [band.top, band.bottom])])].sort(
    (a, b) => a - b
  );
  const point = (x: number, y: number) => `${right ? width - x : x}px ${y}px`;
  const points = [point(0, 0)];
  for (let i = 0; i < ys.length - 1; i++) {
    const top = ys[i],
      bottom = ys[i + 1];
    const extent = Math.max(
      0,
      ...bands.filter((band) => band.top < bottom && band.bottom > top).map((band) => band.width)
    );
    points.push(point(extent, top), point(extent, bottom));
  }
  points.push(point(0, height));
  return `polygon(${points.join(", ")})`;
}

/** 생성 콘텐츠의 float shape로 LF 단위만 들여쓴다. 텍스트·마크·인라인 DOM은 재작성하지 않는다. */
export function updateParagraphGroupTextFlow(
  element: HTMLElement,
  targets: ParagraphGroupDisplayTarget[],
  reservedWidths: Map<string, number>,
  scaleY: number
) {
  const origin = element.getBoundingClientRect();
  const sides: Record<"left" | "right", Band[]> = { left: [], right: [] };
  let height = origin.height / scaleY;
  for (const target of targets) {
    const rects = target.rects().filter((rect) => rect.height > 0);
    if (!rects.length) continue;
    // 글꼴의 글리프가 line box보다 조금 클 수 있어 양끝을 1px 안쪽으로 잡는다.
    // 인접한 일반 줄에 shape가 걸려 함께 들여써지는 것을 방지한다.
    const rectTop = Math.min(...rects.map((rect) => (rect.top - origin.top) / scaleY));
    const rectBottom = Math.max(...rects.map((rect) => (rect.bottom - origin.top) / scaleY));
    const inset = Math.min(1, (rectBottom - rectTop) / 4);
    const top = Math.max(0, rectTop + inset);
    const bottom = rectBottom - inset;
    sides[target.side].push({
      top,
      bottom,
      width: reservedWidths.get(target.id) ?? 0,
    });
    height = Math.max(height, bottom);
  }
  let changed = false;
  const set = (property: string, value: string) => {
    if (element.style.getPropertyValue(property) === value) return;
    element.style.setProperty(property, value);
    changed = true;
  };
  set("--qti-pg-flow-height", `${height}px`);
  for (const side of ["left", "right"] as const) {
    const width = Math.max(0, ...sides[side].map((band) => band.width));
    set(`--qti-pg-flow-${side}-width`, `${width}px`);
    set(`--qti-pg-flow-${side}-shape`, polygon(sides[side], width, height, side === "right"));
  }
  return changed;
}
