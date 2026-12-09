/**
 * 灵感屋 · 庭院设计百宝箱 — 前端主控 (Atelier Studio Edition)
 * 100% 本地高清实景图库 + 华中8区百种植物硬景水系灯具 + GB/T 50858-2024 多规格施工定额全覆盖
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
const esc = s => String(s ?? '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;');

let PLANTS = [], ENGINEERING = null, MATERIALS = [], FEATURES = [], PLANTS_BY_ID = {}, STYLES = [];
let PICKER_PAGE = 1;
const PAGE_SIZE = 24;

let CATEGORIES = ['全部'], FEATURES_OPT = ['全部'], BORDER_LAYERS = ['全部'];
const SEASONS = ['全部', '春', '夏', '秋', '冬'];
const MONTHS = ['全部', 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
let MAT_CATEGORIES = ['核心定额库'];
let FEAT_CATEGORIES = ['全部'];
let toastTimer = null;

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
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => x.classList.remove('show'), 1900);
}

function syncBodyScrollLock() {
  const anyOpen = ['#drawer', '#compareModal', '#imgModal'].some(sel => {
    const el = $(sel);
    return el && el.classList.contains('open');
  });
  document.body.classList.toggle('modal-open', anyOpen);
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
  syncBodyScrollLock();
}

function closeAllModals() {
  ['#imgModal', '#compareModal', '#drawer'].forEach(sel => {
    const el = $(sel);
    if (el && el.classList.contains('open')) {
      el.classList.remove('open');
      el.setAttribute('aria-hidden', 'true');
    }
  });
  syncBodyScrollLock();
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

/* ---------------- 渲染：空间闭合配比与环形图 ---------------- */
function renderSpaceDonutSvg(s) {
  const r = 44;
  const c = 2 * Math.PI * r;
  const gLen = (s.greenPct / 100) * c;
  const pLen = (s.pavingPct / 100) * c;
  const wLen = Math.max(0, c - gLen - pLen);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 116 116">
    <circle cx="58" cy="58" r="${r}" fill="none" stroke="var(--bg-subtle)" stroke-width="11"/>
    <g transform="rotate(-90 58 58)">
      <circle cx="58" cy="58" r="${r}" fill="none" stroke="var(--green)" stroke-width="11"
        stroke-dasharray="${gLen.toFixed(2)} ${c.toFixed(2)}" stroke-dashoffset="0"/>
      <circle cx="58" cy="58" r="${r}" fill="none" stroke="var(--slate)" stroke-width="11"
        stroke-dasharray="${pLen.toFixed(2)} ${c.toFixed(2)}" stroke-dashoffset="${(-gLen).toFixed(2)}"/>
      <circle cx="58" cy="58" r="${r}" fill="none" stroke="var(--blue)" stroke-width="11"
        stroke-dasharray="${wLen.toFixed(2)} ${c.toFixed(2)}" stroke-dashoffset="${(-(gLen + pLen)).toFixed(2)}"/>
    </g>
    <text x="58" y="55" text-anchor="middle" font-size="16" font-weight="700" fill="var(--ink)" font-family="Songti SC,Georgia,serif">${s.totalArea}㎡</text>
    <text x="58" y="71" text-anchor="middle" font-size="10" fill="var(--muted)">100% 闭合</text>
  </svg>`;
}

function renderSpace() {
  const s = balanceSpace($('#area').value, $('#green').value, $('#paving').value);
  if (+$('#green').value !== s.greenPct) $('#green').value = s.greenPct;
  if (+$('#paving').value !== s.pavingPct) $('#paving').value = s.pavingPct;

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

  const donut = $('#spaceDonut');
  if (donut) donut.innerHTML = renderSpaceDonutSvg(s);
}

/* ---------------- 渲染：五层花境实景导览与植物群落 ---------------- */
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
    ? arr.slice(0, 4).map(p => esc(p.name)).join(' · ') + (arr.length > 4 ? ` 等${arr.length}种` : '')
    : fb;
  const badgeCount = arr => arr.length ? `<em>已配 ${arr.length}</em>` : '';
  const heroPhoto = resolvePhoto('./public/assets/layers/flower-border-real.jpg');

  box.innerHTML = `
    <div class="border-photo-stage" data-zoom-src="${esc(heroPhoto)}" data-zoom-title="华中8区五层花境实景配置全景" data-zoom-desc="从后至前依次为：上木造型罗汉松与红枫骨干层 → 中华木绣球与海桐球骨架层 → 蓝花鼠尾草、松果菊、细叶芒主调层 → 焦糖矾根与花叶玉簪镶边层 → 耐候钢收边与果岭草坪层。">
      <span class="atelier-watermark">灵感屋</span>
      <img src="${esc(heroPhoto)}" alt="庭院五层花境实景全景图" loading="lazy">
      <div class="border-layer-badges">
        <div class="bl-card"><div class="bl-card-head"><span>L5 上木骨干层 (2.5–6.0m)</span>${badgeCount(buckets.L5)}</div><b>${fmt(buckets.L5, '特选造型罗汉松 · 羽毛枫 · 银杏')}</b></div>
        <div class="bl-card"><div class="bl-card-head"><span>L4 背景骨架层 (1.2–2.5m)</span>${badgeCount(buckets.L4)}</div><b>${fmt(buckets.L4, '中华木绣球 · 南天竹 · 孝顺竹')}</b></div>
        <div class="bl-card"><div class="bl-card-head"><span>L3 花境中景层 (0.5–1.2m)</span>${badgeCount(buckets.L3)}</div><b>${fmt(buckets.L3, '海桐球 · 林荫鼠尾草 · 松果菊 · 细叶芒')}</b></div>
        <div class="bl-card"><div class="bl-card-head"><span>L2 前景镶边层 (0.15–0.5m)</span>${badgeCount(buckets.L2)}</div><b>${fmt(buckets.L2, '彩叶矾根 · 花叶玉簪 · 蓝羊茅')}</b></div>
        <div class="bl-card"><div class="bl-card-head"><span>L1 地被水生层 (≤0.2m)</span>${badgeCount(buckets.L1)}</div><b>${fmt(buckets.L1, '果岭草混播坪 · 玉龙草 · 耐寒睡莲')}</b></div>
      </div>
    </div>`;
}

function renderChosen() {
  const st = currentState();
  renderFlowerBorderReal();

  const groups = [
    ['chosenTrees', '#chosenTrees', '#countTrees'],
    ['chosenShrubs', '#chosenShrubs', '#countShrubs'],
    ['chosenGround', '#chosenGround', '#countGround']
  ];

  for (const [key, box, countSel] of groups) {
    const el = $(box);
    const ids = state.chosen[key];
    const countEl = $(countSel);
    if (countEl) countEl.textContent = `已选 ${ids.length} 种`;

    el.innerHTML = ids.length ? ids.map(id => {
      const p = PLANTS_BY_ID[id];
      const e = ENGINEERING.entries[id];
      if (!p || !e) return '';
      const tier = state.specTiers[id] || 'std';
      const sInfo = plantSpecInfo(e, tier);
      const pq = plantQuotaBreakdown(e, st.grade, tier);
      const autoQty = quantity(p, e, st, (state.chosen.chosenGround.length) || 1);
      const isManual = state.qtyAdjust[id] !== undefined;
      const qty = isManual ? Number(state.qtyAdjust[id]) : autoQty;
      const unit = pq.total;
      const src = resolvePhoto(imagePath(p));
      const tiers = [['eco', '中小苗'], ['std', '标配苗'], ['premium', '特选苗']].map(([k, label]) =>
        `<button type="button" data-tier="${k}" data-plant="${esc(id)}" class="${tier === k ? 'active' : ''}">${label}</button>`).join('');
      const feat = (p.ornamentalFeatures || []).slice(0, 3).join(' / ');
      const layerShort = (p.borderLayer || '').split('-')[1] || '';

      return `<article class="plant-card">
        <div class="pc-top">
          <img class="plant-thumb" src="${esc(src)}" alt="${esc(p.name)}" loading="lazy"
            data-zoom-src="${esc(src)}" data-zoom-title="${esc(p.name)}（${esc(p.latinName)}）"
            data-zoom-desc="${esc(sInfo.spec)} · ${esc(p.zone8Note || '')}">
          <div class="pc-title-box">
            <h4>${esc(p.name)}</h4>
            <small class="latin">${esc(p.latinName)}</small>
            <div class="pc-tags">
              ${layerShort ? `<span class="tag layer-tag">${esc(layerShort)}</span>` : ''}
              ${feat ? `<span class="tag">${esc(feat)}</span>` : ''}
            </div>
          </div>
          <button class="pc-remove" type="button" data-remove="${esc(id)}" data-target="${key}" title="从方案移除">×</button>
        </div>
        <div class="pc-tier">${tiers}</div>
        <div class="pc-spec-line" title="${esc(sInfo.spec)}">规格：<b>${esc(sInfo.spec)}</b></div>
        <div class="pc-quota-mini">苗木¥${pq.seedling} · 改良土¥${pq.soil} · 栽植¥${pq.planting} · 养护¥${pq.care}</div>
        ${p.zone8Note ? `<div class="pc-z8">${esc(p.zone8Note)}</div>` : ''}
        <div class="pc-qty">
          <div class="qty-stepper">
            <button type="button" data-qty="dec" data-plant="${esc(id)}" aria-label="减少数量">−</button>
            <b>${qty}</b>
            <button type="button" data-qty="inc" data-plant="${esc(id)}" aria-label="增加数量">＋</button>
          </div>
          ${isManual
            ? `<button type="button" class="qty-reset-btn" data-qty="reset" data-plant="${esc(id)}" title="恢复按面积自动测算">${esc(e.unit)} · 恢复自动 ↺</button>`
            : `<span class="qty-mode-tag">${esc(e.unit)} · 按面积配算</span>`}
          <div class="pc-price">
            <b>${money(unit)}/${esc(e.unit)}</b>
            <small>合价 ${money(unit * qty)}</small>
          </div>
        </div>
      </article>`;
    }).join('') : '<div class="empty">当前层级暂未配置植物。点击右上角按钮从百种实景植物图鉴中选配。</div>';
  }
}

/* ---------------- 渲染：构筑物、水系与庭院灯具 ---------------- */
function renderFeatures() {
  const st = currentState();
  const tabBox = $('#featCategoryTabs');
  if (tabBox) {
    const labelMap = {
      '全部': `全部要素 (${FEATURES.length})`,
      '构筑物': '构筑物 · 廊架景墙',
      '水系': '水系 · 鱼池跌水',
      '小品': '置石 · 水钵喷灌',
      '庭院灯具': '全风格庭院灯'
    };
    tabBox.innerHTML = FEAT_CATEGORIES.map(c =>
      `<button type="button" class="chip ${state.featCategoryFilter === c ? 'active' : ''}" data-featcat="${esc(c)}">${esc(labelMap[c] || c)}</button>`
    ).join('');
  }

  const list = state.featCategoryFilter === '全部'
    ? FEATURES
    : FEATURES.filter(f => f.category === state.featCategoryFilter);

  $('#featureGrid').innerHTML = list.map(f => {
    const on = state.chosenFeatures.includes(f.id);
    const unitPrice = Math.round((f.price || 0) * st.grade);
    const src = resolvePhoto('./public/assets/' + f.localImage);
    return `<article class="feature-card ${on ? 'active' : ''}" data-feature="${esc(f.id)}">
      <div class="feat-thumb">
        <img src="${esc(src)}" alt="${esc(f.name)}" loading="lazy">
        <span class="feat-cat-tag">${esc(f.category)}</span>
        <button type="button" class="zoom-pill" data-zoom-src="${esc(src)}" data-zoom-title="${esc(f.name)}" data-zoom-desc="${esc(f.spec)} · ${esc((f.layers || []).join(' / '))}">放大实景</button>
        <span class="sel-pill">${on ? '✓ 已入册' : '＋ 选配'}</span>
      </div>
      <header>
        <div>
          <h4>${esc(f.name)}</h4>
          <small>${esc(f.spec)}</small>
        </div>
      </header>
      <footer>
        <b>${money(unitPrice)}/${esc(f.unit)}</b>
        <small>${esc(f.qtyHint)}</small>
      </footer>
      <ul>${(f.layers || []).map(l => `<li>${esc(l)}</li>`).join('')}</ul>
    </article>`;
  }).join('');
}

/* ---------------- 渲染：硬景铺装选材墙与构造定额拆解 ---------------- */
/** 最大余数法整数平账：确保前端显示的各项整数金额相加严格等于综合单价显示整数 */
function roundToSum(nums, targetTotal) {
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

function computeClosedSevenRows(m, qb, grade) {
  const targetInt = Math.round(qb.total || 0);
  if (m.pricingMode !== 'flat' && (state.materialTier === 'std' || !(m.specs && m.specs[state.materialTier]))) {
    const r = materialBreakdown(m, grade).rows;
    const keys = ['main', 'sub', 'labor', 'machine', 'logistics', 'waste', 'measure'];
    const ints = roundToSum(keys.map(k => r[k]), targetInt);
    return Object.fromEntries(keys.map((k, idx) => [k, ints[idx]]));
  }
  const lossFrac = m.pricingMode === 'flat' ? ((m.lossPct || 5) / 100) : (m.wasteRate || 0.05);
  const matPool = qb.rows.surface + qb.rows.bedding + qb.rows.structuralBase;
  const rawWaste = matPool * (lossFrac / (1 + lossFrac));
  const surfaceRatio = matPool > 0 ? (qb.rows.surface / matPool) : 0.65;
  const rawMain = Math.max(1, qb.rows.surface - rawWaste * surfaceRatio);
  const rawSub = Math.max(1, matPool - rawMain - rawWaste);

  const p = m.pricing || {};
  const pSum = (Number(p.labor) || 0) + (Number(p.machine) || 0) + (Number(p.logistics) || 0) + (Number(p.measure) || 0);
  const lm = qb.rows.laborMachine;
  const rawLabor = lm * (pSum > 0 ? (Number(p.labor) || 0) / pSum : 0.68);
  const rawMachine = lm * (pSum > 0 ? (Number(p.machine) || 0) / pSum : 0.14);
  const rawLogistics = lm * (pSum > 0 ? (Number(p.logistics) || 0) / pSum : 0.10);
  const rawMeasure = Math.max(0.5, lm - rawLabor - rawMachine - rawLogistics);

  const keys = ['main', 'sub', 'labor', 'machine', 'logistics', 'waste', 'measure'];
  const ints = roundToSum([rawMain, rawSub, rawLabor, rawMachine, rawLogistics, rawWaste, rawMeasure], targetInt);
  return Object.fromEntries(keys.map((k, idx) => [k, ints[idx]]));
}

function renderMaterials() {
  const st = currentState();
  const catBox = $('#matCategoryTabs');
  if (catBox) {
    catBox.innerHTML = MAT_CATEGORIES.map(c =>
      `<button class="chip ${state.matCategoryFilter === c ? 'active' : ''}" data-matcat="${esc(c)}" type="button">${esc(c)}</button>`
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
    const tot = qb.total || 1;
    const p1 = Math.round(qb.rows.surface / tot * 100);
    const p2 = Math.round(qb.rows.bedding / tot * 100);
    const p3 = Math.round(qb.rows.structuralBase / tot * 100);
    const p4 = Math.max(2, 100 - p1 - p2 - p3);

    return `<button class="material ${m.id === state.selectedMaterial ? 'active' : ''}" data-mat="${esc(m.id)}" type="button">
      <div class="mat-thumb">
        <img src="${esc(src)}" alt="${esc(m.name)}" loading="lazy">
        ${m.category ? `<span class="mat-cat-pill">${esc(m.category)}</span>` : ''}
      </div>
      <b>${esc(m.name)}</b>
      <small>${esc(qb.spec || m.spec)}</small>
      <strong>${money(qb.total)}/${esc(m.unit || '㎡')}</strong>
      <span class="mat-mini-bar" aria-hidden="true">
        <i style="width:${p1}%;background:#184d39"></i>
        <i style="width:${p2}%;background:#a88248"></i>
        <i style="width:${p3}%;background:#394854"></i>
        <i style="width:${p4}%;background:#1c6d8c"></i>
      </span>
      <span class="mat-mini-quota">面层¥${qb.rows.surface} · 基层¥${qb.rows.bedding + qb.rows.structuralBase} · 人工机械¥${qb.rows.laborMachine}</span>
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
    photoBanner.innerHTML = `<div class="mat-hero-photo" data-zoom-src="${esc(selSrc)}" data-zoom-title="${esc(m.name)}" data-zoom-desc="${esc(qb.spec || m.spec)} · ${esc(m.note || '')}">
      <span class="atelier-watermark">灵感屋</span>
      <img src="${esc(selSrc)}" alt="${esc(m.name)}实景特写">
      <span class="mat-photo-badge">实景铺装微距 · 点击放大</span>
    </div>`;
  }

  const layerColors = ['#184d39', '#a88248', '#394854', '#6d7c73'];
  const layers = (m.constructionLayers && m.constructionLayers.length)
    ? m.constructionLayers
    : (m.buildUp || []).map((d, i) => ({ name: `构造层 ${i + 1}`, desc: d }));
  $('#buildLayers').innerHTML = layers.map((l, i) =>
    `<li><span><i class="layer-visual" style="background:${layerColors[i % layerColors.length]}"></i><b>${esc(l.name)}</b></span><span>${esc(l.desc)}</span></li>`
  ).join('');

  $('#costTitle').textContent = money(qb.total) + ' /' + (m.unit || '㎡');

  const qCards = $('#quotaCards');
  if (qCards) {
    const qInts = roundToSum(
      [qb.rows.surface, qb.rows.bedding, qb.rows.structuralBase, qb.rows.laborMachine],
      Math.round(qb.total)
    );
    const qItems = [
      ['面层材料费（含损耗）', qInts[0], '#184d39'],
      ['找平结合层（砂浆/龙骨）', qInts[1], '#a88248'],
      ['结构基层（C20/C25砼+碎石）', qInts[2], '#394854'],
      ['人工与机械安装费', qInts[3], '#1c6d8c']
    ];
    qCards.innerHTML = qItems.map(([title, val, col]) => {
      const pct = qb.total ? Math.round(val / qb.total * 100) : 0;
      return `<div class="q-card"><div class="q-head"><small>${title}</small><b>${money(val)}</b></div>
        <div class="q-bar"><i style="width:${pct}%;background:${col}"></i></div><span class="q-pct">占综合单价 ${pct}%</span></div>`;
    }).join('');
  }

  const b7 = computeClosedSevenRows(m, qb, st.grade);
  const entries = [
    ['主材净价', b7.main],
    ['基层与结合层辅材', b7.sub],
    ['铺贴安装人工', b7.labor],
    ['切割夯实机械', b7.machine],
    ['场内外材料运输', b7.logistics],
    ['定额切割损耗', b7.waste],
    ['安全文明与养护措施', b7.measure]
  ];
  $('#costRows').innerHTML = entries.map(([v, val]) =>
    `<li><span>${v}</span><b>${money(val)}</b></li>`).join('');

  const lossVal = m.pricingMode === 'flat' ? (m.lossPct || 5) : ((m.wasteRate || 0.05) * 100);
  $('#wasteNote').textContent = `定额损耗率 ${lossVal.toFixed(0)}% · 依据：${m.sourceType || 'GB/T50858-2024定额基准'} · ${m.note || '含面层+结合层+结构基层+人工机械'}`;
}

/* ---------------- 渲染：施工预算清单 BOQ 与业主提案版 ---------------- */
function divisionClass(div) {
  if (div === '硬景') return 'hard';
  if (div === '水系' || String(div).includes('水景')) return 'water';
  if (div === '庭院灯具') return 'light';
  if (div === '构筑物' || div === '小品') return 'struct';
  return '';
}

function renderBOQ() {
  const st = currentState();
  const rows = buildBOQ(st, PLANTS, ENGINEERING, MATERIALS, FEATURES);
  const summary = buildBudgetSummary(rows, st);

  $('#boqBody').innerHTML = rows.map(r => {
    const sum = r.qty * r.unitPrice;
    const badge = r.source === 'placeholder' ? ' <small class="tag">预留</small>' : '';
    const dCls = divisionClass(r.division);
    return `<tr>
      <td><span class="div-pill ${dCls}">${esc(r.division)}</span></td>
      <td><b>${esc(r.name)}</b>${badge}</td>
      <td>${esc(r.spec)}</td>
      <td>${esc(r.unit)}</td>
      <td class="num">${r.qty}</td>
      <td class="num">${money(r.unitPrice)}</td>
      <td class="quota-col">${esc(r.quotaDetail || '—')}</td>
      <td class="num"><b>${money(sum)}</b></td>
    </tr>`;
  }).join('');

  const foot = $('#boqFoot');
  if (foot) {
    const extraRows = [];
    if (summary.measureCost > 0 || summary.taxCost > 0) {
      extraRows.push(`<tr class="sub-foot"><td colspan="7">① 分部分项工程直接费小计</td><td class="num">${money(summary.directTotal)}</td></tr>`);
    }
    if (summary.measureCost > 0) {
      extraRows.push(`<tr class="sub-foot"><td colspan="7">② 场地工况与安全文明施工措施费（${esc(st.site)} · ${(summary.measureRate * 100).toFixed(1)}%）</td><td class="num">${money(summary.measureCost)}</td></tr>`);
    }
    if (summary.taxCost > 0) {
      extraRows.push(`<tr class="sub-foot"><td colspan="7">③ 园林绿化工程增值税销项税额（9%）</td><td class="num">${money(summary.taxCost)}</td></tr>`);
    }
    extraRows.push(`<tr><td colspan="7">施工预算基准总造价（折合单方约 ${money(summary.perM2)}/㎡）</td><td id="boqTotal" class="num">${money(summary.grandTotal)}</td></tr>`);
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
      <div class="owner-hero">
        <div>
          <small>ATELIER PROPOSAL · 项目施工预算基准总额</small>
          <strong>${money(summary.grandTotal)}</strong>
        </div>
        <p>${esc(st.city || '—')} · ${esc(st.climate)} · ${st.area}㎡<br>折合综合单方约 ${money(summary.perM2)}/㎡ · ${esc(st.sun)}</p>
      </div>
      <div class="owner-chart">${Object.entries(byDiv).map(([k, v]) => {
        const pct = total ? (v / total * 100) : 0;
        return `<div class="owner-bar">
          <div class="owner-bar-label"><span><b>${esc(k)}</b> 分部工程</span><b>${money(v)} · ${pct.toFixed(0)}%</b></div>
          <div class="owner-bar-track"><i style="width:${pct}%"></i></div>
        </div>`;
      }).join('')}</div>
    </div>
    <div class="owner-points">
      <div><small>生态绿地率</small><b>${st.green}%</b></div>
      <div><small>硬景与水系率</small><b>${round(100 - st.green, 2)}%</b></div>
      <div><small>甄选植物群落</small><b>${plantCount} 种</b></div>
      <div><small>水系/构筑/夜景灯具</small><b>${state.chosenFeatures.length} 项</b></div>
    </div>
    <p class="note">业主汇报提案版与施工预算定额版完全同源平账：分部分项直接费 ${money(summary.directTotal)}${summary.measureCost ? ' + 工况措施费 ' + money(summary.measureCost) : ''}${summary.taxCost ? ' + 增值税销项税额 ' + money(summary.taxCost) : ''} = ${money(summary.grandTotal)}。</p>`;
}

/* ---------------- 风格选择（100% 本地高清实景封面照片） ---------------- */
function renderStyles() {
  if (!STYLES.length) return;
  $('#styleGrid').innerHTML = STYLES.map(s => {
    const coverSrc = resolvePhoto(s.coverImage || `./public/assets/styles/${s.id}.jpg`);
    const isActive = state.selectedStyle === s.id;
    return `
    <button class="style-card ${isActive ? 'active' : ''}" data-style="${esc(s.id)}" type="button">
      <div class="style-cover">
        <span class="atelier-watermark">灵感屋</span>
        <img src="${esc(coverSrc)}" alt="${esc(s.name)}实景" loading="lazy">
        <span class="style-check">✓ 当前风格</span>
        ${s.scene ? `<span class="style-scene-overlay">${esc(s.scene)}</span>` : ''}
      </div>
      <div class="style-body">
        <div class="style-title-row">
          <h4>${esc(s.name)}</h4>
          <span class="en">${esc(s.nameEn)}</span>
        </div>
        <div class="tagline">${esc(s.tagline)}</div>
      </div>
    </button>`;
  }).join('');

  const cur = STYLES.find(s => s.id === state.selectedStyle);
  const stat = $('#styleStat');
  if (stat) stat.textContent = cur ? '当前主题：' + cur.name : '自由定制方案';
  const detail = $('#styleDetail');
  if (detail) {
    detail.innerHTML = cur ? `<div class="style-desc">
      <div><small>01 · 植物群落与花境营造</small><p>${esc(cur.desc.plants)}</p></div>
      <div><small>02 · 硬景石材与肌理铺装</small><p>${esc(cur.desc.materials)}</p></div>
      <div><small>03 · 构筑水系与夜景照明</small><p>${esc(cur.desc.structures)}</p></div>
    </div>` : '';
  }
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
  toast('已载入造园风格母题：' + s.name);
}

/* ---------------- 单价覆写表 ---------------- */
function renderOverrides() {
  const body = $('#overrideBody');
  if (!body) return;
  const st = currentState();
  const rows = buildBOQ(st, PLANTS, ENGINEERING, MATERIALS, FEATURES);
  const defaultRows = buildBOQ({ ...st, priceOverrides: {} }, PLANTS, ENGINEERING, MATERIALS, FEATURES);
  const defMap = {};
  defaultRows.forEach(r => { if (r.rowKey) defMap[r.rowKey] = r.unitPrice; });
  const byKey = {};
  rows.forEach(r => { if (r.rowKey) byKey[r.rowKey] = r; });
  const entries = Object.entries(byKey);

  body.innerHTML = entries.length ? entries.map(([key, r]) => {
    const ov = state.priceOverrides[key];
    const custom = ov !== undefined && ov !== '';
    return `<tr>
      <td><b>${esc(r.name)}</b><br><small style="color:var(--muted)">${esc(r.spec)}</small></td>
      <td>${esc(r.unit)}</td>
      <td class="num">${money(defMap[key])}</td>
      <td class="num"><input type="number" min="0" data-ov="${esc(key)}" value="${ov !== undefined ? esc(ov) : ''}" placeholder="输入实询单价"></td>
      <td class="ov-current num">${money(r.unitPrice)}${custom ? '<span class="ov-custom">自定</span>' : ''}</td>
    </tr>`;
  }).join('') : '<tr><td colspan="5" style="color:var(--muted);text-align:center;padding:18px">先在上方选配植物与材料后，可在此对任意分项进行实询单价穿透覆写。</td></tr>';
}

/* ---------------- 底部预算指挥舱 + Hero 档案卡 ---------------- */
function renderBudget(rows, summary, st) {
  const total = summary.grandTotal;
  const perM2 = summary.perM2;
  const set = (id, v) => { const el = $(id); if (el) el.textContent = v; };
  set('#heroCost', money(total));
  set('#heroPerM2', '折合 ' + money(perM2) + '/㎡');
  set('#bbCost', money(total));
  set('#bbPerM2', '约 ' + money(perM2) + '/㎡');
  set('#bbArea', st.area + '㎡');

  const shortCity = String(st.city || '华中8区').split(/[（(/]/)[0].trim() || '华中8区';
  set('#heroMetaCity', `${shortCity} · ${st.area}㎡`);
  const plantCount = Object.values(st.chosen).flat().length;
  set('#heroSelectionMeta', `植物 ${plantCount} 种 · 景观要素 ${state.chosenFeatures.length} 项`);

  const space = balanceSpace(st.area, st.green, st.paving);
  set('#heroGreen', space.greenArea + '㎡');
  set('#heroPaving', space.pavingArea + '㎡');
  set('#heroWater', space.waterArea + '㎡');
  const hg = $('#heroSegGreen'), hp = $('#heroSegPaving'), hw = $('#heroSegWater');
  if (hg) hg.style.width = space.greenPct + '%';
  if (hp) hp.style.width = space.pavingPct + '%';
  if (hw) hw.style.width = space.waterPct + '%';

  const colors = {
    '硬景': '#394854',
    '绿化': '#184d39',
    '小品': '#8a6fb0',
    '构筑物': '#a88248',
    '水系': '#1c6d8c',
    '庭院灯具': '#c98a2c'
  };
  const bb = $('#bbBreak');
  if (bb) {
    const parts = Object.entries(summary.byDivision).filter(([, v]) => v > 0).slice(0, 6).map(([k, v]) =>
      `<span><i style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${colors[k] || '#888'};margin-right:6px"></i>${esc(k)} <b>${money(v)}</b></span>`);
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

/* ---------------- 选品图鉴抽屉 ---------------- */
function chips(id, items, key) {
  const el = $(id);
  if (!el) return;
  el.innerHTML = items.map(x => {
    const label = x === '全部' ? '全部' : (key === 'month' ? x + '月' : x);
    const active = (key === 'month' && x === '全部' && !state.filters.month) || String(state.filters[key]) === String(x);
    return `<button class="chip ${active ? 'active' : ''}" data-filter="${key}" data-value="${esc(x)}" type="button">${esc(label)}</button>`;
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
    const thumb = `<div class="pick-thumb" data-zoom-src="${esc(src)}" data-zoom-title="${esc(p.name)}（${esc(p.latinName)}）" data-zoom-desc="${esc(stdSpec)}">
      <span class="atelier-watermark">灵感屋</span>
      <img src="${esc(src)}" alt="${esc(p.name)}" loading="lazy">
      <span class="img-badge">实景标本</span>
    </div>`;
    const ph = p.phenology || {};
    const pheno = (ph.flowerMonths?.length ? '花' + ph.flowerMonths.join(',') : '') +
      (ph.fruitMonths?.length ? ' 果' + ph.fruitMonths.join(',') : '') +
      (ph.colorMonths?.length ? ' 色' + ph.colorMonths.join(',') : '');
    const pEco = plantUnitPrice(e, grade, 'eco');
    const pStd = plantUnitPrice(e, grade, 'std');
    const pPre = plantUnitPrice(e, grade, 'premium');
    const layerText = (p.borderLayer || '').split('-')[1] || '';

    return `<article class="pick">
      ${thumb}
      <h4>${esc(p.name)} ${added ? '<small class="tag">已入册</small>' : ''}<span class="review ${cls}">${esc(label)}</span></h4>
      <em>${esc(p.latinName)}</em>
      <p>${esc(layerText)} · ${esc((p.categories || []).join(' / '))}${(p.ornamentalFeatures || []).length ? '<br>' + esc(p.ornamentalFeatures.join(' / ')) : ''}${pheno ? '<br><span class="pheno">物候期：' + esc(pheno) + '月</span>' : ''}<br><b>标配：</b>${esc(stdSpec)}</p>
      <footer>
        <div>
          <b>${money(pStd)}/${esc(e.unit)}</b>
          <small style="display:block;font-size:10.5px;color:var(--muted)">三档 ${money(pEco)} ~ ${money(pPre)}</small>
        </div>
        <button type="button" data-add="${esc(p.id)}" data-target="${target}" ${added ? 'disabled' : ''}>${added ? '已加入' : '加入方案'}</button>
      </footer>
      <div class="pick-source">${esc(priceLabel(p))}<span class="price-tag verified">${esc(priceTypeTag(p))}</span> · 本地实景图库</div>
    </article>`;
  }).join('') || '<div class="empty">当前筛选条件下暂无匹配植物，可切换「全部气候区」或点击右上角重置筛选。</div>';

  const pager = $('#pickerPager');
  if (pager) {
    pager.innerHTML = pages <= 1 ? '' :
      `<button type="button" data-page="prev" ${PICKER_PAGE === 1 ? 'disabled' : ''}>‹ 上一页</button>
       <span>第 ${PICKER_PAGE} / ${pages} 页</span>
       <button type="button" data-page="next" ${PICKER_PAGE === pages ? 'disabled' : ''}>下一页 ›</button>`;
  }
}

function resetPickerFilters() {
  state.filters.category = '全部';
  state.filters.borderLayer = '全部';
  state.filters.feature = '全部';
  state.filters.season = '全部';
  state.filters.month = null;
  state.filters.source = '全部';
  PICKER_PAGE = 1;
  if ($('#search')) $('#search').value = '';
}

function openPicker(def) {
  resetPickerFilters();
  state.filters.category = def === '灌木' ? '灌木与球类' : def === '地被' ? '宿根花卉' : '全部';
  if (def === '地被' && !CATEGORIES.includes('宿根花卉')) state.filters.category = '全部';
  $('#drawer').classList.add('open');
  $('#drawer').setAttribute('aria-hidden', 'false');
  syncBodyScrollLock();
  renderPicker();
}

/* ---------------- 方案存取与多方案横向比选 ---------------- */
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
    ? `<article class="compare-card ${k === '当前' ? 'is-current' : ''}">
        <small>${k === '当前' ? 'ACTIVE · 当前实时方案' : 'ARCHIVE · 方案存档 ' + esc(k)}</small>
        <h3>${esc(s.city || '未命名庭院')} · ${esc(s.climate)}</h3>
        <strong>${money(s.total)}</strong>
        <p>${s.area}㎡ · 绿化 ${s.green}% · 铺装 ${s.paving}%</p>
        <p>植物群落 ${Object.values(s.chosen).flat().length} 种 · 水系构筑灯具 ${(s.chosenFeatures || []).length} 项</p>
        ${k !== '当前' ? `<button class="button apply-slot" type="button" data-slot="${esc(k)}">载入此方案</button>` : ''}
       </article>`
    : `<article class="compare-card empty-slot"><small>ARCHIVE · 存档 ${esc(k)}</small><p>暂未保存方案快照</p></article>`).join('');
}

/* ---------------- 视图切换（施工定额版 / 业主提案版） ---------------- */
function setBoqView(view) {
  state.view = view === 'owner' ? 'owner' : 'cost';
  const isCost = state.view === 'cost';
  $$('.tab').forEach(x => x.classList.toggle('active', x.dataset.view === state.view));
  $$('.bb-view').forEach(x => x.classList.toggle('active', x.dataset.bbview === state.view));
  const tableWrap = $('#boqTableWrap') || $('#boq .table');
  if (tableWrap) tableWrap.hidden = !isCost;
  const ownerEl = $('#ownerView');
  if (ownerEl) ownerEl.hidden = isCost;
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

  // ESC 键快捷关闭灯箱、弹窗与选品抽屉
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') closeAllModals();
  });

  $$('.img-modal-close').forEach(b => b.onclick = () => {
    const m = $('#imgModal');
    if (m) { m.classList.remove('open'); m.setAttribute('aria-hidden', 'true'); }
    syncBodyScrollLock();
  });

  $$('.open-picker').forEach(b => b.onclick = () => openPicker(b.dataset.default));
  $$('[data-close]').forEach(b => b.onclick = () => {
    $('#drawer').classList.remove('open');
    $('#drawer').setAttribute('aria-hidden', 'true');
    syncBodyScrollLock();
  });

  const resetFiltersBtn = $('#resetFilters');
  if (resetFiltersBtn) {
    resetFiltersBtn.onclick = () => {
      resetPickerFilters();
      renderPicker();
      toast('已重置植物筛选条件');
    };
  }

  $('#drawer').addEventListener('click', e => {
    const filterBtn = e.target.closest('[data-filter]');
    if (filterBtn) {
      const key = filterBtn.dataset.filter;
      let v = filterBtn.dataset.value;
      if (key === 'month') v = v === '全部' ? null : Number(v);
      state.filters[key] = v;
      PICKER_PAGE = 1;
      renderPicker();
      return;
    }
    const pageBtn = e.target.closest('[data-page]');
    if (pageBtn) {
      PICKER_PAGE += pageBtn.dataset.page === 'next' ? 1 : -1;
      renderPicker();
      const aside = $('#drawer aside');
      if (aside) aside.scrollTop = 0;
      return;
    }
    const addBtn = e.target.closest('[data-add]');
    if (addBtn) {
      const id = addBtn.dataset.add;
      const target = addBtn.dataset.target;
      if (!state.chosen[target].includes(id)) {
        state.chosen[target].push(id);
        renderAll();
        renderPicker();
        toast('已加入方案并同步更新花境与施工预算');
      }
    }
  });
  $('#search').oninput = () => { PICKER_PAGE = 1; renderPicker(); };

  $('#plants').addEventListener('click', e => {
    const rmBtn = e.target.closest('[data-remove]');
    if (rmBtn) {
      const key = rmBtn.dataset.target;
      state.chosen[key] = state.chosen[key].filter(x => x !== rmBtn.dataset.remove);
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
      if (qtyBtn.dataset.qty === 'reset') {
        delete state.qtyAdjust[id];
        renderChosen(); renderBOQ(); renderOverrides();
        toast('已恢复按绿化面积自动测算');
        return;
      }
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

  ['#area', '#green', '#paving'].forEach(id => {
    const el = $(id);
    if (el) el.addEventListener('input', () => {
      renderSpace(); renderChosen(); renderMaterials(); renderBOQ(); renderOverrides();
    });
  });
  ['#grade', '#climate', '#site', '#sun'].forEach(id => {
    const el = $(id);
    if (el) el.addEventListener('change', () => {
      renderChosen(); renderFeatures(); renderMaterials(); renderBOQ(); renderOverrides();
    });
  });
  const cityEl = $('#city');
  if (cityEl) cityEl.addEventListener('input', () => renderBOQ());

  ['#chkMeasures', '#chkTax'].forEach(id => {
    const el = $(id);
    if (el) el.addEventListener('change', () => renderBOQ());
  });

  $$('.slot-save').forEach(b => b.onclick = () => {
    try {
      localStorage.setItem('courtyard-slot-' + b.dataset.slot, JSON.stringify(snapshot()));
      toast('方案 ' + b.dataset.slot + ' 已存档至本地');
    } catch {
      toast('当前预览环境限制本地存储');
    }
  });
  $('#compare').onclick = () => {
    renderCompare();
    $('#compareModal').classList.add('open');
    $('#compareModal').setAttribute('aria-hidden', 'false');
    syncBodyScrollLock();
  };
  $$('.compare-close').forEach(b => b.onclick = () => {
    $('#compareModal').classList.remove('open');
    $('#compareModal').setAttribute('aria-hidden', 'true');
    syncBodyScrollLock();
  });
  $('#compareModal').addEventListener('click', e => {
    const b = e.target.closest('.apply-slot');
    if (b) {
      try {
        applySnapshot(JSON.parse(localStorage.getItem('courtyard-slot-' + b.dataset.slot)));
        $('#compareModal').classList.remove('open');
        $('#compareModal').setAttribute('aria-hidden', 'true');
        syncBodyScrollLock();
        toast('已载入方案存档 ' + b.dataset.slot);
      } catch {}
    }
  });

  // 明暗主题切换（支持本地记忆）
  try {
    if (localStorage.getItem('courtyard-theme') === 'dark') {
      document.body.classList.add('dark');
      $('#theme').textContent = '日间模式';
    }
  } catch {}
  $('#theme').onclick = () => {
    const dark = document.body.classList.toggle('dark');
    $('#theme').textContent = dark ? '日间模式' : '夜览模式';
    try { localStorage.setItem('courtyard-theme', dark ? 'dark' : 'light'); } catch {}
  };

  $$('.tab').forEach(t => t.onclick = () => setBoqView(t.dataset.view));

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
      const inp = e.target.closest('[data-ov]');
      if (!inp) return;
      const key = inp.dataset.ov;
      if (inp.value === '') delete state.priceOverrides[key];
      else state.priceOverrides[key] = Number(inp.value);
      renderBOQ(); renderOverrides();
    });
  }
  const resetBtn = $('#resetOverrides');
  if (resetBtn) {
    resetBtn.onclick = () => {
      state.priceOverrides = {};
      renderBOQ(); renderOverrides();
      toast('已全部恢复施工定额基准单价');
    };
  }

  $$('.bb-view').forEach(b => b.onclick = () => {
    setBoqView(b.dataset.bbview);
    $('#boq').scrollIntoView({ behavior: 'smooth' });
  });

  $$('[data-goto]').forEach(b => b.onclick = () => {
    const target = $(b.dataset.goto);
    if (target) target.scrollIntoView({ behavior: 'smooth' });
  });

  const stepLinks = [...document.querySelectorAll('.steps a')];
  if (stepLinks.length && 'IntersectionObserver' in window) {
    const io = new IntersectionObserver(entries => {
      entries.forEach(en => {
        if (en.isIntersecting) {
          stepLinks.forEach(a => a.classList.toggle('active', a.dataset.step === en.target.id));
        }
      });
    }, { rootMargin: '-15% 0px -70% 0px' });
    ['project', 'style', 'space', 'plants', 'features', 'materials', 'boq', 'toolbox'].forEach(id => {
      const el = document.getElementById(id);
      if (el) io.observe(el);
    });
  }
}

/* ---------------- 启动 ---------------- */
(async function init() {
  try {
    await loadData();
    // 默认装入华中8区高定庭院实景组合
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
