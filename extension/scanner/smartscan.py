"""SmartScan: listens to and looks at your media so Smart Sort can sort it by content.

    python smartscan.py <footage folder> [<more folders> ...]
    python smartscan.py --list <text file with one media path per line>

Writes smartsort.tsv next to the media (one line per file: category + scores).
SortImports.jsx / the Smart Sort panel find that file automatically.
Already-scanned files are skipped unless they changed. Needs ffmpeg + ffprobe on PATH.
"""
import json
import os
import subprocess
import sys
import warnings
from collections import deque
from concurrent.futures import ThreadPoolExecutor

import cv2
import numpy as np

AUDIO_EXT = {".wav", ".mp3", ".aac", ".m4a", ".aif", ".aiff", ".flac", ".ogg", ".wma"}
VIDEO_EXT = {".mp4", ".mov", ".avi", ".mkv", ".mxf", ".m4v", ".wmv", ".webm", ".mts", ".m2ts", ".mpg", ".mpeg", ".3gp"}

# ===== tuning =====
SPEECH_MIN = 0.35   # speech score above this = someone is talking
MUSIC_MIN = 0.35    # music score above this = music
FACE_MIN = 0.30     # share of sampled frames with a clear face to call it a talking head
STING_MAX_SEC = 8   # musical audio this short or shorter = SFX (sting), not a music track
SFX_MAX_SEC = 30    # non-speech, non-music audio up to this long = SFX, longer = "Other Audio" (ambience etc.)
AUDIO_WINDOWS = 3   # 10-second chunks listened to per file (start / middle / end)
FACE_FRAMES = 8     # frames looked at per video
WORKERS = 4         # files decoded in parallel while the model runs
# ==================

# AudioSet classifier (speech, music and ~500 sound types). The 16x16 variant has ~2.4x fewer patches
# than the 10x10 one, so it runs much faster on CPU for a small accuracy cost.
MODEL = "MIT/ast-finetuned-audioset-16-16-0.442"
SPEECH_LABELS = {"Speech", "Male speech, man speaking", "Female speech, woman speaking",
                 "Child speech, kid speaking", "Conversation", "Narration, monologue"}
OUT = "smartsort.tsv"
HEADER = "#smartsort v1\tpath\tcategory\tsize\tmtime\tspeech\tmusic\tface"
warnings.filterwarnings("ignore", message="At least one mel filter")  # harmless, comes from the 16x16 model's config
NO_WINDOW = getattr(subprocess, "CREATE_NO_WINDOW", 0)  # no console pop-ups when run from the panel


def run(cmd):
    return subprocess.run(cmd, capture_output=True, check=True, creationflags=NO_WINDOW).stdout


def probe(path):
    info = json.loads(run(["ffprobe", "-v", "error", "-show_entries", "format=duration:stream=codec_type",
                           "-of", "json", path]))
    kinds = {s.get("codec_type") for s in info.get("streams", [])}
    return float(info.get("format", {}).get("duration") or 0), "audio" in kinds, "video" in kinds


def centers(dur, n):
    return [dur * (i + 0.5) / n for i in range(n)] if dur > 0 else [0.0]


def audio_at(path, t, sec=10.0):
    raw = run(["ffmpeg", "-nostdin", "-v", "error", "-ss", f"{max(0.0, t - sec / 2):.3f}", "-t", str(sec),
               "-i", path, "-vn", "-ac", "1", "-ar", "16000", "-f", "f32le", "-"])
    return np.frombuffer(raw, np.float32)


def frame_at(path, t):
    png = run(["ffmpeg", "-nostdin", "-v", "error", "-ss", f"{t:.3f}", "-i", path, "-frames:v", "1",
               "-vf", "scale=640:-2", "-f", "image2pipe", "-vcodec", "png", "-"])
    return cv2.imdecode(np.frombuffer(png, np.uint8), cv2.IMREAD_GRAYSCALE) if png else None


FACES = cv2.CascadeClassifier(cv2.data.haarcascades + "haarcascade_frontalface_default.xml")


def face_share(path, dur):
    hits, seen = 0, 0
    for t in centers(dur, FACE_FRAMES):
        img = frame_at(path, t)
        if img is None:
            continue
        seen += 1
        side = int(img.shape[1] * 0.08)  # a face at least 8% of frame width = someone in shot, not a crowd
        hits += len(FACES.detectMultiScale(img, 1.1, 6, minSize=(side, side))) > 0
    return hits / seen if seen else 0.0


class Ears:
    """Speech / music scores (0-1) for a list of audio chunks."""

    def __init__(self):
        import torch
        from transformers import ASTFeatureExtractor, ASTForAudioClassification
        self.torch = torch
        self.dev = "cuda" if torch.cuda.is_available() else "cpu"
        self.fe = ASTFeatureExtractor.from_pretrained(MODEL)
        self.model = ASTForAudioClassification.from_pretrained(MODEL).to(self.dev).eval()
        if self.dev == "cuda":
            self.model.half()
        labels = self.model.config.id2label
        self.speech_ids = [i for i, n in labels.items() if n in SPEECH_LABELS]
        self.music_id = next(i for i, n in labels.items() if n == "Music")

    def scores(self, chunks):
        chunks = [c for c in chunks if len(c) >= 16000 // 2]  # ignore chunks under half a second
        if not chunks:
            return 0.0, 0.0
        x = self.fe(chunks, sampling_rate=16000, return_tensors="pt")["input_values"].to(self.dev)
        with self.torch.inference_mode():
            logits = self.model(x.half() if self.dev == "cuda" else x).logits.float()
        p = self.torch.sigmoid(logits).cpu().numpy().mean(axis=0)  # multi-label probs, averaged over chunks
        return float(p[self.speech_ids].max()), float(p[self.music_id])


def classify_audio(speech, music, dur):
    if music >= MUSIC_MIN and music >= speech:
        return "music" if dur > STING_MAX_SEC else "sfx"  # chimes, stingers, logo sounds
    if speech >= SPEECH_MIN:
        return "vo"
    return "sfx" if dur <= SFX_MAX_SEC else "audio"


def classify_video(speech, face, dur):
    if speech >= SPEECH_MIN and face >= FACE_MIN:
        return "aroll"  # talking head
    if speech >= 0.6 and dur >= 60:
        return "aroll"  # long clip that is mostly talking (side angle, podcast)
    return "broll"


def gather(path):
    """Everything that needs ffmpeg, done in a worker thread. Returns (dur, is_video, chunks, face) or an error."""
    try:
        dur, has_audio, has_video = probe(path)
        is_video = has_video and os.path.splitext(path)[1].lower() in VIDEO_EXT
        chunks = [audio_at(path, t) for t in centers(dur, AUDIO_WINDOWS)] if has_audio else []
        return dur, is_video, chunks, face_share(path, dur) if is_video else 0.0
    except Exception as e:  # one bad file must not stop the whole scan
        return e


def prefetch(fn, items, ahead):
    """Like map(fn, items) but runs up to `ahead` calls in threads, in order, without loading everything at once."""
    with ThreadPoolExecutor(ahead) as pool:
        futs = deque()
        for it in items:
            futs.append(pool.submit(fn, it))
            if len(futs) > ahead:
                yield futs.popleft().result()
        while futs:
            yield futs.popleft().result()


def load(out_path):
    old = {}
    if os.path.exists(out_path):
        with open(out_path, encoding="utf-8") as f:
            for line in f:
                c = line.rstrip("\n").split("\t")
                if not line.startswith("#") and len(c) >= 7:
                    old[c[0]] = c
    return old


def save(out_path, rows):
    tmp = out_path + ".tmp"
    with open(tmp, "w", encoding="utf-8", newline="\n") as f:
        f.write(HEADER + "\n")
        for r in rows.values():
            f.write("\t".join(r) + "\n")
    os.replace(tmp, out_path)  # never leave a half-written results file


def scan(groups, ears_box):
    """groups: {folder: [media files under it]}. Results go to <folder>/smartsort.tsv, merged with earlier scans."""
    jobs, tables = [], {}
    for root, files in groups.items():
        out_path = os.path.join(root, OUT)
        rows = tables[out_path] = load(out_path)
        for path in sorted(files):
            rel = os.path.relpath(path, root).replace("\\", "/")
            st = os.stat(path)
            stamp = [str(st.st_size), str(int(st.st_mtime))]
            if rel in rows and rows[rel][2:4] == stamp:
                continue  # unchanged since last scan
            jobs.append((out_path, rel, path, stamp))
    print(f"{len(jobs)} file(s) to scan")

    done = 0
    for (out_path, rel, path, stamp), got in zip(jobs, prefetch(gather, [j[2] for j in jobs], WORKERS)):
        done += 1
        if isinstance(got, Exception):
            print(f"[{done}/{len(jobs)}] SKIPPED {rel}: {got}")
            continue
        dur, is_video, chunks, face = got
        speech = music = 0.0
        if chunks:
            if ears_box[0] is None:
                print("Loading audio model (first time downloads ~350 MB)...")
                ears_box[0] = Ears()
            speech, music = ears_box[0].scores(chunks)
        cat = classify_video(speech, face, dur) if is_video else classify_audio(speech, music, dur)
        tables[out_path][rel] = [rel, cat, *stamp, f"{speech:.2f}", f"{music:.2f}", f"{face:.2f}"]
        print(f"[{done}/{len(jobs)}] {rel} -> {cat}  (speech {speech:.2f}, music {music:.2f}, face {face:.2f})")

    for out_path, rows in tables.items():
        save(out_path, rows)
    print(f"Done. Results saved in {len(tables)} folder(s).")


def is_media(path):
    ext = os.path.splitext(path)[1].lower()
    return ext in AUDIO_EXT or ext in VIDEO_EXT


def main(argv):
    groups = {}
    if argv[:1] == ["--list"] and len(argv) == 2:
        # files from the panel: one results file per media folder
        with open(argv[1], encoding="utf-8") as f:
            for p in (line.strip() for line in f):
                if p and is_media(p) and os.path.isfile(p):
                    groups.setdefault(os.path.dirname(os.path.abspath(p)), []).append(os.path.abspath(p))
    elif argv and argv[0] != "--list":
        for root in argv:
            if not os.path.isdir(root):
                print(f"Not a folder: {root}")
                continue
            root = os.path.abspath(root)
            groups[root] = [os.path.join(d, n) for d, _, names in os.walk(root) for n in names if is_media(n)]
    else:
        sys.exit(__doc__)
    scan(groups, [None])  # model loads once, and only if some file has audio


if __name__ == "__main__":
    main(sys.argv[1:])
