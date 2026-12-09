/**
 * 本地静态矢量图库构建脚本
 * 将植物形态、花境五层立面剖面、硬景材质贴图及景观小品全部生成为工程本地静态 SVG 文件，
 * 并计算 SHA256 哈希全量写入 src/data/assets.json，确保离线/内网环境下零外链完整渲染。
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {
  plantHabitSvg,
  flowerBorderLayerSvg,
  materialTextureSvg,
  featureIllustrationSvg
} from '../src/illustrations.js';

const root = process.cwd();
const ensureDir = p => fs.mkdirSync(p, { recursive: true });

ensureDir(path.join(root, 'public/assets/plants'));
ensureDir(path.join(root, 'public/assets/materials'));
ensureDir(path.join(root, 'public/assets/features'));
ensureDir(path.join(root, 'public/assets/layers'));

const pve = JSON.parse(fs.readFileSync(path.join(root, 'src/data/plants.verified.enriched.json'), 'utf8'));
const matsV = JSON.parse(fs.readFileSync(path.join(root, 'src/data/materials.json'), 'utf8'));
const matsI = JSON.parse(fs.readFileSync(path.join(root, 'src/data/materials.imported.json'), 'utf8'));
const feats = JSON.parse(fs.readFileSync(path.join(root, 'src/data/features.json'), 'utf8'));
const eng = JSON.parse(fs.readFileSync(path.join(root, 'src/data/engineering.json'), 'utf8'));

const manifestAssets = [];

function writeAsset(relFromPublicAssets, entityId, entityName, imageType, rawSvg) {
  // 注入唯一实体元数据注释与标题，保证每张本地静态矢量资产语义明确、哈希唯一
  const stamped = rawSvg.replace(
    '</svg>',
    `  <metadata data-entity-id="${entityId}">${entityName}</metadata>\n</svg>\n`
  );
  const localPath = 'public/assets/' + relFromPublicAssets;
  const fullPath = path.join(root, localPath);
  fs.writeFileSync(fullPath, stamped, 'utf8');
  const sha256 = crypto.createHash('sha256').update(Buffer.from(stamped, 'utf8')).digest('hex');
  manifestAssets.push({
    id: 'asset-' + entityId,
    entityId,
    entityName,
    localPath,
    source: '灵感屋工程内置矢量插画引擎 (src/illustrations.js)',
    license: 'CC0-1.0 / Built-in Original Engineering Vector',
    imageType,
    reviewStatus: 'approved',
    sha256
  });
  return sha256;
}

// 1. 生成新增已核验植物的本地静态形态 SVG（已有本地实拍 .jpg 的保留实拍并同步提供运行时矢量切换）
let plantSvgCount = 0;
for (const p of pve.plants) {
  const imgFile = p.image && p.image.file;
  if (imgFile && imgFile.endsWith('.svg')) {
    const svg = plantHabitSvg(p, { showLabel: true });
    const sha = writeAsset(imgFile, p.id, p.name, 'plant-habit-vector', svg);
    p.image.sha256 = sha;
    plantSvgCount++;
  }
}
fs.writeFileSync(path.join(root, 'src/data/plants.verified.enriched.json'), JSON.stringify(pve, null, 2) + '\n', 'utf8');

// 2. 生成全部硬景与导入材料的本地静态材质肌理 SVG
let matSvgCount = 0;
for (const m of [...matsV.materials, ...matsI.materials]) {
  const rel = `materials/${m.id}.svg`;
  const svg = materialTextureSvg(m);
  writeAsset(rel, m.id, m.name, 'hardscape-material-texture', svg);
  matSvgCount++;
}

// 3. 生成全部景观小品与水系的本地静态矢量图
let featSvgCount = 0;
for (const f of feats.features) {
  const rel = `features/${f.id}.svg`;
  const svg = featureIllustrationSvg(f);
  writeAsset(rel, f.id, f.name, 'courtyard-feature-vector', svg);
  featSvgCount++;
}

// 4. 生成花境五层立面分层标准剖面静态 SVG
const plantsById = Object.fromEntries(pve.plants.map(p => [p.id, p]));
const demoChosen = {
  chosenTrees: ['podocarpus-macrophyllus-styled', 'acer-palmatum-dissectum', 'triadica-sebifera'],
  chosenShrubs: ['viburnum-macrocephalum', 'pittosporum-tobira', 'ilex-cornuta-fortunei'],
  chosenGround: ['salvia-nemorosa', 'echinacea-purpurea', 'heuchera-micrantha', 'cynodon-dactylon-greens']
};
const layerSvg = flowerBorderLayerSvg(demoChosen, plantsById, eng.entries);
writeAsset('layers/flower-border-5layers.svg', 'flower-border-5layers', '华中8区庭院植物与花境五层立面剖面图', 'flower-border-elevation', layerSvg);

// 5. 写入 src/data/assets.json
fs.writeFileSync(
  path.join(root, 'src/data/assets.json'),
  JSON.stringify({ schemaVersion: 2, builtAt: '2026-12-09', assets: manifestAssets }, null, 2) + '\n',
  'utf8'
);

console.log(`Generated local static SVGs: ${plantSvgCount} plant habits, ${matSvgCount} material textures, ${featSvgCount} features, 1 flower-border elevation. Total registered approved assets: ${manifestAssets.length}.`);
