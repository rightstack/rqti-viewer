import { useMemo, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { stripOuterMathDelimiters } from "../../utils/latex";
import { cn } from "../../lib/utils";
import { MathKeyboard } from "../../math-keyboard";
import type { QTIParserOptions } from "../../types";
import { resolveMathKeyboardLevel } from "../../utils";
import { TextEntryInput } from "../text-entry/components";
import { resolveTextEntryMaxLength } from "../text-entry/utils";
import { getClozeGroupFieldFeedback } from "./clozeGroupFeedback";
import {
  CLOZE_GROUP_MAX_FIELDS,
  clozeGroupExpectedLength,
  clozeGroupInitialCount,
  clozeGroupResponseValue,
  clozeGroupShowsAnswerBlanks,
  readClozeGroupValues,
} from "./clozeGroupFields";

type ClozeGroupField = { key: string; value: string };

export function ClozeGroupInput({
  element,
  options,
}: {
  element: Element;
  options: QTIParserOptions;
}) {
  const responseIdentifier = element.getAttribute("response-identifier") ?? "";
  const initialCount = clozeGroupInitialCount(element);
  const showFixedBlanks = clozeGroupShowsAnswerBlanks(element);
  const maxLength = resolveTextEntryMaxLength(clozeGroupExpectedLength(element));
  // text-entry와 같다. data-is-math면 수식 칸, 아니면 글자 칸.
  const mathLevel = resolveMathKeyboardLevel(element);
  const isMath = element.getAttribute("data-is-math") === "true";
  const isReadOnly = options.mode === "preview" || options.mode === "thumbnail";
  const [fields, setFields] = useState<ClozeGroupField[]>(() =>
    readClozeGroupValues(options.responses, responseIdentifier, initialCount, showFixedBlanks).map(
      (value) => ({
        key: crypto.randomUUID(),
        value,
      })
    )
  );
  const commit = (next: ClozeGroupField[]) => {
    setFields(next);
    options.onResponseChange?.(
      responseIdentifier,
      clozeGroupResponseValue(next.map((field) => field.value))
    );
  };

  const updateAt = (key: string, value: string) => {
    commit(fields.map((field) => (field.key === key ? { ...field, value } : field)));
  };
  const isPreview = options.mode === "preview";
  const showFieldFeedback =
    (isPreview || options.submissionMode !== "SIMULTANEOUS") && !!options.isSubmit;
  const correctAnswers = options.submitResponse?.correctAnswer ?? options.correctAnswers;
  const fieldFeedback = useMemo(
    () =>
      getClozeGroupFieldFeedback({
        element,
        responseIdentifier,
        values: fields.map((field) => field.value),
        correctAnswers,
      }),
    [correctAnswers, element, fields, responseIdentifier]
  );

  return (
    <span className="qti-ext-cloze-group-input">
      {fields.map((field, index) => {
        const deleteButton =
          !isReadOnly && !showFixedBlanks && fields.length >= 2 ? (
            <button
              type="button"
              className="qti-ext-cloze-group-delete"
              aria-label={`입력 ${index + 1} 삭제`}
              onClick={() => commit(fields.filter((current) => current.key !== field.key))}
            >
              <Trash2 />
            </button>
          ) : null;
        return (
          <span className="qti-ext-cloze-group-field" key={field.key}>
            {isMath ? (
              <span
                className={cn(
                  "qti-ext-text-entry",
                  "qti-text-entry",
                  "qti-text-entry--inline",
                  "qti-ext-text-entry-math",
                  "qti-ext-text-entry-cloze",
                  isReadOnly && "pointer-events-none"
                )}
              >
                <MathKeyboard
                  value={isReadOnly ? stripOuterMathDelimiters(field.value) : field.value}
                  onChange={(latex) => updateAt(field.key, latex)}
                  readOnly={isReadOnly}
                  level={mathLevel ?? "middle"}
                  historyScope={`${options.itemKey ?? responseIdentifier}-${index}`}
                  isCorrect={fieldFeedback[index]}
                  isSubmit={showFieldFeedback}
                  variant="cloze"
                />
                {deleteButton}
              </span>
            ) : (
              <TextEntryInput
                inputId={responseIdentifier}
                index={index}
                value={field.value}
                isSubmit={showFieldFeedback}
                isPreview={isReadOnly}
                isCorrect={fieldFeedback[index]}
                onAnswerChange={(_id, next) => updateAt(field.key, next)}
                layout="inline"
                maxLength={maxLength}
                variant="cloze"
                ariaLabel={`입력 ${index + 1}`}
                overlay={deleteButton}
              />
            )}
          </span>
        );
      })}
      {!isReadOnly && !showFixedBlanks && fields.length < CLOZE_GROUP_MAX_FIELDS ? (
        <button
          type="button"
          className="qti-ext-cloze-group-add"
          aria-label="빈칸 추가"
          title="빈칸 추가"
          onClick={() => commit([...fields, { key: crypto.randomUUID(), value: "" }])}
        >
          <Plus />
        </button>
      ) : null}
    </span>
  );
}
