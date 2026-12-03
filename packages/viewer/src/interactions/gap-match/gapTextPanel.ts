export function isGapTextPanelElement(el: Element): boolean {
  return (
    el.tagName.toLowerCase() === "div" &&
    (el.getAttribute("class") || "").includes("qti-ext-gap-text-panel")
  );
}

export function isExternalGapTextPanel(el: Element): boolean {
  return isGapTextPanelElement(el) && el.closest("qti-gap-match-interaction") === null;
}

export function findFirstExternalGapTextPanel(root: Element): Element | null {
  return (
    Array.from(root.querySelectorAll(".qti-ext-gap-text-panel")).find((el) =>
      isExternalGapTextPanel(el)
    ) ?? null
  );
}

export function hasSubQuestionSharedGapPanel(root: Element): boolean {
  if (!root.querySelector(".qti-ext-sub-question")) return false;
  return findFirstExternalGapTextPanel(root) !== null;
}
