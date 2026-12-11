import { useCallback, useEffect, useRef } from "react";
import type { MatchingOptionType } from "../../../types";

// 인접 컬럼 간의 매칭
interface AdjacentPair {
  leftId: string;
  rightId: string;
  pairIndex: number;
}

interface MultiConnectionLineProps {
  pairs: AdjacentPair[];
  allChoices: MatchingOptionType[][];
  isSubmit: boolean;
  /** 제출 후 선 정오. 없으면 qti-ext-match-line만 붙인다. */
  lineStatus?: (pair: AdjacentPair) => { correct: boolean; incorrect: boolean };
  /** 응시 중일 때만 전달. 선을 누르면 그 쌍만 해제한다. */
  onRemovePair?: (leftId: string, rightId: string, pairIndex: number) => void;
}

interface DrawnConnection {
  line: SVGLineElement;
  hit: SVGLineElement | null;
}

function lineKey(pair: AdjacentPair): string {
  return `${pair.pairIndex}:${pair.leftId}:${pair.rightId}`;
}

function setLineGeometry(
  line: SVGLineElement,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): void {
  line.setAttribute("x1", x1.toString());
  line.setAttribute("y1", y1.toString());
  line.setAttribute("x2", x2.toString());
  line.setAttribute("y2", y2.toString());
}

const MultiConnectionLine = ({
  pairs,
  isSubmit,
  lineStatus,
  onRemovePair,
}: MultiConnectionLineProps) => {
  const svgRef = useRef<SVGSVGElement>(null);
  const drawnLinesRef = useRef(new Map<string, DrawnConnection>());
  const onRemovePairRef = useRef(onRemovePair);
  const canRemovePair = Boolean(onRemovePair);

  useEffect(() => {
    onRemovePairRef.current = onRemovePair;
  }, [onRemovePair]);

  const measureAndDraw = useCallback(() => {
    if (!svgRef.current) return;

    const svg = svgRef.current;
    const svgRect = svg.getBoundingClientRect();

    const findScale = (element: Element | null): number => {
      if (!element) return 1;
      let current: Element | null = element;
      while (current) {
        const style = window.getComputedStyle(current);
        const transform = style.transform;
        if (transform && transform !== "none") {
          const matrixMatch =
            transform.match(/matrix\(([^)]+)\)/) || transform.match(/matrix3d\(([^)]+)\)/);
          if (matrixMatch) {
            const values = matrixMatch[1].split(",").map((v) => parseFloat(v.trim()));
            if (values.length >= 4) {
              const scaleX = Math.abs(values[0]);
              if (scaleX > 0 && scaleX !== 1) {
                return scaleX;
              }
            }
          }
        }
        current = current.parentElement;
      }
      return 1;
    };

    let scale = findScale(svg.parentElement);
    if (scale === 1 && svgRect.width > 0 && svg.clientWidth > 0) {
      const ratio = svgRect.width / svg.clientWidth;
      if (ratio > 0 && ratio !== 1) scale = ratio;
    }

    const activeKeys = new Set(pairs.map(lineKey));
    drawnLinesRef.current.forEach((drawn, key) => {
      if (activeKeys.has(key)) return;
      drawn.line.remove();
      drawn.hit?.remove();
      drawnLinesRef.current.delete(key);
    });

    if (pairs.length === 0) return;

    const lineClassName = (pair: AdjacentPair) => {
      const status = lineStatus?.(pair);
      const classes = ["qti-ext-match-line"];
      if (status?.correct) classes.push("qti-ext-match-line-correct");
      if (status?.incorrect) classes.push("qti-ext-match-line-incorrect");
      return classes.join(" ");
    };

    // 선 SVG는 열 래퍼 안에 있고, 연결점은 같은 그리드의 다른 칸에 있다.
    const root = svg.parentElement?.parentElement ?? svg.parentElement;
    if (!root) return;

    const upsertLine = (pair: AdjacentPair, x1: number, y1: number, x2: number, y2: number) => {
      const key = lineKey(pair);
      let drawn = drawnLinesRef.current.get(key);
      if (!drawn) {
        const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
        line.setAttribute("class", lineClassName(pair));
        line.style.strokeDasharray = "0 1000";
        line.style.animation = "qti-ext-draw-line 0.3s ease-out forwards";
        setLineGeometry(line, x1, y1, x2, y2);
        svg.appendChild(line);
        drawn = { line, hit: null };
        drawnLinesRef.current.set(key, drawn);
      } else {
        drawn.line.setAttribute("class", lineClassName(pair));
        setLineGeometry(drawn.line, x1, y1, x2, y2);
      }

      if (!canRemovePair) {
        drawn.hit?.remove();
        drawn.hit = null;
        return;
      }

      if (!drawn.hit) {
        const hit = document.createElementNS("http://www.w3.org/2000/svg", "line");
        hit.setAttribute("class", "qti-ext-match-line-hit");
        hit.addEventListener("click", (event) => {
          event.preventDefault();
          event.stopPropagation();
          onRemovePairRef.current?.(pair.leftId, pair.rightId, pair.pairIndex);
        });
        svg.appendChild(hit);
        drawn.hit = hit;
      }
      setLineGeometry(drawn.hit, x1, y1, x2, y2);
    };

    pairs.forEach((pair) => {
      const leftPointElement = root.querySelector(
        `[data-point-id="${pair.leftId}-right"]`
      ) as HTMLElement;
      const rightPointElement = root.querySelector(
        `[data-point-id="${pair.rightId}-left"]`
      ) as HTMLElement;

      if (!leftPointElement || !rightPointElement) {
        const leftElement = root.querySelector(`[data-option-id="${pair.leftId}"]`);
        const rightElement = root.querySelector(`[data-option-id="${pair.rightId}"]`);

        if (!leftElement || !rightElement) return;

        const leftRect = leftElement.getBoundingClientRect();
        const rightRect = rightElement.getBoundingClientRect();

        // scale이 적용된 경우 좌표를 원본 크기로 변환
        const startX = (leftRect.right - svgRect.left) / scale;
        const startY = (leftRect.top + leftRect.height / 2 - svgRect.top) / scale;
        const endX = (rightRect.left - svgRect.left) / scale;
        const endY = (rightRect.top + rightRect.height / 2 - svgRect.top) / scale;

        upsertLine(pair, startX, startY, endX, endY);
        return;
      }

      // 연결점 중심에서 선 그리기
      const leftRect = leftPointElement.getBoundingClientRect();
      const rightRect = rightPointElement.getBoundingClientRect();

      // scale이 적용된 경우 좌표를 원본 크기로 변환
      const startX = (leftRect.left + leftRect.width / 2 - svgRect.left) / scale;
      const startY = (leftRect.top + leftRect.height / 2 - svgRect.top) / scale;
      const endX = (rightRect.left + rightRect.width / 2 - svgRect.left) / scale;
      const endY = (rightRect.top + rightRect.height / 2 - svgRect.top) / scale;

      upsertLine(pair, startX, startY, endX, endY);
    });
  }, [pairs, isSubmit, lineStatus, canRemovePair]);

  useEffect(() => {
    measureAndDraw();
  }, [measureAndDraw]);

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const observer = new ResizeObserver(() => measureAndDraw());
    observer.observe(svg);
    return () => observer.disconnect();
  }, [measureAndDraw]);

  return <svg ref={svgRef} className="qti-ext-match-svg" />;
};

export default MultiConnectionLine;
