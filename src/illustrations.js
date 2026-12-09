/**
 * 庭院设计百宝箱 · 内置园林植物形态、花境分层及硬景材质矢量插画引擎
 * 纯函数无外部依赖（零网络请求、离线/内网直出 SVG），浏览器与 Node 构建脚本共用。
 */

function hashCode(str = '') {
  let h = 2166136261;
  const s = String(str);
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function escXml(s = '') {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** 根据植物学分类、名称和观赏特征推断植物形态原型（18类标准园林立面冠形） */
export function inferPlantArchetype(plant = {}) {
  if (plant.habitType) return plant.habitType;
  const name = (plant.name || '') + ' ' + (plant.latinName || '');
  const cats = (plant.categories || []).join(' ');
  const form = plant.growthForm || '';

  if (/造型|罗汉松|黑松|迎客松|五针松|盆景/.test(name)) return 'bonsai-cloud';
  if (/羽毛枫|dissectum|垂枝|垂柳/.test(name)) return 'weeping-maple';
  if (/鸡爪槭|红枫|元宝枫|五角枫|枫|槭|山茱萸|黄栌/.test(name)) return 'layered-maple';
  if (/银杏|娜塔栎|水杉|池杉|鹅掌楸/.test(name)) return 'ginkgo-pyramid';
  if (/白皮松|雪松|华山松|油松|云杉|桧柏|侧柏|圆柏/.test(name)) return 'conifer-spire';
  if (/竹/.test(name) || /竹/.test(form) || /竹/.test(cats)) return 'bamboo-clump';
  if (/藤|凌霄|络石|风车茉莉|铁线莲|木香|爬山虎|使君子|炮仗花|常春藤/.test(name) || /藤本/.test(form) || /藤本/.test(cats)) return 'climbing-vine';
  if (/睡莲|荷花|碗莲|菖蒲|梭鱼草|千屈菜|再力花|水葱|芦苇|水生/.test(name) || /水生/.test(form) || /水生/.test(cats)) {
    if (/石菖蒲|金钱菖蒲/.test(name) && !/水生/.test(cats)) return 'ornamental-grass';
    return 'aquatic-lotus';
  }
  if (/球|黄杨|海桐|石楠|女贞球|构骨|龟甲冬青|檵木球|茶梅球/.test(name) || (/球类/.test(cats) && !/绣球|丁香|南天竹/.test(name))) {
    return 'clipped-ball';
  }
  if (/芒|狼尾草|粉黛|蒲苇|羊茅|画眉草|苔草|玉带草|观赏草/.test(name) || /观赏草/.test(form) || /观赏草/.test(cats)) {
    return 'ornamental-grass';
  }
  if (/果岭草|结缕草|马尼拉|草坪|白三叶|苔藓|白发藓|砂藓|玉龙草|矮麦冬|佛甲草|垂盆草|铺地/.test(name) || /草坪|苔藓/.test(cats)) {
    return 'turf-moss';
  }
  if (/玉簪|矾根|大吴风草|蕨|贯众|一叶兰|八角金盘/.test(name) || /蕨/.test(form) || /阴生/.test(cats)) {
    return 'foliage-hosta';
  }
  if (/鼠尾草|马鞭草|落新妇|毛地黄|飞燕草|鲁冰花|火炬花|穗花/.test(name)) {
    return 'spike-perennial';
  }
  if (form.includes('乔木')) {
    if (/海棠|樱|玉兰|梅|紫薇|桃|杏|李|合欢|紫荆|石榴/.test(name) || /观花乔木/.test(cats)) return 'flowering-tree';
    if (/常绿|广玉兰|香樟|樟|桂|木犀|女贞|枇杷|杨梅|香橼|柚|楠|榕|葵|枣/.test(name) || /常绿乔木/.test(cats)) return 'evergreen-canopy';
    return 'broadleaf-canopy';
  }
  if (form.includes('灌木')) {
    return 'flowering-shrub';
  }
  return 'mound-perennial';
}

/** 推断植物配色（叶片主色、暗部色、花果/彩叶点缀色、树干色） */
export function inferPlantPalette(plant = {}, archetype = 'broadleaf-canopy') {
  const name = (plant.name || '') + ' ' + (plant.latinName || '');
  const feats = (plant.ornamentalFeatures || []).join(' ');
  let leaf = '#3d7a52', leafDark = '#265338', leafLight = '#6aa87b', accent = '', trunk = '#6b5344';

  if (/红枫|羽毛枫|紫叶|红叶|红花檵木|红背桂|焦糖|矾根/.test(name)) {
    leaf = '#9e3b33'; leafDark = '#6e231e'; leafLight = '#c45b4e'; accent = '#e07a5f';
  } else if (/银杏|金桂|金森|金叶|黄金|黄栌|无患子/.test(name)) {
    leaf = '#5e8c49'; leafDark = '#3f6330'; leafLight = '#b8a938'; accent = '#e2b93b';
  } else if (/鸡爪槭|乌桕|元宝枫|娜塔栎|火焰南天竹/.test(name)) {
    leaf = '#4a8051'; leafDark = '#2f5936'; leafLight = '#c85a3a'; accent = '#d9653b';
  } else if (/蓝羊茅|蓝叶/.test(name)) {
    leaf = '#5e878c'; leafDark = '#3f6166'; leafLight = '#89b0b5';
  } else if (/粉黛/.test(name)) {
    leaf = '#587d5c'; leafDark = '#3c5940'; leafLight = '#d98ca3'; accent = '#e49ab0';
  } else if (/罗汉松|黑松|白皮松|雪松|构骨|海桐|龟甲冬青|香樟|广玉兰/.test(name)) {
    leaf = '#2a5d43'; leafDark = '#1b402d'; leafLight = '#488262';
    if (/白皮松/.test(name)) trunk = '#cfc9be';
  }

  if (!accent) {
    if (/紫|丁香|鼠尾草|马鞭草|紫藤|鸢尾|百子莲|梭鱼草|铁线莲|紫荆|紫珠/.test(name)) accent = '#8b5fbf';
    else if (/樱|海棠|粉|梅|桃|月季|蔷薇|牡丹|芍药|松果菊|芝樱|福禄考|荷花|睡莲|木芙蓉|茶梅|杜鹃/.test(name)) accent = '#d96b8a';
    else if (/迎春|连翘|蜡梅|金丝桃|金鸡菊|黑心菊|萱草|黄菖蒲|桂/.test(name)) accent = '#e6b43c';
    else if (/绣球|玉兰|栀子|大滨菊|喷雪花|茉莉|白/.test(name)) accent = '#f5f6f2';
    else if (/石榴|南天竹|柿|杨梅|山茱萸|火/.test(name) || feats.includes('观果')) accent = '#d64933';
  }
  return { leaf, leafDark, leafLight, accent, trunk };
}

/** 推断花境五层归属 */
export function inferBorderLayer(plant = {}) {
  if (plant.borderLayer) return plant.borderLayer;
  const arch = inferPlantArchetype(plant);
  const cats = (plant.categories || []).join(' ');
  const form = plant.growthForm || '';
  if (['bonsai-cloud', 'weeping-maple', 'layered-maple', 'ginkgo-pyramid', 'broadleaf-canopy', 'evergreen-canopy', 'conifer-spire', 'flowering-tree'].includes(arch) || form.includes('乔木')) {
    return 'L5-上木骨干层';
  }
  if (['bamboo-clump', 'climbing-vine'].includes(arch) || /木绣球|紫薇|蜡梅|紫丁香|连翘|紫荆|蒲苇/.test(plant.name || '')) {
    return 'L4-背景骨架层';
  }
  if (['clipped-ball', 'flowering-shrub', 'spike-perennial', 'ornamental-grass'].includes(arch)) {
    if (/蓝羊茅|矮|龟甲冬青|火焰南天竹/.test(plant.name || '')) return 'L2-前景镶边层';
    return 'L3-花境中景层';
  }
  if (arch === 'turf-moss' || arch === 'aquatic-lotus' || /草坪|苔藓|水生/.test(cats)) {
    return 'L1-地被与水生层';
  }
  return 'L2-前景镶边层';
}

/**
 * 生成单株植物形态矢量插画 SVG（立面冠形 + 标高刻度 + 学名角标）
 */
export function plantHabitSvg(plant = {}, opts = {}) {
  const arch = inferPlantArchetype(plant);
  const pal = inferPlantPalette(plant, arch);
  const h = hashCode(plant.id || plant.name || 'plant');
  const dx = ((h % 9) - 4) * 1.5;
  const w = opts.width || 320;
  const ht = opts.height || 210;
  const showLabel = opts.showLabel !== false;
  const layerTag = inferBorderLayer(plant).split('-')[1] || '园林植物';

  let art = '';
  const dots = (cx, cy, rx, ry, count, color, r = 3.2) => {
    if (!color) return '';
    let out = '';
    for (let i = 0; i < count; i++) {
      const ang = ((i * 137.5 + (h % 60)) * Math.PI) / 180;
      const dist = 0.25 + ((i * 37 + h) % 70) / 100;
      const x = (cx + Math.cos(ang) * rx * dist).toFixed(1);
      const y = (cy + Math.sin(ang) * ry * dist).toFixed(1);
      out += `<circle cx="${x}" cy="${y}" r="${r}" fill="${color}" opacity="0.92"/>`;
    }
    return out;
  };

  switch (arch) {
    case 'bonsai-cloud':
      art = `
        <ellipse cx="160" cy="182" rx="68" ry="8" fill="#cbd5cc"/>
        <ellipse cx="122" cy="177" rx="18" ry="8" fill="#8b948c"/>
        <ellipse cx="136" cy="180" rx="12" ry="6" fill="#a2aba3"/>
        <path d="M154 180 C148 152 132 136 144 110 C154 88 182 80 172 56 M145 128 C124 118 108 116 98 112 M156 100 C184 96 202 98 214 94" stroke="${pal.trunk}" stroke-width="8" stroke-linecap="round" fill="none"/>
        <ellipse cx="96" cy="108" rx="30" ry="11" fill="${pal.leafDark}"/>
        <ellipse cx="96" cy="105" rx="27" ry="9" fill="${pal.leaf}"/>
        <ellipse cx="214" cy="92" rx="32" ry="11" fill="${pal.leafDark}"/>
        <ellipse cx="214" cy="89" rx="28" ry="9" fill="${pal.leaf}"/>
        <ellipse cx="136" cy="78" rx="30" ry="11" fill="${pal.leafDark}"/>
        <ellipse cx="136" cy="75" rx="26" ry="9" fill="${pal.leafLight}" opacity="0.85"/>
        <ellipse cx="172" cy="52" rx="38" ry="13" fill="${pal.leafDark}"/>
        <ellipse cx="172" cy="48" rx="34" ry="10" fill="${pal.leaf}"/>`;
      break;
    case 'weeping-maple':
      art = `
        <ellipse cx="160" cy="182" rx="66" ry="7" fill="#d4cdc3"/>
        <path d="M152 180 Q146 146 162 122 Q178 102 196 106 M160 128 Q134 108 114 114" stroke="${pal.trunk}" stroke-width="6" stroke-linecap="round" fill="none"/>
        <path d="M88 132 Q124 78 164 84 Q208 82 234 134 Q212 126 196 138 Q176 124 158 140 Q136 124 116 138 Z" fill="${pal.leafDark}"/>
        <path d="M94 126 Q128 74 164 80 Q204 78 228 126 Q204 118 186 128 Q162 114 140 128 Q118 118 94 126 Z" fill="${pal.leaf}"/>
        <path d="M110 112 Q144 76 184 86 Q206 96 216 116 Q182 104 156 114 Q132 104 110 112 Z" fill="${pal.leafLight}" opacity="0.78"/>`;
      break;
    case 'layered-maple':
      art = `
        <ellipse cx="160" cy="182" rx="60" ry="7" fill="#cfd8cf"/>
        <path d="M156 180 L156 126 M156 144 L124 104 M156 136 L192 98 M156 126 L158 76" stroke="${pal.trunk}" stroke-width="4.5" stroke-linecap="round" fill="none"/>
        <ellipse cx="120" cy="102" rx="38" ry="16" fill="${pal.leafDark}"/>
        <ellipse cx="194" cy="96" rx="40" ry="16" fill="${pal.leaf}"/>
        <ellipse cx="158" cy="70" rx="46" ry="20" fill="${pal.leaf}"/>
        <ellipse cx="154" cy="65" rx="36" ry="14" fill="${pal.leafLight}" opacity="0.82"/>
        ${dots(158, 84, 55, 26, 10, pal.accent, 3)}`;
      break;
    case 'ginkgo-pyramid':
      art = `
        <ellipse cx="160" cy="182" rx="54" ry="7" fill="#d0d8ce"/>
        <path d="M160 181 L160 66 M160 135 L136 114 M160 122 L186 102 M160 98 L140 82" stroke="${pal.trunk}" stroke-width="6" stroke-linecap="round"/>
        <path d="M160 32 C192 52 214 96 206 132 C198 148 122 148 114 132 C106 96 128 52 160 32 Z" fill="${pal.leaf}"/>
        <path d="M160 36 C184 54 198 92 192 124 C174 134 146 134 132 122 C128 90 142 54 160 36 Z" fill="${pal.leafLight}" opacity="0.72"/>
        ${dots(160, 92, 34, 38, 12, pal.accent, 3.2)}`;
      break;
    case 'conifer-spire':
      art = `
        <ellipse cx="160" cy="182" rx="56" ry="7" fill="#cbd4cb"/>
        <rect x="155" y="138" width="10" height="43" rx="3" fill="${pal.trunk}"/>
        <polygon points="160,28 202,78 182,78 214,116 190,116 222,152 98,152 130,116 106,116 138,78 118,78" fill="${pal.leafDark}"/>
        <polygon points="160,32 194,75 176,75 204,112 182,112 210,146 112,146 138,112 118,112 144,75 126,75" fill="${pal.leaf}"/>`;
      break;
    case 'evergreen-canopy':
    case 'broadleaf-canopy':
    case 'flowering-tree':
      art = `
        <ellipse cx="160" cy="182" rx="62" ry="7" fill="#ccd6cd"/>
        <path d="M160 181 L160 116 M160 138 L132 108 M160 132 L188 104" stroke="${pal.trunk}" stroke-width="7" stroke-linecap="round"/>
        <circle cx="${132 + dx}" cy="98" r="34" fill="${pal.leafDark}"/>
        <circle cx="${188 - dx}" cy="96" r="35" fill="${pal.leafDark}"/>
        <circle cx="160" cy="74" r="42" fill="${pal.leaf}"/>
        <circle cx="${138 + dx}" cy="94" r="29" fill="${pal.leaf}"/>
        <circle cx="${182 - dx}" cy="92" r="29" fill="${pal.leafLight}" opacity="0.68"/>
        ${dots(160, 84, 52, 36, arch === 'flowering-tree' ? 22 : 10, pal.accent, arch === 'flowering-tree' ? 4 : 3)}`;
      break;
    case 'clipped-ball':
      art = `
        <ellipse cx="160" cy="180" rx="68" ry="8" fill="#cbd5cc"/>
        <ellipse cx="160" cy="136" rx="56" ry="44" fill="${pal.leafDark}"/>
        <ellipse cx="158" cy="133" rx="52" ry="40" fill="${pal.leaf}"/>
        <ellipse cx="146" cy="120" rx="34" ry="23" fill="${pal.leafLight}" opacity="0.55"/>
        ${dots(160, 132, 42, 28, 10, pal.accent, 3)}`;
      break;
    case 'flowering-shrub':
      art = `
        <ellipse cx="160" cy="181" rx="68" ry="8" fill="#ccd5cc"/>
        <path d="M145 180 L126 136 M160 180 L160 126 M175 180 L194 138" stroke="${pal.trunk}" stroke-width="3.5" stroke-linecap="round"/>
        <circle cx="122" cy="136" r="28" fill="${pal.leafDark}"/>
        <circle cx="198" cy="138" r="27" fill="${pal.leafDark}"/>
        <circle cx="160" cy="122" r="36" fill="${pal.leaf}"/>
        <circle cx="136" cy="134" r="24" fill="${pal.leafLight}" opacity="0.55"/>
        ${dots(160, 126, 54, 28, 18, pal.accent || '#f2a7b8', 4.2)}`;
      break;
    case 'bamboo-clump':
      art = `
        <ellipse cx="160" cy="182" rx="58" ry="7" fill="#cbd5cb"/>
        ${[132, 148, 164, 180, 194].map((x, idx) => `
          <line x1="${x}" y1="180" x2="${x + (idx - 2) * 5}" y2="38" stroke="${/紫竹/.test(plant.name || '') ? '#4a3c4c' : '#5e8c49'}" stroke-width="4" stroke-linecap="round"/>
          <line x1="${x - 3}" y1="140" x2="${x + 3}" y2="140" stroke="#e4eadf" stroke-width="1.4"/>
          <line x1="${x - 3}" y1="100" x2="${x + 3}" y2="100" stroke="#e4eadf" stroke-width="1.4"/>
          <ellipse cx="${x + (idx - 2) * 8}" cy="${56 + (idx % 3) * 18}" rx="18" ry="6" transform="rotate(${(idx - 2) * 14} ${x} 64)" fill="${pal.leaf}"/>
          <ellipse cx="${x + (idx - 2) * 7}" cy="${88 + (idx % 2) * 18}" rx="16" ry="5.5" transform="rotate(${(2 - idx) * 12} ${x} 92)" fill="${pal.leafLight}"/>
        `).join('')}`;
      break;
    case 'climbing-vine':
      art = `
        <g stroke="#b7c2b8" stroke-width="2">
          <line x1="96" y1="44" x2="224" y2="44"/><line x1="96" y1="84" x2="224" y2="84"/><line x1="96" y1="124" x2="224" y2="124"/>
          <line x1="116" y1="34" x2="116" y2="180"/><line x1="160" y1="34" x2="160" y2="180"/><line x1="204" y1="34" x2="204" y2="180"/>
        </g>
        <path d="M116 180 C110 138 144 114 136 74 C132 52 176 46 204 58 M160 180 C174 142 146 106 188 76" stroke="${pal.leafDark}" stroke-width="4" fill="none"/>
        ${dots(160, 94, 52, 46, 22, pal.leaf, 7)}
        ${dots(160, 88, 48, 42, 16, pal.accent || '#f5f6f2', 4.2)}`;
      break;
    case 'spike-perennial':
      art = `
        <ellipse cx="160" cy="182" rx="64" ry="7" fill="#cfd7ce"/>
        <ellipse cx="160" cy="164" rx="52" ry="18" fill="${pal.leaf}"/>
        ${[116, 132, 146, 160, 174, 188, 204].map((x, idx) => {
          const top = 56 + Math.abs(idx - 3) * 8;
          return `<line x1="${x}" y1="172" x2="${x + (idx - 3) * 3}" y2="${top}" stroke="${pal.leafDark}" stroke-width="2.4"/>
                  <ellipse cx="${x + (idx - 3) * 3}" cy="${top + 18}" rx="5.5" ry="22" fill="${pal.accent || '#7c52b8'}"/>`;
        }).join('')}`;
      break;
    case 'foliage-hosta':
      art = `
        <ellipse cx="160" cy="182" rx="68" ry="7" fill="#cfd7ce"/>
        ${[-42, -24, -8, 10, 26, 44].map((off, idx) => `
          <ellipse cx="${160 + off}" cy="${144 + (idx % 2) * 8}" rx="22" ry="32" transform="rotate(${off * 0.8} ${160 + off} 165)" fill="${idx % 2 ? pal.leaf : pal.leafDark}" stroke="${pal.leafLight}" stroke-width="2"/>
        `).join('')}
        ${pal.accent ? dots(160, 104, 34, 18, 6, pal.accent, 3.8) : ''}`;
      break;
    case 'ornamental-grass':
      art = `
        <ellipse cx="160" cy="182" rx="62" ry="7" fill="#cfd7ce"/>
        ${[-48, -36, -24, -12, 0, 12, 24, 36, 48].map((off, i) => `
          <path d="M160 180 Q${160 + off * 0.7} 105 ${160 + off * 1.35} ${74 + (i % 3) * 10}" stroke="${i % 2 ? pal.leaf : pal.leafDark}" stroke-width="2.8" fill="none" stroke-linecap="round"/>
          <ellipse cx="${160 + off * 1.38}" cy="${66 + (i % 3) * 10}" rx="4" ry="13" transform="rotate(${off * 0.5} ${160 + off * 1.38} ${66 + (i % 3) * 10})" fill="${pal.accent || '#d7c39c'}" opacity="0.9"/>
        `).join('')}`;
      break;
    case 'turf-moss':
      art = `
        <path d="M46 164 Q108 134 166 150 Q222 164 274 142 L274 182 L46 182 Z" fill="${pal.leafDark}"/>
        <path d="M46 168 Q110 140 168 154 Q224 166 274 148 L274 182 L46 182 Z" fill="${pal.leaf}"/>
        <path d="M68 164 Q118 146 170 158 Q218 168 258 154" stroke="${pal.leafLight}" stroke-width="4" fill="none" stroke-linecap="round" opacity="0.7"/>`;
      break;
    case 'aquatic-lotus':
      art = `
        <rect x="44" y="148" width="232" height="34" rx="10" fill="#cbe3ec"/>
        <path d="M62 162 Q110 156 158 162 Q206 168 256 160" stroke="#7fb3c8" stroke-width="2" fill="none"/>
        <ellipse cx="118" cy="156" rx="28" ry="8" fill="${pal.leaf}"/>
        <ellipse cx="198" cy="160" rx="32" ry="9" fill="${pal.leafDark}"/>
        <line x1="158" y1="158" x2="158" y2="96" stroke="${pal.leafDark}" stroke-width="3.2"/>
        <ellipse cx="158" cy="96" rx="22" ry="10" fill="${pal.leaf}"/>
        <path d="M158 72 C166 84 174 92 158 98 C142 92 150 84 158 72 Z" fill="${pal.accent || '#e27396'}"/>
        <path d="M146 78 C154 86 158 94 158 98 C144 96 140 88 146 78 Z" fill="${pal.accent || '#e27396'}" opacity="0.82"/>
        <path d="M170 78 C162 86 158 94 158 98 C172 96 176 88 170 78 Z" fill="${pal.accent || '#e27396'}" opacity="0.82"/>`;
      break;
    default:
      art = `
        <ellipse cx="160" cy="182" rx="64" ry="7" fill="#cfd7ce"/>
        <ellipse cx="160" cy="148" rx="54" ry="30" fill="${pal.leafDark}"/>
        <ellipse cx="160" cy="145" rx="48" ry="26" fill="${pal.leaf}"/>
        ${dots(160, 134, 42, 20, 14, pal.accent || '#e07a9a', 4.5)}`;
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${ht}" role="img" aria-label="${escXml(plant.name || '植物形态立面图')}">
  <defs>
    <linearGradient id="bg-${h}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#f6f8f4"/>
      <stop offset="100%" stop-color="#e9efe8"/>
    </linearGradient>
  </defs>
  <rect width="${w}" height="${ht}" fill="url(#bg-${h})"/>
  <g stroke="#dce4dc" stroke-width="1" stroke-dasharray="3 3">
    <line x1="26" y1="54" x2="${w - 16}" y2="54"/>
    <line x1="26" y1="118" x2="${w - 16}" y2="118"/>
    <line x1="26" y1="182" x2="${w - 16}" y2="182" stroke-dasharray="none" stroke="#b9c6ba"/>
  </g>
  ${art}
  ${showLabel ? `<rect x="10" y="10" width="84" height="20" rx="5" fill="#1b4d38" opacity="0.88"/>
  <text x="52" y="24" text-anchor="middle" font-size="10" font-family="PingFang SC,Microsoft YaHei,sans-serif" fill="#ffffff">${escXml(layerTag)}</text>
  <text x="${w - 12}" y="23" text-anchor="end" font-size="10" font-family="PingFang SC,Microsoft YaHei,sans-serif" fill="#5e6d63">形态矢量图 · 灵感屋</text>` : ''}
</svg>`;
}

/**
 * 生成花境五层立面分层剖面动态矢量图（随当前选配植物实时联动）
 */
export function flowerBorderLayerSvg(chosen = {}, plantsById = {}, engEntries = {}) {
  const pickList = [
    ...(chosen.chosenTrees || []),
    ...(chosen.chosenShrubs || []),
    ...(chosen.chosenGround || [])
  ].map(id => plantsById[id]).filter(Boolean);

  const buckets = {
    L5: [], L4: [], L3: [], L2: [], L1: []
  };
  for (const p of pickList) {
    const code = inferBorderLayer(p).slice(0, 2);
    if (buckets[code]) buckets[code].push(p);
  }

  const names = (arr, fallback) => arr.length
    ? arr.slice(0, 3).map(p => p.name).join(' · ') + (arr.length > 3 ? ` 等${arr.length}种` : '')
    : fallback;

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 920 296" role="img" aria-label="庭院植物与花境五层立面剖面图">
  <defs>
    <linearGradient id="skyGrad" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#f7faf6"/>
      <stop offset="100%" stop-color="#eaf1ec"/>
    </linearGradient>
  </defs>
  <rect width="920" height="296" rx="14" fill="url(#skyGrad)"/>
  <!-- 标高网格线 -->
  <g stroke="#d4dfd6" stroke-width="1" stroke-dasharray="4 4" font-family="Inter,PingFang SC,sans-serif" font-size="11">
    <line x1="64" y1="38" x2="896" y2="38"/><text x="16" y="42" fill="#5d6e64" stroke="none">5.0m</text>
    <line x1="64" y1="92" x2="896" y2="92"/><text x="16" y="96" fill="#5d6e64" stroke="none">3.0m</text>
    <line x1="64" y1="148" x2="896" y2="148"/><text x="16" y="152" fill="#5d6e64" stroke="none">1.5m</text>
    <line x1="64" y1="196" x2="896" y2="196"/><text x="16" y="200" fill="#5d6e64" stroke="none">0.6m</text>
    <line x1="64" y1="240" x2="896" y2="240" stroke="#8ea395" stroke-dasharray="none" stroke-width="2"/>
    <text x="12" y="244" fill="#1f684c" font-weight="700" stroke="none">±0.00</text>
  </g>
  <!-- 种植土基层断面 -->
  <rect x="64" y="240" width="832" height="42" rx="4" fill="#d9d1c2"/>
  <text x="82" y="265" font-size="11" font-family="PingFang SC,sans-serif" fill="#5b5041">华中8区改良种植土层（深翻 400–800mm + 泥炭腐殖质20% + 底部150mm碎石盲沟防涝）</text>

  <!-- L5 上木骨干乔木层 (后排 x: 140..330) -->
  <g>
    <path d="M168 240 L168 122 M168 158 L136 122 M168 148 L202 116" stroke="#685040" stroke-width="7" stroke-linecap="round"/>
    <circle cx="136" cy="108" r="38" fill="#2d6346"/><circle cx="202" cy="106" r="36" fill="#26543b"/>
    <circle cx="168" cy="82" r="46" fill="#3b7a57"/><circle cx="158" cy="76" r="30" fill="#63a177" opacity="0.6"/>
    <!-- 造型松/红枫副冠 -->
    <path d="M278 240 C272 198 256 178 270 146 C280 124 306 118 298 96" stroke="#5e473a" stroke-width="6" fill="none" stroke-linecap="round"/>
    <ellipse cx="250" cy="154" rx="28" ry="10" fill="#234f37"/><ellipse cx="308" cy="134" rx="30" ry="10" fill="#2c6345"/>
    <ellipse cx="296" cy="94" rx="34" ry="12" fill="#9e3b33"/>
  </g>

  <!-- L4 背景骨架与大灌木层 (x: 330..500) -->
  <g>
    <line x1="362" y1="240" x2="354" y2="116" stroke="#578446" stroke-width="3.5"/><line x1="376" y1="240" x2="376" y2="108" stroke="#578446" stroke-width="3.5"/><line x1="390" y1="240" x2="398" y2="120" stroke="#578446" stroke-width="3.5"/>
    <ellipse cx="356" cy="126" rx="18" ry="7" fill="#4f8554"/><ellipse cx="394" cy="132" rx="18" ry="7" fill="#689f6b"/>
    <circle cx="446" cy="184" r="40" fill="#2c5e43"/><circle cx="446" cy="180" r="35" fill="#3e7c59"/>
    <circle cx="434" cy="168" r="7" fill="#f3f5f0"/><circle cx="458" cy="174" r="8" fill="#f3f5f0"/><circle cx="446" cy="190" r="7" fill="#f3f5f0"/>
  </g>

  <!-- L3 花境中景主调层 (x: 500..660) -->
  <g>
    <ellipse cx="542" cy="210" rx="44" ry="30" fill="#27583d"/><ellipse cx="540" cy="208" rx="40" ry="26" fill="#3a7554"/>
    ${[596, 610, 624, 638, 652].map((x, i) => `
      <line x1="${x}" y1="240" x2="${x + (i - 2) * 2}" y2="${168 + (i % 2) * 8}" stroke="#355e42" stroke-width="2.2"/>
      <ellipse cx="${x + (i - 2) * 2}" cy="${178 + (i % 2) * 6}" rx="5" ry="18" fill="${i % 2 ? '#7f58b8' : '#d96b8a'}"/>
    `).join('')}
  </g>

  <!-- L2 花境前景镶边层 (x: 665..785) -->
  <g>
    ${[-24, -10, 4, 18, 32].map((o, i) => `
      <ellipse cx="${712 + o}" cy="222" rx="15" ry="18" fill="${i % 2 ? '#9e3b33' : '#4a7f58'}" stroke="#c96d5d" stroke-width="1.2"/>
    `).join('')}
    <path d="M766 240 Q754 206 744 196 M766 240 Q766 202 766 192 M766 240 Q778 206 788 196" stroke="#5e878c" stroke-width="2.5" fill="none"/>
  </g>

  <!-- L1 地被草坪与耐候钢收边 (x: 790..892) -->
  <g>
    <rect x="792" y="226" width="5" height="18" fill="#a64b2a"/>
    <path d="M797 235 Q824 224 852 232 Q874 236 892 228 L892 240 L797 240 Z" fill="#4d8b55"/>
  </g>

  <!-- 五层信息标注卡片 -->
  <g font-family="PingFang SC,Microsoft YaHei,sans-serif">
    <rect x="82" y="14" width="154" height="38" rx="7" fill="#ffffff" stroke="#cde0d4"/>
    <text x="92" y="29" font-size="11" font-weight="700" fill="#1f684c">L5 上木骨干层 2.5–6m</text>
    <text x="92" y="44" font-size="10" fill="#5e6d64">${escXml(names(buckets.L5, '造型罗汉松 · 乌桕 · 鸡爪槭'))}</text>

    <rect x="248" y="14" width="158" height="38" rx="7" fill="#ffffff" stroke="#cde0d4"/>
    <text x="258" y="29" font-size="11" font-weight="700" fill="#1f684c">L4 背景骨架层 1.2–2.5m</text>
    <text x="258" y="44" font-size="10" fill="#5e6d64">${escXml(names(buckets.L4, '中华木绣球 · 南天竹 · 竹类'))}</text>

    <rect x="418" y="14" width="160" height="38" rx="7" fill="#ffffff" stroke="#cde0d4"/>
    <text x="428" y="29" font-size="11" font-weight="700" fill="#1f684c">L3 花境中景层 0.5–1.2m</text>
    <text x="428" y="44" font-size="10" fill="#5e6d64">${escXml(names(buckets.L3, '海桐球 · 鼠尾草 · 松果菊'))}</text>

    <rect x="590" y="14" width="152" height="38" rx="7" fill="#ffffff" stroke="#cde0d4"/>
    <text x="600" y="29" font-size="11" font-weight="700" fill="#1f684c">L2 前景镶边层 0.15–0.5m</text>
    <text x="600" y="44" font-size="10" fill="#5e6d64">${escXml(names(buckets.L2, '矾根 · 花叶玉簪 · 蓝羊茅'))}</text>

    <rect x="754" y="14" width="142" height="38" rx="7" fill="#ffffff" stroke="#cde0d4"/>
    <text x="764" y="29" font-size="11" font-weight="700" fill="#1f684c">L1 地被水生层 ≤0.2m</text>
    <text x="764" y="44" font-size="10" fill="#5e6d64">${escXml(names(buckets.L1, '果岭草 · 玉龙草 · 睡莲'))}</text>
  </g>
</svg>`;
}

/**
 * 生成硬景材质表面肌理本地矢量插画 SVG
 */
export function materialTextureSvg(mat = {}) {
  const id = mat.id || mat.name || 'mat';
  const name = (mat.name || '') + ' ' + (mat.category || '');
  const h = hashCode(id);
  let pattern = '';

  if (/芝麻黑|玄武岩|中国黑|福鼎黑/.test(name)) {
    let specks = '';
    for (let i = 0; i < 65; i++) {
      const x = (i * 47 + h) % 232 + 4;
      const y = (i * 31 + (h >> 3)) % 116 + 4;
      const c = i % 3 === 0 ? '#7a8086' : i % 2 === 0 ? '#22262a' : '#595f66';
      specks += `<circle cx="${x}" cy="${y}" r="${1 + (i % 2) * 0.7}" fill="${c}"/>`;
    }
    pattern = `<rect width="240" height="124" fill="#3a3f45"/>
      <g stroke="#2a2e33" stroke-width="1.4"><line x1="0" y1="42" x2="240" y2="42"/><line x1="0" y1="84" x2="240" y2="84"/>
      <line x1="80" y1="0" x2="80" y2="42"/><line x1="160" y1="0" x2="160" y2="42"/>
      <line x1="40" y1="42" x2="40" y2="84"/><line x1="120" y1="42" x2="120" y2="84"/><line x1="200" y1="42" x2="200" y2="84"/>
      <line x1="80" y1="84" x2="80" y2="124"/><line x1="160" y1="84" x2="160" y2="124"/></g>${specks}`;
  } else if (/芝麻灰|花岗岩|路缘石/.test(name) && !/黄金麻/.test(name)) {
    let specks = '';
    for (let i = 0; i < 70; i++) {
      const x = (i * 43 + h) % 232 + 4;
      const y = (i * 29 + (h >> 2)) % 116 + 4;
      const c = i % 3 === 0 ? '#eef1f2' : i % 2 === 0 ? '#5b6166' : '#858c91';
      specks += `<circle cx="${x}" cy="${y}" r="1.3" fill="${c}"/>`;
    }
    pattern = `<rect width="240" height="124" fill="#adb3b8"/>
      <g stroke="#868d92" stroke-width="1.4"><line x1="0" y1="42" x2="240" y2="42"/><line x1="0" y1="84" x2="240" y2="84"/>
      <line x1="90" y1="0" x2="90" y2="42"/><line x1="180" y1="0" x2="180" y2="42"/>
      <line x1="45" y1="42" x2="45" y2="84"/><line x1="135" y1="42" x2="135" y2="84"/>
      <line x1="90" y1="84" x2="90" y2="124"/><line x1="180" y1="84" x2="180" y2="124"/></g>${specks}`;
  } else if (/黄金麻|莱姆石|锈石/.test(name)) {
    let specks = '';
    for (let i = 0; i < 60; i++) {
      const x = (i * 41 + h) % 232 + 4;
      const y = (i * 37 + h) % 116 + 4;
      specks += `<circle cx="${x}" cy="${y}" r="1.4" fill="${i % 2 ? '#b38b4d' : '#f4ead2'}"/>`;
    }
    pattern = `<rect width="240" height="124" fill="#d9c39a"/>
      <g stroke="#b79f73" stroke-width="1.3"><line x1="0" y1="62" x2="240" y2="62"/><line x1="80" y1="0" x2="80" y2="62"/><line x1="160" y1="0" x2="160" y2="62"/><line x1="40" y1="62" x2="40" y2="124"/><line x1="120" y1="62" x2="120" y2="124"/><line x1="200" y1="62" x2="200" y2="124"/></g>${specks}`;
  } else if (/青石|冰裂|板岩|汀步/.test(name)) {
    pattern = `<rect width="240" height="124" fill="#6f7d82"/>
      <path d="M0 36 L68 52 L112 0 M68 52 L52 124 M68 52 L154 66 L192 0 M154 66 L138 124 M154 66 L240 48 M0 92 L58 88 M146 98 L240 104" stroke="#cfd8dc" stroke-width="2.4" fill="none"/>
      ${/汀步/.test(name) ? '<rect x="0" y="0" width="240" height="124" fill="#4f8554" opacity="0.28"/><ellipse cx="66" cy="62" rx="44" ry="28" fill="#738287" stroke="#536064" stroke-width="2"/><ellipse cx="174" cy="64" rx="46" ry="28" fill="#738287" stroke="#536064" stroke-width="2"/>' : ''}`;
  } else if (/竹|塑木|木|防腐|菠萝格|巴劳|芬兰/.test(name)) {
    const base = /重竹|竹/.test(name) ? '#8f5f34' : /塑木/.test(name) ? '#735844' : '#9c6b3f';
    const line = /重竹|竹/.test(name) ? '#5e3b1d' : '#4d392b';
    pattern = `<rect width="240" height="124" fill="${base}"/>
      ${[20, 42, 64, 86, 108].map(y => `<line x1="0" y1="${y}" x2="240" y2="${y}" stroke="${line}" stroke-width="2.2"/>
      <path d="M12 ${y - 10} Q80 ${y - 15} 150 ${y - 9} T232 ${y - 11}" stroke="#b88758" stroke-width="1" fill="none" opacity="0.55"/>`).join('')}`;
  } else if (/烧结砖|劈开砖|青砖/.test(name)) {
    const brickFill = /青砖/.test(name) ? '#636d70' : '#a84c38';
    const joint = /青砖/.test(name) ? '#bfc7c9' : '#dfd3c3';
    let bricks = '';
    for (let r = 0; r < 5; r++) {
      for (let c = 0; c < 6; c++) {
        const x = c * 44 - (r % 2) * 22;
        const y = r * 25;
        bricks += `<rect x="${x}" y="${y}" width="42" height="23" fill="${(r + c) % 2 ? brickFill : (/青砖/.test(name) ? '#566063' : '#96402e')}" stroke="${joint}" stroke-width="2"/>`;
      }
    }
    pattern = `<rect width="240" height="124" fill="${joint}"/>${bricks}`;
  } else if (/PC|石英|透水砖/.test(name)) {
    let dots = '';
    for (let i = 0; i < 55; i++) {
      dots += `<circle cx="${(i * 53 + h) % 234 + 3}" cy="${(i * 23 + h) % 118 + 3}" r="1.2" fill="${i % 2 ? '#70777d' : '#e6eaed'}"/>`;
    }
    pattern = `<rect width="240" height="124" fill="#9ea6ac"/>
      <g stroke="#dee3e6" stroke-width="2"><line x1="0" y1="41" x2="240" y2="41"/><line x1="0" y1="82" x2="240" y2="82"/>
      <line x1="80" y1="0" x2="80" y2="41"/><line x1="160" y1="0" x2="160" y2="41"/>
      <line x1="40" y1="41" x2="40" y2="82"/><line x1="120" y1="41" x2="120" y2="82"/><line x1="200" y1="41" x2="200" y2="82"/>
      <line x1="80" y1="82" x2="80" y2="124"/><line x1="160" y1="82" x2="160" y2="124"/></g>${dots}`;
  } else if (/植草/.test(name)) {
    let cells = '';
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 5; c++) {
        cells += `<rect x="${c * 48 + 4}" y="${r * 40 + 4}" width="40" height="32" rx="4" fill="#9aa2a6"/>
                  <rect x="${c * 48 + 11}" y="${r * 40 + 10}" width="26" height="20" rx="3" fill="#4f8c57"/>`;
      }
    }
    pattern = `<rect width="240" height="124" fill="#7d868a"/>${cells}`;
  } else if (/白川砂|砾|雨花石|火山岩|洗米石|透水混凝土|水磨石|松鳞/.test(name)) {
    const bg = /白川砂/.test(name) ? '#eceae2' : /火山岩|雨花石/.test(name) ? '#44484c' : /松鳞/.test(name) ? '#6e472b' : '#8a9296';
    let pebbles = '';
    if (/白川砂/.test(name)) {
      pebbles = [22, 42, 62, 82, 102].map(y => `<path d="M0 ${y} Q60 ${y - 10} 120 ${y} T240 ${y}" stroke="#cfcbb8" stroke-width="2.2" fill="none"/>`).join('');
    } else {
      for (let i = 0; i < 64; i++) {
        const c = /松鳞/.test(name) ? (i % 2 ? '#8c5b37' : '#52331c') : (i % 3 === 0 ? '#d8dce0' : i % 2 ? '#636a70' : '#aeb5ba');
        pebbles += `<ellipse cx="${(i * 49 + h) % 228 + 6}" cy="${(i * 31 + h) % 112 + 6}" rx="${3 + (i % 3)}" ry="${2 + (i % 2)}" fill="${c}"/>`;
      }
    }
    pattern = `<rect width="240" height="124" fill="${bg}"/>${pebbles}`;
  } else {
    // 耐候钢 / 不锈钢 / 其他收边金属
    const metal = /耐候钢/.test(name) ? '#a34828' : '#8c969e';
    pattern = `<rect width="240" height="124" fill="${metal}"/>
      <path d="M0 28 L240 16 M0 68 L240 54 M0 104 L240 92" stroke="#ffffff" stroke-opacity="0.16" stroke-width="8"/>`;
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 124" role="img" aria-label="${escXml(mat.name || '硬景材质图')}">
  ${pattern}
  <rect x="8" y="8" width="76" height="19" rx="4" fill="#12211b" opacity="0.76"/>
  <text x="46" y="21" text-anchor="middle" font-size="10" font-family="PingFang SC,Microsoft YaHei,sans-serif" fill="#ffffff">${escXml((mat.category || '硬景材质').slice(0, 6))}</text>
</svg>`;
}

/**
 * 生成硬景 CAD 级分层构造断面矢量图（面层 + 找平结合层 + 结构基层 + 垫层土基）
 */
export function materialSectionSvg(mat = {}, quota = null) {
  const layers = (mat.constructionLayers && mat.constructionLayers.length)
    ? mat.constructionLayers
    : (mat.buildUp || ['30mm 铺装面层', '30mm 1:3干硬性砂浆找平结合层', '100mm C20混凝土结构基层', '150mm 级配碎石垫层夯实']).map((d, i) => ({
        name: ['面层', '找平结合层', '结构基层', '碎石垫层'][i] || `构造层${i + 1}`,
        desc: d
      }));

  const heights = [28, 24, 44, 46];
  const fills = ['#6b7780', '#d6ccb8', '#b5bec2', '#98a19a'];
  let y = 26;
  const blocks = layers.slice(0, 4).map((l, idx) => {
    const h = heights[idx] || 32;
    const cy = y;
    y += h;
    const costTxt = l.cost ? ` · ¥${l.cost}` : '';
    return `<g>
      <rect x="24" y="${cy}" width="210" height="${h}" fill="${fills[idx % fills.length]}" stroke="#49565e" stroke-width="1.2"/>
      ${idx === 2 ? '<path d="M42 ' + (cy + 16) + ' l7 12 l-14 0 Z M108 ' + (cy + 20) + ' l8 12 l-15 0 Z M178 ' + (cy + 15) + ' l7 13 l-14 0 Z" fill="#7c878c" opacity="0.55"/>' : ''}
      ${idx === 3 ? '<circle cx="58" cy="' + (cy + 22) + '" r="6" fill="#6f7871"/><circle cx="116" cy="' + (cy + 26) + '" r="7" fill="#6f7871"/><circle cx="182" cy="' + (cy + 20) + '" r="6" fill="#6f7871"/>' : ''}
      <line x1="238" y1="${cy + h / 2}" x2="262" y2="${cy + h / 2}" stroke="#1f684c" stroke-width="1.2"/>
      <circle cx="262" cy="${cy + h / 2}" r="2.5" fill="#1f684c"/>
      <text x="270" y="${cy + h / 2 + 4}" font-size="11.5" font-family="PingFang SC,Microsoft YaHei,sans-serif" fill="#162b24">
        <tspan font-weight="700" fill="#1f684c">${escXml(l.name)}</tspan>：${escXml(l.desc)}${escXml(costTxt)}
      </text>
    </g>`;
  }).join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 540 204" role="img" aria-label="${escXml((mat.name || '') + '施工构造断面图')}">
  <rect width="540" height="204" rx="12" fill="#f7f9f6"/>
  <text x="24" y="17" font-size="10.5" font-weight="700" font-family="PingFang SC,sans-serif" fill="#5e6e65">CAD 施工构造标准断面 · 素土夯实压实度 ≥93%</text>
  ${blocks}
  <rect x="24" y="${y}" width="210" height="22" fill="#c7b89e" stroke="#7d6e57" stroke-width="1"/>
  <text x="129" y="${y + 15}" text-anchor="middle" font-size="10" font-family="PingFang SC,sans-serif" fill="#4e4231">原槽素土夯实（压实系数 ≥0.93）</text>
</svg>`;
}

/** 景观小品与水系本地矢量插画 */
export function featureIllustrationSvg(feat = {}) {
  const id = feat.id || '';
  let scene = '';
  if (/pergola|louver|廊架|亭/.test(id + feat.name)) {
    scene = `<rect x="44" y="34" width="152" height="10" rx="2" fill="#6b4f38"/>
      <g fill="#8c6849">${[56,76,96,116,136,156,176].map(x => `<rect x="${x}" y="28" width="8" height="6"/>`).join('')}</g>
      <rect x="58" y="44" width="10" height="64" fill="#6b4f38"/><rect x="172" y="44" width="10" height="64" fill="#6b4f38"/>
      <rect x="36" y="106" width="168" height="8" rx="2" fill="#9aa4a0"/>`;
  } else if (/wall|fence|景墙|月洞|竹篱/.test(id + feat.name)) {
    scene = `<rect x="42" y="32" width="156" height="76" rx="3" fill="#e5e8e2" stroke="#8a968e" stroke-width="2"/>
      <rect x="38" y="28" width="164" height="7" rx="2" fill="#47524e"/>
      <circle cx="120" cy="72" r="24" fill="#c5dbce" stroke="#47524e" stroke-width="3"/>
      <path d="M112 94 Q120 68 134 62" stroke="#2d6346" stroke-width="3" fill="none"/>`;
  } else if (/pond|water|filter|鱼池|水/.test(id + feat.name)) {
    scene = `<ellipse cx="120" cy="76" rx="74" ry="30" fill="#85bfd4" stroke="#647075" stroke-width="6"/>
      <ellipse cx="120" cy="76" rx="58" ry="20" fill="#abd7e6"/>
      <path d="M106 74 Q116 68 124 76" stroke="#d95b43" stroke-width="4" stroke-linecap="round" fill="none"/>
      <circle cx="146" cy="70" r="8" fill="#498457"/>`;
  } else if (/light|irrig|灯|喷灌/.test(id + feat.name)) {
    scene = `<rect x="114" y="44" width="12" height="62" rx="3" fill="#3a4548"/>
      <polygon points="92,106 148,106 132,54 108,54" fill="#f5d97e" opacity="0.45"/>
      <circle cx="120" cy="50" r="7" fill="#f4c430"/>
      <rect x="44" y="106" width="152" height="6" rx="2" fill="#5e8c61"/>`;
  } else {
    scene = `<ellipse cx="120" cy="104" rx="68" ry="9" fill="#cfd6cf"/>
      <path d="M68 104 L82 54 L116 36 L152 52 L172 104 Z" fill="#77827d" stroke="#535d59" stroke-width="2"/>
      <path d="M116 36 L124 72 L152 52" stroke="#96a19c" stroke-width="2" fill="none"/>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 124" role="img" aria-label="${escXml(feat.name || '景观小品')}">
  <rect width="240" height="124" fill="#eff4ef"/>
  ${scene}
</svg>`;
}

export function svgToDataUri(svg) {
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}
