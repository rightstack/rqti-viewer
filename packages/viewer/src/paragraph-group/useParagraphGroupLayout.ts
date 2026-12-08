import { type RefObject, useEffect, useState } from "react";
import {
  PARAGRAPH_GROUP_LABEL_GAP,
  PARAGRAPH_GROUP_OUTER_GAP,
  type ParagraphGroupDisplayTarget,
  type ParagraphGroupGeometry,
  paragraphGroupScale,
} from "./paragraphGroupGeometry";
import { resolveParagraphGroupSpacingWidths } from "./paragraphGroupSpacing";
import {
  PARAGRAPH_GROUP_FLOW_PROPERTIES,
  updateParagraphGroupTextFlow,
} from "./paragraphGroupTextFlow";

interface Reservation {
  leftProperty: "paddingLeft" | "marginLeft";
  rightProperty: "paddingRight" | "marginRight";
  description: string | null;
  left: string;
  right: string;
  baseLeft: number;
  baseRight: number;
  flow: string[];
}

/** DOM 재배치만 수행한다. 저장 XML에는 측정값을 기록하지 않는다. */
export function useParagraphGroupLayout(
  hostRef: RefObject<HTMLElement | null>,
  getTargets: () => ParagraphGroupDisplayTarget[],
  descriptionPrefix: string,
  rulerClassName = "qti-edit__pg-ruler"
) {
  const [geometry, setGeometry] = useState<ParagraphGroupGeometry[]>([]);
  // 부모 호스트의 ref 부착이 완료된 뒤 자식 오버레이의 측정을 시작한다.
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let disposed = false;
    let frame = 0;
    const reserved = new Map<HTMLElement, Reservation>();
    const restore = (element: HTMLElement, previous: Reservation) => {
      element.style[previous.leftProperty] = previous.left;
      element.style[previous.rightProperty] = previous.right;
      PARAGRAPH_GROUP_FLOW_PROPERTIES.forEach((property, index) => {
        if (previous.flow[index]) element.style.setProperty(property, previous.flow[index]);
        else element.style.removeProperty(property);
      });
      if (previous.description === null) element.removeAttribute("aria-describedby");
      else element.setAttribute("aria-describedby", previous.description);
      element.removeAttribute("data-mqti-group-reserved");
      element.removeAttribute("data-mqti-group-original-left");
      element.removeAttribute("data-mqti-group-original-right");
      element.removeAttribute("data-mqti-group-original-description");
    };
    const ownedMutation = (node: Node) => {
      const element = node instanceof Element ? node : node.parentElement;
      return !!element?.closest("[data-mqti-group-layer]");
    };
    const observer = new MutationObserver((records) => {
      if (
        records.some(
          (record) =>
            !(
              record.type === "childList" &&
              [...record.addedNodes, ...record.removedNodes].every(ownedMutation)
            ) &&
            !ownedMutation(record.target) &&
            !(
              record.type === "attributes" &&
              reserved.has(record.target as HTMLElement) &&
              (record.attributeName === "style" ||
                record.attributeName === "data-mqti-group-reserved" ||
                record.attributeName?.startsWith("data-mqti-group-original-") ||
                record.attributeName === "aria-describedby")
            )
        )
      )
        schedule();
    });
    const resize = new ResizeObserver(() => schedule());
    const observed = new Set<HTMLElement>([host]);
    resize.observe(host);
    const measure = () => {
      if (disposed) return;
      const targets = getTargets().filter((target) => host.contains(target.boundary));
      const active = new Set(targets.map((target) => target.boundary));
      for (const [element, previous] of reserved) {
        if (active.has(element)) {
          element.style[previous.leftProperty] = previous.left;
          element.style[previous.rightProperty] = previous.right;
          continue;
        }
        restore(element, previous);
        reserved.delete(element);
      }
      const scale = paragraphGroupScale(host);
      const groups = new Map<string, ParagraphGroupDisplayTarget[]>();
      const requirements = new Map<HTMLElement, { left: number; right: number }>();
      const widths = new Map<string, number>();
      // 일반 DOM 문자열로 실제 글꼴 너비를 재며 이름을 HTML로 해석하지 않는다.
      const ruler = host.ownerDocument.createElement("span");
      ruler.className = rulerClassName;
      ruler.setAttribute("data-mqti-group-layer", "");
      host.append(ruler);
      for (const target of targets) {
        const style = getComputedStyle(target.boundary);
        ruler.style.font = style.font;
        ruler.textContent = target.label;
        const width = Math.ceil(ruler.getBoundingClientRect().width / scale.x);
        widths.set(target.id, Math.max(widths.get(target.id) ?? 0, width));
        const parts = groups.get(target.id) ?? [];
        parts.push(target);
        groups.set(target.id, parts);
        const leftProperty = target.reserveWithMargin ? "marginLeft" : "paddingLeft";
        const rightProperty = target.reserveWithMargin ? "marginRight" : "paddingRight";
        if (!reserved.has(target.boundary))
          reserved.set(target.boundary, {
            leftProperty,
            rightProperty,
            description: target.boundary.getAttribute("aria-describedby"),
            left: target.boundary.style[leftProperty],
            right: target.boundary.style[rightProperty],
            baseLeft: parseFloat(style[leftProperty]) || 0,
            baseRight: parseFloat(style[rightProperty]) || 0,
            flow: PARAGRAPH_GROUP_FLOW_PROPERTIES.map((property) =>
              target.boundary.style.getPropertyValue(property)
            ),
          });
        else {
          const previous = reserved.get(target.boundary)!;
          previous.baseLeft = parseFloat(style[leftProperty]) || 0;
          previous.baseRight = parseFloat(style[rightProperty]) || 0;
        }
      }
      ruler.remove();
      // native 번호/글머리의 기본 여백 차이를 들여쓰기 수준 차이로 보지 않는다.
      // 같은 컨테이너·중첩 수준 안에서 가장 바깥 marker 기준선을 공유한다.
      const markerInsets = new Map<ParagraphGroupDisplayTarget, number>();
      const alignedLists: Array<{
        container: Element;
        depth: number;
        left: number;
        targets: Array<{ target: ParagraphGroupDisplayTarget; left: number }>;
      }> = [];
      for (const target of targets) {
        const inset = target.side === "left" ? (target.listMarkerInset?.() ?? 0) : 0;
        markerInsets.set(target, inset);
        if (target.spacing.mode !== "equal" || target.side !== "left" || !target.listAlignment)
          continue;
        const { list, container } = target.listAlignment;
        let depth = 0;
        for (
          let parent: Element | null = list;
          parent && parent !== container;
          parent = parent.parentElement
        )
          if (parent.matches("ol, ul")) depth++;
        const left =
          target.boundary.getBoundingClientRect().left / scale.x +
          (parseFloat(getComputedStyle(target.boundary).paddingLeft) || 0);
        const alignment = alignedLists.find(
          (entry) => entry.container === container && entry.depth === depth
        );
        if (alignment) {
          alignment.targets.push({ target, left });
          alignment.left = Math.min(alignment.left, left - inset);
        } else
          alignedLists.push({ container, depth, left: left - inset, targets: [{ target, left }] });
      }
      for (const alignment of alignedLists)
        for (const { target, left } of alignment.targets)
          markerInsets.set(target, left - alignment.left);
      const reservedWidths = resolveParagraphGroupSpacingWidths(
        Array.from(groups, ([id, parts]) => ({
          id,
          labelWidth: widths.get(id) ?? 0,
          spacing: parts[0].spacing,
        }))
      );
      const descriptions = new Map(
        Array.from(groups.keys(), (id, index) => [id, `${descriptionPrefix}-${index}`])
      );
      for (const target of targets) {
        if (target.textFlow) {
          if (!requirements.has(target.boundary))
            requirements.set(target.boundary, { left: 0, right: 0 });
          continue;
        }
        const sides = requirements.get(target.boundary) ?? { left: 0, right: 0 };
        sides[target.side] = Math.max(sides[target.side], reservedWidths.get(target.id) ?? 0);
        requirements.set(target.boundary, sides);
      }
      const flows = new Map<HTMLElement, ParagraphGroupDisplayTarget[]>();
      for (const target of targets) {
        if (!target.textFlow) continue;
        const parts = flows.get(target.boundary) ?? [];
        parts.push(target);
        flows.set(target.boundary, parts);
      }
      for (const [element, parts] of flows) {
        if (updateParagraphGroupTextFlow(element, parts, reservedWidths, scale.y)) schedule();
      }
      for (const [element, sides] of requirements) {
        const previous = reserved.get(element)!;
        const left = `${previous.baseLeft + sides.left}px`;
        const right = `${previous.baseRight + sides.right}px`;
        if (element.style[previous.leftProperty] !== left)
          element.style[previous.leftProperty] = left;
        if (element.style[previous.rightProperty] !== right)
          element.style[previous.rightProperty] = right;
        if (!element.hasAttribute("data-mqti-group-reserved"))
          element.setAttribute(
            "data-mqti-group-reserved",
            previous.leftProperty === "marginLeft" ? "margin" : ""
          );
        element.setAttribute("data-mqti-group-original-left", previous.left);
        element.setAttribute("data-mqti-group-original-right", previous.right);
        element.setAttribute("data-mqti-group-original-description", previous.description ?? "");
        const labels = targets
          .filter((target) => target.boundary === element)
          .map((target) => descriptions.get(target.id)!);
        const description = [...new Set([...(previous.description?.split(/\s+/) ?? []), ...labels])]
          .filter(Boolean)
          .join(" ");
        if (element.getAttribute("aria-describedby") !== description)
          element.setAttribute("aria-describedby", description);
      }
      // 여백 적용 후 자동 줄바꿈이 끝난 결과를 같은 프레임에서 다시 측정한다.
      const origin = host.getBoundingClientRect();
      const next: ParagraphGroupGeometry[] = [];
      for (const element of observed) {
        if (element !== host && !active.has(element)) {
          resize.unobserve(element);
          observed.delete(element);
        }
      }
      for (const [id, parts] of groups) {
        let top = Infinity,
          bottom = -Infinity,
          capTop = Infinity,
          capBottom = -Infinity,
          left = Infinity,
          right = -Infinity;
        const fontSize = parseFloat(getComputedStyle(parts[0].boundary).fontSize) || 16;
        for (const part of parts) {
          const style = getComputedStyle(part.boundary);
          const boundary = part.boundary.getBoundingClientRect();
          if (!observed.has(part.boundary)) {
            resize.observe(part.boundary);
            observed.add(part.boundary);
          }
          left = Math.min(
            left,
            (boundary.left - origin.left) / scale.x +
              (parseFloat(style.paddingLeft) || 0) +
              (part.textFlow && part.side === "left" ? (reservedWidths.get(part.id) ?? 0) : 0) -
              (markerInsets.get(part) ?? 0)
          );
          right = Math.max(
            right,
            (boundary.right - origin.left) / scale.x -
              (parseFloat(style.paddingRight) || 0) -
              (part.textFlow && part.side === "right" ? (reservedWidths.get(part.id) ?? 0) : 0)
          );
          const lineHeight = parseFloat(style.lineHeight) || fontSize * 1.4;
          for (const rect of part.rects()) {
            if (rect.height <= 0) continue;
            // 고정 너비 표·큰 인라인 콘텐츠가 넘칠 때도 기호가 내용 위에 겹치지 않는다.
            left = Math.min(left, (rect.left - origin.left) / scale.x);
            right = Math.max(right, (rect.right - origin.left) / scale.x);
            const leading =
              part.kind === "text" ? Math.max(0, (lineHeight - rect.height / scale.y) / 2) : 0;
            top = Math.min(top, (rect.top - origin.top) / scale.y - leading);
            bottom = Math.max(bottom, (rect.bottom - origin.top) / scale.y + leading);
            const center = ((rect.top + rect.bottom) / 2 - origin.top) / scale.y;
            capTop = Math.min(
              capTop,
              part.kind === "text" ? center : (rect.top - origin.top) / scale.y
            );
            capBottom = Math.max(
              capBottom,
              part.kind === "text" ? center : (rect.bottom - origin.top) / scale.y
            );
          }
        }
        if (!Number.isFinite(top) || bottom <= top) continue;
        const first = parts[0];
        const reservedWidth = reservedWidths.get(id) ?? 0;
        // 균등 묶음은 이름 슬롯도 공유해 라벨 중심과 SVG 폭·위치를 함께 맞춘다.
        const labelWidth = Math.max(
          0,
          reservedWidth - PARAGRAPH_GROUP_LABEL_GAP - PARAGRAPH_GROUP_OUTER_GAP
        );
        const labelGap = reservedWidth - labelWidth - PARAGRAPH_GROUP_OUTER_GAP;
        const inset = labelWidth / 2 + labelGap;
        const boundsLeft =
          first.side === "left" ? left - reservedWidth + PARAGRAPH_GROUP_OUTER_GAP : left;
        const boundsRight =
          first.side === "right" ? right + reservedWidth - PARAGRAPH_GROUP_OUTER_GAP : right;
        const labelHeight = fontSize * 1.4;
        const boundsTop = Math.min(top, (top + bottom - labelHeight) / 2);
        const boundsBottom = Math.max(bottom, (top + bottom + labelHeight) / 2);
        next.push({
          id,
          descriptionId: descriptions.get(id)!,
          font: getComputedStyle(first.boundary).font,
          label: first.label,
          side: first.side,
          fontSize,
          top: top + host.scrollTop - host.clientTop,
          height: bottom - top,
          capTop: capTop - top,
          capBottom: capBottom - top,
          x:
            (first.side === "left" ? left - inset : right + inset) +
            host.scrollLeft -
            host.clientLeft,
          labelWidth,
          bounds: {
            left: boundsLeft + host.scrollLeft - host.clientLeft,
            top: boundsTop + host.scrollTop - host.clientTop,
            width: boundsRight - boundsLeft,
            height: boundsBottom - boundsTop,
          },
        });
      }
      setGeometry((previous) =>
        JSON.stringify(previous) === JSON.stringify(next) ? previous : next
      );
    };
    const schedule = () => {
      if (disposed || frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        measure();
      });
    };
    observer.observe(host, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
    });
    // 본문 변경 없는 테마/장치/scale 전환도 측정한다. 상위 속성만 관찰한다.
    for (let parent = host.parentElement; parent; parent = parent.parentElement) {
      observer.observe(parent, {
        attributes: true,
        attributeFilter: ["class", "style", "data-device", "data-authoring-device"],
      });
    }
    host.addEventListener("load", schedule, true);
    window.addEventListener("resize", schedule);
    host.ownerDocument.fonts?.addEventListener("loadingdone", schedule);
    void host.ownerDocument.fonts?.ready.then(schedule);
    measure();
    return () => {
      disposed = true;
      cancelAnimationFrame(frame);
      observer.disconnect();
      resize.disconnect();
      host.removeEventListener("load", schedule, true);
      window.removeEventListener("resize", schedule);
      host.ownerDocument.fonts?.removeEventListener("loadingdone", schedule);
      reserved.forEach((previous, element) => restore(element, previous));
    };
  }, [hostRef, getTargets, descriptionPrefix, rulerClassName]);
  return geometry;
}
