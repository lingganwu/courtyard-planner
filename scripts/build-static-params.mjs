/**
 * 生成默认方案静态硬参数表并注入 index.html（SEO：无脚本即可抓取）
 * 用法：node scripts/build-static-params.mjs
 * 幂等：重复运行只替换 <!-- STATIC-PARAMS:BEGIN --> … <!-- STATIC-PARAMS:END --> 之间的
 * 已生成块，不改动页面其余内容；不改动任何交互逻辑、默认勾选状态与数据文件。
 *
 * 所有数字均由本仓库引擎实时计算得出：
 * - 默认方案状态与 app.js resetToDefaultScheme() 一致（面积 150㎡、绿化 47%、铺装 40%、
 *   档位 1.15、毛坯新院常规进场、计入措施费、不计增值税）
 * - 预算由 src/core.js buildBOQ() + buildBudgetSummary() 计算
 * - 铺装单价由 src/core.js materialQuotaBreakdown() 计算
 * - 铺装墙由 src/catalog.js filterGroundPavingMaterials() 筛选
 * 唯一手写固定文本：标签文字与计价标准名称 GB/T 50858-2024。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  balanceSpace,
  materialQuotaBreakdown,
  buildBOQ,
  buildBudgetSummary
} from '../src/core.js';
import {
  mergePlants,
  mergeMaterials,
  filterGroundPavingMaterials
} from '../src/catalog.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const readJson = rel => JSON.parse(fs.readFileSync(path.join(root, 'src/data', rel), 'utf8'));

/* ---------------- 数据加载（与 app.js 回退分支一致，读 8 个源数据文件） ---------------- */
const plantsDoc = readJson('plants.verified.enriched.json');
const eng = readJson('engineering.json');
const matDoc = readJson('materials.json');
const featDoc = readJson('features.json');
const plantsEnriched = readJson('plants.enriched.json');
const matsImp = readJson('materials.imported.json');
const plantsRegional = readJson('plants.regional.json');

const merged = mergePlants(plantsDoc, {
  plants: [...plantsEnriched.plants, ...plantsRegional.plants],
  importMeta: { importedAt: plantsEnriched.builtAt }
});
const mergedMats = mergeMaterials(matDoc.materials, matsImp);
const PLANTS = merged.plants;
const ENGINEERING = eng;
Object.assign(ENGINEERING.entries, merged.engineeringEntries);
const MATERIALS = mergedMats.materials;
const GROUND_PAVING = filterGroundPavingMaterials(MATERIALS);
const FEATURES = featDoc.features;

/* ---------------- 默认方案状态（与 app.js resetToDefaultScheme() 一致） ---------------- */
const DEFAULT_STATE = {
  area: 150,
  green: 47,
  paving: 40,
  grade: 1.15,
  city: '濮阳 / 武汉（8区过渡带）',
  climate: '华中过渡',
  sun: '南向 / 全日照',
  site: '毛坯新院（常规进场）',
  includeMeasures: true,
  includeTax: false,
  laborAdjPct: 0,
  freightAdjPct: 0,
  warrantyYears: 1,
  chosen: {
    chosenTrees: ['podocarpus-macrophyllus-styled', 'acer-palmatum-dissectum', 'ginkgo-biloba'],
    chosenShrubs: ['pittosporum-tobira', 'viburnum-macrocephalum', 'syringa-oblata'],
    chosenGround: ['heuchera-micrantha', 'salvia-nemorosa', 'hosta-plantaginea', 'cynodon-dactylon-greens']
  },
  chosenFeatures: ['moon-gate-wall', 'pond', 'light-chinese-palace', 'light-tree-uplight'],
  chosenDetails: ['det-corten-edge', 'det-linear-drain'],
  selectedMaterial: 'granite',
  materialTier: 'std',
  selectedStyle: null,
  specTiers: {},
  qtyAdjust: {},
  featQtyAdjust: {},
  detailQtyAdjust: {},
  priceOverrides: {}
};

/* ---------------- 计算 ---------------- */
const space = balanceSpace(DEFAULT_STATE.area, DEFAULT_STATE.green, DEFAULT_STATE.paving);
const rows = buildBOQ(DEFAULT_STATE, PLANTS, ENGINEERING, MATERIALS, FEATURES);
const summary = buildBudgetSummary(rows, DEFAULT_STATE);
const summaryWithTax = buildBudgetSummary(rows, { ...DEFAULT_STATE, includeTax: true });

const granite = MATERIALS.find(m => m.id === 'granite');
const graniteBase = materialQuotaBreakdown(granite, 1.0, 'std').total;
const graniteFine = materialQuotaBreakdown(granite, 1.15, 'std').total;

const pavingRows = GROUND_PAVING.map(m => {
  const qbBase = materialQuotaBreakdown(m, 1.0, 'std');
  const qbFine = materialQuotaBreakdown(m, 1.15, 'std');
  return {
    name: m.name,
    spec: qbBase.spec || m.spec || '',
    unit: m.unit || '㎡',
    base: Math.round(qbBase.total),
    fine: Math.round(qbFine.total)
  };
}).sort((a, b) => a.base - b.base);
const bandBaseMin = Math.min(...pavingRows.map(r => r.base));
const bandBaseMax = Math.max(...pavingRows.map(r => r.base));
const bandFineMin = Math.min(...pavingRows.map(r => r.fine));
const bandFineMax = Math.max(...pavingRows.map(r => r.fine));

/* ---------------- 格式化 ---------------- */
const fmtInt = n => Math.round(n).toLocaleString('en-US');
const fmtNum = n => {
  const v = Number(n);
  if (Number.isInteger(v)) return v.toLocaleString('en-US');
  return v.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
};
const esc = s => String(s ?? '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;');

const divisionOrder = ['硬景', '绿化', '构筑物', '水系', '庭院灯具'];
const divisionRows = divisionOrder
  .filter(d => summary.byDivision[d] !== undefined)
  .map(d => `            <tr><td>${esc(d)}</td><td class="num">¥${fmtNum(summary.byDivision[d])}</td></tr>`)
  .join('\n');

/* ---------------- 生成静态区块 HTML ---------------- */
const block = `<!-- STATIC-PARAMS:BEGIN -->
    <section id="default-params" class="section">
      <div class="heading">
        <div class="heading-title">
          <em>00</em>
          <div>
            <span class="eyebrow">DEFAULT SCHEME · STATIC PARAMETERS</span>
            <h2>默认方案硬参数（150㎡示范方案 · 静态参数表）</h2>
            <p>以下为本工具默认 150㎡ 示范方案的静态参数，由系统定额引擎直接计算生成，无需运行脚本即可查看；打开工具后交互测算的默认状态与本表一致。</p>
          </div>
        </div>
      </div>

      <div class="panel">
        <table>
          <tbody>
            <tr><td>庭院计价总面积</td><td class="num"><b>${fmtNum(space.totalArea)}㎡</b></td></tr>
            <tr><td>绿化种植</td><td class="num"><b>${fmtNum(space.greenArea)}㎡</b>（${space.greenPct}%）</td></tr>
            <tr><td>硬质铺装</td><td class="num"><b>${fmtNum(space.pavingArea)}㎡</b>（${space.pavingPct}%）</td></tr>
            <tr><td>水景 / 构筑</td><td class="num"><b>${fmtNum(space.waterArea)}㎡</b>（${space.waterPct}%）</td></tr>
            <tr><td>施工档位</td><td class="num">品质精工 ×${DEFAULT_STATE.grade}</td></tr>
            <tr><td>默认主铺装</td><td class="num">${esc(granite.name)}：基价 ¥${fmtInt(graniteBase)}/㎡ × ${DEFAULT_STATE.grade} = ¥${fmtNum(graniteFine)}，取整 <b>¥${fmtInt(graniteFine)}/㎡</b></td></tr>
            <tr><td>地面铺装价格带（35 项）</td><td class="num">基价 ¥${fmtInt(bandBaseMin)}–¥${fmtInt(bandBaseMax)}/㎡；精工价 ¥${fmtInt(bandFineMin)}–¥${fmtInt(bandFineMax)}/㎡</td></tr>
            <tr><td>分项合计</td><td class="num">¥${fmtInt(summary.directTotal)}</td></tr>
            <tr><td>工况措施费（${(summary.measureRate * 100).toFixed(1)}%）</td><td class="num">¥${fmtInt(summary.measureCost)}</td></tr>
            <tr><td><b>默认预算（不含 9% 增值税）</b></td><td class="num"><b>¥${fmtInt(summary.grandTotal)}</b></td></tr>
            <tr><td>增值税（9%）</td><td class="num">¥${fmtInt(summaryWithTax.taxCost)}</td></tr>
            <tr><td><b>含税价</b></td><td class="num"><b>¥${fmtInt(summaryWithTax.grandTotal)}</b></td></tr>
            <tr><td>植物库 / 地面铺装</td><td class="num">${PLANTS.length} 种园林植物 / ${GROUND_PAVING.length} 项地面铺装</td></tr>
            <tr><td>计价依据</td><td class="num">GB/T 50858-2024《园林绿化工程工程量计算标准》及园林绿化消耗量定额华中过渡带（8区）市场综合基准价</td></tr>
          </tbody>
        </table>
        <p class="note">口径：默认预算 ¥${fmtInt(summary.grandTotal)} = 分项合计 ¥${fmtInt(summary.directTotal)} + 工况措施费 ¥${fmtInt(summary.measureCost)}，含措施费、不含 9% 增值税；含税价 ¥${fmtInt(summaryWithTax.grandTotal)} = ¥${fmtInt(summary.grandTotal)} + 增值税 ¥${fmtInt(summaryWithTax.taxCost)}。现场特殊地质处理、远途超大特选苗专车吊运及地下隐蔽管网请结合施工图实测复核。</p>
      </div>

      <div class="table">
        <table>
          <thead>
            <tr><th>分部</th><th class="num">合价</th></tr>
          </thead>
          <tbody>
${divisionRows}
          </tbody>
        </table>
      </div>

      <div class="table">
        <table>
          <thead>
            <tr><th>铺装名称</th><th>规格</th><th>单位</th><th class="num">基价（元/㎡）</th><th class="num">精工价（元/㎡）</th></tr>
          </thead>
          <tbody>
${pavingRows.map(r => `            <tr><td>${esc(r.name)}</td><td>${esc(r.spec)}</td><td>${esc(r.unit)}</td><td class="num">¥${fmtInt(r.base)}</td><td class="num">¥${fmtInt(r.fine)}</td></tr>`).join('\n')}
          </tbody>
        </table>
        <p class="note">注：旧版 ¥69–¥1,203/㎡ 价格带覆盖去重前条目（¥69 为去重前重复松鳞条目，¥1,203 为非地面云石景墙条目），均不在 35 项地面铺装墙内；本表价格带按当前 v2.3.0 数据计算。基价为标准做法（×1.0），精工价为品质精工档位（×1.15）。</p>
      </div>
    </section>
    <!-- STATIC-PARAMS:END -->`;

/* ---------------- 注入 index.html（幂等替换） ---------------- */
const htmlPath = path.join(root, 'index.html');
let html = fs.readFileSync(htmlPath, 'utf8');
const BEGIN = '<!-- STATIC-PARAMS:BEGIN -->';
const END = '<!-- STATIC-PARAMS:END -->';
if (html.includes(BEGIN) && html.includes(END)) {
  const start = html.indexOf(BEGIN);
  const end = html.indexOf(END) + END.length;
  html = html.slice(0, start) + block + html.slice(end);
  console.log('Replaced existing static-params block in index.html.');
} else {
  const anchor = '</noscript>';
  const idx = html.indexOf(anchor);
  if (idx === -1) throw new Error('Anchor </noscript> not found in index.html');
  const insertAt = idx + anchor.length;
  html = html.slice(0, insertAt) + '\n\n    ' + block + html.slice(insertAt);
  console.log('Inserted static-params block after </noscript> in index.html.');
}
fs.writeFileSync(htmlPath, html, 'utf8');

console.log(`Plants: ${PLANTS.length}, ground paving: ${GROUND_PAVING.length}`);
console.log(`Space: ${space.greenArea}㎡ green / ${space.pavingArea}㎡ paving / ${space.waterArea}㎡ water (${space.greenPct}%/${space.pavingPct}%/${space.waterPct}%)`);
console.log(`Direct total: ¥${fmtInt(summary.directTotal)}, measures: ¥${fmtInt(summary.measureCost)}, default budget ex-VAT: ¥${fmtInt(summary.grandTotal)}`);
console.log(`Tax 9%: ¥${fmtInt(summaryWithTax.taxCost)}, incl. tax: ¥${fmtInt(summaryWithTax.grandTotal)}`);
console.log(`Granite G654: base ¥${fmtInt(graniteBase)} x 1.15 = ${graniteFine} -> ¥${fmtInt(graniteFine)}/㎡`);
console.log(`Paving band: base ¥${fmtInt(bandBaseMin)}–¥${fmtInt(bandBaseMax)}/㎡, fine ¥${fmtInt(bandFineMin)}–¥${fmtInt(bandFineMax)}/㎡`);
console.log('Done.');
