import type { QTIParserOptions } from "../../types";
import { ClozeGroupInput } from "./ClozeGroupInput";
import { CLOZE_GROUP_INPUT_TYPE } from "./clozeGroupFields";

export const parseClozeGroupInputInteraction = (element: Element, options: QTIParserOptions) => {
  const typeId = element.getAttribute("custom-interaction-type-identifier") ?? "";
  if (typeId !== CLOZE_GROUP_INPUT_TYPE) return null;

  return <ClozeGroupInput element={element} options={options} />;
};
