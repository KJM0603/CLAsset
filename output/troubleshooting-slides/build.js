// Editable 4-slide deck (pipeline overview + 3 troubleshooting slides) for Canva import.
// Coordinates are authored in the 2000x1125 px space of the source images: 100 px = 1 inch.
const pptxgen = require("pptxgenjs");

const pres = new pptxgen();
pres.defineLayout({ name: "CANVAS", width: 20, height: 11.25 });
pres.layout = "CANVAS";
pres.title = "데이터 파이프라인 트러블슈팅";

const FONT = "Pretendard";
const C = {
  bg: "F5F6FB", ink: "1F2547", navy: "22306B", muted: "5B6078", soft: "8A8FA8",
  panel: "F3F4FA", line: "E3E5F0", white: "FFFFFF",
  brand: "3346D3", brandLight: "8A7AF2", brandDeep: "2533A8",
  bad: "E5484D", badBorder: "F3A3A5",
  gcp: "3A7BE0", gcpBorder: "5B9BEA", data: "3D35D6", dataBorder: "4F48DC",
  ai: "8A4FE6", aiBorder: "A873EC", aiSoft: "F5EEFC", aiSoftLine: "E9DCF7",
  svc: "4CAF50", svcBorder: "63BD5F", spark: "E25A1C", dot: "F5A524",
  stepSoft: "EEF0FB", stepLine: "DDE0F5",
};

const I = (px) => px / 100;               // px -> inch
const PT = (px) => Math.round(px * 0.72 * 10) / 10; // px -> pt

function text(slide, value, x, y, w, h, o = {}) {
  slide.addText(value, {
    x: I(x), y: I(y), w: I(w), h: I(h), isTextBox: true, margin: 0,
    fontFace: FONT, fontSize: PT(o.size || 20), bold: !!o.bold, italic: !!o.italic,
    color: o.color || C.ink, align: o.align || "left", valign: o.valign || "top",
    fit: "none", wrap: o.wrap !== false, charSpacing: o.charSpacing,
  });
}

function box(slide, x, y, w, h, o = {}) {
  const opts = {
    x: I(x), y: I(y), w: I(w), h: I(h),
    fill: o.fill ? { color: o.fill } : { type: "none" },
    line: o.line ? { color: o.line, width: PT(o.lineW || 2) } : { type: "none" },
  };
  if (o.shadow) opts.shadow = { type: "outer", blur: 14, offset: 4, angle: 90, color: "283278", opacity: 0.1 };
  if (o.radius) opts.rectRadius = I(o.radius);
  slide.addShape(o.radius ? pres.shapes.ROUNDED_RECTANGLE : pres.shapes.RECTANGLE, opts);
}

function pill(slide, label, x, y, w, h, fill, size = 24) {
  box(slide, x, y, w, h, { fill, radius: h / 2 });
  text(slide, label, x, y, w, h, { size, bold: true, color: C.white, align: "center", valign: "middle" });
}

function arrow(slide, x1, y1, x2, y2, color, widthPx = 4) {
  slide.addShape(pres.shapes.LINE, {
    x: I(Math.min(x1, x2)), y: I(Math.min(y1, y2)), w: I(Math.abs(x2 - x1)), h: I(Math.abs(y2 - y1)),
    line: { color, width: PT(widthPx), endArrowType: "triangle" },
  });
}

function kpis(slide, items, top = 78, right = 1916, h = 100) {
  let x = right;
  const placed = [];
  for (let i = items.length - 1; i >= 0; i--) { x -= items[i].w; placed.unshift({ ...items[i], x }); x -= 16; }
  for (const k of placed) {
    box(slide, k.x, top, k.w, h, { fill: C.white, radius: 22, shadow: true });
    text(slide, k.value, k.x, top + 14, k.w, 46, { size: k.size || 36, bold: true, color: C.navy, align: "center" });
    text(slide, k.label, k.x, top + 64, k.w, 24, { size: 16, color: C.muted, align: "center" });
  }
}

function serverIcon(slide, x, y) {
  for (let i = 0; i < 3; i++) {
    const ry = y + i * 28;
    box(slide, x, ry, 70, 22, { fill: "2A2F4F", radius: 5 });
    for (let d = 0; d < 3; d++) slide.addShape(pres.shapes.OVAL, { x: I(x + 8 + d * 7), y: I(ry + 8), w: I(5), h: I(5), fill: { color: C.dot }, line: { type: "none" } });
    box(slide, x + 40, ry + 8, 22, 6, { fill: C.white, radius: 3 });
  }
}

function aiIcon(slide, x, y) {
  box(slide, x, y, 56, 56, { fill: "2A2F4F", radius: 12 });
  slide.addShape(pres.shapes.OVAL, { x: I(x + 14), y: I(y + 14), w: I(28), h: I(28), fill: { type: "none" }, line: { color: "C9B8F5", width: PT(3) } });
  const cx = x + 28, cy = y + 28;
  for (const [x1, y1, x2, y2] of [[cx, y + 7, cx, y + 17], [cx, y + 39, cx, y + 49], [x + 7, cy, x + 17, cy], [x + 39, cy, x + 49, cy]]) {
    slide.addShape(pres.shapes.LINE, { x: I(Math.min(x1, x2)), y: I(Math.min(y1, y2)), w: I(Math.abs(x2 - x1)), h: I(Math.abs(y2 - y1)), line: { color: "C9B8F5", width: PT(3) } });
  }
  slide.addShape(pres.shapes.OVAL, { x: I(cx - 4), y: I(cy - 4), w: I(8), h: I(8), fill: { color: "C9B8F5" }, line: { type: "none" } });
}

function ssdIcon(slide, x, y) {
  slide.addShape(pres.shapes.FLOWCHART_CARD, { x: I(x), y: I(y), w: I(36), h: I(44), fill: { type: "none" }, line: { color: C.white, width: PT(4) } });
  for (let i = 0; i < 3; i++) box(slide, x + 10 + i * 6, y + 8, 3, 10, { fill: C.white });
  box(slide, x + 8, y + 28, 20, 6, { fill: C.white, radius: 2 });
}

function header(slide, { eyebrow, title, subtitle }) {
  slide.background = { color: C.bg };
  let y = 58;
  if (eyebrow) { text(slide, eyebrow, 84, y, 900, 32, { size: 24, bold: true, color: C.brand }); y += 40; }
  text(slide, title, 84, y, 1150, 86, { size: 68, bold: true, color: C.brand });
  text(slide, subtitle, 84, y + 92, 1150, 36, { size: 26, color: C.muted });
}

// ---------- slide 1: pipeline overview ----------
function overview() {
  const s = pres.addSlide();
  s.background = { color: C.bg };
  text(s, "데이터 파이프라인 전체 흐름", 84, 58, 1200, 86, { size: 68, bold: true, color: C.brand });
  text(s, "전 세계 뉴스 색인(GDELT) → 한국 경제 이슈 → 백테스트 구간 설명", 84, 136, 1200, 36, { size: 24, color: C.muted });
  kpis(s, [
    { value: "99개월", label: "2018.05 – 2026.07", w: 178, size: 32 },
    { value: "231건", label: "발행 이슈", w: 122, size: 32 },
    { value: "약 14분", label: "한 달 1회 실행", w: 138, size: 32 },
  ], 88, 1916, 80);

  // column frames
  const cols = [
    { x: 86, w: 326, border: C.gcpBorder },
    { x: 481, w: 515, border: C.dataBorder },
    { x: 1064, w: 386, border: C.aiBorder },
    { x: 1518, w: 395, border: C.svcBorder },
  ];
  for (const c of cols) box(s, c.x, 214, c.w, 834, { fill: C.white, line: c.border, lineW: 5, radius: 40 });

  // column labels + icons
  pill(s, "Google Cloud", 120, 250, 190, 46, C.gcp, 23);
  s.addShape(pres.shapes.CLOUD, { x: I(334), y: I(254), w: I(52), h: I(38), fill: { color: C.gcp }, line: { type: "none" } });
  pill(s, "Data Server", 514, 251, 196, 46, C.data, 25);
  serverIcon(s, 892, 251);
  pill(s, "AI 처리", 1097, 251, 125, 46, C.ai, 25);
  aiIcon(s, 1355, 253);
  pill(s, "Service Server", 1551, 251, 235, 46, C.svc, 25);
  serverIcon(s, 1810, 251);

  const panel = (x, y, w, h, t, sub, tSize = 32) => {
    box(s, x, y, w, h, { fill: C.panel, line: C.line, lineW: 2, radius: 24 });
    text(s, t, x, y + 22, w, 42, { size: tSize, bold: true, align: "center" });
    text(s, sub, x, y + 66, w, 26, { size: 17, color: C.muted, align: "center" });
  };
  const solid = (x, y, w, h, fill, t, sub, tSize = 38) => {
    box(s, x, y, w, h, { fill, radius: 26, shadow: true });
    text(s, t, x, y + 24, w, 50, { size: tSize, bold: true, color: C.white, align: "center" });
    text(s, sub, x, y + 78, w, 28, { size: 18, color: C.white, align: "center" });
  };

  // Google Cloud
  panel(120, 390, 258, 110, "GDELT 원본", "하루 192개 ZIP · 월 1,000만 행");
  arrow(s, 163, 525, 163, 568, C.gcp);
  text(s, "경제·한국 신호만 3%", 190, 534, 210, 26, { size: 18, bold: true, color: C.gcp });
  solid(120, 592, 258, 125, C.gcp, "BigQuery", "사전필터 · 60GB 상한");
  arrow(s, 249, 740, 249, 784, C.gcp);
  panel(120, 808, 258, 110, "GCS", "JSONL export");

  // Data Server
  // GCS export lands on the server's local disk and Spark reads it as file://.
  box(s, 563, 396, 350, 125, { fill: C.data, radius: 26, shadow: true });
  ssdIcon(s, 636, 414);
  text(s, "Local SSD", 688, 410, 210, 50, { size: 38, bold: true, color: C.white });
  text(s, "월별 JSONL.gz · file:// 입력", 563, 478, 350, 28, { size: 18, color: C.white, align: "center" });
  arrow(s, 738, 545, 738, 588, C.data);
  text(s, "Spark", 512, 606, 190, 80, { size: 64, bold: true, italic: true, color: "111111" });
  s.addShape(pres.shapes.STAR_5_POINT, { x: I(690), y: I(608), w: I(52), h: I(50), fill: { type: "none" }, line: { color: C.spark, width: PT(4) } });
  box(s, 762, 632, 204, 36, { fill: C.panel, line: C.line, lineW: 2, radius: 12 });
  text(s, "local[4] · YARN 2노드", 762, 632, 204, 36, { size: 18, bold: true, align: "center", valign: "middle" });
  const steps = [["1", "정규화", 514, 706], ["2", "급증 탐지", 746, 706], ["3", "후보 선별", 514, 793], ["4", "사건 군집 · 순위", 746, 793]];
  for (const [n, label, x, y] of steps) {
    box(s, x, y, 216, 68, { fill: C.stepSoft, line: C.stepLine, lineW: 2, radius: 18 });
    text(s, [{ text: n + " ", options: { color: "8A8FD8" } }, { text: label, options: { color: C.data } }], x, y, 216, 68,
      { size: 24, bold: true, align: "center", valign: "middle" });
  }
  text(s, "기사 → 사건 · 날짜별 Top 100 · 약 9분", 481, 893, 515, 28, { size: 19, color: C.muted, align: "center" });

  // AI
  panel(1098, 394, 318, 110, "GMS 전 최종 선정", "검증 · 비용 상한", 30);
  arrow(s, 1190, 527, 1190, 570, C.ai);
  text(s, "월 20건 · 일 2건", 1215, 538, 200, 26, { size: 17, bold: true, color: C.ai });
  solid(1098, 596, 318, 125, C.ai, "GMS", "gpt-5-nano");
  arrow(s, 1257, 742, 1257, 786, C.ai);
  const chips = [["추출", 1110], ["검수", 1216], ["번역", 1322]];
  for (const [label, x] of chips) {
    box(s, x, 812, 82, 52, { fill: C.aiSoft, line: C.aiSoftLine, lineW: 2, radius: 14 });
    text(s, label, x, 812, 82, 52, { size: 22, bold: true, color: C.ai, align: "center", valign: "middle" });
  }
  text(s, "›", 1195, 822, 18, 30, { size: 18, color: C.soft, align: "center" });
  text(s, "›", 1301, 822, 18, 30, { size: 18, color: C.soft, align: "center" });
  text(s, "근거 문장 번호로 기계 검수 · 약 3분", 1064, 895, 386, 28, { size: 19, color: C.muted, align: "center" });

  // Service
  panel(1552, 365, 328, 110, "PostgreSQL", "검증 후 트랜잭션 적재", 30);
  arrow(s, 1716, 498, 1716, 542, C.svc);
  solid(1552, 567, 328, 125, C.svc, "서비스 API", "구간 날짜 겹침으로 조회", 36);
  arrow(s, 1716, 714, 1716, 758, C.svc);
  panel(1552, 783, 328, 110, "백테스트 화면", "급등락 구간별 이슈 Top 3", 30);
  text(s, "즉시 응답 · 조회 시 AI 호출 없음", 1518, 925, 395, 28, { size: 19, color: C.muted, align: "center" });

  // connectors between columns
  for (const [x1, x2, label] of [[416, 472, "다운로드"], [1000, 1056, "JSONL"], [1454, 1510, "번들"]]) {
    arrow(s, x1, 631, x2, 631, "7A7F9A", 3);
    text(s, label, x1 - 10, 652, x2 - x1 + 20, 22, { size: 14, color: C.muted, align: "center" });
  }
}

// ---------- troubleshooting slide helpers ----------
const CARD_Y = 272, CARD_H = 740, LEFT_X = 84, RIGHT_X = 1048, CARD_W = 868;
const IN = 55; // inner padding

function cards(s, problemHeadline, solutionHeadline) {
  box(s, LEFT_X, CARD_Y, CARD_W, CARD_H, { fill: C.white, line: C.badBorder, lineW: 5, radius: 40 });
  box(s, RIGHT_X, CARD_Y, CARD_W, CARD_H, { fill: C.white, line: C.brand, lineW: 5, radius: 40 });
  pill(s, "문제", LEFT_X + IN, CARD_Y + 52, 96, 48, C.bad, 26);
  pill(s, "해결", RIGHT_X + IN, CARD_Y + 52, 96, 48, C.brand, 26);
  text(s, problemHeadline, LEFT_X + IN, CARD_Y + 122, CARD_W - 2 * IN, 50, { size: 35, bold: true, charSpacing: -0.5 });
  text(s, solutionHeadline, RIGHT_X + IN, CARD_Y + 122, CARD_W - 2 * IN, 50, { size: 35, bold: true, charSpacing: -0.5 });
  arrow(s, 978, CARD_Y + 370, 1020, CARD_Y + 370, C.brand, 6);
}

function row(s, cardX, y, num, desc, accent) {
  const x = cardX + IN, w = CARD_W - 2 * IN;
  box(s, x, y, w, 92, { fill: C.panel, line: C.line, lineW: 2, radius: 22 });
  text(s, num, x + 28, y, 280, 92, { size: 30, bold: true, color: accent || C.ink, valign: "middle", charSpacing: -0.5 });
  text(s, desc, x + 300, y, w - 320, 92, { size: 19, color: C.muted, valign: "middle" });
}

function bar(s, cardX, y, label, value, pct, fill) {
  const x = cardX + IN, w = CARD_W - 2 * IN;
  text(s, label, x, y, w - 160, 28, { size: 20, color: C.muted });
  text(s, value, x + w - 200, y, 200, 28, { size: 22, bold: true, align: "right" });
  box(s, x, y + 30, w, 30, { fill: C.panel, line: C.line, lineW: 2, radius: 15 });
  if (pct > 0) box(s, x, y + 30, Math.max(30, w * pct), 30, { fill, radius: 15 });
}

function flow(s, cardX, y, items) {
  let x = cardX + IN;
  items.forEach(([label, w, on], i) => {
    box(s, x, y, w, 46, { fill: on ? C.brand : C.panel, line: on ? undefined : C.line, lineW: 2, radius: 16 });
    text(s, label, x, y, w, 46, { size: 19, bold: true, color: on ? C.white : C.ink, align: "center", valign: "middle" });
    x += w;
    if (i < items.length - 1) { text(s, "›", x, y + 6, 30, 34, { size: 22, bold: true, color: C.brand, align: "center" }); x += 30; }
  });
}

function step(s, y, n, title, desc) {
  const x = RIGHT_X + IN, w = CARD_W - 2 * IN;
  box(s, x, y, w, 116, { fill: C.panel, line: C.line, lineW: 2, radius: 22 });
  s.addShape(pres.shapes.OVAL, { x: I(x + 28), y: I(y + 34), w: I(48), h: I(48), fill: { color: C.brand }, line: { type: "none" } });
  text(s, String(n), x + 28, y + 34, 48, 48, { size: 24, bold: true, color: C.white, align: "center", valign: "middle" });
  text(s, title, x + 96, y + 22, w - 120, 38, { size: 28, bold: true });
  text(s, desc, x + 96, y + 64, w - 120, 30, { size: 21, color: C.muted });
}

function foot(s, str) { text(s, str, 84, 1072, 1832, 24, { size: 17, color: C.soft, align: "right" }); }

// ---------- slide 2: BigQuery ----------
function bigquery() {
  const s = pres.addSlide();
  header(s, { eyebrow: "01 · 데이터 수집·저장", title: "BigQuery 사전 필터", subtitle: "원본을 통째로 받는 대신, 경제·한국 신호가 있는 3%만 골라서 받는다" });
  kpis(s, [{ value: "2.89%", label: "남긴 행 비율", w: 176 }, { value: "10.5초", label: "14일치 필터 쿼리", w: 176 }, { value: "17초", label: "한 달 결과 전송", w: 176 }]);
  cards(s, "원본 ZIP을 전부 받아 HDFS에 저장하는 구조", "GDELT 공개 테이블에서 먼저 거르고 받는다");
  bar(s, LEFT_X, CARD_Y + 205, "11년 GDELT 원본 (압축)", "7.01TB", 1, C.bad);
  bar(s, LEFT_X, CARD_Y + 282, "HDFS 사용 가능 용량", "298GB", 0.043, "CFD3E3");
  row(s, LEFT_X, CARD_Y + 428, "23배 초과", [{ text: "저장 공간이 원본의 " }, { text: "4%", options: { bold: true, color: C.ink } }, { text: " 수준이라 상시 보관 불가" }], C.bad);
  row(s, LEFT_X, CARD_Y + 542, "약 2.7시간", [{ text: "원본 14일치 Spark 처리 (하루 ZIP " }, { text: "192개", options: { bold: true, color: C.ink } }, { text: ")" }]);
  flow(s, RIGHT_X, CARD_Y + 205, [["GDELT 공개 테이블", 182], ["SQL 사전 필터", 144, true], ["GCS export", 136], ["데이터 서버", 122]]);
  row(s, RIGHT_X, CARD_Y + 325, "516만 → 14.9만 행", [{ text: "14일 실측, " }, { text: "2.89%", options: { bold: true, color: C.ink } }, { text: "만 남김" }], C.brand);
  row(s, RIGHT_X, CARD_Y + 439, "20분 → 17초", [{ text: "페이지 단위 API 조회 대신 " }, { text: "GCS로 직접 export", options: { bold: true, color: C.ink } }], C.brand);
  row(s, RIGHT_X, CARD_Y + 553, "불일치 0건", "기존 ZIP 경로와 같은 슬롯 대조, 정책 결과 동일", C.brand);
  foot(s, "BigQuery 공개 데이터셋 gdeltv2.gkg_partitioned · 14일 실측 2024-12-01~14 · 월 전송은 32만 행 기준");
}

// ---------- slide 3: Spark cache ----------
function spark() {
  const s = pres.addSlide();
  header(s, { eyebrow: "02 · Spark 처리", title: "캐시 축출 문제 해결", subtitle: "가장 큰 캐시는 디스크로 보내고 채우고 푸는 순서를 고정해, 원본 파싱을 한 번으로 줄였다" });
  kpis(s, [{ value: "72%", label: "반복 파싱이 쓴 시간", w: 178 }, { value: "3회 → 1회", label: "원본 파싱 횟수", w: 210 }, { value: "1.85배", label: "초당 처리 행 수", w: 176 }]);
  cards(s, "가장 큰 캐시가 메모리를 끝까지 차지함", "큰 캐시는 디스크에, 채우고 푸는 순서는 고정");
  const x0 = LEFT_X + IN, w = CARD_W - 2 * IN, ty = CARD_Y + 205;
  text(s, "2020-04 한 달 Spark 실행", x0, ty, w - 200, 28, { size: 20, color: C.muted });
  text(s, "33분 04초", x0 + w - 200, ty, 200, 28, { size: 22, bold: true, align: "right" });
  const segs = [[22.7, "파싱 7.5분"], [9.3], [24.5, "파싱 8.1분"], [9.3], [24.7, "파싱 8.2분"], [9.5]];
  const gap = 4, usable = w - gap * (segs.length - 1);
  let sx = x0;
  for (const [pct, label] of segs) {
    const sw = usable * pct / 100;
    box(s, sx, ty + 34, sw, 58, { fill: label ? C.bad : "D7DAE8", radius: 12 });
    if (label) text(s, label, sx, ty + 34, sw, 58, { size: 18, bold: true, color: C.white, align: "center", valign: "middle" });
    sx += sw + gap;
  }
  text(s, "같은 원본 파싱 단계가 3번 실행 (셔플 0 · spill 0)", x0, ty + 100, w - 200, 26, { size: 19, color: C.muted });
  text(s, [{ text: "합계 " }, { text: "23.8분", options: { bold: true, color: C.bad, fontSize: PT(22) } }], x0 + w - 200, ty + 98, 200, 28, { size: 19, color: C.muted, align: "right" });
  row(s, LEFT_X, CARD_Y + 365, "원본 문자열 캐시", [{ text: "가장 큰 캐시, " }, { text: "2.4GB", options: { bold: true, color: C.ink } }, { text: " 메모리를 두고 경쟁" }]);
  row(s, LEFT_X, CARD_Y + 479, "끝까지 해제 안 함", [{ text: "모든 캐시가 작업이 끝날 때까지 " }, { text: "함께", options: { bold: true, color: C.ink } }, { text: " 쌓임" }]);
  row(s, LEFT_X, CARD_Y + 593, "원본부터 다시", [{ text: "캐시가 비면 gzip 해제 + JSON 파싱을 " }, { text: "처음부터", options: { bold: true, color: C.ink } }], C.bad);
  step(s, CARD_Y + 249, 1, "원본 캐시를 디스크 전용으로", "메모리 자리싸움에서 빠지고, 재사용은 파싱 없이 읽기만");
  step(s, CARD_Y + 387, 2, "만든 직후 순서대로 채우기", "원본 파싱은 한 번만, 다음 단계는 채워진 캐시에서 이어감");
  step(s, CARD_Y + 525, 3, "다 쓴 뒤 바로 해제", "파생 결과가 확정되면 풀어서 다음 단계에 메모리를 넘김");
  foot(s, "서버 YARN 1 executor · 2 cores · 4g · shuffle 96 · 1.85배는 2020-04 → 2020-05 비교 (입력이 달라 초당 처리 행 수 기준)");
}

// ---------- slide 4: GMS cap ----------
function gms() {
  const s = pres.addSlide();
  header(s, { eyebrow: "03 · GMS 비용", title: "호출 전 후보 상한", subtitle: "모델을 부르기 전에, 정렬된 후보 중 하루 2건 · 월 20건만 넘긴다" });
  kpis(s, [{ value: "1/25", label: "하루 처리 후보", w: 175 }, { value: "27.4", label: "11년 하루 예산 (크레딧)", w: 203 }, { value: "약 22", label: "현재 하루 사용 추정", w: 178 }]);
  cards(s, "후보가 전부 원문 수집 · GMS 호출로 넘어감", "정렬 → 상한 → 예산 차단 순서로 거른다");
  bar(s, LEFT_X, CARD_Y + 205, "GMS 전체 한도 100,000 크레딧 중 14일 실행 소모", "20,900", 0.209, C.bad);
  row(s, LEFT_X, CARD_Y + 333, "2주에 20.9%", [{ text: "이 속도면 11년은커녕 " }, { text: "약 10주", options: { bold: true, color: C.ink } }, { text: "에 한도 소진" }], C.bad);
  row(s, LEFT_X, CARD_Y + 447, "하루 약 50건", [{ text: "14일 동안 후보 " }, { text: "700건", options: { bold: true, color: C.ink } }, { text: "을 모두 처리" }]);
  row(s, LEFT_X, CARD_Y + 561, "하루 27.4 크레딧", "한도 10만 ÷ 11년(3,653일)");
  flow(s, RIGHT_X, CARD_Y + 205, [["하루 후보 1,119행", 166], ["한국 관련성 · 보도 규모 정렬", 240], ["하루 2 · 월 20", 140, true], ["GMS", 78]]);
  row(s, RIGHT_X, CARD_Y + 325, "원문 수집 전 차단", "상한 밖 후보는 기사 본문도 가져오지 않음", C.brand);
  row(s, RIGHT_X, CARD_Y + 439, "최악값 먼저 예약", "호출 전 최대 비용을 잡고, 응답 뒤 정산", C.brand);
  row(s, RIGHT_X, CARD_Y + 553, "캠페인 누적 상한", "여러 달이 한 예산을 공유, 넘으면 호출 없이 멈춤", C.brand);
  foot(s, "현재 수치는 추정치이며 gpt-5-nano 전환(토큰 단가 약 1/4~1/8) 효과 포함 · 상한으로 빠지는 큰 사건은 정렬 기준 변경으로 보완 (계엄 기사 321위 → 1·2위)");
}

overview();
bigquery();
spark();
gms();
pres.writeFile({ fileName: process.argv[2] || "pipeline-troubleshooting.pptx" }).then((f) => console.log("wrote", f));
