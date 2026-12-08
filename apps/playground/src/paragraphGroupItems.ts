import { ITEM_TYPE, type QuestionItem, type SampleItem } from "@rightstack/rqti-viewer";

interface GroupOptions {
  id: string;
  label: string;
  side?: "left" | "right";
  mode?: "auto" | "equal";
  kind?: "text" | "block";
}

function group(
  content: string,
  { id, label, side = "left", mode = "auto", kind = "text" }: GroupOptions
) {
  const tag = kind === "block" ? "div" : "span";
  return `<${tag} data-mqti-group-id="${id}" data-mqti-group-label="${label}" data-mqti-group-side="${side}" data-mqti-group-kind="${kind}" data-mqti-group-spacing-mode="${mode}">${content}</${tag}>`;
}

function item(id: string, title: string, body: string) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<qti-assessment-item xmlns="http://www.imsglobal.org/xsd/imsqtiasi_v3p0" identifier="${id}" title="${title}" time-dependent="false">
  <qti-item-body>
${body}
  </qti-item-body>
</qti-assessment-item>`;
}

const passage =
  "디지털 기술을 활용하면 필요한 정보를 찾고 다른 사람들과 소통할 수 있습니다. 화면이 좁아져 내용이 여러 줄로 표시돼도 같은 묶음의 범위를 유지합니다.";

const TABLE = `<table class="qti-ext-table" data-schema-version="1" style="width:300px">
  <colgroup><col style="width:150px"/><col style="width:150px"/></colgroup>
  <tbody>
    <tr><td><p>구분</p></td><td><p>값</p></td></tr>
    <tr><td><p>자료 A</p></td><td><p>12</p></td></tr>
    <tr><td><p>자료 B</p></td><td><p>3</p></td></tr>
  </tbody>
</table>`;

const mathCell = (latex: string, bottom = false) =>
  `<div class="qti-ext-vcq-cell"${bottom ? ' data-vcq-border-bottom="1"' : ""}><span class="qti-ext-mathfield" data-latex="${latex}">${latex}</span></div>`;

const VCQ = `<div class="qti-ext-vcq-grid qti-ext-vcq-grid--display qti-ext-vcq-grid--template-arithmetic">
  <div class="qti-ext-vcq-row">${mathCell("")}${mathCell("1")}${mathCell("2")}</div>
  <div class="qti-ext-vcq-row">${mathCell("+", true)}${mathCell("", true)}${mathCell("3", true)}</div>
  <div class="qti-ext-vcq-row">${mathCell("")}${mathCell("1")}${mathCell("5")}</div>
</div>`;

function localItem(id: number, qtiIdentifier: string, title: string, qtiXml: string): QuestionItem {
  return {
    id,
    qtiIdentifier,
    title,
    type: ITEM_TYPE.ESSAY,
    qtiXml,
    correctAnswer: null,
    settings: null,
    feedbacks: [],
  };
}

export const PARAGRAPH_GROUP_ITEMS: Record<string, QuestionItem> = {
  "pg-paragraphs": localItem(
    -40,
    "pg-paragraphs",
    "문단 묶음 · 일반 문단",
    item(
      "pg-paragraphs",
      "일반 문단과 좌우 묶음",
      `<p>이 문단은 묶음에 포함하지 않습니다.</p>
<p>${group(passage, { id: "left", label: "[A]" })}</p>
<p>${group("같은 묶음에 포함된 다음 문단입니다.", { id: "left", label: "[A]" })}</p>
<p>두 묶음 사이의 일반 문단입니다.</p>
<p>${group(passage, { id: "right", label: "[B]", side: "right" })}</p>`
    )
  ),
  "pg-softbreak": localItem(
    -41,
    "pg-softbreak",
    "문단 묶음 · Shift+Enter",
    item(
      "pg-softbreak",
      "Shift+Enter 일부부터 다음 문단까지",
      `<p>첫 번째 내용은 묶음에서 제외합니다.
${group("두 번째 내용부터 묶습니다.", { id: "soft", label: "[A]" })}
${group("세 번째 내용도 같은 묶음입니다.", { id: "soft", label: "[A]" })}</p>
<p>${group("네 번째 내용은 Enter로 구분된 다음 문단입니다.", { id: "soft", label: "[A]" })}</p>`
    )
  ),
  "pg-table": localItem(
    -42,
    "pg-table",
    "문단 묶음 · 표",
    item(
      "pg-table",
      "표 전체 묶음",
      `<p>표 밖의 일반 문단입니다.</p>
${group(TABLE, { id: "table", label: "[표]", side: "right", kind: "block" })}
<p>표 다음 문단은 묶음에 포함하지 않습니다.</p>`
    )
  ),
  "pg-vcq": localItem(
    -43,
    "pg-vcq",
    "문단 묶음 · 세로셈",
    item(
      "pg-vcq",
      "세로셈 전체 묶음",
      `<p>다음 계산 전체를 묶습니다.</p>
${group(VCQ, { id: "vcq", label: "[식]", kind: "block" })}`
    )
  ),
  "pg-lists": localItem(
    -44,
    "pg-lists",
    "문단 묶음 · 목록",
    item(
      "pg-lists",
      "목록과 묶음",
      `<p class="qti-list-style-type-decimal qti-text-indent-1">${group("(가) 우리는 디지털 시대에 살고 있다. 다양한 디지털 기기를 사용하면서 일상생활은 편리해졌다.", { id: "number-a", label: "[A]" })}</p>
<p class="qti-list-style-type-decimal qti-text-indent-1">${group("하지만 모든 사람에게 동등하게 편리한 것은 아니다. 디지털 기술을 사용하여 필요한 정보를 탐색하고 다른 사람들과 소통하며 일상생활의 문제를 해결하는 역량이 부족한 사람은 예전보다 더 불편을 겪을 수 있다.", { id: "number-b", label: "[B]" })}</p>
<p>아래는 글머리 목록입니다.</p>
<p class="qti-list-style-type-disc qti-text-indent-1">${group("글머리 목록 항목입니다.", { id: "bullet", label: "[C]" })}</p>
<p class="qti-list-style-type-disc qti-text-indent-1">첫 줄은 묶음 밖입니다.
${group("둘째 줄만 묶습니다.", { id: "list-soft", label: "[D]" })}</p>`
    )
  ),
  "pg-boxes": localItem(
    -45,
    "pg-boxes",
    "문단 묶음 · 상자 경계",
    item(
      "pg-boxes",
      "상자 경계",
      `<p>${group("최상위 문단의 독립 묶음입니다.", { id: "outside", label: "[A]" })}</p>
<div class="qti-ext-example">
  <div class="qti-ext-example-label">보기</div>
  <p>${group("보기 안의 첫 문단입니다.", { id: "example", label: "[B]" })}</p>
  <p>${group("같은 보기 안에서 연결되는 다음 문단입니다.", { id: "example", label: "[B]" })}</p>
  <div class="qti-ext-stimulus"><p>${group("중첩된 지문 안의 별도 묶음입니다.", { id: "nested", label: "[C]", side: "right" })}</p></div>
</div>
<p>${group("상자 뒤의 별도 묶음입니다.", { id: "after", label: "[D]" })}</p>`
    )
  ),
};

export const PARAGRAPH_GROUP_SAMPLE_ITEMS: SampleItem[] = [
  { type: ITEM_TYPE.ESSAY, label: "문단 묶음 · 일반 문단", qtiIdentifier: "pg-paragraphs" },
  { type: ITEM_TYPE.ESSAY, label: "문단 묶음 · Shift+Enter", qtiIdentifier: "pg-softbreak" },
  { type: ITEM_TYPE.ESSAY, label: "문단 묶음 · 표", qtiIdentifier: "pg-table" },
  { type: ITEM_TYPE.ESSAY, label: "문단 묶음 · 세로셈", qtiIdentifier: "pg-vcq" },
  { type: ITEM_TYPE.ESSAY, label: "문단 묶음 · 목록", qtiIdentifier: "pg-lists" },
  { type: ITEM_TYPE.ESSAY, label: "문단 묶음 · 상자 경계", qtiIdentifier: "pg-boxes" },
];
