// ══════════════════════════════════════════════════════════════════════
// construction.js —— Construction Snap/Grid 地基(C2 核心,可整檔搬走)
// 零依賴(純格線算術)、零遊戲耦合。照 water/terrain/formation kit 收割範式:
//   1. GRID / cellToWorld        格線定義與座標換算
//   2. makeArkBlueprint(n)       藍圖=依序要放的件(方舟;會幕/城牆換這張表)
//   3. Builder                   建造狀態機:ghost 移動、tryPlace snap 判定、
//                                放錯=溫柔退回(絕不懲罰、絕不 game over)
// 換皮:會幕=blueprint 換帳幕件表;尼希米修牆=城牆段表+「一手做工」節奏。
// ══════════════════════════════════════════════════════════════════════

// ── 量值可調:格線 ──
export const GRID = {
  cols: 10,     // gx 0..9(沿 x)
  rows: 6,      // gy 0..5(往上疊)
  cell: 1.2,    // 一格世界尺寸(m)
  originX: -5.4,
  originY: 0,
};

export function cellToWorld(gx, gy) {
  return {
    x: GRID.originX + gx * GRID.cell + GRID.cell / 2,
    y: GRID.originY + gy * GRID.cell + GRID.cell / 2,
  };
}

// 方舟藍圖:依序要放的件(由下而上「一間一間地造」創6:14)
// kind: hull 船身 / deck 甲板 / wall 艙壁 / roof 屋頂 / door 門 / window 窗
export function makeArkBlueprint(size = "full") {
  // ★同一格只能有一件:hullTop 跳過 gx4(門的位置)、walls 跳過 gx4(窗的位置)
  const rows = size === "small"
    ? [ // 幼兒版:窄一點的「連續」小方舟(不是抽件開洞——那會蓋成柵欄,首跑實踩)
        { gy: 0, gxs: [2, 3, 4, 5, 6, 7], kind: "hull" },
        { gy: 1, gxs: [2, 3, 5, 6, 7], kind: "hull" },
        { gy: 2, gxs: [2, 3, 4, 5, 6, 7], kind: "deck" },
        { gy: 3, gxs: [3, 5, 6], kind: "wall" },
        { gy: 4, gxs: [3, 4, 5, 6], kind: "roof" },
      ]
    : [
        { gy: 0, gxs: [1, 2, 3, 4, 5, 6, 7, 8], kind: "hull" },
        { gy: 1, gxs: [1, 2, 3, 5, 6, 7, 8], kind: "hull" },
        { gy: 2, gxs: [1, 2, 3, 4, 5, 6, 7, 8], kind: "deck" },
        { gy: 3, gxs: [2, 3, 5, 6, 7], kind: "wall" },
        { gy: 4, gxs: [2, 3, 4, 5, 6, 7], kind: "roof" },
      ];
  const pieces = [];
  for (const r of rows) for (const gx of r.gxs) pieces.push({ gx, gy: r.gy, kind: r.kind });
  pieces.push({ gx: 4, gy: 3, kind: "window" }); // 透光處(創6:16 意象)
  pieces.push({ gx: 4, gy: 1, kind: "door" });   // 門最後放(之後動物進、神關門)
  pieces.forEach((p, i) => { p.id = i; });
  return pieces;
}

export class Builder {
  constructor(blueprint) {
    this.queue = blueprint.slice();
    this.index = 0;           // 下一件
    this.placed = [];         // 已放好的件
    this.ghost = { gx: 0, gy: 0 };
    this.misses = 0;          // 統計用(絕不扣分懲罰)
    this._resetGhost();
  }

  get current() { return this.index < this.queue.length ? this.queue[this.index] : null; }
  get done() { return this.index >= this.queue.length; }
  get progress() { return this.queue.length ? this.index / this.queue.length : 1; }

  _resetGhost() {
    // 新件從藍圖目標同排的邊上出發(孩子看得到要往哪推)
    const c = this.current;
    if (!c) return;
    this.ghost.gx = c.gx <= GRID.cols / 2 ? 0 : GRID.cols - 1;
    this.ghost.gy = c.gy;
  }

  move(dx, dy) {
    if (this.done) return;
    this.ghost.gx = Math.min(GRID.cols - 1, Math.max(0, this.ghost.gx + dx));
    this.ghost.gy = Math.min(GRID.rows - 1, Math.max(0, this.ghost.gy + dy));
  }

  // snap 判定:對格=放下(回傳 {ok:true, piece});錯格=溫柔退回(絕不懲罰)
  tryPlace() {
    const c = this.current;
    if (!c) return { ok: false, done: true };
    if (this.ghost.gx === c.gx && this.ghost.gy === c.gy) {
      this.placed.push(c);
      this.index += 1;
      this._resetGhost();
      return { ok: true, piece: c, done: this.done };
    }
    this.misses += 1;
    return { ok: false, piece: c, done: false };
  }
}
