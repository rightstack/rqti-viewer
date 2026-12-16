import React, { useCallback, useMemo, useRef, useState } from "react";
import type {
  FeedbackSubmitResponse,
  MatchingOptionType,
  QTIParserOptions,
  ResponseValue,
} from "../../types";
import { MatchInteractionColumns, MultiConnectionLine } from "./components";
import { useThreeWayHeightSync } from "./hooks/useThreeWayHeightSync";
import {
  type ThreeWayEdge,
  choiceUsage,
  dedupeEdges,
  edgeBelongsToTriple,
  edgesFromTriples,
  mergeRemoteEdges,
  parseTripleList,
  removeChoicesUsage,
  triplesEqual,
  triplesFromEdges,
} from "./threeWay";

interface ThreeWayMatchInteractionProps {
  element: Element;
  options: Omit<
    QTIParserOptions,
    "onMatchSelect" | "matchedPairs" | "selectedLeft" | "selectedRight"
  >;
  index: number;
}

type Choice = MatchingOptionType & { matchMax: number; element: Element };
type Selection = { id: string; setIndex: number } | null;
type CardHeight = "auto" | "equal";

/** 단위 없는 양의 정수만 px로 인정한다. `140px`, 소수, 0, 음수, 빈 값은 없는 속성이다. */
function readColumnWidthPx(value: string | null): number | null {
  if (value === null) return null;
  const trimmed = value.trim();
  if (!/^[1-9]\d*$/.test(trimmed)) return null;
  const parsed = Number(trimmed);
  return Number.isSafeInteger(parsed) ? parsed : null;
}

function edgesEqual(a: ThreeWayEdge[], b: ThreeWayEdge[]): boolean {
  if (a.length !== b.length) return false;
  return a.every(
    (edge, index) =>
      edge.leftId === b[index]?.leftId &&
      edge.rightId === b[index]?.rightId &&
      edge.pairIndex === b[index]?.pairIndex,
  );
}

function readChoices(element: Element): {
  choices: Choice[][];
  columnWidths: Array<number | null>;
  cardHeight: CardHeight;
} {
  const root = element.querySelector(".qti-ext-three-way-match");
  if (!root) {
    return {
      choices: [[], [], []],
      columnWidths: [null, null, null],
      cardHeight: "equal",
    };
  }
  const sets = Array.from(
    root.querySelectorAll(":scope > .qti-ext-match-set"),
  ).slice(0, 3);
  const choices = sets.map((set) =>
    Array.from(set.querySelectorAll(":scope > .qti-ext-match-choice")).map(
      (choiceEl) => {
        const identifier = choiceEl.getAttribute("data-identifier") || "";
        const matchMaxAttr = choiceEl.getAttribute("data-match-max");
        const parsed = matchMaxAttr ? parseInt(matchMaxAttr, 10) : 1;
        const matchMax =
          matchMaxAttr !== null && matchMaxAttr !== "" && !Number.isNaN(parsed)
            ? parsed
            : 1;
        return { identifier, matchMax, element: choiceEl };
      },
    ),
  );
  const columnWidths = sets.map((set) =>
    readColumnWidthPx(set.getAttribute("data-width")),
  );
  while (choices.length < 3) choices.push([]);
  while (columnWidths.length < 3) columnWidths.push(null);
  const cardHeight: CardHeight =
    root.getAttribute("data-card-height")?.trim() === "auto" ? "auto" : "equal";
  return { choices, columnWidths, cardHeight };
}

export const ThreeWayMatchInteraction: React.FC<
  ThreeWayMatchInteractionProps
> = ({ element, options }) => {
  const responseIdentifier = element.getAttribute("response-identifier") || "";
  const responsesResetKey = useMemo(
    () =>
      `${responseIdentifier}-${JSON.stringify(
        options.responses?.[responseIdentifier] ?? [],
      )}`,
    [responseIdentifier, options.responses],
  );
  const itemKey = options.itemKey?.trim() ?? "";
  const contentKey = `${itemKey}\0${element.outerHTML}`;

  const {
    choices: allChoices,
    columnWidths,
    cardHeight,
  } = readChoices(element);
  const alignCardHeights = cardHeight === "equal";
  const lengths = allChoices.map((column) => column.length);
  const matchMaxMap: Record<string, number> = {};
  allChoices.forEach((choices) => {
    choices.forEach((choice) => {
      matchMaxMap[choice.identifier] = choice.matchMax;
    });
  });
  const optionIdSets = allChoices.map(
    (choices) => new Set(choices.map((choice) => choice.identifier)),
  );

  const initialEdges = edgesFromTriples(
    parseTripleList(options.responses?.[responseIdentifier]),
  );
  const [edges, setEdges] = useState<ThreeWayEdge[]>(initialEdges);
  const [selection, setSelection] = useState<Selection>(null);
  const isPreview = options.mode === "preview";
  const mode = options.mode as string | undefined;
  const [isSubmit, setIsSubmit] = useState(!!options.isSubmit);
  const [submitTriples, setSubmitTriples] = useState<string[]>([]);

  const shouldSyncFromResponses = mode === "theme" || !options.submitResponse;
  const showFeedback = isPreview || options.submissionMode !== "SIMULTANEOUS";
  const effectiveSubmitResponse: FeedbackSubmitResponse | undefined =
    showFeedback
      ? isPreview
        ? ({
            correct: options.correct ?? false,
            response: options.responses,
            correctAnswer:
              options.correctAnswers as FeedbackSubmitResponse["correctAnswer"],
          } as FeedbackSubmitResponse)
        : options.submitResponse
      : undefined;
  const effectiveIsSubmit = showFeedback ? !!options.isSubmit : false;

  const cardRefs = useRef<Array<Array<HTMLDivElement | null>>>([[], [], []]);
  const optionRefs = useRef<Array<Array<HTMLDivElement | null>>>([[], [], []]);
  const gridContainerRef = useRef<HTMLDivElement>(null);
  const { hasSameOptionCount, rowHeights, columnMinHeights } =
    useThreeWayHeightSync({
      enabled: alignCardHeights,
      lengths,
      heightSyncKey: contentKey,
      cardRefs,
      optionRefs,
      gridContainerRef,
    });

  const setOptionRefByIndex = useCallback(
    (optionIndex: number, setIndex: number) => (el: HTMLDivElement | null) => {
      optionRefs.current[setIndex][optionIndex] = el;
    },
    [],
  );
  const setCardRefByIndex = useCallback(
    (optionIndex: number, setIndex: number) => (el: HTMLDivElement | null) => {
      cardRefs.current[setIndex][optionIndex] = el;
    },
    [],
  );
  const setColRefBySetIndex = useCallback(
    () => (_element: HTMLDivElement | null) => {
      void _element;
    },
    [],
  );

  const correctTriples = useMemo(
    () =>
      parseTripleList(
        effectiveSubmitResponse?.correctAnswer?.[responseIdentifier],
      ),
    [effectiveSubmitResponse, responseIdentifier],
  );
  const correctSet = useMemo(() => new Set(correctTriples), [correctTriples]);

  const responseSyncToken = shouldSyncFromResponses ? responsesResetKey : null;
  const [syncedResponseToken, setSyncedResponseToken] = useState<string | null>(
    responseSyncToken,
  );
  let edgesForSubmit = edges;
  if (syncedResponseToken !== responseSyncToken) {
    setSyncedResponseToken(responseSyncToken);
    if (responseSyncToken !== null) {
      const remote = parseTripleList(options.responses?.[responseIdentifier]);
      const nextEdges = mergeRemoteEdges(remote, edges);
      if (!edgesEqual(edges, nextEdges)) {
        edgesForSubmit = nextEdges;
        setEdges(nextEdges);
        setSelection(null);
      }
      if (mode === "theme" && effectiveIsSubmit) {
        setSubmitTriples(remote);
        setIsSubmit(true);
      } else if (mode === "theme" && !effectiveIsSubmit) {
        setIsSubmit(false);
        setSubmitTriples([]);
      }
    }
  }

  const triplesForSubmit = triplesFromEdges(edgesForSubmit);
  if (effectiveIsSubmit && !isSubmit) {
    setSubmitTriples(triplesForSubmit);
    setIsSubmit(true);
  } else if (!effectiveIsSubmit && isSubmit) {
    setIsSubmit(false);
  } else if (
    effectiveIsSubmit &&
    isSubmit &&
    !triplesEqual(submitTriples, triplesForSubmit)
  ) {
    setSubmitTriples(triplesForSubmit);
  }

  const getOptionSetIndex = (optionId: string) =>
    optionIdSets.findIndex((set) => set.has(optionId));

  const canMatchMore = (optionId: string) => {
    const matchMax = matchMaxMap[optionId] ?? 1;
    if (matchMax === 0) return true;
    return choiceUsage(optionId, edges, triplesFromEdges(edges)) < matchMax;
  };

  const publish = (nextEdges: ThreeWayEdge[]) => {
    const previous = triplesFromEdges(edges);
    const next = triplesFromEdges(nextEdges);
    setEdges(nextEdges);
    setIsSubmit(false);
    if (!triplesEqual(previous, next)) {
      options.onResponseChange?.(
        responseIdentifier,
        next as unknown as ResponseValue,
      );
    }
  };

  const wouldExceedMatchMax = (nextEdges: ThreeWayEdge[], ids: string[]) => {
    const nextTriples = triplesFromEdges(nextEdges);
    return ids.some((id) => {
      const matchMax = matchMaxMap[id] ?? 1;
      if (matchMax === 0) return false;
      return choiceUsage(id, nextEdges, nextTriples) > matchMax;
    });
  };

  // 가운데는 연결점이 둘이다. 한쪽만 이어져 있으면 카드 클릭은 남은 점을 고르는 것이지 선을 지우는 것이 아니다.
  const hasFreePoint = (id: string, index: number) => {
    if (index !== 1) return false;
    const linkedLeft = edges.some(
      (edge) => edge.pairIndex === 0 && edge.rightId === id,
    );
    const linkedRight = edges.some(
      (edge) => edge.pairIndex === 1 && edge.leftId === id,
    );
    return linkedLeft !== linkedRight;
  };

  const handleMatchSelect = (optionId: string) => {
    if (effectiveIsSubmit) return;
    const setIndex = getOptionSetIndex(optionId);
    if (setIndex === -1) return;

    if (selection?.id === optionId) {
      if (!hasFreePoint(optionId, setIndex)) setSelection(null);
      return;
    }

    if (selection && Math.abs(selection.setIndex - setIndex) === 1) {
      const leftId = selection.setIndex < setIndex ? selection.id : optionId;
      const rightId = selection.setIndex < setIndex ? optionId : selection.id;
      const pairIndex = Math.min(selection.setIndex, setIndex) as 0 | 1;
      const duplicate = edges.some(
        (edge) =>
          edge.pairIndex === pairIndex &&
          edge.leftId === leftId &&
          edge.rightId === rightId,
      );
      let nextEdges = duplicate
        ? edges
        : dedupeEdges([...edges, { leftId, rightId, pairIndex }]);
      if (duplicate || wouldExceedMatchMax(nextEdges, [leftId, rightId])) {
        const usageTriples = triplesFromEdges(edges);
        const clickedUsed = choiceUsage(optionId, edges, usageTriples) > 0;
        const selectedUsed =
          choiceUsage(selection.id, edges, usageTriples) > 0;
        // 안 이어진 선택을 이미 이어진 카드에 붙일 때만, 누른 카드의 기존 선을 바꿔 끼운다.
        if (duplicate || selectedUsed || !clickedUsed) {
          setSelection({ id: optionId, setIndex });
          return;
        }
        const kept = edges.filter(
          (edge) =>
            edge.pairIndex !== pairIndex ||
            (edge.leftId !== optionId && edge.rightId !== optionId),
        );
        nextEdges = dedupeEdges([...kept, { leftId, rightId, pairIndex }]);
        if (wouldExceedMatchMax(nextEdges, [leftId, rightId])) {
          setSelection({ id: optionId, setIndex });
          return;
        }
      }
      publish(nextEdges);
      const nextTriples = triplesFromEdges(nextEdges);
      const created = { leftId, rightId, pairIndex } as const;
      const stillDangling = !nextTriples.some((triple) =>
        edgeBelongsToTriple(created, triple),
      );
      // 아직 세 열이 아니면 가운데를 선택한 채로 두어 다음 열이 같은 선에 붙게 한다.
      // 상한 1인 가운데는 미완성 선만으로도 사용 횟수가 차 있어, 선택을 지우면 이어서 연결할 수 없다.
      if (stillDangling) {
        setSelection(
          pairIndex === 0
            ? { id: rightId, setIndex: pairIndex + 1 }
            : { id: leftId, setIndex: pairIndex },
        );
      } else {
        setSelection(null);
      }
      return;
    }

    const triples = triplesFromEdges(edges);
    const used = choiceUsage(optionId, edges, triples) > 0;
    if (used && !canMatchMore(optionId)) {
      if (hasFreePoint(optionId, setIndex)) {
        setSelection({ id: optionId, setIndex });
        return;
      }
      publish(removeChoicesUsage(optionId, edges));
      setSelection(null);
      return;
    }

    setSelection({ id: optionId, setIndex });
  };

  const isOptionMatched = (optionId: string) =>
    edges.some((edge) => edge.leftId === optionId || edge.rightId === optionId);

  const isOptionMatchedLeft = (optionId: string, setIndex: number) =>
    edges.some(
      (edge) => edge.pairIndex === setIndex - 1 && edge.rightId === optionId,
    );

  const isOptionMatchedRight = (optionId: string, setIndex: number) =>
    edges.some(
      (edge) => edge.pairIndex === setIndex && edge.leftId === optionId,
    );

  const isOptionSelected = (optionId: string) => selection?.id === optionId;

  const graded = !!options.isSubmit && isSubmit;

  const isOptionCorrect = (optionId: string) => {
    if (!graded) return false;
    return submitTriples.some(
      (triple) =>
        triple.split(" ").includes(optionId) && correctSet.has(triple),
    );
  };

  const isOptionWrong = (optionId: string) => {
    if (!graded || isOptionCorrect(optionId)) return false;
    return submitTriples.some(
      (triple) =>
        triple.split(" ").includes(optionId) && !correctSet.has(triple),
    );
  };

  const edgesOnPoint = (
    optionId: string,
    setIndex: number,
    position: "left" | "right",
  ) => {
    if (position === "right") {
      return edges.filter(
        (edge) => edge.pairIndex === setIndex && edge.leftId === optionId,
      );
    }
    return edges.filter(
      (edge) => edge.pairIndex === setIndex - 1 && edge.rightId === optionId,
    );
  };

  const pointFlags = (
    optionId: string,
    setIndex: number,
    position: "left" | "right",
  ) => {
    if (!graded) return false;
    const gradedEdges = edgesOnPoint(optionId, setIndex, position).filter(
      (edge) =>
        submitTriples.some((triple) => edgeBelongsToTriple(edge, triple)),
    );
    if (gradedEdges.length === 0) return false;
    return gradedEdges.every((edge) =>
      submitTriples
        .filter((triple) => edgeBelongsToTriple(edge, triple))
        .every((triple) => correctSet.has(triple)),
    );
  };

  const pointWrongFlags = (
    optionId: string,
    setIndex: number,
    position: "left" | "right",
  ) => {
    if (!graded) return false;
    return edgesOnPoint(optionId, setIndex, position).some((edge) =>
      submitTriples.some(
        (triple) =>
          edgeBelongsToTriple(edge, triple) && !correctSet.has(triple),
      ),
    );
  };

  const pointCorrect = (optionId: string, setIndex: number) => {
    if (!graded) return undefined;
    return {
      left: pointFlags(optionId, setIndex, "left"),
      right: pointFlags(optionId, setIndex, "right"),
    };
  };

  const pointWrong = (optionId: string, setIndex: number) => {
    if (!graded) return undefined;
    return {
      left: pointWrongFlags(optionId, setIndex, "left"),
      right: pointWrongFlags(optionId, setIndex, "right"),
    };
  };

  const lineStatus = useCallback(
    (pair: { leftId: string; rightId: string; pairIndex: number }) => {
      if (!graded || (pair.pairIndex !== 0 && pair.pairIndex !== 1)) {
        return { correct: false, incorrect: false };
      }
      const edge: ThreeWayEdge = {
        leftId: pair.leftId,
        rightId: pair.rightId,
        pairIndex: pair.pairIndex,
      };
      const using = submitTriples.filter((triple) =>
        edgeBelongsToTriple(edge, triple),
      );
      if (using.length === 0) return { correct: false, incorrect: false };
      const incorrect = using.some((triple) => !correctSet.has(triple));
      return { correct: !incorrect, incorrect };
    },
    [correctSet, graded, submitTriples],
  );

  const getSide = (setIndex: number): "left" | "center" | "right" => {
    if (setIndex === 0) return "left";
    if (setIndex === 2) return "right";
    return "center";
  };

  const getSetKey = (setIndex: number) => {
    const firstChoice = allChoices[setIndex]?.[0];
    return firstChoice
      ? `set-${firstChoice.identifier}`
      : `set-idx-${setIndex}`;
  };

  const removeEdge = (leftId: string, rightId: string, pairIndex: number) => {
    const nextEdges = edges.filter(
      (edge) =>
        !(
          edge.pairIndex === pairIndex &&
          edge.leftId === leftId &&
          edge.rightId === rightId
        ),
    );
    if (nextEdges.length === edges.length) {
      setSelection(null);
      return;
    }
    publish(nextEdges);
    setSelection(null);
  };

  const canRemoveLine = !effectiveIsSubmit && !isPreview;

  return (
    <div key={contentKey} className="qti-ext-three-way rqti:my-4">
      <div ref={gridContainerRef} className="qti-ext-three-way-track">
        <div className="qti-ext-three-way-lines">
          <MultiConnectionLine
            pairs={edges}
            allChoices={allChoices}
            isSubmit={isSubmit}
            lineStatus={lineStatus}
            onRemovePair={canRemoveLine ? removeEdge : undefined}
          />
        </div>
        <MatchInteractionColumns
          allChoices={allChoices}
          columnWidths={columnWidths}
          isMultiWay={false}
          measureAllColumns
          hasSameOptionCount={alignCardHeights && hasSameOptionCount}
          shortColumn={null}
          shortColumnMinHeights={[]}
          rowHeights={alignCardHeights ? rowHeights : []}
          columnMinHeights={alignCardHeights ? columnMinHeights : []}
          setColRefBySetIndex={setColRefBySetIndex}
          setOptionRefByIndex={setOptionRefByIndex}
          setCardRefByIndex={setCardRefByIndex}
          getSetKey={getSetKey}
          isOptionSelected={isOptionSelected}
          isOptionMatched={isOptionMatched}
          isOptionMatchedLeft={isOptionMatchedLeft}
          isOptionMatchedRight={isOptionMatchedRight}
          canMatchMore={canMatchMore}
          isOptionCorrect={isOptionCorrect}
          isOptionWrong={isOptionWrong}
          pointCorrect={pointCorrect}
          pointWrong={pointWrong}
          getSide={getSide}
          handleMatchSelect={handleMatchSelect}
          options={options}
          isSubmit={isSubmit}
          isPreview={isPreview}
        />
      </div>
    </div>
  );
};
