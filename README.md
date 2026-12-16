<p align="center">
  <img src="docs/banner.svg" alt="Smart Sort: AI that hears and sees your media, then files it for you" width="100%">
</p>

<p align="center">
  <a href="../../actions/workflows/test.yml"><img alt="tests" src="https://github.com/vaishnavvenkat48-ui/smart-sort/actions/workflows/test.yml/badge.svg"></a>
  <img alt="Premiere Pro" src="https://img.shields.io/badge/Premiere%20Pro-2022%2B-9999FF?logo=adobepremierepro&logoColor=white">
  <img alt="After Effects" src="https://img.shields.io/badge/After%20Effects-2022%2B-9999FF?logo=adobeaftereffects&logoColor=white">
  <img alt="Windows" src="https://img.shields.io/badge/AI%20scan-Windows-0078D6?logo=windows&logoColor=white">
  <a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/license-MIT-22d3ee"></a>
</p>

<p align="center">
  <b>Stop dragging clips into bins.</b> Smart Sort listens to your audio and looks at your footage,<br>
  then files everything into <b>A-Roll, B-Roll, Music, SFX, Voiceover, Graphics</b> and more, in one click.
</p>

<p align="center">
  <a href="../../releases/latest"><img alt="Download Smart Sort" src="https://img.shields.io/badge/%E2%AC%87%20Download-Smart%20Sort%201.0-7c5cff?style=for-the-badge"></a>
</p>

<p align="center">
  <a href="#install">Install</a> ·
  <a href="#use-it">Use it</a> ·
  <a href="#how-it-decides">How it decides</a> ·
  <a href="#speed">Speed</a> ·
  <a href="#customise">Customise</a> ·
  <a href="#faq">FAQ</a>
</p>

<p align="center">
  <img src="docs/before-after.svg" alt="Before: 12 loose files in the project panel. After: the same files filed into A-Roll, B-Roll, Music, SFX, Voiceover, Graphics, Images and Sequences bins." width="100%">
</p>

---

<table>
<tr>
<td width="330" valign="top"><img src="docs/panel.png" alt="The Smart Sort panel showing a preview of 63 clips sorted into bins" width="320"></td>
<td valign="top">

### What it does

- 🎙️ **Hears** every clip: an AudioSet AI model scores speech, music and sound effects.
- 👀 **Sees** every video: face detection spots talking heads (A-roll) vs cutaways (B-roll).
- 🗂️ **Files** loose items into tidy, numbered bins, with a **preview before anything moves**.
- 🔁 **Remembers** results: unchanged files are never scanned twice.
- ⚡ **Fast**: uses your NVIDIA GPU automatically, and decodes clips in parallel.
- 🧩 Works as a **panel** in Premiere Pro and After Effects, or as a **plain `.jsx` script**.
- 🔒 Runs **100% on your PC**. No uploads, no accounts, no cost.

</td>
</tr>
</table>

## The bins

```
📁 01 Footage / A-Roll        talking heads, interviews, presenter shots
📁 01 Footage / B-Roll        cutaways, drone, stock, anything without someone talking to camera
📁 02 Audio / Music           songs, beds, soundtracks
📁 02 Audio / SFX             whooshes, hits, risers, stingers, short sounds
📁 02 Audio / Voiceover       narration and dialogue recordings
📁 02 Audio / Other Audio     long ambience and room tone
📁 03 Graphics                logos, overlays, PSD / AI / SVG / MOGRT
📁 04 Images                  photos and stills
📁 05 Sequences / 05 Comps    your timelines
📁 06 Solids                  (After Effects)
📁 99 Other                   everything else
```

Only items **loose at the top of the project** are moved. Bins you already organised are never touched.

## Install

> **Needs:** Windows · Premiere Pro or After Effects 2022 or newer · [Python 3.10+](https://www.python.org/downloads/) (tick *Add python.exe to PATH*) · [ffmpeg](https://www.gyan.dev/ffmpeg/builds/) (`winget install Gyan.FFmpeg`)

1. **[Download the latest release](../../releases/latest)** and unzip it.
2. Double-click **`install.bat`**. It asks where to keep the AI scanner. Type a folder on a roomy drive (for example `E:\SmartSort-AI`) to keep it off C:.
3. Restart Premiere Pro / After Effects and open **Window → Extensions → Smart Sort**.

The first AI scan sets itself up in that folder: a one-time download of about 1.3 GB, or about 3.7 GB with the GPU build. Downloads and temp files go there too, so C: only holds the 70 KB panel.

## Use it

1. Import your media as usual.
2. Press **Preview sort**. With **AI scan** on, the panel scans the new clips first and shows live progress.
3. Check the preview and press **Sort now**.

In After Effects, a single **Ctrl+Z** undoes the whole sort.

<details>
<summary><b>Prefer a plain script? (no panel)</b></summary>

`extension/SortImports.jsx` works on its own:

- **After Effects:** *File → Scripts → Run Script File…* and pick `SortImports.jsx`.
- **Premiere Pro:** run it from the VS Code *ExtendScript Debugger*.

To use the AI results without the panel, drag your footage folder onto `extension/scanner/SmartScan.bat` first.
</details>

## How it decides

```mermaid
flowchart LR
    A[Loose item] --> B{Keyword in<br>file name?}
    B -- "whoosh_01.wav" --> R[That bin]
    B -- no --> C{AI scan<br>result?}
    C -- yes --> R
    C -- no --> D{Keyword in<br>folder name?}
    D -- "…/B-Roll/clip.mp4" --> R
    D -- no --> E[Guess from length<br>and audio]
    E --> R
```

| The AI hears / sees | Becomes |
|---|---|
| Speech **and** a face in shot | **A-Roll** |
| Long clip (1 min+) that is mostly talking | **A-Roll** |
| Any other video | **B-Roll** |
| Music, over 8 s | **Music** |
| Music, 8 s or shorter (sting, logo sound) | **SFX** |
| Speech, no video | **Voiceover** |
| Other sounds up to 30 s / longer | **SFX** / **Other Audio** |

A keyword in the **file name** always wins, so you can force any clip: name it `broll_…`, `sfx_…`, `vo_…` or `music_…`.

## Speed

24 clips (speech, music and video) on a laptop with an RTX 4060:

| | Time | Per clip |
|---|---:|---:|
| First version (big model, one file at a time) | 78.5 s | 3.3 s |
| Faster model + parallel decoding, **CPU** | 32.5 s | 1.4 s |
| Same, **GPU** (installed automatically on NVIDIA) | **15.8 s** | **0.7 s** |

Clip length barely matters, because only 3 short audio samples and 8 frames are checked per clip. Four 10-minute clips scan in 9.3 s. Re-scans of unchanged files take 0.3 s.

## Customise

Everything lives at the top of two files:

- **`extension/SortImports.jsx`**: bin names, keyword lists, the length rules.
- **`extension/scanner/smartscan.py`**: AI thresholds (speech, music, face), number of samples per clip.

After editing, run `install.bat` again to update the panel. The AI setup is kept.

## FAQ

<details>
<summary><b>Is anything uploaded?</b></summary>
No. The AI model is downloaded once from Hugging Face and runs on your machine.
</details>

<details>
<summary><b>Why does install.bat change a registry setting?</b></summary>
Adobe only loads signed extensions unless <code>PlayerDebugMode</code> is on (<code>HKCU\Software\Adobe\CSXS.&lt;version&gt;</code>). That is how every free, unsigned panel is installed. It only affects your user account.
</details>

<details>
<summary><b>A clip landed in the wrong bin.</b></summary>
Open <i>Scanner log</i> in the panel to see the scores for each clip, then rename the file with a keyword, or tune the thresholds in <code>smartscan.py</code>. Faces in profile or in the dark can be missed, so lower <code>FACE_MIN</code> if A-roll lands in B-roll.
</details>

<details>
<summary><b>Mac?</b></summary>
Sorting by name, folder and length works on Mac. The AI scanner is Windows-only for now, so the panel hides that switch on Mac.
</details>

<details>
<summary><b>Uninstall</b></summary>
Delete <code>%APPDATA%\Adobe\CEP\extensions\SmartSort</code>.
</details>

## Development

```powershell
node tests/test_sort.js                 # sorting rules (JSX)
python -m unittest discover tests -v    # scanner (no model or ffmpeg needed)
```

```
extension/
├── CSXS/manifest.xml     panel definition (Premiere Pro + After Effects)
├── index.html, panel.*   panel UI
├── SortImports.jsx       the sorter: panel API and standalone script
└── scanner/              SmartScan: ffmpeg + AudioSet transformer + OpenCV faces
install.bat               copies the panel and enables unsigned extensions
tests/                    unit tests, run on every push
```

## License

[MIT](LICENSE)
