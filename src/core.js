export function roundToSum(nums, targetTotal) {
  const target = Math.round(targetTotal || 0);
  const clean = nums.map(v => Math.max(0, Number(v) || 0));
  const sumRaw = clean.reduce((a, b) => a + b, 0);
  if (sumRaw <= 0 || target <= 0) return clean.map(() => 0);
  const scaled = clean.map(v => (v / sumRaw) * target);
  const floors = scaled.map(v => Math.floor(v));
  let rem = target - floors.reduce((a, b) => a + b, 0);
  const order = scaled.map((v, i) => ({ i, frac: v - floors[i] })).sort((a, b) => b.frac - a.frac);
  for (let k = 0; k < rem && k < order.length; k++) {
    floors[order[k].i] += 1;
  }
  return floors;
}

/**
 * 庭院设计百宝箱 · 核心计算与施工定额计价模块
 * 纯函数，无 DOM 依赖，可被浏览器与 Node 测试共用。
 * 支持：空间闭合配平、华中8区及多气候区精准选品检索（零备注串词污染 + 相关性排序）、
 * 植物多规格(Φ/D/P/H)定额计价、硬景四项构造定额拆解及施工预算基准价（含区域人工/物流/质保调差）汇总。
 */

/** 空间配平：绿化 + 铺装 + 水景 = 100%，水景自动补差 */
export function balanceSpace(area, greenPct, pavingPct) {
  const g = clampPct(greenPct);
  let p = clampPct(pavingPct);
  if (g + p > 100) p = 100 - g;
  const w = round(100 - g - p, 4);
  const a = Math.max(0, Number(area) || 0);
  return {
    greenPct: g,
    pavingPct: p,
    waterPct: w,
    greenArea: round(a * g / 100, 2),
    pavingArea: round(a * p / 100, 2),
    waterArea: round(a * w / 100, 2),
    totalArea: a,
    closed: absDiff(g + p + w, 100) < 1e-6
  };
}

/** 气候区匹配：植物的 sourceDistribution(省份) 命中该气候区省份表即可 */
export function matchClimate(plant, climate, engineering) {
  if (!climate || climate === '全部') return true;
  const key = String(climate).replace(/（.*?）|\(.*?\)/g, '').trim();
  const provinces = engineering.climateRegionByProvince[climate] || engineering.climateRegionByProvince[key];
  if (!provinces) return false;
  const dist = plant.sourceDistribution || [];
  if (!Array.isArray(dist) || !dist.length) return false;
  return dist.some(d => {
    const s = String(d);
    if (/全国|各地广泛|南北各省/.test(s)) return true;
    return provinces.some(pv => s.includes(pv) || String(pv).includes(s));
  });
}

/** 计算关键词匹配相关性得分（越低越优先，未命中返回 -1；严格排除 zone8Note 等养护备注防止“搜罗汉松串出造型黑松/搜梅串出防梅雨”！） */
function keywordScore(p, kw) {
  const name = String(p.name || '').toLowerCase();
  const baseName = name.replace(/[（(].*?[)）]/g, '').trim();
  const aliases = (p.aliases || []).map(a => String(a).toLowerCase());
  const latin = String(p.latinName || '').toLowerCase();
  const genusFamily = `${p.genus || ''} ${p.family || ''}`.toLowerCase();
  const catsFeats = [...(p.categories || []), ...(p.ornamentalFeatures || [])].join(' ').toLowerCase();
  const verifiedBonus = p.reviewStatus === 'botanical-verified' ? 0 : 0.4;

  if (name === kw || baseName === kw || aliases.includes(kw)) return 0 + verifiedBonus;
  if (name.startsWith(kw) || baseName.startsWith(kw) || aliases.some(a => a.startsWith(kw))) return 1 + verifiedBonus;
  if (name.includes(kw) || aliases.some(a => a.includes(kw))) return 2 + verifiedBonus;
  if (latin.includes(kw) || genusFamily.includes(kw)) return 3 + verifiedBonus;
  if (catsFeats.includes(kw)) return 4 + verifiedBonus;
  return -1;
}

/** 选品筛选：气候区 + 分类 + 观赏属性 + 花境层次 + 季相(月份) + 精准关键词相关性检索 */
export function filterPlants(plants, engineering, f = {}) {
  const kw = (f.keyword || '').trim().toLowerCase();
  const scored = [];

  for (let idx = 0; idx < plants.length; idx++) {
    const p = plants[idx];
    if (!matchClimate(p, f.climate, engineering)) continue;
    if (f.category && f.category !== '全部' && !(p.categories || []).includes(f.category)) continue;
    if (f.feature && f.feature !== '全部' && !(p.ornamentalFeatures || []).includes(f.feature)) continue;
    if (f.borderLayer && f.borderLayer !== '全部' && (p.borderLayer || '') !== f.borderLayer) continue;
    if (f.season && f.season !== '全部' && !inSeason(p.phenology || {}, f.season)) continue;
    if (f.month && !inMonth(p.phenology || {}, Number(f.month))) continue;

    if (kw) {
      const sc = keywordScore(p, kw);
      if (sc < 0) continue;
      scored.push({ p, sc, idx });
    } else {
      scored.push({ p, sc: 0, idx });
    }
  }

  if (kw) {
    scored.sort((a, b) => (a.sc - b.sc) || (a.idx - b.idx));
  }
  return scored.map(x => x.p);
}

/** 季相判断：春3-5 夏6-8 秋9-11 冬12,1,2；有任一物候月份落在区间即命中 */
export function inSeason(phenology, season) {
  const months = allMonths(phenology);
  const ranges = { '春': [3, 4, 5], '夏': [6, 7, 8], '秋': [9, 10, 11], '冬': [12, 1, 2] };
  const r = ranges[season];
  if (!r) return false;
  return months.some(m => r.includes(m));
}

export function inMonth(phenology, month) {
  return allMonths(phenology).includes(month);
}

function allMonths(ph) {
  return [...new Set([...(ph.flowerMonths || []), ...(ph.fruitMonths || []), ...(ph.colorMonths || [])])];
}

/** 规格档次定义：优先读取各品种真实 Φ/D/P/H 规格定额表，无规格表时回退基准系数 */
export const SPEC_TIERS = {
  eco: { key: 'eco', label: '中小规格', factor: 0.72, note: '中小苗径，经济成景' },
  std: { key: 'std', label: '标配规格', factor: 1, note: '工程常用规格，成活率高' },
  premium: { key: 'premium', label: '特选规格', factor: 1.85, note: '特选大苗/造型精品冠' }
};

/** 获取植物指定档次的规格详情（含真实胸径Φ、地径D、冠幅P、株高H 及四项定额） */
export function plantSpecInfo(entry = {}, tier = 'std') {
  const t = SPEC_TIERS[tier] ? tier : 'std';
  if (entry.specs && entry.specs[t]) {
    const sp = entry.specs[t];
    return {
      key: t,
      label: sp.label || SPEC_TIERS[t].label,
      spec: sp.spec || entry.spec || '',
      baseUnitPrice: Number(sp.unitPrice) || Number(entry.base) || 0,
      quota: sp.quota || null
    };
  }
  const f = SPEC_TIERS[t].factor;
  const baseUnitPrice = Math.round((Number(entry.base) || 0) * f);
  return {
    key: t,
    label: SPEC_TIERS[t].label,
    spec: entry.spec || '',
    baseUnitPrice,
    quota: null
  };
}

/** 苗木综合定额单价：按所选规格(Φ/D/P/H)定额价 × 品质工况档位 */
export function plantUnitPrice(entry, grade = 1, tier = 'std') {
  const info = plantSpecInfo(entry, tier);
  return Math.round(info.baseUnitPrice * (Number(grade) || 1));
}

/** 苗木四项闭合定额拆解：苗木主材费 + 种植土改良 + 人工机械栽植支撑 + 一年成活养护 */
export function plantQuotaBreakdown(entry, grade = 1, tier = 'std') {
  const total = plantUnitPrice(entry, grade, tier);
  const info = plantSpecInfo(entry, tier);
  const g = Number(grade) || 1;
  let seedling, soil, planting, care;
  if (info.quota) {
    soil = Math.round((Number(info.quota.soil) || 0) * g);
    planting = Math.round((Number(info.quota.planting) || 0) * g);
    care = Math.round((Number(info.quota.care) || 0) * g);
    seedling = Math.max(0, total - soil - planting - care);
  } else {
    soil = Math.round(total * 0.10);
    planting = Math.round(total * 0.16);
    care = Math.round(total * 0.09);
    seedling = Math.max(0, total - soil - planting - care);
  }
  return { seedling, soil, planting, care, total, closed: seedling + soil + planting + care === total };
}

/** 应用单价覆写：命中覆写表则用覆写值 */
export function overrideUnitPrice(rowKey, unitPrice, overrides = {}) {
  const v = overrides[rowKey];
  if (v === undefined || v === null || v === '') return unitPrice;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : unitPrice;
}

/** 工程量计算：perPlant 按绿化分摊面积×密度估算株数；perArea 按分摊绿化面积计㎡ */
export function quantity(plant, entry, state, groundCount = 1) {
  const space = balanceSpace(state.area, state.green, state.paving);
  if (entry.qtyMode === 'perArea') {
    return round(space.greenArea / Math.max(1, groundCount), 2);
  }
  const groupKey = entry.target;
  const groupSize = (state.chosen && state.chosen[groupKey] || []).length || 1;
  const shareArea = space.greenArea / groupSize;
  return Math.max(1, Math.round(shareArea * (entry.density || 0.01)));
}

/** 材料工料机七项底层拆解：主材+基层辅材+人工+机械+物流+损耗+措施 */
export function materialBreakdown(mat, grade = 1) {
  const layers = (mat.constructionLayers || []);
  const main = layers.length ? Number(layers[0].cost) || 0 : 0;
  const sub = layers.slice(1).reduce((s, l) => s + (Number(l.cost) || 0), 0);
  const p = mat.pricing || {};
  const labor = Number(p.labor) || 0;
  const machine = Number(p.machine) || 0;
  const logistics = Number(p.logistics) || 0;
  const measure = Number(p.measure) || 0;
  const waste = round((main + sub) * (Number(mat.wasteRate) || 0));
  const subtotal = main + sub + labor + machine + logistics + waste + measure;
  const g = Number(grade) || 1;
  const rows = {
    main: round(main * g), sub: round(sub * g), labor: round(labor * g),
    machine: round(machine * g), logistics: round(logistics * g),
    waste: round(waste * g), measure: round(measure * g)
  };
  const total = round(Object.values(rows).reduce((a, b) => a + b, 0));
  return { rows, subtotal: round(subtotal * g), total, closed: absDiff(subtotal, Object.values(rows).reduce((a, b) => a + b, 0) / g) < 0.05 };
}

/** 材料综合单价：支持轻载(eco)/标配(std)/车行加强(premium)三档构造规格 */
export function materialUnitPrice(mat, grade = 1, matTier = 'std') {
  const g = Number(grade) || 1;
  if (!mat) return 0;
  if (matTier && matTier !== 'std' && mat.specs && mat.specs[matTier]) {
    const q = mat.specs[matTier].quota;
    if (q) {
      return round(q.surface * g) + round(q.bedding * g) + round(q.structuralBase * g) + round(q.laborMachine * g);
    }
    return round((Number(mat.specs[matTier].unitPrice) || 0) * g);
  }
  if (mat.pricingMode === 'flat') {
    return round(((Number(mat.flatMaterial) || 0) + (Number(mat.flatConst) || 0)) * g);
  }
  return materialBreakdown(mat, g).total;
}

/**
 * 硬景施工预算四项标准定额拆解：
 * 【面层材料费 + 找平结合层 + 结构基层 + 人工与机械安装费】严格闭合 === materialUnitPrice
 */
export function materialQuotaBreakdown(mat, grade = 1, matTier = 'std') {
  const g = Number(grade) || 1;
  if (!mat) {
    return { rows: { surface: 0, bedding: 0, structuralBase: 0, laborMachine: 0 }, spec: '', label: '', total: 0, closed: true };
  }
  const t = (mat.specs && mat.specs[matTier]) ? matTier : 'std';
  const specObj = mat.specs && mat.specs[t];
  const specText = (specObj && specObj.spec) || mat.spec || '';
  const label = (specObj && specObj.label) || (t === 'eco' ? '轻载做法' : t === 'premium' ? '加强重载做法' : '标准施工做法');

  if (t !== 'std' && specObj && specObj.quota) {
    const surface = round(specObj.quota.surface * g);
    const bedding = round(specObj.quota.bedding * g);
    const structuralBase = round(specObj.quota.structuralBase * g);
    const laborMachine = round(specObj.quota.laborMachine * g);
    const total = round(surface + bedding + structuralBase + laborMachine);
    return {
      rows: { surface, bedding, structuralBase, laborMachine },
      spec: specText, label, total,
      closed: absDiff(surface + bedding + structuralBase + laborMachine, total) < 0.01
    };
  }

  const targetTotal = materialUnitPrice(mat, g, 'std');
  if (mat.pricingMode === 'flat') {
    const q = mat.quotaSummary;
    if (q) {
      const bedding = round(q.bedding * g);
      const structuralBase = round(q.structuralBase * g);
      const laborMachine = round(q.laborMachine * g);
      const surface = round(targetTotal - bedding - structuralBase - laborMachine);
      return {
        rows: { surface, bedding, structuralBase, laborMachine },
        spec: specText, label, total: targetTotal,
        closed: absDiff(surface + bedding + structuralBase + laborMachine, targetTotal) < 0.01
      };
    }
    const surface = round((Number(mat.flatMaterial) || 0) * g);
    const c = round(targetTotal - surface);
    const bedding = round(c * 0.22);
    const structuralBase = round(c * 0.38);
    const laborMachine = round(c - bedding - structuralBase);
    return {
      rows: { surface, bedding, structuralBase, laborMachine },
      spec: specText, label, total: targetTotal,
      closed: absDiff(surface + bedding + structuralBase + laborMachine, targetTotal) < 0.01
    };
  }

  // 核心硬景材料：由底层 constructionLayers + pricing 严格聚合为四项施工定额
  const b = materialBreakdown(mat, g);
  const layers = mat.constructionLayers || [];
  const beddingRaw = layers[1] ? round((Number(layers[1].cost) || 0) * g) : 0;
  const structuralBase = round(b.rows.sub - beddingRaw);
  const bedding = beddingRaw;
  const laborMachine = round(b.rows.labor + b.rows.machine + b.rows.logistics + b.rows.measure);
  const surface = round(b.total - bedding - structuralBase - laborMachine);
  return {
    rows: { surface, bedding, structuralBase, laborMachine },
    spec: specText, label, total: b.total,
    closed: absDiff(surface + bedding + structuralBase + laborMachine, b.total) < 0.01
  };
}

/** 材料拆解行：兼容原有调用并附带四项定额拆解 quotaRows */
export function materialBreakdownRows(mat, grade = 1, matTier = 'std') {
  const g = Number(grade) || 1;
  const qb = materialQuotaBreakdown(mat, g, matTier);
  if (mat && mat.pricingMode === 'flat' && matTier === 'std') {
    return {
      rows: { main: round((Number(mat.flatMaterial) || 0) * g), const: round((Number(mat.flatConst) || 0) * g) },
      quotaRows: qb.rows,
      spec: qb.spec,
      total: qb.total
    };
  }
  const b = materialBreakdown(mat, g);
  return {
    rows: b.rows,
    quotaRows: qb.rows,
    spec: qb.spec,
    total: matTier === 'std' ? b.total : qb.total
  };
}

/** 硬景收边、线性排水、隐形井盖、顶板防水与透光云石细部构造选配标准库（按真实延米/座/套/㎡独立计入BOQ，绝不顶替主地面铺装） */
export var HARDSCAPE_DETAILS = [
  { id: 'det-corten-edge', name: '耐候钢板折弯草石隔离收边', spec: 'H150×3mm 预锈化耐候钢收边条+锚固钎', unit: '延米', price: 145, img: 'materials/steel.jpg', mode: 'greenPerim' },
  { id: 'det-granite-curb', name: '芝麻灰整石花岗岩路缘石/压顶', spec: '1000×150×100mm 火烧倒角整石+C15靠背', unit: '延米', price: 165, img: 'materials/granite-curb.jpg', mode: 'pavingPerim' },
  { id: 'det-alu-edge', name: '高强铝合金隐形L型草石收边条', spec: 'H100×3mm 氧化古铜铝折弯收边+地钉固定', unit: '延米', price: 88, img: 'materials/imp-m-h-d-alu-hidden.jpg', mode: 'greenPerim' },
  { id: 'det-linear-drain', name: '304不锈钢隐形缝隙式线性排水沟', spec: '树脂砼U型沟体 + 304双缝隙盖板', unit: '延米', price: 320, img: 'materials/imp-m-h-d-linear-drain.jpg', mode: 'drainLen' },
  { id: 'det-sunk-manhole', name: '304不锈钢嵌入式下沉隐形化妆井盖', spec: '700×700×80mm 同质花岗岩嵌铺隐形井盖', unit: '座', price: 680, img: 'materials/imp-m-h-d-sunk-manhole.jpg', mode: 'fixed2' },
  { id: 'det-tree-grate', name: '树池激光雕刻304不锈钢透水篦子', spec: '1200×1200×4mm 氟碳灰不锈钢树池盖板', unit: '套', price: 960, img: 'materials/imp-m-h-d-tree-grate.jpg', mode: 'treeCount' },
  { id: 'det-silt-well', name: '庭院成品沉砂井与防臭雨水口套件', spec: '400×400×600mm HDPE沉砂井+球墨铸铁箅子', unit: '座', price: 450, img: 'materials/imp-m-h-d-silt-grate.jpg', mode: 'fixed2' },
  { id: 'det-roof-wp', name: '地下室顶板庭院SBS耐根穿刺防水层', spec: '4mm铜胎基SBS耐根穿刺卷材+HDPE疏水板', unit: '㎡', price: 135, img: 'materials/imp-m-h-d-roof-waterproof.jpg', mode: 'totalArea' },
  { id: 'det-led-onyx', name: 'LED背光树脂透光云石景墙/踏步饰面', spec: '18mm高透树脂云石板+IP67暖白LED匀光灯膜+不锈钢龙骨', unit: '㎡', price: 940, img: 'materials/imp-m-h-d-translucent.jpg', mode: 'accentArea', step: 4 }
];

export function defaultDetailQty(det, space, treeCount = 2) {
  if (!det) return 1;
  if (det.mode === 'greenPerim') return Math.max(6, Math.round(Math.sqrt(Math.max(4, space.greenArea)) * 3.2));
  if (det.mode === 'pavingPerim') return Math.max(6, Math.round(Math.sqrt(Math.max(4, space.pavingArea)) * 2.6));
  if (det.mode === 'drainLen') return Math.max(4, Math.round(Math.sqrt(Math.max(4, space.pavingArea)) * 1.8));
  if (det.mode === 'treeCount') return Math.max(1, treeCount || 2);
  if (det.mode === 'totalArea') return Math.max(10, round(space.totalArea, 2));
  if (det.mode === 'accentArea') return 4;
  return 2;
}

/** 计算单个景观要素（构筑物/水系/小品/灯具）默认工程量 */
export function defaultFeatureQty(feat, space) {
  if (!feat) return 1;
  if (feat.unit === '㎡') {
    return feat.category === '水系' ? space.waterArea : round(Math.max(4, space.waterArea * 0.45), 2);
  }
  return 1;
}

/** 生成 BOQ 清单行（含完整规格 Φ/D/P/H 及四项定额构成文本，直接生成施工预算基准价） */
export function buildBOQ(state, plants, engineering, materials, features = []) {
  const rows = [];
  const space = balanceSpace(state.area, state.green, state.paving);
  const grade = Number(state.grade) || 1;
  const byId = Object.fromEntries(plants.map(p => [p.id, p]));
  const groundCount = (state.chosen && state.chosen.chosenGround || []).length || 1;
  const tiers = state.specTiers || {};
  const matTier = state.materialTier || 'std';
  const qtyAdjust = state.qtyAdjust || {};
  const featQtyAdjust = state.featQtyAdjust || {};
  const overrides = state.priceOverrides || {};

  // 1. 硬景铺装分部（主地面铺装 + 可选收边排水隐形井盖细部）
  const mat = materials.find(m => m.id === state.selectedMaterial) || materials[0];
  if (mat && space.pavingArea > 0) {
    const qb = materialQuotaBreakdown(mat, grade, matTier);
    const rowKey = 'mat:' + mat.id;
    const finalUnit = overrideUnitPrice(rowKey, qb.total, overrides);
    rows.push({
      division: '硬景',
      name: mat.name,
      spec: qb.spec || mat.spec,
      unit: '㎡',
      qty: space.pavingArea,
      unitPrice: finalUnit,
      quotaDetail: (() => {
        const [qS, qB, qBase, qL] = roundToSum([qb.rows.surface, qb.rows.bedding, qb.rows.structuralBase, qb.rows.laborMachine], Math.round(qb.total));
        return `面层¥${qS} + 结合层¥${qB} + 结构基层¥${qBase} + 人工机械¥${qL}`;
      })(),
      quota: qb.rows,
      source: mat.sourceType || 'quota-baseline',
      rowKey
    });
  }
  const detailQtyAdjust = state.detailQtyAdjust || {};
  const treeSpeciesCnt = (state.chosen && state.chosen.chosenTrees || []).length || 2;
  for (const did of (state.chosenDetails || [])) {
    const det = HARDSCAPE_DETAILS.find(x => x.id === did);
    if (!det) continue;
    const autoQ = defaultDetailQty(det, space, treeSpeciesCnt);
    const q = detailQtyAdjust[did] !== undefined ? Math.max(0, Number(detailQtyAdjust[did]) || 0) : autoQ;
    const rowKey = 'det:' + det.id;
    const baseU = Math.round(det.price * grade);
    rows.push({
      division: '硬景',
      name: det.name,
      spec: det.spec,
      unit: det.unit,
      qty: q,
      unitPrice: overrideUnitPrice(rowKey, baseU, overrides),
      quotaDetail: `主材与配件¥${Math.round(baseU * 0.64)} + 基础收口砂浆¥${Math.round(baseU * 0.16)} + 安装人工¥${baseU - Math.round(baseU * 0.64) - Math.round(baseU * 0.16)}`,
      source: 'quota-baseline',
      detailId: det.id,
      rowKey
    });
  }

  // 2. 绿化种植分部（乔木 / 灌木球类 / 花境宿根地被）
  for (const key of ['chosenTrees', 'chosenShrubs', 'chosenGround']) {
    for (const id of (state.chosen && state.chosen[key] || [])) {
      const p = byId[id];
      const e = engineering.entries[id];
      if (!p || !e) continue;
      const tier = tiers[id] || 'std';
      const sInfo = plantSpecInfo(e, tier);
      const pq = plantQuotaBreakdown(e, grade, tier);
      const qty = qtyAdjust[id] !== undefined ? Number(qtyAdjust[id]) : quantity(p, e, state, groundCount);
      const rowKey = 'plant:' + id;
      rows.push({
        division: '绿化',
        name: `${p.name}（${p.latinName}）`,
        spec: `${sInfo.spec} · ${sInfo.label}`,
        unit: e.unit,
        qty,
        unitPrice: overrideUnitPrice(rowKey, pq.total, overrides),
        quotaDetail: `苗木¥${pq.seedling} + 改良土¥${pq.soil} + 栽植支撑¥${pq.planting} + 养护¥${pq.care}`,
        quota: pq,
        source: e.source || 'quota-baseline',
        plantId: id,
        reviewStatus: p.reviewStatus,
        rowKey,
        tier
      });
    }
  }

  // 3. 景观构筑物、小品、水系与庭院灯分部（支持手动调节数量/面积）
  for (const id of (state.chosenFeatures || [])) {
    const f = features.find(x => x.id === id);
    if (!f) continue;
    const autoQty = defaultFeatureQty(f, space);
    const qty = featQtyAdjust[f.id] !== undefined ? Math.max(0, Number(featQtyAdjust[f.id]) || 0) : autoQty;
    const rowKey = 'feat:' + f.id;
    const baseUnit = Math.round((f.price || 0) * grade);
    rows.push({
      division: f.category,
      name: f.name,
      spec: f.spec,
      unit: f.unit,
      qty,
      unitPrice: overrideUnitPrice(rowKey, baseUnit, overrides),
      quotaDetail: (f.layers || []).slice(0, 3).join(' + '),
      source: 'quota-baseline',
      featureId: f.id,
      rowKey
    });
  }

  // 4. 水景/构筑空间预留提示
  if (space.waterArea > 0 && !(state.chosenFeatures || []).length) {
    rows.push({
      division: '水景/构筑',
      name: '空间预留',
      spec: '可在小品模块中选配廊架/月洞景墙/置石/锦鲤池',
      unit: '㎡',
      qty: space.waterArea,
      unitPrice: 0,
      quotaDetail: '预留构筑及水系空间面积',
      source: 'placeholder'
    });
  }
  return rows;
}

export function boqTotal(rows) {
  return rows.reduce((s, r) => s + (Number(r.qty) || 0) * (Number(r.unitPrice) || 0), 0);
}

/** 施工预算基准价汇总：分部分项合计 + 场地工况措施费 + 区域人工/物流/质保调差 + 9%园林工程增值税 */
export function buildBudgetSummary(rows, state = {}) {
  const directTotal = round(boqTotal(rows), 2);
  const byDivision = {};
  for (const r of rows) {
    const sum = (Number(r.qty) || 0) * (Number(r.unitPrice) || 0);
    byDivision[r.division] = round((byDivision[r.division] || 0) + sum, 2);
  }
  const siteStr = String(state.site || '');
  const isRenovation = siteStr.includes('翻新');
  const isRestricted = siteStr.includes('窄巷') || siteStr.includes('受限') || siteStr.includes('二次搬运');
  const includeMeasures = !!state.includeMeasures;
  const includeTax = !!state.includeTax;

  let measureRate = 0;
  if (includeMeasures) {
    measureRate = (isRenovation ? 0.075 : 0.035) + (isRestricted ? 0.025 : 0);
  }
  const measureCost = Math.round(directTotal * measureRate);

  // 区域人工调差（约占直接费28%权重）、远途物流调差（约占12%权重）与延长养护质保（2年精养 +4.5% 绿化费）
  const laborAdjPct = Number(state.laborAdjPct) || 0;
  const freightAdjPct = Number(state.freightAdjPct) || 0;
  const warrantyYears = Number(state.warrantyYears) || 1;
  const greenSubtotal = byDivision['绿化'] || 0;
  const laborDelta = Math.round(directTotal * 0.28 * (laborAdjPct / 100));
  const freightDelta = Math.round(directTotal * 0.12 * (freightAdjPct / 100));
  const warrantyDelta = warrantyYears >= 2 ? Math.round(greenSubtotal * 0.045 * (warrantyYears - 1)) : 0;
  const regionalAdjCost = laborDelta + freightDelta + warrantyDelta;

  const preTaxTotal = Math.max(0, directTotal + measureCost + regionalAdjCost);
  const taxRate = includeTax ? 0.09 : 0;
  const taxCost = Math.round(preTaxTotal * taxRate);
  const grandTotal = round(preTaxTotal + taxCost, 2);
  const area = Math.max(1, Number(state.area) || 1);

  return {
    byDivision,
    directTotal,
    measureRate,
    measureCost,
    regionalAdjCost,
    laborDelta,
    freightDelta,
    warrantyDelta,
    taxRate,
    taxCost,
    grandTotal,
    perM2: Math.round(grandTotal / area),
    closed: absDiff(directTotal + measureCost + regionalAdjCost + taxCost, grandTotal) < 0.01
  };
}

/** CSV 导出（带 UTF-8 BOM，含四项定额单价拆解明细及预算基准汇总） */
export function toCSV(rows, summary = null) {
  const head = ['分部', '项目', '规格/特征', '单位', '工程量', '综合单价(元)', '合价(元)', '定额综合单价构成', '数据状态'];
  const body = rows.map(r => [
    r.division, r.name, r.spec, r.unit, r.qty, r.unitPrice,
    round((Number(r.qty) || 0) * (Number(r.unitPrice) || 0), 2),
    r.quotaDetail || '',
    r.source || ''
  ]);
  if (summary) {
    body.push(['汇总', '分部分项工程费合计', '', '项', 1, summary.directTotal, summary.directTotal, '', 'quota-summary']);
    if (summary.measureCost > 0) {
      body.push(['汇总', `安全文明与场地工况措施费(${(summary.measureRate * 100).toFixed(1)}%)`, '', '项', 1, summary.measureCost, summary.measureCost, '', 'quota-summary']);
    }
    if (summary.regionalAdjCost) {
      body.push(['汇总', '区域人工/物流/延长质保调差', '', '项', 1, summary.regionalAdjCost, summary.regionalAdjCost, '', 'quota-summary']);
    }
    if (summary.taxCost > 0) {
      body.push(['汇总', `增值税销项税额(${(summary.taxRate * 100).toFixed(0)}%)`, '', '项', 1, summary.taxCost, summary.taxCost, '', 'quota-summary']);
    }
    body.push(['总计', '施工预算基准总造价', `折合单方约 ¥${summary.perM2}/㎡`, '项', 1, summary.grandTotal, summary.grandTotal, '', 'quota-grand-total']);
  }
  const esc = v => '"' + String(v ?? '').replace(/"/g, '""') + '"';
  return '\uFEFF' + [head, ...body].map(r => r.map(esc).join(',')).join('\r\n');
}

/** 方案快照校验：结构是否完整 */
export function validSnapshot(s) {
  return !!(s && s.area !== undefined && s.green !== undefined && s.paving !== undefined &&
    s.chosen && s.selectedMaterial);
}

export function clampPct(v) { return Math.min(100, Math.max(0, Number(v) || 0)); }
export function round(v, n = 2) { const f = Math.pow(10, n); return Math.round((Number(v) || 0) * f) / f; }
export function absDiff(a, b) { return Math.abs((Number(a) || 0) - (Number(b) || 0)); }
