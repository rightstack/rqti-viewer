import React from "react";
import { getListMarkerLayout } from "../constants/listMarkerPolicy";
import { getListCounterStyle, isOrderedListStyle } from "../constants/listStyles";
import { AlphabetListMarker } from "../shared/AlphabetListMarker";
import { INDENT_UNIT_EM, parseTextIndent } from "../themes/utils";

const LIST_STYLE_TYPE_RE = /qti-list-style-type-([a-z-]+)/;
const ALIGN_CLASS_RE = /^qti-align-(left|center|right|justify)$/;
const TEXT_INDENT_RE = /qti-text-indent-(\d+)/;
const TEXT_INDENT_BLOCK_RE = /qti-text-indent-(?!first-)(\d+)/g;

export function extractListStyleType(className: string): string | null {
  if (!className) return null;
  const match = className.match(LIST_STYLE_TYPE_RE);
  return match?.[1] ?? null;
}

export function extractIndentLevel(className: string): number {
  const match = className.match(TEXT_INDENT_RE);
  if (!match) return 0;
  return parseInt(match[1], 10);
}

export function isOrderedListType(type: string): boolean {
  return isOrderedListStyle(type);
}

/* ── internal types ── */

interface LiNode {
  element: React.ReactElement;
  subLists: React.ReactElement[];
}

interface StackFrame {
  indent: number;
  items: LiNode[];
  listStyleType: string;
}

/* ── helpers ── */

function getFrameLayout(frame: StackFrame) {
  let ordinal = 0;
  let last = 1;
  for (const { element } of frame.items) {
    const start = Number((element.props as Record<string, unknown>)["data-list-start"]);
    ordinal = Number.isInteger(start) && start > 0 ? start : ordinal + 1;
    last = Math.max(last, ordinal);
  }
  return getListMarkerLayout(frame.listStyleType, last);
}

function buildList(
  frame: StackFrame,
  keyBase: number,
  listSeq: number,
  marginLeft?: string
): React.ReactElement {
  const tag = isOrderedListType(frame.listStyleType) ? "ol" : "ul";

  const buildListItemContent = (itemProps: {
    children?: React.ReactNode;
    className?: string;
    "data-mqti-group-paragraph"?: string;
  }): React.ReactNode => {
    const className = itemProps.className ?? "";
    const style = parseTextIndent(className).style;
    // 문단 변환에서 계산한 여백을 제거하고, 목록 자체에서 중첩 간격을 적용한다.
    const blockIndent = sumBlockIndentLevel(className) * INDENT_UNIT_EM;

    if (typeof style.marginLeft === "string" && style.marginLeft.endsWith("em")) {
      const parsedMarginLeft = parseFloat(style.marginLeft);
      const contentMarginLeft = parsedMarginLeft - blockIndent;

      if (contentMarginLeft === 0) {
        delete style.marginLeft;
      } else {
        style.marginLeft = `${contentMarginLeft}em`;
      }
    }

    if (itemProps["data-mqti-group-paragraph"] !== undefined) {
      // 묶음의 문단 경계·실제 LF를 목록 변환 후에도 측정할 수 있도록 보존한다.
      return React.createElement(
        "p",
        {
          className:
            className.replace(/\bqti-list-style-type-[a-z-]+|\bqti-text-indent-\d+\b/g, "").trim() ||
            undefined,
          style: { ...style, marginTop: 0, marginBottom: 0, whiteSpace: "pre-wrap" },
        },
        itemProps.children
      );
    }

    // 문단 정렬은 항목 텍스트에만 두고, 중첩 목록에는 넘기지 않는다.
    const alignmentClass = className
      .split(/\s+/)
      .filter((token) => ALIGN_CLASS_RE.test(token))
      .join(" ");
    if (!alignmentClass && Object.keys(style).length === 0) {
      return itemProps.children;
    }

    return React.createElement(
      "div",
      { className: alignmentClass || undefined, style },
      itemProps.children
    );
  };

  const { alphabet } = getFrameLayout(frame);
  const listItems = frame.items.map((li) => {
    const elKey = li.element.key ?? "";
    const itemProps = li.element.props as {
      children?: React.ReactNode;
      className?: string;
      [key: string]: unknown;
    };
    const content = buildListItemContent(itemProps);

    const rawStart = itemProps["data-list-start"];
    const listStart = rawStart === null || rawStart === undefined ? undefined : Number(rawStart);
    const value =
      tag === "ol" && listStart !== undefined && Number.isInteger(listStart) && listStart > 0
        ? listStart
        : undefined;

    const marker = alphabet
      ? React.createElement(AlphabetListMarker, {
          listStyleType: frame.listStyleType,
          counterStyle: getListCounterStyle(frame.listStyleType),
        })
      : null;
    return React.createElement(
      "li",
      { key: `li-${elKey}`, value },
      marker,
      content,
      ...li.subLists
    );
  });

  const style: React.CSSProperties = {
    listStyleType: getListCounterStyle(frame.listStyleType),
    ...(marginLeft ? { marginLeft } : {}),
  };

  return React.createElement(
    tag,
    {
      key: `${tag}-${keyBase}-${listSeq}`,
      className: `qti-list-style-type-${frame.listStyleType}${alphabet ? " qti-list--alphabet" : ""}`,
      style,
    },
    ...listItems
  );
}

function sumBlockIndentLevel(className: string): number {
  let acc = 0;
  for (const match of className.matchAll(TEXT_INDENT_BLOCK_RE)) {
    const token = match[1];
    if (token) acc += parseInt(token, 10);
  }
  return acc;
}

/**
 * 연속된 리스트 아이템들을 indent level 기반으로
 * 중첩 ol/ul 구조로 변환한다.
 */
function nestGroup(items: React.ReactElement[], keyBase: number): React.ReactElement[] {
  const result: React.ReactElement[] = [];
  const stack: StackFrame[] = [];
  let listKeySeq = 0;

  const closeFrame = () => {
    const frame = stack.pop()!;
    const parent = stack[stack.length - 1];
    const indentDiff = frame.indent - (parent?.indent ?? 0);
    const indentUnit = getFrameLayout(frame).indentEm;
    const marginLeft = indentDiff > 0 ? `${indentDiff * indentUnit}em` : undefined;
    const list = buildList(frame, keyBase, ++listKeySeq, marginLeft);

    if (parent) {
      parent.items[parent.items.length - 1].subLists.push(list);
    } else {
      result.push(list);
    }
  };

  for (const item of items) {
    const props = item.props as Record<string, unknown>;
    const className = (props.className as string) || "";
    const indent = extractIndentLevel(className);
    const listStyleType = extractListStyleType(className)!;

    // At the same depth, a different marker begins a separate sibling list.
    while (stack.length > 0) {
      const current = stack[stack.length - 1];
      if (
        current.indent < indent ||
        (current.indent === indent && current.listStyleType === listStyleType)
      ) {
        break;
      }
      closeFrame();
    }

    const listItem: LiNode = { element: item, subLists: [] };
    if (stack.length === 0 || stack[stack.length - 1].indent < indent) {
      stack.push({ indent, items: [listItem], listStyleType });
    } else {
      stack[stack.length - 1].items.push(listItem);
    }
  }

  while (stack.length > 0) closeFrame();

  return result;
}

const LIST_ITEM_HOSTS = new Set(["p", "div"]);

function isListItemHost(child: React.ReactElement, className: string): boolean {
  if (!LIST_ITEM_HOSTS.has(child.type as string) || extractListStyleType(className) === null) {
    return false;
  }

  // 표 구조 래퍼도 선택지 라벨 표시를 위해 qti-list-style-type-*를 쓴다.
  // 목록으로 바꾸면 qti-ext-grid 클래스와 레이아웃이 사라진다.
  const isGridWrapper = className
    .split(/\s+/)
    .some((token) => token === "qti-ext-grid" || /^qti-ext-grid-\d+$/.test(token));

  return !isGridWrapper;
}

/**
 * processedChildren 배열을 순회하며 qti-list-style-type-* 항목을
 * indent level 기반으로 그룹핑하여 중첩 <ol>/<ul> > <li> 구조로 변환한다.
 *
 * 그룹핑 규칙:
 * - qti-list-style-type-* 가 있는 p/div만 리스트 아이템
 * - qti-ext-grid 래퍼는 리스트 아이템에서 제외
 * - 그 외 → 리스트 아이템 아님 (그룹 종료)
 * - 연속된 리스트 아이템은 qti-text-indent-N 기반으로 중첩 처리
 */
export function groupListItems(
  children: Array<React.ReactElement | string>
): Array<React.ReactElement | string> {
  const result: Array<React.ReactElement | string> = [];
  let currentGroup: React.ReactElement[] = [];
  let groupKeyBase = 0;

  const flushGroup = () => {
    if (currentGroup.length === 0) return;
    result.push(...nestGroup(currentGroup, groupKeyBase));
    currentGroup = [];
  };

  for (let i = 0; i < children.length; i++) {
    const child = children[i];

    if (typeof child === "string" || !React.isValidElement(child)) {
      flushGroup();
      result.push(child);
      continue;
    }

    const props = child.props as Record<string, unknown>;
    const className = (props.className as string) || "";

    if (!isListItemHost(child, className)) {
      flushGroup();
      result.push(child);
      continue;
    }

    if (currentGroup.length === 0) {
      groupKeyBase = i;
    }

    currentGroup.push(child);
  }

  flushGroup();
  return result;
}
