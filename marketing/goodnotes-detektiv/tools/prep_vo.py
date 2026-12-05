# Wählt die Takes, schneidet Stille, beschleunigt den Detektiv leicht, gleicht Lautheit an,
# legt die Zeilen auf die Zeitachse und schreibt timeline.json (Start, Dauer, Wörter, Mund-Hüllkurve).
import json,subprocess,numpy as np,sys,os
from faster_whisper import WhisperModel
ROOT=os.path.dirname(os.path.abspath(__file__))+"/.."
A=ROOT+"/audio"
SR=48000;FPS=30
PICK={"S1":"S1_t1","D1":"D1_t2","D2":"D2_t1","D3":"D3_t1","D4":"D4_t1","D5a":"D5a_t2","D5b":"D5b_t2","D5c":"D5c_t1","D5d":"D5d_t1","D6":"D6_t1","D7":"D7_t2"}
START={"S1":0.20,"D1":2.85,"D2":5.55,"D3":10.55,"D4":14.35,"D5a":18.85,"D5b":21.65,"D5c":23.65,"D5d":27.30,"D6":29.50,"D7":34.70}
lines=json.load(open(A+"/vo_takes/lines.json"))
def proc(src,dst,tempo):
    af="silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.03,areverse,silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.08,areverse"
    if tempo!=1: af+=f",atempo={tempo}"
    af+=",loudnorm=I=-17:TP=-2:LRA=9"
    subprocess.run(["ffmpeg","-v","error","-y","-i",src,"-af",af,"-ar",str(SR),"-ac","1",dst],check=True)
def load(f,sr=SR):
    raw=subprocess.run(["ffmpeg","-v","error","-i",f,"-ac","1","-ar",str(sr),"-f","f32le","-"],capture_output=True).stdout
    return np.frombuffer(raw,np.float32)
m=WhisperModel("small",device="cpu",compute_type="int8",download_root="/tmp/claude-0/s/465510214029/scratchpad/wmodels")
out={"fps":FPS,"lines":[]}
for k,take in PICK.items():
    dst=f"{A}/vo/{k}.wav"
    proc(f"{A}/vo_takes/{take}.wav",dst,1.0 if k in ("S1","D1") else 1.08)
    x=load(dst); dur=len(x)/SR
    x16=load(dst,16000)
    segs,_=m.transcribe(x16,language="de",beam_size=5,word_timestamps=True)
    words=[]
    for s in segs:
        for w in s.words: words.append({"w":w.word.strip(),"s":round(w.start,3),"e":round(w.end,3)})
    import re
    sw=lines[k].replace(" Punkt com",".com").replace("deine Handschrift.com","deinehandschrift.com").split()
    tmp=[]
    for w in sw:
        if w in ("–","…") and tmp: tmp[-1]+=(" –" if w=="–" else "…")
        else: tmp.append(w)
    sw=tmp
    if len(sw)==len(words):
        sub=[{"w":a,"s":b["s"],"e":b["e"]} for a,b in zip(sw,words)]
    else:
        t0,t1=words[0]["s"],words[-1]["e"]; L=sum(len(w)+1 for w in sw); c=0; sub=[]
        for w in sw:
            a=t0+(t1-t0)*c/L; c+=len(w)+1; sub.append({"w":w,"s":round(a,3),"e":round(t0+(t1-t0)*c/L,3)})
    # Mund-Hüllkurve pro Frame (RMS, 0..1)
    hop=SR//FPS; env=[]
    for i in range(0,len(x),hop):
        seg=x[i:i+hop]; env.append(float(np.sqrt((seg**2).mean())) if len(seg) else 0)
    env=np.array(env); env=np.clip(env/ (np.percentile(env,95)+1e-6),0,1)
    out["lines"].append({"id":k,"who":"student" if k=="S1" else "detective","text":lines[k],"start":START[k],"dur":round(dur,3),"words":sub,"asr":" ".join(w["w"] for w in words),"env":[round(v,3) for v in env]})
    print(f"{k}: {START[k]:5.2f} → {START[k]+dur:5.2f}  ({dur:.2f}s)  {' '.join(w['w'] for w in sub)}  [n={len(sw)}/{len(words)}]")
for a,b in zip(out["lines"],out["lines"][1:]):
    if a["start"]+a["dur"]>b["start"]-0.08: print("ÜBERLAPPUNG",a["id"],b["id"],round(a["start"]+a["dur"]-b["start"],2))
json.dump(out,open(ROOT+"/src/timeline_vo.json","w"),ensure_ascii=False)
