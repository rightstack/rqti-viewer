export const THREE_WAY_MATCH_TYPE = "three-way-match";

export interface ThreeWayEdge {
  leftId: string;
  rightId: string;
  /** 0: 1열-2열, 1: 2열-3열 */
  pairIndex: 0 | 1;
}

export function parseTripleToken(value: string): [string, string, string] | null {
  const parts = value.trim().split(/\s+/).filter(Boolean);
  if (parts.length !== 3) return null;
  return [parts[0], parts[1], parts[2]];
}

export function isTripleResponseValue(value: unknown): boolean {
  return typeof value === "string" && parseTripleToken(value) !== null;
}

/** 응답 배열에서 ID 세 개짜리 값만 남긴다. 순서는 무시하고 중복은 버린다. */
export function parseTripleList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== "string") continue;
    const triple = parseTripleToken(item);
    if (!triple) continue;
    const key = triple.join(" ");
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(key);
  }
  return out;
}

export function triplesEqual(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  const right = new Set(b);
  return a.every((item) => right.has(item));
}

function edgeKey(edge: ThreeWayEdge): string {
  return `${edge.pairIndex}:${edge.leftId}:${edge.rightId}`;
}

export function dedupeEdges(edges: ThreeWayEdge[]): ThreeWayEdge[] {
  const seen = new Set<string>();
  const out: ThreeWayEdge[] = [];
  for (const edge of edges) {
    const key = edgeKey(edge);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(edge);
  }
  return out;
}

export function edgesFromTriples(triples: string[]): ThreeWayEdge[] {
  const edges: ThreeWayEdge[] = [];
  for (const triple of triples) {
    const parsed = parseTripleToken(triple);
    if (!parsed) continue;
    const [left, mid, right] = parsed;
    edges.push({ leftId: left, rightId: mid, pairIndex: 0 });
    edges.push({ leftId: mid, rightId: right, pairIndex: 1 });
  }
  return dedupeEdges(edges);
}

export function triplesFromEdges(edges: ThreeWayEdge[]): string[] {
  const leftEdges = edges.filter((edge) => edge.pairIndex === 0);
  const rightEdges = edges.filter((edge) => edge.pairIndex === 1);
  const seen = new Set<string>();
  const out: string[] = [];
  for (const left of leftEdges) {
    for (const right of rightEdges) {
      if (left.rightId !== right.leftId) continue;
      const key = `${left.leftId} ${left.rightId} ${right.rightId}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(key);
    }
  }
  return out;
}

export function edgeBelongsToTriple(edge: ThreeWayEdge, triple: string): boolean {
  const parsed = parseTripleToken(triple);
  if (!parsed) return false;
  const [left, mid, right] = parsed;
  if (edge.pairIndex === 0) return edge.leftId === left && edge.rightId === mid;
  return edge.leftId === mid && edge.rightId === right;
}

export function isDanglingEdge(edge: ThreeWayEdge, triples: string[]): boolean {
  return !triples.some((triple) => edgeBelongsToTriple(edge, triple));
}

/** 완성된 세트 수와, 아직 세트가 되지 않은 선의 수를 합친다. */
export function choiceUsage(id: string, edges: ThreeWayEdge[], triples: string[]): number {
  const inTriple = triples.filter((triple) => triple.split(" ").includes(id)).length;
  const dangling = edges.filter(
    (edge) => (edge.leftId === id || edge.rightId === id) && isDanglingEdge(edge, triples)
  ).length;
  return inTriple + dangling;
}

export function mergeRemoteEdges(
  remoteTriples: string[],
  localEdges: ThreeWayEdge[]
): ThreeWayEdge[] {
  const remoteEdges = edgesFromTriples(remoteTriples);
  const localTriples = triplesFromEdges(localEdges);
  const dangling = localEdges.filter((edge) => isDanglingEdge(edge, localTriples));
  return dedupeEdges([...remoteEdges, ...dangling]);
}

/** 상한에 걸린 항목이 들어 있는 세트와, 그 항목만 쓰던 미완성 선을 뺀다. */
export function removeChoicesUsage(id: string, edges: ThreeWayEdge[]): ThreeWayEdge[] {
  const triples = triplesFromEdges(edges);
  const keptTriples = triples.filter((triple) => !triple.split(" ").includes(id));
  const dangling = edges.filter(
    (edge) => isDanglingEdge(edge, triples) && edge.leftId !== id && edge.rightId !== id
  );
  return dedupeEdges([...edgesFromTriples(keptTriples), ...dangling]);
}
