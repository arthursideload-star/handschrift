"""Bausteine für die Szenen mit Zack (js/szenen/*.json, abgespielt von js/szene.js).

    python3 scripts/szenen/bauen.py            schreibt js/szenen/*.json
    python3 scripts/szenen/bauen.py --design D  schreibt zusätzlich die Artboards für Claude Design nach D

Eine Szene ist 390 × 844 groß. Jede Bewegung ist eine CSS-Animation über die ganze Länge der Szene; der letzte Schritt ist
zugleich das fertige Bild. So sieht man bei „Bewegung reduzieren“ sofort das Ergebnis (s.k), und Vorspulen ist möglich.
Zack kommt aus js/zack-rig.js, nie von Hand gezeichnet. Regeln: MASKOTTCHEN.md
"""
import json, math, os, random, re, subprocess
ROOT=os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
RIG=json.loads(subprocess.run(['node','--input-type=module','-e',"import {RIG} from './js/zack-rig.js';process.stdout.write(JSON.stringify(RIG))"],cwd=ROOT,capture_output=True,text=True,check=True).stdout)
DESIGN=None  # Ordner für Claude Design, siehe bauen.py
# Was ein Knopf bedeutet (data-wahl): darauf hört, wer die Szene abspielt
WAHL={'Mit Pro weiterschreiben':'pro','Bis {{ month }} warten':'warten','Jetzt kündigen':'kuendigen','Testwoche abbrechen':'abbrechen','Ersten Text schreiben':'schreiben','Schrift ansehen':'ansehen'}
INK,BLUE,DARK,HELL,ROSA,ROSAD,GELB,SKY,PAPER,PANEL,SILB='#1d2433','#2b4acb','#2139a8','#6f8af0','#f4a3a8','#e5868f','#f5c542','#dfe6fb','#f4f2ec','#fffefb','#d3d8e2'
OUT='cubic-bezier(.16,1,.3,1)';IN='cubic-bezier(.5,0,.9,.4)';IO='cubic-bezier(.65,0,.35,1)';BACK='cubic-bezier(.34,1.56,.64,1)'
UP='cubic-bezier(.2,.75,.45,1)';DOWN='cubic-bezier(.55,0,.8,.35)';HOLD='step-end';LIN='linear'
CAV="Caveat, 'Segoe Print', cursive"
class Scene:
    def __init__(s,name,title,D): s.name,s.title,s.D=name,title,D; s.css=[];s.n=0;s.vals='';s.extra='';s.state='';s.props={};s.app=[];s.karte=''
    def k(s,frames,base=''):
        """frames: (ms, css[, easing bis zum nächsten]); letzter Frame = fertiges Bild"""
        s.n+=1; c=f'k{s.n}'; f=sorted(frames,key=lambda x:x[0]); D=s.D
        assert f[-1][0]<=D,(s.name,f[-1][0]); out=[]
        if f[0][0]>0: out.append((0,f[0][1],LIN))
        out+= [(x[0],x[1],x[2] if len(x)>2 else OUT) for x in f]
        if f[-1][0]<D: out.append((D,f[-1][1],LIN))
        kf=''.join(f'{t/D*100:.3f}%{{{css};animation-timing-function:{e}}}' for t,css,e in out)
        s.css.append(f'@keyframes {c}{{{kf}}}\n.{c}{{{base}{f[-1][1]};animation:{c} {D}ms linear both}}'); return c
    def loop(s,frames,ms,delay=None,base=''):
        s.n+=1;c=f'k{s.n}'; kf=''.join(f'{p}%{{{css}}}' for p,css in frames)
        s.css.append(f'@keyframes {c}{{{kf}}}\n.{c}{{{base}animation:{c} {ms}ms ease-in-out {s.D if delay is None else delay}ms infinite}}'); return c
    def rise(s,t,y=16,d=420): return s.k([(t,f'opacity:0;transform:translateY({y}px)'),(t+d,'opacity:1;transform:none')])
    def pop(s,t,d=420,frm=.4,rot=0): return s.k([(t,f'opacity:0;transform:scale({frm}) rotate({rot}deg)',BACK),(t+d,'opacity:1;transform:none')])
    def wipe(s,t,d=520): return s.k([(t,'clip-path:inset(-30% 100% -30% -5%)',IO),(t+d,'clip-path:inset(-30% -8% -30% -5%)')])
    def at(s,t,on=True): return s.k([(0,'opacity:0',HOLD),(t,'opacity:1')]) if on else s.k([(0,'opacity:1',HOLD),(t,'opacity:0')])
    def between(s,a,b): return s.k([(0,'opacity:0',HOLD),(a,'opacity:1',HOLD),(b,'opacity:0')])
def split(arms):
    i=arms.index('<path',5); # Arm L = path + g ; Arm R ab dem zweiten Armpfad (stroke-width 9.5)
    m=[x.start() for x in re.finditer(r'<path d="M(?:72|74|168|166) ',arms)]; return arms[:m[1]],arms[m[1]:]
def zack(s,size,seq,wave=None,swing=True,bob=True,shadow=False,over=True):
    """seq: [(t,pose,face|None)] – ein Körper, wechselnde Arme und Gesichter"""
    g='';ov='';rots=[]
    for i,(t,p,face) in enumerate(seq):
        P=RIG['poses'][p];F=RIG['faces'][face or P['face']];end=seq[i+1][0] if i+1<len(seq) else None;last=end is None
        if len(seq)==1: vis=''
        elif last: vis=s.at(t)
        elif t<=0: vis=s.at(end,False)
        else: vis=s.between(t,end)
        L,R=split(P['arms']); lc=rc=''
        if swing and t>0:
            lc=s.k([(t,'transform:rotate(-38deg)',BACK),(t+340,'transform:none')],'transform-box:view-box;transform-origin:72px 118px;')
            rc=s.k([(t,'transform:rotate(38deg)',BACK),(t+340,'transform:none')],'transform-box:view-box;transform-origin:168px 116px;')
        wv=''
        if last and wave: wv=s.loop([(0,'transform:none'),(25,'transform:rotate(-9deg)'),(50,'transform:none'),(75,'transform:rotate(-9deg)'),(100,'transform:none')] if wave=='R' else [(0,'transform:none'),(50,'transform:rotate(7deg)'),(100,'transform:none')],1100 if wave=='R' else 700,s.D-600,'transform-box:view-box;transform-origin:168px 116px;')
        eyes=F['eyes']
        if last and F.get('blink'):
            a=s.loop([(0,'opacity:1'),(95.9,'opacity:1'),(96,'opacity:0'),(99.4,'opacity:0'),(99.5,'opacity:1'),(100,'opacity:1')],3800);b=s.loop([(0,'opacity:0'),(95.9,'opacity:0'),(96,'opacity:1'),(99.4,'opacity:1'),(99.5,'opacity:0'),(100,'opacity:0')],3800,base='opacity:0;')
            eyes=f'<g class="{a}">{F["eyes"]}</g><g class="{b}">{F["eyesBlink"]}</g>'
        body=re.sub(r' class="zk-look"','',F['cheeks']+eyes+F['brows']+F['mouth'])
        g+=f'<g class="{vis}">{body}<g class="{lc}">{L}</g><g class="{rc}"><g class="{wv}">{R}</g></g></g>'
        if over and P['over'] and p in('denken','schlafen','staunen','winken','gaehnen','zeigen'): ov+=f'<g class="{vis}">{P["over"]}</g>'
        rots.append((t,P['rot'],P['dy'] if p!='jubeln' and p!='staunen' else -4))
    fr=[]
    for i,(t,r,d) in enumerate(rots):
        c=f'transform:translateY({d}px) rotate({r}deg)'
        if i==0: fr.append((max(t,0),c))
        else: fr+= [(t,f'transform:translateY({rots[i-1][2]}px) rotate({rots[i-1][1]}deg)',BACK),(min(t+320,s.D),c)]
    rc=s.k(fr,'transform-box:view-box;transform-origin:120px 208px;')
    bc=s.loop([(0,'transform:none'),(50,'transform:translateY(-5px) rotate(.8deg)'),(100,'transform:none')],3200,base='transform-box:view-box;transform-origin:120px 208px;') if bob else ''
    sh=RIG['poses']['hero']['shadow'] if shadow else ''
    return f'<svg aria-hidden="true" width="{size}" height="{size}" viewBox="0 0 240 240" fill="none" stroke-linecap="round" stroke-linejoin="round" style="display: block; overflow: visible">{sh}<g class="{bc}"><g transform="translate(120 208) scale(.92) translate(-120 -208)"><g class="{rc}">{RIG["body"]}{g}</g></g>{ov}</g></svg>'
def tip(size,inner,cls='',style=''):
    """Kasten, dessen Nullpunkt genau auf Zacks Spitze liegt; Stauchen um die Spitze"""
    return f'<div class="{cls}" style="position: absolute; left: {-size/2}px; top: {-size*.86:.1f}px; width: {size}px; height: {size}px; transform-origin: 50% 86%; {style}">{inner}</div>'
def pt(x,y,inner,cls='',style=''): return f'<div class="{cls}" style="position: absolute; left: {x}px; top: {y}px; width: 0; height: 0; {style}">{inner}</div>'
def shadow(x,y,w,cls=''): return f'<div class="{cls}" style="position: absolute; left: {x-w/2}px; top: {y-w*.08:.0f}px; width: {w}px; height: {w*.16:.0f}px; border-radius: 50%; background: rgba(29,36,51,.13)"></div>'
def confetti(s,x,y,t,n=26,seed=3,spread=190,h=230,fall=330):
    R=random.Random(seed);o=''
    for i in range(n):
        dx=R.uniform(-1,1)*spread;up=R.uniform(.45,1)*h;w=R.choice([8,10,12]);r=R.randint(-540,540);t0=t+R.randint(0,90);T=R.randint(1150,1650);T=min(T,s.D-t0)
        c=s.k([(t0,'opacity:0;transform:translate(0,0) rotate(0deg)',UP),(t0+30,'opacity:1;transform:translate(0,0) rotate(0deg)',UP),(t0+T*.36,f'opacity:1;transform:translate({dx*.6:.0f}px,{-up:.0f}px) rotate({r*.4:.0f}deg)',DOWN),(t0+T*.9,f'opacity:1;transform:translate({dx:.0f}px,{fall*.8:.0f}px) rotate({r*.92:.0f}deg)',LIN),(t0+T,f'opacity:0;transform:translate({dx*1.02:.0f}px,{fall}px) rotate({r}deg)')])
        o+=f'<i class="{c}" style="position: absolute; left: {x-w/2}px; top: {y-3}px; width: {w}px; height: {w*.55:.0f}px; border-radius: 2px; border: 2px solid {INK}; background: {R.choice([GELB,ROSA,HELL,GELB,PANEL])}"></i>'
    return o
def head(s,t,text,y,size=52): return f'<h1 class="{s.wipe(t)}" style="position: absolute; left: 20px; right: 20px; top: {y}px; margin: 0; text-align: center; font: 700 {size}px/1 {CAV}; color: {BLUE}">{text}</h1>'
def para(s,t,text,y,w=310): return f'<p class="{s.rise(t)}" style="position: absolute; left: {(390-w)//2}px; width: {w}px; top: {y}px; margin: 0; text-align: center; color: #4b5161; font-size: 16px; line-height: 1.45; text-wrap: balance">{text}</p>'
def btn(s,t,text,bottom=24,kind=1,click='',href=''):
    st=f'background: {BLUE}; color: #fff; border: 0' if kind==1 else f'background: {PANEL}; color: {INK}; border: 1.5px solid #8a8f9c' if kind==2 else f'background: transparent; color: {BLUE}; border: 0'
    st+='; width: 100%; min-height: 54px; border-radius: 14px; font-size: 17px; font-weight: 700'
    el=f'<a href="{href}" style="{st}; display: grid; place-items: center; text-decoration: none; box-sizing: border-box">{text}</a>' if href else f'<button {click} style="{st}">{text}</button>'
    return f'<div class="{s.rise(t,24)}" style="position: absolute; left: 24px; right: 24px; bottom: {bottom}px">{el}</div>'
def kart(s,x,y,frames,w=42,h=66):
    """Tintenpatrone; frames = Füllstand-Zeitachse scaleY"""
    c=s.k(frames,'transform-origin:50% 100%;') if isinstance(frames,list) else ''
    st='' if isinstance(frames,list) else f'transform: scaleY({frames}); transform-origin: 50% 100%; '
    nk=w*.42;cp=w*.62
    return f'<div style="position: absolute; left: {x}px; top: {y}px; width: {w}px; height: {h}px"><div style="position: absolute; left: {(w-nk)/2:.1f}px; top: 8px; width: {nk:.1f}px; height: 12px; box-sizing: border-box; border: 3px solid {INK}; background: {PANEL}"></div><div style="position: absolute; left: {(w-cp)/2:.1f}px; top: 0; width: {cp:.1f}px; height: 11px; border-radius: 4px; background: {INK}"></div><div style="position: absolute; left: 0; right: 0; top: 16px; bottom: 0; box-sizing: border-box; border: 3px solid {INK}; border-radius: 15px 15px 10px 10px; background: {PANEL}; overflow: hidden"><div class="{c}" style="{st}position: absolute; inset: 0; background: {BLUE}"></div><div style="position: absolute; left: 6px; top: 12px; width: 5px; height: 17px; border-radius: 3px; background: rgba(255,255,255,.45)"></div></div></div>'
def app(s,body):
    """Fassung für die App: {{ name }} setzt js/szene.js ein, Knöpfe melden data-wahl"""
    h=body
    for a,b in s.app: assert a in h,(s.name,a); h=h.replace(a,b)
    knopf=lambda m:f'<button type="button" data-wahl="{WAHL.get(m[2],"weiter")}" style="{m[1]}">{m[2]}</button>'
    h=re.sub(r'<a href="[^"]*" style="([^"]*)">([^<]*)</a>',knopf,h)
    h=re.sub(r'<button (?:onClick="[^"]*")?\s*style="([^"]*)">([^<]*)</button>',knopf,h)
    h=re.sub(r'>\n<','><',h.replace(' class=""',''))
    assert 'onClick' not in h and '.dc.html' not in h,s.name
    css='\n'.join(s.css).replace('\n','')
    json.dump({'dauer':s.D,'titel':s.title,'css':css,'html':h},open(os.path.join(ROOT,'js/szenen',s.name.lower()+'.json'),'w'),ensure_ascii=False,separators=(',',':'))
    print(f'{s.name.lower()}.json',len(css+h)//1024,'KB',s.D,'ms')
def write(s,body):
    app(s,s.karte or body)
    if DESIGN: design(s,body)
def design(s,body):
    media='@media (prefers-reduced-motion: reduce){.s *{animation:none!important}}'
    css='\n'.join(s.css)
    H=844
    html=f'''<!doctype html>
<html lang="de">
<head>
<meta charset="utf-8">
<title>{s.title}</title>
<script src="./support.js"></script>
</head>
<body>
<x-dc>
<helmet>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Caveat:wght@700&display=swap">
<style>
body{{margin:0}}
a{{color:#2b4acb}}a:hover{{color:#2139a8}}
button{{font:inherit;cursor:pointer}}
:focus-visible{{outline:3px solid #8fa1e6;outline-offset:2px}}
{css}
{media}
</style>
</helmet>
<div class="s" data-scene style="width: 390px; height: 916px; box-sizing: border-box; background: #dcd9d0; color: {INK}; font: 16px/1.45 -apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif">
<div style="position: relative; width: 390px; height: {H}px; overflow: hidden; background: {PAPER}">
{body}
</div>
<div style="height: 72px; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; align-items: center; padding: 0 20px">
<button onClick="{{{{ replay }}}}" style="min-height: 46px; border: 0; border-radius: 12px; background: {INK}; color: #fff; font-size: 15px; font-weight: 700">Nochmal abspielen</button>
<button onClick="{{{{ slow }}}}" aria-pressed="{{{{ isSlow }}}}" style="min-height: 46px; border: 1.5px solid {INK}; border-radius: 12px; background: {{{{ slowBg }}}}; color: {INK}; font-size: 15px; font-weight: 700">Zeitlupe</button>
</div>
</div>
</x-dc>
<script type="text/x-dc" data-dc-script data-props='{json.dumps({**s.props,"$preview":{"width":390,"height":916}},ensure_ascii=False)}'>
class Component extends DCLogic {{
  constructor(props) {{ super(props); this.state = {{ slow: false{s.state} }}; }}
  day(n) {{ const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString('de-DE', {{ day: 'numeric', month: 'long' }}); }}
  short(n) {{ const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString('de-DE', {{ day: 'numeric', month: 'short' }}); }}
  month(n, opts) {{ const d = new Date(); return new Date(d.getFullYear(), d.getMonth() + n, 1).toLocaleDateString('de-DE', opts); }}
  run(e, rate) {{ e.currentTarget.closest('[data-scene]').getAnimations({{ subtree: true }}).forEach((a) => {{ a.playbackRate = rate; a.currentTime = 0; a.play(); }}); }}
  renderVals() {{
    const s = this.state;
    return {{
      replay: (e) => this.run(e, s.slow ? 0.3 : 1),
      slow: (e) => {{ this.run(e, s.slow ? 1 : 0.3); this.setState({{ slow: !s.slow }}); }},
      isSlow: s.slow, slowBg: s.slow ? '{GELB}' : 'transparent',{s.vals}
    }};
  }}
}}
</script>
</body>
</html>
'''
    open(os.path.join(DESIGN,f'{s.name}.dc.html'),'w').write(re.sub(r' class=""','',html))

def plen(d):
    """Länge jedes M/L/C-Pfads, numerisch"""
    tk=re.findall(r'[MLC]|-?[\d.]+',d);i=0;L=0;cur=None;cmd=None
    while i<len(tk):
        if tk[i] in 'MLC': cmd=tk[i];i+=1
        n=6 if cmd=='C' else 2;v=list(map(float,tk[i:i+n]));i+=n
        if cmd=='M': cur=v;cmd='L';continue
        P=[cur]+[v[j:j+2] for j in range(0,n,2)]
        if n==2: L+=math.dist(cur,v)
        else:
            q=cur
            for k in range(1,41):
                t=k/40;p=[(1-t)**3*P[0][a]+3*(1-t)**2*t*P[1][a]+3*(1-t)*t*t*P[2][a]+t**3*P[3][a] for a in(0,1)];L+=math.dist(q,p);q=p
        cur=v[-2:]
    return L
def scrawl(x0,x1,y,seed,amp=9,step=15):
    R=random.Random(seed);pts=[];x=x0;f=0;a=amp
    n=int((x1-x0)/step)
    for i in range(n):
        a=amp*R.choice([.6,.75,.8,1.5]) if i else amp
        for k in range(10):
            u=k/10*2*math.pi; pts.append((x0+step*(i+k/10)+a*.55*math.sin(u),y-a*(1-math.cos(u))))
    pts.append((x0+n*step,y)); return 'M'+' L'.join(f'{a:.1f} {b:.1f}' for a,b in pts)
def join(d): return re.sub('^M','L',d)
def check(s,t,w=22): 
    c=s.k([(t,'stroke-dashoffset:30;opacity:0',HOLD),(t+1,'stroke-dashoffset:30;opacity:1',OUT),(t+300,'stroke-dashoffset:0;opacity:1')])
    return f'<svg aria-hidden="true" width="{w}" height="{w*20/22:.0f}" viewBox="0 0 22 20" fill="none"><path class="{c}" d="M3 11l6 6L19 3" stroke-dasharray="30" stroke="{BLUE}" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"></path></svg>'
def ink(s,d,t0,t1,w,e=LIN,col=BLUE,extra=''):
    c=s.k([(t0,'stroke-dashoffset:100;opacity:0',HOLD),(t0+1,'stroke-dashoffset:100;opacity:1',e),(t1,'stroke-dashoffset:0;opacity:1')])
    return f'<path class="{c}" d="{d}" pathLength="100" stroke-dasharray="100.5" stroke="{col}" stroke-width="{w}" stroke-linecap="round" stroke-linejoin="round" {extra}></path>'
def layer(inner,h=844): return f'<svg aria-hidden="true" width="390" height="{h}" viewBox="0 0 390 {h}" fill="none" style="position: absolute; left: 0; top: 0">{inner}</svg>'
def land(s,L,hard=1): return [(L-120,'transform:scale(.94,1.07)',LIN),(L,'transform:scale(1)',OUT),(L+80,f'transform:scale({1+.2*hard:.2f},{1-.24*hard:.2f})',OUT),(L+260,'transform:scale(.93,1.1)',IO),(L+430,'transform:scale(1.03,.97)',IO),(L+580,'transform:none')]
