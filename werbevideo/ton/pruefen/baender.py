import sys, numpy as np, soundfile as sf
from scipy import signal
bands=[63,125,250,500,1000,2000,4000,8000,16000]
for p in sys.argv[1:]:
    x,sr=sf.read(p,always_2d=True); m=x.mean(1)
    f,P=signal.welch(m,sr,nperseg=8192)
    out=[]
    for b in bands:
        lo,hi=b/2**0.5,b*2**0.5
        sel=(f>=lo)&(f<hi)
        out.append(10*np.log10(P[sel].sum()+1e-20))
    ref=out[4]
    print(f'{p:28s}', ' '.join(f'{b}:{o-ref:+5.1f}' for b,o in zip(bands,out)))
