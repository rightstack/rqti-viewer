import type { ReactElement } from "react";
import type { QTIParserOptions } from "../../types";
import { ThreeWayMatchInteraction } from "./ThreeWayMatchInteraction";
import { THREE_WAY_MATCH_TYPE } from "./threeWay";

export function parseThreeWayMatchInteraction(
  element: Element,
  options: QTIParserOptions,
  index: number
): ReactElement | null {
  const typeId = element.getAttribute("custom-interaction-type-identifier") ?? "";
  if (typeId !== THREE_WAY_MATCH_TYPE) return null;
  // 뷰어 타입에는 없지만 저작 호스트가 paper를 넘기면 2way와 같이 그리지 않는다.
  if ((options.mode as string | undefined) === "paper") return null;

  return <ThreeWayMatchInteraction element={element} options={options} index={index} />;
}
