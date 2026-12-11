import React, { useMemo } from "react";
import {
  BookA,
  BookOpen,
  CheckCircle,
  CircleCheckBig,
  FileText,
  Languages,
  Lightbulb,
  ScrollText,
  XCircle,
} from "lucide-react";
import { Separator } from "../components/ui/separator";
import { cn } from "../lib/utils";
import { HottextCorrectAnswer } from "../interactions/hottext/HottextCorrectAnswer";
import {
  HOTTEXT_SHAPES_RESPONSE_ID,
  groupHottextCorrectAnswers,
  hottextExpectedShapeValue,
  hottextXmlUsesShapeMode,
} from "../interactions/hottext/hottextRules";
import { parseFeedbackContentToReact, parseTextWithLaTeX, renderLaTeX } from "../parser";
import type { FeedbackItem, FeedbackType, ResponseValue } from "../types";
import {
  buildChoiceCorrectAnswerItems,
  buildChoiceIdentifierDisplayMapsFromQtiXml,
  buildCorrectAnswerFeedbackGroups,
  extractMatchRowColIdentifiersFromQtiXml,
  formatCorrectAnswerValueForDisplay,
  buildOrderCorrectAnswerItems,
  getGapMatchMathBlankAnswerParts,
  getMatchCorrectResponseStrings,
  isHottextInteractionResponse,
} from "../utils/choiceAnswerDisplayFromQti";
import { ChoiceCorrectAnswerPreview } from "./ChoiceCorrectAnswerPreview";
import { GapMatchAnswerView } from "./GapMatchAnswerView";
import { isMathLatexAnswer, isMathResponseId } from "../utils/isMathLatexAnswer";
import type { CSSVariables } from "../utils/themeToCSS";
import { MatchAnswerView } from "./MatchAnswerView";
import { HotspotCorrectAnswerPreview } from "./HotspotCorrectAnswerPreview";
import { ImageInputBlankCorrectAnswerPreview } from "./ImageInputBlankCorrectAnswerPreview";
import { MathInputBlankCorrectAnswerPreview } from "./MathInputBlankCorrectAnswerPreview";
import { VcqCorrectAnswerPreview } from "./VcqCorrectAnswerPreview";
import { OrderCorrectAnswerPreview } from "./OrderCorrectAnswerPreview";

const SECTION_ICONS: Record<FeedbackType, React.ComponentType<{ className?: string }>> = {
  CORRECT: CheckCircle,
  INCORRECT: XCircle,
  HINT: Lightbulb,
  SOLUTION: BookOpen,
  TRANSLATION: Languages,
  SAMPLE_ANSWER: FileText,
  SCRIPT: BookA,
};

const SECTION_DEFAULT_LABELS: Record<FeedbackType, string> = {
  CORRECT: "정답",
  INCORRECT: "오답",
  HINT: "힌트",
  SOLUTION: "해설",
  TRANSLATION: "해석",
  SAMPLE_ANSWER: "모범 답안",
  SCRIPT: "듣기 대본",
};

/** 피드백 섹션 표시 순서 (해석 → 해설) */
const FEEDBACK_SECTION_ORDER: Record<string, number> = {
  CORRECT: 0,
  INCORRECT: 1,
  HINT: 2,
  TRANSLATION: 3,
  SOLUTION: 4,
  SAMPLE_ANSWER: 5,
};

export interface FeedbackInlineProps {
  /** 정답 (response identifier → 정답 값) */
  correctAnswer?: Record<string, ResponseValue> | null;
  /** 해설/해석/힌트 등 피드백 섹션 */
  feedbacks?: FeedbackItem[];
  /** 지문 해설 HTML */
  passageFeedbacks?: string | null;
  /** 정답/연결형 표시용 문항 QTI XML */
  qtiXml?: string;
  /** 미디어 인증 토큰 */
  token?: string;
  /** 미디어 상대경로를 절대경로로 만들 때 쓰는 베이스 URL */
  baseUrl?: string;
  /** 테마 CSS 변수 (없으면 부모 스코프 변수 사용) */
  themeVariables?: CSSVariables;
  /** 연결형(MATCH) 행/열 식별자. 없으면 qtiXml에서 추출 */
  matchItems?: {
    rows: string[];
    cols: string[];
    mids?: string[];
  };
}

/**
 * 복습(preview) 모드에서 문항 하단에 표시되는 정답·피드백 블록.
 * - 정답: correctAnswer를 보기 라벨/연결선/수식으로 표시
 * - 피드백: 지문 해설 + 해설/해석/힌트 등 섹션
 */
export const FeedbackInline = ({
  correctAnswer,
  feedbacks,
  passageFeedbacks,
  qtiXml,
  token,
  baseUrl,
  themeVariables,
  matchItems,
}: FeedbackInlineProps) => {
  const inlineThemeVariables = {
    ...themeVariables,
    "--qti-feedback-inline-padding":
      Number.parseFloat(String(themeVariables?.["--qti-container-padding"] ?? "")) === 0
        ? "20px"
        : undefined,
  };
  const parserOptions = { token: token ?? undefined, baseUrl };
  const safeCorrectAnswer = correctAnswer ?? {};

  const choiceDisplayMaps = useMemo(
    () =>
      qtiXml !== undefined && qtiXml !== null && qtiXml.trim() !== ""
        ? buildChoiceIdentifierDisplayMapsFromQtiXml(qtiXml)
        : null,
    [qtiXml]
  );

  const correctAnswerGroups = useMemo(
    () => buildCorrectAnswerFeedbackGroups(safeCorrectAnswer, qtiXml),
    [qtiXml, safeCorrectAnswer]
  );
  const hasCorrectAnswerContent = correctAnswerGroups.some((group) => group.segments.length > 0);

  const resolvedMatchItems = useMemo(() => {
    if (matchItems) return matchItems;
    return extractMatchRowColIdentifiersFromQtiXml(qtiXml) ?? { rows: [], cols: [] };
  }, [matchItems, qtiXml]);

  const orderedFeedbacks = useMemo(() => {
    if (feedbacks === undefined || feedbacks === null || feedbacks.length === 0) {
      return [];
    }
    return [...feedbacks].sort(
      (a, b) => (FEEDBACK_SECTION_ORDER[a.type] ?? 99) - (FEEDBACK_SECTION_ORDER[b.type] ?? 99)
    );
  }, [feedbacks]);

  const hasPassageFeedbacks = Boolean(passageFeedbacks?.trim());
  const hasFeedbacks = orderedFeedbacks.length > 0;
  const hasCorrectEntries = Object.keys(safeCorrectAnswer).length > 0;
  /** 정답 블록과 피드백·지문 블록이 모두 있을 때만 구간 사이 구분선 표시 */
  const showSeparator = hasCorrectAnswerContent && (hasFeedbacks || hasPassageFeedbacks);

  const renderedDescription = (() => {
    if (!hasFeedbacks && !hasPassageFeedbacks) {
      return null;
    }
    return (
      <div>
        {passageFeedbacks && (
          <div className="qti-ext-feedback-section">
            <div className="qti-ext-feedback-section-head">
              <span className="qti-ext-feedback-section-icon" aria-hidden>
                <ScrollText className="qti-ext-feedback-section-icon-svg" />
              </span>
              <span className="qti-ext-feedback-section-label">지문 해설</span>
            </div>
            <div className="qti-ext-feedback-section-content">
              {parseFeedbackContentToReact(passageFeedbacks, parserOptions, "fb-passage")}
            </div>
          </div>
        )}
        {orderedFeedbacks.map((feedback) => {
          const Icon = SECTION_ICONS[feedback.type as FeedbackType] ?? FileText;
          const label =
            feedback.typeLabel ||
            SECTION_DEFAULT_LABELS[feedback.type as FeedbackType] ||
            feedback.type;
          return (
            <div
              className="qti-ext-feedback-sections"
              key={`${feedback.type}-${feedback.title ?? ""}-${(feedback.content ?? "").slice(0, 48)}`}
            >
              <div className="qti-ext-feedback-section">
                <div className="qti-ext-feedback-section-head">
                  <span className="qti-ext-feedback-section-icon" aria-hidden>
                    <Icon className="qti-ext-feedback-section-icon-svg" />
                  </span>
                  <span className="qti-ext-feedback-section-label">{label}</span>
                </div>
                {(feedback.content ?? "").trim() !== "" && (
                  <div className="qti-ext-feedback-section-content">
                    {parseFeedbackContentToReact(
                      feedback.content,
                      parserOptions,
                      `inline-${feedback.type}`
                    )}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    );
  })();

  if (!hasCorrectEntries && !hasFeedbacks && !hasPassageFeedbacks) {
    return null;
  }

  return (
    <div
      role="region"
      aria-labelledby="feedback-inline-title"
      aria-describedby="feedback-inline-description"
      className="qti-ext-feedback-inline"
      style={inlineThemeVariables as React.CSSProperties}
    >
      {hasCorrectAnswerContent && (
        <div className="qti-ext-feedback-section pb-4">
          <div className="qti-ext-feedback-section-head">
            <span className="qti-ext-feedback-section-icon" aria-hidden>
              <CircleCheckBig className="qti-ext-feedback-section-icon-svg" />
            </span>
            <span className="qti-ext-feedback-section-label">정답</span>
            <div className="qti-ext-feedback-section-answer qti-ext-sub-question-answers rqti:flex-wrap">
              {correctAnswerGroups.map((group) => {
                const scopeXml = group.qtiXml ?? qtiXml;
                const answers = group.segments.map((segment, index, segments) => {
                  const qtiXml = scopeXml;
                const choiceAnswerItems =
                  segment.kind === "default"
                    ? buildChoiceCorrectAnswerItems(qtiXml, segment.key, segment.value)
                    : null;
                const matchStrings =
                  segment.kind === "default" && choiceAnswerItems === null
                    ? getMatchCorrectResponseStrings(qtiXml, segment.key, segment.value)
                    : null;
                const gapMatchMathParts =
                  segment.kind === "default" && matchStrings === null
                    ? getGapMatchMathBlankAnswerParts(qtiXml, segment.key, segment.value)
                    : null;
                const orderAnswerItems =
                  segment.kind === "default" && choiceAnswerItems === null && matchStrings === null
                    ? buildOrderCorrectAnswerItems(qtiXml, segment.key, segment.value)
                    : null;
                const isBlockAnswer =
                  matchStrings !== null ||
                  segment.kind === "vcqGrid" ||
                  segment.kind === "mathInputBlank" ||
                  segment.kind === "imageInputBlank" ||
                  segment.kind === "hotspot";
                const isMultiMath =
                  segment.kind === "default" &&
                  choiceAnswerItems === null &&
                  matchStrings === null &&
                  orderAnswerItems === null &&
                  isMathResponseId(segment.key) &&
                  Array.isArray(segment.value) &&
                  segment.value.length > 1;
                const defaultDisplay =
                  segment.kind === "default" &&
                  choiceAnswerItems === null &&
                  matchStrings === null &&
                  gapMatchMathParts === null &&
                  orderAnswerItems === null &&
                  !isMultiMath
                    ? formatCorrectAnswerValueForDisplay(
                        segment.key,
                        segment.value,
                        choiceDisplayMaps,
                        qtiXml
                      )
                    : null;
                const hottextDisplay =
                  segment.kind === "default" && isHottextInteractionResponse(qtiXml, segment.key);

                const Wrap = choiceAnswerItems !== null || hottextDisplay ? "div" : "span";

                return (
                  <React.Fragment key={`${segment.kind}-${segment.key}`}>
                    <Wrap
                      className={cn(
                        "qti-ext-feedback-section-answer-item",
                        isBlockAnswer && "rqti:block rqti:w-full rqti:basis-full"
                      )}
                    >
                      {choiceAnswerItems !== null ? (
                        <ChoiceCorrectAnswerPreview
                          items={choiceAnswerItems}
                          token={token}
                          baseUrl={baseUrl}
                        />
                      ) : segment.kind === "vcqGrid" ? (
                        <VcqCorrectAnswerPreview
                          qtiXml={qtiXml ?? ""}
                          correctAnswer={segment.correctAnswer}
                          token={token}
                          baseUrl={baseUrl}
                        />
                      ) : segment.kind === "mathInputBlank" ? (
                        <MathInputBlankCorrectAnswerPreview
                          qtiXml={qtiXml ?? ""}
                          correctAnswer={segment.correctAnswer}
                          token={token}
                          baseUrl={baseUrl}
                          responseIdentifier={segment.key}
                        />
                      ) : segment.kind === "imageInputBlank" ? (
                        <ImageInputBlankCorrectAnswerPreview
                          qtiXml={qtiXml ?? ""}
                          correctAnswer={segment.correctAnswer}
                          token={token}
                          baseUrl={baseUrl}
                          responseIdentifier={segment.key}
                        />
                      ) : segment.kind === "hotspot" ? (
                        <HotspotCorrectAnswerPreview
                          qtiXml={qtiXml ?? ""}
                          correctAnswer={segment.correctAnswer}
                          token={token}
                          responseIdentifier={segment.key}
                        />
                      ) : segment.kind === "fractionLatex" ? (
                        <span className="qti-ext-mathfield align-middle">
                          {renderLaTeX(segment.latex, `fb-correct-${segment.key}`, false, false)}
                        </span>
                      ) : gapMatchMathParts !== null ? (
                        <GapMatchAnswerView parts={gapMatchMathParts} token={token} />
                      ) : matchStrings !== null ? (
                        <MatchAnswerView
                          items={resolvedMatchItems}
                          correctResponse={matchStrings}
                        />
                      ) : orderAnswerItems !== null ? (
                        <OrderCorrectAnswerPreview items={orderAnswerItems} token={token} />
                      ) : hottextDisplay ? (
                        <HottextCorrectAnswer
                          groups={groupHottextCorrectAnswers(
                            segment.kind === "default"
                              ? Array.isArray(segment.value)
                                ? segment.value.filter((item): item is string => typeof item === "string")
                                : typeof segment.value === "string" && segment.value
                                  ? [segment.value]
                                  : []
                              : [],
                            hottextExpectedShapeValue(
                              safeCorrectAnswer[HOTTEXT_SHAPES_RESPONSE_ID],
                              qtiXml,
                              segment.key
                            ),
                            hottextXmlUsesShapeMode(qtiXml, segment.key)
                          )}
                          displayOf={(id) => choiceDisplayMaps?.get(segment.key)?.get(id) ?? id}
                          keyPrefix={`fb-correct-${segment.key}`}
                          qtiXml={qtiXml}
                          responseIdentifier={segment.key}
                          token={token}
                        />
                      ) : isMultiMath ? (
                        (Array.isArray(segment.value) ? segment.value : [segment.value]).map(
                          (text, vi, values) => {
                            const trimmed = text.trim();
                            return (
                              <React.Fragment
                                key={`fb-correct-${segment.key}-${trimmed || vi}`}
                              >
                                <span className="qti-ext-mathfield align-middle">
                                  {renderLaTeX(
                                    trimmed,
                                    `fb-correct-${segment.key}-${vi}`,
                                    false,
                                    false
                                  )}
                                </span>
                                {vi < values.length - 1 && (
                                  <span aria-hidden="true">, </span>
                                )}
                              </React.Fragment>
                            );
                          }
                        )
                      ) : defaultDisplay !== null &&
                        (isMathLatexAnswer(defaultDisplay) || isMathResponseId(segment.key)) ? (
                        <span className="qti-ext-mathfield align-middle">
                          {renderLaTeX(defaultDisplay, `fb-correct-${segment.key}`, false, false)}
                        </span>
                      ) : (
                        parseTextWithLaTeX(defaultDisplay ?? "", `fb-correct-${segment.key}`)
                      )}
                    </Wrap>
                    {index < segments.length - 1 && <span aria-hidden="true">, </span>}
                  </React.Fragment>
                );
                });
                if (group.kind === "subQuestion") {
                  return (
                    <div key={group.key} className="qti-ext-sub-question">
                      <div>{answers}</div>
                    </div>
                  );
                }
                if (answers.length === 0) return null;
                return <React.Fragment key={group.key}>{answers}</React.Fragment>;
              })}
            </div>
          </div>
        </div>
      )}
      {showSeparator && (
        <Separator className="rqti:my-3 rqti:bg-[color-mix(in_srgb,var(--qti-feedback-description-color-explanation)_35%,transparent)]" />
      )}
      {renderedDescription !== null && renderedDescription !== undefined && (
        <div
          id="feedback-inline-description"
          className={cn(
            "qti-ext-feedback-inline-description",
            (hasFeedbacks || hasPassageFeedbacks) && "qti-ext-feedback-description",
            showSeparator && "pt-3"
          )}
        >
          {renderedDescription}
        </div>
      )}
    </div>
  );
};
