import "./styles.css";
// 挪亞方舟建造(創6-7)main.js —— UI 接線+字幕播報+預烤人聲(絕不 Web Speech)+鍵盤/觸控
// 操作:方向鍵/WASD 移動手上的木板、空白鍵/Enter 放下(對準發亮綠框);V 視角。
import { NoahArkGame, DIFFICULTY_PRESETS } from "./game.js";
import { AudioManager } from "./audio.js";
import { loadSettings, saveSettings } from "./storage.js";
import { speakLine, setVoiceEnabled } from "./voice.js";

const $ = (id) => document.getElementById(id);
const ui = {
  canvas: $("gameCanvas"),
  phaseLabel: $("phaseLabel"),
  stormPanel: $("stormPanel"), stormFill: $("stormFill"), pieceLabel: $("pieceLabel"),
  statusMessage: $("statusMessage"), commentaryBar: $("commentaryBar"),
  controlsPanel: $("controlsPanel"), controlsHint: $("controlsHint"),
  touchLeft: $("touchLeft"), touchRight: $("touchRight"), touchUp: $("touchUp"), touchDown: $("touchDown"), touchPlace: $("touchPlace"),
  menuButton: $("menuButton"), audioButton: $("audioButton"), cameraButton: $("cameraButton"),
  fullscreenButton: $("fullscreenButton"),
  matchOverlay: $("matchOverlay"), overlayEyebrow: $("overlayEyebrow"),
  overlayTitle: $("overlayTitle"), overlayText: $("overlayText"),
  overlayMenuButton: $("overlayMenuButton"), overlayReplayButton: $("overlayReplayButton"),
  homeScreen: $("homeScreen"),
  difficultySelect: $("difficultySelect"), audioSelect: $("audioSelect"),
  startButton: $("startButton"),
};

const settings = loadSettings();
let selectedDifficulty = DIFFICULTY_PRESETS[settings.difficulty] ? settings.difficulty : "easy";
let audioEnabled = settings.audioEnabled !== false;

const audio = new AudioManager();
audio.setEnabled(audioEnabled);
setVoiceEnabled(audioEnabled);

const game = new NoahArkGame({ canvas: ui.canvas });
window.__noahark3d = game; // dev hook:Playwright 驗證用(3d-game-kit 慣例)

const PHASE_LABELS = {
  menu: "選單", build: "建造方舟", animals: "動物進舟", shutdoor: "神關門", flood: "洪水漂浮", done: "得保守",
};

function pushCommentary(text, tone = "info") {
  const bar = ui.commentaryBar;
  if (!bar || !text) return;
  bar.hidden = false;
  bar.dataset.tone = tone;
  bar.textContent = text;
  bar.style.animation = "none";
  void bar.offsetWidth;
  bar.style.animation = "";
}

game.onEvent = (event) => {
  switch (event.type) {
    case "build-start":
      speakLine("你要用歌斐木造一隻方舟,分一間一間地造,裡外抹上松香。");
      pushCommentary("你要用歌斐木造一隻方舟,分一間一間地造。(創6:14)");
      break;
    case "place-good":
      audio.passTap();
      if (Math.random() < 0.3) speakLine("放好了,下一塊!");
      break;
    case "place-miss":
      audio.bounce();
      break;
    case "ark-done":
      audio.cheer();
      speakLine("方舟造好了!");
      pushCommentary("挪亞就這樣行。凡神所吩咐的,他都照樣行了。(創6:22)", "hot");
      break;
    case "animal-in":
      audio.uiTap();
      break;
    case "shutdoor":
      speakLine("凡有血肉進入方舟的,都是有公有母,正如神所吩咐挪亞的。耶和華就把他關在方舟裡頭。");
      pushCommentary("耶和華就把他關在方舟裡頭。(創7:16)", "hot");
      break;
    case "door-shut":
      audio.saveThump();
      break;
    case "flood":
      audio.startWind();
      speakLine("大雨降下,水往上漲!");
      pushCommentary("大雨降下,水往上漲——方舟浮起來了!", "cool");
      break;
    case "finish":
      try { if (!['localhost','127.0.0.1'].includes(location.hostname)) {   // -done:玩完一局(t=本局秒數,/stats 使用次數與平均停留吃這個)
        var __dt = Math.round((Date.now() - (window.__matchT0 || Date.now())) / 1000);
        navigator.sendBeacon?.('https://hfpc-play-stats.summer09201017.workers.dev/api/ping?g=noahark3d-done&t=' + __dt);
      } } catch (_) {}
      audio.stopWind();
      speakLine("挪亞就這樣行。凡神所吩咐的,他都照樣行了。");
      ui.matchOverlay.classList.add("visible");
      ui.overlayEyebrow.textContent = "創世記 6:22・7:16";
      ui.overlayTitle.textContent = event.title || "";
      ui.overlayText.textContent = event.text || "";
      break;
    default:
      break;
  }
};

game.onHud = (s) => {
  ui.phaseLabel.textContent = PHASE_LABELS[s.phase] || "";
  ui.statusMessage.textContent = s.message || "";
  const show = s.meterActive || ["animals", "shutdoor", "flood", "done"].includes(s.phase);
  ui.stormPanel.hidden = !show;
  if (show) {
    ui.stormFill.style.transform = `scaleX(${Math.min(1, s.progress)})`;
    ui.pieceLabel.textContent = s.meterActive && s.pieceLabel ? `手上:${s.pieceLabel}(${s.placed}/${s.total})` : `${s.placed}/${s.total}`;
  }
};

// ── 鍵盤 ──
window.addEventListener("keydown", (e) => {
  if (e.target && ["INPUT", "SELECT", "TEXTAREA"].includes(e.target.tagName)) return;
  if (["Space", "Enter", "ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.code)) e.preventDefault();
  if (game.phase === "menu") return;
  audio.unlock();
  if (e.repeat) return;
  if (e.code === "KeyA" || e.code === "ArrowLeft") game.moveGhost(-1, 0);
  if (e.code === "KeyD" || e.code === "ArrowRight") game.moveGhost(1, 0);
  if (e.code === "KeyW" || e.code === "ArrowUp") game.moveGhost(0, 1);
  if (e.code === "KeyS" || e.code === "ArrowDown") game.moveGhost(0, -1);
  if (e.code === "Space" || e.code === "Enter") game.placePiece();
  if (e.code === "KeyV") game.cycleCameraView();
});

// ── 觸控(點按式:格線移動) ──
const tapBtn = (el, fn) => {
  if (!el) return;
  el.addEventListener("pointerdown", (e) => { e.preventDefault(); audio.unlock(); fn(); });
};
tapBtn(ui.touchLeft, () => game.moveGhost(-1, 0));
tapBtn(ui.touchRight, () => game.moveGhost(1, 0));
tapBtn(ui.touchUp, () => game.moveGhost(0, 1));
tapBtn(ui.touchDown, () => game.moveGhost(0, -1));
tapBtn(ui.touchPlace, () => game.placePiece());

// ── HUD 鈕 ──
ui.cameraButton.addEventListener("click", () => { audio.uiTap(); game.cycleCameraView(); });
ui.fullscreenButton.addEventListener("click", () => {
  audio.uiTap();
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  else document.documentElement.requestFullscreen().catch(() => {});
});
ui.menuButton.addEventListener("click", () => {
  audio.uiTap(); audio.stopWind();
  game.phase = "menu";
  ui.homeScreen.classList.add("visible");
  ui.matchOverlay.classList.remove("visible");
});
const applyAudio = () => {
  audio.setEnabled(audioEnabled);
  setVoiceEnabled(audioEnabled);
  ui.audioButton.textContent = audioEnabled ? "音效開啟" : "音效靜音";
  if (!audioEnabled) audio.stopWind();
  persist();
};
ui.audioButton.addEventListener("click", () => { audioEnabled = !audioEnabled; applyAudio(); });
ui.audioSelect.addEventListener("change", (e) => { audioEnabled = e.target.value === "on"; applyAudio(); });

// ── 主選單 ──
function persist() {
  saveSettings({ difficulty: selectedDifficulty, audioEnabled });
}
function syncMenu() {
  ui.difficultySelect.value = selectedDifficulty;
  ui.audioSelect.value = audioEnabled ? "on" : "off";
  ui.audioButton.textContent = audioEnabled ? "音效開啟" : "音效靜音";
}
ui.difficultySelect.addEventListener("change", (e) => { selectedDifficulty = e.target.value; persist(); });

function beginRun() {
  audio.unlock(); audio.uiTap();
  persist();
  game.applyPresentation({ difficulty: selectedDifficulty });
  ui.homeScreen.classList.remove("visible");
  ui.matchOverlay.classList.remove("visible");
  ui.controlsPanel.hidden = false;
  game.start();
}
ui.startButton.addEventListener("click", () => { window.__matchT0 = Date.now(); beginRun(); });   // -done beacon 用:本局開始時間
ui.overlayReplayButton.addEventListener("click", () => { audio.uiTap(); ui.matchOverlay.classList.remove("visible"); beginRun(); });
ui.overlayMenuButton.addEventListener("click", () => {
  audio.uiTap();
  ui.matchOverlay.classList.remove("visible");
  game.phase = "menu";
  ui.homeScreen.classList.add("visible");
});

syncMenu();

// dev(localhost)不註冊 SW(3d-game-kit SW 地雷)
if ("serviceWorker" in navigator && !["localhost", "127.0.0.1"].includes(location.hostname)) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  });
}


// ── 真實停留 -dwell(07-25 廣佈:開頁到離開單發回報,手機安全;/stats 真實平均+最近一次)──
(function () {
  if (["localhost", "127.0.0.1"].includes(location.hostname)) return;
  var _dwT0 = Date.now(), _dwSent = false;
  function _dwLeave() {
    if (_dwSent) return; _dwSent = true;
    var s = Math.round((Date.now() - _dwT0) / 1000);
    if (s >= 3 && s <= 1800 && navigator.sendBeacon)
      navigator.sendBeacon("https://hfpc-play-stats.summer09201017.workers.dev/api/ping?g=noahark3d-dwell&t=" + s);
  }
  document.addEventListener("visibilitychange", function () { if (document.visibilityState === "hidden") _dwLeave(); });
  window.addEventListener("pagehide", _dwLeave);
})();
