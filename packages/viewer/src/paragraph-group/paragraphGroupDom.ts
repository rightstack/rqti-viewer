import type { ParagraphGroupDisplayTarget } from "./paragraphGroupGeometry";
import { isValidParagraphGroupSpacing, sameParagraphGroupSpacing } from "./paragraphGroupSpacing";
import type { ParagraphGroupIdentity } from "./types";

export const PARAGRAPH_GROUP_MARKER = "[data-mqti-group-id]";
const BOX_SELECTOR = ".qti-ext-example, .qti-ext-stimulus, .qti-ext-prompt, .qti-ext-sub-question";

/** XML의 직접 블록과 뷰어가 표에 추가한 스크롤·테두리 레이어 구조를 함께 인식한다. */
function getParagraphGroupBlockContent(element: Element): Element | null {
  const child = element.firstElementChild;
  if (!child) return null;
  if (child.matches("table, .qti-ext-vcq-grid")) return child;
  if (!child.matches(".qti-ext-table-scroll") || child.children.length !== 1) return null;
  const layout = child.firstElementChild!;
  if (!layout.matches(".qti-ext-table-layout")) return null;
  const table = layout.firstElementChild;
  if (!table?.matches("table.qti-ext-table")) return null;
  if (
    Array.from(layout.children).some(
      (sibling) => sibling !== table && !sibling.matches("svg.qti-ext-table-lines")
    )
  )
    return null;
  return table;
}

export function readParagraphGroupMarker(element: Element) {
  const id = element.getAttribute("data-mqti-group-id");
  const label = element.getAttribute("data-mqti-group-label");
  const side = element.getAttribute("data-mqti-group-side");
  const kind = element.getAttribute("data-mqti-group-kind");
  const mode = element.getAttribute("data-mqti-group-spacing-mode");
  const spacing = { mode };
  if (!isValidParagraphGroupSpacing(spacing)) return null;
  const tag = element.tagName.toLowerCase();
  if (
    !id?.trim() ||
    !label?.trim() ||
    label !== label.trim() ||
    (side !== "left" && side !== "right")
  )
    return null;
  if (!((kind === "text" && tag === "span") || (kind === "block" && tag === "div"))) return null;
  if (element.parentElement?.closest("table, .qti-ext-vcq-grid")) return null;
  if (
    element.querySelector(PARAGRAPH_GROUP_MARKER) ||
    element.parentElement?.closest(PARAGRAPH_GROUP_MARKER)
  )
    return null;
  if (kind === "text" && !element.closest("p")) return null;
  if (kind === "block") {
    if (element.closest("p")) return null;
    if (
      element.children.length !== 1 ||
      !getParagraphGroupBlockContent(element) ||
      Array.from(element.childNodes).some(
        (node) => node.nodeType === Node.TEXT_NODE && !!node.textContent?.trim()
      )
    )
      return null;
  }
  return { id, label, side, kind, spacing } as ParagraphGroupIdentity & {
    kind: "text" | "block";
  };
}

/** XML→React 두 파서가 같은 묶음 속성 목록을 사용한다. */
export function collectParagraphGroupDomProps(element: Element): Record<string, string> {
  const marker = readParagraphGroupMarker(element);
  if (!marker) return {};
  return {
    "data-mqti-group-id": marker.id,
    "data-mqti-group-label": marker.label,
    "data-mqti-group-side": marker.side,
    "data-mqti-group-kind": marker.kind,
    "data-mqti-group-spacing-mode": marker.spacing.mode,
  };
}

export function hasParagraphGroupText(element: Element) {
  return !!element.querySelector('[data-mqti-group-kind="text"]');
}

/** 실제 LF가 있는 문단은 묶음 단위별로 여백을 적용한다. 자동 줄바꿈은 제외한다. */
export function hasParagraphGroupDomTextFlow(element: Element) {
  return hasParagraphGroupText(element) && !!element.textContent?.includes("\n");
}

/** 일반 내용·다른 단위를 건너뛰어 괄호를 연결하지 않는다. */
function continuous(previous: HTMLElement, next: HTMLElement) {
  const range = previous.ownerDocument.createRange();
  range.setStartAfter(previous);
  range.setEndBefore(next);
  const gap = range.cloneContents();
  if (
    gap.textContent?.trim() ||
    gap.querySelector(
      `${PARAGRAPH_GROUP_MARKER}, table, .qti-ext-vcq-grid, img, svg, math, mjx-container, audio, video, input, select, textarea, br`
    ) ||
    gap.querySelector(BOX_SELECTOR)
  )
    return false;
  const previousP = previous.closest("p"),
    nextP = next.closest("p");
  if (previousP && previousP === nextP) return (gap.textContent?.match(/\n/g) ?? []).length === 1;
  const paragraphs = Array.from(gap.querySelectorAll("p"));
  if (previousP && paragraphs.length) {
    const end = paragraphs.shift();
    if (end?.textContent?.includes("\n")) return false;
  }
  if (nextP && paragraphs.length) {
    const start = paragraphs.pop();
    if (start?.textContent?.includes("\n")) return false;
  }
  return paragraphs.length === 0;
}

/** native marker를 복제해 두 자리 번호·사용자 지정 글머리의 실제 폭을 측정한다. */
function getViewerListMarkerInset(item: HTMLElement) {
  const list = item.parentElement!;
  const style = getComputedStyle(item);
  if (style.listStylePosition !== "outside" || style.listStyleType === "none") return 0;
  const probe = list.cloneNode(false) as HTMLElement;
  const marker = item.cloneNode(false) as HTMLLIElement;
  probe.removeAttribute("id");
  marker.removeAttribute("id");
  probe.className = `${list.className} qti-ext-pg-ruler`;
  probe.setAttribute("data-mqti-group-layer", "");
  Object.assign(probe.style, {
    position: "absolute",
    width: "max-content",
    margin: "0",
    padding: "0",
    border: "0",
  });
  Object.assign(marker.style, {
    font: style.font,
    listStylePosition: "inside",
    listStyleType: style.listStyleType,
    margin: "0",
    padding: "0",
    textIndent: "0",
    width: "max-content",
  });
  if (list.tagName === "OL") {
    const reversed = list.hasAttribute("reversed");
    let value = Number(list.getAttribute("start") ?? (reversed ? list.children.length : 1));
    for (const sibling of Array.from(list.children)) {
      if (sibling.hasAttribute("value")) value = Number(sibling.getAttribute("value"));
      if (sibling === item) break;
      value += reversed ? -1 : 1;
    }
    marker.value = value;
  }
  probe.append(marker);
  // 빈 항목은 번호 뒤 공백이 접혀 실제 outside marker보다 좁게 측정될 수 있다.
  marker.textContent = "\u200b";
  list.parentElement!.append(probe);
  try {
    const scale = item.offsetWidth ? item.getBoundingClientRect().width / item.offsetWidth || 1 : 1;
    return Math.ceil(marker.getBoundingClientRect().width / scale);
  } finally {
    probe.remove();
  }
}

/** 한 표시 호스트만 수집하며, 같은 ID여도 다른 영역과 연결하지 않는다. */
export function getParagraphGroupDomTargets(host: HTMLElement | null): ParagraphGroupDisplayTarget[] {
  if (!host) return [];
  const groups = new Map<
    string,
    Array<{
      element: HTMLElement;
      marker: NonNullable<ReturnType<typeof readParagraphGroupMarker>>;
    }>
  >();
  const invalid = new Set<string>();
  for (const element of host.querySelectorAll<HTMLElement>(PARAGRAPH_GROUP_MARKER)) {
    if (element.closest("[data-mqti-group-scope]") !== host) continue;
    const id = element.getAttribute("data-mqti-group-id") ?? "";
    const marker = readParagraphGroupMarker(element);
    if (!marker) {
      invalid.add(id);
      continue;
    }
    const entries = groups.get(id) ?? [];
    entries.push({ element, marker });
    groups.set(id, entries);
  }
  const targets: ParagraphGroupDisplayTarget[] = [];
  for (const [id, entries] of groups) {
    if (invalid.has(id)) continue;
    const first = entries[0];
    if (
      entries.some(
        ({ element, marker }, index) =>
          marker.label !== first.marker.label ||
          marker.side !== first.marker.side ||
          !sameParagraphGroupSpacing(marker.spacing, first.marker.spacing) ||
          element.closest(".qti-ext-column") !== first.element.closest(".qti-ext-column") ||
          element.closest(BOX_SELECTOR) !== first.element.closest(BOX_SELECTOR) ||
          (index > 0 && !continuous(entries[index - 1].element, element))
      )
    )
      continue;
    for (const { element, marker } of entries) {
      const paragraph = marker.kind === "text" ? element.closest("p")! : null;
      const listItem = paragraph?.parentElement?.tagName === "LI" ? paragraph.parentElement : null;
      const boundary =
        listItem && !hasParagraphGroupDomTextFlow(paragraph!) ? listItem : (paragraph ?? element);
      targets.push({
        ...marker,
        boundary,
        reserveWithMargin: boundary === listItem,
        listMarkerInset:
          listItem && (boundary === listItem || marker.spacing.mode === "equal")
            ? () => getViewerListMarkerInset(listItem)
            : undefined,
        listAlignment: listItem
          ? {
              list: listItem.parentElement!,
              container: listItem.closest(
                `${BOX_SELECTOR}, .qti-ext-column, [data-mqti-group-scope]`
              )!,
            }
          : undefined,
        textFlow: marker.kind === "text" && !!boundary.querySelector(":scope > .qti-ext-pg-flow"),
        rects: () => {
          if (marker.kind === "block") {
            const content = getParagraphGroupBlockContent(element)!;
            const rect = content.getBoundingClientRect();
            const viewport = content.closest(".qti-ext-table-scroll");
            if (!viewport) return [rect];
            // 표 내용이 내부 스크롤로 넓어져도 묶음 기호는 화면에 보이는 표를 감싼다.
            const visible = viewport.getBoundingClientRect();
            const left = Math.max(rect.left, visible.left);
            const right = Math.min(rect.right, visible.right);
            return [new DOMRect(left, rect.top, Math.max(0, right - left), rect.height)];
          }
          const range = element.ownerDocument.createRange();
          range.selectNodeContents(element);
          const rects = Array.from(range.getClientRects());
          return rects.length ? rects : Array.from(element.getClientRects());
        },
      });
    }
  }
  return targets;
}
