// 백테스트 API 부하 흐름 (05 §20). 실행은 Infra/scripts/k6-run.sh 가 한다.
//
// 가짜 사용자(VU) 한 명이 반복하는 것:
//   무작위 1년 구간 고르기 → ETF 목록 조회 → ETF 1~3개 고르고 금액 나누기 → 백테스트 실행(201)
//   → 결과 이슈 조회 → 결과 그래프 조회 → 1~2초 쉬기
//   COMPARISON_GRAPHS=1 이면 그래프 다음에 비교 전략 목록을 받아 비교 그래프까지 조회한다
//   (화면에서 비교선 겹쳐 보기를 모두 누른 경우. 기본 0 은 2026-09-17 첫 측정과 같은 흐름)
// setup() 이 VU 수만큼 가입한다. 이메일이 k6-<RUN_ID>-<n>@classet.invalid 라 끝난 뒤 cleanup.sql 로 지운다.
import http from 'k6/http';
import { check, sleep } from 'k6';

const BASE = __ENV.BASE_URL || 'http://backend:8080';
const VUS = Number(__ENV.VUS || 10);
const DURATION = __ENV.DURATION || '90s'; // 램프 15s + 15s 를 더해 총 2분 이내 (02 측정 규칙)
const RUN_ID = __ENV.RUN_ID || String(Date.now());
const PASSWORD = 'k6-load-test-pw!'; // 가입 규칙: 8자 이상. 비밀값 아님 (테스트 계정은 실행 뒤 삭제)
const TOTAL_AMOUNT = 10000000; // 1,000만 원. 엔진 허용 범위 10만~10억, 만 원 단위

// 엔진 지원 기간 2015-03-01 ~ 2026-07-31, 최소 1년 (Back/backtest-engine EngineConfig)
const SUPPORT_START = new Date('2015-03-01');
const LAST_START = new Date('2025-06-30'); // +1년이 2026-07-31 안에 들어오는 마지막 시작일
// 시작일 기준 목록에 있어도 구간 끝까지 데이터가 없는 ETF 가 있다(상장폐지 등).
// 이 날짜에도 살아 있는 ETF 와 교집합을 취해 400(INCOMPLETE_PRICE_DATA)을 피한다.
// 2026-09-17 오후부터 목록 API 는 endDate 가 필수이고 구간 전체에 데이터가 있는 종목만 준다.
// 교집합은 첫 측정(2026-09-17 오전)과 종목을 고르는 범위를 맞추려고 그대로 둔다
const ACTIVE_CHECK_DATE = '2026-07-01';
const SUPPORT_END = '2026-07-31';
// 비교 포트폴리오의 일별 값은 저장하지 않고 그래프를 조회할 때 다시 계산한다
// (Back/docs/comparison-graph-recalculation.md). 그 조회 비용을 따로 잴 때만 켠다
const COMPARISON_GRAPHS = __ENV.COMPARISON_GRAPHS === '1';

export const options = {
  scenarios: {
    backtest: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: [
        { duration: '15s', target: VUS },
        { duration: DURATION, target: VUS },
        { duration: '15s', target: 0 },
      ],
      gracefulRampDown: '10s',
    },
  },
  // 잠정 기준. 01 §11 응답 시간 기준이 확정되면 바꾼다
  thresholds: {
    http_req_failed: ['rate<0.01'],
    'http_req_duration{name:backtest}': ['p(95)<3000'],
    'http_req_duration{name:graph}': ['p(95)<1000'],
    ...(COMPARISON_GRAPHS ? { 'http_req_duration{name:graph_comparison}': ['p(95)<1000'] } : {}),
  },
};

const JSON_HEADERS = { 'Content-Type': 'application/json' };
const auth = (token) => ({ headers: { ...JSON_HEADERS, Authorization: `Bearer ${token}` } });
const fmt = (d) => d.toISOString().slice(0, 10);

function randomWindow() {
  const span = LAST_START.getTime() - SUPPORT_START.getTime();
  const start = new Date(SUPPORT_START.getTime() + Math.floor(Math.random() * span));
  const end = new Date(start);
  end.setUTCFullYear(end.getUTCFullYear() + 1);
  return { startDate: fmt(start), endDate: fmt(end) };
}

/** total 을 n 개로 나눈다. 각 몫은 1만 원 이상·만 원 단위, 합은 정확히 total (서버가 합계를 검증한다) */
function splitAmount(total, n) {
  const units = total / 10000;
  const cuts = new Set();
  while (cuts.size < n - 1) cuts.add(1 + Math.floor(Math.random() * (units - 1)));
  const points = [0, ...[...cuts].sort((a, b) => a - b), units];
  return points.slice(1).map((p, i) => (p - points[i]) * 10000);
}

export function setup() {
  const tokens = [];
  for (let i = 0; i < VUS; i++) {
    const email = `k6-${RUN_ID}-${i}@classet.invalid`;
    let res = http.post(
      `${BASE}/api/auth/signup`,
      JSON.stringify({ email, nickname: 'k6부하', password: PASSWORD }),
      { headers: JSON_HEADERS, tags: { name: 'signup' } },
    );
    if (res.status === 409) {
      // 같은 RUN_ID 로 다시 돌린 경우. 가입 대신 로그인
      res = http.post(
        `${BASE}/api/auth/login`,
        JSON.stringify({ email, password: PASSWORD }),
        { headers: JSON_HEADERS, tags: { name: 'login' } },
      );
    }
    if (res.status !== 200) throw new Error(`setup: 사용자 ${i} 준비 실패 ${res.status} ${res.body}`);
    tokens.push(res.json('accessToken'));
  }

  const active = http.get(
    `${BASE}/api/rehearsal/asset?type=ETF&startDate=${ACTIVE_CHECK_DATE}&endDate=${SUPPORT_END}`,
    { ...auth(tokens[0]), tags: { name: 'asset' } },
  );
  if (active.status !== 200) throw new Error(`setup: ETF 목록 실패 ${active.status} ${active.body}`);
  const activeCodes = active.json().map((a) => a.code);
  if (activeCodes.length === 0) throw new Error('setup: 활성 ETF 가 없다');
  return { tokens, activeCodes };
}

export default function (data) {
  const token = data.tokens[(__VU - 1) % data.tokens.length];
  const active = new Set(data.activeCodes);
  const { startDate, endDate } = randomWindow();

  const assetRes = http.get(
    `${BASE}/api/rehearsal/asset?type=ETF&startDate=${startDate}&endDate=${endDate}`,
    { ...auth(token), tags: { name: 'asset' } },
  );
  check(assetRes, { 'asset 200': (r) => r.status === 200 });
  const codes = (assetRes.status === 200 ? assetRes.json() : [])
    .map((a) => a.code)
    .filter((c) => active.has(c));
  if (codes.length === 0) {
    sleep(1);
    return;
  }

  const n = Math.min(codes.length, 1 + Math.floor(Math.random() * 3));
  const picked = [...codes].sort(() => Math.random() - 0.5).slice(0, n);
  const parts = splitAmount(TOTAL_AMOUNT, n);
  const body = JSON.stringify({
    totalAmount: TOTAL_AMOUNT,
    startDate,
    endDate,
    etf: picked.map((code, i) => ({ code, amount: parts[i] })),
    stocks: [],
    bondAmount: 0,
    goldAmount: 0,
    cashAmount: 0,
  });
  const bt = http.post(`${BASE}/api/rehearsal/backtest`, body, { ...auth(token), tags: { name: 'backtest' } });
  if (!check(bt, { 'backtest 201': (r) => r.status === 201 })) {
    console.warn(`backtest ${bt.status} ${startDate}~${endDate} [${picked}] ${String(bt.body).slice(0, 200)}`);
    sleep(1);
    return;
  }

  const portfolioId = bt.json('portfolioId');
  const issues = http.get(`${BASE}/api/result/issues?portfolioId=${portfolioId}`, { ...auth(token), tags: { name: 'issues' } });
  check(issues, { 'issues 200': (r) => r.status === 200 });
  const graph = http.get(`${BASE}/api/result/graph?portfolioId=${portfolioId}`, { ...auth(token), tags: { name: 'graph' } });
  check(graph, { 'graph 200': (r) => r.status === 200 });
  if (COMPARISON_GRAPHS) viewComparisonGraphs(token, portfolioId);

  sleep(1 + Math.random());
}

/**
 * 결과 화면의 비교 전략 목록을 받고, 비교선 겹쳐 보기를 전부 누른 것처럼 비교 그래프를 차례로 조회한다.
 * 다시 계산한 그래프가 저장된 요약(실제 기간·마지막 평가금액)과 같은지도 함께 본다.
 */
function viewComparisonGraphs(token, portfolioId) {
  const res = http.get(`${BASE}/api/result/comparison?portfolioId=${portfolioId}`, { ...auth(token), tags: { name: 'comparison' } });
  if (!check(res, { 'comparison 200': (r) => r.status === 200 })) return;

  for (const c of res.json('comparisons') || []) {
    const id = c.portfolio.portfolioId;
    const graph = http.get(`${BASE}/api/result/graph?portfolioId=${id}`, { ...auth(token), tags: { name: 'graph_comparison' } });
    check(graph, {
      'graph_comparison 200': (r) => r.status === 200,
      'graph_comparison = summary': (r) => {
        if (r.status !== 200) return false;
        const body = r.json();
        const last = body.points[body.points.length - 1];
        return (
          body.portfolioId === id &&
          body.actualStartDate === c.result.actualStartDate &&
          body.actualEndDate === c.result.actualEndDate &&
          last !== undefined &&
          last.value === c.result.finalValue
        );
      },
    });
  }
}
