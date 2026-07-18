// verify-ark.mjs —— Playwright 目視驗收:蓋完方舟→動物→關門→洪水→結局,逐階段截圖+抓 pageerror。
// 用法:node scripts/verify-ark.mjs [outDir] [url]
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

const OUT = process.argv[2] || join(process.cwd(), "verify-shots");
const URL = process.argv[3] || "http://localhost:4178";
mkdirSync(OUT, { recursive: true });

const errors = [];
const shot = async (page, name) => { await page.screenshot({ path: join(OUT, `${name}.png`) }); console.log("  📸", name); };
const st = (page) => page.evaluate(() => {
  const g = window.__noahark3d;
  return g ? { phase: g.phase, placed: g.builder ? g.builder.index : 0, total: g.builder ? g.builder.queue.length : 0, flood: +g.floodLevel.toFixed(2) } : null;
});
const waitPhase = async (page, target, ms = 15000) => {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    const s = await st(page);
    if (s && s.phase === target) return true;
    await page.waitForTimeout(150);
  }
  return false;
};

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
page.on("console", (m) => { if (m.type() === "error") errors.push("console.error: " + m.text()); });

try {
  await page.goto(URL, { waitUntil: "networkidle" });
  await page.waitForTimeout(600);
  await shot(page, "01-menu");

  await page.selectOption("#difficultySelect", "kids").catch(() => {});
  await page.click("#startButton");
  await page.waitForTimeout(800);
  console.log("  build:", JSON.stringify(await st(page)));

  // 先「故意放錯一次」驗溫柔規則(不該炸、不該前進)
  const missBefore = await page.evaluate(() => window.__noahark3d.builder.index);
  await page.evaluate(() => window.__noahark3d.placePiece()); // ghost 在出生點,大機率錯格
  const missAfter = await page.evaluate(() => ({ i: window.__noahark3d.builder.index, m: window.__noahark3d.builder.misses }));
  console.log("  miss test:", missBefore, "→", JSON.stringify(missAfter));

  // 手動放前兩件(真實走格子:把 ghost 移到目標格再放)
  const placeOne = async () => page.evaluate(() => {
    const g = window.__noahark3d;
    const c = g.builder.current;
    if (!c) return false;
    g.builder.ghost.gx = c.gx;
    g.builder.ghost.gy = c.gy;
    g.placePiece();
    return true;
  });
  await placeOne();
  await page.waitForTimeout(300);
  await placeOne();
  await page.waitForTimeout(400);
  await shot(page, "02-building");
  console.log("  after 2 pieces:", JSON.stringify(await st(page)));

  // 快轉:程式化放完剩下所有件
  await page.evaluate(async () => {
    const g = window.__noahark3d;
    while (!g.builder.done) {
      const c = g.builder.current;
      g.builder.ghost.gx = c.gx;
      g.builder.ghost.gy = c.gy;
      g.placePiece();
    }
  });
  await page.waitForTimeout(600);
  await shot(page, "03-ark-done");
  console.log("  ark done:", JSON.stringify(await st(page)));

  // 動物進舟 → 神關門
  await waitPhase(page, "animals", 4000);
  await page.waitForTimeout(1500);
  await shot(page, "04-animals");
  const gotShut = await waitPhase(page, "shutdoor", 20000);
  console.log("  shutdoor reached:", gotShut);
  await page.waitForTimeout(1200);
  await shot(page, "05-shutdoor");

  // 洪水浮起
  const gotFlood = await waitPhase(page, "flood", 10000);
  console.log("  flood reached:", gotFlood);
  await page.waitForTimeout(3500);
  await shot(page, "06-flood");

  await waitPhase(page, "done", 12000);
  await page.waitForTimeout(700);
  await shot(page, "07-done");
  const overlayVisible = await page.isVisible("#matchOverlay.visible");
  console.log("  ending overlay visible:", overlayVisible);
  const fin = await st(page);
  if (!fin || fin.phase !== "done") errors.push("gameplay: did not reach done");

  console.log("\n=== RESULT ===");
  console.log("errors:", errors.length);
  for (const e of errors) console.log("   🔴", e);
  console.log(errors.length === 0 ? "🟢 all green" : "🔴 issues found");
} catch (err) {
  console.error("VERIFY FAILED:", err.message);
  errors.push("script: " + err.message);
} finally {
  await browser.close();
  process.exit(errors.length ? 1 : 0);
}
