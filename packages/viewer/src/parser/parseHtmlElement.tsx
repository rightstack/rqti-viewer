/**
 * parseHTMLElement
 * 역할: HTML 요소 파싱 및 자식 노드 재귀 처리
 * - HTML 요소를 React 요소로 변환
 * - 자식 노드를 재귀적으로 처리 (HTML 요소, 텍스트, 중첩된 interaction)
 * - 스타일 없이 순수하게 HTML 구조만 반환
 */
import React from "react";
import { AudioPlayer } from "../components/AudioPlayer";
import { QtiTable } from "../components/table/QtiTable";
import { parseTable } from "../components/table/parseTable";
import { VcqColumnGroup } from "../components/VcqColumnGroup";
import { VcqDivisionBarTrack } from "../components/VcqDivisionBarTrack";
import { VcqSyntheticBracket } from "../components/VcqSyntheticBracket";
import { isExternalGapTextPanel } from "../interactions/gap-match/gapTextPanel";
import { GapTextPanelSlot } from "../interactions/gap-match/sharedGapMatchBankContext";
import { MathInputBlankDisplayMarkup } from "../interactions/math-input-blank/MathInputBlankInteraction";
import {
  extractResponseIds,
  isStandaloneMathBlankMarkup,
} from "../interactions/math-input-blank/utils";
import { alignMergedColumnContent } from "../interactions/math-input-blank/vcqMergedAlign";
import { parseTextIndent } from "../themes/utils";
import type { QTIParserOptions } from "../types";
import {
  collectParagraphGroupDomProps,
  hasParagraphGroupDomTextFlow,
  hasParagraphGroupText,
} from "../paragraph-group/paragraphGroupDom";
import { appendMediaToken, resolveMediaUrl } from "../utils/urlUtils";
import { isInteraction } from "./constants";
import { buildImageStyle, buildInlineImageStyle, getQtiInlineImageHeight } from "./imageUtils";
import { groupListItems } from "./listGrouping";
import { parseNode } from "./parseInteraction";
import { parseTextWithLaTeX, renderLaTeX } from "./parseLatexToReact";
import {
  collectVcqDomProps,
  hasVcqOverlayChildren,
  readVcqBracketHasFollowingRow,
} from "./vcqDomProps";

/** 세로셈 레이아웃 들여쓰기는 그리드 트랙이 되면 안 된다. */
function isVcqLayoutClass(className: string): boolean {
  return className.includes("qti-ext-vcq-");
}

function onlyElementChild(element: Element): Element | null {
  let only: Element | null = null;
  for (const node of element.childNodes) {
    if (node.nodeType === Node.TEXT_NODE) {
      if ((node.textContent ?? "").trim() !== "") return null;
      continue;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) continue;
    if (only) return null;
    only = node as Element;
  }
  return only;
}

/** 오른쪽 정답 줄의 빈 밑줄. 바로 다음 문단의 입력칸이 그 자리를 쓴다. */
function isEmptyRightBlankParagraph(element: Element): boolean {
  if (element.tagName.toLowerCase() !== "p") return false;
  const className = element.getAttribute("class") ?? "";
  if (!className.split(/\s+/).includes("qti-align-right")) return false;
  const only = onlyElementChild(element);
  const onlyClass = only?.getAttribute("class") ?? "";
  if (!onlyClass.split(/\s+/).includes("qti-ext-blank")) return false;
  return (only?.textContent ?? "").trim() === "";
}

function isTextEntryOnlyParagraph(element: Element): boolean {
  if (element.tagName.toLowerCase() !== "p") return false;
  return onlyElementChild(element)?.tagName.toLowerCase() === "qti-text-entry-interaction";
}

function isVcqSyntheticOverlay(className: string): boolean {
  return (
    className.includes("qti-ext-vcq-synthetic-bracket") ||
    className.includes("qti-ext-vcq-remainder")
  );
}

interface MediaAttributes {
  src?: string;
  alt?: string;
  width?: string;
  height?: string;
  loading?: string;
  controls?: boolean;
}

/**
 * XML 들여쓰기/줄바꿈으로 생긴 포맷팅 전용 공백 텍스트 노드 여부.
 * (white-space: pre-line 하에서 빈 줄로 렌더되는 것을 방지)
 * - 줄바꿈을 포함한 공백-only 노드만 대상 → 실제 인라인 공백 한 칸은 보존.
 */
export const isFormattingWhitespace = (text: string | null): boolean =>
  text != null && text.trim() === "" && text.includes("\n");

export function isQtiTable(element: Element): boolean {
  return (
    element.tagName.toLowerCase() === "table" &&
    (element.getAttribute("class") || element.getAttribute("className") || "")
      .split(/\s+/)
      .includes("qti-ext-table")
  );
}

export function parseQtiTable(
  element: Element,
  options: QTIParserOptions,
  key: string,
  renderCell?: (cell: Element, key: string) => React.ReactNode
): React.ReactElement {
  try {
    const { table, cellElements } = parseTable(element);
    const contents = cellElements.map((cells, row) =>
      cells.map((cell, column) => {
        if (renderCell) {
          const cellKey = `${key}-${row}-${column}`;
          return (
            <div key={cellKey} className="qti-ext-table-cell-content">
              {renderCell(cell, cellKey)}
            </div>
          );
        }
        const wrapper = element.ownerDocument.createElement("div");
        wrapper.setAttribute("class", "qti-ext-table-cell-content");
        for (const child of Array.from(cell.childNodes)) wrapper.appendChild(child.cloneNode(true));
        return parseHTMLElement(wrapper, options, column);
      })
    );
    return <QtiTable key={key} table={table} contents={contents} />;
  } catch {
    return (
      <p key={key} role="alert">
        표 XML의 구조·크기·서식 정보를 확인해 주세요.
      </p>
    );
  }
}

export const parseHTMLElement = (
  element: Element,
  options: QTIParserOptions,
  index: number,
  parentTagName?: string
): React.ReactElement | null => {
  const tagName = element.tagName.toLowerCase();
  const className = element.getAttribute("class") || element.getAttribute("className") || "";

  if (isQtiTable(element)) return parseQtiTable(element, options, `table-${index}`);

  if (
    isStandaloneMathBlankMarkup(className) &&
    element.closest("qti-portable-custom-interaction") === null
  ) {
    return <MathInputBlankDisplayMarkup element={element} options={options} index={index} />;
  }

  if (tagName === "br") {
    return <br key={`br-${index}`} />;
  }

  // 요소 내부에 qti-inline-choice-interaction만 단독으로 있는지 확인 (자식 처리 전에 원본 element 확인)
  const hasOnlyInlineChoiceInteraction = (): boolean => {
    const childNodes = Array.from(element.childNodes);
    // 공백이 아닌 텍스트 노드나 다른 요소가 있는지 확인
    const meaningfulNodes = childNodes.filter((node) => {
      if (node.nodeType === Node.TEXT_NODE) {
        return node.textContent?.trim() !== "";
      }
      return node.nodeType === Node.ELEMENT_NODE;
    });

    // 의미있는 노드가 정확히 1개이고, 그것이 qti-inline-choice-interaction인 경우
    if (meaningfulNodes.length === 1 && meaningfulNodes[0].nodeType === Node.ELEMENT_NODE) {
      const onlyChild = meaningfulNodes[0] as Element;
      return onlyChild.tagName.toLowerCase() === "qti-inline-choice-interaction";
    }

    return false;
  };

  // 자식 노드 처리 (HTML 요소, 텍스트, interaction 처리)
  const children: Array<React.ReactElement | string> = [];

  // qti-ext-mathfield는 저장된 LaTeX를 식별하는 XML 마커로만 사용한다.
  const isMathField = className?.includes("qti-ext-mathfield");
  if (isMathField) {
    const rawLatex =
      String(element.getAttribute("data-latex") ?? "").trim() ||
      String(element.textContent ?? "").trim();
    if (element.querySelector(".qti-ext-input-blank") || extractResponseIds(rawLatex).length > 0) {
      return (
        <MathInputBlankDisplayMarkup
          element={element}
          options={{ ...options, correctAnswers: undefined, responses: undefined }}
          index={index}
        />
      );
    }
    if (!rawLatex) return null;
    return renderLaTeX(rawLatex, `mathfield-${index}`, false, false);
  }

  const dropLayoutWhitespace = isVcqLayoutClass(className);

  element.childNodes.forEach((child, idx) => {
    if (child.nodeType === Node.TEXT_NODE) {
      const text = child.textContent;
      if (text === null || text === undefined) return;
      if (dropLayoutWhitespace && text.trim() === "") return;
      // XML 들여쓰기/줄바꿈으로 생긴 포맷팅 전용 공백은 제외 (pre-line 빈 줄 방지)
      // 묶인 문단의 LF는 단위 경계이므로 유지한다.
      if (
        isFormattingWhitespace(text) &&
        !(element.closest("p") && hasParagraphGroupText(element.closest("p")!))
      )
        return;
      const parsedText = parseTextWithLaTeX(text, `text-${index}-${idx}`);
      children.push(...parsedText);
      return;
    }

    if (child.nodeType !== Node.ELEMENT_NODE) return;

    const childElement = child as Element;
    const childTagName = childElement.tagName.toLowerCase();

    const childKeyBase = `el-${index}-${idx}`;

    // 커스텀 노드 훅: undefined면 기본 처리, 그 외(null 포함)면 그 결과 사용
    const custom = options.renderCustomNode?.(childElement, idx);
    if (custom !== undefined) {
      if (custom !== null) {
        const keyed =
          React.isValidElement(custom) && custom.key === null
            ? React.cloneElement(custom, { key: childKeyBase })
            : custom;
        children.push(keyed as React.ReactElement);
      }
      return;
    }

    if (isInteraction(childTagName)) {
      const parsed = parseNode(childElement, options, idx);
      if (parsed) {
        const keyed =
          React.isValidElement(parsed) && parsed.key === null
            ? React.cloneElement(parsed, { key: childKeyBase })
            : parsed;
        children.push(keyed);
      }
      return;
    }

    const parsed = parseHTMLElement(childElement, options, idx, tagName);
    if (parsed) {
      const keyed =
        React.isValidElement(parsed) && parsed.key === null
          ? React.cloneElement(parsed, { key: childKeyBase })
          : parsed;
      children.push(keyed);
    }
  });

  // Stable unique keys without using map index. parseTextWithLaTeX returns keyed elements.
  let childKeySeq = 0;
  const processedChildren = children.map((child) => {
    if (typeof child === "string") {
      childKeySeq += 1;
      return <React.Fragment key={`str-${index}-n${childKeySeq}`}>{child}</React.Fragment>;
    }
    if (React.isValidElement(child) && child.key === null) {
      childKeySeq += 1;
      return React.cloneElement(child, { key: `child-${index}-n${childKeySeq}` });
    }
    return child;
  });

  // 미디어 태그 속성 추출 헬퍼
  const getMediaAttributes = (): MediaAttributes => {
    const src = element.getAttribute("src");
    const alt = element.getAttribute("alt");
    const width = element.getAttribute("width");
    const height = element.getAttribute("height");
    const loading = element.getAttribute("loading");

    return {
      src: src ? resolveMediaUrl(src, options?.baseUrl) : undefined,
      alt: alt ?? undefined,
      width: width ?? undefined,
      height: height ?? undefined,
      loading: loading ?? undefined,
      controls: element.hasAttribute("controls") ?? false,
    };
  };
  // source 태그 속성 추출 헬퍼
  const getSourceAttributes = () => {
    const attributes: Record<string, string | undefined> = {};
    const src = element.getAttribute("src");
    const type = element.getAttribute("type");
    const srcset = element.getAttribute("srcset");
    const media = element.getAttribute("media");

    if (src) attributes.src = resolveMediaUrl(src, options?.baseUrl);
    if (type) attributes.type = type;
    if (srcset) attributes.srcSet = srcset;
    if (media) attributes.media = media;

    return attributes;
  };

  // track 태그 속성 추출 헬퍼
  const getTrackAttributes = () => {
    const attributes: Record<string, string | boolean | undefined> = {};
    const kind = element.getAttribute("kind");
    const src = element.getAttribute("src");
    const srclang = element.getAttribute("srclang");
    const label = element.getAttribute("label");
    const hasDefault = element.hasAttribute("default");

    if (kind) attributes.kind = kind;
    if (src) attributes.src = resolveMediaUrl(src, options?.baseUrl);
    if (srclang) attributes.srcLang = srclang;
    if (label) attributes.label = label;
    attributes.default = hasDefault;

    return attributes;
  };

  switch (tagName) {
    case "div": {
      if (isExternalGapTextPanel(element)) {
        return (
          <GapTextPanelSlot
            key={`gap-text-panel-${index}`}
            element={element}
            className={className}
          />
        );
      }

      // div 내부에 qti-inline-choice-interaction만 단독으로 있는 경우 클래스 추가
      const hasOnlyDropdownDiv = hasOnlyInlineChoiceInteraction();
      const divClassName = hasOnlyDropdownDiv
        ? `${className} has-block-inline-choice`.trim()
        : className;

      const groupedChildren = groupListItems(processedChildren);
      const vcq = collectVcqDomProps(element);
      const hasColTemplate = Boolean(
        (vcq.style as Record<string, unknown> | undefined)?.["--vcq-col-template"]
      );
      const overlayGrid = hasColTemplate && hasVcqOverlayChildren(element);
      const sharedCols = hasColTemplate && !overlayGrid;
      const gridClassName = overlayGrid
        ? `${divClassName} qti-ext-vcq-grid--overlay-grid`.trim()
        : sharedCols
          ? `${divClassName} qti-ext-vcq-grid--shared-cols`.trim()
          : divClassName;

      /* 정적 merged 셀: mathfield 자릿수를 열별 span으로 분리 배치.
         \inputblank 이 있으면 일반 셀과 같이 DisplayMarkup이 처리한다.
         원문 매크로를 renderLaTeX에 넘기면 명령어가 그대로 노출된다. */
      if (
        className.includes("qti-ext-vcq-cell--merged") &&
        !className.includes("qti-ext-vcq-cell--blank")
      ) {
        const mathfieldEl = Array.from(element.children).find((child) =>
          (child.getAttribute("class") ?? "").includes("qti-ext-mathfield")
        );
        if (mathfieldEl) {
          const rawLatex = (
            mathfieldEl.getAttribute("data-latex") ??
            mathfieldEl.textContent ??
            ""
          ).trim();
          if (extractResponseIds(rawLatex).length === 0) {
            const colSpanN = Number.parseInt(element.getAttribute("data-vcq-colspan") ?? "1", 10);
            const slots = alignMergedColumnContent(rawLatex, element, colSpanN);
            if (slots) {
              return (
                <div
                  key={`div-${index}`}
                  className={gridClassName}
                  style={vcq.style}
                  {...vcq.dataAttrs}
                >
                  {slots.map((slot) => (
                    <span
                      key={`merged-digit-${slot.column}`}
                      className="qti-ext-vcq-merged-answer-slot"
                      style={{ gridColumn: slot.column }}
                    >
                      {slot.token
                        ? renderLaTeX(slot.token, `digit-${index}-${slot.column}`, false, false)
                        : null}
                    </span>
                  ))}
                </div>
              );
            }

            if (rawLatex) {
              return (
                <div
                  key={`div-${index}`}
                  className={gridClassName}
                  style={vcq.style}
                  {...vcq.dataAttrs}
                >
                  <span
                    className="qti-ext-mathfield qti-ext-vcq-merged-fallback-content"
                    style={{ gridColumn: "1 / -1" }}
                  >
                    {renderLaTeX(rawLatex, `merged-latex-${index}`, false, false)}
                  </span>
                </div>
              );
            }
          }
        }
      }

      if (isVcqSyntheticOverlay(className)) {
        return (
          <VcqSyntheticBracket
            key={`div-${index}`}
            className={gridClassName}
            style={vcq.style}
            dataAttrs={vcq.dataAttrs}
            hasFollowingRow={readVcqBracketHasFollowingRow(element)}
          >
            {groupedChildren}
          </VcqSyntheticBracket>
        );
      }

      // 세로셈이 들어있는 단: 같은 단 내 세로셈들의 일반 행 높이를 통일한다.
      if (className.includes("qti-ext-column-group") && element.querySelector(".qti-ext-vcq-grid")) {
        return (
          <VcqColumnGroup
            key={`div-${index}`}
            className={gridClassName}
            style={vcq.style}
            dataAttrs={vcq.dataAttrs}
          >
            {groupedChildren}
          </VcqColumnGroup>
        );
      }

      return (
        <div
          key={`div-${index}`}
          className={gridClassName}
          style={vcq.style}
          {...vcq.dataAttrs}
          {...collectParagraphGroupDomProps(element)}
        >
          {groupedChildren}
        </div>
      );
    }
    case "span": {
      const vcq = collectVcqDomProps(element);

      if (className.includes("qti-ext-vcq-division-bar-track")) {
        return (
          <VcqDivisionBarTrack
            key={`span-${index}`}
            className={className}
            style={vcq.style}
            dataAttrs={vcq.dataAttrs}
          >
            {processedChildren}
          </VcqDivisionBarTrack>
        );
      }

      if (isVcqSyntheticOverlay(className)) {
        return (
          <VcqSyntheticBracket
            key={`span-${index}`}
            className={className}
            style={vcq.style}
            dataAttrs={vcq.dataAttrs}
            hasFollowingRow={readVcqBracketHasFollowingRow(element)}
          >
            {processedChildren}
          </VcqSyntheticBracket>
        );
      }

      return (
        <span
          key={`span-${index}`}
          className={className}
          style={vcq.style}
          {...vcq.dataAttrs}
          {...collectParagraphGroupDomProps(element)}
          data-qti-show-border={
            className.split(/\s+/).includes("qti-ext-table-blank")
              ? (element.getAttribute("data-qti-show-border") ?? undefined)
              : undefined
          }
        >
          {className.includes("qti-ext-blank-content") && !element.textContent?.trim()
            ? "\u00A0"
            : processedChildren}
        </span>
      );
    }
    case "p": {
      if (
        isEmptyRightBlankParagraph(element) &&
        element.nextElementSibling !== null &&
        isTextEntryOnlyParagraph(element.nextElementSibling)
      ) {
        return null;
      }

      const previousElement = element.previousElementSibling;
      const alignedClassName =
        previousElement !== null &&
        isEmptyRightBlankParagraph(previousElement) &&
        isTextEntryOnlyParagraph(element) &&
        !className.split(/\s+/).includes("qti-align-right")
          ? `${className} qti-align-right`.trim()
          : className;

      // p 태그 안에 p 태그가 들어가는 것을 방지
      // 부모가 p 태그이고 자식도 p 태그인 경우 span으로 감싸기
      if (parentTagName === "p") {
        return (
          <span key={`span-${index}`} className={alignedClassName}>
            {processedChildren}
          </span>
        );
      }

      // p 태그 내부에 qti-inline-choice-interaction만 단독으로 있는 경우 div로 변환
      const hasOnlyDropdown = hasOnlyInlineChoiceInteraction();

      if (hasOnlyDropdown) {
        return (
          <div key={`p-${index}`} className={`${alignedClassName} has-block-inline-choice`.trim()}>
            {processedChildren}
          </div>
        );
      }

      // qti-text-indent / indent-first(행잉) / outdent-first(첫줄 양수 ti) → 인라인 style
      const textIndent = parseTextIndent(alignedClassName);
      const finalPClassName = textIndent.className
        ? `${alignedClassName} ${textIndent.className}`.trim()
        : alignedClassName;

      const dataListStart = element.getAttribute("data-list-start");

      return (
        <p
          key={`p-${index}`}
          className={finalPClassName}
          style={{
            ...textIndent.style,
            ...(hasParagraphGroupText(element) ? { whiteSpace: "pre-wrap" } : {}),
          }}
          data-list-start={dataListStart ?? undefined}
          data-mqti-group-paragraph={hasParagraphGroupText(element) ? "" : undefined}
        >
          {hasParagraphGroupDomTextFlow(element) && (
            <span className="qti-ext-pg-flow" aria-hidden="true" />
          )}
          {processedChildren.length === 0 ? "\u00A0" : processedChildren}
        </p>
      );
    }
    case "b":
      return <b key={`b-${index}`}>{processedChildren}</b>;
    case "u":
      return <u key={`u-${index}`}>{processedChildren}</u>;
    case "i":
      return <i key={`i-${index}`}>{processedChildren}</i>;
    case "strong":
      return <strong key={`strong-${index}`}>{processedChildren}</strong>;
    case "em":
      return <em key={`em-${index}`}>{processedChildren}</em>;
    case "sup":
      return (
        <sup key={`sup-${index}`} className={className}>
          {processedChildren}
        </sup>
      );
    case "sub":
      return (
        <sub key={`sub-${index}`} className={className}>
          {processedChildren}
        </sub>
      );
    case "blockquote": {
      // 01-26 시연용 코드 추후 개선 필요
      // blockquote 내부의 모든 태그, 텍스트 제거
      const textContent = "";
      const parsedText = parseTextWithLaTeX(textContent, `blockquote-${index}`);
      return (
        <blockquote key={`blockquote-${index}`} className={className}>
          {parsedText}
        </blockquote>
      );
    }
    // 01-26 시연용 코드 추후 개선 필요
    // 이미지 class에 py-4 제거
    case "img": {
      const mediaAttrs = getMediaAttributes();
      const inlineHeight = getQtiInlineImageHeight(
        className,
        element.getAttribute("data-inline-image-height")
      );
      const imageClasses = className.split(/\s+/).filter(Boolean);
      const imgClassName =
        inlineHeight !== undefined
          ? imageClasses.filter((name) => name !== "qti-ext-image").join(" ")
          : [...new Set([...imageClasses, "qti-ext-image"])].join(" ");

      const imgStyle =
        inlineHeight === undefined
          ? buildImageStyle(mediaAttrs.width, mediaAttrs.height)
          : buildInlineImageStyle(inlineHeight);
      const srcWithToken = appendMediaToken(mediaAttrs.src, options.token);

      return (
        <img
          key={`img-${index}`}
          className={imgClassName}
          src={srcWithToken}
          alt={mediaAttrs.alt}
          style={Object.keys(imgStyle).length > 0 ? imgStyle : undefined}
        />
      );
    }
    case "video": {
      const mediaAttrs = getMediaAttributes();
      const videoSrcWithToken = appendMediaToken(mediaAttrs.src, options.token);
      return (
        // eslint-disable-next-line jsx-a11y/media-has-caption
        <video
          key={`video-${index}`}
          className={className}
          src={videoSrcWithToken}
          controls={mediaAttrs.controls ?? false}
          controlsList="nodownload"
        >
          {processedChildren}
        </video>
      );
    }
    case "audio": {
      const mediaAttrs = getMediaAttributes();
      const audioSrcWithToken = appendMediaToken(mediaAttrs.src, options.token);
      const title = mediaAttrs.alt ?? undefined;
      if (!audioSrcWithToken) return null;
      return (
        <AudioPlayer
          key={`audio-${index}`}
          src={audioSrcWithToken}
          title={title}
          theme={options.theme}
        />
      );
    }
    case "source": {
      const sourceAttrs = getSourceAttributes();
      return (
        <source
          key={`source-${index}`}
          className={className}
          src={sourceAttrs.src}
          type={sourceAttrs.type}
          srcSet={sourceAttrs.srcSet}
          media={sourceAttrs.media}
        />
      );
    }
    case "track": {
      const trackAttrs = getTrackAttributes();
      return (
        <track
          key={`track-${index}`}
          className={className}
          kind={trackAttrs.kind as string | undefined}
          src={trackAttrs.src as string | undefined}
          srcLang={trackAttrs.srcLang as string | undefined}
          label={trackAttrs.label as string | undefined}
          default={trackAttrs.default as boolean}
        />
      );
    }
    case "svg":
      return (
        <svg
          key={`svg-${index}`}
          className={className || undefined}
          viewBox={element.getAttribute("viewBox") ?? undefined}
          width={element.getAttribute("width") ?? undefined}
          height={element.getAttribute("height") ?? undefined}
          preserveAspectRatio={element.getAttribute("preserveAspectRatio") ?? undefined}
          aria-hidden={element.getAttribute("aria-hidden") === "true" ? true : undefined}
        >
          {processedChildren}
        </svg>
      );
    case "path": {
      const linecap = element.getAttribute("stroke-linecap");
      const strokeLinecap =
        linecap === "butt" || linecap === "round" || linecap === "square" || linecap === "inherit"
          ? linecap
          : undefined;
      return (
        <path
          key={`path-${index}`}
          d={element.getAttribute("d") ?? undefined}
          fill={element.getAttribute("fill") ?? undefined}
          stroke={element.getAttribute("stroke") ?? undefined}
          strokeWidth={element.getAttribute("stroke-width") ?? undefined}
          strokeLinecap={strokeLinecap}
        />
      );
    }
    case "figure":
      return (
        <figure key={`figure-${index}`} className={className}>
          {processedChildren}
        </figure>
      );
    case "figcaption":
      return (
        <figcaption key={`figcaption-${index}`} className={className}>
          {processedChildren}
        </figcaption>
      );
    default:
      // 알 수 없는 태그는 span으로 렌더링 (p 대신 - 중첩 방지)
      return (
        <span key={`span-${index}`} className={className}>
          {processedChildren}
        </span>
      );
  }
};
