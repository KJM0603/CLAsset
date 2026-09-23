// Real Chromium rendering; all API responses are fixtures, not deployment evidence.
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const base = 'http://127.0.0.1:5179';
const policy = {
  id: 'PRICE_RATIO_NO_SEPARATE_COST_V1', status: 'RECORDED', details: [
    '주식·ETF는 입력 가격의 변화를 사용하며, 엔진이 배당금을 별도로 더하거나 재투자하지 않아요.',
    '거래 수수료·세금을 별도로 차감하지 않아요. 리밸런싱 매매금액도 비용으로 차감하지 않아요.',
    '채권은 입력 지수의 변화를 사용하고, 현금은 입력 금리에 따른 세전 이자를 계산해요.'
  ], limit: '입력 가격·지수에 배당이나 비용이 이미 반영됐는지는 별도 확인이 필요해요. 배당 포함 총수익이나 모든 비용을 뺀 수익률로 단정할 수 없어요.'
};
const educational = { id: 'EDUCATIONAL_WEIGHTED_REACTION_V1', status: 'RECORDED',
  details: ['교육용 반응표의 수익률을 자산 비중대로 더한 결과예요. 실제 시장 수익률이 아니에요.',
    '배당금 재투자나 거래 수수료·세금 차감을 별도로 계산하지 않아요.'],
  limit: '교육용 반응표로 실제 배당 포함 수익이나 비용 차감 후 수익을 확인할 수는 없어요.' };
(async () => {
  const browser = await chromium.launch({ headless: true });
  const rows = [];
  try {
    const c3 = (await (await fetch(base + '/api/tutor/learning/backtests/SCENARIO_01', { method: 'POST' })).json()).execution;
    for (const width of [390, 1280]) for (const recorded of [false, true]) for (const mode of ['C2', 'C3', 'LAB']) {
      const context = await browser.newContext({ viewport: { width, height: 844 } });
      const result = structuredClone(c3);
      if (recorded) result.result.versions.calculationPolicy = policy;
      await context.addInitScript(result => {
        localStorage.setItem('classet.auth', JSON.stringify({ userId: 7, nickname: '검증', accessToken: 'fixture-only' }));
        sessionStorage.setItem('classet.learning.chapter2-last-situation.7', 'RATE_UP');
        sessionStorage.setItem('classet.learning.chapter2-allocation.7.RATE_UP', JSON.stringify({ allocation: { stock: 40, bond: 30, gold: 20, cash: 10 }, selectedReasons: ['분산'], customReasons: [] }));
        sessionStorage.setItem('chapter3:SCENARIO_01:backtest-result', JSON.stringify(result));
      }, result);
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', e => errors.push(e.message));
      await page.route('**/api/learning/status', r => r.fulfill({ json: { chapters: [1,2,3].map(chapterId => ({ chapterId, unlocked: true, completed: true })) } }));
      await page.route('**/api/tutor/learning/capabilities', r => r.fulfill({ json: { tutorAvailable: false } }));
      await page.route('**/api/result/interpretation?*', async r => {
        const data = await (await r.fetch()).json();
        data.capabilities.tutorAvailable = false;
        await r.fulfill({ json: data });
      });
      if (recorded) {
        await page.route('**/api/result/load?*', async r => {
          const data = await (await r.fetch()).json();
          data.result.versions.calculationPolicy = policy;
          await r.fulfill({ json: data });
        });
        await page.route('**/api/learning/chapters/2/allocation', async r => {
          const data = await (await r.fetch()).json();
          data.calculationPolicy = educational;
          await r.fulfill({ json: data });
        });
      }
      const route = mode === 'C2' ? '/learning/chapters/2/compare' : mode === 'C3' ? '/learning/chapter3/SCENARIO_01/result' : '/rehearsal/result/1';
      await page.goto(base + route);
      const notice = page.getByRole('region', { name: '이 결과의 계산 기준' });
      await notice.waitFor();
      assert((await notice.innerText()).includes(recorded ? '계산 기준 · 기록됨' : '계산 기준 · 확인 필요'));
      await notice.evaluate(el => window.scrollTo({ top: window.scrollY + el.getBoundingClientRect().top - 80, behavior: 'instant' }));
      const box = await notice.boundingBox();
      assert(box.x >= 0 && box.x + box.width <= width + 1);
      assert(box.y >= 0 && box.y + box.height <= (width === 390 ? 650 : 844), 'notice must be readable above fixed navigation after scrolling');
      assert.equal(await page.getByRole('button', { name: 'AI 챗봇 열기', exact: true }).count(), 0);
      if (mode === 'C3' && recorded) await page.screenshot({ path: path.join(__dirname, `policy-${width}.png`) });
      assert.equal(errors.length, 0);
      rows.push({ mode, width, recorded, fitsViewport: true, visibleWithAiDisabled: true, pageErrors: errors });
      await context.close();
    }
  } finally {
    await browser.close();
    fs.writeFileSync(path.join(__dirname, 'browser-results.json'), JSON.stringify({ scope: 'Chromium UI / fixture API, not real backend or GMS', rows }, null, 2));
  }
  assert.equal(rows.length, 12);
  console.log(JSON.stringify({ cases: rows.length, passed: rows.length }));
})().catch(e => { console.error(e); process.exitCode = 1; });
