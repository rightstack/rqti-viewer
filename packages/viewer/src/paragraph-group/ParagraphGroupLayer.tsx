import { type RefObject, useId } from "react";
import {
  PARAGRAPH_GROUP_LABEL_GAP,
  type ParagraphGroupDisplayTarget,
  paragraphGroupBracketPath,
} from "./paragraphGroupGeometry";
import { useParagraphGroupLayout } from "./useParagraphGroupLayout";

interface ParagraphGroupLayerProps {
  hostRef: RefObject<HTMLElement | null>;
  getTargets: () => ParagraphGroupDisplayTarget[];
}

/** 뷰어 전용 기호·라벨 레이어. 편집 태그·hover·수정 아웃라인은 렌더링하지 않는다. */
export function ParagraphGroupLayer({ hostRef, getTargets }: ParagraphGroupLayerProps) {
  const descriptionPrefix = useId();
  const groups = useParagraphGroupLayout(hostRef, getTargets, descriptionPrefix, "qti-ext-pg-ruler");

  return (
    <div className="qti-ext-pg-layer" data-mqti-group-layer="" aria-hidden="true">
      {groups.map((group) => (
        <div
          key={group.id}
          className="qti-ext-pg-bracket"
          data-mqti-rendered-group={group.id}
          style={{ left: group.x, top: group.top, height: group.height, font: group.font }}
        >
          <span id={group.descriptionId} className="qti-ext-pg-description" aria-hidden="true">
            문단 묶음 {group.label}
          </span>
          {/* 내용 반대쪽의 빈 SVG 영역이 예약 여백 밖으로 넘어가 스크롤을 만들지 않게 한다. */}
          <svg
            className="qti-ext-pg-symbol"
            width={group.labelWidth + PARAGRAPH_GROUP_LABEL_GAP}
            height={group.height}
            viewBox={`${-group.labelWidth / 2 - (group.side === "right" ? PARAGRAPH_GROUP_LABEL_GAP : 0)} 0 ${group.labelWidth + PARAGRAPH_GROUP_LABEL_GAP} ${group.height}`}
            style={{
              left: -group.labelWidth / 2 - (group.side === "right" ? PARAGRAPH_GROUP_LABEL_GAP : 0),
            }}
            aria-hidden="true"
          >
            <path
              d={paragraphGroupBracketPath(
                group.height,
                group.fontSize,
                group.side,
                group.capTop,
                group.capBottom,
                group.labelWidth
              )}
              fill="none"
              stroke="currentColor"
              strokeWidth="1"
            />
          </svg>
          <span
            className="qti-ext-pg-label"
            style={{ width: group.labelWidth, left: -group.labelWidth / 2 }}
          >
            {group.label}
          </span>
        </div>
      ))}
    </div>
  );
}
