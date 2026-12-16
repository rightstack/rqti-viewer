import { MATH_LEVEL_CONFIG, type MathLevel } from "./mathLevels";
import type { MathTab } from "./mathSymbols";

const STORAGE_PREFIX = "rqti:math-keyboard";

export const RECENT_TAB = "recent" as const;

export const MAX_RECENT_KEY_IDS = 20;

export type MathKeyboardTab = MathTab | typeof RECENT_TAB;

export interface MathKeyboardPosition {
  x: number;
  y: number;
}

export interface MathKeyboardHistory {
  recentKeyIds?: string[];
  activeTab?: MathKeyboardTab;
}

const STORED_TABS = new Set<string>([
  RECENT_TAB,
  "basic",
  "algebra",
  "calculus",
  "geometry",
  "characters",
  "setMatrix",
  "statistics",
]);

function isStoredTab(value: unknown): value is MathKeyboardTab {
  return typeof value === "string" && STORED_TABS.has(value);
}

/** 저장된 탭이 그 학교급에 없으면 기본 탭. */
export function resolveMathKeyboardTab(level: MathLevel, tab: string | undefined): MathKeyboardTab {
  if (tab === RECENT_TAB) return RECENT_TAB;
  if (tab && (MATH_LEVEL_CONFIG[level].tabs as readonly string[]).includes(tab)) {
    return tab as MathKeyboardTab;
  }
  return "basic";
}

export function mathKeyboardHistoryKey(level: MathLevel, historyScope?: string): string {
  return historyScope ? `${STORAGE_PREFIX}:${level}:${historyScope}` : `${STORAGE_PREFIX}:${level}`;
}

function getLocalStorage(): Storage | null {
  try {
    if (typeof localStorage === "undefined") return null;
    return localStorage;
  } catch {
    return null;
  }
}

function sanitizeHistory(raw: unknown): MathKeyboardHistory {
  if (!raw || typeof raw !== "object") return {};
  const value = raw as Record<string, unknown>;
  const history: MathKeyboardHistory = {};
  if (Array.isArray(value.recentKeyIds)) {
    history.recentKeyIds = value.recentKeyIds
      .filter((id): id is string => typeof id === "string" && id.length > 0)
      .slice(0, MAX_RECENT_KEY_IDS);
  }
  if (isStoredTab(value.activeTab)) history.activeTab = value.activeTab;
  return history;
}

export function readMathKeyboardHistory(
  level: MathLevel,
  historyScope?: string
): MathKeyboardHistory {
  const storage = getLocalStorage();
  if (!storage) return {};
  try {
    const raw = storage.getItem(mathKeyboardHistoryKey(level, historyScope));
    if (!raw) return {};
    return sanitizeHistory(JSON.parse(raw));
  } catch {
    return {};
  }
}

export function writeMathKeyboardHistory(
  level: MathLevel,
  history: MathKeyboardHistory,
  historyScope?: string
): void {
  const storage = getLocalStorage();
  if (!storage) return;
  try {
    storage.setItem(
      mathKeyboardHistoryKey(level, historyScope),
      JSON.stringify(sanitizeHistory(history))
    );
  } catch {
    // quota / private mode
  }
}

export function pushRecentKeyId(
  ids: readonly string[],
  id: string,
  max = MAX_RECENT_KEY_IDS
): string[] {
  if (!id) return [...ids].slice(0, max);
  return [id, ...ids.filter((item) => item !== id)].slice(0, max);
}
