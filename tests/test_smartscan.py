"""Tests for smartscan.py that need no ffmpeg and no AI model. Run: python -m unittest discover tests"""
import os
import sys
import tempfile
import threading
import time
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "extension", "scanner"))
import smartscan as s  # noqa: E402


class Rules(unittest.TestCase):
    def test_audio(self):
        self.assertEqual(s.classify_audio(0.9, 0.0, 20), "vo")
        self.assertEqual(s.classify_audio(0.0, 0.9, 120), "music")
        self.assertEqual(s.classify_audio(0.0, 0.6, 2), "sfx")      # short musical sting
        self.assertEqual(s.classify_audio(0.5, 0.7, 200), "music")  # song with vocals
        self.assertEqual(s.classify_audio(0.0, 0.0, 3), "sfx")
        self.assertEqual(s.classify_audio(0.0, 0.0, 300), "audio")  # long ambience

    def test_video(self):
        self.assertEqual(s.classify_video(0.8, 0.9, 30), "aroll")   # talking head
        self.assertEqual(s.classify_video(0.8, 0.0, 30), "broll")   # voice but nobody in shot
        self.assertEqual(s.classify_video(0.7, 0.0, 600), "aroll")  # long, mostly talking
        self.assertEqual(s.classify_video(0.0, 1.0, 30), "broll")   # face but silent


class Prefetch(unittest.TestCase):
    def test_keeps_order_and_limits_work_in_flight(self):
        live, peak, lock = [0], [0], threading.Lock()

        def work(x):
            with lock:
                live[0] += 1
                peak[0] = max(peak[0], live[0])
            time.sleep(0.01 * (5 - x % 5))  # finish out of order
            with lock:
                live[0] -= 1
            return x * 2

        out = []
        for v in s.prefetch(work, range(20), 3):
            out.append(v)
        self.assertEqual(out, [x * 2 for x in range(20)])
        self.assertLessEqual(peak[0], 4)  # 3 queued ahead + at most 1 being started


class Scan(unittest.TestCase):
    """scan() with ffmpeg and the model replaced by fakes: checks skipping, merging and the results file."""

    def setUp(self):
        self.dir = tempfile.mkdtemp()
        self.calls = []
        self._gather, self._ears = s.gather, s.Ears

        def fake_gather(path):
            self.calls.append(os.path.basename(path))
            if "broken" in path:
                return RuntimeError("bad file")
            return (120.0, path.endswith(".mp4"), ["chunk"], 0.9)

        class FakeEars:
            def scores(self, chunks):
                return 0.9, 0.0  # speech

        s.gather, s.Ears = fake_gather, FakeEars

    def tearDown(self):
        s.gather, s.Ears = self._gather, self._ears

    def touch(self, name):
        p = os.path.join(self.dir, name)
        os.makedirs(os.path.dirname(p), exist_ok=True)
        with open(p, "w") as f:
            f.write(name)
        return p

    def table(self):
        return s.load(os.path.join(self.dir, s.OUT))

    def test_scan_skip_and_merge(self):
        a, v, bad = self.touch("vo.wav"), self.touch("sub/talk.mp4"), self.touch("broken.wav")
        s.scan({self.dir: [a, v, bad]}, [None])
        t = self.table()
        self.assertEqual(t["vo.wav"][1], "vo")
        self.assertEqual(t["sub/talk.mp4"][1], "aroll")
        self.assertNotIn("broken.wav", t)  # failed files are left out, not guessed

        self.calls.clear()
        s.scan({self.dir: [a, v]}, [None])
        self.assertEqual(self.calls, [])  # unchanged files are not scanned again

        os.utime(a, (0, 0))  # file changed -> rescanned, other rows kept
        s.scan({self.dir: [a]}, [None])
        self.assertEqual(self.calls, ["vo.wav"])
        self.assertIn("sub/talk.mp4", self.table())

    def test_list_mode_groups_by_folder(self):
        a, v = self.touch("x/one.wav"), self.touch("y/two.mp4")
        self.touch("y/notes.txt")
        lst = os.path.join(self.dir, "list.txt")
        with open(lst, "w", encoding="utf-8") as f:
            f.write("\n".join([a, v, os.path.join(self.dir, "y", "notes.txt"), "C:/missing.wav"]))
        s.main(["--list", lst])
        self.assertEqual(list(s.load(os.path.join(self.dir, "x", s.OUT))), ["one.wav"])
        self.assertEqual(list(s.load(os.path.join(self.dir, "y", s.OUT))), ["two.mp4"])


if __name__ == "__main__":
    unittest.main()
