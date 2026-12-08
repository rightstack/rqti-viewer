import { PARAGRAPH_GROUP_LABEL_GAP, PARAGRAPH_GROUP_OUTER_GAP } from "./paragraphGroupGeometry";
import type { ParagraphGroupSpacing } from "./types";

export function isValidParagraphGroupSpacing(value: unknown): value is ParagraphGroupSpacing {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const spacing = value as Record<string, unknown>;
  return spacing.mode === "auto" || spacing.mode === "equal";
}

export function sameParagraphGroupSpacing(a: ParagraphGroupSpacing, b: ParagraphGroupSpacing) {
  return a.mode === b.mode;
}

/** 한 호스트의 같은 균등 설정 묶음만 최대 여백을 공유한다. 글자/기호 크기는 바꾸지 않는다. */
export function resolveParagraphGroupSpacingWidths(
  groups: ReadonlyArray<{ id: string; labelWidth: number; spacing?: ParagraphGroupSpacing }>
): Map<string, number> {
  const widths = new Map(
    groups.map((group) => [
      group.id,
      group.labelWidth + PARAGRAPH_GROUP_LABEL_GAP + PARAGRAPH_GROUP_OUTER_GAP,
    ])
  );
  const equalWidth = Math.max(
    0,
    ...groups
      .filter((group) => group.spacing?.mode === "equal")
      .map((group) => widths.get(group.id)!)
  );
  for (const group of groups) if (group.spacing?.mode === "equal") widths.set(group.id, equalWidth);
  return widths;
}
