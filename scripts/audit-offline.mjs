/**
 * 离线零第三方外链、100% 实景照片（零卡通 SVG）、硬景零重名/零错标、天际线即时加载、
 * 首屏零假零价、主站导航与 SEO 完备性及施工级综合单价全覆盖强校验脚本
 */
import fs from 'node:fs';
import path from 'node:path';
import {
  mergePlants, mergeMaterials, filterGroundPavingMaterials,
  imagePath, materialImagePath
} from '../src/catalog.js';
import { plantSpecInfo, plantQuotaBreakdown, materialQuotaBreakdown, HARDSCAPE_DETAILS } from '../src/core.js';

const root = process.cwd();
const errors = [];

// 1. 代码零第三方外链校验（仅放行 W3C SVG 命名空间、Schema.org 结构化数据命名空间及灵感屋主站 www.lgwu.net 自有域名）
const ALLOWED_URL_RE = /^(http:\/\/www\.w3\.org\/2000\/svg|http:\/\/www\.sitemaps\.org\/|http:\/\/www\.google\.com\/schemas\/sitemap-image\/|https:\/\/schema\.org\b|https:\/\/www\.lgwu\.net(\/|$))/;
const codeFiles = ['index.html', 'styles.css', 'app.js', 'src/core.js', 'src/catalog.js'];
for (const rel of codeFiles) {
  const txt = fs.readFileSync(path.join(root, rel), 'utf8');
  const matches = txt.match(/https?:\/\/[^\s"'<>`)]+/g) || [];
  const disallowed = matches.filter(u => !ALLOWED_URL_RE.test(u));
  if (disallowed.length) {
    errors.push(`${rel}: contains disallowed third-party external URL(s): ${disallowed.slice(0, 3).join(', ')}`);
  }
}

// 2. 首屏零 ¥0 闪烁、顶部灵感屋主站入口、天际线头像即时加载与 SEO 完整性硬核校核
const indexHtml = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
if (/¥0\b/.test(indexHtml)) {
  errors.push('index.html: static markup must NOT contain initial ¥0 placeholder before data finishes loading');
}
if (!/<header class="top">[\s\S]*?href="https:\/\/www\.lgwu\.net\/?"/i.test(indexHtml)) {
  errors.push('index.html: missing top navigation link to https://www.lgwu.net (灵感屋主站)');
}
for (const seoPattern of [
  [/<link\s+rel="canonical"\s+href="https:\/\/www\.lgwu\.net\/courtyard-planner\/"/i, 'canonical link'],
  [/<meta\s+property="og:title"/i, 'Open Graph og:title'],
  [/<meta\s+property="og:image"/i, 'Open Graph og:image'],
  [/<meta\s+name="keywords"/i, 'meta keywords'],
  [/<script\s+type="application\/ld\+json">/i, 'JSON-LD structured data']
]) {
  if (!seoPattern[0].test(indexHtml)) errors.push(`index.html: missing SEO ${seoPattern[1]}`);
}
if (!fs.existsSync(path.join(root, 'robots.txt'))) errors.push('missing robots.txt for SEO');
if (!fs.existsSync(path.join(root, 'sitemap.xml'))) errors.push('missing sitemap.xml for SEO');

const appJs = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
const skyNodeBlock = appJs.match(/class="sky-node"[\s\S]{0,320}/);
if (!skyNodeBlock || !/loading="eager"/.test(skyNodeBlock[0])) {
  errors.push('app.js: .sky-node avatar <img> MUST explicitly use loading="eager"');
}

const load = f => JSON.parse(fs.readFileSync(path.join(root, 'src/data', f), 'utf8'));
const pve = load('plants.verified.enriched.json');
const pe = load('plants.enriched.json');
const pr = load('plants.regional.json');
const eng = load('engineering.json');
const matsV = load('materials.json');
const matsI = load('materials.imported.json');
const feats = load('features.json');
const styles = load('styles.json');

// 校验极速启动单包 boot-bundle.json 存在且条数同步
const bootBundlePath = path.join(root, 'src/data/boot-bundle.json');
if (!fs.existsSync(bootBundlePath)) {
  errors.push('missing src/data/boot-bundle.json');
} else {
  const bb = JSON.parse(fs.readFileSync(bootBundlePath, 'utf8'));
  if ((bb.plantsDoc?.plants?.length || 0) !== pve.plants.length) errors.push('boot-bundle.json out of sync with plants.verified.enriched.json');
  if ((bb.matsImp?.materials?.length || 0) !== matsI.materials.length) errors.push('boot-bundle.json out of sync with materials.imported.json');
}

const mergedPlants = mergePlants(pve, { plants: [...pe.plants, ...pr.plants] });
Object.assign(eng.entries, mergedPlants.engineeringEntries);
const mergedMats = mergeMaterials(matsV.materials, matsI);
const groundMats = filterGroundPavingMaterials(mergedMats.materials);

// 3. 校验主地面铺装选材墙：零重名、零“收边与细部”错标、八大标准分类全匹配
if (groundMats.length !== 35) {
  errors.push(`expected 35 unique pure ground paving materials, got ${groundMats.length}`);
}
const allowedGroundCats = new Set(matsV.materials.filter(m => m.category !== '金属与收边').map(m => m.category));
const seenGroundNames = new Set();
const sesameBlackGround = [];
for (const gm of groundMats) {
  if (seenGroundNames.has(gm.name)) errors.push(`duplicate ground material name: ${gm.name}`);
  seenGroundNames.add(gm.name);
  if (gm.category === '收边与细部') errors.push(`ground material ${gm.id} (${gm.name}) must NOT have category 收边与细部`);
  if (!allowedGroundCats.has(gm.category)) errors.push(`ground material ${gm.id} (${gm.name}) has orphan category ${gm.category}`);
  if (gm.name.includes('芝麻黑') && !gm.name.includes('汀步')) sesameBlackGround.push(gm.id);
}
if (sesameBlackGround.length !== 1) {
  errors.push(`expected exactly 1 main 芝麻黑 granite slab in ground paving wall, got ${sesameBlackGround.join(', ')}`);
}
if (HARDSCAPE_DETAILS.length !== 9) {
  errors.push(`expected 9 hardscape detail addon items (including LED backlit onyx), got ${HARDSCAPE_DETAILS.length}`);
}
for (const det of HARDSCAPE_DETAILS) {
  const dp = path.join(root, 'public/assets', det.img || '');
  if (!det.img || !fs.existsSync(dp)) errors.push(`detail ${det.id}: missing photo ${det.img}`);
}

if (pve.plants.length < 100) errors.push(`verified plants expected >= 100, got ${pve.plants.length}`);
if (feats.features.length < 20) errors.push(`features expected >= 20 (with lights & ponds), got ${feats.features.length}`);

// 4. 校验风格封面与花境全景均为本地 .jpg 实景照片
for (const s of styles.styles) {
  const cp = (s.coverImage || '').replace(/^\.\//, '');
  if (!cp.endsWith('.jpg') || !fs.existsSync(path.join(root, cp))) {
    errors.push(`style ${s.id}: missing real .jpg cover ${cp}`);
  }
}
if (!fs.existsSync(path.join(root, 'public/assets/layers/flower-border-real.jpg'))) {
  errors.push('missing flower-border-real.jpg');
}

// 5. 校验全部 578 种植物均为本地 .jpg 实景图且具备三档闭合定额
for (const p of mergedPlants.plants) {
  const ip = imagePath(p);
  if (!ip || !ip.endsWith('.jpg')) {
    errors.push(`plant ${p.id} (${p.name}): expected real .jpg photo, got ${ip}`);
  } else {
    const disk = path.join(root, ip.replace(/^\.\//, ''));
    if (!fs.existsSync(disk)) errors.push(`plant ${p.id}: local photo missing on disk: ${ip}`);
  }
  const e = eng.entries[p.id];
  if (!e) { errors.push(`plant ${p.id}: missing engineering entry`); continue; }
  for (const tier of ['eco', 'std', 'premium']) {
    const sInfo = plantSpecInfo(e, tier);
    const qb = plantQuotaBreakdown(e, 1, tier);
    if (!sInfo.spec) errors.push(`plant ${p.id} [${tier}]: empty spec`);
    if (qb.total <= 0 || !qb.closed) errors.push(`plant ${p.id} [${tier}]: invalid quota`);
  }
}

// 6. 校验全部 107 项材料均为本地 .jpg 实景图且具备四项闭合施工定额
for (const m of mergedMats.materials) {
  const mp = materialImagePath(m);
  if (!mp || !mp.endsWith('.jpg') || !fs.existsSync(path.join(root, mp.replace(/^\.\//, '')))) {
    errors.push(`material ${m.id}: missing local real .jpg photo ${mp}`);
  }
  for (const tier of ['eco', 'std', 'premium']) {
    const qb = materialQuotaBreakdown(m, 1, tier);
    if (qb.total <= 0 || !qb.closed) errors.push(`material ${m.id} [${tier}]: 4-part quota invalid`);
    for (const part of ['surface', 'bedding', 'structuralBase', 'laborMachine']) {
      if (!(qb.rows[part] > 0)) errors.push(`material ${m.id} [${tier}]: ${part} <= 0`);
    }
  }
}

// 7. 校验全部 21 项构筑物、水系水池、置石与各风格庭院灯均为本地 .jpg 实景图
for (const f of feats.features) {
  const fp = path.join(root, 'public/assets', f.localImage || '');
  if (!f.localImage || !f.localImage.endsWith('.jpg') || !fs.existsSync(fp)) {
    errors.push(`feature ${f.id}: missing local real .jpg photo ${f.localImage}`);
  }
  if (!(f.price > 0)) errors.push(`feature ${f.id}: price <= 0`);
}
const lightCount = feats.features.filter(f => f.category === '庭院灯具').length;
if (lightCount < 6) errors.push(`expected >= 6 styles of garden lights, got ${lightCount}`);

if (errors.length) {
  console.error(errors.slice(0, 40).join('\n'));
  process.exit(1);
}
console.log(`Offline real-photo, SEO, dedup & quota audit passed: ${mergedPlants.plants.length} plants (.jpg), ${groundMats.length} pure ground pavings + ${HARDSCAPE_DETAILS.length} detail nodes, ${feats.features.length} features (${lightCount} lights), eager skyline verified, 0 initial ¥0, 0 third-party links.`);
