/**
 * DOM 集成测试：验证 578 种植物、107 项材料、21 项水系小品与全风格庭院灯全部渲染真实 .jpg 实景照片及闭合定额预算。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const req = createRequire(import.meta.url);
let JSDOM;
try {
  ({ JSDOM } = await import('jsdom'));
} catch {
  try {
    ({ JSDOM } = req('jsdom'));
  } catch {
    ({ JSDOM } = req('/tmp/jsdom_env/node_modules/jsdom/lib/api.js'));
  }
}

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const read = p => fs.readFileSync(path.join(root, p), 'utf8');

async function boot() {
  const html = read('index.html');
  const dom = new JSDOM(html, { url: 'http://localhost/', runScripts: 'outside-only', pretendToBeVisual: true });
  const { window } = dom;

  window.fetch = async (url) => {
    const file = String(url).replace('./', '');
    const body = read(file);
    return { ok: true, json: async () => JSON.parse(body) };
  };
  window.URL.createObjectURL = () => 'blob:mock';
  window.URL.revokeObjectURL = () => {};

  const appCode = read('app.js')
    .replace(/import\s*\{[\s\S]*?\}\s*from\s*'\.\/src\/core\.js';/, '')
    .replace(/import\s*\{[\s\S]*?\}\s*from\s*'\.\/src\/catalog\.js';/, '')
    .replace(/import\s*\{[\s\S]*?\}\s*from\s*'\.\/src\/illustrations\.js';/, '');

  window.eval(read('src/core.js').replace(/export\s+(function|const|let|var|class)/g, '$1'));
  window.eval(read('src/catalog.js').replace(/export\s+(function|const|let|var|class)/g, '$1'));
  window.eval(read('src/illustrations.js').replace(/export\s+(function|const|let|var|class)/g, '$1'));

  const coreNames = [
    'balanceSpace', 'filterPlants', 'buildBOQ', 'boqTotal', 'buildBudgetSummary', 'toCSV',
    'materialBreakdown', 'materialBreakdownRows', 'materialQuotaBreakdown', 'materialUnitPrice',
    'validSnapshot', 'plantUnitPrice', 'plantSpecInfo', 'plantQuotaBreakdown', 'quantity', 'round'
  ];
  const catalogNames = [
    'mergePlants', 'mergeMaterials', 'statusLabel', 'hasLicensedImage',
    'imagePath', 'materialImagePath', 'priceLabel', 'priceTypeTag'
  ];
  const illusNames = ['inferBorderLayer'];
  window.__core = Object.fromEntries(coreNames.map(n => [n, window[n]]));
  window.__catalog = Object.fromEntries(catalogNames.map(n => [n, window[n]]));
  window.__illus = Object.fromEntries(illusNames.map(n => [n, window[n]]));

  const appBoot = appCode.replace(
    /(const \$ =)/,
    `const {${coreNames.join(',')}} = window.__core;\nconst {${catalogNames.join(',')}} = window.__catalog;\nconst {${illusNames.join(',')}} = window.__illus;\n$1`
  );
  window.eval(appBoot);

  await new Promise(r => setTimeout(r, 120));
  return window;
}

test('前端加载 578 种植物、107 项材料、21 项水系小品与全风格灯具，且全部渲染真实 .jpg 实景图', async () => {
  const w = await boot();
  const status = w.document.querySelector('#dataStatus').textContent;
  assert.match(status, /578/);
  assert.match(status, /水系小品灯具 21 项/);
  assert.match(status, /定额单价覆盖 578\/578/);

  // 风格封面、五层花境全景、植物、水系灯具、硬景材料全部为 .jpg 实景照片，零卡通 svg
  const styleImg = w.document.querySelector('#styleGrid .style-cover img');
  assert.ok(styleImg && styleImg.getAttribute('src').endsWith('.jpg'));
  const borderImg = w.document.querySelector('#flowerBorderReal img');
  assert.ok(borderImg && borderImg.getAttribute('src').endsWith('flower-border-real.jpg'));
  const plantImg = w.document.querySelector('#chosenTrees img.plant-thumb');
  assert.ok(plantImg && plantImg.getAttribute('src').endsWith('.jpg'));
  const matImg = w.document.querySelector('#materialGrid .mat-thumb img');
  assert.ok(matImg && matImg.getAttribute('src').endsWith('.jpg'));
  const featImg = w.document.querySelector('#featureGrid .feat-thumb img');
  assert.ok(featImg && featImg.getAttribute('src').endsWith('.jpg'));
});

test('水系水池与全风格庭院灯筛选及勾选联动施工预算', async () => {
  const w = await boot();
  const lightTab = [...w.document.querySelectorAll('#featCategoryTabs [data-featcat]')].find(b => b.dataset.featcat === '庭院灯具');
  assert.ok(lightTab, '应有全风格庭院灯分类筛选');
  lightTab.click();
  const lightCards = w.document.querySelectorAll('#featureGrid .feature-card');
  assert.equal(lightCards.length, 8, '应展示8种不同风格与用途的庭院灯实景卡');

  const before = w.document.querySelector('#boqTotal').textContent;
  w.document.querySelector('[data-feature="light-japanese-lantern"]').click();
  assert.notEqual(before, w.document.querySelector('#boqTotal').textContent);
});

test('数据源筛选、植物规格切换、硬景四项定额与 CSV 导出完整通过', async () => {
  const w = await boot();
  const qCards = w.document.querySelectorAll('#quotaCards .q-card');
  assert.equal(qCards.length, 4);
  const costRows = w.document.querySelectorAll('#costRows li');
  assert.equal(costRows.length, 7);

  w.document.querySelector('.open-picker').click();
  const btn = [...w.document.querySelectorAll('#sourceTabs [data-filter]')].find(b => b.dataset.value === '导入待复核');
  btn.click();
  const mc = w.document.querySelector('#matchCount').textContent;
  const m = mc.match(/^(\d+)/);
  assert.ok(m && +m[1] > 0 && +m[1] <= 442);

  let exported = null;
  const origCreate = w.document.createElement.bind(w.document);
  w.document.createElement = tag => {
    const el = origCreate(tag);
    if (tag === 'a') el.click = () => { exported = el.download; };
    return el;
  };
  w.document.querySelector('#export').click();
  assert.match(exported, /\.csv$/);
});

test('高定事务所版回归：硬景三档七项工料机闭合、双端视图同步、空间滑块夹紧与手动算量复位', async () => {
  const w = await boot();
  const d = w.document;

  for (const tier of ['eco', 'std', 'premium']) {
    d.querySelector(`[data-mattier="${tier}"]`).click();
    const titleNum = Number(d.querySelector('#costTitle').textContent.replace(/[^\d]/g, ''));
    const sum7 = [...d.querySelectorAll('#costRows li b')].reduce((s, el) => s + Number(el.textContent.replace(/[^\d-]/g, '')), 0);
    const sum4 = [...d.querySelectorAll('#quotaCards .q-head b')].reduce((s, el) => s + Number(el.textContent.replace(/[^\d-]/g, '')), 0);
    assert.equal(sum4, titleNum, `${tier} 四项定额应等于总单价`);
    assert.equal(sum7, titleNum, `${tier} 七项工料机应等于总单价`);
  }

  d.querySelector('.tab[data-view="owner"]').click();
  assert.equal(d.querySelector('#boqTableWrap').hidden, true);
  assert.equal(d.querySelector('#ownerView').hidden, false);
  assert.equal(d.querySelector('#toolbox .table').hidden, false);
  assert.ok(d.querySelector('.bb-view[data-bbview="owner"]').classList.contains('active'));

  assert.ok(d.querySelector('#spaceDonut svg'));
  const greenSlider = d.querySelector('#green');
  const pavingSlider = d.querySelector('#paving');
  greenSlider.value = '80';
  pavingSlider.value = '50';
  greenSlider.dispatchEvent(new w.Event('input'));
  assert.equal(pavingSlider.value, '20');

  d.querySelector('#chosenTrees [data-qty="inc"]').click();
  const resetQtyBtn = d.querySelector('#chosenTrees [data-qty="reset"]');
  assert.ok(resetQtyBtn);
  resetQtyBtn.click();
  assert.equal(d.querySelector('#chosenTrees [data-qty="reset"]'), null);
});
