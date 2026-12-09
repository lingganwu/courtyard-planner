/**
 * 庭院设计百宝箱 · 前端主控（100% 本地高清实景图库 + 华中8区百种植物硬景水系灯具 + 多规格施工定额全覆盖）
 */
import {
  balanceSpace, filterPlants, buildBOQ, boqTotal, buildBudgetSummary, toCSV,
  materialBreakdown, materialBreakdownRows, materialQuotaBreakdown, materialUnitPrice,
  validSnapshot, plantUnitPrice, plantSpecInfo, plantQuotaBreakdown, quantity, round
} from './src/core.js';
import {
  mergePlants, mergeMaterials, statusLabel, hasLicensedImage,
  imagePath, materialImagePath, priceLabel, priceTypeTag
} from './src/catalog.js';
import { inferBorderLayer } from './src/illustrations.js';

const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const money = n => '¥' + Math.round(n || 0).toLocaleString('zh-CN');

let PLANTS = [], ENGINEERING = null, MATERIALS = [], FEATURES = [], PLANTS_BY_ID = {}, STYLES = [];
let PICKER_PAGE = 1;
const PAGE_SIZE = 24;

let CATEGORIES = ['全部'], FEATURES_OPT = ['全部'], BORDER_LAYERS = ['全部'];
const SEASONS = ['全部', '春', '夏', '秋', '冬'];
const MONTHS = ['全部', 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
let MAT_CATEGORIES = ['核心定额库'];
let FEAT_CATEGORIES = ['全部'];

const state = {
  chosen: { chosenTrees: [], chosenShrubs: [], chosenGround: [] },
  chosenFeatures: [],
  featCategoryFilter: '全部',
  selectedMaterial: 'granite',
  materialTier: 'std',
  matCategoryFilter: '核心定额库',
  selectedStyle: null,
  specTiers: {},      // { plantId: 'eco'|'std'|'premium' }
  qtyAdjust: {},      // { plantId: number }
  priceOverrides: {}, // { rowKey: number }
  filters: { category: '全部', borderLayer: '全部', feature: '全部', season: '全部', month: null, source: '全部' },
  view: 'cost'
};

function toast(t) {
  const x = $('#toast');
  if (!x) return;
  x.textContent = t;
  x.classList.add('show');
  setTimeout(() => x.classList.remove('show'), 1600);
}

/** 解析本地图片路径：仓库服务器直读 ./public/assets/*.jpg；单文件离线预览直读内嵌实景 Base64 图表 */
function resolvePhoto(relPath) {
  if (!relPath) return '';
  const cleanKey = String(relPath).replace(/^\.\/public\/assets\//, '').replace(/^public\/assets\//, '');
  if (typeof window !== 'undefined' && window.__INLINE_PHOTO_MAP__ && window.__INLINE_PHOTO_MAP__[cleanKey]) {
    return window.__INLINE_PHOTO_MAP__[cleanKey];
  }
  return relPath.startsWith('./') ? relPath : './public/assets/' + cleanKey;
}

function openLightbox(src, title, desc = '') {
  const modal = $('#imgModal');
  if (!modal || !src) return;
  $('#lightboxImg').src = src;
  $('#lightboxTitle').textContent = title || '实景预览';
  $('#lightboxDesc').textContent = desc || '';
  modal.classList.add('open');
  modal.setAttribute('aria-hidden', 'false');
}

/* ---------------- 数据加载 ---------------- */
async function loadData() {
  let plantsDoc, eng, matDoc, featDoc, plantsEnriched, matsImp, plantsRegional, stylesDoc;
  if (typeof window !== 'undefined' && window.__INLINE_DATA_BUNDLE__) {
    ({ plantsDoc, eng, matDoc, featDoc, plantsEnriched, matsImp, plantsRegional, stylesDoc } = window.__INLINE_DATA_BUNDLE__);
  } else {
    const files = [
      './src/data/plants.verified.enriched.json', './src/data/engineering.json',
      './src/data/materials.json', './src/data/features.json',
      './src/data/plants.enriched.json', './src/data/materials.imported.json',
      './src/data/plants.regional.json', './src/data/styles.json'
    ];
    const res = await Promise.all(files.map(f => fetch(f)));
    if (res.some(r => !r.ok)) throw new Error('本地数据文件加载失败');
    [plantsDoc, eng, matDoc, featDoc, plantsEnriched, matsImp, plantsRegional, stylesDoc] = await Promise.all(res.map(r => r.json()));
  }

  const merged = mergePlants(plantsDoc, {
    plants: [...plantsEnriched.plants, ...plantsRegional.plants],
    importMeta: { importedAt: plantsEnriched.builtAt }
  });
  const mergedMats = mergeMaterials(matDoc.materials, matsImp);
  PLANTS = merged.plants;
  for (const p of PLANTS) {
    p.borderLayer = p.borderLayer || inferBorderLayer(p);
  }
  ENGINEERING = eng;
  Object.assign(ENGINEERING.entries, merged.engineeringEntries);
  MATERIALS = mergedMats.materials;
  FEATURES = featDoc.features;
  STYLES = stylesDoc.styles || [];
  PLANTS_BY_ID = Object.fromEntries(PLANTS.map(p => [p.id, p]));

  const cats = new Set(), feats = new Set(), layers = new Set();
  for (const p of PLANTS) {
    (p.categories || []).forEach(c => cats.add(c));
    (p.ornamentalFeatures || []).forEach(f => feats.add(f));
    if (p.borderLayer) layers.add(p.borderLayer);
  }
  CATEGORIES = ['全部', ...[...cats].sort()];
  FEATURES_OPT = ['全部', ...[...feats].sort()];
  BORDER_LAYERS = ['全部', ...[...layers].sort()];

  const coreMatCats = [...new Set(matDoc.materials.map(m => m.category))];
  MAT_CATEGORIES = ['核心定额库', ...coreMatCats, '全部材料(' + MATERIALS.length + ')'];
  FEAT_CATEGORIES = ['全部', ...new Set(FEATURES.map(f => f.category))];

  const v = merged.stats.verified, im = merged.stats.imported;
  const imgCount = PLANTS.filter(p => hasLicensedImage(p)).length;
  const pricedCount = PLANTS.filter(p => (ENGINEERING.entries[p.id]?.base || 0) > 0).length;
  $('#dataStatus').textContent = `植物 ${PLANTS.length} 条（已核验 ${v} · 导入待复核 ${im}）· 材料 ${MATERIALS.length} 项 · 水系小品灯具 ${FEATURES.length} 项 · 本地实景图 ${imgCount + MATERIALS.length + FEATURES.length} 张 · 定额单价覆盖 ${pricedCount}/${PLANTS.length}`;
  $('#plantLibStat').textContent = `全库 ${PLANTS.length} 种实景（8区核验 ${v} 种）`;
  $('#pickerSource').textContent = `全目录 ${PLANTS.length} 种本地实景照片 · 已核验 ${v} / 导入 ${im} · 100% 多规格定额覆盖`;
}

/* ---------------- 状态读取 ---------------- */
function currentState() {
  const chkM = $('#chkMeasures');
  const chkT = $('#chkTax');
  return {
    area: +$('#area').value || 0,
    green: +$('#green').value || 0,
    paving: +$('#paving').value || 0,
    grade: +$('#grade').value || 1,
    city: $('#city').value,
    climate: $('#climate').value,
    sun: $('#sun').value,
    site: $('#site').value,
    includeMeasures: chkM ? chkM.checked : false,
    includeTax: chkT ? chkT.checked : false,
    chosen: JSON.parse(JSON.stringify(state.chosen)),
    chosenFeatures: [...state.chosenFeatures],
    selectedMaterial: state.selectedMaterial,
    materialTier: state.materialTier || 'std',
    selectedStyle: state.selectedStyle,
    specTiers: JSON.parse(JSON.stringify(state.specTiers)),
    qtyAdjust: JSON.parse(JSON.stringify(state.qtyAdjust)),
    priceOverrides: JSON.parse(JSON.stringify(state.priceOverrides))
  };
}

/* ---------------- 渲染 ---------------- */
function renderSpace() {
  const s = balanceSpace($('#area').value, $('#green').value, $('#paving').value);
  const set = (id, v) => { const el = $(id); if (el) el.textContent = v; };
  set('#greenText', s.greenPct + '%');
  set('#pavingText', s.pavingPct + '%');
  set('#waterText', s.waterPct + '%');
  set('#greenArea', s.greenArea + '㎡');
  set('#pavingArea', s.pavingArea + '㎡');
  set('#waterArea', s.waterArea + '㎡');
  set('#kArea', s.totalArea + '㎡');
  set('#kGreen', s.greenArea + '㎡');
  set('#kPaving', s.pavingArea + '㎡');
  set('#kWater', s.waterArea + '㎡');
  set('#greenRate', s.greenPct + '%');
  set('#hardRate', round(100 - s.greenPct, 2) + '%');
  $('#segGreen').style.width = s.greenPct + '%';
  $('#segPaving').style.width = s.pavingPct + '%';
  $('#segWater').style.width = s.waterPct + '%';
  $('#water').value = s.waterPct;
}

function renderFlowerBorderReal() {
  const box = $('#flowerBorderReal');
  if (!box) return;
  const pickList = [
    ...(state.chosen.chosenTrees || []),
    ...(state.chosen.chosenShrubs || []),
    ...(state.chosen.chosenGround || [])
  ].map(id => PLANTS_BY_ID[id]).filter(Boolean);

  const buckets = { L5: [], L4: [], L3: [], L2: [], L1: [] };
  for (const p of pickList) {
    const code = (p.borderLayer || inferBorderLayer(p)).slice(0, 2);
    if (buckets[code]) buckets[code].push(p);
  }
  const fmt = (arr, fb) => arr.length
    ? arr.slice(0, 4).map(p => p.name).join(' · ') + (arr.length > 4 ? ` 等${arr.length}种` : '')
    : fb;
  const heroPhoto = resolvePhoto('./public/assets/layers/flower-border-real.jpg');
  box.innerHTML = `
    <div class="border-photo-stage" data-zoom-src="${heroPhoto}" data-zoom-title="华中8区五层花境实景配置全景" data-zoom-desc="从后至前依次为：上木造型罗汉松与红枫骨干层 → 中华木绣球与海桐球骨架层 → 蓝花鼠尾草、松果菊、细叶芒主调层 → 焦糖矾根与花叶玉簪镶边层 → 耐候钢收边与果岭草坪层。">
      <img src="${heroPhoto}" alt="庭院五层花境实景全景图" loading="lazy">
      <div class="border-layer-badges">
        <div class="bl-card"><span>L5 上木骨干层 (2.5–6.0m)</span><b>${fmt(buckets.L5, '特选造型罗汉松 · 羽毛枫 · 银杏')}</b></div>
        <div class="bl-card"><span>L4 背景骨架层 (1.2–2.5m)</span><b>${fmt(buckets.L4, '中华木绣球 · 南天竹 · 孝顺竹')}</b></div>
        <div class="bl-card"><span>L3 花境中景层 (0.5–1.2m)</span><b>${fmt(buckets.L3, '海桐球 · 林荫鼠尾草 · 松果菊 · 细叶芒')}</b></div>
        <div class="bl-card"><span>L2 前景镶边层 (0.15–0.5m)</span><b>${fmt(buckets.L2, '彩叶矾根 · 花叶玉簪 · 蓝羊茅')}</b></div>
        <div class="bl-card"><span>L1 地被水生层 (≤0.2m)</span><b>${fmt(buckets.L1, '果岭草混播坪 · 玉龙草 · 耐寒睡莲')}</b></div>
      </div>
    </div>`;
}

function renderChosen() {
  const st = currentState();
  renderFlowerBorderReal();
  for (const [key, box] of [['chosenTrees', '#chosenTrees'], ['chosenShrubs', '#chosenShrubs'], ['chosenGround', '#chosenGround']]) {
    const el = $(box);
    const ids = state.chosen[key];
    el.innerHTML = ids.length ? ids.map(id => {
      const p = PLANTS_BY_ID[id];
      const e = ENGINEERING.entries[id];
      if (!p || !e) return '';
      const tier = state.specTiers[id] || 'std';
      const sInfo = plantSpecInfo(e, tier);
      const pq = plantQuotaBreakdown(e, st.grade, tier);
      const autoQty = quantity(p, e, st, (state.chosen.chosenGround.length) || 1);
      const qty = state.qtyAdjust[id] !== undefined ? Number(state.qtyAdjust[id]) : autoQty;
      const unit = pq.total;
      const src = resolvePhoto(imagePath(p));
      const tiers = [['eco', '中小苗'], ['std', '标配苗'], ['premium', '特选苗']].map(([k, label]) =>
        `<button data-tier="${k}" data-plant="${id}" class="${tier === k ? 'active' : ''}">${label}</button>`).join('');
      const feat = (p.ornamentalFeatures || []).slice(0, 3).join(' / ');
      const layerShort = (p.borderLayer || '').split('-')[1] || '';
      return `<article class="plant-card">
        <div class="pc-top"><img class="plant-thumb" src="${src}" alt="${p.name}" loading="lazy" data-zoom-src="${src}" data-zoom-title="${p.name}（${p.latinName}）" data-zoom-desc="${sInfo.spec} · ${p.zone8Note || ''}">
          <div style="min-width:0"><h4 style="margin:0">${p.name}</h4><small>${p.latinName}</small>
          <div style="margin-top:4px;display:flex;gap:4px;flex-wrap:wrap">${layerShort ? '<span class="tag layer-tag">' + layerShort + '</span>' : ''}${feat ? '<span class="tag">' + feat + '</span>' : ''}</div></div>
          <button data-remove="${id}" data-target="${key}" title="移除" style="margin-left:auto;border:0;background:transparent;color:#a23b35;cursor:pointer;font-size:17px">×</button>
        </div>
        <div class="pc-tier">${tiers}</div>
        <div class="pc-spec-line" title="${sInfo.spec}">规格：<b>${sInfo.spec}</b></div>
        <div class="pc-quota-mini">苗木¥${pq.seedling} · 改良土¥${pq.soil} · 栽植¥${pq.planting} · 养护¥${pq.care}</div>
        ${p.zone8Note ? `<div class="pc-z8">${p.zone8Note}</div>` : ''}
        <div class="pc-qty">
          <div class="qty-stepper"><button data-qty="dec" data-plant="${id}">−</button><b>${qty}</b><button data-qty="inc" data-plant="${id}">＋</button></div>
          <span style="font-size:11px;color:var(--muted)">${e.unit} · ${state.qtyAdjust[id] !== undefined ? '手动' : '按面积'}</span>
          <div class="pc-price"><b>${money(unit)}/${e.unit}</b><small>合价 ${money(unit * qty)}</small></div>
        </div>
      </article>`;
    }).join('') : '<div class="empty">尚未选择。点击右上角按钮从百种实景植物库选配。</div>';
  }
}

function renderFeatures() {
  const st = currentState();
  const tabBox = $('#featCategoryTabs');
  if (tabBox) {
    const labelMap = { '全部': `全部(${FEATURES.length})`, '构筑物': '构筑物·廊架景墙', '水系': '水系·鱼池跌水', '小品': '置石·水钵喷灌', '庭院灯具': '全风格庭院灯' };
    tabBox.innerHTML = FEAT_CATEGORIES.map(c =>
      `<button type="button" class="chip ${state.featCategoryFilter === c ? 'active' : ''}" data-featcat="${c}">${labelMap[c] || c}</button>`
    ).join('');
  }

  const list = state.featCategoryFilter === '全部'
    ? FEATURES
    : FEATURES.filter(f => f.category === state.featCategoryFilter);

  $('#featureGrid').innerHTML = list.map(f => {
    const on = state.chosenFeatures.includes(f.id);
    const unitPrice = Math.round((f.price || 0) * st.grade);
    const src = resolvePhoto('./public/assets/' + f.localImage);
    return `<article class="feature-card ${on ? 'active' : ''}" data-feature="${f.id}">
      <div class="feat-thumb">
        <img src="${src}" alt="${f.name}" loading="lazy">
        <button type="button" class="zoom-pill" data-zoom-src="${src}" data-zoom-title="${f.name}" data-zoom-desc="${f.spec} · ${(f.layers || []).join(' / ')}">放大实景</button>
        <span class="sel-pill">${on ? '✓ 已选配' : '＋ 选配'}</span>
      </div>
      <header><div><h4>${f.name}</h4><small>${f.category} · ${f.spec}</small></div></header>
      <footer><b>${money(unitPrice)}/${f.unit}</b><small>${f.qtyHint}</small></footer>
      <ul>${(f.layers || []).map(l => `<li>${l}</li>`).join('')}</ul>
    </article>`;
  }).join('');
}

function renderMaterials() {
  const st = currentState();
  const catBox = $('#matCategoryTabs');
  if (catBox) {
    catBox.innerHTML = MAT_CATEGORIES.map(c =>
      `<button class="chip ${state.matCategoryFilter === c ? 'active' : ''}" data-matcat="${c}" type="button">${c}</button>`
    ).join('');
  }

  let visibleMats = MATERIALS;
  if (state.matCategoryFilter === '核心定额库') {
    visibleMats = MATERIALS.filter(m => m.pricingMode !== 'flat');
  } else if (!String(state.matCategoryFilter).startsWith('全部材料')) {
    visibleMats = MATERIALS.filter(m => m.category === state.matCategoryFilter);
  }
  const selectedObj = MATERIALS.find(x => x.id === state.selectedMaterial) || MATERIALS[0];
  if (selectedObj && !visibleMats.some(x => x.id === selectedObj.id)) {
    visibleMats = [selectedObj, ...visibleMats];
  }

  $('#materialGrid').innerHTML = visibleMats.map(m => {
    const qb = materialQuotaBreakdown(m, st.grade, m.id === state.selectedMaterial ? state.materialTier : 'std');
    const src = resolvePhoto(materialImagePath(m));
    return `<button class="material ${m.id === state.selectedMaterial ? 'active' : ''}" data-mat="${m.id}" type="button">
      <div class="mat-thumb"><img src="${src}" alt="${m.name}" loading="lazy"></div>
      <b>${m.name}</b><small>${qb.spec || m.spec}</small>
      <strong>${money(qb.total)}/${m.unit || '㎡'}</strong>
      <span class="mat-mini-quota">面层¥${qb.rows.surface} + 结合/基层¥${qb.rows.bedding + qb.rows.structuralBase} + 人工机械¥${qb.rows.laborMachine}</span>
    </button>`;
  }).join('');

  const m = selectedObj;
  const qb = materialQuotaBreakdown(m, st.grade, state.materialTier);
  $('#buildTitle').textContent = m.name + ' · ' + (qb.spec || m.spec);

  const tierBox = $('#matTierTabs');
  if (tierBox) {
    tierBox.innerHTML = [['eco', '轻载做法'], ['std', '标配做法'], ['premium', '车行重载']].map(([k, lbl]) =>
      `<button type="button" class="chip ${state.materialTier === k ? 'active' : ''}" data-mattier="${k}">${lbl}</button>`
    ).join('');
  }

  const selSrc = resolvePhoto(materialImagePath(m));
  const photoBanner = $('#buildPhotoBanner');
  if (photoBanner) {
    photoBanner.innerHTML = `<div class="mat-hero-photo" data-zoom-src="${selSrc}" data-zoom-title="${m.name}" data-zoom-desc="${qb.spec || m.spec} · ${m.note || ''}">
      <img src="${selSrc}" alt="${m.name}实景特写">
      <span class="mat-photo-badge">实景铺装微距 · 点击放大</span>
    </div>`;
  }

  const layerColors = ['#3b4952', '#b89f7d', '#7f8f96', '#627367'];
  const layers = (m.constructionLayers && m.constructionLayers.length)
    ? m.constructionLayers
    : (m.buildUp || []).map((d, i) => ({ name: `构造层 ${i + 1}`, desc: d }));
  $('#buildLayers').innerHTML = layers.map((l, i) =>
    `<li><span><i class="layer-visual" style="background:${layerColors[i % layerColors.length]}"></i><b>${l.name}</b></span><span>${l.desc}</span></li>`
  ).join('');

  $('#costTitle').textContent = money(qb.total) + ' /' + (m.unit || '㎡');

  const qCards = $('#quotaCards');
  if (qCards) {
    const qItems = [
      ['面层材料费（含损耗）', qb.rows.surface, '#1f684c'],
      ['找平结合层（砂浆/龙骨）', qb.rows.bedding, '#8a6f52'],
      ['结构基层（C20/C25砼+碎石）', qb.rows.structuralBase, '#344252'],
      ['人工与机械安装费', qb.rows.laborMachine, '#1676a5']
    ];
    qCards.innerHTML = qItems.map(([title, val, col]) => {
      const pct = qb.total ? Math.round(val / qb.total * 100) : 0;
      return `<div class="q-card"><div class="q-head"><small>${title}</small><b>${money(val)}</b></div>
        <div class="q-bar"><i style="width:${pct}%;background:${col}"></i></div><span class="q-pct">占综合单价 ${pct}%</span></div>`;
    }).join('');
  }

  const b7 = m.pricingMode === 'flat'
    ? {
        main: qb.rows.surface,
        sub: qb.rows.bedding + qb.rows.structuralBase,
        labor: Math.round(qb.rows.laborMachine * 0.68),
        machine: Math.round(qb.rows.laborMachine * 0.14),
        logistics: Math.round(qb.rows.laborMachine * 0.10),
        waste: Math.round(qb.rows.surface * ((m.lossPct || 5) / 100)),
        measure: qb.rows.laborMachine - Math.round(qb.rows.laborMachine * 0.68) - Math.round(qb.rows.laborMachine * 0.14) - Math.round(qb.rows.laborMachine * 0.10)
      }
    : materialBreakdown(m, st.grade).rows;

  const entries = [
    ['主材净价', b7.main], ['基层与结合层辅材', b7.sub], ['铺贴安装人工', b7.labor],
    ['切割夯实机械', b7.machine], ['场内外材料运输', b7.logistics],
    ['定额切割损耗', b7.waste], ['安全文明与养护措施', b7.measure]
  ];
  $('#costRows').innerHTML = entries.map(([v, val]) =>
    `<li><span>${v}</span><b>${money(val)}</b></li>`).join('');

  const lossVal = m.pricingMode === 'flat' ? (m.lossPct || 5) : ((m.wasteRate || 0.05) * 100);
  $('#wasteNote').textContent = `定额损耗率 ${lossVal.toFixed(0)}% · 依据：${m.sourceType || 'GB/T50858-2024定额基准'} · ${m.note || '含面层+结合层+结构基层+人工机械'}`;
}

function renderBOQ() {
  const st = currentState();
  const rows = buildBOQ(st, PLANTS, ENGINEERING, MATERIALS, FEATURES);
  const summary = buildBudgetSummary(rows, st);

  $('#boqBody').innerHTML = rows.map(r => {
    const sum = r.qty * r.unitPrice;
    const badge = r.source === 'placeholder' ? ' <small class="tag">预留</small>' : '';
    return `<tr><td>${r.division}</td><td>${r.name}${badge}</td><td>${r.spec}</td><td>${r.unit}</td><td>${r.qty}</td><td>${money(r.unitPrice)}</td><td class="quota-col">${r.quotaDetail || '—'}</td><td>${money(sum)}</td></tr>`;
  }).join('');

  const foot = $('#boqFoot');
  if (foot) {
    const extraRows = [];
    if (summary.measureCost > 0 || summary.taxCost > 0) {
      extraRows.push(`<tr class="sub-foot"><td colspan="7">① 分部分项工程直接费小计</td><td>${money(summary.directTotal)}</td></tr>`);
    }
    if (summary.measureCost > 0) {
      extraRows.push(`<tr class="sub-foot"><td colspan="7">② 场地工况与安全文明施工措施费（${st.site} · ${(summary.measureRate * 100).toFixed(1)}%）</td><td>${money(summary.measureCost)}</td></tr>`);
    }
    if (summary.taxCost > 0) {
      extraRows.push(`<tr class="sub-foot"><td colspan="7">③ 园林绿化工程增值税销项税额（9%）</td><td>${money(summary.taxCost)}</td></tr>`);
    }
    extraRows.push(`<tr><td colspan="7">施工预算基准总造价（折合单方约 ${money(summary.perM2)}/㎡）</td><td id="boqTotal">${money(summary.grandTotal)}</td></tr>`);
    foot.innerHTML = extraRows.join('');
  } else {
    $('#boqTotal').textContent = money(summary.grandTotal);
  }

  $('#kCost').textContent = money(summary.grandTotal);
  renderOwnerView(rows, summary, st);
  renderBudget(rows, summary, st);
  persistCurrent();
}

function renderOwnerView(rows, summary, st) {
  const total = summary.directTotal || 1;
  const byDiv = summary.byDivision;
  const plantCount = Object.values(st.chosen).flat().length;
  const box = $('#ownerView');
  box.innerHTML = `
    <div class="owner-summary">
      <div class="owner-hero"><small>项目施工预算基准估算总额</small><strong>${money(summary.grandTotal)}</strong><p>${st.city || '—'} · ${st.climate} · ${st.area}㎡ · 折合 ${money(summary.perM2)}/㎡</p></div>
      <div class="owner-chart">${Object.entries(byDiv).map(([k, v]) => {
        const pct = total ? (v / total * 100) : 0;
        return `<div class="owner-bar"><div class="owner-bar-label"><span>${k}分部</span><b>${money(v)} · ${pct.toFixed(0)}%</b></div><div class="owner-bar-track"><i style="width:${pct}%"></i></div></div>`;
      }).join('')}</div>
    </div>
    <div class="owner-points">
      <div><small>绿地率</small><b>${st.green}%</b></div>
      <div><small>硬景率</small><b>${100 - st.green}%</b></div>
      <div><small>选配植物</small><b>${plantCount} 种</b></div>
      <div><small>水系/构筑/灯具</small><b>${state.chosenFeatures.length} 项</b></div>
    </div>
    <p class="note">业主汇报版与施工预算定额版完全同源平账（分部分项直接费 ${money(summary.directTotal)}${summary.measureCost ? ' + 措施费 ' + money(summary.measureCost) : ''}${summary.taxCost ? ' + 税金 ' + money(summary.taxCost) : ''}）。</p>`;
}

/* ---------------- 风格选择（100% 本地高清实景封面照片） ---------------- */
function renderStyles() {
  if (!STYLES.length) return;
  $('#styleGrid').innerHTML = STYLES.map(s => {
    const coverSrc = resolvePhoto(s.coverImage || `./public/assets/styles/${s.id}.jpg`);
    return `
    <button class="style-card ${state.selectedStyle === s.id ? 'active' : ''}" data-style="${s.id}" type="button">
      <div class="style-cover"><img src="${coverSrc}" alt="${s.name}实景" loading="lazy"><span class="style-check">✓</span></div>
      <div class="style-body"><h4>${s.name}</h4><span class="en">${s.nameEn}</span>
        <div class="tagline">${s.tagline}</div></div>
    </button>`;
  }).join('');
  const cur = STYLES.find(s => s.id === state.selectedStyle);
  const stat = $('#styleStat'); if (stat) stat.textContent = cur ? '当前：' + cur.name : '未选择';
  const detail = $('#styleDetail');
  if (detail) detail.innerHTML = cur ? `<div class="style-desc">
      <div><small>植物与花境配置</small><p>${cur.desc.plants}</p></div>
      <div><small>硬景石材与铺装</small><p>${cur.desc.materials}</p></div>
      <div><small>构筑物、水系与风格灯具</small><p>${cur.desc.structures}</p></div>
    </div>` : '';
}

function applyStyle(id) {
  const s = STYLES.find(x => x.id === id);
  if (!s) return;
  state.selectedStyle = id;
  const d = s.defaults;
  state.chosen.chosenTrees = [...(d.trees || [])].filter(x => PLANTS_BY_ID[x]);
  state.chosen.chosenShrubs = [...(d.shrubs || [])].filter(x => PLANTS_BY_ID[x]);
  state.chosen.chosenGround = [...(d.ground || [])].filter(x => PLANTS_BY_ID[x]);
  state.chosenFeatures = [...(d.features || [])];
  state.selectedMaterial = MATERIALS.some(m => m.id === d.material) ? d.material : 'granite';
  state.specTiers = {};
  state.qtyAdjust = {};
  renderAll();
  toast('已装入实景风格套装：' + s.name);
}

/* ---------------- 单价覆写表 ---------------- */
function renderOverrides() {
  const body = $('#overrideBody'); if (!body) return;
  const st = currentState();
  const rows = buildBOQ(st, PLANTS, ENGINEERING, MATERIALS, FEATURES);
  const defaultRows = buildBOQ({ ...st, priceOverrides: {} }, PLANTS, ENGINEERING, MATERIALS, FEATURES);
  const defMap = {}; defaultRows.forEach(r => { if (r.rowKey) defMap[r.rowKey] = r.unitPrice; });
  const byKey = {};
  rows.forEach(r => { if (r.rowKey) byKey[r.rowKey] = r; });
  const entries = Object.entries(byKey);
  body.innerHTML = entries.length ? entries.map(([key, r]) => {
    const ov = state.priceOverrides[key];
    const custom = ov !== undefined && ov !== '';
    return `<tr><td>${r.name}<br><small style="color:var(--muted)">${r.spec}</small></td>
      <td>${r.unit}</td><td>${money(defMap[key])}</td>
      <td><input type="number" min="0" data-ov="${key}" value="${ov !== undefined ? ov : ''}" placeholder="输入实询单价"></td>
      <td class="ov-current">${money(r.unitPrice)}${custom ? '<span class="ov-custom">自定</span>' : ''}</td></tr>`;
  }).join('') : '<tr><td colspan="5" style="color:var(--muted)">先在上方选配植物与材料后，可在此覆写综合单价。</td></tr>';
}

/* ---------------- 底部预算条 + Hero ---------------- */
function renderBudget(rows, summary, st) {
  const total = summary.grandTotal;
  const perM2 = summary.perM2;
  const set = (id, v) => { const el = $(id); if (el) el.textContent = v; };
  set('#heroCost', money(total)); set('#heroPerM2', '约 ' + money(perM2) + '/㎡');
  set('#bbCost', money(total)); set('#bbPerM2', '约 ' + money(perM2) + '/㎡');
  set('#bbArea', st.area + '㎡');
  const space = balanceSpace(st.area, st.green, st.paving);
  set('#heroGreen', space.greenArea + '㎡'); set('#heroPaving', space.pavingArea + '㎡'); set('#heroWater', space.waterArea + '㎡');
  const colors = { '硬景': '#344252', '绿化': '#1f684c', '小品': '#8a6fb0', '构筑物': '#b07a3f', '水系': '#1676a5', '庭院灯具': '#d48b28' };
  const bb = $('#bbBreak');
  if (bb) {
    const parts = Object.entries(summary.byDivision).filter(([, v]) => v > 0).slice(0, 6).map(([k, v]) =>
      `<span><i style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${colors[k] || '#888'};margin-right:5px"></i>${k} <b>${money(v)}</b></span>`);
    if (summary.measureCost > 0) parts.push(`<span>措施 <b>${money(summary.measureCost)}</b></span>`);
    if (summary.taxCost > 0) parts.push(`<span>税金 <b>${money(summary.taxCost)}</b></span>`);
    bb.innerHTML = parts.join('');
  }
}

function renderAll() {
  renderSpace();
  renderChosen();
  renderFeatures();
  renderMaterials();
  renderBOQ();
  renderStyles();
  renderOverrides();
}

/* ---------------- 选品抽屉 ---------------- */
function chips(id, items, key) {
  const el = $(id);
  if (!el) return;
  el.innerHTML = items.map(x => {
    const label = x === '全部' ? '全部' : (key === 'month' ? x + '月' : x);
    const active = (key === 'month' && x === '全部' && !state.filters.month) || String(state.filters[key]) === String(x);
    return `<button class="chip ${active ? 'active' : ''}" data-filter="${key}" data-value="${x}" type="button">${label}</button>`;
  }).join('');
}

function renderPicker() {
  chips('#categoryTabs', CATEGORIES, 'category');
  chips('#layerTabs', BORDER_LAYERS, 'borderLayer');
  chips('#featureTabs', FEATURES_OPT, 'feature');
  chips('#seasonTabs', SEASONS, 'season');
  chips('#monthTabs', MONTHS, 'month');
  chips('#sourceTabs', ['全部', '已核验', '导入待复核'], 'source');
  $('#pickerClimate').textContent = $('#climate').value + ' · 依据《600种景观园林植物图鉴》与适生区过滤';

  let list = filterPlants(PLANTS, ENGINEERING, {
    climate: $('#climate').value,
    category: state.filters.category,
    borderLayer: state.filters.borderLayer,
    feature: state.filters.feature,
    season: state.filters.season,
    month: state.filters.month,
    keyword: $('#search').value
  });
  if (state.filters.source === '已核验') list = list.filter(p => p.reviewStatus === 'botanical-verified');
  if (state.filters.source === '导入待复核') list = list.filter(p => String(p.reviewStatus).startsWith('imported'));

  $('#matchCount').textContent = list.length + ' / ' + PLANTS.length + ' 条匹配';
  const pages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
  if (PICKER_PAGE > pages) PICKER_PAGE = pages;
  const pageList = list.slice((PICKER_PAGE - 1) * PAGE_SIZE, PICKER_PAGE * PAGE_SIZE);
  const grade = +$('#grade').value || 1;

  $('#pickerGrid').innerHTML = pageList.map(p => {
    const e = ENGINEERING.entries[p.id];
    const target = e.target;
    const added = state.chosen[target].includes(p.id);
    const label = statusLabel(p);
    const cls = label === '已核验' ? 'ok' : 'warn';
    const src = resolvePhoto(imagePath(p));
    const stdSpec = plantSpecInfo(e, 'std').spec;
    const thumb = `<div class="pick-thumb" data-zoom-src="${src}" data-zoom-title="${p.name}（${p.latinName}）" data-zoom-desc="${stdSpec}"><img src="${src}" alt="${p.name}" loading="lazy"><span class="img-badge">实景照片</span></div>`;
    const ph = p.phenology || {};
    const pheno = (ph.flowerMonths?.length ? '花' + ph.flowerMonths.join(',') : '') +
      (ph.fruitMonths?.length ? ' 果' + ph.fruitMonths.join(',') : '') +
      (ph.colorMonths?.length ? ' 色' + ph.colorMonths.join(',') : '');
    const pEco = plantUnitPrice(e, grade, 'eco');
    const pStd = plantUnitPrice(e, grade, 'std');
    const pPre = plantUnitPrice(e, grade, 'premium');
    return `<article class="pick">
      ${thumb}
      <h4>${p.name} ${added ? '<small class="tag">已加入</small>' : ''}<span class="review ${cls}">${label}</span></h4>
      <em>${p.latinName}</em>
      <p>${(p.borderLayer || '').split('-')[1] || ''} · ${(p.categories || []).join(' / ')}${(p.ornamentalFeatures || []).length ? '<br>' + p.ornamentalFeatures.join(' / ') : ''}${pheno ? '<br><span class="pheno">物候 ' + pheno + '月</span>' : ''}<br><b>标配：</b>${stdSpec}</p>
      <footer><div><b>${money(pStd)}/${e.unit}</b><small style="display:block;font-size:10px">三档 ${money(pEco)}~${money(pPre)}</small></div><button data-add="${p.id}" data-target="${target}" ${added ? 'disabled' : ''}>${added ? '已加入' : '加入方案'}</button></footer>
      <div class="pick-source">${priceLabel(p)}<span class="price-tag verified">${priceTypeTag(p)}</span> · 本地实景图库</div>
    </article>`;
  }).join('') || '<div class="empty">当前筛选无匹配项，可切换「全部气候区」或清空搜索词。</div>';

  const pager = $('#pickerPager');
  if (pager) {
    pager.innerHTML = pages <= 1 ? '' :
      `<button data-page="prev" ${PICKER_PAGE === 1 ? 'disabled' : ''}>‹ 上一页</button>
       <span>第 ${PICKER_PAGE} / ${pages} 页</span>
       <button data-page="next" ${PICKER_PAGE === pages ? 'disabled' : ''}>下一页 ›</button>`;
  }
}

function openPicker(def) {
  state.filters.category = def === '灌木' ? '灌木与球类' : def === '地被' ? '宿根花卉' : '全部';
  if (def === '地被' && !CATEGORIES.includes('宿根花卉')) state.filters.category = '全部';
  state.filters.borderLayer = '全部';
  state.filters.feature = '全部';
  state.filters.season = '全部';
  state.filters.month = null;
  state.filters.source = '全部';
  PICKER_PAGE = 1;
  $('#search').value = '';
  $('#drawer').classList.add('open');
  $('#drawer').setAttribute('aria-hidden', 'false');
  renderPicker();
}

/* ---------------- 方案存取与对比 ---------------- */
function snapshot() {
  const s = currentState();
  const rows = buildBOQ(s, PLANTS, ENGINEERING, MATERIALS, FEATURES);
  s.total = buildBudgetSummary(rows, s).grandTotal;
  return s;
}
function applySnapshot(s) {
  if (!validSnapshot(s)) return;
  $('#city').value = s.city || '';
  $('#climate').value = s.climate || '华中过渡';
  $('#area').value = s.area;
  $('#sun').value = s.sun || '南向 / 全日照';
  $('#grade').value = s.grade || 1;
  $('#site').value = s.site || '毛坯新院（常规进场）';
  $('#green').value = s.green;
  $('#paving').value = s.paving;
  if ($('#chkMeasures') && s.includeMeasures !== undefined) $('#chkMeasures').checked = !!s.includeMeasures;
  if ($('#chkTax') && s.includeTax !== undefined) $('#chkTax').checked = !!s.includeTax;
  state.chosen = JSON.parse(JSON.stringify(s.chosen));
  state.chosenFeatures = [...(s.chosenFeatures || [])];
  state.selectedMaterial = s.selectedMaterial;
  state.materialTier = s.materialTier || 'std';
  state.selectedStyle = s.selectedStyle || null;
  state.specTiers = JSON.parse(JSON.stringify(s.specTiers || {}));
  state.qtyAdjust = JSON.parse(JSON.stringify(s.qtyAdjust || {}));
  state.priceOverrides = JSON.parse(JSON.stringify(s.priceOverrides || {}));
  renderAll();
}
function persistCurrent() {
  try { localStorage.setItem('courtyard-current-v3', JSON.stringify(snapshot())); } catch {}
}
function loadCurrent() {
  try {
    const s = JSON.parse(localStorage.getItem('courtyard-current-v3'));
    if (s && validSnapshot(s)) applySnapshot(s);
  } catch {}
}
function renderCompare() {
  const cur = snapshot();
  const cards = [['当前', cur], ...['A', 'B', 'C'].map(k => {
    try { return [k, JSON.parse(localStorage.getItem('courtyard-slot-' + k))]; } catch { return [k, null]; }
  })];
  $('#compareGrid').innerHTML = cards.map(([k, s]) => s && validSnapshot(s)
    ? `<article class="compare-card"><small>方案 ${k}</small><h3>${s.city} · ${s.climate}</h3><strong>${money(s.total)}</strong>
       <p>${s.area}㎡ · 绿化 ${s.green}% · 铺装 ${s.paving}%</p>
       <p>植物 ${Object.values(s.chosen).flat().length} 种 · 水系小品灯具 ${(s.chosenFeatures || []).length} 项</p>
       ${k !== '当前' ? `<button class="button apply-slot" data-slot="${k}">应用此方案</button>` : ''}</article>`
    : `<article class="compare-card empty-slot"><small>方案 ${k}</small><p>尚未保存</p></article>`).join('');
}

/* ---------------- 事件绑定 ---------------- */
function bindEvents() {
  // 全局实景大图灯箱点击委托
  document.body.addEventListener('click', e => {
    const z = e.target.closest('[data-zoom-src]');
    if (z) {
      e.stopPropagation();
      openLightbox(z.dataset.zoomSrc, z.dataset.zoomTitle, z.dataset.zoomDesc);
    }
  });
  $$('.img-modal-close').forEach(b => b.onclick = () => {
    const m = $('#imgModal');
    if (m) { m.classList.remove('open'); m.setAttribute('aria-hidden', 'true'); }
  });

  $$('.open-picker').forEach(b => b.onclick = () => openPicker(b.dataset.default));
  $$('[data-close]').forEach(b => b.onclick = () => {
    $('#drawer').classList.remove('open');
    $('#drawer').setAttribute('aria-hidden', 'true');
  });
  $('#drawer').addEventListener('click', e => {
    if (e.target.dataset.filter) {
      const key = e.target.dataset.filter;
      let v = e.target.dataset.value;
      if (key === 'month') v = v === '全部' ? null : Number(v);
      state.filters[key] = v;
      PICKER_PAGE = 1;
      renderPicker();
    }
    if (e.target.dataset.page) {
      PICKER_PAGE += e.target.dataset.page === 'next' ? 1 : -1;
      renderPicker();
      const aside = $('#drawer aside');
      if (aside) aside.scrollTop = 0;
    }
    if (e.target.dataset.add) {
      const id = e.target.dataset.add;
      const target = e.target.dataset.target;
      if (!state.chosen[target].includes(id)) {
        state.chosen[target].push(id);
        renderAll();
        renderPicker();
        toast('已加入方案并更新花境与施工预算');
      }
    }
  });
  $('#search').oninput = () => { PICKER_PAGE = 1; renderPicker(); };

  $('#plants').addEventListener('click', e => {
    if (e.target.dataset.remove) {
      const key = e.target.dataset.target;
      state.chosen[key] = state.chosen[key].filter(x => x !== e.target.dataset.remove);
      renderAll();
      return;
    }
    const tierBtn = e.target.closest('[data-tier]');
    if (tierBtn) {
      state.specTiers[tierBtn.dataset.plant] = tierBtn.dataset.tier;
      renderChosen(); renderBOQ(); renderOverrides();
      return;
    }
    const qtyBtn = e.target.closest('[data-qty]');
    if (qtyBtn) {
      const id = qtyBtn.dataset.plant;
      const st = currentState();
      const p = PLANTS_BY_ID[id], en = ENGINEERING.entries[id];
      const cur = state.qtyAdjust[id] !== undefined ? Number(state.qtyAdjust[id])
        : quantity(p, en, st, (state.chosen.chosenGround.length) || 1);
      const next = Math.max(0, round(cur + (qtyBtn.dataset.qty === 'inc' ? 1 : -1), 2));
      state.qtyAdjust[id] = next;
      renderChosen(); renderBOQ(); renderOverrides();
    }
  });

  const featTabBox = $('#featCategoryTabs');
  if (featTabBox) {
    featTabBox.addEventListener('click', e => {
      const b = e.target.closest('[data-featcat]');
      if (b) { state.featCategoryFilter = b.dataset.featcat; renderFeatures(); }
    });
  }

  $('#featureGrid').addEventListener('click', e => {
    if (e.target.closest('[data-zoom-src]')) return;
    const card = e.target.closest('[data-feature]');
    if (!card) return;
    const id = card.dataset.feature;
    state.chosenFeatures = state.chosenFeatures.includes(id)
      ? state.chosenFeatures.filter(x => x !== id)
      : [...state.chosenFeatures, id];
    renderFeatures();
    renderBOQ();
    renderOverrides();
  });

  const matCatBox = $('#matCategoryTabs');
  if (matCatBox) {
    matCatBox.addEventListener('click', e => {
      const b = e.target.closest('[data-matcat]');
      if (b) { state.matCategoryFilter = b.dataset.matcat; renderMaterials(); }
    });
  }

  const matTierBox = $('#matTierTabs');
  if (matTierBox) {
    matTierBox.addEventListener('click', e => {
      const b = e.target.closest('[data-mattier]');
      if (b) { state.materialTier = b.dataset.mattier; renderMaterials(); renderBOQ(); renderOverrides(); }
    });
  }

  $('#materialGrid').addEventListener('click', e => {
    const b = e.target.closest('[data-mat]');
    if (b) { state.selectedMaterial = b.dataset.mat; renderMaterials(); renderBOQ(); renderOverrides(); }
  });

  ['#area', '#green', '#paving'].forEach(id => $(id).addEventListener('input', () => { renderSpace(); renderChosen(); renderMaterials(); renderBOQ(); renderOverrides(); }));
  ['#grade', '#climate', '#site'].forEach(id => $(id).addEventListener('change', () => { renderChosen(); renderFeatures(); renderMaterials(); renderBOQ(); renderOverrides(); }));
  ['#chkMeasures', '#chkTax'].forEach(id => {
    const el = $(id);
    if (el) el.addEventListener('change', () => renderBOQ());
  });

  $$('.slot-save').forEach(b => b.onclick = () => {
    try {
      localStorage.setItem('courtyard-slot-' + b.dataset.slot, JSON.stringify(snapshot()));
      toast('方案 ' + b.dataset.slot + ' 已保存至本地');
    } catch {
      toast('当前预览环境限制本地存储');
    }
  });
  $('#compare').onclick = () => { renderCompare(); $('#compareModal').classList.add('open'); };
  $$('.compare-close').forEach(b => b.onclick = () => $('#compareModal').classList.remove('open'));
  $('#compareModal').addEventListener('click', e => {
    const b = e.target.closest('.apply-slot');
    if (b) {
      try {
        applySnapshot(JSON.parse(localStorage.getItem('courtyard-slot-' + b.dataset.slot)));
        $('#compareModal').classList.remove('open');
        toast('已应用方案 ' + b.dataset.slot);
      } catch {}
    }
  });
  $('#theme').onclick = () => {
    const dark = document.body.classList.toggle('dark');
    $('#theme').textContent = dark ? '浅色' : '深色';
  };
  $$('.tab').forEach(t => t.onclick = () => {
    $$('.tab').forEach(x => x.classList.remove('active'));
    t.classList.add('active');
    state.view = t.dataset.view;
    const isCost = state.view === 'cost';
    $('.table').hidden = !isCost;
    $('#ownerView').hidden = isCost;
  });
  $('#export').onclick = () => {
    const st = currentState();
    const rows = buildBOQ(st, PLANTS, ENGINEERING, MATERIALS, FEATURES);
    const summary = buildBudgetSummary(rows, st);
    const csv = toCSV(rows, summary);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    a.download = '庭院设计百宝箱-施工预算基准清单.csv';
    a.click();
    URL.revokeObjectURL(a.href);
    toast('已导出 ' + rows.length + ' 条施工定额预算清单');
  };
  const printBtn = $('#printBoq');
  if (printBtn) printBtn.onclick = () => { if (typeof window.print === 'function') window.print(); };

  $('#styleGrid').addEventListener('click', e => {
    const card = e.target.closest('[data-style]');
    if (card) applyStyle(card.dataset.style);
  });

  const ovBody = $('#overrideBody');
  if (ovBody) {
    ovBody.addEventListener('change', e => {
      const inp = e.target.closest('[data-ov]'); if (!inp) return;
      const key = inp.dataset.ov;
      if (inp.value === '') delete state.priceOverrides[key];
      else state.priceOverrides[key] = Number(inp.value);
      renderBOQ(); renderOverrides();
    });
  }
  const resetBtn = $('#resetOverrides');
  if (resetBtn) resetBtn.onclick = () => { state.priceOverrides = {}; renderBOQ(); renderOverrides(); toast('已全部恢复施工定额基准单价'); };

  $$('.bb-view').forEach(b => b.onclick = () => {
    const view = b.dataset.bbview;
    const tab = [...document.querySelectorAll('.tab')].find(t => t.dataset.view === view);
    if (tab) tab.click();
    $$('.bb-view').forEach(x => x.classList.toggle('active', x === b));
    $('#boq').scrollIntoView({ behavior: 'smooth' });
  });
  $$('[data-goto]').forEach(b => b.onclick = () => $(b.dataset.goto).scrollIntoView({ behavior: 'smooth' }));
  const stepLinks = [...document.querySelectorAll('.steps a')];
  if (stepLinks.length && 'IntersectionObserver' in window) {
    const io = new IntersectionObserver(entries => {
      entries.forEach(en => {
        if (en.isIntersecting) {
          stepLinks.forEach(a => a.classList.toggle('active', a.dataset.step === en.target.id));
        }
      });
    }, { rootMargin: '-15% 0px -70% 0px' });
    ['project', 'style', 'space', 'plants', 'features', 'materials', 'boq'].forEach(id => { const el = document.getElementById(id); if (el) io.observe(el); });
  }
}

/* ---------------- 启动 ---------------- */
(async function init() {
  try {
    await loadData();
    // 默认装入华中8区实景组合（特选造型罗汉松、羽毛枫、银杏 + 海桐球、中华木绣球 + 矾根、鼠尾草、果岭草 + 锦鲤池、新中式宫灯与照树射灯）
    state.chosen.chosenTrees = ['podocarpus-macrophyllus-styled', 'acer-palmatum-dissectum', 'ginkgo-biloba'];
    state.chosen.chosenShrubs = ['pittosporum-tobira', 'viburnum-macrocephalum', 'syringa-oblata'];
    state.chosen.chosenGround = ['heuchera-micrantha', 'salvia-nemorosa', 'hosta-plantaginea', 'cynodon-dactylon-greens'];
    state.chosenFeatures = ['moon-gate-wall', 'pond', 'light-chinese-palace', 'light-tree-uplight'];
    bindEvents();
    loadCurrent();
    renderAll();
  } catch (err) {
    console.error(err);
    $('#dataStatus').textContent = '数据加载失败：' + err.message + '（请通过本地/内网静态服务器打开，或使用离线单文件版）';
    $('#dataStrip').classList.add('error');
  }
})();
