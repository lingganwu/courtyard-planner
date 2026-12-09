// 本地验收截图工具：使用 Playwright 对本地服务进行全页截图输出到 .shots/
// 用法：先 `npm run serve`（默认 8080），再 `BROWSER_BIN=/path/to/chromium node scripts/shot.mjs`
import fs from 'node:fs';
import path from 'node:path';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');

const BROWSER_BIN = process.env.BROWSER_BIN || process.env.EDGE_BIN || undefined;
const OUT = process.env.SHOT_DIR || path.join(process.cwd(), '.shots');
fs.mkdirSync(OUT, { recursive: true });

const targets = [
  { name: 'atelier-desktop', url: process.env.TARGET_URL || 'http://127.0.0.1:8080/index.html', viewport: { width: 1440, height: 1000 } },
  { name: 'atelier-mobile', url: process.env.TARGET_URL || 'http://127.0.0.1:8080/index.html', viewport: { width: 390, height: 844 } }
];

const browser = await chromium.launch({
  ...(BROWSER_BIN ? { executablePath: BROWSER_BIN } : {}),
  headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage']
});

for (const t of targets) {
  const ctx = await browser.newContext({ viewport: t.viewport, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  const errs = [];
  page.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  page.on('pageerror', e => errs.push('PAGEERR ' + e.message));
  try {
    await page.goto(t.url, { waitUntil: 'networkidle', timeout: 60000 });
    await page.waitForTimeout(1500);
    const outPath = path.join(OUT, `${t.name}.png`);
    await page.screenshot({ path: outPath, fullPage: true });
    console.log(`[OK] ${t.name} -> ${outPath} (errors: ${errs.length})`);
    if (errs.length) console.warn(errs.join('\n'));
  } finally {
    await ctx.close();
  }
}
await browser.close();
