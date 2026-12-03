import React, { useCallback, useEffect, useLayoutEffect, useMemo, useState } from "react";
import { extractListStyleType } from "../../parser/listGrouping";
import { isFormattingWhitespace, parseHTMLElement } from "../../parser/parseHtmlElement";
import { parseTextWithLaTeX } from "../../parser/parseLatexToReact";
import type {
  GapChoiceType,
  GapType,
  QTIParserOptions,
  ResponseValue,
  ResponseValueMap,
} from "../../types";
import { extractMediaFromElement, extractTextFromElement } from "../../utils";
import { listStyleMarkerForIndex } from "../../utils/choiceAnswerDisplayFromQti";
import { placeBodyInlineQuestionNumber } from "../../utils/inlineQuestionNumber";
import { getListStyleLabel } from "../../utils/listStyleLabel";
import { Gap } from "./components/Gap";
import { GapChoice } from "./components/GapChoice";
import { extractGapChoiceLabelType, gapChoiceLabel } from "./gapChoiceLabel";
import { renderGapChoiceContent } from "./renderGapChoiceContent";
import { useSharedGapMatchBank } from "./sharedGapMatchBankContext";

interface GapMatchInteractionProps {
  element: Element;
  options: Omit<QTIParserOptions, "onResponseChange" | "responses"> & {
    onResponseChange?: (identifier: string, value: ResponseValue) => void;
    responses?: ResponseValueMap;
  };
  index: number;
}

/** 선택 방식: qti-ext-gap-match-drag가 있으면 drag, 아니면 click */
type GapMatchMode = "click" | "drag";

const resolveGapMatchMode = (className: string): GapMatchMode => {
  if (className.includes("qti-ext-gap-match-drag")) return "drag";
  return "click";
};

/**
 * `"CHOICE GAP"` 문자열과 `[gapId, choiceId]`(또는 좌우가 바뀐 쌍)를 gapId → choiceId로 푼다.
 */
const pairsToMap = (
  raw: unknown,
  gapIdentifiers?: ReadonlySet<string>,
  choiceIdentifiers?: ReadonlySet<string>
): Record<string, string> => {
  const list = Array.isArray(raw) ? raw : typeof raw === "string" ? [raw] : [];
  const selections: Record<string, string> = {};

  list.forEach((pair) => {
    let first: string | undefined;
    let second: string | undefined;

    if (typeof pair === "string") {
      [first, second] = pair.trim().split(/\s+/);
    } else if (
      Array.isArray(pair) &&
      pair.length === 2 &&
      typeof pair[0] === "string" &&
      typeof pair[1] === "string"
    ) {
      first = pair[0];
      second = pair[1];
    }

    if (!first || !second) return;

    const isReversed =
      gapIdentifiers?.has(second) === true && choiceIdentifiers?.has(first) === true;
    const gapId = isReversed ? second : first;
    const choiceId = isReversed ? first : second;
    if (gapIdentifiers && !gapIdentifiers.has(gapId)) return;
    if (choiceIdentifiers && !choiceIdentifiers.has(choiceId)) return;
    selections[gapId] = choiceId;
  });

  return selections;
};

/** 테마 정·오답 미리보기처럼 밖에서 응답이 바뀌면 빈칸 채움을 맞춘다. */
function resolveGapSelections(
  options: {
    gapSelections?: Record<string, string>;
    responses?: ResponseValueMap;
    correctAnswers?: Record<string, ResponseValue>;
    mode?: string;
  },
  responseIdentifier: string,
  gapIdentifiers: ReadonlySet<string>,
  choiceIdentifiers: ReadonlySet<string>
): Record<string, string> {
  if (options.gapSelections) {
    const next: Record<string, string> = {};
    Object.entries(options.gapSelections).forEach(([gapId, choiceId]) => {
      if (gapIdentifiers.has(gapId) && choiceIdentifiers.has(choiceId)) next[gapId] = choiceId;
    });
    return next;
  }
  if (options.responses && responseIdentifier in options.responses) {
    const fromResponses = pairsToMap(
      options.responses[responseIdentifier],
      gapIdentifiers,
      choiceIdentifiers
    );
    if (Object.keys(fromResponses).length > 0) return fromResponses;
  }
  if (options.mode === "preview") {
    const fromCorrect = pairsToMap(
      options.correctAnswers?.[responseIdentifier],
      gapIdentifiers,
      choiceIdentifiers
    );
    if (Object.keys(fromCorrect).length > 0) return fromCorrect;
  }
  return {};
}

function sameGapSelections(a: Record<string, string>, b: Record<string, string>): boolean {
  const aKeys = Object.keys(a);
  const bKeys = Object.keys(b);
  return aKeys.length === bKeys.length && bKeys.every((key) => a[key] === b[key]);
}

/** 선택지(gap-text) 패널 자리표시 요소 여부: <div class="qti-ext-gap-text-panel"/> */
const isGapTextPanel = (el: Element): boolean =>
  el.tagName.toLowerCase() === "div" &&
  (el.getAttribute("class") || "").includes("qti-ext-gap-text-panel");

export const GapMatchInteraction: React.FC<GapMatchInteractionProps> = ({
  element,
  options,
  index,
}) => {
  const responseIdentifier = element.getAttribute("response-identifier") || "";
  const className = element.getAttribute("class") || "";
  const choicesPosition = className.includes("qti-choices-top") ? "top" : "bottom";
  const mode = useMemo(() => resolveGapMatchMode(className), [className]);
  const listStyleType = useMemo(() => extractListStyleType(className), [className]);
  const choiceLabelType = useMemo(() => extractGapChoiceLabelType(className), [className]);
  const gapTextPanels = useMemo(
    () => Array.from(element.querySelectorAll(".qti-ext-gap-text-panel")).filter(isGapTextPanel),
    [element]
  );
  const sharedBank = useSharedGapMatchBank();
  const usesSharedBank = sharedBank !== null && gapTextPanels.length === 0;
  const panelCount = gapTextPanels.length;
  const firstGapTextPanel = gapTextPanels[0];

  useEffect(() => {
    if (panelCount < 2) return;
    console.warn(
      `qti-gap-match-interaction: qti-ext-gap-text-panel이 ${panelCount}개입니다. 첫 위치만 렌더합니다.`
    );
  }, [panelCount]);

  const gapTextElements = element.querySelectorAll("qti-gap-text");
  const gapTexts: GapChoiceType[] = useMemo(() => {
    const result: GapChoiceType[] = [];
    gapTextElements.forEach((choice) => {
      const identifier = choice.getAttribute("identifier") || "";
      const text = extractTextFromElement(choice);
      const media = extractMediaFromElement(choice);

      result.push({
        identifier,
        text: text || undefined,
        media: media.length > 0 ? media : undefined,
        content: mode === "click" ? renderGapChoiceContent(choice, options) : undefined,
      });
    });
    return result;
  }, [gapTextElements, mode, options]);

  // choiceId → match-max (0 = 무제한/다중, 미지정 = 1(단일 사용))
  const matchMaxMap = useMemo(() => {
    const map: Record<string, number> = {};
    gapTextElements.forEach((choice) => {
      const id = choice.getAttribute("identifier") || "";
      const raw = choice.getAttribute("match-max");
      map[id] = raw != null ? Number.parseInt(raw, 10) || 0 : 1;
    });
    return map;
  }, [gapTextElements]);

  // gap 목록 추출 (순서 유지, width 포함)
  const gaps = useMemo(() => {
    const gapList: Array<GapType & { inputWidth?: string }> = [];
    const gapElements = element.querySelectorAll("qti-gap");
    gapElements.forEach((gap) => {
      const identifier = gap.getAttribute("identifier") || "";
      const gapClassName = gap.getAttribute("class") || "";
      const widthMatch = gapClassName.match(/qti-input-width-(\d+)/);
      const inputWidth = widthMatch ? widthMatch[0] : undefined;
      gapList.push({ identifier, inputWidth });
    });
    return gapList;
  }, [element]);

  const gapIdentifiers = useMemo(() => new Set(gaps.map((gap) => gap.identifier)), [gaps]);
  const choiceIdentifiers = useMemo(
    () => new Set(gapTexts.map((choice) => choice.identifier)),
    [gapTexts]
  );

  const externalSelections = resolveGapSelections(
    {
      gapSelections: options.gapSelections,
      responses: options.responses,
      correctAnswers: options.correctAnswers,
      mode: options.mode,
    },
    responseIdentifier,
    gapIdentifiers,
    choiceIdentifiers
  );
  const externalSelectionsKey = JSON.stringify(externalSelections);

  // 내부 상태. 테마 정·오답 mock처럼 외부 응답이 바뀌면 렌더 중에 맞춘다.
  const [gapSelections, setGapSelections] = useState<Record<string, string>>(externalSelections);
  const [prevExternalSelectionsKey, setPrevExternalSelectionsKey] = useState(externalSelectionsKey);
  if (externalSelectionsKey !== prevExternalSelectionsKey) {
    setPrevExternalSelectionsKey(externalSelectionsKey);
    setGapSelections((prev) =>
      sameGapSelections(prev, externalSelections) ? prev : externalSelections
    );
  }

  const isPreview = options.mode !== "practice";
  const [isSubmit, setIsSubmit] = useState(!!options.isSubmit);

  useEffect(() => {
    setIsSubmit(!!options.isSubmit);
  }, [options.isSubmit]);
  const [dragOverGapId, setDragOverGapId] = useState<string | null>(null);
  // click 모드에서 현재 '선택(armed)'된 choiceId
  const [armedChoiceId, setArmedChoiceId] = useState<string | null>(null);

  // choiceId → 현재 배치된 gap 수
  const usedCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    Object.values(gapSelections).forEach((cId) => {
      counts[cId] = (counts[cId] || 0) + 1;
    });
    return counts;
  }, [gapSelections]);

  // match-max 도달 여부 (0이면 무제한 → 항상 false)
  const isChoiceExhausted = useCallback(
    (choiceId: string) => {
      const max = matchMaxMap[choiceId] ?? 1;
      if (max === 0) return false;
      return (usedCounts[choiceId] || 0) >= max;
    },
    [matchMaxMap, usedCounts]
  );

  // 정답 맵: { gapId: choiceId }
  const correctMap = useMemo<Record<string, string>>(() => {
    const raw =
      options.submitResponse?.correctAnswer?.[responseIdentifier] ??
      options.correctAnswers?.[responseIdentifier];
    return pairsToMap(raw, gapIdentifiers, choiceIdentifiers);
  }, [
    options.submitResponse,
    options.correctAnswers,
    responseIdentifier,
    gapIdentifiers,
    choiceIdentifiers,
  ]);

  // response 변경 알림 헬퍼
  const notifyResponseChange = useCallback(
    (newSelections: Record<string, string>) => {
      const responseValue: Array<[string, string]> = Object.entries(newSelections).map(
        ([gId, cId]) => [gId, cId]
      );
      options.onResponseChange?.(responseIdentifier, responseValue as unknown as ResponseValue);
    },
    [options, responseIdentifier]
  );

  const publishSelections = sharedBank?.publishSelections;
  const subscribeSelections = sharedBank?.subscribeSelections;
  useLayoutEffect(() => {
    if (!usesSharedBank || !publishSelections) return;
    publishSelections(responseIdentifier, gapSelections);
  }, [usesSharedBank, publishSelections, responseIdentifier, gapSelections]);

  useEffect(() => {
    if (!usesSharedBank || !subscribeSelections) return;
    return subscribeSelections(responseIdentifier, (selections) => {
      setGapSelections((prev) => (sameGapSelections(prev, selections) ? prev : selections));
      setIsSubmit(false);
      notifyResponseChange(selections);
    });
  }, [usesSharedBank, subscribeSelections, responseIdentifier, notifyResponseChange]);

  // choice를 gap에 배치 (drag/click 공통). match-max를 고려해 재사용/이동을 처리한다.
  const assignChoiceToGap = useCallback(
    (targetGapId: string, choiceId: string, sourceGapId?: string) => {
      if (isSubmit || isPreview) return;

      if (usesSharedBank && sharedBank) {
        const placed = sharedBank.assignSharedChoice(
          responseIdentifier,
          targetGapId,
          choiceId,
          matchMaxMap[choiceId] ?? 1,
          sourceGapId
        );
        if (!placed) return;
        sharedBank.setArmedChoiceId(null);
        return;
      }

      const newSelections = { ...gapSelections };
      // gap → gap 이동 시 원래 gap 비우기
      if (sourceGapId) delete newSelections[sourceGapId];

      const max = matchMaxMap[choiceId] ?? 1;
      if (max !== 0) {
        const countExcludingTarget = Object.entries(newSelections).filter(
          ([g, c]) => g !== targetGapId && c === choiceId
        ).length;
        if (countExcludingTarget >= max) {
          if (max === 1) {
            // 단일 사용: 기존 위치에서 옮긴다
            Object.keys(newSelections).forEach((g) => {
              if (g !== targetGapId && newSelections[g] === choiceId) delete newSelections[g];
            });
          } else {
            // 최대치 도달 → 배치 불가
            return;
          }
        }
      }

      newSelections[targetGapId] = choiceId;
      setGapSelections(newSelections);
      setIsSubmit(false);
      setArmedChoiceId(null);
      notifyResponseChange(newSelections);
    },
    [
      gapSelections,
      isSubmit,
      isPreview,
      matchMaxMap,
      notifyResponseChange,
      responseIdentifier,
      usesSharedBank,
      sharedBank,
    ]
  );

  // gap 비우기 헬퍼
  const clearGap = useCallback(
    (gapId: string) => {
      if (isSubmit || isPreview) return;
      if (!gapSelections[gapId]) return;
      if (usesSharedBank && sharedBank) {
        sharedBank.clearSharedGap(responseIdentifier, gapId);
        return;
      }
      const newSelections = { ...gapSelections };
      delete newSelections[gapId];
      setGapSelections(newSelections);
      setIsSubmit(false);
      notifyResponseChange(newSelections);
    },
    [gapSelections, isSubmit, isPreview, notifyResponseChange, responseIdentifier, usesSharedBank, sharedBank]
  );

  // ── drag 모드 핸들러 ──
  const handleDragStart = useCallback(
    (e: React.DragEvent, choiceId: string) => {
      if (isSubmit) {
        e.preventDefault();
        return;
      }
      e.dataTransfer.setData("text/plain", choiceId);
      e.dataTransfer.setData("source", "choice"); // 소스 구분
      e.dataTransfer.effectAllowed = "move";
    },
    [isSubmit]
  );

  const handleGapDragStart = useCallback(
    (e: React.DragEvent, gapId: string, choiceId: string) => {
      if (isSubmit) {
        e.preventDefault();
        return;
      }
      e.dataTransfer.setData("text/plain", choiceId);
      e.dataTransfer.setData("source", "gap");
      e.dataTransfer.setData("sourceGapId", gapId);
      e.dataTransfer.effectAllowed = "move";
    },
    [isSubmit]
  );

  const handleDragOver = useCallback(
    (e: React.DragEvent, gapId: string) => {
      if (isSubmit) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "move";
      setDragOverGapId(gapId);
    },
    [isSubmit]
  );

  const handleDragLeave = useCallback(() => {
    setDragOverGapId(null);
  }, []);

  const handleDrop = useCallback(
    (e: React.DragEvent, targetGapId: string) => {
      if (isSubmit) return;
      e.preventDefault();
      setDragOverGapId(null);

      const choiceId = e.dataTransfer.getData("text/plain");
      const source = e.dataTransfer.getData("source");
      const sourceGapId = e.dataTransfer.getData("sourceGapId");
      if (!choiceId) return;

      assignChoiceToGap(targetGapId, choiceId, source === "gap" ? sourceGapId : undefined);
    },
    [isSubmit, assignChoiceToGap]
  );

  const handleDropOnChoices = useCallback(
    (e: React.DragEvent) => {
      if (isSubmit) return;
      e.preventDefault();

      const source = e.dataTransfer.getData("source");
      const sourceGapId = e.dataTransfer.getData("sourceGapId");

      // gap에서 드래그한 경우에만 제거
      if (source === "gap" && sourceGapId) {
        clearGap(sourceGapId);
      }
    },
    [isSubmit, clearGap]
  );

  // ── click 모드 핸들러 ──
  const handleChoiceClick = useCallback(
    (choiceId: string) => {
      if (isSubmit || isPreview) return;
      setArmedChoiceId((prev) => {
        if (prev === choiceId) return null; // 다시 누르면 해제
        if (isChoiceExhausted(choiceId)) return prev; // 최대치면 선택 불가
        return choiceId;
      });
    },
    [isSubmit, isPreview, isChoiceExhausted]
  );

  // click 모드: gap 클릭 → armed choice 배치, armed 없으면 채워진 gap 비우기
  const handleGapActivate = useCallback(
    (gapId: string) => {
      if (isSubmit || isPreview) return;
      const armed = usesSharedBank ? sharedBank?.armedChoiceId : armedChoiceId;
      if (armed) {
        assignChoiceToGap(gapId, armed);
        return;
      }
      clearGap(gapId);
    },
    [isSubmit, isPreview, usesSharedBank, sharedBank, armedChoiceId, assignChoiceToGap, clearGap]
  );

  // drag 모드: 채워진 gap 클릭 → 비우기
  const handleGapClick = useCallback(
    (gapId: string) => {
      if (isSubmit) return;
      clearGap(gapId);
    },
    [isSubmit, clearGap]
  );

  // qti-gap만 처리하는 함수
  const processGapNode = useCallback(
    (gapElement: Element, gapIndexCounter: { current: number }): React.ReactElement | null => {
      const gapId = gapElement.getAttribute("identifier") || "";
      const gap = gaps.find((g) => g.identifier === gapId);
      if (!gap) return null;

      const currentGapIndex = gapIndexCounter.current++;
      const selectedChoiceId = gapSelections[gapId] || null;
      const selectedChoiceIndex = selectedChoiceId
        ? gapTexts.findIndex((c) => c.identifier === selectedChoiceId)
        : -1;
      const selectedChoice = selectedChoiceIndex >= 0 ? gapTexts[selectedChoiceIndex] : null;
      const filledChoiceLabel =
        mode === "click" && choiceLabelType && selectedChoiceIndex >= 0
          ? gapChoiceLabel(choiceLabelType, selectedChoiceIndex)
          : "";

      const gapIsCorrect: boolean | undefined =
        options.isSubmit && selectedChoiceId && Object.keys(correctMap).length > 0
          ? selectedChoiceId === correctMap[gapId]
          : undefined;

      const label =
        mode === "click"
          ? listStyleType
            ? (listStyleMarkerForIndex(listStyleType, currentGapIndex + 1) ?? "")
            : ""
          : getListStyleLabel(listStyleType, currentGapIndex + 1);

      // preview에서는 클릭 반응 없음. click 모드: 항상 클릭(배치/비우기). drag 모드: 채워졌을 때만 클릭(비우기).
      const onClick = isPreview
        ? undefined
        : mode === "click"
          ? () => handleGapActivate(gapId)
          : selectedChoiceId
            ? () => handleGapClick(gapId)
            : undefined;

      return (
        <Gap
          key={`gap-${responseIdentifier}-${gapId}`}
          gap={gap}
          index={currentGapIndex}
          label={label}
          canDrag={mode === "drag"}
          markEmptyUnanswered={mode === "click"}
          selectedChoiceId={selectedChoiceId}
          selectedChoiceText={
            mode === "click"
              ? selectedChoice?.text || selectedChoice?.identifier || null
              : selectedChoice?.text || null
          }
          selectedChoiceContent={
            mode === "click"
              ? (selectedChoice?.content ?? selectedChoice?.identifier ?? null)
              : undefined
          }
          choiceLabel={filledChoiceLabel || undefined}
          isSubmit={!!options.isSubmit}
          isPreview={isPreview}
          isCorrect={gapIsCorrect}
          inputWidth={gap.inputWidth}
          isDragOver={dragOverGapId === gapId}
          onDragOver={(e) => handleDragOver(e, gapId)}
          onDragLeave={handleDragLeave}
          onDrop={(e) => handleDrop(e, gapId)}
          onDragStart={
            mode === "drag" && selectedChoiceId
              ? (e) => handleGapDragStart(e, gapId, selectedChoiceId)
              : undefined
          }
          onClick={onClick}
        />
      );
    },
    [
      gaps,
      gapSelections,
      gapTexts,
      responseIdentifier,
      correctMap,
      dragOverGapId,
      listStyleType,
      choiceLabelType,
      mode,
      isPreview,
      options.isSubmit,
      handleDragOver,
      handleDragLeave,
      handleDrop,
      handleGapDragStart,
      handleGapActivate,
      handleGapClick,
    ]
  );

  // gap-text 선택 옵션들 렌더링
  const gapTextChoices =
    gapTexts.length > 0 &&
    gapTexts.map((choice, choiceIndex) => {
      const exhausted = isChoiceExhausted(choice.identifier);
      const isArmed = armedChoiceId === choice.identifier;
      const choiceLabelText =
        mode === "click" && choiceLabelType ? gapChoiceLabel(choiceLabelType, choiceIndex) : "";
      return (
        <GapChoice
          key={`gap-choice-${choice.identifier}`}
          choice={choice}
          label={choiceLabelText || undefined}
          isUsed={exhausted}
          isSubmit={!!options.isSubmit}
          isPreview={isPreview}
          draggable={mode === "drag" && !options.isSubmit && !isPreview && !exhausted}
          onDragStart={(e) => handleDragStart(e, choice.identifier)}
          clickable={mode === "click" && !options.isSubmit && !isPreview && !exhausted}
          selected={isArmed}
          onClick={mode === "click" ? () => handleChoiceClick(choice.identifier) : undefined}
        />
      );
    });

  const choicesGroup = gapTextChoices ? (
    <div
      className="qti-ext-gap-choices"
      role="group"
      aria-label="선택지 목록"
      onDragOver={(e: React.DragEvent) => {
        if (mode !== "drag") return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";
      }}
      onDrop={mode === "drag" ? handleDropOnChoices : undefined}
    >
      {gapTextChoices}
    </div>
  ) : null;

  // 본문 콘텐츠 렌더: 공용 파서(parseHTMLElement)를 재사용하고,
  // qti-gap / qti-gap-text / gap-text 패널만 renderCustomNode 훅으로 커스텀 처리한다.
  const renderContent = useMemo(() => {
    const gapIndexCounter = { current: 0 };

    // 공용 파서가 각 자식 요소에서 호출하는 훅 (undefined=기본 처리)
    const renderCustomNode = (el: Element, _idx: number): React.ReactNode | undefined => {
      const tag = el.tagName.toLowerCase();
      if (tag === "qti-gap") return processGapNode(el, gapIndexCounter) ?? null;
      if (tag === "qti-gap-text") return null; // 선택지는 패널/상·하단에서 별도 렌더
      if (isGapTextPanel(el)) {
        if (el !== firstGapTextPanel) return null;
        return choicesGroup ?? null;
      }
      return undefined;
    };

    const optionsWithHook: QTIParserOptions = { ...options, renderCustomNode };
    const children: React.ReactNode[] = [];

    // 인터랙션 요소 자체는 HTML 태그가 아니므로 직속 자식만 여기서 순회하고,
    // 하위 트리는 공용 파서에 위임한다(내부 qti-gap도 훅으로 처리됨).
    element.childNodes.forEach((child, idx) => {
      if (child.nodeType === Node.TEXT_NODE) {
        const text = child.textContent;
        if (isFormattingWhitespace(text)) return;
        if (text != null && text !== "") {
          children.push(...parseTextWithLaTeX(text, `gm-text-${idx}`));
        }
        return;
      }
      if (child.nodeType !== Node.ELEMENT_NODE) return;

      const el = child as Element;
      const custom = renderCustomNode(el, idx);
      if (custom !== undefined) {
        if (custom !== null) children.push(custom);
        return;
      }
      const parsed = parseHTMLElement(el, optionsWithHook, idx);
      if (parsed) children.push(parsed);
    });

    let seq = 0;
    return children.map((c) => {
      if (React.isValidElement(c) && c.key === null) {
        seq += 1;
        return React.cloneElement(c, { key: `gm-child-${seq}` });
      }
      return c;
    });
  }, [element, options, processGapNode, choicesGroup, firstGapTextPanel]);

  const bodyContent = placeBodyInlineQuestionNumber(
    renderContent,
    options.inlineQuestionNumberLabel,
    options.inlineQuestionNumberBadge,
    element,
  );

  const handleInteractionKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (usesSharedBank) return;
    if (mode !== "click" || isPreview || isSubmit || e.key !== "Escape" || !armedChoiceId) return;
    e.preventDefault();
    setArmedChoiceId(null);
  };

  return (
    <div
      key={`gap-match-${responseIdentifier}-${index}`}
      className={`qti-ext-gap-match qti-ext-gap-match-${mode}`}
      onKeyDown={handleInteractionKeyDown}
    >
      {panelCount === 0 && !usesSharedBank && choicesPosition === "top" && choicesGroup}
      {bodyContent}
      {panelCount === 0 && !usesSharedBank && choicesPosition === "bottom" && choicesGroup}
    </div>
  );
};
