import { type MathKey, type MathTab } from "./mathSymbols";
import {
  MIDDLE_SCHOOL_ALGEBRA_KEYS,
  MIDDLE_SCHOOL_GEOMETRY_KEYS,
  MIDDLE_SCHOOL_GREEK_KEYS,
} from "./middleSchoolSymbols";

const key = (
  partial: Omit<MathKey, "labelType"> & {
    labelType?: MathKey["labelType"];
  }
): MathKey => ({
  labelType: "latex",
  ...partial,
});

/** 행렬 크기 선택 격자의 최대 행·열. */
export const MATRIX_PICKER_MAX = 10;

export const MATRIX_KEY_ID = "matrix";

/** m×n 빈 행렬. 칸은 MathLive placeholder. */
export function buildMatrixLatex(rows: number, cols: number): string {
  const row = Array.from({ length: cols }, () => "#?").join(" & ");
  const body = Array.from({ length: rows }, () => row).join("\\\\");
  return `\\begin{pmatrix}${body}\\end{pmatrix}`;
}

/** 왼쪽 아래첨자가 식의 맨 앞에 오도록 빈 그룹을 붙인다. */
function subSup(letter: string): string {
  return `{}_{#?}\\mathrm{${letter}}_{#?}`;
}

function withTab(source: MathKey, tab: MathTab, group?: string): MathKey {
  return { ...source, tab, ...(group !== undefined ? { group } : {}) };
}

function middleAlgebra(id: string, group = "삼각 함수"): MathKey {
  const found = MIDDLE_SCHOOL_ALGEBRA_KEYS.find((item) => item.id === id);
  if (!found) throw new Error(`Unknown middle-school algebra key: ${id}`);
  return withTab(found, "algebra", group);
}

/**
 * 연산자·집합 (22)
 * ≠ ± ∓ % / < ≤ > ≥ / : ∘ {□|□} ~ / ∈ ∉ ⊂ ⊄ / ∅ ∩ ∪ □ᶜ / Σ범위
 */
export const HIGH_SCHOOL_BASIC_KEYS: readonly MathKey[] = [
  key({ id: "neq", tab: "basic", group: "연산", insert: "\\neq", label: "\\neq" }),
  key({
    id: "pm",
    tab: "basic",
    group: "연산",
    insert: "\\pm",
    label: "±",
    labelType: "text",
  }),
  key({
    id: "mp",
    tab: "basic",
    group: "연산",
    insert: "\\mp",
    label: "∓",
    labelType: "text",
  }),
  key({ id: "percent", tab: "basic", group: "연산", insert: "\\%", label: "\\%" }),
  key({
    id: "lt",
    tab: "basic",
    group: "연산",
    insert: "<",
    label: "<",
    labelType: "text",
  }),
  key({ id: "leq", tab: "basic", group: "연산", insert: "\\leq", label: "\\leq" }),
  key({
    id: "gt",
    tab: "basic",
    group: "연산",
    insert: ">",
    label: ">",
    labelType: "text",
  }),
  key({ id: "geq", tab: "basic", group: "연산", insert: "\\geq", label: "\\geq" }),
  key({ id: "colon", tab: "basic", group: "연산", insert: "\\colon", label: "\\colon" }),
  key({ id: "circ", tab: "basic", group: "연산", insert: "\\circ", label: "\\circ" }),
  key({
    id: "set-builder",
    tab: "basic",
    group: "집합",
    insert: "\\left\\{#?\\vert#?\\right\\}",
    label: "\\left\\{\\square\\vert\\square\\right\\}",
  }),
  // 저장은 \neg, 표시는 MathJax/MathLive 매크로로 물결(～). \sim 라벨은 닮음(∽)이 된다.
  key({ id: "neg", tab: "basic", group: "집합", insert: "\\neg", label: "\\neg" }),
  key({ id: "set-in", tab: "basic", group: "집합", insert: "\\in", label: "\\in" }),
  key({ id: "set-notin", tab: "basic", group: "집합", insert: "\\notin", label: "\\notin" }),
  key({ id: "set-subset", tab: "basic", group: "집합", insert: "\\subset", label: "\\subset" }),
  key({
    id: "set-notsubset",
    tab: "basic",
    group: "집합",
    insert: "\\not\\subset",
    label: "\\not\\subset",
  }),
  key({
    id: "set-varnothing",
    tab: "basic",
    group: "집합",
    insert: "\\varnothing",
    label: "\\varnothing",
  }),
  key({ id: "set-cap", tab: "basic", group: "집합", insert: "\\cap", label: "\\cap" }),
  key({ id: "set-cup", tab: "basic", group: "집합", insert: "\\cup", label: "\\cup" }),
  key({
    id: "set-complement",
    tab: "basic",
    group: "집합",
    insert: "{#?}^{C}",
    label: "\\square^{C}",
  }),
  key({
    id: "sum-bound",
    tab: "basic",
    group: "시그마",
    // `\sum_{□=□}^{□}{□}` — 아래·위 한계 + 오른쪽 본문
    insert: "\\sum_{#?=#?}^{#?}{#?}",
    label: "\\displaystyle\\sum\\limits_{\\square=\\square}^{\\square}{\\square}",
  }),
];

/**
 * 수·통계 (14 — 스펙 배치 4열)
 * · ⋯ √ ∛ / □^□ □_□ |□| ! / P C Π H / bar hat
 */
export const HIGH_SCHOOL_STATISTICS_KEYS: readonly MathKey[] = [
  key({
    id: "dot",
    tab: "statistics",
    group: "수 표현",
    insert: "\\dot{#?}",
    label: "\\dot{\\square}",
  }),
  key({
    id: "cdots",
    tab: "statistics",
    group: "수 표현",
    insert: "\\cdots",
    label: "\\cdots",
  }),
  key({
    id: "sqrt",
    tab: "statistics",
    group: "수 표현",
    insert: "\\sqrt{#?}",
    label: "\\sqrt{\\square}",
  }),
  key({
    id: "sqrt-n",
    tab: "statistics",
    group: "수 표현",
    insert: "\\sqrt[#?]{#?}",
    label: "\\sqrt[\\square]{\\square}",
  }),
  key({
    id: "sup",
    tab: "statistics",
    group: "수 표현",
    insert: "{#?}^{#?}",
    label: "\\square^{\\square}",
  }),
  key({
    id: "sub",
    tab: "statistics",
    group: "수 표현",
    insert: "{#?}_{#?}",
    label: "\\square_{\\square}",
  }),
  key({
    id: "abs",
    tab: "statistics",
    group: "수 표현",
    insert: "\\left|#?\\right|",
    label: "\\left|\\square\\right|",
  }),
  key({
    id: "factorial",
    tab: "statistics",
    group: "경우의 수",
    insert: "!",
    label: "!",
    labelType: "text",
  }),
  key({
    id: "nPr",
    tab: "statistics",
    group: "경우의 수",
    insert: subSup("P"),
    label: "{}_{\\square}\\mathrm{P}_{\\square}",
  }),
  key({
    id: "nCr",
    tab: "statistics",
    group: "경우의 수",
    insert: subSup("C"),
    label: "{}_{\\square}\\mathrm{C}_{\\square}",
  }),
  key({
    id: "nPir",
    tab: "statistics",
    group: "경우의 수",
    insert: subSup("\\Pi"),
    label: "{}_{\\square}\\mathrm{\\Pi}_{\\square}",
  }),
  key({
    id: "nHr",
    tab: "statistics",
    group: "경우의 수",
    insert: subSup("H"),
    label: "{}_{\\square}\\mathrm{H}_{\\square}",
  }),
  key({
    id: "bar",
    tab: "statistics",
    group: "통계",
    insert: "\\bar{#?}",
    label: "\\bar{\\square}",
  }),
  key({
    id: "hat",
    tab: "statistics",
    group: "통계",
    insert: "\\hat{#?}",
    label: "\\hat{\\square}",
  }),
];

/**
 * 기하 (14)
 * 선분4 + 호 / ≡∽// / ⊥△□∠ / ° |vec|
 */
export const HIGH_SCHOOL_GEOMETRY_KEYS: readonly MathKey[] = [
  ...MIDDLE_SCHOOL_GEOMETRY_KEYS.map((item) =>
    item.id === "geo-degree"
      ? { ...item, insert: "{#?}^{\\circ}", label: "\\square^{\\circ}" }
      : item
  ),
  key({
    id: "vec-mag",
    tab: "geometry",
    group: "벡터",
    insert: "\\vert\\vec{#?}\\vert",
    label: "\\vert\\vec{\\square}\\vert",
  }),
];

/**
 * { } (9)
 * ( ) { } [ ] cases / (,] [,] [,) (,) / matrix
 */
export const HIGH_SCHOOL_SET_MATRIX_KEYS: readonly MathKey[] = [
  key({
    id: "paren",
    tab: "setMatrix",
    group: "괄호1",
    insert: "\\left(#?\\right)",
    label: "\\left(\\square\\right)",
  }),
  key({
    id: "brace",
    tab: "setMatrix",
    group: "괄호1",
    insert: "\\left\\{#?\\right\\}",
    label: "\\left\\{\\square\\right\\}",
  }),
  key({
    id: "bracket",
    tab: "setMatrix",
    group: "괄호1",
    insert: "\\left[#?\\right]",
    label: "\\left[\\square\\right]",
  }),
  key({
    id: "cases",
    tab: "setMatrix",
    group: "괄호1",
    insert: "\\begin{cases}#?\\\\#?\\end{cases}",
    label: "\\begin{cases}\\square\\\\\\square\\end{cases}",
  }),
  // 키보드 배치: (□,□) (□,□] [□,□] [□,□)
  key({
    id: "interval-oo",
    tab: "setMatrix",
    group: "괄호2",
    insert: "\\left(#?, #?\\right)",
    label: "\\left(\\square, \\square\\right)",
  }),
  key({
    id: "interval-oc",
    tab: "setMatrix",
    group: "괄호2",
    insert: "\\left(#?, #?\\right]",
    label: "\\left(\\square, \\square\\right]",
  }),
  key({
    id: "interval-cc",
    tab: "setMatrix",
    group: "괄호2",
    insert: "\\left[#?, #?\\right]",
    label: "\\left[\\square, \\square\\right]",
  }),
  key({
    id: "interval-co",
    tab: "setMatrix",
    group: "괄호2",
    insert: "\\left[#?, #?\\right)",
    label: "\\left[\\square, \\square\\right)",
  }),
  key({
    id: MATRIX_KEY_ID,
    tab: "setMatrix",
    group: "행렬",
    insert: "",
    label: "",
    labelType: "text",
    picker: "matrix",
  }),
];

/**
 * f(x) (17 — lim단독·정적분계산 제외)
 * sin cos tan csc / sec cot log_ log / ln lim ∞ ′ / ″ Δ dydx ∫_ / ∫
 */
export const HIGH_SCHOOL_ALGEBRA_KEYS: readonly MathKey[] = [
  middleAlgebra("sin"),
  middleAlgebra("cos"),
  middleAlgebra("tan"),
  key({ id: "csc", tab: "algebra", group: "삼각 함수", insert: "\\csc", label: "\\csc" }),
  key({ id: "sec", tab: "algebra", group: "삼각 함수", insert: "\\sec", label: "\\sec" }),
  key({ id: "cot", tab: "algebra", group: "삼각 함수", insert: "\\cot", label: "\\cot" }),
  key({
    id: "log-base",
    tab: "algebra",
    group: "로그",
    insert: "\\log_{#?}{#?}",
    label: "\\log_{\\square}{\\square}",
  }),
  key({
    id: "log",
    tab: "algebra",
    group: "로그",
    insert: "\\log{#?}",
    label: "\\log{\\square}",
  }),
  key({
    id: "ln",
    tab: "algebra",
    group: "로그",
    insert: "\\ln{#?}",
    label: "\\ln{\\square}",
  }),
  key({
    id: "lim-to",
    tab: "algebra",
    group: "극한",
    insert: "\\lim_{#?\\to#?}",
    // 키 라벨: lim 아래 □→□ 세로 배치. 삽입 LaTeX는 위 insert 유지.
    label: "\\displaystyle\\lim\\limits_{\\square\\to\\square}",
  }),
  key({ id: "infty", tab: "algebra", group: "극한", insert: "\\infty", label: "\\infty" }),
  key({
    id: "derivative",
    tab: "algebra",
    group: "미분",
    insert: "{#?}^{\\prime}",
    label: "\\square^{\\prime}",
  }),
  key({
    id: "prime2",
    tab: "algebra",
    group: "미분",
    insert: "{#?}^{\\prime\\prime}",
    label: "\\square^{\\prime\\prime}",
  }),
  key({
    id: "delta",
    tab: "algebra",
    group: "미분",
    insert: "\\mathit{\\Delta}",
    label: "\\mathit{\\Delta}",
  }),
  key({
    id: "dydx",
    tab: "algebra",
    group: "미분",
    insert: "\\dfrac{dy}{dx}",
    label: "\\dfrac{dy}{dx}",
  }),
  key({
    id: "int-bound",
    tab: "algebra",
    group: "적분",
    insert: "\\int_{#?}^{#?}",
    label: "\\int_{\\square}^{\\square}",
  }),
  key({ id: "int", tab: "algebra", group: "적분", insert: "\\int", label: "\\int" }),
];

/** @deprecated 미적 탭은 f(x)로 병합됨. 호환용 빈 배열. */
export const HIGH_SCHOOL_CALCULUS_KEYS: readonly MathKey[] = [];

/** 문자 — 중학 그리스 8개 (μ/λ/φ 삭제) */
export const HIGH_SCHOOL_GREEK_KEYS: readonly MathKey[] = [...MIDDLE_SCHOOL_GREEK_KEYS];

export const HIGH_SCHOOL_MATH_KEYS: readonly MathKey[] = [
  ...HIGH_SCHOOL_BASIC_KEYS,
  ...HIGH_SCHOOL_STATISTICS_KEYS,
  ...HIGH_SCHOOL_GEOMETRY_KEYS,
  ...HIGH_SCHOOL_SET_MATRIX_KEYS,
  ...HIGH_SCHOOL_ALGEBRA_KEYS,
  ...HIGH_SCHOOL_GREEK_KEYS,
];

export const HIGH_SCHOOL_MATH_TABS = [
  "basic",
  "statistics",
  "geometry",
  "setMatrix",
  "algebra",
  "characters",
] as const satisfies readonly MathTab[];

export const HIGH_SCHOOL_KEYS_BY_TAB: Record<MathTab, readonly MathKey[]> = {
  basic: HIGH_SCHOOL_BASIC_KEYS,
  statistics: HIGH_SCHOOL_STATISTICS_KEYS,
  geometry: HIGH_SCHOOL_GEOMETRY_KEYS,
  setMatrix: HIGH_SCHOOL_SET_MATRIX_KEYS,
  algebra: HIGH_SCHOOL_ALGEBRA_KEYS,
  characters: HIGH_SCHOOL_GREEK_KEYS,
  calculus: HIGH_SCHOOL_CALCULUS_KEYS,
};
