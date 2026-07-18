// 播報詞庫(固定唸稿)+voiceKey——烤製與 runtime 共用(人聲鐵律:預烤 mp3,絕不 Web Speech)。
// 兩把嗓:SCRIPTURES=和合本經文(曉臻 女聲,莊重);PHRASES=旁白(雲哲 男聲)。
export function voiceKey(text) {
  let h = 0x811c9dc5;
  const s = String(text).replace(/\s+/g, "");
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = (h * 0x01000193) >>> 0;
  }
  return h.toString(36);
}

// ★和合本經文——每一句都經 cuv MCP lookup 逐字查驗(創6-7),一字不改、絕不臆造。
export const SCRIPTURES = [
  "你要用歌斐木造一隻方舟,分一間一間地造,裡外抹上松香。",                     // 創6:14
  "挪亞就這樣行。凡神所吩咐的,他都照樣行了。",                                 // 創6:22
  "凡有血肉進入方舟的,都是有公有母,正如神所吩咐挪亞的。耶和華就把他關在方舟裡頭。", // 創7:16
];

// 旁白(雲哲男聲)
export const PHRASES = [
  "照著圖樣,一間一間地造!",
  "放好了,下一塊!",
  "方舟造好了!",
  "看,動物成對地來了!",
  "大雨降下,水往上漲!",
  "方舟浮起來了!",
];
