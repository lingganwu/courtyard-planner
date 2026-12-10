/**
 * 生成前端首屏极速启动单包 src/data/boot-bundle.json
 * 目的：将原本首屏需串/并发发起的 8 次 JSON 请求（2.8MB 原始体积，冷缓存回源耗时约 8~9 秒）
 * 聚合精简为 1 个零缩进、仅保留前端运行时所需字段的紧凑单包，配合 <link rel="preload"> 实现亚秒级首屏就绪。
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const root = process.cwd();
const readJson = rel => JSON.parse(fs.readFileSync(path.join(root, 'src/data', rel), 'utf8'));

function slimPlant(p) {
  const out = {
    id: p.id,
    name: p.name,
    latinName: p.latinName,
    family: p.family,
    genus: p.genus,
    growthForm: p.growthForm,
    categories: p.categories,
    ornamentalFeatures: p.ornamentalFeatures,
    phenology: p.phenology,
    sourceDistribution: p.sourceDistribution,
    reviewStatus: p.reviewStatus,
    pricingStatus: p.pricingStatus,
    assetStatus: p.assetStatus
  };
  if (p.aliases && p.aliases.length) out.aliases = p.aliases;
  if (p.traits && p.traits.length) out.traits = p.traits;
  if (p.habitType) out.habitType = p.habitType;
  if (p.borderLayer) out.borderLayer = p.borderLayer;
  if (p.imagePath) out.imagePath = p.imagePath;
  if (p.image && p.image.file) out.image = { file: p.image.file };
  if (p.spec) out.spec = p.spec;
  if (p.specs) out.specs = p.specs;
  if (p.price) {
    out.price = {
      status: p.price.status,
      price: p.price.price,
      priceType: p.price.priceType,
      province: p.price.province,
      source: p.price.source
    };
  }
  if (p.demoPrice !== undefined) out.demoPrice = p.demoPrice;
  if (p.demoConstCost !== undefined) out.demoConstCost = p.demoConstCost;
  if (p.zone8Note) out.zone8Note = p.zone8Note;
  if (p.careNotes) out.careNotes = p.careNotes;
  if (p.duplicateOf) out.duplicateOf = p.duplicateOf;
  return out;
}

const plantsDoc = readJson('plants.verified.enriched.json');
const eng = readJson('engineering.json');
const matDoc = readJson('materials.json');
const featDoc = readJson('features.json');
const plantsEnriched = readJson('plants.enriched.json');
const matsImp = readJson('materials.imported.json');
const plantsRegional = readJson('plants.regional.json');
const stylesDoc = readJson('styles.json');

const bundle = {
  plantsDoc: { plants: (plantsDoc.plants || []).map(slimPlant) },
  eng,
  matDoc,
  featDoc,
  plantsEnriched: { builtAt: plantsEnriched.builtAt, plants: (plantsEnriched.plants || []).map(slimPlant) },
  matsImp,
  plantsRegional: { plants: (plantsRegional.plants || []).map(slimPlant) },
  stylesDoc
};

const outPath = path.join(root, 'src/data/boot-bundle.json');
const rawStr = JSON.stringify(bundle);
fs.writeFileSync(outPath, rawStr, 'utf8');
const gzSize = zlib.gzipSync(Buffer.from(rawStr, 'utf8')).length;
console.log(`Built boot-bundle.json: ${(rawStr.length / 1024).toFixed(1)} KB raw, ${(gzSize / 1024).toFixed(1)} KB gzipped.`);
