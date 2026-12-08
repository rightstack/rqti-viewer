import React from "react";
import { getNodeKey } from "../utils/getNodeKey";
import { AudioPlayer } from "../components/AudioPlayer";
import type { QTIParserOptions } from "../types";
import { parseTextIndent } from "../themes/utils";
import { resolveMediaUrl } from "../utils/urlUtils";
import { buildImageStyle, buildInlineImageStyle, getQtiInlineImageHeight } from "./imageUtils";
import { getParagraphGroupColumnStyle } from "../paragraph-group/paragraphGroupColumnStyle";
import {
  collectParagraphGroupDomProps,
  hasParagraphGroupDomTextFlow,
  hasParagraphGroupText,
} from "../paragraph-group/paragraphGroupDom";
import { parseHTMLElement } from "./parseHtmlElement";
import { parseTextWithLaTeX, renderLaTeX } from "./parseLatexToReact";

function parseCssString(css: string): React.CSSProperties {
  const style: Record<string, string> = {};
  for (const decl of css.split(";")) {
    const colonIdx = decl.indexOf(":");
    if (colonIdx < 0) continue;
    const prop = decl.slice(0, colonIdx).trim();
    const value = decl.slice(colonIdx + 1).trim();
    if (!prop || !value) continue;
    const camel = prop.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());
    style[camel] = value;
  }
  return style;
}

const VOID_ELEMENTS = new Set<string>([
  "area",
  "base",
  "br",
  "col",
  "embed",
  "hr",
  "img",
  "input",
  "link",
  "meta",
  "param",
  "source",
  "track",
  "wbr",
]);

// parseHTMLElement와 동일 정책: 텍스트 노드 공백 보존 (null/undefined만 제외)
function isIgnorableText(node: ChildNode) {
  return (
    node.nodeType === Node.TEXT_NODE &&
    (node.textContent === null || node.textContent === undefined)
  );
}

// function hasMediaDescendants(el: Element): boolean {
//   return el.querySelector("img, audio, video") !== null;
// }

export function renderQtiNode(node: ChildNode, options?: QTIParserOptions): React.ReactNode {
  if (node.nodeType === Node.TEXT_NODE) {
    const text = node.textContent;
    if (text === null || text === undefined) return null;
    // LaTeX 수식 파싱 (인라인 $...$ 및 블록 $$...$$ 지원)
    const parsed = parseTextWithLaTeX(text, getNodeKey(node));
    return parsed.length === 1 && typeof parsed[0] === "string" ? parsed[0] : parsed;
  }

  if (node.nodeType === Node.ELEMENT_NODE) {
    const el = node as Element;

    const tagNameRaw = el.tagName.toLowerCase();
    const tagName = tagNameRaw.startsWith("qti-") ? "div" : tagNameRaw;

    const className = el.getAttribute("class") ?? "";
    const stableKey = getNodeKey(el);
    if (tagName === "table" && className.split(/\s+/).includes("qti-ext-table")) {
      return parseHTMLElement(el, options ?? {}, 0);
    }
    const isMathField = className.includes("qti-ext-mathfield");

    // qti-ext-mathfield는 저장된 LaTeX를 식별하는 XML 마커로만 사용한다.
    if (isMathField) {
      const rawLatex = el.textContent ?? "";
      if (!rawLatex) return null;
      return renderLaTeX(rawLatex, `mathfield-${stableKey}`, false, false);
    }

    // img: SVG는 token 없이 그대로, 그 외는 resolveMediaUrl + token
    if (tagName === "img") {
      const src = el.getAttribute("src");
      const alt = el.getAttribute("alt");
      const width = el.getAttribute("width");
      const height = el.getAttribute("height");
      const isSvg =
        typeof src === "string" &&
        (src.startsWith("data:image/svg+xml") || /\.svg(\?|#|$)/i.test(src));
      const resolvedSrc = resolveMediaUrl(src, options?.baseUrl);
      const finalSrc = isSvg
        ? (src ?? undefined)
        : resolvedSrc
          ? `${resolvedSrc}?t=${options?.token ?? ""}`
          : undefined;
      const inlineHeight = getQtiInlineImageHeight(
        className,
        el.getAttribute("data-inline-image-height")
      );
      const imageClasses = className.split(/\s+/).filter(Boolean);
      const imgClassName =
        inlineHeight !== undefined
          ? imageClasses.filter((name) => name !== "qti-ext-image").join(" ")
          : [...new Set([...imageClasses, "qti-ext-image"])].join(" ");

      const imgStyle =
        inlineHeight === undefined
          ? buildImageStyle(width ?? undefined, height ?? undefined)
          : buildInlineImageStyle(inlineHeight);

      return (
        <img
          key={stableKey}
          className={imgClassName}
          src={finalSrc}
          alt={alt ?? undefined}
          style={Object.keys(imgStyle).length > 0 ? imgStyle : undefined}
        />
      );
    }

    // audio: parseHtmlElement와 동일하게 token 추가, AudioPlayer 사용
    if (tagName === "audio") {
      const src = el.getAttribute("src");
      const alt = el.getAttribute("alt");
      const resolvedSrc = resolveMediaUrl(src, options?.baseUrl);
      const srcWithToken = resolvedSrc ? `${resolvedSrc}?t=${options?.token ?? ""}` : undefined;
      if (!srcWithToken) return null;
      return (
        <AudioPlayer
          key={stableKey}
          src={srcWithToken}
          title={alt ?? undefined}
          theme={options?.theme}
        />
      );
    }

    // video: parseHtmlElement와 동일하게 token 추가
    if (tagName === "video") {
      const src = el.getAttribute("src");
      const resolvedSrc = resolveMediaUrl(src, options?.baseUrl);
      const srcWithToken = resolvedSrc ? `${resolvedSrc}?t=${options?.token ?? ""}` : undefined;
      const hasControls = el.hasAttribute("controls");
      const childNodes = Array.from(el.childNodes).filter((child) => !isIgnorableText(child));
      const children = childNodes.map((child) => (
        <React.Fragment key={getNodeKey(child)}>{renderQtiNode(child, options)}</React.Fragment>
      ));
      return (
        <video
          key={stableKey}
          className={className ? `${className} qti-ext-video` : "qti-ext-video"}
          src={srcWithToken}
          controls={hasControls}
          controlsList="nodownload"
        >
          {children}
          <track kind="captions" />
        </video>
      );
    }

    // 그 외 요소: 속성 복사 후 재귀
    const props: Record<string, unknown> = { key: stableKey };
    if (className) props.className = className;
    // const hasMedia = hasMediaDescendants(el);
    for (const attr of Array.from(el.attributes)) {
      if (attr.name.startsWith("data-mqti-group-")) continue;
      if (attr.name === "class") continue;
      if (attr.name === "style") {
        props.style = parseCssString(attr.value);
        continue;
      }
      props[attr.name] = attr.value;
      if (attr.name === "identifier") {
        props.className = [props.className, "rqti:w-full rqti:min-w-0"].filter(Boolean).join(" ");
      }
    }

    if (tagName === "p") {
      // 선지·선잇기 문단에도 발문과 동일한 들여쓰기 변환을 적용한다.
      const { style } = parseTextIndent(className);
      if (Object.keys(style).length > 0) {
        props.style = { ...(props.style as React.CSSProperties | undefined), ...style };
      }
      if (hasParagraphGroupText(el))
        props.style = { ...(props.style as React.CSSProperties), whiteSpace: "pre-wrap" };
    }
    Object.assign(props, collectParagraphGroupDomProps(el));
    const columnStyle = getParagraphGroupColumnStyle(el);
    if (columnStyle) props.style = { ...(props.style as React.CSSProperties), ...columnStyle };

    const childNodes = Array.from(el.childNodes).filter((child) => !isIgnorableText(child));

    if (VOID_ELEMENTS.has(tagName)) {
      return React.createElement(tagName, props);
    }

    const childEls = childNodes.map((child) => (
      <React.Fragment key={getNodeKey(child)}>{renderQtiNode(child, options)}</React.Fragment>
    ));

    const renderedChildren =
      className.includes("qti-ext-blank-content") && !el.textContent?.trim() ? "\u00A0" : childEls;

    return React.createElement(
      tagName,
      props,
      tagName === "p" && hasParagraphGroupDomTextFlow(el) ? (
        <>
          <span className="qti-ext-pg-flow" aria-hidden="true" />
          {renderedChildren}
        </>
      ) : (
        renderedChildren
      )
    );
  }

  return null;
}
