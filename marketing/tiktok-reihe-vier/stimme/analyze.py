import os, json, sys, subprocess, wave, numpy as np
def load(p):
    w = wave.open(p); sr = w.getframerate(); x = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(np.float32) / 32768
    if w.getnchannels() == 2: x = x.reshape(-1, 2).mean(1)
    return x, sr
def f0stats(x, sr):
    fr = int(0.04 * sr); hop = int(0.01 * sr); out = []
    for i in range(0, len(x) - fr, hop):
        b = x[i:i + fr]
        if np.sqrt((b ** 2).mean()) < 0.03: continue
        b = b - b.mean(); c = np.correlate(b, b, 'full')[fr - 1:]
        lo, hi = int(sr / 420), int(sr / 65)
        k = lo + np.argmax(c[lo:hi])
        if c[k] > 0.5 * c[0]: out.append(sr / k)
    out = np.array(out)
    if len(out) < 5: return 0, 0
    st = np.log2(out); return float(np.median(out)), float(np.std(st) * 12)  # semitone std
def speech_dur(x, sr):
    fr = int(0.02 * sr); e = np.array([np.sqrt((x[i:i+fr]**2).mean()) for i in range(0, len(x)-fr, fr)])
    th = max(e.max() * 0.05, 0.005); idx = np.where(e > th)[0]
    return (idx[-1] - idx[0]) * 0.02 if len(idx) else 0
def asr(p):
    r = subprocess.run(["curl", "-s", "-X", "POST", "https://api.fish.audio/v1/asr", "-H", "Authorization: Bearer " + os.environ.get("FISH_API_KEY", "dummy"), "-F", f"audio=@{p}", "-F", "language=de", "-F", "ignore_timestamps=false"], capture_output=True, text=True)
    try: return json.loads(r.stdout)
    except Exception: return {"text": r.stdout[:200]}
if __name__ == "__main__":
    for p in sys.argv[1:]:
        x, sr = load(p); f0, sd = f0stats(x, sr); d = speech_dur(x, sr)
        peak = float(np.abs(x).max()); a = asr(p)
        print(f"{p}: dur {d:.2f}s f0 {f0:.0f}Hz var {sd:.1f}st peak {peak:.2f} | {a.get('text')}")
