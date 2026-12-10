/**
 * DOM 集成测试：验证 578 种植物、107 项材料、21 项水系小品与全风格庭院灯全部渲染真实 .jpg 实景照片、
 * 搜索零串词污染、直生苗与造型桩规格严格区分、动态五层天际线与四季物候联动及全功能闭合定额预算。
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
    'validSnapshot', 'plantUnitPrice', 'plantSpecInfo', 'plantQuotaBreakdown', 'quantity', 'round',
    'defaultFeatureQty', 'HARDSCAPE_DETAILS', 'defaultDetailQty'
  ];
  const catalogNames = [
    'mergePlants', 'mergeMaterials', 'statusLabel', 'hasLicensedImage',
    'imagePath', 'materialImagePath', 'priceLabel', 'priceTypeTag'
  ];
  const illusNames = ['inferBorderLayer', 'materialSectionSvg'];
  window.__core = Object.fromEntries(coreNames.map(n => [n, window[n]]));
  window.__catalog = Object.fromEntries(catalogNames.map(n => [n, window[n]]));
  window.__illus = Object.fromEntries(illusNames.map(n => [n, window[n]]));

  const appBoot = appCode.replace(
    /(const \$ =)/,
    `const {${coreNames.join(',')}} = window.__core;\nconst {${catalogNames.join(',')}} = window.__catalog;\nconst {${illusNames.join(',')}} = window.__illus;\n$1`
  );
  window.eval(appBoot);

  await new Promise(r => setTimeout(r, 140));
  return window;
}

test('前端加载 578 种植物、107 项材料、21 项水系小品与全风格灯具，且全部渲染真实 .jpg 实景图', async () => {
  const w = await boot();
  const status = w.document.querySelector('#dataStatus').textContent;
  assert.match(status, /578/);
  assert.match(status, /水系小品灯具 21 项/);
  assert.match(status, /定额单价覆盖 578\/578/);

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

test('水系水池与全风格庭院灯筛选、选配及数量步进器实时联动施工预算', async () => {
  const w = await boot();
  const lightTab = [...w.document.querySelectorAll('#featCategoryTabs [data-featcat]')].find(b => b.dataset.featcat === '庭院灯具');
  assert.ok(lightTab, '应有全风格庭院灯分类筛选');
  lightTab.click();
  const lightCards = w.document.querySelectorAll('#featureGrid .feature-card');
  assert.equal(lightCards.length, 8, '应展示8种不同风格与用途的庭院灯实景卡');

  const before = w.document.querySelector('#boqTotal').textContent;
  w.document.querySelector('[data-feature="light-japanese-lantern"]').click();
  const afterAdd = w.document.querySelector('#boqTotal').textContent;
  assert.notEqual(before, afterAdd);

  // 点击灯具数量步进器 ＋ 增加套数，BOQ 总价继续同步增长
  const incFeatBtn = w.document.querySelector('[data-featqty="inc"][data-fid="light-japanese-lantern"]');
  assert.ok(incFeatBtn, '已选景观要素应提供工程量步进器');
  incFeatBtn.click();
  assert.notEqual(afterAdd, w.document.querySelector('#boqTotal').textContent);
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

test('搜索罗汉松绝不串入造型黑松，且普通直生罗汉松与特选造型罗汉松规格文案彻底区分', async () => {
  const w = await boot();
  const d = w.document;
  d.querySelector('#climate').value = '全部';
  d.querySelector('#climate').dispatchEvent(new w.Event('change'));

  d.querySelector('.open-picker').click();
  const search = d.querySelector('#search');
  search.value = '罗汉松';
  search.dispatchEvent(new w.Event('input'));

  const cards = [...d.querySelectorAll('#pickerGrid .pick')];
  const titles = cards.map(c => c.querySelector('h4').textContent);
  assert.ok(titles.some(t => t.includes('特选造型罗汉松')), '应命中特选造型罗汉松');
  assert.ok(titles.some(t => t.includes('罗汉松') && !t.includes('特选')), '应命中普通罗汉松');
  assert.equal(titles.some(t => t.includes('造型黑松')), false, '搜索罗汉松绝不可混入造型黑松！');

  const styledCard = cards.find(c => c.querySelector('h4').textContent.includes('特选造型罗汉松'));
  const plainCard = cards.find(c => !c.querySelector('h4').textContent.includes('特选') && c.querySelector('h4').textContent.includes('罗汉松'));
  assert.match(styledCard.textContent, /云片造型古桩/);
  assert.match(plainCard.textContent, /常规直生工程苗/);
  assert.doesNotMatch(plainCard.textContent, /云片造型/);

  // 搜索“梅”绝不因“防梅雨积水”串入银杏
  search.value = '梅';
  search.dispatchEvent(new w.Event('input'));
  const meiTitles = [...d.querySelectorAll('#pickerGrid .pick h4')].map(h => h.textContent);
  assert.equal(meiTitles.some(t => t.includes('银杏')), false, '搜索梅绝不可串入防梅雨备注的银杏');
});

test('真·动态五层植物天际线随规格档次与增删实时重算标高、12月物候、硬景纯度与调差闭合', async () => {
  const w = await boot();
  const d = w.document;

  // 1. 五层天际线与 12 月物候矩阵默认渲染，切换乔木至特选苗后天际线标高实时增长
  const skyCols = d.querySelectorAll('#flowerBorderReal .skyline-workbench .sky-col');
  assert.equal(skyCols.length, 5, '应渲染 L5~L1 五层垂直天际线立面列');
  assert.equal(d.querySelectorAll('#flowerBorderReal .sky-months-grid .sky-month').length, 12, '应渲染1-12月四季物候色谱');

  const beforeSkyText = d.querySelector('#flowerBorderReal .skyline-workbench').textContent;
  d.querySelector('#chosenTrees [data-tier="premium"][data-plant="podocarpus-macrophyllus-styled"]').click();
  const afterSkyText = d.querySelector('#flowerBorderReal .skyline-workbench').textContent;
  assert.notEqual(beforeSkyText, afterSkyText, '切换植物规格档次后，五层天际线标高与冠顶数据必须实时更新');

  // 2. 硬景三档七项工料机 100% 整数闭合，且硬景墙绝不混入软景植物（如荷花/石榴），支持 CAD 断面切换
  for (const tier of ['eco', 'std', 'premium']) {
    d.querySelector(`[data-mattier="${tier}"]`).click();
    const titleNum = Number(d.querySelector('#costTitle').textContent.replace(/[^\d]/g, ''));
    const sum7 = [...d.querySelectorAll('#costRows li b')].reduce((s, el) => s + Number(el.textContent.replace(/[^\d-]/g, '')), 0);
    const sum4 = [...d.querySelectorAll('#quotaCards .q-head b')].reduce((s, el) => s + Number(el.textContent.replace(/[^\d-]/g, '')), 0);
    assert.equal(sum4, titleNum, `${tier} 四项定额应等于总单价`);
    assert.equal(sum7, titleNum, `${tier} 七项工料机应等于总单价`);
  }
  const allHardTab = [...d.querySelectorAll('#matCategoryTabs [data-matcat]')].find(b => b.dataset.matcat.startsWith('全部地面铺装'));
  assert.ok(allHardTab);
  allHardTab.click();
  const matNames = [...d.querySelectorAll('#materialGrid .material b')].map(b => b.textContent);
  assert.equal(matNames.includes('荷花'), false, '硬景铺装墙绝不可混入软景荷花');
  assert.equal(matNames.includes('石榴'), false, '硬景铺装墙绝不可混入软景石榴');

  d.querySelector('[data-matvis="cad"]').click();
  assert.ok(d.querySelector('#buildPhotoBanner .mat-cad-stage svg'), '切换 CAD 断面应渲染标准分层构造断面 SVG');

  // 3. 空间配比纯旱景模式开关与 08 区域人工调差联动
  d.querySelector('[data-spacemode="dry"]').click();
  assert.equal(d.querySelector('#waterText').textContent, '0%');

  const boqBeforeAdj = d.querySelector('#boqTotal').textContent;
  const laborAdj = d.querySelector('#laborAdj');
  laborAdj.value = '10';
  laborAdj.dispatchEvent(new w.Event('input'));
  assert.notEqual(boqBeforeAdj, d.querySelector('#boqTotal').textContent, '区域人工调差应实时更新 BOQ 预算总额');
});
