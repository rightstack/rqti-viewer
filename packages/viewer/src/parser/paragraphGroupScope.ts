import React from "react";
import { PARAGRAPH_GROUP_MARKER } from "../paragraph-group/paragraphGroupDom";
import { ParagraphGroupScope } from "../paragraph-group/ParagraphGroupScope";

/** 기존 문서는 DOM 구조를 바꾸지 않는다. 본문·지문·해설 호출별로 독립된 호스트다. */
export function withParagraphGroupScope<T extends React.ReactNode>(
  root: ParentNode,
  children: T
): T | React.ReactElement {
  return root.querySelector(PARAGRAPH_GROUP_MARKER)
    ? React.createElement(ParagraphGroupScope, null, children)
    : children;
}
