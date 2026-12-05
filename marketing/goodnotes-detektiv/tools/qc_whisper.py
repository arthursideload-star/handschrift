# Hörprobe per Spracherkennung: transkribiert die Takes (audio/vo_takes/*_t*.wav) oder eine fertige Datei
# und vergleicht mit dem Skript. So fällt auf, wenn ein Wort verschluckt oder falsch betont wird
# (z. B. „deinehandschrift.com“) oder Geräusche die Stimme überdecken.
#   python3 tools/qc_whisper.py                 → alle Takes, schreibt audio/vo_takes/check.json
#   python3 tools/qc_whisper.py out/goodnotes-detektiv_1080x1920.mp4   → Transkript des fertigen Videos
# Braucht faster-whisper (Modell „small“, int8, CPU). Modellordner über WHISPER_MODELS.
import sys, os, subprocess, json, glob, difflib, re
import numpy as np
from faster_whisper import WhisperModel

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
TAKES = os.path.join(ROOT, 'audio', 'vo_takes')
m = WhisperModel("small", device="cpu", compute_type="int8", download_root=os.environ.get("WHISPER_MODELS"))


def load(f):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", f, "-ac", "1", "-ar", "16000", "-f", "f32le", "-"],
                         capture_output=True).stdout
    return np.frombuffer(raw, np.float32)


def norm(s):
    s = s.lower().replace("punkt com", ".com").replace(".com", " com").replace("-", " ")
    return re.sub(r"[^a-zäöüß ]", "", s)


if len(sys.argv) > 1:
    segs, _ = m.transcribe(load(sys.argv[1]), language="de", beam_size=5, word_timestamps=False)
    for s in segs:
        print(f"{s.start:6.2f}–{s.end:6.2f}  {s.text.strip()}")
    sys.exit()

lines = json.load(open(os.path.join(TAKES, "lines.json")))
res = {}
for f in sorted(glob.glob(os.path.join(TAKES, "*_t*.wav"))):
    name = os.path.basename(f)
    k = name.split("_t")[0]
    x = load(f)
    idx = np.where(np.abs(x) > 0.01)[0]
    speech = (idx[-1] - idx[0]) / 16000 if len(idx) else 0
    segs, _ = m.transcribe(x, language="de", beam_size=5)
    t = " ".join(s.text.strip() for s in segs)
    r = difflib.SequenceMatcher(None, norm(lines[k]), norm(t)).ratio()
    res[name] = (k, speech, r, t)
    print(f"{name:12s} {speech:5.2f}s Treffer={r:.2f} | {t}")
json.dump(res, open(os.path.join(TAKES, "check.json"), "w"), ensure_ascii=False, indent=1)
