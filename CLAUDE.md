# CLAUDE.md — 挪亞方舟建造 Noah's Ark 3D(維護守則)

**C2 Construction Snap/Grid 的首跑與地基的家**(2026-07-18 晚,agape250)。底座=jonah-water3d 殼。

## ★C2 地基:src/construction.js(收割不重寫)
零依賴純格線算術、零遊戲耦合:`GRID/cellToWorld`、`makeArkBlueprint(size)`(藍圖=依序要放的件;
★同一格只能有一件;幼兒版=連續窄方舟,絕不抽件開洞→柵欄)、`Builder`(ghost 移動/tryPlace snap/
放錯溫柔退回絕不懲罰)。換皮:會幕=換帳幕件表、尼希米修牆=城牆段表。

## ⛪ 神學鐵則
- 藍圖=神的吩咐(創6:14/22)——目標格發亮=「照神所吩咐的」,不是自由創作。
- **門是耶和華關的**(創7:16 固定觸發,動物進完自動關,不是玩家)。
- 放錯格=溫柔退回;無計時無懲罰;永不會輸。經文 創6:14/6:22/7:16 已 cuv 逐字驗。

## 架構
狀態機:menu→build(格線放件)→animals(三對動物走進門)→shutdoor(神關門)→flood(雨+水漲+
方舟浮起=water-kit applyBuoyancy 收割)→done。方舟所有件掛 this.ark(整組浮起)。
量值:DIFFICULTY_PRESETS(size);格線在 GRID(construction.js)。

## 指令
npm run dev / build;node scripts/gen-voice.mjs;node scripts/verify-ark.mjs [outDir] [url]。
部署 bump sw CACHE_NAME(noahark3d-nf1→…);上架要使用者逐字點名;完成同步 sites.json。

榮耀歸神。
