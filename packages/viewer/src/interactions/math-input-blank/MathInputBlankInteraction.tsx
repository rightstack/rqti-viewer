import {
  type ReactNode,
  type RefObject,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import clsx from "clsx";
import { Pencil } from "lucide-react";
import { MathKeyboard } from "../../math-keyboard";
import { renderLaTeX } from "../../parser/parseLatexToReact";
import { isVcqFlowMerge } from "../../parser/vcqDomProps";
import type { QTIParserOptions, ResponseValue, ResponseValueMap } from "../../types";
import { isMathLatexAnswer, resolveMathKeyboardLevel } from "../../utils";
import { FormulaSlotInput, FormulaSlotLatexDisplay } from "./FormulaSlotInput";
import { MathBlankFormula } from "./MathBlankFormula";
import { MergedBlankSlot } from "./MergedBlankSlot";
import {
  MATH_BLANK_DISPLAY_SCALE,
  type SlotContentEm,
  VCQ_COLUMN_WIDTH_SCALE,
  VCQ_FORMULA_SLOT_SCALE,
  buildMathBlankInstanceId,
  hasFormulaContext,
} from "./mathBlankLatex";
import {
  type BlankVariant,
  type DisplayBlankLabel,
  type MathBlankSegment,
  extractInputWidthCh,
  extractResponseIds,
  findMarkupDiv,
  getBlankVariantClass,
  getInputBlankStateClass,
  getResponseRawString,
  getResponseString,
  buildMathBlankAnswerSource,
  isMathInputBlankDisplay,
  isMathResponseId,
  parseMathBlankSegments,
  readDisplayBlankLabels,
} from "./utils";
import {
  isVcqBlankCell,
  isVcqCarryCell,
  isVcqNarrowCell,
  readMathBlankAlignClass,
  readMergedColSpan,
} from "./vcqMergedAlign";

type BlankOptions = Omit<QTIParserOptions, "onResponseChange" | "responses"> & {
  onResponseChange?: (identifier: string, value: ResponseValue) => void;
  responses?: ResponseValueMap;
};

function needsMathRender(id: string | undefined, text: string, isMathContext = false): boolean {
  return isMathLatexAnswer(text) || isMathResponseId(id ?? "") || isMathContext;
}

function renderLabelContent(
  text: string,
  key: string,
  id?: string,
  isMathContext = false
): ReactNode {
  if (needsMathRender(id, text, isMathContext)) {
    return renderLaTeX(text, key, false);
  }
  return text;
}

function renderCellText(
  text: string,
  key: string,
  id?: string,
  isMathContext = false
): ReactNode {
  if (!text) return null;
  const content = renderLabelContent(text, key, id, isMathContext);
  if (typeof content === "string") {
    return <span className="qti-ext-mathfield">{content}</span>;
  }
  return content;
}

interface MathInputBlankViewProps {
  latex: string;
  options: BlankOptions;
  index: number;
  contextElement: Element;
  markup: Element | null;
  displayOnly: boolean;
  displayLabels?: DisplayBlankLabel[];
  responseId?: string;
}

interface MathInputBlankInteractionProps {
  element: Element;
  options: BlankOptions;
  index: number;
}

function recomputeVcqColumnWidth(grid: HTMLElement, column: number) {
  const cells = grid.querySelectorAll<HTMLElement>(`[data-vcq-intrinsic-column="${column}"]`);
  const width = Array.from(cells).reduce(
    (max, cell) => Math.max(max, Number.parseFloat(cell.dataset.vcqIntrinsicWidth ?? "0")),
    0
  );
  const property = `--vcq-col-${column}-content`;
  if (width > 0) grid.style.setProperty(property, `${width}px`);
  else grid.style.removeProperty(property);
}

function recomputeAllVcqColumnWidths(grid: HTMLElement) {
  const columns = new Set<number>();
  grid.querySelectorAll<HTMLElement>("[data-vcq-intrinsic-column]").forEach((cell) => {
    const column = Number.parseInt(cell.dataset.vcqIntrinsicColumn ?? "", 10);
    if (Number.isFinite(column)) columns.add(column);
  });
  columns.forEach((column) => recomputeVcqColumnWidth(grid, column));
}

function vcqCellColumn(cell: HTMLElement): number {
  const row = cell.parentElement;
  if (!row) return 1;
  let column = 1;
  for (const sibling of Array.from(row.children)) {
    if (sibling === cell) break;
    if (!sibling.classList.contains("qti-ext-vcq-cell")) continue;
    const span = Number.parseInt(sibling.getAttribute("data-vcq-colspan") ?? "1", 10);
    column += Number.isFinite(span) && span >= 2 ? span : 1;
  }
  return column;
}

function cellContentWidth(cell: HTMLElement, content: HTMLElement): number {
  const style = getComputedStyle(cell);
  const padding =
    (Number.parseFloat(style.paddingLeft) || 0) + (Number.parseFloat(style.paddingRight) || 0);
  const math = content.querySelector<HTMLElement>("mjx-math");
  if (math) {
    const box = math.getBoundingClientRect();
    let left = box.left;
    let right = box.right;
    content
      .querySelectorAll<HTMLElement>(".qti-ext-mjx-blank-slot, .qti-ext-input-blank")
      .forEach((slot) => {
        const rect = slot.getBoundingClientRect();
        left = Math.min(left, rect.left);
        right = Math.max(right, rect.right);
      });
    return Math.ceil(Math.max(0, right - left) + padding);
  }
  return Math.ceil((content.scrollWidth || content.getBoundingClientRect().width) + padding);
}

/** 빈칸이 없는 일반 셀의 수식도 같은 열 폭에 넣는다. 빈칸만 재면 짧은 빈칸 폭으로 열이 줄고 수식이 칸 밖으로 넘친다. */
function syncPlainMathColumnWidths(grid: HTMLElement): boolean {
  let changed = false;
  grid
    .querySelectorAll<HTMLElement>(
      ".qti-ext-vcq-cell:not(.qti-ext-vcq-cell--blank, .qti-ext-vcq-cell--merged)"
    )
    .forEach((cell) => {
      const math = cell.querySelector<HTMLElement>(":scope > .qti-ext-mathfield");
      if (!math) return;
      const width = cellContentWidth(cell, math);
      if (width <= 0) return;
      const column = String(vcqCellColumn(cell));
      if (
        cell.dataset.vcqIntrinsicWidth === String(width) &&
        cell.dataset.vcqIntrinsicColumn === column
      ) {
        return;
      }
      cell.dataset.vcqIntrinsicColumn = column;
      cell.dataset.vcqIntrinsicWidth = String(width);
      changed = true;
    });
  return changed;
}

type PlainMathWatch = { count: number; measure: () => void; stop: () => void };

const plainMathWatches = new WeakMap<HTMLElement, PlainMathWatch>();

function retainPlainMathColumnWatch(grid: HTMLElement): () => void {
  let watch = plainMathWatches.get(grid);
  if (!watch) {
    const resizeObserver = new ResizeObserver(() => watch?.measure());
    const mutationObserver = new MutationObserver(() => {
      attach();
      watch?.measure();
    });
    const attach = () => {
      grid
        .querySelectorAll<HTMLElement>(
          ".qti-ext-vcq-cell:not(.qti-ext-vcq-cell--blank, .qti-ext-vcq-cell--merged) > .qti-ext-mathfield"
        )
        .forEach((math) => resizeObserver.observe(math));
    };
    const measure = () => {
      if (!syncPlainMathColumnWidths(grid)) return;
      recomputeAllVcqColumnWidths(grid);
    };
    mutationObserver.observe(grid, { childList: true, subtree: true, characterData: true });
    attach();
    watch = {
      count: 0,
      measure,
      stop: () => {
        resizeObserver.disconnect();
        mutationObserver.disconnect();
        plainMathWatches.delete(grid);
      },
    };
    plainMathWatches.set(grid, watch);
    measure();
  }
  watch.count += 1;
  watch.measure();
  return () => {
    const current = plainMathWatches.get(grid);
    if (!current) return;
    current.count -= 1;
    if (current.count <= 0) current.stop();
  };
}

function useVcqIntrinsicColumn(
  ref: RefObject<HTMLSpanElement | null>,
  enabled: boolean,
  contentVersion: string
) {
  useLayoutEffect(() => {
    if (!enabled) return;
    const root = ref.current;
    const cell = root?.closest<HTMLElement>(".qti-ext-vcq-cell");
    const row = cell?.parentElement;
    const grid = row?.closest<HTMLElement>(".qti-ext-vcq-grid");
    if (!root || !cell || !row || !grid) return;

    const column = vcqCellColumn(cell);
    const releasePlainMathWatch = retainPlainMathColumnWatch(grid);

    const narrowCell =
      cell.classList.contains("qti-ext-vcq-col--narrow") ||
      cell.hasAttribute("data-vcq-width-unit");
    let active = true;
    const measure = (allowShrink = !cell.contains(document.activeElement)) => {
      if (!active) return;
      const flowed = root.querySelector<HTMLElement>(
        ".qti-ext-math-blank-inline--vcq-standalone, .qti-ext-math-blank-formula"
      );
      const text = narrowCell
        ? root.querySelector<HTMLElement>(".qti-ext-mathfield, .qti-ext-input-blank__label")
        : null;
      const content = flowed ?? text ?? (narrowCell ? null : root);
      if (!content) return;
      const width = cellContentWidth(cell, content);
      if (width <= 0) return;
      const prev = Number.parseFloat(cell.dataset.vcqIntrinsicWidth ?? "0") || 0;
      const next = allowShrink ? width : Math.max(prev, width);
      if (cell.dataset.vcqIntrinsicWidth === String(next)) return;
      cell.dataset.vcqIntrinsicColumn = String(column);
      cell.dataset.vcqIntrinsicWidth = String(next);
      recomputeVcqColumnWidth(grid, column);
    };

    const onFocusOut = (event: FocusEvent) => {
      const from = event.target;
      if (!(from instanceof Node) || !cell.contains(from)) return;
      if (cell.contains(event.relatedTarget as Node)) return;
      window.requestAnimationFrame(() => measure(true));
    };

    // 포커스가 남아 있어도 글자를 지우면 열 너비를 바로 줄인다.
    // 같은 열을 쓰는 병합셀이 블러 전까지 넓게 남지 않게 한다.
    const resizeObserver = new ResizeObserver(() => measure(true));
    resizeObserver.observe(
      root.querySelector<HTMLElement>(
        ".qti-ext-math-blank-inline--vcq-standalone, .qti-ext-math-blank-formula, .qti-ext-mathfield, .qti-ext-input-blank__label"
      ) ?? root
    );
    document.addEventListener("focusout", onFocusOut, true);
    document.fonts?.ready.then(() => measure(true)).catch(() => undefined);
    measure(true);

    return () => {
      active = false;
      resizeObserver.disconnect();
      document.removeEventListener("focusout", onFocusOut, true);
      releasePlainMathWatch();
      delete cell.dataset.vcqIntrinsicColumn;
      delete cell.dataset.vcqIntrinsicWidth;
      recomputeVcqColumnWidth(grid, column);
    };
  }, [contentVersion, enabled, ref]);
}


function buildLabelMap(ids: string[], displayLabels: DisplayBlankLabel[]): Map<string, string> {
  const byId = new Map<string, string>();
  const ordered: string[] = [];

  for (const label of displayLabels) {
    if (label.id) byId.set(label.id, label.text);
    else ordered.push(label.text);
  }

  const result = new Map<string, string>();
  let orderIdx = 0;

  for (const id of ids) {
    const fromId = byId.get(id);
    if (fromId !== undefined) {
      result.set(id, fromId);
      continue;
    }
    if (orderIdx < ordered.length) {
      result.set(id, ordered[orderIdx++]);
    }
  }
  return result;
}

/** 화면 getter가 읽는 칸 원문. 객체 식별이 아니라 이 문자열이 바뀔 때만 로컬을 맞춘다. */
function externalBlankSignature(
  ids: readonly string[],
  source: Record<string, unknown> | undefined
): string {
  return ids
    .map((id) => {
      const raw = getResponseRawString(source, id);
      return `${id.length}:${id}:${raw.length}:${raw}`;
    })
    .join("\n");
}

function MathInputBlankView({
  latex,
  options,
  index,
  contextElement,
  markup,
  displayOnly,
  displayLabels = [],
  responseId,
}: MathInputBlankViewProps) {
  const rootRef = useRef<HTMLSpanElement>(null);
  const reactId = useId();
  const instanceId = buildMathBlankInstanceId({
    index,
    itemKey: options.itemKey,
    answerKeyPreview: options.answerKeyPreview === true,
    uid: reactId,
    responseId,
  });
  const segments = useMemo(() => parseMathBlankSegments(latex), [latex]);
  const fallbackWidthCh = extractInputWidthCh(
    markup?.getAttribute("class") ?? "",
    contextElement.getAttribute("class") ?? ""
  );
  const mergedColSpan = readMergedColSpan(contextElement);
  const alignClass = readMathBlankAlignClass(contextElement, markup);
  const formulaContext = hasFormulaContext(latex);
  const inVcqBlankCell = isVcqBlankCell(contextElement);
  const inVcqNarrowCell = isVcqNarrowCell(contextElement);
  const vcqCell = contextElement.closest(".qti-ext-vcq-cell");
  // carry 단독 칸은 열 폭을 키우지 않는다. 병합된 식(flow)은 열 분배가 아니라 한 덩어리라 같은 정렬 경로를 쓴다.
  const mergedFormula = formulaContext && mergedColSpan >= 2 && isVcqFlowMerge(contextElement);
  const canUseVcqTypedFlow =
    inVcqBlankCell &&
    !inVcqNarrowCell &&
    !vcqCell?.hasAttribute("data-vcq-width-unit") &&
    (!isVcqCarryCell(contextElement) || mergedFormula);
  const useVcqContentFlow = canUseVcqTypedFlow && mergedColSpan < 2;
  const useVcqFormulaFlow = formulaContext && canUseVcqTypedFlow;
  const useVcqStandaloneFlow = !formulaContext && useVcqContentFlow;
  const measureNarrowContent = inVcqBlankCell && inVcqNarrowCell && mergedColSpan < 2;
  useVcqIntrinsicColumn(rootRef, useVcqContentFlow || measureNarrowContent, String(options.mode));
  const inNarrowRow = Boolean(contextElement.closest(".qti-ext-vcq-row--narrow"));
  const inVcqCell = inVcqBlankCell || mergedColSpan >= 2;
  const fillDisplaySlot = inNarrowRow || inVcqCell;
  const blankWidthMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const seg of segments) {
      if (seg.kind === "blank") {
        const w = seg.widthCh ?? fallbackWidthCh;
        if (w !== undefined && w > 0) map.set(seg.id, w);
      }
    }
    return map;
  }, [segments, fallbackWidthCh]);

  const isPreview = options.mode === "preview";
  const isThumbnail = options.mode === "thumbnail";
  const isReadOnly =
    displayOnly ||
    isPreview ||
    isThumbnail ||
    (options.mode as string | undefined) === "paper";
  const isMathContext = isMathResponseId(responseId ?? "") || inVcqBlankCell || mergedColSpan >= 2;
  const mathKeyboardLevel = resolveMathKeyboardLevel(contextElement);

  const externalAnswers = useMemo(
    () =>
      buildMathBlankAnswerSource(
        isPreview,
        options.isSubmit,
        options.correctAnswers as Record<string, unknown>,
        options.responses as Record<string, unknown>,
        responseId,
        latex
      ),
    [isPreview, latex, options.correctAnswers, options.isSubmit, options.responses, responseId]
  );

  const blankIds = useMemo(() => extractResponseIds(latex), [latex]);
  // 세션 응답 prop은 타이핑 중에 그대로다. prop을 칸 value에 직접 묶으면 글자가 지워진다.
  // 외부 칸 원문이 지난번과 다를 때만 로컬을 맞춘다. 빈 문자열과 다르다고 매 렌더 덮어쓰지 않는다.
  const externalAnswerSig = externalBlankSignature(blankIds, externalAnswers);
  const [answerSource, setAnswerSource] = useState(externalAnswers);
  const [seenExternalAnswerSig, setSeenExternalAnswerSig] = useState(externalAnswerSig);
  if (externalAnswerSig !== seenExternalAnswerSig) {
    setSeenExternalAnswerSig(externalAnswerSig);
    setAnswerSource(externalAnswers);
  }

  const labelMap = useMemo(
    () => (displayOnly ? buildLabelMap(blankIds, displayLabels) : new Map<string, string>()),
    [blankIds, displayLabels, displayOnly]
  );

  const measureSlots = formulaContext && isReadOnly;
  const holdUntilMeasured = isReadOnly && formulaContext;
  const [slotContentEm, setSlotContentEm] = useState<
    Record<string, { value: string; em: SlotContentEm }>
  >({});

  const handleSlotContentEm = (id: string, value: string, em: SlotContentEm) => {
    setSlotContentEm((prev) => {
      const prevSlot = prev[id];
      if (prevSlot?.value === value) return prev;
      if (!value && prevSlot === undefined) return prev;
      if (
        prevSlot &&
        Math.abs(prevSlot.em.widthEm - em.widthEm) < 0.01 &&
        Math.abs(prevSlot.em.heightEm - em.heightEm) < 0.01
      ) {
        return { ...prev, [id]: { value, em: prevSlot.em } };
      }
      return { ...prev, [id]: { value, em } };
    });
  };

  const slotRuleEm = useMemo(() => {
    const next: Record<string, SlotContentEm> = {};
    for (const [id, measured] of Object.entries(slotContentEm)) next[id] = measured.em;
    return next;
  }, [slotContentEm]);

  /** 실측이 덜 온 칸이 있으면 조판을 감춘다. 첫 조판은 Rule이 글자 수 기준이라 틀린 폭이다. */
  const awaitingMeasure =
    holdUntilMeasured &&
    !displayOnly &&
    blankIds.some((id) => slotContentEm[id]?.value !== getResponseString(answerSource, id));

  const handleChange = (id: string, value: string) => {
    if (isReadOnly) return;
    setAnswerSource((current) => ({ ...(current ?? {}), [id]: value }));
    options.onResponseChange?.(id, value);
  };

  const answerRevealVariant: BlankVariant =
    isPreview ||
    isThumbnail ||
    Boolean(options.isSubmit) ||
    options.correct === true
      ? "text-entry"
      : "blank-box";
  const slotVariant: BlankVariant = displayOnly ? "blank-box" : answerRevealVariant;

  const blankStateClass = (id: string) => {
    if (displayOnly) return "";
    const correctMap = options.correctAnswers as Record<string, unknown> | undefined;
    const hasCorrect = !!correctMap && Object.prototype.hasOwnProperty.call(correctMap, id);
    return getInputBlankStateClass({
      value: getResponseString(answerSource, id),
      isSubmit: options.isSubmit,
      correctAnswer: hasCorrect ? getResponseString(correctMap, id) : undefined,
      alternativeAnswers: options.submitResponse?.alternativeAnswers?.[id],
      answerKey: options.answerKeyPreview === true,
      allowEmptySelected: isPreview && !options.answerKeyPreview && inVcqBlankCell,
    });
  };

  const renderSizedBlank = (id: string, key: string, treatAsMath: boolean) => {
    const widthCh = useVcqFormulaFlow ? undefined : (blankWidthMap.get(id) ?? fallbackWidthCh);
    const stateClass = blankStateClass(id);

    if (displayOnly) {
      const label = formulaContext ? undefined : labelMap.get(id);
      return (
        <span key={key} className="qti-ext-math-blank-inline">
          <FormulaSlotLatexDisplay
            widthCh={widthCh}
            stateClassName={stateClass}
            variant={slotVariant}
            fillSlot={!label || fillDisplaySlot}
            fitFormulaHost={useVcqFormulaFlow}
          >
            {label ? renderLabelContent(label, `label-${id}`, id, false) : null}
          </FormulaSlotLatexDisplay>
        </span>
      );
    }

    const raw = getResponseRawString(answerSource, id);
    const value = getResponseString(answerSource, id);
    if (isReadOnly && needsMathRender(id, raw, treatAsMath)) {
      return (
        <span key={key} className="qti-ext-math-blank-inline">
          <FormulaSlotLatexDisplay
            widthCh={widthCh}
            stateClassName={stateClass}
            variant={slotVariant}
            fitFormulaHost={useVcqFormulaFlow}
            onContentEm={measureSlots ? (em) => handleSlotContentEm(id, value, em) : undefined}
          >
            {value ? renderLaTeX(value, `blank-val-${id}`, false, false) : null}
          </FormulaSlotLatexDisplay>
        </span>
      );
    }

    return (
      <span key={key} className="qti-ext-math-blank-inline">
        <FormulaSlotInput
          id={id}
          value={value}
          widthCh={widthCh}
          readOnly={isReadOnly}
          onChange={handleChange}
          stateClassName={stateClass}
          fitFormulaHost={useVcqFormulaFlow}
          historyScope={options.itemKey}
          level={mathKeyboardLevel}
          onContentEm={measureSlots ? (em) => handleSlotContentEm(id, value, em) : undefined}
        />
      </span>
    );
  };

  const renderBlankSlot = (id: string, key: string, treatAsMath: boolean) => {
    const stateClass = blankStateClass(id);
    const displayVariantClass = getBlankVariantClass(slotVariant);

    if (mergedColSpan >= 2 && !formulaContext) {
      return (
        <MergedBlankSlot
          key={key}
          id={id}
          value={getResponseString(answerSource, id)}
          displayLabel={displayOnly ? labelMap.get(id) : undefined}
          displayOnly={displayOnly}
          isReadOnly={isReadOnly}
          alignClass={alignClass}
          widthCh={blankWidthMap.get(id) ?? fallbackWidthCh}
          mergedColSpan={mergedColSpan}
          contextElement={contextElement}
          onChange={handleChange}
          stateClassName={stateClass}
          displayVariant={slotVariant}
          historyScope={options.itemKey}
          level={mathKeyboardLevel}
        />
      );
    }

    if (!displayOnly && !formulaContext && (inVcqNarrowCell || inVcqBlankCell)) {
      const value = getResponseString(answerSource, id);
      const overlayClass = clsx(
        "qti-ext-input-blank",
        isReadOnly ? displayVariantClass : "qti-ext-text-entry-input",
        stateClass
      );
      // 좁은 칸(소수점 자리)은 글자 하나라 일반 입력을 둔다. 그 외 VCQ 칸은 임베디드 키패드.
      // 키패드 칸은 셀 안에 흐름으로 놓여 렌더 크기만큼 셀을 키우고, 열 폭(useVcqIntrinsicColumn)에 반영된다.
      const useKeypad = !isReadOnly && !inVcqNarrowCell && mathKeyboardLevel !== null;
      const showPencil = !isReadOnly && value === "";

      return (
        <span
          key={key}
          className={clsx(
            "qti-ext-math-blank-inline",
            useVcqStandaloneFlow && "qti-ext-math-blank-inline--vcq-standalone",
            useKeypad && "qti-ext-math-blank-inline--keypad"
          )}
        >
          <span className={overlayClass} aria-hidden="true">
            {showPencil ? (
              <Pencil className="qti-ext-text-entry-pencil" aria-hidden="true" />
            ) : null}
          </span>
          {useKeypad ? (
            <MathKeyboard
              embedded
              value={value}
              onChange={(next) => handleChange(id, next)}
              level={mathKeyboardLevel}
              historyScope={options.itemKey}
              ariaLabel={`${id} 입력`}
            />
          ) : (
            <>
              {value ? renderCellText(value, `vcq-text-${id}`, id, false) : null}
              {!isReadOnly && (
                <input
                  className="qti-ext-input-blank__field"
                  type="text"
                  size={1}
                  value={value}
                  data-response-identifier={id}
                  aria-label={`${id} 입력`}
                  onChange={(e) => handleChange(id, e.target.value)}
                />
              )}
            </>
          )}
        </span>
      );
    }

    return renderSizedBlank(id, key, treatAsMath);
  };

  const renderSegments = (items: MathBlankSegment[], keyPrefix: string): ReactNode[] =>
    items.map((seg, i) => {
      const key = `${keyPrefix}-${i}`;
      if (seg.kind === "latex") {
        return (
          <span key={`${key}-ltx`} className="qti-ext-mathfield qti-ext-math-blank-latex">
            {renderLaTeX(seg.latex, `${key}-ltx`, false)}
          </span>
        );
      }
      return renderBlankSlot(seg.id, key, isMathContext);
    });

  if (latex === "") return null;

  return (
    <span
      ref={rootRef}
      className={clsx(
        "qti-ext-math-input-blank",
        displayOnly && "qti-ext-math-input-blank--display",
        mergedColSpan >= 2 && !useVcqFormulaFlow && "qti-ext-math-input-blank--merged",
        useVcqFormulaFlow && "qti-ext-math-input-blank--vcq-formula",
        alignClass
      )}
      data-index={index}
    >
      {formulaContext ? (
        <MathBlankFormula
          latex={latex}
          instanceId={instanceId}
          renderSlot={(id) => renderBlankSlot(id, id, isReadOnly)}
          fallback={renderSegments(segments, `math-blank-${instanceId}`)}
          slotScale={
            displayOnly && !fillDisplaySlot
              ? MATH_BLANK_DISPLAY_SCALE
              : useVcqFormulaFlow
                ? VCQ_FORMULA_SLOT_SCALE
                : 1
          }
          slotWidthScale={useVcqFormulaFlow ? VCQ_COLUMN_WIDTH_SCALE : undefined}
          contentDrivenSlots={useVcqFormulaFlow}
          slotContentEm={measureSlots ? slotRuleEm : undefined}
          awaitingMeasure={awaitingMeasure}
        />
      ) : (
        renderSegments(segments, `math-blank-${index}`)
      )}
    </span>
  );
}

export function MathInputBlankInteraction({
  element,
  options,
  index,
}: MathInputBlankInteractionProps) {
  const markup = findMarkupDiv(element);
  const responseId = String(element.getAttribute("response-identifier") ?? "").trim();
  const rawLatex =
    String(markup?.getAttribute("data-latex") ?? "").trim() ||
    (responseId ? `\\inputblank{${responseId}}{1}` : "");
  const displayOnly = isMathInputBlankDisplay(markup?.getAttribute("class") ?? "");

  if (!markup || rawLatex === "") return null;

  return (
    <MathInputBlankView
      latex={rawLatex}
      options={options}
      index={index}
      contextElement={element}
      markup={markup}
      displayOnly={displayOnly}
      displayLabels={displayOnly ? readDisplayBlankLabels(markup) : []}
      responseId={responseId}
    />
  );
}

export function MathInputBlankDisplayMarkup({
  element,
  options,
  index,
}: MathInputBlankInteractionProps) {
  const attrLatex = String(element.getAttribute("data-latex") ?? "").trim();
  const fieldLatex =
    !attrLatex && element.classList.contains("qti-ext-mathfield")
      ? String(element.textContent ?? "").trim()
      : "";
  const rawLatex = attrLatex || fieldLatex;
  const displayLabels = readDisplayBlankLabels(element);

  if (rawLatex === "" && displayLabels.length === 0) return null;

  if (rawLatex === "") {
    const mergedColSpan = readMergedColSpan(element);
    const useOverlay = isVcqNarrowCell(element) || isVcqBlankCell(element);
    const blankClass = clsx("qti-ext-input-blank", getBlankVariantClass("blank-box"));

    return (
      <span
        className={clsx(
          "qti-ext-math-input-blank",
          "qti-ext-math-input-blank--display",
          mergedColSpan >= 2 && "qti-ext-math-input-blank--merged"
        )}
        data-index={index}
      >
        {displayLabels.map((label) =>
          useOverlay ? (
            <span
              key={`display-label-${index}-${label.id ?? label.text}`}
              className={clsx(blankClass, label.text && "qti-ext-input-blank--latex-content")}
            >
              {label.text ? (
                <span className="qti-ext-input-blank__label">
                  {renderCellText(
                    label.text,
                    `display-label-${index}-${label.id ?? label.text}`,
                    label.id,
                    true
                  )}
                </span>
              ) : null}
            </span>
          ) : (
            <span
              key={`display-label-${index}-${label.id ?? label.text}`}
              className={clsx(mergedColSpan < 2 && "qti-ext-math-blank-field", blankClass)}
            >
              {mergedColSpan < 2 && (
                <span className="qti-ext-input-blank__sizer" aria-hidden="true">
                  {"\u00a0"}
                </span>
              )}
              {label.text ? <span className="qti-ext-input-blank__label">{label.text}</span> : null}
            </span>
          )
        )}
      </span>
    );
  }

  return (
    <MathInputBlankView
      latex={rawLatex}
      options={options}
      index={index}
      contextElement={element}
      markup={element}
      displayOnly
      displayLabels={displayLabels}
    />
  );
}
