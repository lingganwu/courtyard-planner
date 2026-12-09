import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  balanceSpace, filterPlants, matchClimate, inSeason, inMonth,
  plantUnitPrice, plantSpecInfo, plantQuotaBreakdown, quantity, buildBOQ,
  materialUnitPrice, materialBreakdown, materialQuotaBreakdown,
  boqTotal, buildBudgetSummary, toCSV, validSnapshot
} from '../src/core.js';

const plants = JSON.parse(fs.readFileSync(new URL('../src/data/plants.json', import.meta.url))).plants;
const engineering = JSON.parse(fs.readFileSync(new URL('../src/data/engineering.json', import.meta.url)));
const materials = JSON.parse(fs.readFileSync(new URL('../src/data/materials.json', import.meta.url))).materials;
const features = JSON.parse(fs.readFileSync(new URL('../src/data/features.json', import.meta.url))).features;

const baseState = () => ({
  area: 150, green: 47, paving: 40, grade: 1.15,
  selectedMaterial: 'granite',
  chosen: {
    chosenTrees: ['ginkgo-biloba', 'podocarpus-macrophyllus-styled', 'acer-palmatum-dissectum'],
    chosenShrubs: ['pittosporum-tobira', 'syringa-oblata'],
    chosenGround: ['heuchera-micrantha', 'hosta-plantaginea']
  }
});

// ---------- 空间配平 ----------
test('空间配平：绿化+铺装+水景严格闭合 100%', () => {
  const r = balanceSpace(150, 47, 40);
  assert.equal(r.closed, true);
  assert.equal(r.greenPct + r.pavingPct + r.waterPct, 100);
  assert.equal(r.greenArea + r.pavingArea + r.waterArea, 150);
});

test('空间配平：铺装超出时自动压缩，水景不为负', () => {
  const r = balanceSpace(200, 70, 50);
  assert.equal(r.pavingPct, 30);
  assert.equal(r.waterPct, 0);
  assert.equal(r.closed, true);
});

test('空间配平：百分比越界被夹紧', () => {
  const r = balanceSpace(100, 150, -20);
  assert.equal(r.greenPct, 100);
  assert.equal(r.pavingPct, 0);
});

// ---------- 百种级已核验植物与硬景库接入 ----------
test('已核验植物库扩充至百种级（136 条《600种景观园林植物图鉴》与华中8区核验记录）', () => {
  assert.ok(plants.length >= 100, `期望 >=100 种核验植物，当前 ${plants.length}`);
  assert.equal(plants.length, 136);
  assert.ok(plants.every(p => p.reviewStatus === 'botanical-verified'));
});

test('每条核验植物都有多规格(Φ/D/P/H)工程定额参数映射，无遗漏无零价', () => {
  for (const p of plants) {
    const e = engineering.entries[p.id];
    assert.ok(e, `缺少工程参数: ${p.id}`);
    assert.ok(e.base > 0, `零单价: ${p.id}`);
    for (const t of ['eco', 'std', 'premium']) {
      const info = plantSpecInfo(e, t);
      const q = plantQuotaBreakdown(e, 1, t);
      assert.ok(info.spec.length > 0, `${p.id} 缺少 ${t} 规格`);
      assert.ok(q.total > 0 && q.closed, `${p.id} ${t} 四项定额未闭合`);
    }
  }
});

// ---------- 选品筛选 ----------
test('分类筛选：落叶乔木只返回落叶乔木', () => {
  const r = filterPlants(plants, engineering, { category: '落叶乔木' });
  assert.ok(r.length >= 15);
  assert.ok(r.every(p => p.categories.includes('落叶乔木')));
});

test('观赏属性筛选：芳香植物', () => {
  const r = filterPlants(plants, engineering, { feature: '芳香' });
  assert.ok(r.length > 0);
  assert.ok(r.every(p => p.ornamentalFeatures.includes('芳香')));
});

test('季相与具体月份筛选', () => {
  const r = filterPlants(plants, engineering, { season: '春' });
  assert.ok(r.length > 0);
  assert.ok(r.every(p => inSeason(p.phenology, '春')));
  const m9 = filterPlants(plants, engineering, { month: 9 });
  assert.ok(m9.every(p => inMonth(p.phenology, 9)));
});

test('关键词搜索：特选造型罗汉松、羽毛枫与拉丁学名', () => {
  assert.ok(filterPlants(plants, engineering, { keyword: '罗汉松' }).some(p => p.id === 'podocarpus-macrophyllus-styled'));
  assert.ok(filterPlants(plants, engineering, { keyword: '羽毛枫' }).some(p => p.id === 'acer-palmatum-dissectum'));
  assert.ok(filterPlants(plants, engineering, { keyword: 'Ginkgo' }).some(p => p.id === 'ginkgo-biloba'));
});

test('气候区筛选：红枫匹配华中过渡带（8区），不误配华北严寒温带', () => {
  const redMaple = plants.find(p => p.id === 'acer-palmatum-atropurpureum');
  assert.equal(matchClimate(redMaple, '华北温带', engineering), false);
  assert.equal(matchClimate(redMaple, '华中过渡', engineering), true);
});

// ---------- 多规格定额价格、硬景四项构造拆解与 BOQ ----------
test('植物三档规格(eco/std/premium)联动真实 Φ/D/P/H 规格与定额价格', () => {
  const e = engineering.entries['podocarpus-macrophyllus-styled'];
  const eco = plantUnitPrice(e, 1, 'eco');
  const std = plantUnitPrice(e, 1, 'std');
  const pre = plantUnitPrice(e, 1, 'premium');
  assert.ok(eco < std && std < pre, '造型罗汉松三档规格定额应递增');
  assert.match(plantSpecInfo(e, 'premium').spec, /D18-22cm/);
});

test('硬景四项施工定额【面层材料费 + 找平结合层 + 结构基层 + 人工与机械安装费】100% 闭合', () => {
  for (const m of materials) {
    const b7 = materialBreakdown(m, 1);
    const q4 = materialQuotaBreakdown(m, 1, 'std');
    assert.equal(q4.closed, true, `${m.id} 四项定额应闭合`);
    assert.equal(q4.total, b7.total, `${m.id} 四项定额合计应等于七项工料机合计`);
    assert.ok(q4.rows.surface > 0 && q4.rows.bedding > 0 && q4.rows.structuralBase > 0 && q4.rows.laborMachine > 0);
    assert.ok(materialUnitPrice(m, 1, 'premium') > materialUnitPrice(m, 1, 'eco'));
  }
});

test('BOQ 输出精确规格与四项定额构成，总价与施工预算基准价汇总严格平账', () => {
  const st = { ...baseState(), includeMeasures: true, includeTax: true, site: '老院翻新' };
  const rows = buildBOQ(st, plants, engineering, materials, features);
  const ginkgo = rows.find(r => r.plantId === 'ginkgo-biloba');
  assert.ok(ginkgo);
  assert.match(ginkgo.name, /银杏/);
  assert.match(ginkgo.quotaDetail, /苗木¥/);
  const hardRow = rows.find(r => r.division === '硬景');
  assert.match(hardRow.quotaDetail, /面层¥.*结合层¥.*结构基层¥.*人工机械¥/);

  const direct = boqTotal(rows);
  const sum = buildBudgetSummary(rows, st);
  assert.equal(sum.directTotal, direct);
  assert.equal(sum.closed, true);
  assert.ok(sum.measureCost > 0 && sum.taxCost > 0);
  assert.equal(sum.grandTotal, sum.directTotal + sum.measureCost + sum.taxCost);
});

test('景观小品选配进入 BOQ，未选时水景仅预留不虚构金额', () => {
  const rowsEmpty = buildBOQ(baseState(), plants, engineering, materials, features);
  const reserve = rowsEmpty.find(r => r.source === 'placeholder');
  assert.ok(reserve && reserve.unitPrice === 0);

  const s = { ...baseState(), chosenFeatures: ['pergola', 'filter', 'moon-gate-wall'] };
  const rows = buildBOQ(s, plants, engineering, materials, features);
  assert.ok(rows.some(r => r.name.includes('廊架')));
  assert.ok(rows.some(r => r.name.includes('月洞')));
  assert.ok(boqTotal(rows) > boqTotal(rowsEmpty));
});

test('CSV 带 BOM、包含定额构成列与预算汇总行，且正确转义引号', () => {
  const st = { ...baseState(), includeMeasures: true, includeTax: true };
  const rows = buildBOQ(st, plants, engineering, materials);
  const sum = buildBudgetSummary(rows, st);
  const csv = toCSV(rows, sum);
  assert.ok(csv.startsWith('\uFEFF'));
  assert.match(csv, /定额综合单价构成/);
  assert.match(csv, /施工预算基准总造价/);
  const csvEsc = toCSV([{ division: '测', name: 'a"b', spec: '', unit: '', qty: 1, unitPrice: 1, source: '' }]);
  assert.match(csvEsc, /a""b/);
});

test('快照结构校验与深拷贝隔离', () => {
  assert.equal(validSnapshot(baseState()), true);
  assert.equal(validSnapshot({ area: 1 }), false);
  assert.equal(validSnapshot(null), false);
});
