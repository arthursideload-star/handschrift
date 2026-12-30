"""Szenen rund um Schrift, Export und Internet"""
from lib import *
W=json.load(open(os.path.join(ROOT,'scripts/szenen/caveat-breiten.json')))  # Buchstabenbreiten von Caveat 700
# ---------- 9 Alle Zeichen fertig ----------
s=Scene('AlleZeichen','Alle Zeichen fertig',6200);b=''
cells=list('abcdefghiklmnoprstuwzßäöDSM!');cx=lambda i:23+(i%7)*50+22;cy=lambda i:84+(i//7)*50+22
last=27;up=820
for i,ch in enumerate(cells):
    t=up+(i%7)*35+(i//7)*55
    fr=[(0,f'background:{SKY if i!=last else PANEL};opacity:1;transform:none',HOLD)]
    if i==last: fr.append((430,f'background:{SKY};opacity:1;transform:scale(1.16)',BACK));fr.append((680,f'background:{SKY};opacity:1;transform:none',LIN))
    fr+=[(t,f'background:{SKY};opacity:1;transform:none',OUT),(t+110,f'background:{HELL};opacity:1;transform:translateY(7px) scale(.94)',BACK),(t+330,f'background:{SKY};opacity:1;transform:none',LIN),(t+620,f'background:{SKY};opacity:1;transform:none',IN),(t+860,f'background:{SKY};opacity:0;transform:scale(.3)')]
    b+=f'<div class="{s.k(fr)}" style="position: absolute; left: {cx(i)-22}px; top: {cy(i)-22}px; width: 44px; height: 44px; box-sizing: border-box; border: 2.5px solid {INK}; border-radius: 9px"></div>'
# Satz: Zielplätze
def place(txt,y,size):
    w=sum(W[c] for c in txt)*size;x=195-w/2;o=[]
    for c in txt:
        if c!=' ':o.append((c,x+W[c]*size/2,y))
        x+=W[c]*size
    return o
S=place('Das ist',146,66)+place('meine Schrift!',214,66)
used=[c for c,_,_ in S];parts=[(c,cells.index(c),(x,y)) for c,x,y in S]+[(c,i,None) for i,c in enumerate(cells) if c not in used]
order=sorted(range(len(parts)),key=lambda k:parts[k][1]);N=len(parts);CX,CY=195,330
for r,k in enumerate(order):
    c,ci,goal=parts[k];t=up+110+(ci%7)*35+(ci//7)*55;a0=r/N*360;R0=128 if r%2 else 152
    x,y=cx(ci),cy(ci);inn=t+480
    P=lambda a,R=R0:(CX+R*math.cos(math.radians(a)),CY+R*.92*math.sin(math.radians(a)))
    v0=1 if ci!=last else 0
    f=[(0,f'transform:translate({x}px,{y}px) scale(.52);opacity:{v0}',HOLD)]
    if not v0: f.append((430,f'transform:translate({x}px,{y}px) scale(.52);opacity:1',LIN))
    f+=[(t,f'transform:translate({x}px,{y}px) scale(.52);opacity:1',UP)]
    speed=.21;x1,y1=P(a0-speed*(3000-inn));f.append((inn,f'transform:translate({x1:.0f}px,{y1:.0f}px) scale(.8) rotate({-20 if r%2 else 18}deg);opacity:1',LIN))
    end=2950+(k*38 if goal else 0);T=inn
    while T+170<end:
        T+=170;xx,yy=P(a0-speed*(3000-T));f.append((T,f'transform:translate({xx:.0f}px,{yy:.0f}px) scale(.8) rotate({(16 if (T//170)%2 else -16)*(1 if r%2 else -1)}deg);opacity:1',LIN))
    xx,yy=P(a0-speed*(3000-end));f.append((end,f'transform:translate({xx:.0f}px,{yy:.0f}px) scale(.8) rotate(0deg);opacity:1',IO))
    if goal: f+=[(end+430,f'transform:translate({goal[0]:.1f}px,{goal[1]}px) scale(1.18) rotate(4deg);opacity:1',BACK),(end+640,f'transform:translate({goal[0]:.1f}px,{goal[1]}px) scale(1);opacity:1')]
    else:
        xx,yy=P(a0,330);f+=[(end+520,f'transform:translate({xx:.0f}px,{yy:.0f}px) scale(.4) rotate(200deg);opacity:0')]
    b+=f'<span aria-hidden="true" class="{s.k(f)}" style="position: absolute; left: 0; top: 0; width: 0; height: 0; color: {BLUE}; font: 700 66px/1 {CAV}"><span style="position: absolute; left: -40px; top: -36px; width: 80px; text-align: center">{c}</span></span>'
b+='<p style="position: absolute; width: 1px; height: 1px; margin: 0; overflow: hidden; clip-path: inset(50%)">Das ist meine Schrift!</p>'
ul0,ul1=4300,4720;U='M46 262 L83 274 L120 260 L157 274 L194 260 L231 274 L268 260 L305 274 L346 258'
b+=layer(ink(s,U,ul0,ul1,8,LIN))
lx,ly=cx(last),cy(last)
mx=s.k([(430,f'transform:translateX({lx}px)',LIN),(760,f'transform:translateX({lx}px)',LIN),(1240,f'transform:translateX({CX}px)',LIN),(3850,f'transform:translateX({CX}px)',LIN),(ul0,'transform:translateX(46px)',LIN),(ul1,'transform:translateX(346px)',LIN),(ul1+420,'transform:translateX(195px)')])
my=s.k([(60,'transform:translateY(-60px)',IN),(430,f'transform:translateY({ly+8}px)',LIN),(760,f'transform:translateY({ly+8}px)',UP),(960,f'transform:translateY({ly-70}px)',DOWN),(1240,'transform:translateY(392px)',LIN)]+[z for q in range(4) for z in ((1500+q*560,'transform:translateY(392px)',UP),(1720+q*560,f'transform:translateY(350px)',DOWN),(1940+q*560,'transform:translateY(392px)',LIN))]+[(3850,'transform:translateY(392px)',UP),(4080,'transform:translateY(190px)',DOWN),(ul0,'transform:translateY(266px)',LIN),(ul1,'transform:translateY(262px)',UP),(ul1+170,'transform:translateY(190px)',DOWN),(ul1+420,'transform:translateY(484px)')])
L=ul1+420
sc=s.k([(760,'transform:scale(.66)',OUT),(1240,'transform:scale(.8)',LIN),(3850,'transform:scale(.8)',OUT),(ul0,'transform:scale(.62)',LIN),(ul1,'transform:scale(.62)',OUT),(L,'transform:scale(1)')])
spin=s.k([(1500,'transform:rotate(0deg)',LIN)]+[(1500+q*560+430,f'transform:rotate({[-10,10,-10,10][q]}deg)',IO) for q in range(4)]+[(3850,'transform:rotate(0deg)',IO),(ul0,'transform:rotate(14deg)',LIN),(ul1,'transform:rotate(16deg)',OUT),(L,'transform:rotate(0deg)')],'transform-origin:50% 86%;')
sq=s.k(land(s,430,.7)+land(s,1240,.8)+land(s,L),'transform-origin:50% 86%;')
z=zack(s,190,[(0,'dash','konzentriert'),(760,'jubeln',None),(3850,'dash','begeistert'),(L-120,'jubeln',None)],wave='B')
b+=shadow(195,494,100,s.k([(L-200,'opacity:0;transform:scale(.4)',IN),(L,'opacity:1;transform:none')]))
b+=confetti(s,195,420,L-20,32,5,190,330,360)
b+=pt(0,0,pt(0,0,pt(0,0,tip(190,f'<div class="{spin}"><div class="{sq}">{z}</div></div>'),sc),my),mx)
b+=head(s,L+60,'Alle Zeichen da!',528,54)+para(s,L+200,'Ab jetzt ist jeder Text komplett in deiner Schrift.',596,300)
b+=btn(s,L+300,'Ersten Text schreiben',88)+btn(s,L+360,'Schrift ansehen',24,2)
write(s,b)

# ---------- 10 Erster Export ----------
s=Scene('ErsterExport','Erster Export',6000);b=''
RX,RB=195,520;roll=500;fire=2300;lift=2700
rows=''.join(f'<path d="{scrawl(20,x,y,i+2,6,9)}" stroke="{BLUE}" stroke-width="3" stroke-linecap="round"></path>' for i,(x,y) in enumerate([(160,48),(150,82),(164,116),(120,150),(158,184),(100,218)]))
# alles, was fliegt
fly=s.k([(lift,'transform:none',IO)]+[(lift+40+i*45,f'transform:translateX({3 if i%2 else -3}px)',LIN) for i in range(7)]+[(lift+400,'transform:translateY(-6px)','cubic-bezier(.6,0,.9,.5)'),(lift+1150,'transform:translateY(-760px)')])
sheet=s.k([(60,'visibility:visible;transform:translateY(-560px) rotate(-7deg)',OUT),(420,'visibility:visible;transform:none',LIN),(roll,'visibility:visible;transform:none',IN),(roll+240,'visibility:visible;transform:scaleX(.55) skewY(-3deg)',IN),(roll+430,'visibility:visible;transform:scaleX(.4)',HOLD),(roll+431,'visibility:hidden;transform:scaleX(.4)')])
body=s.k([(0,'visibility:hidden;transform:scaleX(.88)',HOLD),(roll+430,'visibility:visible;transform:scaleX(.88)',BACK),(roll+680,'visibility:visible;transform:none')])
rad=s.k([(roll,'border-radius:8px',LIN),(roll+430,'border-radius:30px 30px 10px 10px')])
b_r=f'<div class="{sheet}" style="position: absolute; left: -92px; top: -262px; width: 184px; height: 252px"><div class="{rad}" style="position: absolute; inset: 0; box-sizing: border-box; background: {PANEL}; border: 3px solid {INK}; overflow: hidden"><svg aria-hidden="true" width="178" height="246" viewBox="0 0 178 246" fill="none">{rows}</svg></div></div><div class="{body}" style="position: absolute; left: -37px; top: -262px; width: 74px; height: 252px; box-sizing: border-box; background: {PANEL}; border: 3px solid {INK}; border-radius: 12px 12px 8px 8px; overflow: hidden"><svg aria-hidden="true" width="68" height="246" viewBox="0 0 178 246" preserveAspectRatio="none" fill="none">{rows}</svg></div>'
nose=s.k([(1150,'transform:translateY(-120px);opacity:0',IN),(1330,'transform:none;opacity:1',OUT),(1400,'transform:scale(1.15,.85);opacity:1',BACK),(1600,'transform:none;opacity:1')],'transform-origin:50% 100%;')
finl=s.k([(1420,'transform:translateX(-90px) rotate(-60deg);opacity:0',IN),(1600,'transform:none;opacity:1')]);finr=s.k([(1520,'transform:translateX(90px) rotate(60deg);opacity:0',IN),(1700,'transform:none;opacity:1')])
win=s.pop(1760,340)
flame=s.k([(lift+400,'transform:scale(0)',BACK),(lift+580,'transform:none')]);fl2=s.loop([(0,'transform:scale(1,1)'),(50,'transform:scale(.86,1.22)'),(100,'transform:scale(1,1)')],130,0,'transform-origin:50% 0;')
svg=lambda w,h,l,t,inner,c='':f'<svg class="{c}" aria-hidden="true" width="{w}" height="{h}" viewBox="0 0 {w} {h}" fill="none" stroke="{INK}" stroke-width="3" stroke-linejoin="round" style="position: absolute; left: {l}px; top: {t}px; overflow: visible">{inner}</svg>'
rk=f'<div class="{flame}" style="position: absolute; left: 0; top: -8px; width: 0; height: 0"><div class="{fl2}" style="position: absolute; left: -24px; top: 0; width: 48px; height: 74px">{svg(48,74,0,0,f"<path d={chr(34)}M4 2C-4 30 14 40 24 72C34 40 52 30 44 2Z{chr(34)} fill={chr(34)}{GELB}{chr(34)}></path><path d={chr(34)}M14 2C10 20 18 30 24 46C30 30 38 20 34 2Z{chr(34)} fill={chr(34)}{ROSA}{chr(34)}></path>")}</div></div>'
rk+=svg(44,80,-76,-86,f'<path d="M42 4C10 14 2 46 4 78L42 62Z" fill="{GELB}"></path>',finl)+svg(44,80,32,-86,f'<path d="M2 4C34 14 42 46 40 78L2 62Z" fill="{GELB}"></path>',finr)+b_r
rk+=svg(84,72,-42,-326,f'<path d="M42 3C64 20 78 42 80 69H4C6 42 20 20 42 3Z" fill="{ROSA}"></path>',nose)
rk+=f'<div class="{win}" style="position: absolute; left: -19px; top: -212px; width: 38px; height: 38px; box-sizing: border-box; border: 4px solid {INK}; border-radius: 50%; background: {SKY}"></div>'
# Rauch
smoke='';R=random.Random(4)
for i in range(16):
    side=-1 if i%2 else 1;d=R.uniform(30,170)*side;rz=R.randint(34,66);t=lift+R.randint(0,520)
    c=s.k([(t,'transform:scale(0);opacity:1',OUT),(t+520,f'transform:translate({d:.0f}px,{-R.randint(0,34)}px) scale(1);opacity:1',IN),(t+1150,f'transform:translate({d*1.25:.0f}px,{-R.randint(20,60)}px) scale(0);opacity:1')])
    smoke+=f'<i class="{c}" style="position: absolute; left: {RX-rz/2}px; top: {RB-rz*.7:.0f}px; width: {rz}px; height: {rz}px; box-sizing: border-box; border: 3px solid {INK}; border-radius: 50%; background: {PANEL}"></i>'
# Spur
Z='M195 440 L218 420 L172 380 L218 340 L172 300 L218 260 L172 220 L218 180 L172 140 L218 100 L172 60 L218 20 L195 -20'
b+=shadow(RX,RB+4,130,s.k([(roll+430,'opacity:0',OUT),(1600,'opacity:1',LIN),(lift+400,'opacity:1',OUT),(lift+800,'opacity:0')]))
b+=layer(f'<g class="{s.k([(4300,"opacity:1",OUT),(4700,"opacity:.16")])}">'+ink(s,Z,lift+470,lift+1180,9,'cubic-bezier(.5,.1,.8,.6)')+'</g>')
# Countdown
for i,n in enumerate('321'):
    t=1800+i*290;c=s.k([(t,'opacity:0;transform:scale(1.9)',OUT),(t+110,'opacity:1;transform:none',LIN),(t+230,'opacity:1;transform:none',IN),(t+290,'opacity:0;transform:scale(.6)')])
    b+=f'<div class="{c}" style="position: absolute; left: 60px; top: 176px; width: 90px; text-align: center; font: 700 120px/1 {CAV}; color: {BLUE}">{n}</div>'
b+=f'<div class="{s.k([(lift+1149,"opacity:1",HOLD),(lift+1150,"opacity:0")])}">{pt(RX,RB,rk,fly)}</div>'+smoke
# Zack: schiebt, zeigt, wird weggepustet, kommt zurück
mx=s.k([(700,'transform:translateX(470px)',LIN),(1150,'transform:translateX(330px)',LIN),(lift+60,'transform:translateX(330px)',OUT),(lift+500,'transform:translateX(352px)',LIN),(4050,'transform:translateX(352px)',LIN),(4460,'transform:translateX(195px)')])
my=s.k([(700,'transform:translateY(520px)',UP),(920,'transform:translateY(400px)',DOWN),(1150,'transform:translateY(520px)',LIN),(4050,'transform:translateY(520px)',UP),(4240,'transform:translateY(330px)',DOWN),(4460,'transform:translateY(456px)')])
ro=s.k([(lift+60,'transform:rotate(0deg)',OUT),(lift+260,'transform:rotate(20deg)',IO),(lift+420,'transform:rotate(14deg)',IO),(lift+600,'transform:rotate(21deg)',IO),(lift+1000,'transform:rotate(8deg)',BACK),(lift+1250,'transform:none')],'transform-origin:50% 86%;')
sc=s.k([(4050,'transform:scale(.62)',OUT),(4460,'transform:scale(1)')])
sq=s.k(land(s,1150,.8)+land(s,4460),'transform-origin:50% 86%;')
z=zack(s,196,[(0,'dash','begeistert'),(1150,'cool',None),(1800,'jubeln','konzentriert'),(lift+40,'staunen',None),(4050,'jubeln',None)],wave='B')
b+=shadow(195,466,104,s.k([(4260,'opacity:0;transform:scale(.4)',IN),(4460,'opacity:1;transform:none')]))
b+=confetti(s,195,380,4480,28,9,185,290,330)
b+=pt(0,0,pt(0,0,pt(0,0,tip(196,f'<div class="{ro}"><div class="{sq}">{z}</div></div>'),sc),my),mx)
b+=head(s,4560,'Dein erstes Blatt!',510,54)+para(s,4720,'Zack, fertig. Ab jetzt geht jedes weitere in Sekunden.',580,290)
b+=btn(s,4860,'Weiter')
write(s,b)

# ---------- 11 Meilenstein ----------
s=Scene('Meilenstein','Meilenstein: 10, 50, 100 Blätter',6400);b=''
BY=500;H=17;n=10;R=random.Random(12);t0=420;dt=215
b+=shadow(195,BY+12,240)
wob0=t0+n*dt+260
def sway(h,base=0):  # Ausschlag wächst mit der Höhe
    A=(h/n)**1.6*30;T=wob0;o=[(T,'transform:translateX(0px)',IO)]
    for i,f in enumerate([-.55,1,-.9,.6,-.3,.1]): o.append((T+260+i*250,f'transform:translateX({A*f:.1f}px)',IO))
    o.append((T+260+6*250,'transform:translateX(0px)'));return o
for i in range(n):
    t=t0+i*dt;off=R.randint(-7,7);rot=R.uniform(-1.6,1.6);y=BY-(i+1)*H
    d=s.k([(t-200,f'transform:translate({R.randint(-60,60)}px,-560px) rotate({R.randint(-16,16)}deg);opacity:0',IN),(t-190,'transform:translate(0px,-540px) rotate(6deg);opacity:1',IN),(t,'transform:none;opacity:1',OUT),(t+50,'transform:translateY(4px);opacity:1',BACK),(t+190,'transform:none;opacity:1')])
    ln=f'<div style="position: absolute; left: 14px; right: {R.randint(30,90)}px; top: 5px; height: 3px; border-radius: 2px; background: {BLUE if i%2 else HELL}"></div>'
    b+=f'<div class="{s.k(sway(i+1))}"><div class="{d}"><div style="position: absolute; left: {105+off}px; top: {y}px; width: 180px; height: {H+3}px; box-sizing: border-box; border: 3px solid {INK}; border-radius: 5px; background: {PANEL}; transform: rotate({rot:.1f}deg)">{ln}</div></div></div>'
# Zähler
cnt=''
for i in range(n):
    a=t0+i*dt;c=s.at(a) if i==n-1 else s.between(a,a+dt);cnt+=f'<span class="{c}" style="position: absolute; inset: 0">{{{{ c{i+1} }}}}</span>'
pulse=s.k([(t0+(n-1)*dt,'transform:none',OUT),(t0+(n-1)*dt+130,'transform:scale(1.3) rotate(-5deg)',BACK),(t0+(n-1)*dt+480,'transform:none')])
b+=f'<div aria-hidden="true" class="{pulse}" style="position: absolute; left: 95px; top: 46px; width: 200px; height: 110px; text-align: center; font: 700 116px/110px {CAV}; color: {BLUE}">{cnt}</div>'
# Zack hüpft bei jedem Blatt eine Etage höher
my=[(60,'transform:translateY(-60px)',IN),(300,f'transform:translateY({BY}px)',LIN)];sqf=[(300,'transform:none',OUT)]
for i in range(n):
    t=t0+i*dt;a=BY-i*H;c=a-H
    my+=[(t-85,f'transform:translateY({a}px)',UP),(t-10,f'transform:translateY({a-62}px)',DOWN),(t+85,f'transform:translateY({c}px)',LIN)];sqf+=[(t-20,'transform:scale(.94,1.07)',IN),(t+85,'transform:scale(1.1,.88)',OUT)]
my[1]=(300,f'transform:translateY({BY}px)',LIN)
sqf+=[(t0+n*dt+40,'transform:none')]
bal=[(wob0,'transform:rotate(0deg)',IO)]+[(wob0+260+i*250,f'transform:rotate({r}deg)',IO) for i,r in enumerate([12,-20,18,-12,6,-2])]+[(wob0+1760,'transform:rotate(0deg)')]
J=wob0+1800
z=zack(s,176,[(0,'jubeln','begeistert'),(wob0+60,'staunen',None),(J,'jubeln',None)],wave='B',over=False)
hop=s.k([(J,'transform:none',UP),(J+190,'transform:translateY(-70px)',DOWN),(J+400,'transform:none')]);sq2=s.k(land(s,J+400),'transform-origin:50% 86%;')
b+=f'<div class="{s.k(sway(n+1))}">'+pt(195,0,f'<div class="{hop}">'+tip(176,f'<div class="{s.k(bal)}" style="transform-origin: 50% 86%"><div class="{s.k(sqf)}" style="transform-origin: 50% 86%"><div class="{sq2}">{z}</div></div></div>')+'</div>',s.k(my))+'</div>'
b+=confetti(s,195,290,J+200,30,17,190,200,420) 
b+=head(s,J+260,'{{ zahl }} Blätter!',540,56)+para(s,J+400,'Alle in deiner eigenen Schrift. Der Stapel hält.',612,300)
b+=btn(s,J+520,'Weiter')
s.props={'zahl':{'editor':'enum','options':['10','50','100'],'default':'10'}}
s.vals="\n      zahl: this.props.zahl ?? '10', "+' '.join(f"c{i}: Number(this.props.zahl ?? 10) / 10 * {i}," for i in range(1,11))
write(s,b)

# ---------- 12 / 13 Internet: kleine Karte, blockiert nichts ----------
def blatt(s):
    w=''.join(f'<path d="{scrawl(30,x,y,i+1,8,13)}" stroke="{BLUE}" stroke-width="3.500" stroke-linecap="round"></path><path d="M26 {y+7}H316" stroke="#cfd7f3" stroke-width="2"></path>' for i,(x,y) in enumerate([(300,60),(270,104),(306,148),(180,192),(290,236),(250,280)]))
    return f'<div style="position: absolute; left: 24px; top: 40px; width: 342px; height: 470px; box-sizing: border-box; background: {PANEL}; border: 1.5px solid #d6d1c4; border-radius: 14px"><svg aria-hidden="true" width="339" height="467" viewBox="0 0 339 467" fill="none">{w}{"".join(f"<path d={chr(34)}M26 {y}H316{chr(34)} stroke={chr(34)}#cfd7f3{chr(34)} stroke-width={chr(34)}2{chr(34)}></path>" for y in (331,375,419))}</svg></div>'
def socket(x,y): return f'<svg aria-hidden="true" width="52" height="60" viewBox="0 0 52 60" fill="none" stroke="{INK}" stroke-width="3.5" style="position: absolute; left: {x}px; top: {y}px"><rect x="3" y="3" width="46" height="54" rx="10" fill="{PANEL}"></rect><circle cx="26" cy="30" r="15" fill="{SILB}"></circle><circle cx="20" cy="30" r="2" fill="{INK}"></circle><circle cx="32" cy="30" r="2" fill="{INK}"></circle></svg>'
def plug(): return f'<svg aria-hidden="true" width="46" height="30" viewBox="0 0 46 30" fill="none" stroke="{INK}" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round" style="position: absolute; left: 0; top: -15px; overflow: visible"><path d="M12 9H2M12 21H2"></path><path d="M12 3H26Q36 3 36 15T26 27H12Z" fill="{GELB}"></path></svg>'
def bolt(s,x,y,t,n=6):
    o=''
    for i in range(n):
        a=math.radians(-150+i*60);c=s.k([(t,f'transform:rotate({math.degrees(a):.0f}deg) translateX(14px) scaleX(0);opacity:1',OUT),(t+140,f'transform:rotate({math.degrees(a):.0f}deg) translateX(26px) scaleX(1);opacity:1',IN),(t+340,f'transform:rotate({math.degrees(a):.0f}deg) translateX(46px) scaleX(0);opacity:0')])
        o+=f'<i class="{c}" style="position: absolute; left: {x-9}px; top: {y-2}px; width: 18px; height: 5px; border-radius: 3px; background: {GELB}; border: 1.5px solid {INK}; box-sizing: border-box"></i>'
    return o
def card(s,t,inner): return f'<div class="{s.k([(t,"transform:translateY(330px)","cubic-bezier(.2,1.2,.4,1)"),(t+480,"transform:none")])}" style="position: absolute; left: 16px; right: 16px; bottom: 16px; height: 288px; box-sizing: border-box; background: {PANEL}; border: 2.5px solid {INK}; border-radius: 22px">{inner}</div>'
s=Scene('KeinInternet','Kein Internet',4400);b=blatt(s)

def ez(t,p,e):
    """stückweise Zeitachse p=[(ms,(werte))], e=Kurve je Stück"""
    if t<=p[0][0]: return p[0][1]
    for (a0,v0),(a1,v1,*k) in zip([q[:2] for q in p],p[1:]):
        if t<=a1:
            u=(t-a0)/(a1-a0);k=k[0] if k else 'io';u={'l':u,'i':u*u,'o':1-(1-u)**2,'io':u*u*(3-2*u)}[k]
            return tuple(x+(y-x)*u for x,y in zip(v0,v1))
    return p[-1][1]
def track(s,t0,t1,f,step=40): return s.k([(t,f(t),LIN) for t in range(t0,t1,step)]+[(t1,f(t1))],'')
def kabel(s,plugP,zackP,sag,z,t1,sparks):
    A=lambda t:(lambda p:(p[0]+34*math.cos(math.radians(p[2])),p[1]+34*math.sin(math.radians(p[2]))))(ez(t,plugP,0))
    B=lambda t:(lambda p:(p[0]-16,p[1]-36))(ez(t,zackP,0))
    def cab(t):
        (x,y),(u,v)=A(t),B(t);L=math.hypot(u-x,v-y);return f'transform:translate({x:.1f}px,{y:.1f}px) rotate({math.degrees(math.atan2(v-y,u-x)):.1f}deg) scale({L/100:.3f},{ez(t,sag,0)[0]:.2f})'
    o=socket(26,48)+f'<svg aria-hidden="true" width="353" height="170" viewBox="0 0 353 170" fill="none" style="position: absolute; left: 0; top: 0; overflow: visible"><g class="{track(s,0,t1,cab)}" style="transform-box: view-box; transform-origin: 0 0"><path d="M0 0C18 34 60 44 100 0" stroke="{INK}" stroke-width="5" stroke-linecap="round" vector-effect="non-scaling-stroke"></path></g></svg>'
    pt_=lambda t:(lambda p:f'transform:translate({p[0]:.1f}px,{p[1]:.1f}px) rotate({p[2]:.1f}deg)')(ez(t,plugP,0))
    zt=lambda t:(lambda p:f'transform:translate({p[0]:.1f}px,{p[1]:.1f}px) rotate({p[2]:.1f}deg)')(ez(t,zackP,0))
    o+=f'<div class="{track(s,0,t1,pt_)}" style="position: absolute; left: 0; top: 0; width: 0; height: 0">{plug()}</div>'+''.join(bolt(s,64,77,q) for q in sparks)
    return o+f'<div class="{track(s,0,t1,zt)}" style="position: absolute; left: 0; top: 0; width: 0; height: 0">{tip(138,z)}</div>'
def texte(t,h,p): return f'<h1 class="{s.wipe(t,400)}" style="position: absolute; left: 24px; right: 24px; top: 166px; margin: 0; font: 700 40px/1 {CAV}; color: {BLUE}">{h}</h1><p class="{s.rise(t+150,10)}" style="position: absolute; left: 24px; right: 24px; top: 213px; margin: 0; color: #4b5161; font-size: 16px">{p}</p>'
q=1150
wob=[(q-420+i*60,(56+(2.5 if i%2 else 0),77,0),'l') for i in range(7)]
inn=kabel(s,[(0,(56,77,0))]+wob+[(q,(57,77,0),'l'),(q+230,(150,44,70),'o'),(q+480,(118,136,8),'i'),(q+580,(116,126,0),'o'),(q+680,(116,136,4),'i')],
 [(0,(266,154,0)),(480,(266,154,0),'l'),(720,(280,154,9)),(q,(288,154,13)),(q+170,(294,142,22),'o'),(q+430,(280,154,-9)),(q+680,(274,154,0))],
 [(0,(1,)),(480,(1,),'l'),(720,(.35,)),(q,(.04,)),(q+230,(.5,)),(q+480,(1,)),(q+680,(.8,))],
 zack(s,138,[(0,'dash','konzentriert'),(q,'staunen',None),(1900,'denken',None)],bob=False),q+680,[q])
inn+=texte(1650,'Kein Internet.','Schreib ruhig weiter. Alles bleibt auf diesem Gerät.')
c=card(s,0,inn);s.karte=c;b+=c;write(s,b)
s=Scene('WiederOnline','Internet wieder da',4400);b=blatt(s);PI=1050
inn=kabel(s,[(0,(116,136,4)),(500,(116,136,4),'l'),(720,(128,62,-8),'o'),(900,(104,77,0)),(PI,(52,77,0),'i'),(PI+110,(59,77,0),'o'),(PI+240,(56,77,0))],
 [(0,(274,154,0)),(500,(274,154,0),'l'),(620,(246,118,-6),'o'),(760,(214,150,-10),'i'),(900,(196,150,-8)),(PI,(158,150,-16),'i'),(PI+200,(168,154,0)),(1300,(168,154,0),'l'),(1500,(220,92,8),'o'),(1700,(274,154,0),'i')],
 [(0,(.8,)),(500,(.8,),'l'),(760,(.6,)),(PI,(1.1,)),(1300,(1.1,),'l'),(1700,(.8,))],
 f'<div class="{s.k(land(s,1700,.9),"transform-origin:50% 86%;")}">'+zack(s,138,[(0,'denken',None),(500,'dash','konzentriert'),(1300,'jubeln',None)],wave='B',bob=False)+'</div>',1700,[PI,PI+190])
inn+=texte(1600,'Wieder da!','Deine Schrift wird jetzt im Konto gesichert.')
c=card(s,0,inn);s.karte=c;b+=re.sub(r'^<div class="k\d+"','<div',c);write(s,b)
