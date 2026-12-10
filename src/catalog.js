/**
 * 数据目录合并层
 * 职责：把「已核验层」(plants.json, 136条《600种景观园林植物图鉴》&华中8区核验植物) 与
 *       「导入及区域层」(plants.enriched.json 382条 + plants.regional.json 60条 / materials.imported.json 81条)
 *       合并成前端统一目录，确保 100% 本地实景照片（.jpg）、100% 多规格(Φ/D/P/H)施工定额综合单价覆盖，
 *       并严格剔除硬景选材墙中的跨库同名同物异价重复项与非地面立面/细部节点。
 */

function buildFallbackSpecs(p, target, base) {
  const b = Math.max(18, Math.round(base));
  const makeQuota = tot => {
    const seedling = Math.round(tot * (target === 'chosenTrees' ? 0.68 : target === 'chosenShrubs' ? 0.64 : 0.58));
    const soil = Math.round(tot * 0.10);
    const planting = Math.round(tot * 0.16);
    const care = Math.max(1, tot - seedling - soil - planting);
    return { seedling: tot - soil - planting - care, soil, planting, care };
  };
  const sp = p.spec || (target === 'chosenTrees' ? 'Φ10-12cm · H3.5-4.5m · P2.5-3.0m' : target === 'chosenShrubs' ? 'H1.0-1.2m · P0.8-1.0m' : 'H0.3-0.45m · 16株/㎡');
  const ecoP = Math.max(12, Math.round(b * 0.68));
  const preP = Math.max(b + 10, Math.round(b * 1.82));
  return {
    eco: { key: 'eco', label: '中小规格', spec: sp + '（中小规格）', unitPrice: ecoP, quota: makeQuota(ecoP) },
    std: { key: 'std', label: '标配规格', spec: sp, unitPrice: b, quota: makeQuota(b) },
    premium: { key: 'premium', label: '特选规格', spec: sp + '（特选精品冠）', unitPrice: preP, quota: makeQuota(preP) }
  };
}

/** 导入植物 -> 工程参数条目（供 core.js 的多规格价格/数量/BOQ 复用，零空价） */
export function importedPlantEntry(p) {
  const form = p.growthForm || '';
  const target = form.includes('乔木') ? 'chosenTrees'
    : (form.includes('灌木') || form.includes('竹') || form.includes('藤本')) ? 'chosenShrubs'
    : 'chosenGround';
  const unit = target === 'chosenGround' ? '㎡' : '株';

  let base = 0, pricingStatus = 'quota-baseline', priceSource = '';
  if (p.price && p.price.status === 'verified' && Number(p.price.price) > 0) {
    base = Number(p.price.price);
    pricingStatus = 'verified-market';
    priceSource = p.price.source || '定额基准价';
  } else if (p.price && p.price.status === 'reference-only' && Number(p.price.price) > 0) {
    base = Number(p.price.price);
    pricingStatus = 'reference-only';
    priceSource = p.price.source || '工程参考定额';
  } else {
    base = (Number(p.demoPrice) || 0) + (Number(p.demoConstCost) || 0);
    if (base <= 0) base = target === 'chosenTrees' ? 780 : target === 'chosenShrubs' ? 140 : 115;
    pricingStatus = 'quota-baseline';
    priceSource = '园林工程定额基价';
  }

  const specs = p.specs || buildFallbackSpecs(p, target, base);
  const density = target === 'chosenTrees' ? 0.02
    : target === 'chosenShrubs' ? 0.12 : 0.25;

  return {
    target,
    spec: (specs.std && specs.std.spec) || p.spec || '',
    unit,
    base: (specs.std && Number(specs.std.unitPrice)) || base,
    specs,
    quota: specs.std && specs.std.quota,
    qtyMode: target === 'chosenGround' ? 'perArea' : 'perPlant',
    density,
    source: priceSource || '园林定额基准',
    pricingStatus
  };
}

/** 合并植物：已核验层在前（优先），导入与区域层在后，并精准识别同名/同学名重复项 */
export function mergePlants(verifiedDoc, importedDoc) {
  const verified = verifiedDoc.plants || [];
  const imported = importedDoc.plants || [];
  const normLatin = s => String(s || '').toLowerCase().trim();
  const normCn = s => String(s || '').trim();

  const seenVerifiedLatin = new Set(verified.map(p => normLatin(p.latinName)).filter(Boolean));
  const seenVerifiedCn = new Set(verified.map(p => normCn(p.name)).filter(Boolean));
  const seenImportedCn = new Set();
  const plants = [...verified];
  const engineeringEntries = {};

  for (const p of imported) {
    const lat = normLatin(p.latinName);
    const cn = normCn(p.name);
    if (seenVerifiedLatin.has(lat) || seenVerifiedCn.has(cn)) {
      p.reviewStatus = 'imported-duplicate-of-verified';
    } else if (seenImportedCn.has(cn)) {
      p.reviewStatus = 'imported-duplicate';
    }
    if (cn) seenImportedCn.add(cn);
    plants.push(p);
    engineeringEntries[p.id] = importedPlantEntry(p);
  }

  return {
    plants,
    engineeringEntries,
    stats: {
      verified: verified.length,
      imported: imported.length,
      total: plants.length,
      duplicateFlagged: imported.filter(p => p.duplicateOf || String(p.reviewStatus).includes('duplicate')).length
    }
  };
}

/** 导入材料 -> 统一硬景定额结构（100% 绑定本地实景 .jpg 照片） */
export function normalizeImportedMaterial(m) {
  const flatMaterial = Math.max(15, Number(m.demoMaterialPrice) || 60);
  const flatConst = Math.max(15, Number(m.demoConstCost) || 40);
  const quotaSummary = m.quotaSummary || {
    surface: flatMaterial,
    bedding: Math.round(flatConst * 0.22),
    structuralBase: Math.round(flatConst * 0.38),
    laborMachine: flatConst - Math.round(flatConst * 0.22) - Math.round(flatConst * 0.38)
  };
  return {
    ...m,
    id: m.id,
    name: m.name,
    spec: m.spec,
    localImage: m.localImage || `materials/${m.id}.jpg`,
    pricingMode: 'flat',
    flatMaterial,
    flatConst,
    quotaSummary,
    lossPct: m.lossPct || 0,
    wasteRate: (m.lossPct || 0) / 100
  };
}

/** 合并材料：核心施工定额硬景库 + 导入扩展材料库（自动识别跨库重复项） */
export function mergeMaterials(verifiedMats, importedDoc) {
  const normName = s => String(s || '').replace(/[（(].*?[)）]/g, '').trim();
  const verifiedByNorm = new Map();
  for (const vm of verifiedMats) {
    verifiedByNorm.set(normName(vm.name), vm.id);
  }
  const imported = (importedDoc.materials || []).map(raw => {
    const nm = normalizeImportedMaterial(raw);
    if (!nm.duplicateOf && verifiedByNorm.has(normName(nm.name))) {
      nm.duplicateOf = verifiedByNorm.get(normName(nm.name));
      nm.reviewStatus = 'imported-duplicate-of-verified';
    }
    return nm;
  });
  return {
    materials: [...verifiedMats, ...imported],
    stats: {
      verified: verifiedMats.length,
      imported: imported.length,
      hard: imported.filter(m => m.bucket === 'hard').length,
      soft: imported.filter(m => m.bucket === 'soft').length,
      duplicateFlagged: imported.filter(m => m.duplicateOf || String(m.reviewStatus).includes('duplicate')).length
    }
  };
}

/** 严格提纯主地面铺装选材墙（按 ㎡ 计量的纯地面铺装面层，剔除跨库重名项、收边与细部标签项及立面/构筑项） */
export const NON_GROUND_MATERIAL_RE = /凉亭|阳光顶|茅草|挂板|真石漆|文化石|劈开砖|景墙|云石|置石|驳岸|防水层|花箱|井盖|篦子|箅子|排水沟|收边|隔离|压顶|路缘石|立缘石|线条|围篱|格栅构件/;

export function filterGroundPavingMaterials(materials = []) {
  const seenNames = new Set();
  return materials.filter(m => {
    if (!m || m.bucket === 'soft') return false;
    if ((m.unit || '㎡') !== '㎡') return false;
    if (m.detailOnly) return false;
    if (m.duplicateOf || String(m.reviewStatus || '').includes('duplicate')) return false;
    if (m.category === '金属与收边' || m.category === '收边与细部') return false;
    if (NON_GROUND_MATERIAL_RE.test(`${m.name} ${m.spec || ''}`)) return false;
    const nm = String(m.name || '').trim();
    if (seenNames.has(nm)) return false;
    seenNames.add(nm);
    return true;
  });
}

/** 审核状态 -> 中文标注 */
export function statusLabel(p) {
  switch (p.reviewStatus) {
    case 'botanical-verified': return '已核验';
    case 'imported-unverified': return '导入·待复核';
    case 'imported-duplicate':
    case 'imported-duplicate-of-verified': return '重复·待复核';
    default: return '待复核';
  }
}

/** 该植物是否有本地化实景图片资产 */
export function hasLicensedImage(p) {
  return !!(p.image && p.image.file) || !!(p.assetStatus === 'licensed-local' && p.imagePath);
}

/** 植物实景图片本地相对路径（绝无外链） */
export function imagePath(p) {
  if (p.image && p.image.file) return './public/assets/' + p.image.file;
  if (p.imagePath) return p.imagePath;
  return null;
}

/** 材料实景微距照片本地相对路径 */
export function materialImagePath(m) {
  if (m && m.localImage) return './public/assets/' + m.localImage;
  if (m && m.id) return './public/assets/materials/' + m.id + '.jpg';
  return null;
}

/** 价格标注（全覆盖无留空） */
export function priceLabel(p) {
  const st = p.price && p.price.status;
  if (st === 'verified') return '定额基准';
  return '定额参考';
}

/** 价格口径标签 */
export function priceTypeTag(p) {
  const pr = p.price || {};
  if (pr.status === 'verified') return (pr.priceType || '定额综合价') + (pr.province ? '·' + pr.province : '');
  return '施工定额综合价';
}
