import os, wave, numpy as np, json, subprocess, sys
TEMPO = 1.1
def load(p):
    w = wave.open(p); sr = w.getframerate(); x = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(np.float32) / 32768
    return x, sr
def save(p, x, sr):
    w = wave.open(p, 'wb'); w.setnchannels(1); w.setsampwidth(2); w.setframerate(sr)
    w.writeframes((np.clip(x, -1, 1) * 32767).astype(np.int16).tobytes()); w.close()
def squeeze(x, sr):
    fr = int(0.01 * sr); n = len(x) // fr
    e = np.array([np.sqrt((x[i*fr:(i+1)*fr] ** 2).mean()) for i in range(n)])
    th = max(e.max() * 0.04, 0.004); on = e > th
    idx = np.where(on)[0]; s, t = max(idx[0] - 3, 0), min(idx[-1] + 6, n)
    out = []; i = s
    while i < t:
        if not on[i]:
            j = i
            while j < t and not on[j]: j += 1
            L = j - i
            if L >= 30 and j < t:
                keep = int(30 + (L - 30) * 0.35)
                a = x[i*fr:(i + keep//2)*fr]; b = x[(j - (keep - keep//2))*fr:j*fr]
                # short crossfade on the cut
                cf = min(len(a), len(b), int(0.01 * sr))
                if cf:
                    ramp = np.linspace(1, 0, cf)
                    a = a.copy(); a[-cf:] = a[-cf:] * ramp + b[:cf] * (1 - ramp); b = b[cf:]
                out += [a, b]
            else:
                out.append(x[i*fr:j*fr])
            i = j
        else:
            j = i
            while j < t and on[j]: j += 1
            out.append(x[i*fr:j*fr]); i = j
    y = np.concatenate(out)
    f = int(0.008 * sr); y[:f] *= np.linspace(0, 1, f); y[-f:] *= np.linspace(1, 0, f)
    return y
def asr(p):
    r = subprocess.run(["curl", "-s", "-X", "POST", "https://api.fish.audio/v1/asr", "-H", "Authorization: Bearer " + os.environ.get("FISH_API_KEY", "dummy"), "-F", f"audio=@{p}", "-F", "language=de", "-F", "ignore_timestamps=false"], capture_output=True, text=True)
    return json.loads(r.stdout)
S = json.load(open('script.json'))
res = {}
for l in S:
    x, sr = load(f"d3_{l['id']}.wav")
    y = squeeze(x, sr); save(f"q_{l['id']}.wav", y, sr)
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", f"q_{l['id']}.wav", "-af", f"rubberband=tempo={TEMPO}:transients=smooth:formant=preserved", "-ar", "44100", f"p_{l['id']}.wav"], check=True)
    z, _ = load(f"p_{l['id']}.wav")
    a = asr(f"p_{l['id']}.wav")
    res[l['id']] = {"dur": len(z) / sr, "words": [{"w": s["text"], "s": s["start"], "e": s["end"]} for s in a.get("segments", [])], "text": a.get("text")}
    print(l['id'], f"{len(x)/sr:.2f} -> {len(z)/sr:.2f}s", "|", a.get("text"))
json.dump(res, open("words.json", "w"), ensure_ascii=False, indent=1)
print("total speech", round(sum(v["dur"] for v in res.values()), 2))
