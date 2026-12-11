import {
  type MutableRefObject,
  type RefObject,
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { flushSync } from "react-dom";

const GAP_PX = 12;

interface UseThreeWayHeightSyncProps {
  /** false면 측정한 높이를 카드에 넣지 않는다. data-card-height="auto" */
  enabled?: boolean;
  lengths: number[];
  heightSyncKey: string;
  cardRefs: MutableRefObject<Array<Array<HTMLDivElement | null>>>;
  optionRefs: MutableRefObject<Array<Array<HTMLDivElement | null>>>;
  gridContainerRef: RefObject<HTMLDivElement | null>;
}

function contentHeight(heights: number[], count: number): number {
  if (count <= 0) return 0;
  return heights.reduce((sum, height) => sum + height, 0) + (count - 1) * GAP_PX;
}

function sameList(a: number[], b: number[]): boolean {
  return a.length === b.length && a.every((value, index) => Math.abs(value - b[index]) < 0.5);
}

export const useThreeWayHeightSync = ({
  enabled = true,
  lengths,
  heightSyncKey,
  cardRefs,
  optionRefs,
  gridContainerRef,
}: UseThreeWayHeightSyncProps) => {
  const lengthKey = lengths.join(",");
  const lengthsRef = useRef(lengths);
  useLayoutEffect(() => {
    lengthsRef.current = lengths;
  });
  const hasSameOptionCount =
    lengths.length === 3 && lengths.every((length) => length > 0 && length === lengths[0]);
  const [rowHeights, setRowHeights] = useState<number[]>([]);
  const [columnMinHeights, setColumnMinHeights] = useState<Array<Array<number | undefined>>>([]);
  const lockedShortColumnsRef = useRef<number[] | null>(null);
  const prevContainerWidthRef = useRef(0);

  const readHeights = useCallback(
    (kind: "card" | "option", setIndex: number, count: number) => {
      const source = kind === "card" ? cardRefs.current[setIndex] : optionRefs.current[setIndex];
      return (source ?? []).slice(0, count).map((el) => el?.offsetHeight ?? 0);
    },
    [cardRefs, optionRefs]
  );

  const measureHeight = useCallback(() => {
    if (!enabled) return;
    const counts = lengthsRef.current;
    if (counts.length !== 3 || counts.some((length) => length <= 0)) return;

    if (hasSameOptionCount) {
      const rowCount = counts[0];
      const next: number[] = [];
      for (let row = 0; row < rowCount; row += 1) {
        const heights = counts.map(
          (_, setIndex) => cardRefs.current[setIndex]?.[row]?.offsetHeight ?? 0
        );
        next[row] = Math.max(...heights, 1);
      }
      setRowHeights((prev) => (sameList(prev, next) ? prev : next));
      return;
    }

    const optionHeights = counts.map((count, setIndex) => readHeights("option", setIndex, count));
    if (optionHeights.some((heights) => !heights.some((height) => height > 0))) return;

    if (lockedShortColumnsRef.current === null) {
      const totals = optionHeights.map((heights, setIndex) =>
        contentHeight(heights, counts[setIndex])
      );
      const tallest = Math.max(...totals);
      lockedShortColumnsRef.current = totals
        .map((total, setIndex) => (total < tallest - 0.5 ? setIndex : -1))
        .filter((setIndex) => setIndex >= 0);
    }

    const totals = optionHeights.map((heights, setIndex) =>
      contentHeight(heights, counts[setIndex])
    );
    const tallest = Math.max(...totals);
    const next = counts.map((count, setIndex) => {
      if (!lockedShortColumnsRef.current?.includes(setIndex)) {
        return Array.from({ length: count }, () => undefined);
      }
      const heights = optionHeights[setIndex];
      const extra = Math.max(0, tallest - contentHeight(heights, count));
      const extraPerOption = count > 0 ? extra / count : 0;
      return heights.map((height) => height + extraPerOption);
    });

    setColumnMinHeights((prev) => {
      const unchanged =
        prev.length === next.length &&
        next.every((column, setIndex) =>
          sameList(
            (prev[setIndex] ?? []).map((value) => value ?? 0),
            column.map((value) => value ?? 0)
          )
        );
      return unchanged ? prev : next;
    });
  }, [cardRefs, enabled, hasSameOptionCount, lengthKey, readHeights]);

  const cardElements = useCallback(() => {
    const kind = hasSameOptionCount ? cardRefs : optionRefs;
    return lengthsRef.current.flatMap((count, setIndex) =>
      (kind.current[setIndex] ?? []).slice(0, count)
    );
  }, [cardRefs, hasSameOptionCount, lengthKey, optionRefs]);

  useLayoutEffect(() => {
    if (!enabled) return;
    lockedShortColumnsRef.current = null;
    prevContainerWidthRef.current = 0;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 2열 높이 맞춤과 같이 측정 전에 이전 높이를 비운다
    setRowHeights([]);
    setColumnMinHeights([]);
    const rafId = requestAnimationFrame(measureHeight);
    const timer = window.setTimeout(measureHeight, 200);
    return () => {
      cancelAnimationFrame(rafId);
      window.clearTimeout(timer);
    };
  }, [enabled, heightSyncKey, measureHeight]);

  useLayoutEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    const elements = cardElements().filter(
      (element): element is HTMLDivElement => element !== null
    );

    const remeasure = () => {
      if (cancelled) return;
      elements.forEach((element) => {
        element.style.transition = "none";
      });
      if (!hasSameOptionCount) {
        lockedShortColumnsRef.current = null;
        flushSync(() => setColumnMinHeights([]));
      }
      measureHeight();
      requestAnimationFrame(() => {
        elements.forEach((element) => {
          element.style.transition = "";
        });
      });
    };

    const imageHandlers: Array<{ img: HTMLImageElement; handler: () => void }> = [];
    const videoControllers: AbortController[] = [];

    elements.forEach((element) => {
      element.querySelectorAll("img").forEach((img) => {
        if (img.complete) {
          const decode = typeof img.decode === "function" ? img.decode() : Promise.resolve();
          void decode.then(remeasure).catch(remeasure);
          return;
        }
        const handler = () => remeasure();
        img.addEventListener("load", handler, { once: true });
        imageHandlers.push({ img, handler });
      });
      element.querySelectorAll("video").forEach((video) => {
        if (video.readyState >= HTMLMediaElement.HAVE_METADATA) {
          remeasure();
          return;
        }
        const controller = new AbortController();
        videoControllers.push(controller);
        const onReady = () => {
          controller.abort();
          remeasure();
        };
        video.addEventListener("loadedmetadata", onReady, { signal: controller.signal });
        video.addEventListener("loadeddata", onReady, { signal: controller.signal });
      });
    });

    return () => {
      cancelled = true;
      imageHandlers.forEach(({ img, handler }) => img.removeEventListener("load", handler));
      videoControllers.forEach((controller) => controller.abort());
    };
  }, [cardElements, enabled, hasSameOptionCount, heightSyncKey, measureHeight]);

  useLayoutEffect(() => {
    if (!enabled) return;
    const element = gridContainerRef.current;
    if (!element) return;
    let rafId = 0;
    const observer = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect.width ?? 0;
      if (Math.abs(width - prevContainerWidthRef.current) < 1) return;
      prevContainerWidthRef.current = width;
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        const elements = cardElements().filter((card): card is HTMLDivElement => card !== null);
        elements.forEach((card) => {
          card.style.transition = "none";
        });
        if (hasSameOptionCount) {
          flushSync(() => setRowHeights([]));
        } else {
          lockedShortColumnsRef.current = null;
          flushSync(() => setColumnMinHeights([]));
        }
        measureHeight();
        elements.forEach((card) => {
          card.style.transition = "";
        });
      });
    });
    observer.observe(element);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(rafId);
    };
  }, [cardElements, enabled, gridContainerRef, hasSameOptionCount, measureHeight]);

  return {
    hasSameOptionCount,
    rowHeights: enabled ? rowHeights : [],
    columnMinHeights: enabled ? columnMinHeights : [],
  };
};
