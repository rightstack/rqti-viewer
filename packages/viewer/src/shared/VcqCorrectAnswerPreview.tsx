import { Fragment, useMemo } from "react";
import { parseHTMLElement } from "../parser/parseHtmlElement";
import type { ResponseValue, ResponseValueMap } from "../types/question";
import { getVcqAnswerLayoutElementsFromQtiXml } from "../utils/choiceAnswerDisplayFromQti";

export interface VcqCorrectAnswerPreviewProps {
  qtiXml: string;
  correctAnswer: ResponseValueMap;
  token?: string;
  baseUrl?: string;
}

function vcqPreviewKey(element: Element, index: number): string {
  const responseId = element
    .querySelector("[response-identifier]")
    ?.getAttribute("response-identifier")
    ?.trim();
  return responseId ? `${responseId}-${index}` : `vcq-${index}`;
}

/** 피드백 정답용 VCQ. 응답 단이 하나면 세로셈만, 둘 이상이면 단 너비를 유지한다. */
export function VcqCorrectAnswerPreview({
  qtiXml,
  correctAnswer,
  token,
  baseUrl,
}: VcqCorrectAnswerPreviewProps) {
  const elements = useMemo(() => getVcqAnswerLayoutElementsFromQtiXml(qtiXml), [qtiXml]);

  if (elements.length === 0) return null;

  return (
    <div className="rqti:-my-1 rqti:block rqti:w-full">
      {elements.map((element, index) => (
        <Fragment key={vcqPreviewKey(element, index)}>
          {parseHTMLElement(
            element,
            {
              mode: "preview",
              token,
              baseUrl,
              itemKey: `feedback-vcq-${index}`,
              answerKeyPreview: true,
              correctAnswers: correctAnswer as Record<string, ResponseValue>,
            },
            index
          )}
        </Fragment>
      ))}
    </div>
  );
}
