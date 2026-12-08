export interface ParagraphGroupSpacing {
  mode: "auto" | "equal";
}

export type ParagraphGroupSide = "left" | "right";

/** 뷰어가 DOM 마커에서 읽는 묶음 정보. 편집 경로·단위 번호는 포함하지 않는다. */
export interface ParagraphGroupIdentity {
  id: string;
  label: string;
  side: ParagraphGroupSide;
  spacing: ParagraphGroupSpacing;
}
