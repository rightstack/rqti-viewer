import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { GapChoiceType, QTIParserOptions } from "../../types";
import { extractTextFromElement } from "../../utils";
import { extractGapChoiceLabelType, gapChoiceLabel } from "./gapChoiceLabel";
import { GapChoice } from "./components/GapChoice";
import { findFirstExternalGapTextPanel } from "./gapTextPanel";
import { renderGapChoiceContent } from "./renderGapChoiceContent";
import {
  type GapSelectionsByResponse,
  assignSharedGapChoice,
  clearSharedGapChoice,
  isSharedChoiceExhausted,
  parseGapMatchMax,
  sameGapSelections,
} from "./sharedGapChoiceUsage";
import {
  SharedGapMatchBankProvider,
  type SharedGapMatchBankValue,
} from "./sharedGapMatchBankContext";

type GapMatchMode = "click" | "drag";

const resolveGapMatchMode = (className: string): GapMatchMode => {
  if (className.includes("qti-ext-gap-match-drag")) return "drag";
  return "click";
};

function readGapTexts(interaction: Element, options: QTIParserOptions): GapChoiceType[] {
  return Array.from(interaction.querySelectorAll("qti-gap-text")).map((choice) => {
    const identifier = choice.getAttribute("identifier") || "";
    const text = extractTextFromElement(choice).trim();
    return {
      identifier,
      text: text || undefined,
      content: renderGapChoiceContent(choice, options),
    };
  });
}

function isSharedBankReadOnly(options: QTIParserOptions): boolean {
  return (
    options.mode === "preview" ||
    options.mode === "thumbnail" ||
    !!options.isSubmit
  );
}

/** 속성 없음(null → 1)과 빈 값("" → 0)을 구분하는 센티널. */
const MISSING_MATCH_MAX = "\u0000";

function matchMaxMapFromKey(key: string): Record<string, number> {
  const map: Record<string, number> = {};
  if (!key) return map;
  for (const part of key.split("&")) {
    const separator = part.indexOf("=");
    const id = decodeURIComponent(part.slice(0, separator));
    const encodedRaw = part.slice(separator + 1);
    const raw = encodedRaw === MISSING_MATCH_MAX ? null : decodeURIComponent(encodedRaw);
    map[id] = parseGapMatchMax(raw);
  }
  return map;
}

export function SharedGapMatchProvider({
  root,
  options,
  children,
}: {
  root: Element;
  options: QTIParserOptions;
  children?: React.ReactNode;
}) {
  const interaction = root.querySelector("qti-gap-match-interaction");
  const className = interaction?.getAttribute("class") || "";
  const mode = resolveGapMatchMode(className);
  const choiceLabelType = extractGapChoiceLabelType(className);
  const isReadOnly = isSharedBankReadOnly(options);
  const firstPanel = findFirstExternalGapTextPanel(root);
  const gapTexts = interaction ? readGapTexts(interaction, options) : [];

  const [armedChoiceId, setArmedChoiceId] = useState<string | null>(null);
  const selectionsRef = useRef<GapSelectionsByResponse>({});
  const [selectionsByResponse, setSelectionsByResponse] = useState<GapSelectionsByResponse>({});
  const listenersRef = useRef(new Map<string, (selections: Record<string, string>) => void>());

  const matchMaxKey = Array.from(interaction?.querySelectorAll("qti-gap-text") ?? [], (choice) => {
    const id = choice.getAttribute("identifier") ?? "";
    const raw = choice.getAttribute("match-max");
    const encodedRaw = raw === null ? MISSING_MATCH_MAX : encodeURIComponent(raw);
    return `${encodeURIComponent(id)}=${encodedRaw}`;
  }).join("&");
  const matchMaxByChoice = useMemo(() => matchMaxMapFromKey(matchMaxKey), [matchMaxKey]);

  const publishSelections = useCallback(
    (responseId: string, selections: Record<string, string>) => {
      const current = selectionsRef.current[responseId] ?? {};
      if (sameGapSelections(current, selections)) return;
      selectionsRef.current = { ...selectionsRef.current, [responseId]: { ...selections } };
      setSelectionsByResponse(() => selectionsRef.current);
    },
    []
  );

  const subscribeSelections = useCallback(
    (responseId: string, listener: (selections: Record<string, string>) => void) => {
      listenersRef.current.set(responseId, listener);
      return () => {
        if (listenersRef.current.get(responseId) === listener) {
          listenersRef.current.delete(responseId);
        }
      };
    },
    []
  );

  const commitSelections = useCallback(
    (next: GapSelectionsByResponse, changedResponseIds: string[]) => {
      selectionsRef.current = next;
      setSelectionsByResponse(() => selectionsRef.current);
      changedResponseIds.forEach((responseId) => {
        listenersRef.current.get(responseId)?.({ ...(next[responseId] ?? {}) });
      });
    },
    []
  );

  const assignSharedChoice = useCallback(
    (
      responseId: string,
      gapId: string,
      choiceId: string,
      matchMax: number,
      sourceGapId?: string
    ) => {
      const result = assignSharedGapChoice(
        selectionsRef.current,
        responseId,
        gapId,
        choiceId,
        matchMax,
        sourceGapId
      );
      if (!result) return false;
      if (result.changedResponseIds.length > 0) {
        commitSelections(result.next, result.changedResponseIds);
      }
      return true;
    },
    [commitSelections]
  );

  const clearSharedGap = useCallback(
    (responseId: string, gapId: string) => {
      const result = clearSharedGapChoice(selectionsRef.current, responseId, gapId);
      if (result.changedResponseIds.length === 0) return;
      commitSelections(result.next, result.changedResponseIds);
    },
    [commitSelections]
  );

  const choiceExhausted = useCallback(
    (choiceId: string) =>
      isSharedChoiceExhausted(selectionsByResponse, choiceId, matchMaxByChoice[choiceId] ?? 1),
    [matchMaxByChoice, selectionsByResponse]
  );

  const handleChoiceClick = (choiceId: string) => {
    if (choiceExhausted(choiceId)) return;
    setArmedChoiceId((prev) => (prev === choiceId ? null : choiceId));
  };

  const handleDragStart = (event: React.DragEvent, choiceId: string) => {
    event.dataTransfer.setData("text/plain", choiceId);
    event.dataTransfer.setData("source", "choice");
    event.dataTransfer.effectAllowed = "move";
  };

  useEffect(() => {
    if (mode !== "click" || isReadOnly || !armedChoiceId) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      setArmedChoiceId(null);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [mode, isReadOnly, armedChoiceId]);

  // 사용량 반영으로 무장된 보기가 소진되면 선택을 해제한다. effect setState 대신 렌더 중 조정.
  const armedExhausted =
    !!armedChoiceId &&
    isSharedChoiceExhausted(
      selectionsByResponse,
      armedChoiceId,
      matchMaxByChoice[armedChoiceId] ?? 1
    );
  if (armedExhausted) setArmedChoiceId(null);

  const choices =
    firstPanel && gapTexts.length > 0 ? (
      <div className="qti-ext-gap-choices" role="group" aria-label="선택지 목록">
        {gapTexts.map((choice, choiceIndex) => {
          const choiceLabel = choiceLabelType ? gapChoiceLabel(choiceLabelType, choiceIndex) : "";
          const exhausted = choiceExhausted(choice.identifier);
          const showUsed = options.mode !== "preview" && exhausted;
          return (
            <GapChoice
              key={`shared-gap-choice-${choice.identifier}`}
              choice={choice}
              label={choiceLabel || undefined}
              isUsed={showUsed}
              isSubmit={false}
              isPreview={isReadOnly}
              draggable={mode === "drag" && !isReadOnly && !exhausted}
              onDragStart={(event) => handleDragStart(event, choice.identifier)}
              clickable={mode === "click" && !isReadOnly && !exhausted}
              selected={armedChoiceId === choice.identifier}
              onClick={
                mode === "click" && !isReadOnly && !exhausted
                  ? () => handleChoiceClick(choice.identifier)
                  : undefined
              }
            />
          );
        })}
      </div>
    ) : null;

  if (!firstPanel) return children;

  const value: SharedGapMatchBankValue = {
    firstPanel,
    armedChoiceId,
    setArmedChoiceId,
    choices,
    publishSelections,
    subscribeSelections,
    assignSharedChoice,
    clearSharedGap,
    isChoiceExhausted: choiceExhausted,
  };

  return <SharedGapMatchBankProvider value={value}>{children}</SharedGapMatchBankProvider>;
}
