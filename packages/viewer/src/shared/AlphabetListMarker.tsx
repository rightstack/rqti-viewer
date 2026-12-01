import type { CSSProperties } from "react";

/** The browser's list-item counter handles numbering; only punctuation is split. */
export function AlphabetListMarker({
  listStyleType,
  counterStyle,
}: {
  listStyleType: string;
  counterStyle: string;
}) {
  const bracket = listStyleType.endsWith("-bracket");

  return (
    <span
      className="qti-alphabet-marker"
      contentEditable={false}
      style={{ "--qti-alphabet-counter": counterStyle } as CSSProperties}
    >
      <span className="qti-alphabet-marker__prefix">{bracket ? "(" : ""}</span>
      <span className="qti-alphabet-marker__letter" />
      <span className="qti-alphabet-marker__suffix">
        {bracket || listStyleType.endsWith("-paren") ? ")" : "."}
      </span>
    </span>
  );
}
