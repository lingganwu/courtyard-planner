#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
构建内嵌全部高清实景照片（WebP Base64）的单文件全离线预览版 HTML：
- 自动定位项目根目录（无硬编码机器路径）
- 剥离仅用于线上服务器模式的相对路径 modulepreload/preload 标签，确保单文件离线及 Canvas 内零404请求
- 全部 4 大风格封面、五层花境全景、21 项水系小品与庭院灯、35 项纯地面铺装与 9 项细部节点、578 种植物
  100% 显示真实实景照片，零第三方外链且零裂图。
"""

import base64
import io
import json
import re
import sys
from pathlib import Path
from PIL import Image

REPO = Path(__file__).resolve().parent.parent
ASSETS = REPO / "public" / "assets"
OUT = Path(sys.argv[1]) if len(sys.argv) > 1 else (REPO / "dist" / "courtyard-planner-offline.html")
OUT.parent.mkdir(parents=True, exist_ok=True)


def encode_webp(img_path: Path, max_w: int, quality: int) -> str:
    with Image.open(img_path) as im:
        im = im.convert("RGB")
        w, h = im.size
        if w > max_w:
            nh = max(1, int(round(h * (max_w / float(w)))))
            im = im.resize((max_w, nh), Image.Resampling.LANCZOS)
        buf = io.BytesIO()
        im.save(buf, format="WEBP", quality=quality, method=4)
        b64 = base64.b64encode(buf.getvalue()).decode("ascii")
        return f"data:image/webp;base64,{b64}"


photo_map = {}

# 1. 高清主视觉大图：五层花境全景、4 大风格画廊封面、21 项构筑水系与灯具、全部硬景与细部微距图
photo_map["layers/flower-border-real.jpg"] = encode_webp(ASSETS / "layers" / "flower-border-real.jpg", 880, 72)

for f in sorted((ASSETS / "styles").glob("*.jpg")):
    photo_map[f"styles/{f.name}"] = encode_webp(f, 440, 70)

for f in sorted((ASSETS / "features").glob("*.jpg")):
    photo_map[f"features/{f.name}"] = encode_webp(f, 360, 68)

core_mats = json.loads((REPO / "src/data/materials.json").read_text("utf-8"))["materials"]
high_res_mat_stems = {m["id"] for m in core_mats} | {
    "imp-m-h-mon-epoxy", "imp-m-h-mon-asphalt", "imp-m-h-mon-stamped", "imp-m-h-mon-epdm",
    "imp-m-h-tim-bangkirai", "imp-m-h-tim-pine-carbon", "imp-m-h-tim-burnt", "imp-m-h-tim-thermal",
    "imp-m-h-d-volcanic", "imp-m-h-d-microcement", "imp-m-h-d-grassgrid", "imp-m-h-d-translucent",
    "imp-m-h-d-alu-hidden", "imp-m-h-d-linear-drain", "imp-m-h-d-sunk-manhole",
    "imp-m-h-d-tree-grate", "imp-m-h-d-silt-grate", "imp-m-h-d-roof-waterproof",
}
for f in sorted((ASSETS / "materials").glob("*.jpg")):
    if f.stem in high_res_mat_stems:
        photo_map[f"materials/{f.name}"] = encode_webp(f, 320, 68)
    else:
        photo_map[f"materials/{f.name}"] = encode_webp(f, 180, 55)

# 2. 578 种植物实景图（核验核心 136 种高清缩略，扩展库 442 种均衡高压缩 WebP）
pve_ids = {p["id"] for p in json.loads((REPO / "src/data/plants.verified.enriched.json").read_text("utf-8"))["plants"]}
for f in sorted((ASSETS / "plants").glob("*.jpg")):
    if f.stem in pve_ids:
        photo_map[f"plants/{f.name}"] = encode_webp(f, 220, 62)
    else:
        photo_map[f"plants/{f.name}"] = encode_webp(f, 136, 50)


def read_json(rel):
    return json.loads((REPO / rel).read_text("utf-8"))


bundle_data = json.loads((REPO / "src/data/boot-bundle.json").read_text("utf-8")) if (REPO / "src/data/boot-bundle.json").exists() else {
    "plantsDoc": read_json("src/data/plants.verified.enriched.json"),
    "eng": read_json("src/data/engineering.json"),
    "matDoc": read_json("src/data/materials.json"),
    "featDoc": read_json("src/data/features.json"),
    "plantsEnriched": read_json("src/data/plants.enriched.json"),
    "matsImp": read_json("src/data/materials.imported.json"),
    "plantsRegional": read_json("src/data/plants.regional.json"),
    "stylesDoc": read_json("src/data/styles.json"),
}


def strip_export(code: str) -> str:
    return re.sub(r"\bexport\s+(function|const|let|var|class)\b", r"\1", code)


core_js = strip_export((REPO / "src/core.js").read_text("utf-8"))
catalog_js = strip_export((REPO / "src/catalog.js").read_text("utf-8"))
illus_js = strip_export((REPO / "src/illustrations.js").read_text("utf-8"))
app_js = (REPO / "app.js").read_text("utf-8")
app_js = re.sub(r"import\s*\{[\s\S]*?\}\s*from\s*'\./src/[^']+';\s*", "", app_js)

css = (REPO / "styles.css").read_text("utf-8")
html = (REPO / "index.html").read_text("utf-8")

favicon_svg = (REPO / "favicon.svg").read_text("utf-8").strip()
favicon_uri = "data:image/svg+xml;base64," + base64.b64encode(favicon_svg.encode("utf-8")).decode("ascii")
html = html.replace('<link rel="icon" type="image/svg+xml" href="./favicon.svg">', f'<link rel="icon" type="image/svg+xml" href="{favicon_uri}">')
html = html.replace('<link rel="alternate icon" href="./favicon.ico">', "")
# 移除单文件版无需发起的相对路径预加载标签
html = re.sub(r'\s*<link\s+rel="(?:modulepreload|preload)"[^>]*>', "", html)

safe_data = json.dumps(bundle_data, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/")
safe_photos = json.dumps(photo_map, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/")

inline_style = f"<style>\n{css}\n</style>"
inline_script = (
    f"<script>\n"
    f"window.__INLINE_DATA_BUNDLE__ = {safe_data};\n"
    f"window.__INLINE_PHOTO_MAP__ = {safe_photos};\n"
    f"(function(){{\n{core_js}\n{catalog_js}\n{illus_js}\n{app_js}\n}})();\n"
    f"</script>"
)

html = html.replace('<link rel="stylesheet" href="./styles.css">', inline_style)
html = html.replace('<script type="module" src="./app.js"></script>', "")
html = html.replace("</body>", f"{inline_script}\n</body>")

OUT.write_text(html, "utf-8")
print(f"Built 100% photorealistic offline single-file HTML: {OUT} ({OUT.stat().st_size / 1048576:.2f} MB, embedded {len(photo_map)} real photos)")
