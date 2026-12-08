import type { ParagraphGroupIdentity, ParagraphGroupSide } from "./types";

export const PARAGRAPH_GROUP_LABEL_GAP = 8;
export const PARAGRAPH_GROUP_LABEL_VERTICAL_GAP = 2;
export const PARAGRAPH_GROUP_OUTER_GAP = 4;
export const PARAGRAPH_GROUP_CAP_OUTSET = 3;

export interface ParagraphGroupDisplayTarget extends ParagraphGroupIdentity {
  /** 여백을 예약할 기존 문단/블록. 저장 트리를 표시용 래퍼로 변경하지 않는다. */
  boundary: HTMLElement;
  rects: () => DOMRect[];
  kind: "text" | "block";
  /** LF로 구분된 문단은 단위별 float shape로 여백을 예약한다. */
  textFlow?: boolean;
  /** native 목록 번호도 함께 이동하도록 항목 바깥 여백을 예약한다. */
  reserveWithMargin?: boolean;
  /** outside 목록 번호·글머리가 본문 왼쪽에 차지하는 폭(CSS px). */
  listMarkerInset?: () => number;
  /** 균등 모드에서 같은 컨테이너·들여쓰기의 목록이 번호 폭을 공유한다. */
  listAlignment?: { list: HTMLElement; container: Element };
}

export interface ParagraphGroupGeometry extends Pick<ParagraphGroupIdentity, "id" | "label" | "side"> {
  descriptionId: string;
  font: string;
  top: number;
  height: number;
  x: number;
  labelWidth: number;
  fontSize: number;
  capTop: number;
  capBottom: number;
  bounds: { left: number; top: number; width: number; height: number };
}

/** 상하 끝선은 글자 중앙에서 각각 3px 확장하고, 이름 높이만큼 가운데를 비운다. */
export function paragraphGroupBracketPath(
  height: number,
  fontSize: number,
  side: ParagraphGroupSide,
  top = 1,
  bottom = Math.max(1, height - 1),
  labelWidth = 0
) {
  const direction = side === "left" ? 1 : -1;
  // 세로선은 라벨 중앙, 끝선은 라벨 반 너비와 본문 쪽 여백만큼 뻗는다.
  const cap = direction * (labelWidth / 2 + PARAGRAPH_GROUP_LABEL_GAP - 2);
  // 한 줄 묶음에서는 라벨을 가로지르지 않고 본문 쪽에 짧은 선만 표시한다.
  if (bottom - top < 1) return `M ${cap - direction * 4} ${top} H ${cap}`;
  const capTop = top - PARAGRAPH_GROUP_CAP_OUTSET;
  const capBottom = bottom + PARAGRAPH_GROUP_CAP_OUTSET;
  const middle = height / 2;
  // 라벨의 line-height: 1과 같은 높이에 위아래 2px 여유만 둔다.
  const gap = fontSize / 2 + PARAGRAPH_GROUP_LABEL_VERTICAL_GAP;
  if (middle - gap <= capTop || middle + gap >= capBottom)
    return `M ${cap} ${capTop} H 0 M 0 ${capBottom} H ${cap}`;
  return `M ${cap} ${capTop} H 0 V ${middle - gap} M 0 ${middle + gap} V ${capBottom} H ${cap}`;
}

export function paragraphGroupScale(host: HTMLElement) {
  const rect = host.getBoundingClientRect();
  return {
    x: host.offsetWidth ? rect.width / host.offsetWidth || 1 : 1,
    y: host.offsetHeight ? rect.height / host.offsetHeight || 1 : 1,
  };
}
