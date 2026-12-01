/** Shared authoring/viewer policy. These are display values, never saved JSON fields. */
export const LIST_INDENT_UNIT_EM = { bullet: 1.2, number: 2.2 } as const;
const HYPHEN_LIST_INDENT_UNIT_EM = 0.8;

/** Largest ordinal using compact spacing; never limits editing or saved content. */
export function getListMarkerCompactThreshold(style: string | undefined): number | undefined {
  if (!style) return;
  if (/^(lower|upper)-alpha(?:-(circled|paren|bracket))?$/.test(style)) return 26;
  if (/^hangul-(consonant|syllable)(?:-(circled|paren|bracket))?$/.test(style)) return 14;
  if (/^(lower|upper)-roman(?:-(paren|bracket))?$/.test(style)) return 10;
  if (/^decimal(?:-(paren|bracket))?$/.test(style) || style === "circled") return 9;
}

export function getListMarkerLayout(style: string | undefined, lastOrdinal = 1) {
  const compactThreshold = getListMarkerCompactThreshold(style);
  const expanded = compactThreshold !== undefined && lastOrdinal > compactThreshold;
  const alphabet = /^(lower|upper)-alpha(?:-(paren|bracket))?$/.test(style ?? "") && !expanded;
  let indentEm: number =
    style === "hyphen" ? HYPHEN_LIST_INDENT_UNIT_EM : LIST_INDENT_UNIT_EM.bullet;

  if (compactThreshold !== undefined) {
    if (expanded) indentEm = LIST_INDENT_UNIT_EM.number;
    else if (style === "circled" || style?.endsWith("-circled")) indentEm = 1.25;
    else if (alphabet || style?.endsWith("-bracket")) {
      indentEm = style?.startsWith("decimal") ? 1.5 : 1.85;
    } else if (style?.startsWith("decimal")) indentEm = 1.15;
    else indentEm = style?.endsWith("-paren") ? 1.65 : 1.5;
  } else if (style && !["disc", "circle", "square", "hyphen", "none"].includes(style)) {
    indentEm = LIST_INDENT_UNIT_EM.number;
  }

  return { indentEm, alphabet, expanded, compactThreshold };
}
