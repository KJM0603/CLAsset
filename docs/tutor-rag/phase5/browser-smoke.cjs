// Run against an isolated Vite mock server. API/model responses are fixtures, not live backend evidence.
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const base = process.env.TUTOR_BROWSER_BASE || 'http://127.0.0.1:5179';
const routes = [
  ['C1', '/learning/chapters/1/C1-01'], ['C2_PRE', '/learning/chapters/2/RATE_UP'],
  ['C2_RESULT', '/learning/chapters/2/compare'], ['C3_PRE', '/learning/chapters/3'],
  ['C3_RESULT', '/learning/chapter3/SCENARIO_01/result'],
];
(async () => {
  const browser = await chromium.launch({ headless: true });
  const rows = [];
  try {
    const execution = await (await fetch(base + '/api/tutor/learning/backtests/SCENARIO_01', { method: 'POST' })).json();
    for (const width of [1280, 390]) {
      for (const [mode, route] of routes) {
        const context = await browser.newContext({ viewport: { width, height: 844 } });
        await context.addInitScript((result) => {
          localStorage.setItem('classet.auth', JSON.stringify({ userId: 7, nickname: '검증', accessToken: 'fixture-only' }));
          sessionStorage.setItem('classet.learning.chapter2-last-situation.7', 'RATE_UP');
          sessionStorage.setItem('classet.learning.chapter2-allocation.7.RATE_UP', JSON.stringify({ allocation: { stock: 40, bond: 30, gold: 20, cash: 10 }, selectedReasons: ['분산'], customReasons: [] }));
          sessionStorage.setItem('chapter3:SCENARIO_01:backtest-result', JSON.stringify({ ...result.execution, tutorToken: 'fixture-result-token' }));
        }, execution);
        const page = await context.newPage();
        const errors = [];
        page.on('pageerror', e => errors.push(e.message));
        let requestBody;
        await page.route('**/api/learning/status', r => r.fulfill({ json: { chapters: [1, 2, 3].map(chapterId => ({ chapterId, unlocked: true, completed: true })) } }));
        await page.route('**/api/tutor/learning/capabilities', r => r.fulfill({ json: { tutorAvailable: true } }));
        await page.route('**/api/tutor/learning/turns', r => {
          requestBody = r.request().postDataJSON();
          const scope = { scopeId: mode, intervalId: null, types: [], startDate: null, endDate: null, keyFactId: null, facts: [], explanations: [], misconceptionIds: [], question: { id: 'Q.FREE', text: '궁금한 개념', choices: [] }, limits: [] };
          return r.fulfill({ json: { scope, response: { turnId: 'fixture-turn', source: mode === 'C3_PRE' ? 'REVIEWED_MATERIAL' : 'LLM', scopeId: mode, factIds: [], issueIds: [], explanation: { feedback: '브라우저 검증용 응답', body: '채권에도 위험이 있을 수 있어요.', limit: '실제 모델 응답이 아닙니다.', conceptIds: [], misconceptionIds: [] }, next: null, notice: null, knowledge: { status: 'CITED', corpusVersion: 'fixture', retrieverVersion: 'fixture', references: [{ id: 'N04', title: '채권 위험', limit: '검증용', citations: [{ id: 'SEC', title: '공식 출처', authority: 'government_regulator', url: 'https://www.investor.gov/bonds' }] }] } } } });
        });
        await page.goto(base + route);
        const launcher = page.getByRole('button', { name: 'AI 챗봇 열기', exact: true });
        await launcher.click();
        const dialog = page.getByRole('dialog', { name: '학습 AI 챗봇' });
        await dialog.waitFor();
        await dialog.getByRole('textbox').fill('채권이 무엇인가요?');
        await dialog.getByRole('button', { name: '보내기', exact: true }).click();
        await dialog.getByText('브라우저 검증용 응답', { exact: true }).waitFor();
        assert.equal(requestBody.mode, mode);
        assert.equal('facts' in requestBody, false);
        if (mode === 'C3_RESULT') assert.equal(requestBody.resultToken, 'fixture-result-token');
        await dialog.getByRole('button', { name: '설명 근거 · 채권 위험' }).click();
        assert.equal(await dialog.getByRole('link', { name: '공식 출처' }).getAttribute('href'), 'https://www.investor.gov/bonds');
        const box = await dialog.boundingBox();
        assert(box.x >= 0 && box.x + box.width <= width + 1);
        if (width === 390) assert.equal(await dialog.getAttribute('aria-modal'), 'true');
        if (mode === 'C1') await page.screenshot({ path: path.join(__dirname, `browser-${width}.png`) });
        await dialog.getByRole('button', { name: 'AI 챗봇 닫기' }).click();
        await dialog.waitFor({ state: 'hidden' });
        // Mobile closes must remove inert before returning focus to the launcher.
        const focusRestored = await launcher.evaluate(el => document.activeElement === el);
        let expiredLocksInput = null;
        let disabledHidesLauncher = null;
        if (mode === 'C3_RESULT') {
          await page.route('**/api/tutor/learning/turns', r => r.fulfill({ status: 410, json: { status: 410, code: 'TUTOR_CONTEXT_EXPIRED', message: '전략을 다시 실행해 주세요.' } }));
          await launcher.click();
          await dialog.getByRole('textbox').fill('다시 설명해 주세요');
          await dialog.getByRole('button', { name: '보내기', exact: true }).click();
          await dialog.getByRole('alert').waitFor();
          expiredLocksInput = await dialog.getByRole('textbox').isDisabled();
          assert(expiredLocksInput);
          await dialog.getByRole('button', { name: 'AI 챗봇 닫기' }).click();
          await page.route('**/api/tutor/learning/capabilities', r => r.fulfill({ json: { tutorAvailable: false } }));
          await page.reload();
          await page.getByRole('heading', { name: '당시 정보만 보고 정한 전략은 이렇게 움직였어요' }).waitFor();
          disabledHidesLauncher = await launcher.count() === 0;
          assert(disabledHidesLauncher);
        }
        rows.push({ mode, width, requestMode: requestBody.mode, sourceLink: true, fitsViewport: true, focusRestored, expiredLocksInput, disabledHidesLauncher, pageErrors: errors });
        await context.close();
      }
    }
  } finally {
    await browser.close();
    fs.writeFileSync(path.join(__dirname, 'browser-results.json'), JSON.stringify({ scope: 'Real Chromium UI with fixture API/model responses; not live backend or GMS', rows }, null, 2));
  }
  assert(rows.every(r => r.focusRestored && r.pageErrors.length === 0), 'Focus restoration or page runtime error; see browser-results.json');
  console.log(JSON.stringify({ routes: rows.length, passed: rows.length }));
})().catch(e => { console.error(e); process.exitCode = 1; });
