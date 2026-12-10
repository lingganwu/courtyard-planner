/**
 * 灵感屋 · 庭院设计百宝箱 — 前端主控 (Atelier Studio Edition v2.3)
 * 100% 本地高清实景图库 + 精校多规格施工定额 + 真·动态五层植物天际线与四季物候诊断 + 零假零价极速启动
 */
import {
  balanceSpace, filterPlants, buildBOQ, boqTotal, buildBudgetSummary, toCSV,
  materialBreakdown, materialBreakdownRows, materialQuotaBreakdown, materialUnitPrice,
  validSnapshot, plantUnitPrice, plantSpecInfo, plantQuotaBreakdown, quantity, round,
  defaultFeatureQty, HARDSCAPE_DETAILS, defaultDetailQty, roundToSum
} from './src/core.js';
import {
  mergePlants, mergeMaterials, filterGroundPavingMaterials, statusLabel, hasLicensedImage,
  imagePath, materialImagePath, priceLabel, priceTypeTag
} from './src/catalog.js';
import { inferBorderLayer, materialSectionSvg } from './src/illustrations.js';

const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const money = n => '¥' + Math.round(n || 0).toLocaleString('zh-CN');
const esc = s => String(s ?? '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;');

let PLANTS = [], ENGINEERING = null, MATERIALS = [], HARD_MATERIALS = [], FEATURES = [], PLANTS_BY_ID = {}, STYLES = [];
let PICKER_PAGE = 1;
const PAGE_SIZE = 24;

let CATEGORIES = ['全部'], FEATURES_OPT = ['全部'], BORDER_LAYERS = ['全部'];
const SEASONS = ['全部', '春', '夏', '秋', '冬'];
const MONTHS = ['全部', 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
let MAT_CATEGORIES = ['核心定额库'];
let FEAT_CATEGORIES = ['全部'];
let toastTimer = null;

const DEFAULT_TREES = ['podocarpus-macrophyllus-styled', 'acer-palmatum-dissectum', 'ginkgo-biloba'];
const DEFAULT_SHRUBS = ['pittosporum-tobira', 'viburnum-macrocephalum', 'syringa-oblata'];
const DEFAULT_GROUND = ['heuchera-micrantha', 'salvia-nemorosa', 'hosta-plantaginea', 'cynodon-dactylon-greens'];
const DEFAULT_FEATURES = ['moon-gate-wall', 'pond', 'light-chinese-palace', 'light-tree-uplight'];

// 强阳性植物检测（用于北向/耐阴天井场地智能日照适生预警）
const FULL_SUN_ONLY_RE = /月季|紫薇|石榴|荷花|碗莲|松果菊|金鸡菊|黑心菊|大滨菊|柳叶马鞭草|山桃草|百日草|波斯菊|向日葵|薰衣草|迷迭香|三角梅|木棉|樱|海棠|梅|桃|杏|李|柿|无花果/;

const state = {
  chosen: { chosenTrees: [], chosenShrubs: [], chosenGround: [] },
  chosenFeatures: [],
  chosenDetails: ['det-corten-edge', 'det-linear-drain'],
  detailQtyAdjust: {},
  featCategoryFilter: '全部',
  selectedMaterial: 'granite',
  materialTier: 'std',
  matCategoryFilter: '核心定额库',
  matKeyword: '',
  matVisualMode: 'photo', // 'photo' | 'cad'
  skylineView: 'live',    // 'live' | 'photo'
  spaceMode: 'auto',      // 'auto' | 'dry' | 'lock-water'
  lockedWaterPct: 13,
  selectedStyle: null,
  specTiers: {},          // { plantId: 'eco'|'std'|'premium' }
  qtyAdjust: {},          // { plantId: number }
  featQtyAdjust: {},      // { featureId: number }
  priceOverrides: {},     // { rowKey: number }
  laborAdjPct: 0,
  freightAdjPct: 0,
  warrantyYears: 1,
  dedupPicker: true,
  filters: { group: '全部', category: '全部', borderLayer: '全部', feature: '全部', season: '全部', month: null, source: '全部' },
  view: 'cost'
};

function toast(t) {
  const x = $('#toast');
  if (!x) return;
  x.textContent = t;
  x.classList.add('show');
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => x.classList.remove('show'), 2000);
}

function syncBodyScrollLock() {
  const anyOpen = ['#drawer', '#compareModal', '#imgModal'].some(sel => {
    const el = $(sel);
    return el && el.classList.contains('open');
  });
  document.body.classList.toggle('modal-open', anyOpen);
}

/** 精准章节锚点跳转：动态扣除吸顶栏当前高度（适配桌面单行与平板/移动端双行吸顶栏） */
function scrollToSection(selector) {
  if (!selector || !selector.startsWith('#')) return;
  const target = $(selector);
  if (!target) return;
  const stickyEl = $('.sticky');
  const offset = (stickyEl ? stickyEl.offsetHeight : 64) + 18;
  if (typeof window.scrollTo === 'function' && typeof target.getBoundingClientRect === 'function') {
    const top = Math.max(0, target.getBoundingClientRect().top + (window.scrollY || window.pageYOffset || 0) - offset);
    window.scrollTo({ top, behavior: 'smooth' });
  } else if (typeof target.scrollIntoView === 'function') {
    target.scrollIntoView({ behavior: 'smooth' });
  }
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

/** 从工程规格文本中提取植物真实高度（米），用于五层垂直天际线动态标高计算 */
function parsePlantHeightMeters(specStr, layerCode = 'L3') {
  const s = String(specStr || '');
  const mRange = s.match(/H\s*(\d+(?:\.\d+)?)\s*[-~～]\s*(\d+(?:\.\d+)?)\s*m\b/i);
  if (mRange) return round((Number(mRange[1]) + Number(mRange[2])) / 2, 2);
  const mSingle = s.match(/H\s*(\d+(?:\.\d+)?)\s*m\b/i);
  if (mSingle) return round(Number(mSingle[1]), 2);
  const cmRange = s.match(/(?:H|厚)\s*(\d+(?:\.\d+)?)\s*[-~～]\s*(\d+(?:\.\d+)?)\s*cm/i);
  if (cmRange) return round(((Number(cmRange[1]) + Number(cmRange[2])) / 2) / 100, 2);
  const lRange = s.match(/L\s*(\d+(?:\.\d+)?)\s*[-~～]\s*(\d+(?:\.\d+)?)\s*m/i);
  if (lRange) return round((Number(lRange[1]) + Number(lRange[2])) / 2 * 0.72, 2);
  const defaults = { L5: 3.8, L4: 1.7, L3: 0.85, L2: 0.35, L1: 0.12 };
  return defaults[layerCode] || 0.8;
}

function isEvergreenPlant(p) {
  const text = `${p.growthForm || ''} ${(p.categories || []).join(' ')} ${(p.traits || []).join(' ')} ${p.name || ''}`;
  if (/落叶/.test(text) && !/半常绿/.test(text)) return false;
  return /常绿|松|柏|杉|竹|海桐|女贞|石楠|冬青|构骨|黄杨|山茶|茶梅|栀子|杜鹃|桂|木犀|香樟|枇杷|杨梅|麦冬|玉龙草|苔藓|白发藓|万年青|八角金盘|十大功劳|珊瑚|络石|果岭草|结缕草|矾根/.test(text);
}

function isSunConflictInNorthYard(p, sunSetting) {
  if (!String(sunSetting || '').includes('北向')) return false;
  if (/耐阴|半阴|喜阴/.test(`${p.zone8Note || ''} ${p.careNotes || ''} ${(p.categories || []).join(' ')}`)) return false;
  return FULL_SUN_ONLY_RE.test(p.name || '');
}

/* ---------------- 数据加载（支持内嵌单文件 / 预打包单请求极速启动 / 8文件回退） ---------------- */
async function loadData() {
  let plantsDoc, eng, matDoc, featDoc, plantsEnriched, matsImp, plantsRegional, stylesDoc;
  if (typeof window !== 'undefined' && window.__INLINE_DATA_BUNDLE__) {
    ({ plantsDoc, eng, matDoc, featDoc, plantsEnriched, matsImp, plantsRegional, stylesDoc } = window.__INLINE_DATA_BUNDLE__);
  } else {
    let loadedFromBundle = false;
    try {
      const bRes = await fetch('./src/data/boot-bundle.json');
      if (bRes && bRes.ok) {
        ({ plantsDoc, eng, matDoc, featDoc, plantsEnriched, matsImp, plantsRegional, stylesDoc } = await bRes.json());
        loadedFromBundle = !!(plantsDoc && eng && matDoc && featDoc);
      }
    } catch {
      loadedFromBundle = false;
    }
    if (!loadedFromBundle) {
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
  // 主地面铺装选材墙：35 项零重名纯地面铺装（剔除跨库重名异价项、收边与细部标签项及立面/构筑物）
  HARD_MATERIALS = filterGroundPavingMaterials(MATERIALS);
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

  const coreMatCats = [...new Set(matDoc.materials.filter(m => m.category !== '金属与收边').map(m => m.category))];
  MAT_CATEGORIES = ['核心定额库', ...coreMatCats, '全部地面铺装(' + HARD_MATERIALS.length + ')'];
  FEAT_CATEGORIES = ['全部', ...new Set(FEATURES.map(f => f.category))];

  const v = merged.stats.verified, im = merged.stats.imported;
  const imgCount = PLANTS.filter(p => hasLicensedImage(p) || imagePath(p)).length;
  const pricedCount = PLANTS.filter(p => (ENGINEERING.entries[p.id]?.base || 0) > 0).length;
  $('#dataStatus').textContent = `植物 ${PLANTS.length} 种（精校核验 ${v} · 扩展图谱 ${im}）· 地面铺装 ${HARD_MATERIALS.length} 项 · 收边细部节点 ${HARDSCAPE_DETAILS.length} 项 · 水系小品灯具 ${FEATURES.length} 项 · 本地实景图 ${imgCount + MATERIALS.length + FEATURES.length + 5} 张 · 定额单价覆盖 ${pricedCount}/${PLANTS.length}`;
  $('#plantLibStat').textContent = `全库 ${PLANTS.length} 种实景（8区核验 ${v} 种）`;
  $('#pickerSource').textContent = `全目录 ${PLANTS.length} 种本地实景照片 · 已核验 ${v} / 导入 ${im} · 规格与定额精校全覆盖`;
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
    laborAdjPct: state.laborAdjPct || 0,
    freightAdjPct: state.freightAdjPct || 0,
    warrantyYears: state.warrantyYears || 1,
    chosen: JSON.parse(JSON.stringify(state.chosen)),
    chosenFeatures: [...state.chosenFeatures],
    chosenDetails: [...state.chosenDetails],
    selectedMaterial: state.selectedMaterial,
    materialTier: state.materialTier || 'std',
    selectedStyle: state.selectedStyle,
    specTiers: JSON.parse(JSON.stringify(state.specTiers)),
    qtyAdjust: JSON.parse(JSON.stringify(state.qtyAdjust)),
    featQtyAdjust: JSON.parse(JSON.stringify(state.featQtyAdjust)),
    detailQtyAdjust: JSON.parse(JSON.stringify(state.detailQtyAdjust)),
    priceOverrides: JSON.parse(JSON.stringify(state.priceOverrides))
  };
}

/* ---------------- 渲染：空间闭合配比与三向联动开关 ---------------- */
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

function handleSpaceInput(changedId) {
  let g = Math.min(100, Math.max(0, +$('#green').value || 0));
  let p = Math.min(100, Math.max(0, +$('#paving').value || 0));
  let w = Math.min(100, Math.max(0, +$('#water').value || 0));

  if (state.spaceMode === 'dry') {
    if (changedId === 'green') p = 100 - g;
    else g = 100 - p;
    w = 0;
  } else if (state.spaceMode === 'lock-water') {
    if (changedId === 'water') {
      state.lockedWaterPct = w;
      const remain = 100 - w;
      const curSum = g + p;
      if (curSum > 0) {
        g = Math.round(remain * (g / curSum));
        p = remain - g;
      } else {
        g = Math.round(remain * 0.55);
        p = remain - g;
      }
    } else {
      w = state.lockedWaterPct;
      const remain = Math.max(0, 100 - w);
      if (changedId === 'green') {
        g = Math.min(remain, g);
        p = remain - g;
      } else if (changedId === 'paving') {
        p = Math.min(remain, p);
        g = remain - p;
      }
    }
  } else {
    if (g + p > 100) {
      if (changedId === 'green') p = 100 - g;
      else g = 100 - p;
    }
    w = 100 - g - p;
    state.lockedWaterPct = w;
  }

  $('#green').value = g;
  $('#paving').value = p;
  $('#water').value = w;
}

function renderSpace() {
  const waterInp = $('#water');
  const waterLbl = $('#waterSliderLabel');
  const waterHint = $('#waterModeHint');
  if (waterInp && waterLbl && waterHint) {
    const canDragWater = state.spaceMode === 'lock-water';
    waterInp.disabled = !canDragWater;
    waterLbl.classList.toggle('slider-locked', !canDragWater);
    waterHint.textContent = state.spaceMode === 'dry'
      ? '（纯旱景模式 · 已归零）'
      : (canDragWater ? '（可直调并锁定水景占比）' : '（自动闭合补差）');
  }
  $$('#spaceModeBar [data-spacemode]').forEach(b =>
    b.classList.toggle('active', b.dataset.spacemode === state.spaceMode)
  );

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

/* ---------------- 渲染：真·动态五层植物天际线 & 12月物候诊断台 ---------------- */
function renderFlowerBorderReal() {
  const box = $('#flowerBorderReal');
  if (!box) return;
  const st = currentState();
  const groundCount = (state.chosen.chosenGround || []).length || 1;

  const pickList = [
    ...(state.chosen.chosenTrees || []),
    ...(state.chosen.chosenShrubs || []),
    ...(state.chosen.chosenGround || [])
  ].map(id => PLANTS_BY_ID[id]).filter(Boolean);

  const buckets = { L5: [], L4: [], L3: [], L2: [], L1: [] };
  for (const p of pickList) {
    const fullLayer = p.borderLayer || inferBorderLayer(p);
    const code = fullLayer.slice(0, 2);
    const e = ENGINEERING.entries[p.id];
    if (!e || !buckets[code]) continue;
    const tier = state.specTiers[p.id] || 'std';
    const sInfo = plantSpecInfo(e, tier);
    const qty = state.qtyAdjust[p.id] !== undefined ? Number(state.qtyAdjust[p.id]) : quantity(p, e, st, groundCount);
    const hMeters = parsePlantHeightMeters(sInfo.spec, code);
    buckets[code].push({ p, e, tier, sInfo, qty, hMeters, fullLayer });
  }

  // 1. 实景全景范式节点（置于 DOM 首位确保自动化实景测试兼容，按 tab 切换显隐）
  const fmtNames = (arr, fb) => arr.length
    ? arr.slice(0, 4).map(x => esc(x.p.name)).join(' · ') + (arr.length > 4 ? ` 等${arr.length}种` : '')
    : fb;
  const badgeCount = arr => arr.length ? `<em>已配 ${arr.length}</em>` : '';
  const heroPhoto = resolvePhoto('./public/assets/layers/flower-border-real.jpg');
  const isPhotoMode = state.skylineView === 'photo';

  const photoStageHtml = `
    <div class="border-photo-stage" ${isPhotoMode ? '' : 'hidden'} data-zoom-src="${esc(heroPhoto)}" data-zoom-title="华中8区五层花境实景配置全景" data-zoom-desc="从后至前依次为：上木造型罗汉松与红枫骨干层 → 中华木绣球与海桐球骨架层 → 蓝花鼠尾草、松果菊、细叶芒主调层 → 焦糖矾根与花叶玉簪镶边层 → 耐候钢收边与果岭草坪层。">
      <span class="atelier-watermark">灵感屋</span>
      <img src="${esc(heroPhoto)}" alt="庭院五层花境实景全景图" loading="eager">
      <div class="border-layer-badges">
        <div class="bl-card"><div class="bl-card-head"><span>L5 上木骨干层 (2.5–6.0m)</span>${badgeCount(buckets.L5)}</div><b>${fmtNames(buckets.L5, '特选造型罗汉松 · 羽毛枫 · 银杏')}</b></div>
        <div class="bl-card"><div class="bl-card-head"><span>L4 背景骨架层 (1.2–2.5m)</span>${badgeCount(buckets.L4)}</div><b>${fmtNames(buckets.L4, '中华木绣球 · 南天竹 · 孝顺竹')}</b></div>
        <div class="bl-card"><div class="bl-card-head"><span>L3 花境中景层 (0.5–1.2m)</span>${badgeCount(buckets.L3)}</div><b>${fmtNames(buckets.L3, '海桐球 · 林荫鼠尾草 · 松果菊 · 细叶芒')}</b></div>
        <div class="bl-card"><div class="bl-card-head"><span>L2 前景镶边层 (0.15–0.5m)</span>${badgeCount(buckets.L2)}</div><b>${fmtNames(buckets.L2, '彩叶矾根 · 花叶玉簪 · 蓝羊茅')}</b></div>
        <div class="bl-card"><div class="bl-card-head"><span>L1 地被水生层 (≤0.2m)</span>${badgeCount(buckets.L1)}</div><b>${fmtNames(buckets.L1, '果岭草混播坪 · 玉龙草 · 耐寒睡莲')}</b></div>
      </div>
    </div>`;

  // 2. 动态五层天际线立面剖面台（真实标高联动 + 天际线头像即时加载 loading="eager" + 12月物候色谱）
  const layerDefs = [
    { code: 'L5', title: 'L5 上木天际层', range: '2.5–6.0m', full: 'L5-上木骨干层(2.5-6m)', minPx: 195, maxPx: 246 },
    { code: 'L4', title: 'L4 背景骨架层', range: '1.2–2.5m', full: 'L4-背景骨架层(1.2-2.5m)', minPx: 148, maxPx: 192 },
    { code: 'L3', title: 'L3 花境主调层', range: '0.5–1.2m', full: 'L3-花境中景层(0.5-1.2m)', minPx: 112, maxPx: 152 },
    { code: 'L2', title: 'L2 前景镶边层', range: '0.15–0.5m', full: 'L2-前景镶边层(0.15-0.5m)', minPx: 86, maxPx: 118 },
    { code: 'L1', title: 'L1 地被水生层', range: '≤0.2m', full: 'L1-地被水生层(≤0.2m)', minPx: 66, maxPx: 92 }
  ];

  const colsHtml = layerDefs.map(ld => {
    const items = buckets[ld.code];
    const actualLayerKey = BORDER_LAYERS.find(x => x.startsWith(ld.code)) || ld.full;
    if (!items.length) {
      return `<div class="sky-col">
        <div class="sky-col-head">
          <div><b>${ld.title}</b><small>设计标高 ${ld.range}</small></div>
          <button type="button" class="sky-add-layer" data-picklayer="${esc(actualLayerKey)}">＋ 补配</button>
        </div>
        <div class="sky-elevation-box">
          <div class="sky-empty-pillar" style="min-height:${ld.minPx}px">
            <span>⚠ 此层暂空缺</span>
            <button type="button" class="sky-add-layer" data-picklayer="${esc(actualLayerKey)}">＋ 选配 ${ld.code} 层植物</button>
          </div>
        </div>
      </div>`;
    }

    const maxH = Math.max(...items.map(x => x.hMeters));
    const ratio = Math.min(1, maxH / 5.6);
    const pillarPx = Math.round(Math.max(ld.minPx, Math.min(250, 74 + Math.sqrt(ratio) * 176)));

    const nodesHtml = items.map(it => {
      const src = resolvePhoto(imagePath(it.p));
      const tierShort = it.tier === 'eco' ? '中小' : it.tier === 'premium' ? '特选' : '标配';
      return `<div class="sky-node">
        <img src="${esc(src)}" alt="${esc(it.p.name)}" width="34" height="34" loading="eager" decoding="sync"
          data-zoom-src="${esc(src)}" data-zoom-title="${esc(it.p.name)}（${esc(it.p.latinName)}）"
          data-zoom-desc="当前选配：${esc(it.sInfo.spec)} · 数量 ${it.qty}${esc(it.e.unit)}">
        <div class="sky-node-meta">
          <b>${esc(it.p.name)}</b>
          <small>H≈${it.hMeters}m · ${tierShort} · ${it.qty}${esc(it.e.unit)}</small>
        </div>
      </div>`;
    }).join('');

    return `<div class="sky-col">
      <div class="sky-col-head">
        <div><b>${ld.title}</b><small>标高 ${ld.range} · ${items.length}种</small></div>
        <button type="button" class="sky-add-layer" data-picklayer="${esc(actualLayerKey)}" title="继续向此层添加植物">＋</button>
      </div>
      <div class="sky-elevation-box">
        <div class="sky-canopy-pillar" style="min-height:${pillarPx}px">
          <span class="sky-peak-badge">冠顶 +${maxH.toFixed(1)}m</span>
          <div class="sky-nodes">${nodesHtml}</div>
        </div>
      </div>
    </div>`;
  }).join('');

  // 3. 计算 1-12 月四季花/色/果物候矩阵与群落生态指标
  const monthsData = Array.from({ length: 12 }, (_, idx) => {
    const m = idx + 1;
    const fl = [], cl = [], fr = [];
    for (const p of pickList) {
      const ph = p.phenology || {};
      if ((ph.flowerMonths || []).includes(m)) fl.push(p.name);
      if ((ph.colorMonths || []).includes(m)) cl.push(p.name);
      if ((ph.fruitMonths || []).includes(m)) fr.push(p.name);
    }
    return { m, fl, cl, fr, total: fl.length + cl.length + fr.length };
  });

  const monthsHtml = monthsData.map(md => {
    const tipParts = [];
    if (md.fl.length) tipParts.push(`观花：${md.fl.join('、')}`);
    if (md.cl.length) tipParts.push(`彩叶：${md.cl.join('、')}`);
    if (md.fr.length) tipParts.push(`观果：${md.fr.join('、')}`);
    const tip = tipParts.length ? `${md.m}月物候 — ${tipParts.join('；')}` : `${md.m}月主要依靠常绿骨架维持绿量`;
    const hFl = Math.min(18, md.fl.length * 5);
    const hCl = Math.min(18, md.cl.length * 5);
    const hFr = Math.min(18, md.fr.length * 5);
    return `<div class="sky-month ${md.total === 0 ? 'empty-m' : ''}" title="${esc(tip)}">
      <span>${md.m}月</span>
      <div class="sky-m-bars">
        ${hFl ? `<i style="height:${hFl}px;background:#c96a5b"></i>` : ''}
        ${hCl ? `<i style="height:${hCl}px;background:#c58b36"></i>` : ''}
        ${hFr ? `<i style="height:${hFr}px;background:#7c58a8"></i>` : ''}
        ${!md.total ? `<i style="height:4px;background:var(--green);opacity:.45"></i>` : ''}
      </div>
      <small>${md.total ? `${md.total}项观赏` : '常绿打底'}</small>
    </div>`;
  }).join('');

  const activeLayerCount = Object.values(buckets).filter(arr => arr.length > 0).length;
  const missingLayers = layerDefs.filter(ld => !buckets[ld.code].length).map(ld => ld.code);
  const evergreenCnt = pickList.filter(isEvergreenPlant).length;
  const evergreenPct = pickList.length ? Math.round((evergreenCnt / pickList.length) * 100) : 0;
  const sunConflicts = pickList.filter(p => isSunConflictInNorthYard(p, st.sun));
  const winterActive = [12, 1, 2].some(m => monthsData[m - 1].total > 0);

  const diagPills = [
    activeLayerCount === 5
      ? `<span class="diag-pill">✓ 五层天际线完整闭合 (5/5层)</span>`
      : `<span class="diag-pill warn">⚠ 立面缺层：${missingLayers.join(' / ')} 待补配 (${activeLayerCount}/5层)</span>`,
    `<span class="diag-pill ${evergreenPct < 25 || evergreenPct > 80 ? 'warn' : ''}">常绿冬季骨架比 ${evergreenPct}%（${evergreenCnt}/${pickList.length || 0}种）</span>`,
    winterActive
      ? `<span class="diag-pill">✓ 四季连续有景（含冬季花果/色叶点缀）</span>`
      : `<span class="diag-pill warn">提示：冬季(12-2月)偏素，可补配蜡梅/南天竹/无刺构骨</span>`
  ];
  if (sunConflicts.length) {
    diagPills.push(`<span class="diag-pill sun-warn-tag">☀ 北向天井日照预警：${esc(sunConflicts.map(x => x.name).slice(0, 3).join('、'))} 喜强光，建议换耐阴植物</span>`);
  }

  const liveSkylineHtml = `
    <div class="skyline-workbench" ${isPhotoMode ? 'hidden' : ''}>
      <div class="skyline-stage-wrap">
        <div class="skyline-datums" aria-hidden="true">
          <div class="skyline-datum" style="bottom:222px"><span>+5.0m</span></div>
          <div class="skyline-datum" style="bottom:164px"><span>+3.0m</span></div>
          <div class="skyline-datum" style="bottom:110px"><span>+1.5m</span></div>
          <div class="skyline-datum" style="bottom:62px"><span>+0.5m</span></div>
          <div class="skyline-datum ground" style="bottom:0"><span>±0.00</span></div>
        </div>
        <div class="skyline-columns">${colsHtml}</div>
        <div class="sky-soil-bed">
          <span>±0.00 华中8区改良种植土基准面（乔木深翻 600–800mm + 20%泥炭腐殖质改良 + 底部150mm级配碎石盲沟防梅雨积水）</span>
          <span>已配植物 ${pickList.length} 种 · 绿化种植总面积 ${balanceSpace(st.area, st.green, st.paving).greenArea}㎡</span>
        </div>
      </div>

      <div class="sky-pheno-panel">
        <div class="sky-pheno-head">
          <b>1–12月 四季花果色叶物候连续性图谱（鼠标悬停月份可查看当月观赏品种）</b>
          <div class="sky-pheno-legend">
            <span><i style="background:#c96a5b"></i>观花期</span>
            <span><i style="background:#c58b36"></i>彩叶期</span>
            <span><i style="background:#7c58a8"></i>观果期</span>
            <span><i style="background:var(--green);opacity:.55"></i>常绿基底</span>
          </div>
        </div>
        <div class="sky-months-grid">${monthsHtml}</div>
        <div class="sky-diag-bar">
          <div class="sky-diag-pills">${diagPills.join('')}</div>
        </div>
      </div>
    </div>`;

  box.innerHTML = photoStageHtml + liveSkylineHtml;

  $$('#skylineViewTabs [data-skyview]').forEach(b =>
    b.classList.toggle('active', b.dataset.skyview === state.skylineView)
  );
}

/* ---------------- 渲染：已选植物标本卡片 ---------------- */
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
      const sunWarn = isSunConflictInNorthYard(p, st.sun);

      return `<article class="plant-card">
        <div class="pc-top">
          <img class="plant-thumb" src="${esc(src)}" alt="${esc(p.name)}" width="74" height="74" loading="eager"
            data-zoom-src="${esc(src)}" data-zoom-title="${esc(p.name)}（${esc(p.latinName)}）"
            data-zoom-desc="${esc(sInfo.spec)} · ${esc(p.zone8Note || p.careNotes || '')}">
          <div class="pc-title-box">
            <h4>${esc(p.name)}</h4>
            <small class="latin">${esc(p.latinName)}</small>
            <div class="pc-tags">
              ${layerShort ? `<span class="tag layer-tag">${esc(layerShort)}</span>` : ''}
              ${feat ? `<span class="tag">${esc(feat)}</span>` : ''}
              ${sunWarn ? `<span class="tag sun-warn-tag" title="北向天井光照不足易少花徒长">☀ 喜阳预警</span>` : ''}
            </div>
          </div>
          <button class="pc-remove" type="button" data-remove="${esc(id)}" data-target="${key}" title="从方案移除">×</button>
        </div>
        <div class="pc-tier">${tiers}</div>
        <div class="pc-spec-line" title="${esc(sInfo.spec)}">规格：<b>${esc(sInfo.spec)}</b></div>
        <div class="pc-quota-mini">苗木¥${pq.seedling} · 改良土¥${pq.soil} · 栽植¥${pq.planting} · 养护¥${pq.care}</div>
        ${(p.zone8Note || p.careNotes) ? `<div class="pc-z8">${esc(p.zone8Note || p.careNotes)}</div>` : ''}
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
    }).join('') : '<div class="empty">当前层级暂未配置植物。点击右上角按钮或上方五层天际线中的「＋补配」选入实景植物。</div>';
  }
}

/* ---------------- 渲染：构筑物、水系与庭院灯具（支持面积/套数微调） ---------------- */
function renderFeatures() {
  const st = currentState();
  const space = balanceSpace(st.area, st.green, st.paving);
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

  const isFiltered = state.featCategoryFilter !== '全部';
  $('#featureGrid').innerHTML = list.map((f, idx) => {
    const on = state.chosenFeatures.includes(f.id);
    const unitPrice = Math.round((f.price || 0) * st.grade);
    const autoQty = defaultFeatureQty(f, space);
    const isManual = state.featQtyAdjust[f.id] !== undefined;
    const qty = isManual ? Number(state.featQtyAdjust[f.id]) : autoQty;
    const src = resolvePhoto('./public/assets/' + f.localImage);
    const loadAttr = (isFiltered || idx < 8) ? 'eager' : 'lazy';

    return `<article class="feature-card ${on ? 'active' : ''}" data-feature="${esc(f.id)}">
      <div class="feat-thumb">
        <img src="${esc(src)}" alt="${esc(f.name)}" loading="${loadAttr}">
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
      ${on ? `<div class="feat-qty-bar" data-stop-card>
        <div class="qty-stepper">
          <button type="button" data-featqty="dec" data-fid="${esc(f.id)}">−</button>
          <b>${qty}${esc(f.unit)}</b>
          <button type="button" data-featqty="inc" data-fid="${esc(f.id)}">＋</button>
        </div>
        ${isManual ? `<button type="button" class="qty-reset-btn" data-featqty="reset" data-fid="${esc(f.id)}">恢复默认 ↺</button>` : `<span class="qty-mode-tag">合价 ${money(unitPrice * qty)}</span>`}
      </div>` : ''}
    </article>`;
  }).join('');
}

/* ---------------- 渲染：硬景铺装选材墙（35项零重名纯地面铺装 + 9项收边排水细部节点 + 搜索 + CAD构造断面） ---------------- */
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

  let visibleMats = HARD_MATERIALS;
  if (state.matCategoryFilter === '核心定额库') {
    visibleMats = HARD_MATERIALS.filter(m => m.pricingMode !== 'flat');
  } else if (!String(state.matCategoryFilter).startsWith('全部地面铺装')) {
    visibleMats = HARD_MATERIALS.filter(m => m.category === state.matCategoryFilter);
  }
  const mkw = (state.matKeyword || '').trim().toLowerCase();
  if (mkw) {
    visibleMats = HARD_MATERIALS.filter(m =>
      `${m.name} ${m.category || ''} ${m.spec || ''}`.toLowerCase().includes(mkw)
    );
  }

  const selectedObj = HARD_MATERIALS.find(x => x.id === state.selectedMaterial) || HARD_MATERIALS[0];
  if (selectedObj && !mkw && !visibleMats.some(x => x.id === selectedObj.id)) {
    visibleMats = [selectedObj, ...visibleMats];
  }

  $('#materialGrid').innerHTML = visibleMats.length ? visibleMats.map((m, idx) => {
    const qb = materialQuotaBreakdown(m, st.grade, m.id === state.selectedMaterial ? state.materialTier : 'std');
    const src = resolvePhoto(materialImagePath(m));
    const tot = qb.total || 1;
    const p1 = Math.round(qb.rows.surface / tot * 100);
    const p2 = Math.round(qb.rows.bedding / tot * 100);
    const p3 = Math.round(qb.rows.structuralBase / tot * 100);
    const p4 = Math.max(2, 100 - p1 - p2 - p3);
    // 搜索与分类筛选时强制即时加载，杜绝动态筛选后图片懒加载留白
    const loadMode = (mkw || visibleMats.length <= 14 || idx < 12) ? 'eager' : 'lazy';

    return `<button class="material ${m.id === state.selectedMaterial ? 'active' : ''}" data-mat="${esc(m.id)}" type="button">
      <div class="mat-thumb">
        <img src="${esc(src)}" alt="${esc(m.name)}" loading="${loadMode}">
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
      <span class="mat-mini-quota">${(() => { const [cS, cB, cBase, cL] = roundToSum([qb.rows.surface, qb.rows.bedding, qb.rows.structuralBase, qb.rows.laborMachine], Math.round(qb.total)); return `面层¥${cS} · 基层¥${cB + cBase} · 人工机械¥${cL}`; })()}</span>
    </button>`;
  }).join('') : '<div class="empty">未检索到匹配的地面铺装材料（收边条/排水沟/透光云石板请见下方细部构造加配区），请清空检索词重试。</div>';

  const m = selectedObj;
  const qb = materialQuotaBreakdown(m, st.grade, state.materialTier);
  $('#buildTitle').textContent = m.name + ' · ' + (qb.spec || m.spec);

  const tierBox = $('#matTierTabs');
  if (tierBox) {
    tierBox.innerHTML = [['eco', '轻载做法'], ['std', '标配做法'], ['premium', '车行重载']].map(([k, lbl]) =>
      `<button type="button" class="chip ${state.materialTier === k ? 'active' : ''}" data-mattier="${k}">${lbl}</button>`
    ).join('');
  }
  $$('#matVisualTabs [data-matvis]').forEach(b =>
    b.classList.toggle('active', b.dataset.matvis === state.matVisualMode)
  );

  const selSrc = resolvePhoto(materialImagePath(m));
  const photoBanner = $('#buildPhotoBanner');
  if (photoBanner) {
    if (state.matVisualMode === 'cad' && typeof materialSectionSvg === 'function') {
      photoBanner.innerHTML = `<div class="mat-cad-stage">${materialSectionSvg(m, qb)}</div>`;
    } else {
      photoBanner.innerHTML = `<div class="mat-hero-photo" data-zoom-src="${esc(selSrc)}" data-zoom-title="${esc(m.name)}" data-zoom-desc="${esc(qb.spec || m.spec)} · ${esc(m.note || '')}">
        <span class="atelier-watermark">灵感屋</span>
        <img src="${esc(selSrc)}" alt="${esc(m.name)}实景特写" loading="eager">
        <span class="mat-photo-badge">实景铺装微距 · 点击放大</span>
      </div>`;
    }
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

  const detGrid = $('#detailAddonGrid');
  if (detGrid && Array.isArray(HARDSCAPE_DETAILS)) {
    const space = balanceSpace(st.area, st.green, st.paving);
    const treeCnt = (state.chosen.chosenTrees || []).length || 2;
    detGrid.innerHTML = HARDSCAPE_DETAILS.map(det => {
      const on = state.chosenDetails.includes(det.id);
      const uPrice = Math.round(det.price * st.grade);
      const autoQ = defaultDetailQty(det, space, treeCnt);
      const isMan = state.detailQtyAdjust[det.id] !== undefined;
      const q = isMan ? Number(state.detailQtyAdjust[det.id]) : autoQ;
      const dSrc = resolvePhoto('./public/assets/' + det.img);
      return `<article class="detail-card ${on ? 'active' : ''}" data-detail="${esc(det.id)}">
        <div class="detail-thumb">
          <img src="${esc(dSrc)}" alt="${esc(det.name)}" loading="lazy">
          <span class="sel-pill">${on ? '✓ 已加配' : '＋ 加配'}</span>
        </div>
        <h4>${esc(det.name)}</h4>
        <small>${esc(det.spec)}</small>
        <strong>${money(uPrice)}/${esc(det.unit)}</strong>
        ${on ? `<div class="feat-qty-bar" data-stop-card>
          <div class="qty-stepper">
            <button type="button" data-detqty="dec" data-did="${esc(det.id)}">−</button>
            <b>${q}${esc(det.unit)}</b>
            <button type="button" data-detqty="inc" data-did="${esc(det.id)}">＋</button>
          </div>
          ${isMan ? `<button type="button" class="qty-reset-btn" data-detqty="reset" data-did="${esc(det.id)}">自动 ↺</button>` : `<span class="qty-mode-tag">${money(uPrice * q)}</span>`}
        </div>` : ''}
      </article>`;
    }).join('');
  }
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
    if (summary.measureCost > 0 || summary.regionalAdjCost !== 0 || summary.taxCost > 0) {
      extraRows.push(`<tr class="sub-foot"><td colspan="7">① 分部分项工程直接费小计</td><td class="num">${money(summary.directTotal)}</td></tr>`);
    }
    if (summary.measureCost > 0) {
      extraRows.push(`<tr class="sub-foot"><td colspan="7">② 场地工况与安全文明施工措施费（${esc(st.site)} · ${(summary.measureRate * 100).toFixed(1)}%）</td><td class="num">${money(summary.measureCost)}</td></tr>`);
    }
    if (summary.regionalAdjCost !== 0) {
      const adjDesc = [
        st.laborAdjPct ? `人工${st.laborAdjPct > 0 ? '+' : ''}${st.laborAdjPct}%` : '',
        st.freightAdjPct ? `远途物流+${st.freightAdjPct}%` : '',
        st.warrantyYears > 1 ? `${st.warrantyYears}年精养质保` : ''
      ].filter(Boolean).join(' · ');
      extraRows.push(`<tr class="sub-foot"><td colspan="7">③ 区域工料物流与延长养护调差（${esc(adjDesc)}）</td><td class="num">${money(summary.regionalAdjCost)}</td></tr>`);
    }
    if (summary.taxCost > 0) {
      extraRows.push(`<tr class="sub-foot"><td colspan="7">④ 园林绿化工程增值税销项税额（9%）</td><td class="num">${money(summary.taxCost)}</td></tr>`);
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
    <p class="note">业主汇报提案版与施工预算定额版完全同源平账：分部分项直接费 ${money(summary.directTotal)}${summary.measureCost ? ' + 工况措施费 ' + money(summary.measureCost) : ''}${summary.regionalAdjCost ? ' + 区域与质保调差 ' + money(summary.regionalAdjCost) : ''}${summary.taxCost ? ' + 增值税销项税额 ' + money(summary.taxCost) : ''} = ${money(summary.grandTotal)}。</p>`;
}

/* ---------------- 风格选择（100% 本地高清实景封面照片，首屏即时渲染） ---------------- */
function renderStyles() {
  if (!STYLES.length) return;
  $('#styleGrid').innerHTML = STYLES.map(s => {
    const coverSrc = resolvePhoto(s.coverImage || `./public/assets/styles/${s.id}.jpg`);
    const isActive = state.selectedStyle === s.id;
    return `
    <button class="style-card ${isActive ? 'active' : ''}" data-style="${esc(s.id)}" type="button">
      <div class="style-cover">
        <span class="atelier-watermark">灵感屋</span>
        <img src="${esc(coverSrc)}" alt="${esc(s.name)}实景" loading="eager">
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
  state.selectedMaterial = HARD_MATERIALS.some(m => m.id === d.material) ? d.material : 'granite';
  state.specTiers = {};
  state.qtyAdjust = {};
  state.featQtyAdjust = {};
  renderAll();
  toast('已载入造园风格母题：' + s.name);
}

/* ---------------- 单价覆写与调差参数表 ---------------- */
function renderOverrides() {
  const lTxt = $('#laborAdjText'), fTxt = $('#freightAdjText');
  if (lTxt) lTxt.textContent = (state.laborAdjPct > 0 ? '+' : '') + state.laborAdjPct + '%';
  if (fTxt) fTxt.textContent = (state.freightAdjPct > 0 ? '+' : '') + state.freightAdjPct + '%';
  if ($('#laborAdj')) $('#laborAdj').value = state.laborAdjPct;
  if ($('#freightAdj')) $('#freightAdj').value = state.freightAdjPct;
  if ($('#warrantyYears')) $('#warrantyYears').value = String(state.warrantyYears || 1);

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
    if (summary.regionalAdjCost) parts.push(`<span>调差 <b>${money(summary.regionalAdjCost)}</b></span>`);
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

/* ---------------- 选品图鉴抽屉（精准检索 + 全层级智能去重开关） ---------------- */
function chips(id, items, key) {
  const el = $(id);
  if (!el) return;
  el.innerHTML = items.map(x => {
    const label = x === '全部' ? '全部' : (key === 'month' ? x + '月' : x);
    const active = (key === 'month' && x === '全部' && !state.filters.month) || String(state.filters[key]) === String(x);
    return `<button class="chip ${active ? 'active' : ''}" data-filter="${key}" data-value="${esc(x)}" type="button">${esc(label)}</button>`;
  }).join('');
}

const GROUP_ITEMS = [
  ['全部', '全部群落'],
  ['chosenTrees', '上木乔木层'],
  ['chosenShrubs', '灌木球类与竹藤'],
  ['chosenGround', '花境宿根与地被水生']
];

function renderPicker() {
  const gBox = $('#groupTabs');
  if (gBox) {
    gBox.innerHTML = GROUP_ITEMS.map(([val, lbl]) =>
      `<button class="chip ${state.filters.group === val ? 'active' : ''}" data-filter="group" data-value="${val}" type="button">${lbl}</button>`
    ).join('');
  }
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
  if (state.filters.group && state.filters.group !== '全部') {
    list = list.filter(p => (ENGINEERING.entries[p.id]?.target) === state.filters.group);
  }
  if (state.filters.source === '已核验') list = list.filter(p => p.reviewStatus === 'botanical-verified');
  if (state.filters.source === '导入待复核') list = list.filter(p => String(p.reviewStatus).startsWith('imported'));

  // 开启「隐藏同名重复项」时，在全部及导入筛选视图下均自动折叠跨批次同名冗余条目（保留不同规格品系如特选造型罗汉松 vs 罗汉松）
  if (state.dedupPicker) {
    const seenNames = new Set();
    list = list.filter(p => {
      const nm = String(p.name || '').trim();
      if (seenNames.has(nm)) return false;
      seenNames.add(nm);
      return true;
    });
  }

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
  state.filters.group = '全部';
  state.filters.category = '全部';
  state.filters.borderLayer = '全部';
  state.filters.feature = '全部';
  state.filters.season = '全部';
  state.filters.month = null;
  state.filters.source = '全部';
  PICKER_PAGE = 1;
  if ($('#search')) $('#search').value = '';
}

function openPicker(def, preLayer = null) {
  resetPickerFilters();
  if (preLayer) {
    state.filters.borderLayer = preLayer;
  } else if (def === '乔木') {
    state.filters.group = 'chosenTrees';
  } else if (def === '灌木') {
    state.filters.group = 'chosenShrubs';
  } else if (def === '地被') {
    state.filters.group = 'chosenGround';
  }
  $('#drawer').classList.add('open');
  $('#drawer').setAttribute('aria-hidden', 'false');
  syncBodyScrollLock();
  renderPicker();
}

/* ---------------- 方案存取、JSON导入导出与多方案横向比选 ---------------- */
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
  state.laborAdjPct = Number(s.laborAdjPct) || 0;
  state.freightAdjPct = Number(s.freightAdjPct) || 0;
  state.warrantyYears = Number(s.warrantyYears) || 1;
  state.chosen = JSON.parse(JSON.stringify(s.chosen));
  state.chosenFeatures = [...(s.chosenFeatures || [])];
  state.chosenDetails = [...(s.chosenDetails || [])];
  state.selectedMaterial = HARD_MATERIALS.some(m => m.id === s.selectedMaterial) ? s.selectedMaterial : 'granite';
  state.materialTier = s.materialTier || 'std';
  state.selectedStyle = s.selectedStyle || null;
  state.specTiers = JSON.parse(JSON.stringify(s.specTiers || {}));
  state.qtyAdjust = JSON.parse(JSON.stringify(s.qtyAdjust || {}));
  state.featQtyAdjust = JSON.parse(JSON.stringify(s.featQtyAdjust || {}));
  state.detailQtyAdjust = JSON.parse(JSON.stringify(s.detailQtyAdjust || {}));
  state.priceOverrides = JSON.parse(JSON.stringify(s.priceOverrides || {}));
  renderAll();
}

function resetToDefaultScheme() {
  $('#city').value = '濮阳 / 武汉（8区过渡带）';
  $('#climate').value = '华中过渡';
  $('#area').value = 150;
  $('#sun').value = '南向 / 全日照';
  $('#grade').value = '1.15';
  $('#site').value = '毛坯新院（常规进场）';
  $('#green').value = 47;
  $('#paving').value = 40;
  if ($('#chkMeasures')) $('#chkMeasures').checked = true;
  if ($('#chkTax')) $('#chkTax').checked = false;
  state.spaceMode = 'auto';
  state.lockedWaterPct = 13;
  state.selectedStyle = null;
  state.selectedMaterial = 'granite';
  state.materialTier = 'std';
  state.chosen.chosenTrees = [...DEFAULT_TREES];
  state.chosen.chosenShrubs = [...DEFAULT_SHRUBS];
  state.chosen.chosenGround = [...DEFAULT_GROUND];
  state.chosenFeatures = [...DEFAULT_FEATURES];
  state.chosenDetails = ['det-corten-edge', 'det-linear-drain'];
  state.detailQtyAdjust = {};
  state.specTiers = {};
  state.qtyAdjust = {};
  state.featQtyAdjust = {};
  state.priceOverrides = {};
  state.laborAdjPct = 0;
  state.freightAdjPct = 0;
  state.warrantyYears = 1;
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
        <p>${s.area}㎡ · 绿化 ${s.green}% · 铺装 ${s.paving}% · 水景 ${round(100 - s.green - s.paving, 1)}%</p>
        <p>植物群落 ${Object.values(s.chosen).flat().length} 种 · 水系构筑灯具 ${(s.chosenFeatures || []).length} 项</p>
        ${k !== '当前' ? `<div class="compare-actions">
          <button class="button apply-slot" type="button" data-slot="${esc(k)}">载入方案</button>
          <button class="ghost dark-btn delete-slot" type="button" data-del-slot="${esc(k)}">删除</button>
        </div>` : ''}
       </article>`
    : `<article class="compare-card empty-slot"><small>ARCHIVE · 存档 ${esc(k)}</small><p>暂未保存方案快照</p></article>`).join('');
}

/* ---------------- 视图切换（施工定额版 / 业主提案版） ---------------- */
function setBoqView(view) {
  state.view = view === 'owner' ? 'owner' : 'cost';
  const isCost = state.view === 'cost';
  $$('.tab[data-view]').forEach(x => x.classList.toggle('active', x.dataset.view === state.view));
  $$('.bb-view').forEach(x => x.classList.toggle('active', x.dataset.bbview === state.view));
  const tableWrap = $('#boqTableWrap') || $('#boq .table');
  if (tableWrap) tableWrap.hidden = !isCost;
  const ownerEl = $('#ownerView');
  if (ownerEl) ownerEl.hidden = isCost;
}

/* ---------------- 事件绑定 ---------------- */
function bindEvents() {
  document.body.addEventListener('click', e => {
    const z = e.target.closest('[data-zoom-src]');
    if (z) {
      e.stopPropagation();
      openLightbox(z.dataset.zoomSrc, z.dataset.zoomTitle, z.dataset.zoomDesc);
      return;
    }
    const navAnchor = e.target.closest('.topbar a[href^="#"], .steps a[href^="#"]');
    if (navAnchor) {
      const hash = navAnchor.getAttribute('href');
      if (hash && hash.length > 1 && $(hash)) {
        e.preventDefault();
        scrollToSection(hash);
      }
    }
  });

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

  const chkDedup = $('#chkDedup');
  if (chkDedup) {
    chkDedup.onchange = () => {
      state.dedupPicker = chkDedup.checked;
      PICKER_PAGE = 1;
      renderPicker();
    };
  }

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
        toast('已加入方案并实时刷新五层天际线与预算');
      }
    }
  });
  $('#search').oninput = () => { PICKER_PAGE = 1; renderPicker(); };

  // 五层天际线视图切换与直选缺层植物
  const skyTabs = $('#skylineViewTabs');
  if (skyTabs) {
    skyTabs.addEventListener('click', e => {
      const b = e.target.closest('[data-skyview]');
      if (b) {
        state.skylineView = b.dataset.skyview;
        renderFlowerBorderReal();
      }
    });
  }

  $('#plants').addEventListener('click', e => {
    const pickLayerBtn = e.target.closest('[data-picklayer]');
    if (pickLayerBtn) {
      openPicker('全部', pickLayerBtn.dataset.picklayer);
      return;
    }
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

  // 空间配比三向联动模式切换
  const spaceModeBar = $('#spaceModeBar');
  if (spaceModeBar) {
    spaceModeBar.addEventListener('click', e => {
      const b = e.target.closest('[data-spacemode]');
      if (!b) return;
      state.spaceMode = b.dataset.spacemode;
      if (state.spaceMode === 'dry') {
        const g = +$('#green').value || 55;
        $('#green').value = g;
        $('#paving').value = 100 - g;
        $('#water').value = 0;
      } else if (state.spaceMode === 'lock-water') {
        const curW = 100 - (+$('#green').value || 0) - (+$('#paving').value || 0);
        state.lockedWaterPct = Math.max(0, curW);
      }
      renderSpace(); renderChosen(); renderFeatures(); renderBOQ(); renderOverrides();
    });
  }

  ['green', 'paving', 'water'].forEach(id => {
    const el = $('#' + id);
    if (el) el.addEventListener('input', () => {
      handleSpaceInput(id);
      renderSpace(); renderChosen(); renderFeatures(); renderMaterials(); renderBOQ(); renderOverrides();
    });
  });

  const areaEl = $('#area');
  if (areaEl) areaEl.addEventListener('input', () => {
    renderSpace(); renderChosen(); renderFeatures(); renderMaterials(); renderBOQ(); renderOverrides();
  });

  // 构筑物、水系与庭院灯筛选、选配与数量步进
  const featTabBox = $('#featCategoryTabs');
  if (featTabBox) {
    featTabBox.addEventListener('click', e => {
      const b = e.target.closest('[data-featcat]');
      if (b) { state.featCategoryFilter = b.dataset.featcat; renderFeatures(); }
    });
  }

  $('#featureGrid').addEventListener('click', e => {
    if (e.target.closest('[data-zoom-src]')) return;
    const fQtyBtn = e.target.closest('[data-featqty]');
    if (fQtyBtn) {
      e.stopPropagation();
      const fid = fQtyBtn.dataset.fid;
      if (fQtyBtn.dataset.featqty === 'reset') {
        delete state.featQtyAdjust[fid];
      } else {
        const f = FEATURES.find(x => x.id === fid);
        const st = currentState();
        const space = balanceSpace(st.area, st.green, st.paving);
        const cur = state.featQtyAdjust[fid] !== undefined ? Number(state.featQtyAdjust[fid]) : defaultFeatureQty(f, space);
        const step = f && f.unit === '㎡' ? 2 : 1;
        state.featQtyAdjust[fid] = Math.max(1, round(cur + (fQtyBtn.dataset.featqty === 'inc' ? step : -step), 2));
      }
      renderFeatures(); renderBOQ(); renderOverrides();
      return;
    }
    if (e.target.closest('[data-stop-card]')) return;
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

  // 硬景选材分类、检索、三档做法与 CAD 断面图切换
  const matCatBox = $('#matCategoryTabs');
  if (matCatBox) {
    matCatBox.addEventListener('click', e => {
      const b = e.target.closest('[data-matcat]');
      if (b) { state.matCategoryFilter = b.dataset.matcat; renderMaterials(); }
    });
  }
  const matSearch = $('#matSearch');
  if (matSearch) {
    matSearch.oninput = () => {
      state.matKeyword = matSearch.value;
      renderMaterials();
    };
  }
  const matVisTabs = $('#matVisualTabs');
  if (matVisTabs) {
    matVisTabs.addEventListener('click', e => {
      const b = e.target.closest('[data-matvis]');
      if (b) { state.matVisualMode = b.dataset.matvis; renderMaterials(); }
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

  const detGridEl = $('#detailAddonGrid');
  if (detGridEl) {
    detGridEl.addEventListener('click', e => {
      const qBtn = e.target.closest('[data-detqty]');
      if (qBtn) {
        e.stopPropagation();
        const did = qBtn.dataset.did;
        if (qBtn.dataset.detqty === 'reset') {
          delete state.detailQtyAdjust[did];
        } else {
          const det = HARDSCAPE_DETAILS.find(x => x.id === did);
          const st = currentState();
          const space = balanceSpace(st.area, st.green, st.paving);
          const cur = state.detailQtyAdjust[did] !== undefined
            ? Number(state.detailQtyAdjust[did])
            : defaultDetailQty(det, space, (state.chosen.chosenTrees || []).length || 2);
          const step = det && det.step ? det.step : (det && (det.unit === '延米' || det.unit === '㎡') ? 2 : 1);
          state.detailQtyAdjust[did] = Math.max(1, round(cur + (qBtn.dataset.detqty === 'inc' ? step : -step), 2));
        }
        renderMaterials(); renderBOQ(); renderOverrides();
        return;
      }
      if (e.target.closest('[data-stop-card]')) return;
      const card = e.target.closest('[data-detail]');
      if (!card) return;
      const id = card.dataset.detail;
      state.chosenDetails = state.chosenDetails.includes(id)
        ? state.chosenDetails.filter(x => x !== id)
        : [...state.chosenDetails, id];
      renderMaterials(); renderBOQ(); renderOverrides();
    });
  }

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

  // 08 区域人工/物流/养护质保调差联动
  const laborEl = $('#laborAdj'), freightEl = $('#freightAdj'), warEl = $('#warrantyYears');
  if (laborEl) laborEl.oninput = () => { state.laborAdjPct = Number(laborEl.value) || 0; renderOverrides(); renderBOQ(); };
  if (freightEl) freightEl.oninput = () => { state.freightAdjPct = Number(freightEl.value) || 0; renderOverrides(); renderBOQ(); };
  if (warEl) warEl.onchange = () => { state.warrantyYears = Number(warEl.value) || 1; renderOverrides(); renderBOQ(); };

  // 方案存档、JSON导入导出与重置
  $$('.slot-save').forEach(b => b.onclick = () => {
    try {
      localStorage.setItem('courtyard-slot-' + b.dataset.slot, JSON.stringify(snapshot()));
      toast('方案 ' + b.dataset.slot + ' 已存档至本地');
    } catch {
      toast('当前预览环境限制本地存储');
    }
  });

  const expJsonBtn = $('#exportJson');
  if (expJsonBtn) {
    expJsonBtn.onclick = () => {
      const data = JSON.stringify(snapshot(), null, 2);
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([data], { type: 'application/json;charset=utf-8' }));
      a.download = '庭院设计百宝箱-方案存档.json';
      a.click();
      URL.revokeObjectURL(a.href);
      toast('已导出完整庭院方案 JSON 文件');
    };
  }
  const impJsonBtn = $('#importJsonBtn'), impJsonInp = $('#importJsonInput');
  if (impJsonBtn && impJsonInp) {
    impJsonBtn.onclick = () => impJsonInp.click();
    impJsonInp.onchange = () => {
      const file = impJsonInp.files && impJsonInp.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(String(reader.result || ''));
          if (!validSnapshot(parsed)) throw new Error('无效方案格式');
          applySnapshot(parsed);
          toast('已成功导入庭院方案文件');
        } catch {
          toast('方案文件格式校验未通过，请确认导入正确的 JSON 存档');
        }
        impJsonInp.value = '';
      };
      reader.readAsText(file, 'utf-8');
    };
  }
  const resetSchemeBtn = $('#resetScheme');
  if (resetSchemeBtn) {
    resetSchemeBtn.onclick = () => {
      resetToDefaultScheme();
      toast('已恢复华中8区初始示范造园方案');
    };
  }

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
    const delBtn = e.target.closest('[data-del-slot]');
    if (delBtn) {
      try {
        localStorage.removeItem('courtyard-slot-' + delBtn.dataset.delSlot);
        renderCompare();
        toast('已删除存档 ' + delBtn.dataset.delSlot);
      } catch {}
      return;
    }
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

  $$('.tab[data-view]').forEach(t => t.onclick = () => setBoqView(t.dataset.view));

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
      state.laborAdjPct = 0;
      state.freightAdjPct = 0;
      state.warrantyYears = 1;
      renderBOQ(); renderOverrides();
      toast('已全部恢复施工定额基准单价与默认调差');
    };
  }

  $$('.bb-view').forEach(b => b.onclick = () => {
    setBoqView(b.dataset.bbview);
    scrollToSection('#boq');
  });

  $$('[data-goto]').forEach(b => b.onclick = () => {
    scrollToSection(b.dataset.goto);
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
    state.chosen.chosenTrees = [...DEFAULT_TREES];
    state.chosen.chosenShrubs = [...DEFAULT_SHRUBS];
    state.chosen.chosenGround = [...DEFAULT_GROUND];
    state.chosenFeatures = [...DEFAULT_FEATURES];
    state.chosenDetails = ['det-corten-edge', 'det-linear-drain'];
    state.detailQtyAdjust = {};
    bindEvents();
    loadCurrent();
    renderAll();
    document.body.classList.remove('app-loading');
  } catch (err) {
    console.error(err);
    document.body.classList.remove('app-loading');
    $$('[data-loading-slot]').forEach(el => { el.textContent = '待加载'; });
    $('#dataStatus').textContent = '数据加载失败：' + err.message + '（请通过本地/内网静态服务器打开，或使用离线单文件版）';
    $('#dataStrip').classList.add('error');
  }
})();
