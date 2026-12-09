import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  mergePlants, mergeMaterials, importedPlantEntry, normalizeImportedMaterial,
  statusLabel, hasLicensedImage
} from '../src/catalog.js';
import { materialBreakdownRows, materialQuotaBreakdown, materialUnitPrice, buildBOQ, filterPlants } from '../src/core.js';

const load = f => JSON.parse(fs.readFileSync(new URL('../src/data/' + f, import.meta.url)));
const plantsV = load('plants.json');
const eng = load('engineering.json');
const matsV = load('materials.json');
const plantsImp = load('plants.imported.json');
const matsImp = load('materials.imported.json');

const merged = mergePlants(plantsV, plantsImp);
const engFull = JSON.parse(JSON.stringify(eng));
Object.assign(engFull.entries, merged.engineeringEntries);
const matsMerged = mergeMaterials(matsV.materials, matsImp);

test('合并后植物总数 = 136 已核验 + 382 导入 = 518（叠区域60种后全目录578种）', () => {
  assert.equal(plantsV.plants.length, 136);
  assert.equal(plantsImp.plants.length, 382);
  assert.equal(merged.plants.length, 518);
  assert.equal(merged.stats.verified, 136);
  assert.equal(merged.stats.imported, 382);
});

test('已核验层保持 botanical-verified，原始导入层不冒充核验且零外链图', () => {
  const verified = merged.plants.filter(p => p.reviewStatus === 'botanical-verified');
  assert.equal(verified.length, 136);
  const imported = merged.plants.filter(p => String(p.reviewStatus).startsWith('imported'));
  assert.equal(imported.length, 382);
  assert.equal(imported.some(p => p.reviewStatus === 'botanical-verified'), false);
  assert.equal(imported.some(p => hasLicensedImage(p)), false);
});

test('重复学名被标记为待复核', () => {
  const dups = merged.plants.filter(p => p.duplicateOf || String(p.reviewStatus).includes('duplicate'));
  assert.ok(dups.length >= 9);
  dups.forEach(p => assert.notEqual(statusLabel(p), '已核验'));
});

test('每条导入植物均有三档规格定额与大于 0 的综合单价（零留空）', () => {
  plantsImp.plants.forEach(p => {
    const e = merged.engineeringEntries[p.id];
    assert.ok(e, p.id + ' 缺少工程参数');
    assert.ok(['chosenTrees', 'chosenShrubs', 'chosenGround'].includes(e.target));
    assert.ok(e.base > 0, p.id + ' 定额单价必须 > 0');
    assert.ok(e.specs && e.specs.eco.unitPrice > 0 && e.specs.premium.unitPrice > e.specs.eco.unitPrice);
  });
});

test('导入植物可被 BOQ 计入，单价与规格档次同源', () => {
  const p = plantsImp.plants[0];
  const e = merged.engineeringEntries[p.id];
  const state = {
    area: 150, green: 50, paving: 40, grade: 1.2,
    selectedMaterial: 'granite',
    chosen: { chosenTrees: [p.id], chosenShrubs: [], chosenGround: [] }
  };
  const rows = buildBOQ(state, merged.plants, engFull, matsMerged.materials, []);
  const row = rows.find(r => r.plantId === p.id);
  assert.ok(row, 'BOQ 应包含导入植物');
  assert.equal(row.unitPrice, Math.round(e.base * 1.2));
  assert.ok(row.qty >= 1);
});

test('全部 107 项材料（26核心硬景+81导入）卡片价、四项构造定额与 BOQ 单价完全一致', () => {
  assert.equal(matsV.materials.length, 26);
  assert.equal(matsImp.materials.length, 81);
  assert.equal(matsMerged.materials.length, 107);
  for (const m of matsMerged.materials) {
    for (const grade of [1, 1.15, 1.35]) {
      const card = materialBreakdownRows(m, grade).total;
      const q4 = materialQuotaBreakdown(m, grade, 'std');
      const boq = materialUnitPrice(m, grade, 'std');
      assert.equal(card, boq, `${m.id} 档位 ${grade} 卡片价应等于 BOQ 单价`);
      assert.equal(q4.total, boq, `${m.id} 四项定额合计应等于 BOQ 单价`);
      assert.equal(q4.closed, true, `${m.id} 四项定额未闭合`);
    }
  }
});

test('观赏属性与关键词检索覆盖全目录', () => {
  const flower = filterPlants(merged.plants, engFull, { feature: '观花' });
  assert.ok(flower.length > 130);
  const byCn = filterPlants(merged.plants, engFull, { keyword: '罗汉松' });
  assert.ok(byCn.length >= 1);
  const all = filterPlants(merged.plants, engFull, {});
  assert.equal(all.length, 518);
});
