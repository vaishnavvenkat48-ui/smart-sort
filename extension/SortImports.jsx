// SortImports.jsx - smart project organiser for After Effects and Premiere Pro.
// Sorts loose top-level items into A-Roll / B-Roll / Music / SFX / Voiceover / Graphics ...
// using the file name, the folder it came from, its duration and whether it has audio.
// Run SmartScan.bat on your footage folder first and it also uses what the AI heard and saw.
// Items already inside a folder/bin are left alone. Shows a preview before moving anything.
// Run it directly (File > Scripts) or through the Smart Sort panel, which calls the SmartSort object.
var SmartSort = (function () {

    // ===== SETTINGS: edit these to fit how you work =====
    var BINS = {
        aroll:  "01 Footage/A-Roll",
        broll:  "01 Footage/B-Roll",
        music:  "02 Audio/Music",
        sfx:    "02 Audio/SFX",
        vo:     "02 Audio/Voiceover",
        audio:  "02 Audio/Other Audio",
        gfx:    "03 Graphics",
        image:  "04 Images",
        seq:    "05 Sequences",   // Premiere sequences
        comp:   "05 Comps",       // After Effects comps
        solid:  "06 Solids",
        other:  "99 Other"
    };

    // Keywords matched against the file name AND the folder path it was imported from.
    // So a clip from ".../B-Roll/clip01.mp4" goes to B-Roll even if its own name says nothing.
    var KEYWORDS = {
        sfx:   "sfx fx whoosh swoosh swish impact hit boom riser downer hit braam foley click pop ding glitch transition sweep stinger punch zap",
        vo:    "vo voiceover voice-over voice narration narrator dialog dialogue interview-audio lav lavalier mic",
        music: "music song track bgm soundtrack beat instrumental score loop epidemic artlist musicbed",
        aroll: "aroll a-roll a_roll interview talking talkinghead talking-head main cam-a cama presenter host podcast",
        broll: "broll b-roll b_roll cutaway insert drone aerial stock pexels pixabay shutterstock envato storyblocks artgrid timelapse slowmo slow-mo gopro dji",
        gfx:   "logo icon overlay lower-third lowerthird title watermark sticker emoji arrow gfx graphic frame border"
    };

    var EXT = {
        video: "mp4 mov avi mkv mxf m4v wmv webm mts m2ts r3d braw mpg mpeg 3gp insv",
        audio: "wav mp3 aac m4a aif aiff flac ogg wma",
        image: "jpg jpeg png tif tiff bmp gif webp heic exr dpx tga",
        gfx:   "psd ai eps svg mogrt aep prproj"
    };

    var SFX_MAX_SEC   = 10;  // unnamed audio this short or shorter = SFX
    var MUSIC_MIN_SEC = 90;  // unnamed audio this long or longer = Music
    var AROLL_MIN_SEC = 60;  // unnamed video with audio this long or longer = A-Roll, else B-Roll
    // =====================================================

    function words(list) {
        // match whole words, allowing -, _ or space between parts ("b-roll", "b_roll", "b roll")
        var parts = list.split(" ");
        for (var i = 0; i < parts.length; i++) parts[i] = parts[i].replace(/[-_]/g, "[-_ ]?");
        return new RegExp("(^|[^a-z])(" + parts.join("|") + ")([^a-z]|$)");
    }
    var RX = {};
    for (var k in KEYWORDS) RX[k] = words(KEYWORDS[k]);

    function extKind(name) {
        var ext = String(name).split(".").pop().toLowerCase();
        for (var kind in EXT) if ((" " + EXT[kind] + " ").indexOf(" " + ext + " ") !== -1) return kind;
        return "other";
    }

    // ---------- SmartScan results (smartsort.tsv written by smartscan.py) ----------
    var tsvCache = {};

    function parseTsv(text) {
        var lines = String(text).split(/\r?\n/), map = {};
        for (var i = 0; i < lines.length; i++) {
            if (!lines[i] || lines[i].charAt(0) === "#") continue;
            var c = lines[i].split("\t");
            if (c.length > 1) map[c[0].toLowerCase()] = c[1];
        }
        return map;
    }

    function loadTsv(dir) {
        if (typeof File === "undefined") return null;
        var f = new File(dir + "/smartsort.tsv");
        if (!f.exists) return null;
        f.encoding = "UTF-8";
        if (!f.open("r")) return null;
        var text = f.read();
        f.close();
        return parseTsv(text);
    }

    // Look for smartsort.tsv in the file's folder and every folder above it.
    function aiLookup(fsPath) {
        var p = String(fsPath).replace(/\\/g, "/"), dir = p.slice(0, p.lastIndexOf("/"));
        while (dir.length > 0) {
            if (!tsvCache.hasOwnProperty(dir)) tsvCache[dir] = loadTsv(dir);
            var map = tsvCache[dir], hit = map && map[p.slice(dir.length + 1).toLowerCase()];
            if (hit) return hit;
            var cut = dir.lastIndexOf("/");
            if (cut < 0) break;
            dir = dir.slice(0, cut);
        }
        return null;
    }

    var AI_OK = { audio: " music sfx vo audio ", video: " aroll broll " };

    // info: { path, kind ("video"|"audio"|"image"|"gfx"|"other"), dur (sec or -1),
    //         hasAudio (true|false|null), ai (SmartScan category or null) }
    // returns a key of BINS. Order: keyword in file name > SmartScan > keyword in folder > duration guess.
    function classify(info) {
        var p = String(info.path).toLowerCase().replace(/\\/g, "/");
        var name = p.split("/").pop(), folders = p.slice(0, p.length - name.length);
        var ai = info.ai && (AI_OK[info.kind] || "").indexOf(" " + info.ai + " ") !== -1 ? info.ai : null;

        if (info.kind === "audio") {
            var a = pick(name, ["sfx", "vo", "music"]) || ai || pick(folders, ["sfx", "vo", "music"]);
            if (a) return a;
            if (info.dur >= 0 && info.dur <= SFX_MAX_SEC) return "sfx";
            if (info.dur >= MUSIC_MIN_SEC) return "music";
            return "audio";
        }
        if (info.kind === "video") {
            var v = pick(name, ["aroll", "broll"]) || ai || pick(folders, ["aroll", "broll"]);
            if (v) return v;
            if (/^(dji|gx|gh|gopr)[_0-9]/.test(name)) return "broll"; // drone / GoPro file names
            if (info.hasAudio !== false && info.dur >= AROLL_MIN_SEC) return "aroll";
            return "broll";
        }
        if (info.kind === "image") return RX.gfx.test(name) ? "gfx" : "image";
        if (info.kind === "gfx") return "gfx";
        return "other";
    }

    function pick(text, keys) {
        for (var i = 0; i < keys.length; i++) if (RX[keys[i]].test(text)) return keys[i];
        return null;
    }

    // ---------- After Effects ----------
    function aeChild(parent, name) {
        for (var i = 1; i <= parent.numItems; i++) {
            var it = parent.item(i);
            if (it instanceof FolderItem && it.name === name) return it;
        }
        var f = app.project.items.addFolder(name);
        f.parentFolder = parent;
        return f;
    }

    function aePlan() {
        var proj = app.project, plan = [];
        for (var i = 1; i <= proj.numItems; i++) {
            var it = proj.item(i), key;
            if (it.parentFolder !== proj.rootFolder || it instanceof FolderItem) continue;
            if (it instanceof CompItem) key = "comp";
            else if (it.mainSource instanceof SolidSource) key = "solid";
            else if (!it.file) key = "other";
            else {
                var kind = extKind(it.file.name);
                if (it.mainSource.isStill && kind !== "gfx") kind = "image";
                else if (it.hasAudio && !it.hasVideo) kind = "audio";
                key = classify({ path: it.file.fsName, kind: kind, dur: it.duration, hasAudio: it.hasAudio,
                                 ai: aiLookup(it.file.fsName) });
            }
            plan.push({ item: it, key: key, path: it.file ? it.file.fsName : "" });
        }
        return plan;
    }

    function aeApply(plan) {
        app.beginUndoGroup("Smart Sort Imports");
        var cache = {};
        for (var i = 0; i < plan.length; i++) {
            var path = BINS[plan[i].key];
            if (!cache[path]) {
                var parts = path.split("/"), f = app.project.rootFolder;
                for (var j = 0; j < parts.length; j++) f = aeChild(f, parts[j]);
                cache[path] = f;
            }
            plan[i].item.parentFolder = cache[path];
        }
        app.endUndoGroup();
    }

    // ---------- Premiere Pro ----------
    var BIN = 2; // ProjectItemType.BIN

    function ppFind(parent, name) {
        for (var i = 0; i < parent.children.numItems; i++) {
            var c = parent.children[i];
            if (c.type === BIN && c.name === name) return c;
        }
        return null;
    }

    function ppChild(parent, name) {
        // createBin's return value differs across versions, so look it up again
        return ppFind(parent, name) || (parent.createBin(name), ppFind(parent, name));
    }

    function ppDuration(it) {
        try { return it.getOutPoint().seconds - it.getInPoint().seconds; } catch (e) { return -1; }
    }

    function ppPlan() {
        var kids = app.project.rootItem.children, plan = [];
        for (var i = 0; i < kids.numItems; i++) {
            var it = kids[i], key, path;
            if (it.type === BIN) continue;
            if (it.isSequence()) key = "seq";
            else if (!(path = it.getMediaPath())) key = "other"; // mattes, adjustment layers, bars & tone
            else key = classify({ path: path, kind: extKind(path), dur: ppDuration(it), hasAudio: null,
                                  ai: aiLookup(path) });
            plan.push({ item: it, key: key, path: path || "" });
        }
        return plan;
    }

    function ppApply(plan) {
        var cache = {};
        for (var i = 0; i < plan.length; i++) {
            var path = BINS[plan[i].key];
            if (!cache[path]) {
                var parts = path.split("/"), b = app.project.rootItem;
                for (var j = 0; j < parts.length; j++) b = ppChild(b, parts[j]);
                cache[path] = b;
            }
            plan[i].item.moveBin(cache[path]);
        }
    }

    // ---------- Shared ----------
    function isAE() { return BridgeTalk.appName === "aftereffects"; }

    function makePlan() {
        if (typeof BridgeTalk === "undefined" || !/^(aftereffects|premierepro)$/.test(BridgeTalk.appName))
            throw new Error("Run this in After Effects or Premiere Pro.");
        if (!app.project) throw new Error("Open a project first.");
        tsvCache = {}; // always read the latest SmartScan results
        return isAE() ? aePlan() : ppPlan();
    }

    // "bin<TAB>count" lines, sorted by bin
    function summary(plan) {
        var counts = {}, lines = [];
        for (var i = 0; i < plan.length; i++) counts[BINS[plan[i].key]] = (counts[BINS[plan[i].key]] || 0) + 1;
        for (var b in counts) lines.push(b + "\t" + counts[b]);
        return lines.sort();
    }

    function applyPlan(plan) {
        if (isAE()) aeApply(plan); else ppApply(plan);
        return plan.length;
    }

    // ---------- Panel API (CEP passes everything back as text) ----------
    function safe(fn) {
        return function () { try { return String(fn()); } catch (e) { return "ERROR: " + e.message; } };
    }

    function paths() {
        var plan = makePlan(), out = [];
        for (var i = 0; i < plan.length; i++) if (plan[i].path) out.push(plan[i].path);
        return out.join("\n");
    }

    // ---------- Standalone (File > Scripts > Run Script File) ----------
    function run() {
        var plan;
        try { plan = makePlan(); } catch (e) { alert(e.message); return; }
        if (!plan.length) { alert("Nothing to sort: no loose items at the top of the project."); return; }
        var lines = summary(plan);
        for (var i = 0; i < lines.length; i++) {
            var c = lines[i].split("\t");
            lines[i] = c[1] + "  →  " + c[0];
        }
        if (!confirm("Smart Sort will move " + plan.length + " item(s):\n\n" + lines.join("\n") + "\n\nGo ahead?")) return;
        alert("Done. Sorted " + applyPlan(plan) + " item(s).");
    }

    return {
        paths: safe(paths),                                                // media files to scan, one per line
        preview: safe(function () { return summary(makePlan()).join("\n"); }),
        apply: safe(function () { return applyPlan(makePlan()); }),        // re-plans so edits since preview are respected
        run: run,
        _test: { classify: classify, parseTsv: parseTsv }
    };
})();

if (typeof module !== "undefined") module.exports = SmartSort._test;       // node tests
else if (typeof SMARTSORT_PANEL === "undefined") SmartSort.run();           // run as a script
