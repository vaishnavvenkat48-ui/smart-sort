/* Smart Sort panel: runs the AI scanner (Windows) and SortImports.jsx inside Premiere Pro / After Effects. */
(function () {
  "use strict";

  var cep = window.__adobe_cep__;                                     // CEP's built-in bridge, no CSInterface needed
  var nodeRequire = typeof require === "function" ? require : null;   // Node, enabled by --enable-nodejs
  var canScan = !!nodeRequire && typeof process !== "undefined" && process.platform === "win32";
  var $ = function (id) { return document.getElementById(id); };
  var HOSTS = { PPRO: "Premiere Pro", AEFT: "After Effects" };
  var COLORS = [[/a-roll/i, "#7c5cff"], [/b-roll/i, "#22d3ee"], [/music/i, "#f472b6"], [/sfx/i, "#fbbf24"],
                [/voice/i, "#34d399"], [/audio/i, "#a3a3a3"], [/graphic/i, "#fb923c"], [/image/i, "#60a5fa"],
                [/sequence|comp/i, "#c084fc"]];

  function extensionPath() {
    var p = decodeURI(cep.getSystemPath("extension")).replace(/^file:\/\//, "");
    return /^\/[A-Za-z]:/.test(p) ? p.slice(1) : p; // "/C:/..." -> "C:/..." on Windows
  }

  var ext = cep ? extensionPath() : "";
  // Re-read the JSX on every call so it is always loaded (and edits to it apply without restarting the app).
  var LOAD = "var SMARTSORT_PANEL = true; $.evalFile(" + JSON.stringify(ext + "/SortImports.jsx") + ");";

  function jsx(call) {
    return new Promise(function (resolve, reject) {
      if (!cep) return reject(new Error("Open this panel inside Premiere Pro or After Effects."));
      cep.evalScript(LOAD + call, function (res) {
        if (res === "EvalScript error." || /^ERROR: /.test(res)) reject(new Error(String(res).replace(/^ERROR: /, "")));
        else resolve(res);
      });
    });
  }

  function status(text, kind) { var s = $("status"); s.textContent = text; s.className = kind || ""; }
  function log(text) { var l = $("log"); l.textContent += text; l.scrollTop = l.scrollHeight; }
  function busy(on) { $("previewBtn").disabled = on; $("applyBtn").disabled = on; $("ai").disabled = on; }

  function progressLine(line) {
    var m = /^\[(\d+)\/(\d+)\]/.exec(line);
    if (m) {
      $("bar").style.width = (100 * m[1] / m[2]) + "%";
      status("Scanning clip " + m[1] + " of " + m[2] + "…");
    } else if (/first run|loading audio model|installing|to scan/i.test(line)) {
      status(line.trim());
    }
  }

  function scan(paths) {
    var cp = nodeRequire("child_process"), fs = nodeRequire("fs"), os = nodeRequire("os"), path = nodeRequire("path");
    var list = path.join(os.tmpdir(), "smartsort-list.txt"); // a file, not arguments: no command-line length limit
    fs.writeFileSync(list, paths, "utf8");
    var bat = path.join(ext, "scanner", "SmartScan.bat");
    return new Promise(function (resolve, reject) {
      var child = cp.spawn("cmd.exe", ["/d", "/s", "/c", '""' + bat + '" --list "' + list + '""'], {
        windowsVerbatimArguments: true, windowsHide: true,
        env: Object.assign({}, process.env, { SMARTSORT_NOPAUSE: "1", PYTHONUNBUFFERED: "1", PYTHONIOENCODING: "utf-8" })
      });
      var rest = "";
      child.stdout.on("data", function (d) {
        var lines = (rest + d.toString()).split(/\r?\n/);
        rest = lines.pop();
        lines.forEach(function (l) { log(l + "\n"); progressLine(l); });
      });
      child.stderr.on("data", function (d) { log(d.toString()); });
      child.on("error", reject);
      child.on("close", function (code) {
        if (rest) log(rest + "\n");
        if (code === 0) resolve();
        else reject(new Error("The AI scan failed (code " + code + "). See the scanner log below."));
      });
    });
  }

  function render(res) {
    var plan = $("plan"), rows = res ? res.split("\n") : [], total = 0;
    plan.textContent = "";
    rows.forEach(function (r) {
      var c = r.split("\t"), bin = c[0], parts = bin.split("/"), li = document.createElement("li");
      var color = (COLORS.filter(function (x) { return x[0].test(bin); })[0] || [0, "#666"])[1];
      var dot = document.createElement("span"), name = document.createElement("span"), count = document.createElement("span");
      dot.className = "dot"; dot.style.background = color;
      name.className = "name"; name.title = bin;
      if (parts.length > 1) {
        var small = document.createElement("small");
        small.textContent = parts.slice(0, -1).join(" / ") + " / ";
        name.appendChild(small);
      }
      name.appendChild(document.createTextNode(parts[parts.length - 1]));
      count.className = "count"; count.textContent = c[1];
      li.appendChild(dot); li.appendChild(name); li.appendChild(count);
      plan.appendChild(li);
      total += +c[1];
    });
    $("applyBtn").hidden = !total;
    if (total) status(total + " item(s) ready to sort.");
    else status("Nothing to sort: no loose items at the top of the project.");
  }

  async function preview() {
    busy(true);
    $("plan").textContent = "";
    $("applyBtn").hidden = true;
    try {
      if (canScan && $("ai").checked) {
        status("Finding clips…");
        var paths = await jsx("SmartSort.paths()");
        if (paths) {
          $("log").textContent = "";
          $("bar").style.width = "0";
          $("progress").hidden = false;
          await scan(paths);
        }
      }
      status("Planning…");
      render(await jsx("SmartSort.preview()"));
    } catch (e) {
      status(e.message, "error");
      if ($("log").textContent) $("logBox").open = true;
    } finally {
      busy(false);
      $("progress").hidden = true;
    }
  }

  async function apply() {
    busy(true);
    try {
      var n = await jsx("SmartSort.apply()");
      $("plan").textContent = "";
      $("applyBtn").hidden = true;
      status("Done. Sorted " + n + " item(s).", "done");
    } catch (e) {
      status(e.message, "error");
    } finally {
      busy(false);
    }
  }

  $("previewBtn").addEventListener("click", preview);
  $("applyBtn").addEventListener("click", apply);
  $("host").textContent = cep ? (HOSTS[JSON.parse(cep.getHostEnvironment()).appName] || "Adobe") : "Not in Adobe";
  if (!canScan) $("aiRow").hidden = true; // the scanner is Windows-only; sorting by name/length still works
})();
