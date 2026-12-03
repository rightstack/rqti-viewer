import {
  TABLE_MAX_COLUMNS,
  TABLE_MAX_ROWS,
  TABLE_MAX_WIDTH,
  TABLE_MIN_COLUMN_WIDTH,
} from "./table.constants";

/** 0부터 시작하는 논리 구간. end는 포함하지 않으며 minimum은 구간 전체의 최소 px이다. */
export interface TableSizeConstraint {
  start: number;
  end: number;
  minimum: number;
}

export function isValidTableColumnWidths(widths: readonly number[]): boolean {
  return (
    widths.length >= 1 &&
    widths.length <= TABLE_MAX_COLUMNS &&
    widths.every((width) => Number.isSafeInteger(width) && width >= TABLE_MIN_COLUMN_WIDTH) &&
    widths.reduce((sum, width) => sum + width, 0) <= TABLE_MAX_WIDTH
  );
}

function validConstraints(constraints: readonly TableSizeConstraint[], count: number): boolean {
  return constraints.every(
    ({ start, end, minimum }) =>
      Number.isInteger(start) &&
      Number.isInteger(end) &&
      start >= 0 &&
      start < end &&
      end <= count &&
      Number.isSafeInteger(minimum) &&
      minimum >= 0
  );
}

/** 내용 최소값은 측정 경계에서 올림한 정수로 전달한다. 입력값 자체는 보정하지 않는다. */
export function satisfiesTableSizeConstraints(
  sizes: readonly number[],
  constraints: readonly TableSizeConstraint[]
): boolean {
  return (
    sizes.length > 0 &&
    sizes.length <= TABLE_MAX_ROWS &&
    sizes.every((size) => Number.isSafeInteger(size) && size > 0) &&
    Number.isSafeInteger(sizes.reduce((sum, size) => sum + size, 0)) &&
    validConstraints(constraints, sizes.length) &&
    constraints.every(
      ({ start, end, minimum }) =>
        sizes.slice(start, end).reduce((sum, size) => sum + size, 0) >= minimum
    )
  );
}

/** 개별 최소값을 먼저 확보하고 비율 배분 후 최대 나머지 순서로 정수화한다. */
function distributeByWeight(
  weights: readonly number[],
  total: number,
  minimums: readonly number[]
) {
  const values = [...minimums];
  let pending = weights.map((_, i) => i);
  let remaining = total;
  const maxWeight = Math.max(...weights);
  const normalized = weights.map((weight) => weight / maxWeight);
  while (pending.length) {
    const sum = pending.reduce((value, i) => value + normalized[i], 0);
    const narrow = pending.filter((i) => (remaining * normalized[i]) / sum < minimums[i]);
    if (!narrow.length) {
      for (const i of pending) values[i] = (remaining * normalized[i]) / sum;
      break;
    }
    for (const i of narrow) remaining -= minimums[i];
    pending = pending.filter((i) => !narrow.includes(i));
  }
  const sizes = values.map(Math.floor);
  const order = values
    .map((value, i) => ({ i, fraction: value - sizes[i] }))
    .sort((a, b) => b.fraction - a.fraction || a.i - b.i);
  const remainder = total - sizes.reduce((sum, size) => sum + size, 0);
  if (!Number.isSafeInteger(remainder) || remainder < 0 || remainder > sizes.length) return null;
  for (let i = 0; i < remainder; i++) sizes[order[i].i]++;
  return sizes;
}

/**
 * 요청 합계에 맞춰 정수 배분한다. 최소값·서로 겹치는 병합 구간을 만족할 수 없으면 null.
 * 기존 비율로 배분한 뒤 병합 제약에 걸리면 가능한 누적 합계로 보정한다.
 * 비율 가중치에는 구조 편집의 평균 너비 등 소수를 허용하되 결과·요청 합계는 정수다.
 * JSON·입력 배열은 변경하지 않는다. 열의 520px 상한은 호출 측에서 별도 검사한다.
 */
export function distributeTableSizes(
  weights: readonly number[],
  total: number,
  minimums: readonly number[],
  constraints: readonly TableSizeConstraint[] = []
): number[] | null {
  const count = weights.length;
  if (
    count < 1 ||
    count > TABLE_MAX_ROWS ||
    !Number.isSafeInteger(total) ||
    total <= 0 ||
    minimums.length !== count ||
    !weights.every(
      (weight) => Number.isFinite(weight) && weight > 0 && weight <= Number.MAX_SAFE_INTEGER
    ) ||
    weights.reduce((sum, weight) => sum + weight, 0) > Number.MAX_SAFE_INTEGER ||
    !minimums.every((size) => Number.isSafeInteger(size) && size > 0) ||
    !validConstraints(constraints, count)
  )
    return null;
  const minimumTotal = minimums.reduce((sum, size) => sum + size, 0);
  if (!Number.isSafeInteger(minimumTotal) || minimumTotal > total) return null;
  const preferred = distributeByWeight(weights, total, minimums);
  if (!preferred) return null;
  if (satisfiesTableSizeConstraints(preferred, constraints)) return preferred;

  // P[i]는 앞 i개 크기의 합계. P[end] - P[start] >= minimum을 차분 제약으로 변환한다.
  // 최단 경로로 각 P의 가능한 범위를 구해 비율 배분에 가까운 값부터 순서대로 고정한다.
  const distances = Array.from({ length: count + 1 }, (_, i) => {
    const row = Array<number>(count + 1).fill(Infinity);
    row[i] = 0;
    return row;
  });
  const bound = (from: number, to: number, value: number) => {
    distances[from][to] = Math.min(distances[from][to], value);
  };
  minimums.forEach((minimum, i) => bound(i + 1, i, -minimum));
  constraints.forEach(({ start, end, minimum }) => bound(end, start, -minimum));
  bound(0, count, total);
  bound(count, 0, -total);
  const close = () => {
    for (let k = 0; k <= count; k++)
      for (let i = 0; i <= count; i++)
        for (let j = 0; j <= count; j++)
          distances[i][j] = Math.min(distances[i][j], distances[i][k] + distances[k][j]);
    return distances.every((row, i) => row[i] >= 0);
  };
  if (!close()) return null;
  const prefixes = [0];
  let desired = 0;
  for (let i = 1; i < count; i++) {
    desired += preferred[i - 1];
    const value = Math.max(-distances[i][0], Math.min(distances[0][i], desired));
    prefixes.push(value);
    bound(0, i, value);
    bound(i, 0, -value);
    if (!close()) return null;
  }
  prefixes.push(total);
  const result = minimums.map((_, i) => prefixes[i + 1] - prefixes[i]);
  return result.every((size, i) => size >= minimums[i]) &&
    satisfiesTableSizeConstraints(result, constraints) &&
    result.reduce((sum, size) => sum + size, 0) === total
    ? result
    : null;
}
