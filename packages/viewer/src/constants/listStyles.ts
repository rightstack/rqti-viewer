/** Viewer list styles. Keep supported values aligned with the editor. */
export const CUSTOM_LIST_STYLES = [
  "circled",
  "lower-roman",
  "upper-roman",
  "decimal-bracket",
  "decimal-paren",
  "lower-roman-bracket",
  "lower-roman-paren",
  "upper-roman-bracket",
  "upper-roman-paren",
  "lower-alpha-circled",
  "lower-alpha-bracket",
  "lower-alpha-paren",
  "upper-alpha-circled",
  "upper-alpha-bracket",
  "upper-alpha-paren",
  "hangul-consonant",
  "hangul-consonant-circled",
  "hangul-consonant-bracket",
  "hangul-consonant-paren",
  "hangul-syllable",
  "hangul-syllable-circled",
  "hangul-syllable-bracket",
  "hangul-syllable-paren",
  "hyphen",
] as const;

export type CustomListStyleType = (typeof CUSTOM_LIST_STYLES)[number];

export function getListCounterStyle(style: string): string {
  return CUSTOM_LIST_STYLES.some((customStyle) => customStyle === style)
    ? `qti-list-${style}`
    : style;
}

const ORDERED_LIST_STYLES = new Set<string>([
  "decimal",
  "lower-alpha",
  "upper-alpha",
  "lower-roman",
  "upper-roman",
  ...CUSTOM_LIST_STYLES.filter((style) => style !== "hyphen"),
]);

export function isOrderedListStyle(style: string): boolean {
  return ORDERED_LIST_STYLES.has(style);
}

/** Circled letters already have a fixed-width glyph and keep their native marker. */
export function isAlphabetListStyle(style: string | undefined): boolean {
  return /^(lower|upper)-alpha(?:-(paren|bracket))?$/.test(style ?? "");
}
