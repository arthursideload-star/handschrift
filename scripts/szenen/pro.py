"""Szenen rund um Pro: gekauft, Testwoche, Limit, Kündigen, neuer Monat, Erinnerung, Geschenk"""
from lib import *
# ---------- 1 Kauf ----------
s=Scene('Main','Pro gekauft',5400)
b=''
# Zahlung läuft: Zack flitzt, die Spur ist der Balken
Z='M-20 400 L30 382 L62 416 L100 384 L134 416 L172 384 L206 416 L244 384 L278 416 L316 384 L350 416 L440 392'
run=[(0,0,IO),(1250,100,LIN)]
tr=s.k([(0,'stroke-dashoffset:100;opacity:1',IO),(1250,'stroke-dashoffset:0;opacity:1',LIN),(1400,'stroke-dashoffset:0;opacity:1',OUT),(1650,'stroke-dashoffset:0;opacity:0')])
b+=f'<svg aria-hidden="true" width="390" height="844" viewBox="0 0 390 844" fill="none" style="position: absolute; inset: 0"><path class="{tr}" d="{Z}" pathLength="100" stroke-dasharray="100" stroke="{BLUE}" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"></path></svg>'
fl=s.k([(0,'offset-distance:0%;opacity:1',IO),(1250,'offset-distance:100%;opacity:1',HOLD),(1300,'offset-distance:100%;opacity:0')],f"offset-path:path('{Z}');offset-rotate:0deg;")
b+=pt(0,0,tip(130,zack(s,130,[(0,'dash','konzentriert')],bob=False)),fl)
b+=f'<p class="{s.k([(0,"opacity:1"),(1150,"opacity:1"),(1400,"opacity:0")])}" style="position: absolute; left: 0; right: 0; top: 460px; margin: 0; text-align: center; font-weight: 700; font-size: 18px">Zahlung läuft …</p>'
# Zack schreibt „Pro“ in drei Zügen, der Unterstrich ist seine Zickzack-Spur
P1='M112 142 C106 200 98 262 84 330 L112 170 C134 128 200 132 198 182 C196 230 138 250 98 240'
H1='C120 200 176 190 194 246'
P2='M194 246 C194 278 188 306 184 332 C188 292 204 252 236 252 C230 262 232 270 238 280 C250 300 252 262 280 252 C322 244 336 284 318 312 C300 338 262 334 258 304 C254 278 268 258 286 252 C304 262 326 260 344 246'
H2='C366 250 372 330 350 372'
P3='M350 372 L312 356 L274 378 L236 357 L198 379 L160 358 L122 380 L88 360 L52 380'
P=P1+' '+H1+' '+P2.split(' ',2)[2]+' '+H2+' '+P3.split(' ',2)[2]
l=[plen(P1),plen('M98 240 '+H1),plen(P2),plen('M344 246 '+H2),plen(P3)];tot=sum(l)
t0,p1,h1,p2,h2,t2=1500,2060,2200,2760,2880,3220
b+=f'<svg role="img" aria-label="Pro" width="390" height="410" viewBox="0 0 390 410" fill="none" style="position: absolute; left: 0; top: 0">'+ink(s,P1,t0,p1,15)+ink(s,P2,h1,p2,15)+ink(s,P3,h2,t2,15)+'</svg>'
fr=[(t0-160,'offset-distance:0%;opacity:0',HOLD),(t0-150,'offset-distance:0%;opacity:1',LIN),(t0,'offset-distance:0%;opacity:1',LIN)];acc=0
for q,T in zip(l,(p1,h1,p2,h2,t2)): acc+=q;fr.append((T,f'offset-distance:{acc/tot*100:.2f}%;opacity:1',LIN))
t1=p2
# nach dem Schreiben: Sprung in die Mitte
LX,LY=195-52,548-380
mx=s.k([(t2,'transform:translateX(0)',LIN),(t2+520,f'transform:translateX({LX}px)')])
my=s.k([(t2,'transform:translateY(0)',UP),(t2+190,'transform:translateY(-70px)',DOWN),(t2+520,f'transform:translateY({LY}px)')])
fo=s.k(fr,f"offset-path:path('{P}');offset-rotate:0deg;")
drop=s.k([(t0-160,'transform:translateY(-260px) scale(.7)',IN),(t0,'transform:translateY(0) scale(.7)',LIN),(t2,'transform:translateY(0) scale(.7)',BACK),(t2+420,'transform:translateY(0) scale(1)')])
L=t2+520
sq=s.k([(L-120,'transform:scale(.94,1.07)',LIN),(L,'transform:scale(1)',OUT),(L+80,'transform:scale(1.2,.76)',OUT),(L+260,'transform:scale(.92,1.12)',IO),(L+430,'transform:scale(1.03,.97)',IO),(L+580,'transform:none')])
lean=s.k([(t0,'transform:rotate(14deg)',IO),(t0+300,'transform:rotate(20deg)',IO),(t0+620,'transform:rotate(9deg)',IO),(t0+940,'transform:rotate(19deg)',IO),(t1,'transform:rotate(12deg)',IO),(t1+200,'transform:rotate(-14deg)',IO),(t2,'transform:rotate(-14deg)',IO),(L,'transform:rotate(0deg)')])
inner=zack(s,176,[(0,'dash','konzentriert'),(t2,'staunen',None),(L,'jubeln',None)],wave='B')
b+=shadow(195,556,96,s.k([(L-200,'opacity:0;transform:scale(.4)',IN),(L,'opacity:1;transform:none')]))
b+=confetti(s,195,500,L+20,30)
b+=pt(0,0,pt(0,0,pt(0,0,pt(0,0,tip(176,f'<div class="{lean}" style="transform-origin: 50% 86%"><div class="{sq}" style="transform-origin: 50% 86%">{inner}</div></div>'),drop),fo),my),mx)
b+=f'<h1 class="{s.wipe(L+120,420)}" style="position: absolute; left: 0; right: 0; top: 66px; margin: 0; text-align: center; font: 700 46px/1 {CAV}; color: {INK}">Zack, du hast</h1>'
# Die gelben Schildchen springen ab, Haken kommen
items=['Exporte','Arbeitsblätter','Mindmaps','ChatGPT']; g=''
for i,t in enumerate(items):
    T=L+300+i*110; 
    tag=s.k([(L+150,'opacity:1;transform:none',UP),(T,'opacity:1;transform:none',UP),(T+180,'opacity:1;transform:translate(6px,-34px) rotate(24deg)',DOWN),(T+430,'opacity:0;transform:translate(20px,46px) rotate(120deg)')])
    ck=s.k([(T+80,'stroke-dashoffset:30;opacity:0',HOLD),(T+81,'stroke-dashoffset:30;opacity:1',OUT),(T+360,'stroke-dashoffset:0;opacity:1')])
    g+=f'<div class="{s.rise(L-60+i*50,18,300)}" style="position: relative; box-sizing: border-box; height: 50px; padding: 0 14px; display: flex; align-items: center; justify-content: space-between; background: {PANEL}; border: 1.5px solid #d6d1c4; border-radius: 12px; font-size: 14.5px; font-weight: 700">{t}<svg aria-hidden="true" width="22" height="20" viewBox="0 0 22 20" fill="none"><path class="{ck}" d="M3 11l6 6L19 3" stroke-dasharray="30" stroke="{BLUE}" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"></path></svg><span class="{tag}" style="position: absolute; right: 7px; top: 12px; background: {GELB}; border-radius: 6px; padding: 2px 6px; font-size: 13px; line-height: 20px">Pro</span></div>'
b+=f'<div style="position: absolute; left: 24px; right: 24px; top: 584px; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px">{g}</div>'
b+=para(s,L+520,'{{ sub }}',712)
b+=btn(s,L+620,'Mein Blatt in GoodNotes öffnen')
s.app=[('Mein Blatt in GoodNotes öffnen','{{ knopf }}')]
s.props={'plan':{'editor':'enum','options':['1 Jahr','30 Tage','Für immer'],'default':'1 Jahr'}}
s.vals="\n      sub: { '30 Tage': 'Bis ' + this.day(30) + '. Endet von selbst.', 'Für immer': 'Bezahlt. Fertig. Nie wieder etwas zahlen.' }[this.props.plan] || 'Ein Jahr lang. Endet von selbst.',"
write(s,b)

# ---------- 2 Testwoche ----------
s=Scene('Testwoche','Testwoche gestartet',4800)
b=''
X=[42+i*43.7 for i in range(8)];Y=[326 if i%2==0 else 384 for i in range(8)];Q=7
auf=[420]+[420+225*i for i in range(1,8)]          # Landung je Tag
back0,back1=2220,2860                              # großer Salto zurück
line='M'+' L'.join(f'{x:.0f} {y+27:.0f}' for x,y in zip(X,Y))
lc=s.k([(420,'stroke-dashoffset:100',LIN),(auf[-1],'stroke-dashoffset:0')])
b+=f'<svg aria-hidden="true" width="390" height="844" viewBox="0 0 390 844" fill="none" style="position: absolute; inset: 0"><path class="{lc}" d="{line}" pathLength="100" stroke-dasharray="100" stroke="{BLUE}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"></path></svg>'
bell='<path d="M8 17c1-2 1-4 1-7a5 5 0 0 1 10 0c0 3 0 5 1 7zM12 20.5a2 2 0 0 0 4 0" stroke="#1d2433" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" fill="none"></path>'
for i,(x,y,t) in enumerate(zip(X,Y,auf)):
    fr=[(0,'transform:none',HOLD),(t,'transform:none',OUT),(t+70,'transform:translateY(12px)',BACK),(t+330,'transform:none')]
    if i==0: fr+=[(back1,'transform:none',OUT),(back1+80,'transform:translateY(16px)',BACK),(back1+400,'transform:none')]
    dip=s.k(fr); final={0:BLUE,5:GELB,7:PANEL}.get(i,SKY)
    col=s.k([(0,f'background:{PANEL}',HOLD),(t,f'background:{SKY if i==0 else final}',HOLD)]+([(back1,f'background:{BLUE}')] if i==0 else [(t+1,f'background:{final}')]))
    inner=f'<span style="font-size: 17px; font-weight: 800">{{{{ d{i} }}}}</span>'
    if i==0: inner=f'<span class="{s.at(back1,False)}" style="position: absolute; font-size: 17px; font-weight: 800">{{{{ d0 }}}}</span><span class="{s.at(back1)}" style="position: absolute; color: #fff; font-size: 17px; font-weight: 800">{{{{ d0 }}}}</span>'
    if i==5:
        rg=s.k([(t,'transform:scale(0)',BACK),(t+260,'transform:scale(1)',IO),(t+360,'transform:rotate(18deg)',IO),(t+460,'transform:rotate(-16deg)',IO),(t+560,'transform:rotate(12deg)',IO),(t+660,'transform:rotate(-8deg)',IO),(t+760,'transform:none')],'transform-origin:50% 10%;')
        inner=f'<span class="{s.at(t,False)}" style="position: absolute; font-size: 17px; font-weight: 800">{{{{ d5 }}}}</span><svg class="{rg}" aria-hidden="true" width="28" height="26" viewBox="0 0 28 26" style="position: absolute">{bell}</svg>'
    b+=f'<div class="{s.pop(40+i*45,300,.3)}" style="position: absolute; left: {x-26:.1f}px; top: {y}px"><div class="{dip}"><div class="{col}" style="position: relative; width: 52px; height: 52px; box-sizing: border-box; border: 3px solid {INK}; border-radius: 13px; display: grid; place-items: center">{inner}</div></div></div>'
# Zacks Hüpfer
mx=[(0,f'transform:translateX({X[0]:.1f}px)',LIN),(auf[0]+40,f'transform:translateX({X[0]:.1f}px)',LIN)];my=[(130,'transform:translateY(-160px)',IN),(auf[0],f'transform:translateY({Y[0]+2}px)',LIN)];sq=[(auf[0],'transform:scale(.95,1.06)',OUT)]
for i in range(1,8):
    a,c=auf[i-1]+60,auf[i]
    mx+=[(a,f'transform:translateX({X[i-1]:.1f}px)',LIN),(c,f'transform:translateX({X[i]:.1f}px)',LIN)]
    top=min(Y[i-1],Y[i])-46
    my+=[(auf[i-1]+30,f'transform:translateY({Y[i-1]+12}px)',OUT),(a,f'transform:translateY({Y[i-1]+4}px)',UP),((a+c)/2,f'transform:translateY({top}px)',DOWN),(c,f'transform:translateY({Y[i]+2}px)',OUT)]
    sq+=[(auf[i-1]+35,'transform:scale(1.16,.82)',OUT),(a+30,'transform:scale(.93,1.09)',IO),(c,'transform:scale(.97,1.04)',OUT)]
mx+=[(back0,f'transform:translateX({X[7]:.1f}px)','cubic-bezier(.4,.1,.6,.9)'),(back1,f'transform:translateX({X[0]+6:.1f}px)')]
my+=[(auf[7]+40,f'transform:translateY({Y[7]+12}px)',BACK),(back0-90,f'transform:translateY({Y[7]+2}px)',OUT),(back0,f'transform:translateY({Y[7]+8}px)',UP),((back0+back1)/2,f'transform:translateY({Y[0]-170}px)',DOWN),(back1,f'transform:translateY({Y[0]+2}px)',OUT),(back1+80,f'transform:translateY({Y[0]+18}px)',BACK),(back1+400,f'transform:translateY({Y[0]+2}px)')]
sq+=[(auf[7]+45,'transform:scale(1.18,.8)',BACK),(back0-120,'transform:none',OUT),(back0,'transform:scale(1.2,.76)',OUT),(back0+130,'transform:scale(.9,1.12)',IO),(back1,'transform:scale(.95,1.06)',OUT),(back1+80,'transform:scale(1.24,.72)',OUT),(back1+260,'transform:scale(.93,1.1)',IO),(back1+440,'transform:none')]
spin=s.k([(back0+40,'transform:rotate(0deg)','cubic-bezier(.4,.2,.6,.8)'),(back1-20,'transform:rotate(-360deg)')],'transform-origin:50% 58%;')
z=zack(s,124,[(0,'staunen','begeistert'),(auf[0],'dash','begeistert'),(back0,'jubeln',None),(back1,'hero',None)])
b+=pt(0,0,pt(0,0,tip(124,f'<div class="{spin}"><div class="{s.k(sq)}" style="transform-origin: 50% 86%">{z}</div></div>'),s.k(my)),s.k(mx))
def note(x,t,a,c,al): return f'<div class="{s.rise(t,10,320)}" style="position: absolute; top: 456px; {x}; text-align: {al}; font-size: 14px; line-height: 1.35"><b>{a}</b><br>{c}</div>'
b+=note('left: 16px',auf[0]+120,'Heute','0 €','left')+note('left: 210px; width: 100px',auf[5]+120,'{{ remind }}','Erinnerung','center')+note('right: 12px',auf[7]+60,'{{ charge }}','24,99 €','right')
b+=head(s,back1+80,'Deine Testwoche läuft.',546,44)+para(s,back1+260,'Alles ist offen. Abbrechen geht jederzeit im Konto, dann zahlst du nichts.',608)
b+=btn(s,back1+400,'Losschreiben')
s.app=[('24,99 €','{{ preis }}')]
s.vals='\n      remind: this.short(5), charge: this.short(7), '+' '.join(f'd{i}: this.short({i}).split(".")[0],' for i in range(8))+''
write(s,b)
def buttons(s,t,a,b,ha='',hb='',ka=1,kb=2): return btn(s,t,a,88,ka,href=ha)+btn(s,t+80,b,24,kb,href=hb)
def stat(s,t,kids,style): return f'<div class="{s.rise(t) if t is not None else ""}" style="position: absolute; {style}">{kids}</div>'
# ---------- 3 Limit ----------
s=Scene('Limit','Monatslimit erreicht',5200);b=''
b+=f'<div style="position: absolute; left: 24px; top: 168px; width: 342px; height: 236px; box-sizing: border-box; background: {PANEL}; border: 1.5px solid #d6d1c4; border-radius: 14px"></div>'
lines=[248,304,360]
b+=layer(''.join(f'<path d="M44 {y+6}H346" stroke="#cfd7f3" stroke-width="2"></path>' for y in lines))
A=scrawl(52,336,lines[0],4);B=scrawl(52,336,lines[1],9);C=scrawl(52,186,lines[2],5);Dd=scrawl(186,262,lines[2],7,8)
segs=[(A,400,1080),(None,1080,1200),(B,1200,1880),(None,1880,2000),(C,2000,2420),(Dd,2420,2820)]
full=A+' C346 200 60 200 52 304 '+join(B)+' C346 256 60 256 52 360 '+join(C)+' '+join(Dd)
ls=[plen(A),plen('M322 248 C346 200 60 200 52 304'),plen(B),plen('M322 304 C346 256 60 256 52 360'),plen(C),plen(Dd)];tot=sum(ls)
dry=s.wipe(2420,400)
b+=layer(ink(s,A,400,1080,4)+ink(s,B,1200,1880,4)+ink(s,C,2000,2420,4)+f'<g class="{dry}"><path d="{Dd}" stroke="#a9b4dd" stroke-width="2.5" stroke-dasharray="3 6" stroke-linecap="round"></path></g>')
# Patronen laufen aus
for i in range(5):
    a=400+i*404;f=[(0,'transform:scaleY(.94)',LIN),(a,'transform:scaleY(.94)',LIN),(a+404,'transform:scaleY(0)')]
    wob=s.k([(a+404,'transform:none',OUT),(a+470,'transform:rotate(-9deg)',IO),(a+560,'transform:rotate(7deg)',IO),(a+660,'transform:none')],'transform-origin:50% 100%;')
    b+=f'<div class="{wob}" style="position: absolute; left: {54+i*60}px; top: 72px; width: 42px; height: 66px">{kart(s,0,0,f)}</div>'
fr=[(0,'offset-distance:0%',HOLD),(400,'offset-distance:0%',LIN)];acc=0
for q,(_,x,y) in zip(ls,segs): acc+=q;fr.append((y,f'offset-distance:{acc/tot*100:.2f}%',LIN))
mv=s.k(fr,f"offset-path:path('{full}');offset-rotate:0deg;")
en=s.k([(60,'transform:translateY(-330px)',IN),(400,'transform:none')])
# schütteln, noch ein Versuch, nichts
sh=[(2820,'transform:none',OUT),(2950,'transform:translateY(-34px) rotate(-10deg)',IO)]
for i in range(6): sh.append((3020+i*70,f'transform:translateY(-34px) rotate({14 if i%2==0 else -14}deg)',IO))
sh+=[(3480,'transform:translateY(-34px) rotate(0deg)',IN),(3580,'transform:none')]
sq=s.k(land(s,400,.8)+[(3580,'transform:none',OUT),(3660,'transform:scale(1.2,.76)',OUT),(3860,'transform:scale(.95,1.06)',IO),(4060,'transform:none')],'transform-origin:50% 86%;')
z=zack(s,126,[(0,'dash','konzentriert'),(2820,'staunen',None),(3580,'hero','oops')])
b+=pt(0,0,pt(0,0,pt(0,0,tip(126,f'<div class="{sq}">{z}</div>'),s.k(sh)),mv),en)
# letzter Tropfen
dr=s.k([(3330,'opacity:0;transform:scale(0)',OUT),(3440,'opacity:1;transform:scale(1)',IN),(3700,'opacity:1;transform:translateY(34px) scale(1)',HOLD),(3710,'opacity:0;transform:translateY(34px)')])
b+=layer(f'<g transform="translate(262 336)"><path class="{dr}" d="M0 -9C5 -2 7 1 7 5A7 7 0 0 1 -7 5C-7 1 -5 -2 0 -9Z" fill="{BLUE}" stroke="{INK}" stroke-width="2.5"></path></g>')
b+=head(s,3650,'Tinte alle.',434,56)+para(s,3800,'Deine 5 Exporte sind für diesen Monat aufgebraucht. Am {{ first }} kommen 5 neue.',502,320)
b+=stat(s,3950,f'{check(s,4250)}<span>Dieses Blatt ist gespeichert.</span>',f'left: 24px; right: 24px; top: 590px; height: 54px; box-sizing: border-box; display: flex; gap: 10px; align-items: center; justify-content: center; background: {SKY}; border-radius: 12px; font-weight: 700')
b+=buttons(s,4050,'Mit Pro weiterschreiben','Bis {{ month }} warten','Main.dc.html','NeuerMonat.dc.html')
s.vals="\n      first: this.month(1, { day: 'numeric', month: 'long' }), month: this.month(1, { month: 'long' }),"
write(s,b)

# ---------- 4 Kündigen wollen: Knöpfe stehen vom ersten Moment an ----------
s=Scene('Kuendigen','Kündigen wollen',4200);b=''
b+=f'<h1 style="position: absolute; left: 20px; right: 20px; top: 52px; margin: 0; text-align: center; font: 700 52px/1 {CAV}; color: {BLUE}">Pro kündigen?</h1>'
b+=f'<p style="position: absolute; left: 35px; width: 320px; top: 114px; margin: 0; text-align: center; color: #4b5161">{{{{ info }}}}</p>'
# Lineal mit Restzeit
ticks=''.join(f'<path d="M{44+i*10} 400v{16 if i%5==0 else 9}" stroke="{INK}" stroke-width="2"></path>' for i in range(31))
b+=layer(f'<rect x="28" y="400" width="334" height="46" rx="7" fill="{GELB}" stroke="{INK}" stroke-width="3"></rect>{ticks}')
x0,x1=48,316;hops=[(420,x0),(760,115),(1080,182),(1400,249),(1740,x1)]
mx=[(0,f'transform:translateX({x0}px)',LIN)];my=[(80,'transform:translateY(-120px)',IN),(420,'transform:translateY(400px)',LIN)];sq=land(s,420,.7)[:3]
for i in range(1,5):
    (a,xa),(c,xb)=hops[i-1],hops[i];mx+=[(a+70,f'transform:translateX({xa}px)',LIN),(c,f'transform:translateX({xb}px)',LIN)]
    my+=[(a+70,'transform:translateY(400px)',UP),((a+70+c)/2,'transform:translateY(348px)',DOWN),(c,'transform:translateY(400px)',LIN)]
    sq+=[(a+100+90,'transform:scale(.93,1.08)',IO),(c,'transform:none',OUT),(c+60,'transform:scale(1.16,.82)',OUT)]
sq+=[(1740+240,'transform:scale(.95,1.07)',IO),(1740+420,'transform:none')]
zz='M48 424 L81 435 L115 424 L148 435 L182 424 L215 435 L249 424 L282 435 L316 424'
b+=layer(ink(s,zz,420,1740,6))
z=zack(s,136,[(0,'spaehen',None),(420,'dash','smirk'),(1740,'denken',None)])
b+=pt(0,0,pt(0,0,tip(136,f'<div class="{s.k(sq)}" style="transform-origin: 50% 86%">{z}</div>'),s.k(my)),s.k(mx))
b+=f'<p style="position: absolute; left: 30px; top: 454px; margin: 0; font-size: 14px; font-weight: 700">Heute</p><p class="{s.rise(1780,10)}" style="position: absolute; right: 30px; top: 454px; margin: 0; font-size: 14px; font-weight: 700">Pro bis {{{{ end }}}}</p>'
rows=''.join(f'<div style="display: flex; align-items: center; gap: 12px; min-height: 40px; font-weight: 700">{check(s,2100+i*130)}<span>{t}</span></div>' for i,t in enumerate(['Deine Handschrift bleibt','Alle Blätter bleiben','5 Exporte im Monat bleiben']))
b+=f'<div style="position: absolute; left: 28px; right: 28px; top: 510px; box-sizing: border-box; padding: 10px 18px; background: {PANEL}; border: 1.5px solid #d6d1c4; border-radius: 14px">{rows}</div>'
def sbtn(t,bot,k,h): return re.sub(r'class="k\d+" ','',btn(s,0,t,bot,k,href=h))
b+=sbtn('Jetzt kündigen',88,1,'Gekuendigt.dc.html')+sbtn('Pro behalten',24,2,'').replace('<button ','<button onClick="{{ keep }}" ')
s.state=', kept: false'
s.props={'art':{'editor':'enum','options':['Abo','Testwoche'],'default':'Abo'}}
s.vals="\n      end: this.short(this.props.art === 'Testwoche' ? 7 : 30), keep: () => this.setState({ kept: true }), info: s.kept ? 'Alles klar. Es bleibt, wie es ist.' : this.props.art === 'Testwoche' ? 'Kein Problem. Du zahlst dann keinen Cent.' : 'Kein Problem. Du zahlst dann nichts mehr.',"
write(s,b)

# ---------- 5 Gekündigt ----------
s=Scene('Gekuendigt','Gekündigt',5000);b=''
fold=1650;fly=2150;CK='M136 330 L164 358 L236 286'
sheet=s.k([(0,'transform:translateY(40px) rotate(-3deg);opacity:0',OUT),(350,'transform:none;opacity:1',LIN),(fold,'transform:none;opacity:1',IN),(fold+170,'transform:scale(.55,1) skewY(8deg);opacity:1',IN),(fold+330,'transform:scale(.12,.5) rotate(24deg);opacity:1',HOLD),(fold+331,'transform:scale(.12,.5);opacity:0')])
b+=f'<div class="{sheet}" style="position: absolute; left: 105px; top: 160px; width: 180px; height: 232px; box-sizing: border-box; background: {PANEL}; border: 3px solid {INK}; border-radius: 8px; padding: 18px 20px"><b style="font: 700 28px/1 {CAV}">Kündigung</b><div style="height: 5px; border-radius: 3px; margin-top: 18px; background: {SILB}"></div><div style="height: 5px; border-radius: 3px; margin-top: 12px; background: {SILB}"></div><div style="height: 5px; width: 60%; border-radius: 3px; margin-top: 12px; background: {SILB}"></div><svg aria-hidden="true" width="390" height="400" viewBox="0 0 390 400" fill="none" style="position: absolute; left: -108px; top: -163px">{ink(s,CK,800,1180,11,IO)}</svg></div>'
F='M195 276 C120 250 70 180 130 130 C200 80 270 170 210 200 C150 220 170 110 300 90 L450 40'
tr=s.k([(fly,'stroke-dashoffset:100;opacity:0',HOLD),(fly+1,'stroke-dashoffset:100;opacity:1',IO),(fly+1250,'stroke-dashoffset:0;opacity:1')])
b+=layer(f'<defs><mask id="m1" maskUnits="userSpaceOnUse" x="0" y="0" width="390" height="844"><path class="{tr}" d="{F}" pathLength="100" stroke-dasharray="100.5" stroke="#fff" stroke-width="14"></path></mask></defs><path d="{F}" mask="url(#m1)" stroke="{BLUE}" stroke-width="4" stroke-dasharray="2 13" stroke-linecap="round"></path>')
pl=s.k([(fold+300,'transform:scale(0) rotate(-90deg)',BACK),(fold+480,'transform:scale(1.15) rotate(0deg)',IO),(fly,'transform:none')])
fo=s.k([(fly,'offset-distance:0%;offset-rotate:0deg',IO),(fly+1250,'offset-distance:100%;offset-rotate:0deg')],f"offset-path:path('{F}');")
rock=s.k([(fly,'transform:rotate(-12deg)',IO),(fly+250,'transform:rotate(-150deg)',LIN),(fly+520,'transform:rotate(-30deg)',LIN),(fly+720,'transform:rotate(130deg)',LIN),(fly+860,'transform:rotate(230deg)',LIN),(fly+1010,'transform:rotate(330deg)',LIN),(fly+1250,'transform:rotate(338deg)')])
b+=pt(0,0,f'<div class="{rock}"><svg class="{pl}" aria-hidden="true" width="88" height="64" viewBox="0 0 88 64" fill="none" stroke="{INK}" stroke-width="3.5" stroke-linejoin="round" style="position: absolute; left: -44px; top: -32px; overflow: visible"><path d="M4 8L84 32L30 40Z" fill="{PANEL}"></path><path d="M30 40L84 32L36 60Z" fill="{SKY}"></path><path d="M4 8L30 40L36 60L42 41" fill="{SILB}"></path></svg></div>',fo)
mx=s.k([(0,'transform:translateX(420px)',LIN),(380,'transform:translateX(420px)',LIN),(800,'transform:translateX(136px)',IO),(910,'transform:translateX(164px)',IO),(1180,'transform:translateX(236px)',LIN),(1250,'transform:translateX(236px)',LIN),(1640,'transform:translateX(318px)',LIN),(2900,'transform:translateX(318px)',LIN),(3300,'transform:translateX(195px)')])
my=s.k([(380,'transform:translateY(300px)',UP),(590,'transform:translateY(230px)',DOWN),(800,'transform:translateY(330px)',IO),(910,'transform:translateY(358px)',IO),(1180,'transform:translateY(286px)',UP),(1400,'transform:translateY(210px)',DOWN),(1640,'transform:translateY(430px)',LIN),(2900,'transform:translateY(430px)',UP),(3080,'transform:translateY(360px)',DOWN),(3300,'transform:translateY(450px)')])
sq=s.k(land(s,1640)+[(2820,'transform:none',OUT),(2900,'transform:scale(1.12,.84)',OUT),(3000,'transform:none',LIN)]+land(s,3300)[1:],'transform-origin:50% 86%;')
sc=s.k([(1180,'transform:scale(.72)',OUT),(1640,'transform:scale(.8)',LIN),(2900,'transform:scale(.8)',OUT),(3300,'transform:scale(1)')])
z=zack(s,196,[(0,'dash','konzentriert'),(1200,'jubeln','begeistert'),(1640,'hero','begeistert'),(fly,'staunen',None),(2900,'winken','zwinkern')],wave='R')
b+=shadow(195,460,104,s.k([(3100,'opacity:0;transform:scale(.4)',IN),(3300,'opacity:1;transform:none')]))
b+=pt(0,0,pt(0,0,pt(0,0,tip(196,f'<div class="{sq}">{z}</div>'),sc),my),mx)
b+=head(s,3380,'Gekündigt. Bis bald!',500,48)+para(s,3540,'Pro bleibt bis zum {{ end }} offen. Danach zahlst du nichts mehr.',566,320)
b+=stat(s,3680,'Die Bestätigung kommt per Mail.','left: 24px; right: 24px; top: 640px; text-align: center; font-size: 15px; font-weight: 700')
b+=btn(s,3760,'Weiterschreiben')
s.vals="\n      end: this.day(30),"
write(s,b)

# ---------- 6 Neuer Monat ----------
s=Scene('NeuerMonat','Neuer Monat, Limit wieder voll',5000);b=''
def page(m,d,cls='',z=''): return f'<div class="{cls}" style="position: absolute; left: 0; top: 0; width: 164px; height: 176px; box-sizing: border-box; background: {PANEL}; border: 3px solid {INK}; border-radius: 12px; overflow: hidden; text-align: center; {z}"><div style="height: 44px; background: {ROSA}; border-bottom: 3px solid {INK}; display: grid; place-items: center; font-weight: 800; font-size: 17px">{m}</div><div style="font: 700 100px/122px {CAV}">{d}</div></div>'
rip=900
r=s.k([(500,'transform:none;opacity:1',IO),(660,'transform:rotate(-3deg);opacity:1',IO),(rip-60,'transform:rotate(2deg);opacity:1',IN),(rip+160,'transform:translate(10px,-46px) rotate(9deg);opacity:1',DOWN),(rip+720,'transform:translate(150px,330px) rotate(74deg);opacity:1',LIN),(rip+860,'transform:translate(176px,440px) rotate(92deg);opacity:0')],'transform-origin:10% 0;')
bump=s.k([(rip,'transform:none',OUT),(rip+110,'transform:scale(1.07)',BACK),(rip+420,'transform:none')])
b+=f'<div class="{bump}" style="position: absolute; left: 36px; top: 84px; width: 164px; height: 176px; z-index: 5">{page("{{ neu }}","1")}{page("{{ alt }}","{{ last }}",r)}<i style="position: absolute; left: 34px; top: -12px; width: 12px; height: 26px; box-sizing: border-box; border: 3px solid {INK}; border-radius: 6px; background: {SILB}"></i><i style="position: absolute; right: 34px; top: -12px; width: 12px; height: 26px; box-sizing: border-box; border: 3px solid {INK}; border-radius: 6px; background: {SILB}"></i></div>'
b+=shadow(292,268,92)
jumps=[1900+i*170 for i in range(5)]
my=[(1180,'transform:translateY(262px)',UP),(1340,'transform:translateY(200px)',DOWN),(1520,'transform:translateY(262px)',LIN)]
J=2900;my+=[(J,'transform:translateY(262px)',UP),(J+200,'transform:translateY(170px)',DOWN),(J+420,'transform:translateY(262px)')]
sq=s.k(land(s,1520,.8)+[(J-90,'transform:none',OUT),(J,'transform:scale(1.18,.78)',OUT),(J+100,'transform:scale(.92,1.1)',LIN)]+land(s,J+420)[1:],'transform-origin:50% 86%;')
z=zack(s,170,[(0,'schlafen',None),(1180,'staunen',None),(1700,'hero','begeistert'),(J,'jubeln',None)],wave='B')
b+=pt(292,0,pt(0,0,tip(170,f'<div class="{sq}">{z}</div>'),s.k(my)))
# Füllen mit Überschwappen
def refill(x,y,t,w=42,h=66):
    f=[(t,'transform:scaleY(0)',OUT),(t+260,'transform:scaleY(1)',IO),(t+380,'transform:scaleY(.86)',IO),(t+520,'transform:scaleY(.97)',IO),(t+640,'transform:scaleY(.94)')]
    c=s.k([(t+140,'transform:none',OUT),(t+230,'transform:translateY(-10px) scale(1.06)',BACK),(t+520,'transform:none')])
    return f'<div class="{c}" style="position: absolute; left: {x}px; top: {y}px; width: {w}px; height: {h}px">{kart(s,0,0,f,w,h)}</div>'
for i in range(5): b+=refill(28+i*50,330,jumps[i])
def foto(x,y,t):
    c=s.k([(t,f'background:{PANEL};transform:none',OUT),(t+90,f'background:{GELB};transform:translateY(-10px) rotate(-7deg)',BACK),(t+420,f'background:{GELB};transform:none')])
    return f'<div class="{c}" style="position: absolute; left: {x}px; top: {y}px; width: 60px; height: 46px; box-sizing: border-box; border: 3px solid {INK}; border-radius: 9px; display: grid; place-items: center"><i style="position: absolute; left: 10px; top: -9px; width: 18px; height: 8px; box-sizing: border-box; border: 3px solid {INK}; border-bottom: 0; border-radius: 4px 4px 0 0; background: {SILB}"></i><i style="width: 22px; height: 22px; box-sizing: border-box; border: 3px solid {INK}; border-radius: 50%; background: {PANEL}"></i></div>'
for i in range(3): b+=foto(28+i*74,440,2750+i*110)
b+=stat(s,2300,'<b style="font-size: 22px">5</b> Exporte','left: 288px; top: 348px')+stat(s,2950,'<b style="font-size: 22px">3</b> Fotos','left: 256px; top: 447px')
b+=confetti(s,292,200,J+60,14,8,110,130,300)
b+=head(s,3350,'Frische Tinte!',540,56)+para(s,3500,'Neuer Monat, alles wieder voll. Ganz von allein.',610)
b+=btn(s,3640,'Losschreiben')
s.vals="\n      neu: this.month(1, { month: 'long' }), alt: this.month(0, { month: 'long' }), last: new Date(new Date().getFullYear(), new Date().getMonth() + 1, 0).getDate(),"
write(s,b)

# ---------- 7 Erinnerung ----------
s=Scene('Erinnerung','Erinnerung vor der Zahlung',4600);b=''
EX,EY,EW,EH=65,300,260,166
drop=s.k([(0,'transform:translateY(-480px) rotate(-10deg)',IN),(460,'transform:none',OUT),(540,'transform:translateY(8px) scale(1.06,.9)',BACK),(800,'transform:none',LIN),(980,'transform:rotate(-4deg)',IO),(1070,'transform:rotate(4deg)',IO),(1160,'transform:rotate(-5deg)',IO),(1250,'transform:rotate(3deg)',IO),(1340,'transform:none')],'transform-origin:50% 100%;')
flap=s.k([(1340,'transform:scaleY(1)',IN),(1470,'transform:scaleY(0)',OUT),(1620,'transform:scaleY(-1)')],'transform-origin:50% 0;')
fz=s.k([(0,'z-index:4',HOLD),(1470,'z-index:1')])
spring=s.k([(1500,'transform:translateY(200px)',LIN),(1501,'transform:translateY(200px)','cubic-bezier(.15,.8,.35,1)'),(1800,'transform:translateY(-72px)',IO),(2040,'transform:translateY(16px)',IO),(2260,'transform:translateY(-6px)',IO),(2440,'transform:none')])
st=s.k([(1500,'transform:scale(.9,1.12)',LIN),(1760,'transform:scale(.88,1.16)',IO),(2040,'transform:scale(1.08,.9)',IO),(2260,'transform:scale(.97,1.03)',IO),(2440,'transform:none')],'transform-origin:50% 86%;')
z=zack(s,214,[(0,'staunen',None),(1760,'jubeln','begeistert'),(2300,'zeigen','zwinkern')],bob=False)
tri=lambda fill:f'<svg aria-hidden="true" width="{EW}" height="110" viewBox="0 0 {EW} 110" fill="none" style="display: block; overflow: visible"><path d="M4 2H{EW-4}L{EW/2+10} 94Q{EW/2} 102 {EW/2-10} 94Z" fill="{fill}" stroke="{INK}" stroke-width="4" stroke-linejoin="round"></path></svg>'
b+=f'<div class="{drop}" style="position: absolute; left: {EX}px; top: {EY}px; width: {EW}px; height: {EH}px">'
b+=f'<div style="position: absolute; inset: 0; box-sizing: border-box; border: 4px solid {INK}; border-radius: 12px; background: #c3cef5"></div>'
b+=f'<div class="{fz}" style="position: absolute; left: 0; top: 0"><div class="{flap}">{tri(SKY)}</div></div>'
b+=f'<div style="position: absolute; left: -70px; top: -300px; width: 400px; height: {300+EH-8}px; overflow: hidden; z-index: 2"><div class="{s.at(1500)}" style="position: absolute; left: 200px; top: 434px; width: 0; height: 0"><div class="{spring}" style="position: absolute; left: 0; top: 0; width: 0; height: 0">{tip(214,f"<div class={chr(34)}{st}{chr(34)}>{z}</div>")}</div></div></div>'
b+=f'<svg aria-hidden="true" width="{EW}" height="{EH}" viewBox="0 0 {EW} {EH}" fill="none" style="position: absolute; left: 0; top: 0; z-index: 3"><path d="M2 40L{EW/2} 104L{EW-2} 40V{EH-14}Q{EW-2} {EH-2} {EW-14} {EH-2}H14Q2 {EH-2} 2 {EH-14}Z" fill="{SKY}" stroke="{INK}" stroke-width="4" stroke-linejoin="round"></path><path d="M8 {EH-7}L{EW/2-24} 92M{EW-8} {EH-7}L{EW/2+24} 92" stroke="{INK}" stroke-width="3.5" stroke-linecap="round"></path></svg></div>'
# Glocke, auf die Zack zeigt
bp=s.k([(2300,'transform:scale(0)',BACK),(2620,'transform:none')])
bs=s.k([(2500,'transform:rotate(0deg)',IO)]+[(2600+i*110,f'transform:rotate({(1 if i%2==0 else -1)*(26-i*3)}deg)',IO) for i in range(8)]+[(3500,'transform:none')],'transform-box:view-box;transform-origin:50% 8%;')
b+=f'<div class="{bp}" style="position: absolute; left: 302px; top: 176px"><svg class="{bs}" aria-hidden="true" width="76" height="80" viewBox="0 0 76 80" fill="none" stroke="{INK}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" style="overflow: visible"><path d="M31 66a7.500 7.500 0 0 0 14 0" fill="{SILB}"></path><path d="M10 62C17 54 16 46 17 34C18 20 27 13 38 13S58 20 59 34C60 46 59 54 66 62Z" fill="{GELB}"></path><path d="M38 13V6"></path></svg></div>'
b+=head(s,2500,'Noch 2 Tage testen',504,48)+para(s,2660,'Am {{ charge }} zahlst du einmal 24,99 € für ein Jahr Pro. Oder du brichst vorher ab.',570,320)
b+=buttons(s,2800,'Alles klar','Testwoche abbrechen','','Kuendigen.dc.html')
s.app=[('24,99 €','{{ preis }}'),('Noch 2 Tage testen','{{ rest }}')]
s.vals="\n      charge: this.day(2),"
write(s,b)

# ---------- 8 Geschenk ----------
s=Scene('Geschenk','Geschenk für alte Konten',5400);b=''
O=1750;bx,by,bw,bh=95,356,200,128
shk=[(0,'transform:translateY(-420px)',IN),(420,'transform:none',OUT),(500,'transform:scale(1.1,.86)',BACK),(760,'transform:none',LIN)]
for j,(t,a) in enumerate([(850,3),(1130,6),(1420,10)]): shk+=[(t,'transform:none',IO),(t+60,f'transform:rotate({-a}deg) translateY({-a}px)',IO),(t+130,f'transform:rotate({a}deg) translateY({-a}px)',IO),(t+200,'transform:none',LIN)]
shk+=[(O-60,'transform:scale(1.12,.84)',OUT),(O+60,'transform:scale(.95,1.08)',IO),(O+260,'transform:none')]
sh=s.k(shk,'transform-origin:50% 100%;')
lid=s.k([(O,'transform:none',UP),(O+420,'transform:translate(60px,-300px) rotate(200deg)',DOWN),(O+980,'transform:translate(86px,96px) rotate(376deg)',OUT),(O+1080,'transform:translate(90px,80px) rotate(384deg)',IN),(O+1180,'transform:translate(92px,97px) rotate(380deg)')])
spr=s.k([(O,'transform:translateY(170px)','cubic-bezier(.15,.8,.35,1)'),(O+380,'transform:translateY(-120px)',DOWN),(O+800,'transform:translateY(20px)',BACK),(O+1080,'transform:none')])
st=s.k([(O,'transform:scale(.86,1.18)',LIN),(O+300,'transform:scale(.94,1.08)',IO),(O+800,'transform:none',OUT),(O+870,'transform:scale(1.18,.8)',OUT),(O+1060,'transform:scale(.95,1.06)',IO),(O+1240,'transform:none')],'transform-origin:50% 86%;')
spin=s.k([(O+90,'transform:rotate(0deg)','cubic-bezier(.3,.3,.6,.9)'),(O+640,'transform:rotate(360deg)')],'transform-origin:50% 56%;')
z=zack(s,204,[(0,'staunen',None),(O+640,'jubeln',None)],wave='B',bob=False)
b+=shadow(195,486,230)
b+=f'<div class="{sh}" style="position: absolute; left: {bx}px; top: {by}px; width: {bw}px; height: {bh}px"><div style="position: absolute; left: 6px; right: 6px; top: 0; height: 40px; background: {ROSAD}; border: 4px solid {INK}; box-sizing: border-box"></div></div>'
b+=f'<div style="position: absolute; left: 0; top: 0; width: 390px; height: {by+bh-10}px; overflow: hidden"><div class="{s.at(O)}" style="position: absolute; left: 195px; top: {by+48}px; width: 0; height: 0"><div class="{spr}" style="width: 0; height: 0; position: absolute; left: 0; top: 0">{tip(204,f"<div class={chr(34)}{spin}{chr(34)}><div class={chr(34)}{st}{chr(34)}>{z}</div></div>")}</div></div></div>'
b+=confetti(s,195,350,O+30,34,21,185,300,330)
b+=f'<div class="{sh}" style="position: absolute; left: {bx}px; top: {by}px; width: {bw}px; height: {bh}px"><div style="position: absolute; left: 6px; right: 6px; top: 20px; bottom: 0; background: {ROSA}; border: 4px solid {INK}; border-radius: 0 0 10px 10px"><div style="position: absolute; left: 50%; top: 0; bottom: 0; width: 30px; margin-left: -17px; background: {GELB}; border-left: 4px solid {INK}; border-right: 4px solid {INK}"></div></div>'
b+=f'<div class="{lid}" style="position: absolute; left: -6px; top: -14px; width: {bw+12}px; height: 40px; box-sizing: border-box; background: {ROSA}; border: 4px solid {INK}; border-radius: 9px"><div style="position: absolute; left: 50%; top: 0; bottom: 0; width: 30px; margin-left: -19px; background: {GELB}; border-left: 4px solid {INK}; border-right: 4px solid {INK}"></div><svg aria-hidden="true" width="96" height="44" viewBox="0 0 96 44" fill="{GELB}" stroke="{INK}" stroke-width="4" stroke-linejoin="round" style="position: absolute; left: 54px; top: -44px; overflow: visible"><path d="M48 40C30 40 6 34 8 16C10 0 40 8 48 40Z"></path><path d="M48 40C66 40 90 34 88 16C86 0 56 8 48 40Z"></path></svg></div></div>'
tg=s.k([(O+1100,'opacity:0;transform:translateY(-46px) scale(1.7) rotate(-14deg)',IN),(O+1320,'opacity:1;transform:scale(.92) rotate(-5deg)',BACK),(O+1520,'opacity:1;transform:rotate(-5deg)')])
b+=f'<div class="{tg}" style="position: absolute; left: 119px; top: 410px; width: 152px; box-sizing: border-box; text-align: center; background: {PANEL}; border: 3px solid {INK}; border-radius: 10px; padding: 4px 0; font: 700 28px/1.2 {CAV}">1 Monat Pro</div>'
b+=head(s,O+1400,'Für dich!',532,58)+para(s,O+1560,'Du warst von Anfang an dabei. Bis zum {{ end }} ist alles offen. Danach endet Pro von selbst.',604,320)
b+=stat(s,O+1700,'Willst du später mehr, zahlst du nur die Hälfte.','left: 24px; right: 24px; top: 694px; text-align: center; font-size: 15px; font-weight: 700')
b+=btn(s,O+1800,'Losschreiben')
s.vals="\n      end: this.day(30),"
write(s,b)
