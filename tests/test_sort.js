// Unit tests for the sorting rules in SortImports.jsx. Run: node tests/test_sort.js
const assert = require("assert");
const { classify, parseTsv } = require(require("path").join(__dirname, "..", "extension", "SortImports.jsx"));
const t = (path, kind, dur, hasAudio, want) => {
  const got = classify({ path, kind, dur, hasAudio });
  assert.strictEqual(got, want, `${path} -> ${got}, want ${want}`);
};
t("C:/proj/Whoosh_01.wav", "audio", 40, true, "sfx");
t("C:/proj/sfx01.wav", "audio", 40, true, "sfx");
t("C:/proj/VO_take2.wav", "audio", 5, true, "vo");
t("C:/proj/volume_test.wav", "audio", 30, true, "audio"); // "vo" must not match "volume"
t("C:/proj/Epidemic Sound/Chill Beat.mp3", "audio", 180, true, "music");
t("C:/proj/rec001.wav", "audio", 3, true, "sfx");
t("C:/proj/rec002.wav", "audio", 200, true, "music");
t("C:\\proj\\B-Roll\\clip01.mp4", "video", 120, true, "broll");
t("C:/proj/b roll city.mov", "video", 120, true, "broll");
t("C:/proj/Interview_Cam A.mov", "video", 10, true, "aroll");
t("C:/proj/DJI_0042.MP4", "video", 300, true, "broll");
t("C:/proj/C0001.MP4", "video", 600, true, "aroll");
t("C:/proj/C0002.MP4", "video", 8, true, "broll");
t("C:/proj/C0003.MP4", "video", 600, false, "broll");
t("C:/proj/logo_white.png", "image", -1, false, "gfx");
t("C:/proj/photo.jpg", "image", -1, false, "image");
t("C:/proj/title.psd", "gfx", -1, false, "gfx");
// SmartScan result is used when the name has no keyword, but a name keyword still wins
const c = (path, kind, dur, ai) => classify({ path, kind, dur, hasAudio: true, ai });
assert.strictEqual(c("C:/p/rec001.wav", "audio", 3, "vo"), "vo");          // AI beats duration guess
assert.strictEqual(c("C:/p/C0001.MP4", "video", 600, "broll"), "broll");   // AI beats duration guess
assert.strictEqual(c("C:/p/Whoosh.wav", "audio", 3, "music"), "sfx");      // name keyword beats AI
assert.strictEqual(c("C:/p/Music/x.wav", "audio", 3, "vo"), "vo");         // AI beats folder keyword
assert.strictEqual(c("C:/p/x.wav", "audio", 3, "aroll"), "sfx");           // AI category for wrong kind ignored
const m = parseTsv("#smartsort v1\tpath\tcategory\r\nShoot/Day1/C0001.MP4\taroll\t1\t2\n\nvo.wav\tvo\n");
assert.deepStrictEqual(m, { "shoot/day1/c0001.mp4": "aroll", "vo.wav": "vo" });
console.log("all passed");
