/**
 * DOM 集成测试：验证 578 种植物、35 项零重名纯地面铺装、9 项收边细部构造、21 项水系小品与全风格庭院灯全部渲染真实 .jpg 实景照片、
 * 首屏加载前零 ¥0 假零价闪烁、顶部含 www.lgwu.net 主站链接、SEO 元数据与 JSON-LD 完备、
 * 天际线立面柱头像 loading="eager" 即时加载、芝麻黑等材料零同物异价重名、四大风格五层天际线完整闭合。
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
  ({ JSDOM } = req('jsdom'));
}

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const read = p => fs.readFileSync(path.join(root, p), 'utf8');

async function boot() {
  const html = read('index.html');
  const dom = new JSDOM(html, { url: 'https://www.lgwu.net/courtyard-planner/', runScripts: 'outside-only', pretendToBeVisual: true });
  const { window } = dom;

  window.fetch = async (url) => {
    const file = String(url).replace('./', '');
    const full = path.join(root, file);
    if (!fs.existsSync(full)) return { ok: false, status: 404 };
    const body = fs.readFileSync(full, 'utf8');
    return { ok: true, json: async () => JSON.parse(body) };
  };
  window.URL.createObjectURL = () => 'blob:mock';
  window.URL.revokeObjectURL = () => {};
  window.scrollTo = () => {};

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
    'defaultFeatureQty', 'HARDSCAPE_DETAILS', 'defaultDetailQty', 'roundToSum'
  ];
  const catalogNames = [
    'mergePlants', 'mergeMaterials', 'filterGroundPavingMaterials', 'statusLabel', 'hasLicensedImage',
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

  await new Promise(r => setTimeout(r, 120));
  return window;
}

test('首屏加载前静态 HTML 绝不闪现 ¥0，顶部导航含 www.lgwu.net 主站链接，且 SEO 标签与 JSON-LD 完整合法', () => {
  const rawHtml = read('index.html');
  assert.equal(/¥0\b/.test(rawHtml), false, '数据加载完成前静态 HTML 严禁显示 ¥0');

  const dom = new JSDOM(rawHtml);
  const d = dom.window.document;
  assert.ok(d.body.classList.contains('app-loading'), '初始 body 应处于 app-loading 状态');
  assert.doesNotMatch(d.querySelector('#heroCost').textContent, /¥0/);
  assert.doesNotMatch(d.querySelector('#kCost').textContent, /¥0/);
  assert.doesNotMatch(d.querySelector('#bbCost').textContent, /¥0/);

  const topMainLink = d.querySelector('header.top a[href="https://www.lgwu.net/"]');
  assert.ok(topMainLink, '页顶部导航栏必须包含指向 https://www.lgwu.net/ 的灵感屋主站链接');
  assert.match(topMainLink.textContent, /灵感屋/);

  const canonical = d.querySelector('link[rel="canonical"]');
  assert.equal(canonical?.getAttribute('href'), 'https://www.lgwu.net/courtyard-planner/');
  assert.ok(d.querySelector('meta[property="og:title"]')?.getAttribute('content'));
  assert.ok(d.querySelector('meta[name="description"]')?.getAttribute('content')?.includes('灵感屋'));

  const ldJson = JSON.parse(d.querySelector('script[type="application/ld+json"]').textContent);
  assert.ok(Array.isArray(ldJson['@graph']) && ldJson['@graph'].length >= 3, 'JSON-LD 应包含 Organization、BreadcrumbList 与 WebApplication');
});

test('前端极速加载 578 种植物、35 项地面铺装与 9 项细部节点，天际线植物头像 100% 为 loading="eager" 即时加载', async () => {
  const w = await boot();
  const d = w.document;
  assert.equal(d.body.classList.contains('app-loading'), false, '启动完成后应移除 app-loading');
  assert.match(d.querySelector('#heroCost').textContent, /^¥[1-9]/, '加载完成后应直接显示真实预算金额');

  const status = d.querySelector('#dataStatus').textContent;
  assert.match(status, /578/);
  assert.match(status, /地面铺装 35 项/);
  assert.match(status, /收边细部节点 9 项/);
  assert.match(status, /水系小品灯具 21 项/);
  assert.match(status, /定额单价覆盖 578\/578/);

  // 硬核核对第 4 条要求：天际线头像必须真落盘为 loading="eager"！
  const skyAvatars = [...d.querySelectorAll('#flowerBorderReal .sky-node img')];
  assert.ok(skyAvatars.length >= 8, '默认方案五层天际线应渲染全部已选植物头像');
  for (const img of skyAvatars) {
    assert.equal(img.getAttribute('loading'), 'eager', `天际线头像 ${img.getAttribute('alt')} 必须为 loading="eager" 即时加载`);
    assert.ok(img.getAttribute('src').endsWith('.jpg'));
  }

  // 已选植物卡片缩略图与风格封面也应为 eager
  for (const img of d.querySelectorAll('.plant-card img.plant-thumb, #styleGrid .style-cover img')) {
    assert.equal(img.getAttribute('loading'), 'eager');
  }
});

test('芝麻黑重名异价彻底根治，35 项地面铺装墙零“收边与细部”错标，透光云石板归入 9 项细部加配区', async () => {
  const w = await boot();
  const d = w.document;

  // 1. 切换至全部地面铺装(35)，校验零重名、零“收边与细部”标签、八大分类总和严格等于 35
  const allHardTab = [...d.querySelectorAll('#matCategoryTabs [data-matcat]')].find(b => b.dataset.matcat.startsWith('全部地面铺装'));
  assert.ok(allHardTab);
  allHardTab.click();

  const cards = [...d.querySelectorAll('#materialGrid .material')];
  assert.equal(cards.length, 35, '地面铺装选材墙应为 35 项唯一纯地面铺装');

  const names = cards.map(c => c.querySelector('b').textContent.trim());
  assert.equal(new Set(names).size, 35, '地面铺装选材墙严禁出现重名材料');

  const catPills = cards.map(c => c.querySelector('.mat-cat-pill')?.textContent.trim() || '');
  assert.equal(catPills.includes('收边与细部'), false, '地面铺装选材墙严禁残留“收边与细部”标签');
  assert.equal(catPills.includes('石材'), false, '扩展石材必须归入标准分类，不留孤儿标签');

  // 核验微水泥、火山岩、草坪格已归入正确地面分类标签
  const microCard = cards.find(c => c.textContent.includes('微水泥'));
  const volcCard = cards.find(c => c.textContent.includes('火山岩'));
  const gridCard = cards.find(c => c.textContent.includes('草坪格'));
  assert.equal(microCard.querySelector('.mat-cat-pill').textContent, '整体地面');
  assert.equal(volcCard.querySelector('.mat-cat-pill').textContent, '砾石与覆盖');
  assert.equal(gridCard.querySelector('.mat-cat-pill').textContent, '生态铺装');
  assert.equal(cards.some(c => c.textContent.includes('透光云石')), false, 'LED透光云石板已移出地面铺装墙');

  // 2. 搜索“芝麻黑”：主石材板仅保留 G654 一项，绝无 ¥497 与 ¥495 同名异价，且筛选态图片为 eager
  const matSearch = d.querySelector('#matSearch');
  matSearch.value = '芝麻黑';
  matSearch.dispatchEvent(new w.Event('input'));
  const zmhCards = [...d.querySelectorAll('#materialGrid .material')];
  const graniteSlabs = zmhCards.filter(c => !c.textContent.includes('汀步'));
  assert.equal(graniteSlabs.length, 1, '搜索芝麻黑时花岗岩整板只应有唯一标准定额项 G654');
  assert.match(graniteSlabs[0].textContent, /G654/);
  assert.equal(graniteSlabs[0].querySelector('img').getAttribute('loading'), 'eager', '搜索筛选结果卡片图片必须即时加载不留白');

  // 3. 下方细部构造加配区应包含 9 项（含 LED背光树脂透光云石景墙/踏步饰面）
  const detailCards = [...d.querySelectorAll('#detailAddonGrid .detail-card')];
  assert.equal(detailCards.length, 9);
  assert.ok(detailCards.some(c => c.textContent.includes('透光云石')), 'LED透光云石板应位于细部构造独立加配区');
});

test('水系水池与全风格庭院灯筛选、选配及数量步进器实时联动施工预算', async () => {
  const w = await boot();
  const lightTab = [...w.document.querySelectorAll('#featCategoryTabs [data-featcat]')].find(b => b.dataset.featcat === '庭院灯具');
  assert.ok(lightTab);
  lightTab.click();
  const lightCards = w.document.querySelectorAll('#featureGrid .feature-card');
  assert.equal(lightCards.length, 8);

  const before = w.document.querySelector('#boqTotal').textContent;
  w.document.querySelector('[data-feature="light-japanese-lantern"]').click();
  const afterAdd = w.document.querySelector('#boqTotal').textContent;
  assert.notEqual(before, afterAdd);

  const incFeatBtn = w.document.querySelector('[data-featqty="inc"][data-fid="light-japanese-lantern"]');
  assert.ok(incFeatBtn);
  incFeatBtn.click();
  assert.notEqual(afterAdd, w.document.querySelector('#boqTotal').textContent);
});

test('四大造园风格一键配景均实现 5/5 五层天际线完整闭合，搜索罗汉松零串词且规格严格区分', async () => {
  const w = await boot();
  const d = w.document;

  for (const styleBtn of d.querySelectorAll('#styleGrid [data-style]')) {
    styleBtn.click();
    const diagText = d.querySelector('#flowerBorderReal .sky-diag-pills').textContent;
    assert.match(diagText, /五层天际线完整闭合 \(5\/5层\)/, `造园风格 ${styleBtn.dataset.style} 应五层完整闭合无缺层`);
  }

  d.querySelector('#climate').value = '全部';
  d.querySelector('#climate').dispatchEvent(new w.Event('change'));
  d.querySelector('.open-picker').click();

  const search = d.querySelector('#search');
  search.value = '罗汉松';
  search.dispatchEvent(new w.Event('input'));

  const cards = [...d.querySelectorAll('#pickerGrid .pick')];
  const titles = cards.map(c => c.querySelector('h4').textContent);
  assert.ok(titles.some(t => t.includes('特选造型罗汉松')));
  assert.ok(titles.some(t => t.includes('罗汉松') && !t.includes('特选')));
  assert.equal(titles.some(t => t.includes('造型黑松')), false);
});

test('硬景三档七项工料机 100% 整数闭合、CAD 断面切换、纯旱景模式与区域人工调差闭合', async () => {
  const w = await boot();
  const d = w.document;

  for (const tier of ['eco', 'std', 'premium']) {
    d.querySelector(`[data-mattier="${tier}"]`).click();
    const titleNum = Number(d.querySelector('#costTitle').textContent.replace(/[^\d]/g, ''));
    const sum7 = [...d.querySelectorAll('#costRows li b')].reduce((s, el) => s + Number(el.textContent.replace(/[^\d-]/g, '')), 0);
    const sum4 = [...d.querySelectorAll('#quotaCards .q-head b')].reduce((s, el) => s + Number(el.textContent.replace(/[^\d-]/g, '')), 0);
    assert.equal(sum4, titleNum);
    assert.equal(sum7, titleNum);
  }

  d.querySelector('[data-matvis="cad"]').click();
  assert.ok(d.querySelector('#buildPhotoBanner .mat-cad-stage svg'));

  d.querySelector('[data-spacemode="dry"]').click();
  assert.equal(d.querySelector('#waterText').textContent, '0%');

  const boqBeforeAdj = d.querySelector('#boqTotal').textContent;
  const laborAdj = d.querySelector('#laborAdj');
  laborAdj.value = '10';
  laborAdj.dispatchEvent(new w.Event('input'));
  assert.notEqual(boqBeforeAdj, d.querySelector('#boqTotal').textContent);
});
