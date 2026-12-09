/**
 * 离线零外链、100% 实景照片（零卡通 SVG）与施工级综合单价全覆盖强校验脚本
 */
import fs from 'node:fs';
import path from 'node:path';
import { mergePlants, mergeMaterials, imagePath, materialImagePath } from '../src/catalog.js';
import { plantSpecInfo, plantQuotaBreakdown, materialQuotaBreakdown } from '../src/core.js';

const root = process.cwd();
const errors = [];

const codeFiles = ['index.html', 'styles.css', 'app.js', 'src/core.js', 'src/catalog.js'];
for (const rel of codeFiles) {
  const txt = fs.readFileSync(path.join(root, rel), 'utf8');
  const cleaned = txt.replace(/http:\/\/www\.w3\.org\/2000\/svg/g, '');
  const matches = cleaned.match(/https?:\/\/[^\s"'<>`)]+/g);
  if (matches && matches.length) {
    errors.push(`${rel}: contains external URL(s): ${matches.slice(0, 3).join(', ')}`);
  }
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

const mergedPlants = mergePlants(pve, { plants: [...pe.plants, ...pr.plants] });
Object.assign(eng.entries, mergedPlants.engineeringEntries);
const mergedMats = mergeMaterials(matsV.materials, matsI);

if (pve.plants.length < 100) errors.push(`verified plants expected >= 100, got ${pve.plants.length}`);
if (feats.features.length < 20) errors.push(`features expected >= 20 (with lights & ponds), got ${feats.features.length}`);

// 校验风格封面与花境全景均为本地 .jpg 实景照片
for (const s of styles.styles) {
  const cp = (s.coverImage || '').replace(/^\.\//, '');
  if (!cp.endsWith('.jpg') || !fs.existsSync(path.join(root, cp))) {
    errors.push(`style ${s.id}: missing real .jpg cover ${cp}`);
  }
}
if (!fs.existsSync(path.join(root, 'public/assets/layers/flower-border-real.jpg'))) {
  errors.push('missing flower-border-real.jpg');
}

// 校验全部 578 种植物均为本地 .jpg 实景图（零 .svg 卡通图）且具备三档定额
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

// 校验全部 107 项材料均为本地 .jpg 实景图且具备四项闭合施工定额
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

// 校验全部 21 项构筑物、水系水池、置石与各风格庭院灯均为本地 .jpg 实景图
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
console.log(`Offline real-photo & quota audit passed: ${mergedPlants.plants.length} plant photos (.jpg), ${mergedMats.materials.length} material photos (.jpg), ${feats.features.length} feature/water/light photos (${lightCount} lighting styles, .jpg), 0 SVG cartoons, 0 external links.`);
