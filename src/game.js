// 挪亞方舟建造(創6-7)3D —— 單一 class(場景+狀態機+建造+動畫),不碰 DOM(照 3d-game-kit 三件套)
// C2 Construction 首跑:格線/藍圖/snap 地基全在 src/construction.js(零依賴純算術)
// ——之後會幕、尼希米修牆換 blueprint 表照搬。終局洪水收割 water-kit(水面上漲+方舟浮起)。
// ⛪ 神學鐵則:照「神所吩咐的」蓋(創6:22 藍圖=神的吩咐,不是自由創作);
//   門是耶和華關的(創7:16 固定觸發,不是玩家)。放錯格=溫柔退回,絕不懲罰、永不會輸。
import * as THREE from "three";
import { WATER, waterHeightAt, createWaterSurface, applyBuoyancy, SplashSystem } from "./water.js";
import { GRID, cellToWorld, makeArkBlueprint, Builder } from "./construction.js";

export const DIFFICULTY_LABELS = {
  kids: "幼兒", child: "兒童", easy: "入門", normal: "標準", hard: "職業",
};

// 五檔難度(量值鐵則):件數(small=每排抽半)/移動是否跨排(高難度 ghost 會被雨吹offset?不——保持溫柔,只差件數)
export const DIFFICULTY_PRESETS = {
  kids:   { size: "small" },
  child:  { size: "small" },
  easy:   { size: "full" },
  normal: { size: "full" },
  hard:   { size: "full" },
};

const KIND_STYLE = {
  hull:   { color: 0x6b4a2c, label: "船身木板" },
  deck:   { color: 0x8a6540, label: "甲板" },
  wall:   { color: 0x7a5a38, label: "艙壁" },
  roof:   { color: 0x4d341e, label: "屋頂" },
  door:   { color: 0x3a2a1c, label: "方舟的門" },
  window: { color: 0xd8c27a, label: "透光的窗" },
};

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, k) => a + (b - a) * k;
const rand = (a, b) => a + Math.random() * (b - a);
const randSigned = (a) => rand(-a, a);

export class NoahArkGame {
  constructor({ canvas }) {
    this.canvas = canvas;
    this.difficulty = "easy";

    // 狀態機:menu → build → animals(動物進舟) → shutdoor(神關門) → flood(降雨漲水浮起) → done
    this.phase = "menu";
    this.message = "選擇後開始。";
    this.time = 0;
    this.hudTimer = 0;
    this.phaseT = 0;
    this.cameraView = 0;
    this.cameraShake = 0;

    this.onHud = null;
    this.onEvent = null;

    this.builder = null;
    this.floodLevel = -0.6;   // 水面高度(flood 階段往上 lerp)
    this.rainOn = false;
    this.doorMesh = null;

    // ── Three 場景(造舟的曠野) ──
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.scene = new THREE.Scene();
    this.skyDry = new THREE.Color(0x9fc8e8);
    this.skyRain = new THREE.Color(0x3a4a5c);
    this.scene.background = this.skyDry.clone();
    this.scene.fog = new THREE.Fog(0x9fc8e8, 45, 120);

    this.camera = new THREE.PerspectiveCamera(52, 1, 0.1, 300);
    this._camPos = new THREE.Vector3(0, 6, 16);
    this._camLook = new THREE.Vector3(0, 3, 0);
    this.camera.position.copy(this._camPos);

    this.hemi = new THREE.HemisphereLight(0xeaf4ff, 0x5a6a4a, 1.0);
    this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xfff2cf, 1.1);
    this.sun.position.set(-12, 24, 14);
    this.scene.add(this.sun);

    this.buildSite();
    this.noah = this.makeFigure({ robe: 0x8a5a3c, cloth: 0xcbb890, beard: 0xdad5cc });
    this.noah.group.position.set(-7.5, 0, 2.5);
    this.noah.group.rotation.y = 0.7;
    this.scene.add(this.noah.group);

    this.pieceMeshes = [];   // 已放好的件
    this.ghostMesh = null;   // 手上這件(半透明)
    this.targetMesh = null;  // 目標格(脈動提示)
    this.animals = [];

    this.clock = new THREE.Clock();
    window.addEventListener("resize", () => this.resize());
    this.resize();
    this.startLoop();
  }

  emitEvent(type, payload = {}) { if (this.onEvent) this.onEvent({ type, ...payload }); }
  get preset() { return DIFFICULTY_PRESETS[this.difficulty] || DIFFICULTY_PRESETS.easy; }

  buildSite() {
    // 草地
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(200, 160), new THREE.MeshStandardMaterial({ color: 0x7a9a5a, roughness: 1 }));
    ground.rotation.x = -Math.PI / 2;
    this.scene.add(ground);
    this.ground = ground;
    // 木料堆(場景味)
    const wood = new THREE.MeshStandardMaterial({ color: 0x6b4a2c, roughness: 0.9 });
    for (let i = 0; i < 4; i++) {
      const log = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 3.2, 8), wood);
      log.rotation.z = Math.PI / 2;
      log.position.set(-8.5 + randSigned(0.4), 0.22 + i * 0.18, 3.5 + i * 0.3);
      this.scene.add(log);
    }
    // 遠山
    const hillMat = new THREE.MeshStandardMaterial({ color: 0x5a7a4a, roughness: 1 });
    for (const [hx, hz, hs] of [[-30, -30, 8], [25, -35, 11], [0, -45, 14]]) {
      const hill = new THREE.Mesh(new THREE.SphereGeometry(hs, 12, 8), hillMat);
      hill.position.set(hx, -hs * 0.55, hz);
      this.scene.add(hill);
    }
    // ★洪水水面(water-kit,flood 階段升起;先藏在地下)
    this.flood = createWaterSurface({ width: 200, length: 160, segX: 64, segZ: 48, color: WATER.colorDeep });
    this.flood.mesh.position.y = this.floodLevel;
    this.flood.mesh.visible = false;
    this.scene.add(this.flood.mesh);
    this.splash = new SplashSystem(this.scene);
    // 雨(初始隱藏)
    const N = 800;
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(N * 3);
    this._rain = { n: N, base: new Float32Array(N * 3), speed: new Float32Array(N) };
    for (let i = 0; i < N; i++) {
      const x = randSigned(30), y = rand(0, 28), z = randSigned(30);
      pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z;
      this._rain.base[i * 3] = x; this._rain.base[i * 3 + 2] = z;
      this._rain.speed[i] = rand(22, 34);
    }
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    this.rain = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xbcd4e8, size: 0.09, transparent: true, opacity: 0.55 }));
    this.rain.visible = false;
    this.scene.add(this.rain);

    // 方舟總成(所有件掛這裡;flood 階段整組浮起)
    this.ark = new THREE.Group();
    this.scene.add(this.ark);
  }

  // 挪亞(★臉部鐵則;白鬚工頭)
  makeFigure({ robe, cloth, beard }) {
    const g = new THREE.Group();
    g.rotation.order = "YXZ";
    const robeMat = new THREE.MeshStandardMaterial({ color: robe, roughness: 0.95 });
    const clothMat = new THREE.MeshStandardMaterial({ color: cloth, roughness: 0.9 });
    const skin = new THREE.MeshStandardMaterial({ color: 0xf0d3aa, roughness: 0.7, emissive: 0x7a6446, emissiveIntensity: 0.45 });
    const dark = new THREE.MeshBasicMaterial({ color: 0x23190f });
    const white = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const gown = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.4, 1.0, 10), robeMat);
    gown.position.y = 0.5; g.add(gown);
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.38, 0.24), robeMat);
    torso.position.y = 1.02; g.add(torso);
    const mkArm = (x) => {
      const p = new THREE.Group();
      p.position.set(x, 1.18, 0);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.4, 0.11), robeMat);
      arm.position.y = -0.19; p.add(arm);
      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.065, 8, 8), skin);
      hand.position.y = -0.42; p.add(hand);
      g.add(p); return p;
    };
    const armL = mkArm(-0.27), armR = mkArm(0.27);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.18, 16, 16), skin);
    head.position.y = 1.4; g.add(head);
    const hood = new THREE.Mesh(new THREE.SphereGeometry(0.195, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.6), clothMat);
    hood.position.y = 1.41; g.add(hood);
    const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.036, 8, 8), white);
    eyeL.position.set(-0.065, 1.43, 0.145); g.add(eyeL);
    const eyeR = eyeL.clone(); eyeR.position.x = 0.065; g.add(eyeR);
    const pL = new THREE.Mesh(new THREE.SphereGeometry(0.017, 6, 6), dark);
    pL.position.set(-0.065, 1.43, 0.175); g.add(pL);
    const pR = pL.clone(); pR.position.x = 0.065; g.add(pR);
    const bL = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.015, 0.015), dark);
    bL.position.set(-0.065, 1.49, 0.16); bL.rotation.z = 0.14; g.add(bL);
    const bR = bL.clone(); bR.position.x = 0.065; bR.rotation.z = -0.14; g.add(bR);
    const mouth = new THREE.Mesh(new THREE.TorusGeometry(0.042, 0.011, 6, 10, Math.PI), dark);
    mouth.position.set(0, 1.34, 0.16); mouth.rotation.z = Math.PI; g.add(mouth);
    const bd = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.22, 8), new THREE.MeshStandardMaterial({ color: beard, roughness: 1 }));
    bd.position.set(0, 1.26, 0.11); bd.rotation.x = Math.PI; g.add(bd);
    return { group: g, armL, armR };
  }

  // 動物一對(box 身+頭+耳+四腿;顏色/大小分物種——不擬真,可愛就好)
  makeAnimalPair(color, size) {
    const pair = [];
    for (let k = 0; k < 2; k++) {
      const g = new THREE.Group();
      const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.9 });
      const dark = new THREE.MeshBasicMaterial({ color: 0x1a1410 });
      const white = new THREE.MeshBasicMaterial({ color: 0xffffff });
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.9 * size, 0.55 * size, 0.45 * size), mat);
      body.position.y = 0.55 * size;
      g.add(body);
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.4 * size, 0.4 * size, 0.38 * size), mat);
      head.position.set(0.6 * size, 0.85 * size, 0);
      g.add(head);
      for (const s of [-1, 1]) { // 耳
        const ear = new THREE.Mesh(new THREE.ConeGeometry(0.08 * size, 0.16 * size, 4), mat);
        ear.position.set(0.55 * size, 1.1 * size, s * 0.14 * size);
        g.add(ear);
        const eye = new THREE.Mesh(new THREE.SphereGeometry(0.045 * size, 6, 6), white);
        eye.position.set(0.81 * size, 0.9 * size, s * 0.1 * size);
        g.add(eye);
        const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.022 * size, 5, 5), dark);
        pupil.position.set(0.83 * size, 0.9 * size, s * 0.1 * size);
        g.add(pupil);
      }
      const legs = [];
      for (const lx of [-0.3, 0.3]) for (const lz of [-0.15, 0.15]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.13 * size, 0.32 * size, 0.13 * size), mat);
        leg.position.set(lx * size, 0.16 * size, lz * size);
        g.add(leg);
        legs.push(leg);
      }
      g.visible = false;
      this.scene.add(g);
      pair.push({ group: g, legs, phase: rand(0, 6) });
    }
    return pair;
  }

  // ── 流程 API ──
  applyPresentation({ difficulty }) {
    if (difficulty && DIFFICULTY_PRESETS[difficulty]) this.difficulty = difficulty;
  }

  start() {
    // 清舊局
    for (const m of this.pieceMeshes) this.ark.remove(m);
    this.pieceMeshes = [];
    if (this.ghostMesh) { this.scene.remove(this.ghostMesh); this.ghostMesh = null; }
    if (this.targetMesh) { this.scene.remove(this.targetMesh); this.targetMesh = null; }
    for (const p of this.animals.flat?.() || []) { /* noop */ }
    for (const pair of this.animals) for (const a of pair) this.scene.remove(a.group);
    this.animals = [];
    this.ark.position.set(0, 0, 0);
    this.ark.rotation.set(0, 0, 0);
    this.floodLevel = -0.6;
    this.flood.mesh.visible = false;
    this.rain.visible = false;
    this.scene.background.copy(this.skyDry);
    this.doorMesh = null;
    this._doorShut = false;

    this.builder = new Builder(makeArkBlueprint(this.preset.size));
    this.phase = "build";
    this.phaseT = 0;
    this._makeGhost();
    this.message = "照神所吩咐的蓋:一間一間地造(創6:14)——把木板推到發亮的格子!";
    this.emitEvent("build-start", { total: this.builder.queue.length });
    this.pushHud();
  }

  _pieceGeoMat(kind) {
    const st = KIND_STYLE[kind];
    const c = GRID.cell;
    let geo;
    if (kind === "roof") {
      geo = new THREE.BoxGeometry(c * 0.98, c * 0.6, 3.2);
    } else if (kind === "window") {
      geo = new THREE.BoxGeometry(c * 0.98, c * 0.98, 2.6);
    } else {
      geo = new THREE.BoxGeometry(c * 0.98, c * 0.98, 3.0);
    }
    return { geo, mat: new THREE.MeshStandardMaterial({ color: st.color, roughness: 0.85 }) };
  }

  _makeGhost() {
    if (this.ghostMesh) this.scene.remove(this.ghostMesh);
    if (this.targetMesh) this.scene.remove(this.targetMesh);
    const cur = this.builder.current;
    if (!cur) return;
    const { geo, mat } = this._pieceGeoMat(cur.kind);
    const gm = mat.clone();
    gm.transparent = true;
    gm.opacity = 0.55;
    this.ghostMesh = new THREE.Mesh(geo, gm);
    this.scene.add(this.ghostMesh);
    // 目標格提示(綠色線框脈動——藍圖=神的吩咐,看得見)
    const tgeo = new THREE.BoxGeometry(GRID.cell, GRID.cell, 3.05);
    this.targetMesh = new THREE.Mesh(tgeo, new THREE.MeshBasicMaterial({ color: 0x7de08c, wireframe: true, transparent: true, opacity: 0.7 }));
    const w = cellToWorld(cur.gx, cur.gy);
    this.targetMesh.position.set(w.x, w.y, 0);
    this.scene.add(this.targetMesh);
  }

  moveGhost(dx, dy) {
    if (this.phase !== "build" || !this.builder) return;
    this.builder.move(dx, dy);
    this.emitEvent("ghost-move", {});
    this.pushHud();
  }

  placePiece() {
    if (this.phase !== "build" || !this.builder) return;
    const res = this.builder.tryPlace();
    if (res.ok) {
      // 實體化這件(掛進方舟總成)
      const { geo, mat } = this._pieceGeoMat(res.piece.kind);
      const mesh = new THREE.Mesh(geo, mat);
      const w = cellToWorld(res.piece.gx, res.piece.gy);
      mesh.position.set(w.x, w.y, 0);
      if (res.piece.kind === "roof") mesh.position.y -= GRID.cell * 0.2;
      this.ark.add(mesh);
      this.pieceMeshes.push(mesh);
      if (res.piece.kind === "door") this.doorMesh = mesh;
      this.message = `${KIND_STYLE[res.piece.kind].label} 放好了!`;
      this.emitEvent("place-good", { kind: res.piece.kind, progress: this.builder.progress });
      if (res.done) {
        // 收工:清掉手上件與綠框
        if (this.ghostMesh) { this.scene.remove(this.ghostMesh); this.ghostMesh = null; }
        if (this.targetMesh) { this.scene.remove(this.targetMesh); this.targetMesh = null; }
        this.phase = "animals";
        this.phaseT = 0;
        this._startAnimals();
        this.message = "方舟造好了!看——動物成對地來了(創7)";
        this.emitEvent("ark-done");
      } else {
        this._makeGhost();
      }
    } else {
      // 放錯=溫柔提示(件退回手上,絕不懲罰)
      this.message = "不是這一格——找發亮的綠框!(照神所吩咐的,創6:22)";
      this.cameraShake = 0.15;
      this.emitEvent("place-miss", {});
    }
    this.pushHud();
  }

  _startAnimals() {
    // 三對:大象灰(大)/獅子黃(中)/綿羊白(小);從右側走進門
    const defs = [
      { color: 0x9aa0a8, size: 1.15 },
      { color: 0xd8a23a, size: 0.85 },
      { color: 0xf2f0e8, size: 0.6 },
    ];
    this.animals = defs.map((d, i) => {
      const pair = this.makeAnimalPair(d.color, d.size);
      pair.forEach((a, k) => {
        a.group.position.set(14 + i * 4 + k * 1.6, 0, 2.2 + k * 0.9);
        a.group.rotation.y = Math.PI; // 面向 -x(往門走)
        a.group.visible = true;
        a.walking = true;
      });
      return pair;
    });
    // 門先「打開」(往上抬,讓動物走進去)
    if (this.doorMesh) this.doorMesh.position.y += GRID.cell * 0.9;
  }

  cycleCameraView() {
    this.cameraView = (this.cameraView + 1) % 3;
    const names = ["工地全景", "貼近細看", "高空俯瞰"];
    this.message = `視角:${names[this.cameraView]}`;
    this.pushHud();
  }

  // ── 主迴圈 ──
  startLoop() {
    if (this._raf) return;
    const loop = () => {
      const dt = Math.min(this.clock.getDelta(), 0.05);
      this.time += dt;
      this.update(dt);
      this.renderFrame(dt);
      this._raf = requestAnimationFrame(loop);
    };
    this._raf = requestAnimationFrame(loop);
  }

  update(dt) {
    this.phaseT += dt;
    switch (this.phase) {
      case "animals": {
        // 動物走向門口(門在 gx4 → world x≈0.6),到了就消失(進舟)
        const doorW = cellToWorld(4, 1);
        let allIn = true;
        for (const pair of this.animals) {
          for (const a of pair) {
            if (!a.group.visible) continue;
            allIn = false;
            const g = a.group;
            const dx = doorW.x - g.position.x;
            const dz = 0.4 - g.position.z;
            const d = Math.hypot(dx, dz);
            if (d < 0.9) {
              g.visible = false; // 進舟了
              this.emitEvent("animal-in", {});
              continue;
            }
            const sp = 2.0;
            g.position.x += (dx / d) * sp * dt;
            g.position.z += (dz / d) * sp * dt;
            g.rotation.y = Math.atan2(dx, dz) + Math.PI; // 面向行進(模型面 +x → 校正)
            a.phase += dt * 7;
            a.legs.forEach((leg, li) => { leg.rotation.x = Math.sin(a.phase + li * Math.PI * 0.5) * 0.5; });
          }
        }
        if (allIn && this.phaseT > 1.2) {
          this.phase = "shutdoor";
          this.phaseT = 0;
          this.message = "凡有血肉進入方舟的,都是有公有母……(創7:16)";
          this.emitEvent("shutdoor");
        }
        break;
      }
      case "shutdoor": {
        // ★耶和華就把他關在方舟裡頭(創7:16)——門自己降下關上(固定觸發,不是玩家)
        if (this.doorMesh) {
          const targetY = cellToWorld(4, 1).y;
          this.doorMesh.position.y = lerp(this.doorMesh.position.y, targetY, 1 - Math.exp(-dt * 2));
          if (Math.abs(this.doorMesh.position.y - targetY) < 0.04 && !this._doorShut) {
            this._doorShut = true;
            this.cameraShake = 0.25;
            this.emitEvent("door-shut");
          }
        }
        if (this._doorShut && this.phaseT > 2.2) {
          this.phase = "flood";
          this.phaseT = 0;
          this.rain.visible = true;
          this.flood.mesh.visible = true;
          this.message = "大雨降下,水往上漲——方舟浮起來了!(創7)";
          this.emitEvent("flood");
        }
        break;
      }
      case "flood": {
        // 天色轉暗+水面上漲(water-kit)+方舟浮起
        this.scene.background.lerp(this.skyRain, 1 - Math.exp(-dt * 0.8));
        if (this.scene.fog) this.scene.fog.color.copy(this.scene.background);
        this.floodLevel = lerp(this.floodLevel, 2.2, 1 - Math.exp(-dt * 0.35));
        this.flood.mesh.position.y = this.floodLevel;
        if (Math.random() < dt * 6) this.splash.spawn(randSigned(10), randSigned(6), 0.3, this.time);
        if (this.phaseT > 7) this.finish();
        break;
      }
      default:
        break;
    }
    this.hudTick(dt);
  }

  finish() {
    this.phase = "done";
    const title = "耶和華把他關在方舟裡頭 🕊️";
    const text = "「挪亞就這樣行。凡神所吩咐的,他都照樣行了。」(創6:22)\n「……耶和華就把他關在方舟裡頭。」(創7:16)\n\n方舟的圖紙是神給的,連門也是神親手關的。順服不是自己想辦法,是照祂所吩咐的一步一步做——然後把安全交給祂。";
    this.message = "凡神所吩咐的,他都照樣行了。(創6:22)";
    this.emitEvent("finish", { title, text, misses: this.builder ? this.builder.misses : 0 });
    this.pushHud();
  }

  // ── HUD ──
  hudTick(dt) {
    this.hudTimer -= dt;
    if (this.hudTimer <= 0) {
      this.hudTimer = 0.12;
      this.pushHud();
    }
  }

  pushHud() {
    if (!this.onHud) return;
    const cur = this.builder ? this.builder.current : null;
    this.onHud({
      phase: this.phase,
      message: this.message,
      progress: this.builder ? this.builder.progress : 0,
      total: this.builder ? this.builder.queue.length : 0,
      placed: this.builder ? this.builder.index : 0,
      pieceLabel: cur ? KIND_STYLE[cur.kind].label : "",
      meterActive: this.phase === "build",
      cameraView: this.cameraView,
    });
  }

  // ── 呈現 ──
  renderFrame(dt) {
    // ghost 跟著格子走+目標格脈動
    if (this.phase === "build" && this.builder && this.ghostMesh && this.builder.current) {
      const w = cellToWorld(this.builder.ghost.gx, this.builder.ghost.gy);
      this.ghostMesh.position.lerp(new THREE.Vector3(w.x, w.y, 0), 1 - Math.exp(-dt * 12));
      if (this.targetMesh) {
        const s = 1 + Math.sin(this.time * 5) * 0.05;
        this.targetMesh.scale.set(s, s, 1);
      }
    }

    // 洪水/雨/方舟浮起
    if (this.flood.mesh.visible) this.flood.update(this.time);
    if (this.splash) this.splash.update(dt, this.time);
    if (this.rain.visible) {
      const pos = this.rain.geometry.attributes.position;
      const r = this._rain;
      for (let i = 0; i < r.n; i++) {
        let y = pos.getY(i) - r.speed[i] * dt;
        if (y < 0) y = rand(20, 28);
        pos.setY(i, y);
      }
      pos.needsUpdate = true;
    }
    if (this.phase === "flood" || this.phase === "done") {
      // ★方舟浮起(water-kit applyBuoyancy:船 sink 0.2、隨浪傾斜)
      if (this.floodLevel > 0.6) {
        applyBuoyancy(this.ark, 0, 0, this.time, { sink: -this.floodLevel + 0.5, bobAmp: 0.1, tiltMul: 1.2 });
        this.ark.position.y += this.floodLevel - 0.6; // 抬到水面
      }
      // 挪亞收進舟裡(看不見=已在舟中);地面淹沒
      this.noah.group.visible = this.floodLevel < 0.4;
    } else {
      this.noah.group.visible = true;
      // 挪亞蓋舟動作(揮手引導)
      this.noah.armR.rotation.x = -0.6 + Math.sin(this.time * 2.2) * 0.3;
    }

    this.updateCamera(dt);
    this.renderer.render(this.scene, this.camera);
  }

  updateCamera(dt) {
    const k = 1 - Math.exp(-dt * 2.6);
    let focus, offset;
    if (this.phase === "flood" || this.phase === "done") {
      focus = new THREE.Vector3(this.ark.position.x, this.ark.position.y + 3, 0);
      offset = new THREE.Vector3(-6, 5, 15);
    } else if (this.phase === "build" && this.builder && this.builder.current) {
      const w = cellToWorld(this.builder.ghost.gx, this.builder.ghost.gy);
      focus = new THREE.Vector3(w.x * 0.4, 3, 0);
      offset = [
        new THREE.Vector3(0, 4, 15),   // 工地全景(正面看格線)
        new THREE.Vector3(0, 2, 9),    // 貼近
        new THREE.Vector3(0, 18, 6),   // 高空
      ][this.cameraView];
    } else {
      focus = new THREE.Vector3(0, 3, 0);
      offset = new THREE.Vector3(0, 4.5, 16);
    }
    this._camLook.lerp(focus, k);
    this._camPos.lerp(focus.clone().add(offset), k);
    if (this.cameraShake > 0) this.cameraShake = Math.max(0, this.cameraShake - dt);
    const sh = this.cameraShake;
    this.camera.position.set(
      this._camPos.x + randSigned(sh) * 0.4,
      this._camPos.y + randSigned(sh) * 0.3,
      this._camPos.z + randSigned(sh) * 0.4,
    );
    this.camera.lookAt(this._camLook);
  }

  resize() {
    const width = this.canvas.clientWidth || window.innerWidth;
    const height = this.canvas.clientHeight || window.innerHeight;
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }
}
