# Zack – Maskottchen von Handschrift. Alle Figuren als SVG-Strings (viewBox 0 0 240 240).
# Neu erzeugen: python3 scripts/maskottchen/zack.py && python3 scripts/maskottchen/sidekicks.py  (schreibt nach img/maskottchen/)
INK='#1d2433'; BLUE='#2b4acb'; BLUE_D='#2139a8'; BLUE_L='#6f8af0'
PINK='#f4a3a8'; PINK_D='#e5868f'; WOOD='#f1d3a8'; WOOD_D='#dfb985'
SILVER='#d3d8e2'; SILVER_D='#aeb5c4'; CREAM='#fffefb'; YEL='#f5c542'; SKY='#dfe6fb'

def wrap(inner, vb="0 0 240 240", size=240):
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{vb}" width="{size}" height="{size}" fill="none" stroke-linecap="round" stroke-linejoin="round">{inner}</svg>'

# ---------------- Hände (Handschuhe) – lokal um (0,0), Finger zeigen nach oben (-y)
def _finger(w,l,ang=0,off=0):
    return f'<g transform="rotate({ang})"><rect x="{-w/2+off}" y="{-l-6}" width="{w}" height="{l+6}" rx="{w/2}" fill="{CREAM}" stroke="{INK}" stroke-width="4"/></g>'
def glove(kind,cx,cy,rot=0,r=11.5):
    back=''; front=''
    if kind=='thumb':   back=_finger(12,18,-4,0); front=f'<path d="M-6 2H6M-6 7H5" stroke="{INK}" stroke-width="2.6" opacity=".55"/>'
    elif kind=='point': back=_finger(8,20,0,-3)+f'<ellipse cx="8" cy="-2" rx="4.5" ry="5.5" transform="rotate(40 8 -2)" fill="{CREAM}" stroke="{INK}" stroke-width="3.5"/>'
    elif kind=='open':  back=_finger(7.5,12,-34)+_finger(7.5,14,0)+_finger(7.5,12,34)
    elif kind=='peace': back=_finger(7.5,18,-16)+_finger(7.5,18,16)
    elif kind=='fist':  front=f'<path d="M-7 -1Q-3 -8 4 -4" stroke="{INK}" stroke-width="2.6" opacity=".6"/>'
    return f'<g transform="translate({cx} {cy}) rotate({rot})">{back}<circle r="{r}" fill="{CREAM}" stroke="{INK}" stroke-width="4.5"/>{front}</g>'
def arm(d, hand): return f'<path d="{d}" stroke="{INK}" stroke-width="9.5"/>'+hand

# ---------------- Gesichtsteile (Mitte der Walze ~ x 120, y 104)
RIG_MODE=False   # nur beim Export des Rigs (js/zack-rig.js): Pupillen in <g class="zk-look">, damit der Blick per Skript wandern kann
def _look(inner): return f'<g class="zk-look">{inner}</g>' if RIG_MODE else inner
def eye(x,y,kind='open',look=(0,0)):
    lx,ly=look
    scl=lambda rx,ry: f'<ellipse cx="{x}" cy="{y}" rx="{rx}" ry="{ry}" fill="#fff" stroke="{INK}" stroke-width="3.5"/>'
    if kind=='open':
        return scl(10,12.5)+_look(f'<circle cx="{x+lx}" cy="{y+ly+1}" r="5.8" fill="{INK}" stroke="none"/><circle cx="{x+lx-2}" cy="{y+ly-1}" r="2" fill="#fff" stroke="none"/>')
    if kind=='cool':
        return (f'<path d="M{x-10} {y-1}H{x+10}A10 12.5 0 0 1 {x-10} {y-1}Z" fill="#fff" stroke="{INK}" stroke-width="3.5"/>'
                +_look(f'<circle cx="{x+lx}" cy="{y+4}" r="4.8" fill="{INK}" stroke="none"/>')+f'<path d="M{x-12} {y-1}H{x+12}" stroke="{INK}" stroke-width="5.5"/>')
    if kind=='wide':
        return scl(11.5,14)+_look(f'<circle cx="{x+lx}" cy="{y+ly}" r="4.6" fill="{INK}" stroke="none"/><circle cx="{x+lx-1.6}" cy="{y+ly-1.8}" r="1.6" fill="#fff" stroke="none"/>')
    if kind=='happy':  return f'<path d="M{x-10} {y+5}Q{x} {y-11} {x+10} {y+5}" stroke="{INK}" stroke-width="6"/>'
    if kind=='closed': return f'<path d="M{x-10} {y-2}Q{x} {y+9} {x+10} {y-2}" stroke="{INK}" stroke-width="6"/>'
    if kind=='focus':
        return (f'<path d="M{x-9.5} {y-2}H{x+9.5}A9.5 9.5 0 0 1 {x-9.5} {y-2}Z" fill="#fff" stroke="{INK}" stroke-width="3.5"/>'
                +_look(f'<circle cx="{x+lx}" cy="{y+2}" r="4.4" fill="{INK}" stroke="none"/>')+f'<path d="M{x-11.5} {y-2}H{x+11.5}" stroke="{INK}" stroke-width="5.5"/>')
def brow(kind):
    if kind=='cool':  return f'<path d="M89 88L112 92" stroke="{INK}" stroke-width="6"/><path d="M130 88Q141 81 152 87" stroke="{INK}" stroke-width="6"/>'
    if kind=='up':    return f'<path d="M90 84Q101 77 112 83" stroke="{INK}" stroke-width="5"/><path d="M128 83Q139 77 150 84" stroke="{INK}" stroke-width="5"/>'
    if kind=='focus': return f'<path d="M89 86L112 92" stroke="{INK}" stroke-width="5.5"/><path d="M151 86L128 92" stroke="{INK}" stroke-width="5.5"/>'
    if kind=='worry': return f'<path d="M89 91L112 84" stroke="{INK}" stroke-width="5"/><path d="M151 91L128 84" stroke="{INK}" stroke-width="5"/>'
    if kind=='one':   return f'<path d="M90 90Q101 88 112 91" stroke="{INK}" stroke-width="5"/><path d="M129 84Q140 76 151 82" stroke="{INK}" stroke-width="5.5"/>'
    return ''
SHADES=(f'<path d="M85 96H114V106Q114 120 99.5 120Q85 120 85 106Z" fill="{INK}" stroke="{INK}" stroke-width="3"/>'
        f'<path d="M126 96H155V106Q155 120 140.5 120Q126 120 126 106Z" fill="{INK}" stroke="{INK}" stroke-width="3"/><path d="M114 100H126" stroke="{INK}" stroke-width="5"/>'
        '<path d="M91 103L98 98M93 111L104 100M132 103L139 98M134 111L145 100" stroke="#fff" stroke-width="2.6" opacity=".75"/>')
def mouth(kind):
    if kind=='smirk': return f'<path d="M103 130Q121 141 140 123" stroke="{INK}" stroke-width="6"/><path d="M142 120l4 -5" stroke="{INK}" stroke-width="4"/>'
    if kind=='grin':  return f'<path d="M103 124Q121 128 139 124Q134 144 121 144Q108 144 103 124Z" fill="{INK}" stroke="{INK}" stroke-width="3.5"/><path d="M112 136Q121 130 130 136Q121 142 112 136Z" fill="{PINK}" stroke="none"/><path d="M107 126H135" stroke="#fff" stroke-width="4" opacity=".9"/>'
    if kind=='big':   return f'<path d="M99 122Q121 126 143 122Q139 150 121 150Q103 150 99 122Z" fill="{INK}" stroke="{INK}" stroke-width="3.5"/><path d="M110 140Q121 130 132 140Q121 148 110 140Z" fill="{PINK}" stroke="none"/><path d="M104 125H138" stroke="#fff" stroke-width="4.5"/>'
    if kind=='o':     return f'<ellipse cx="121" cy="134" rx="8" ry="11" fill="{INK}" stroke="none"/>'
    if kind=='flat':  return f'<path d="M110 132H132" stroke="{INK}" stroke-width="5"/>'
    if kind=='sleep': return f'<path d="M113 132Q121 138 129 132" stroke="{INK}" stroke-width="4.5"/>'
    if kind=='smile': return f'<path d="M107 126Q121 140 135 126" stroke="{INK}" stroke-width="5"/>'
    if kind=='yawn':  return f'<ellipse cx="121" cy="137" rx="11" ry="15" fill="{INK}" stroke="none"/><path d="M111 143Q121 133 131 143Q121 150 111 143Z" fill="{PINK}" stroke="none"/>'
    if kind=='tongue':return f'<path d="M103 125Q121 133 139 125" stroke="{INK}" stroke-width="5"/><path d="M114 128V138Q121 146 128 138V128Z" fill="{PINK}" stroke="{INK}" stroke-width="3.5"/>'
CHEEKS=f'<ellipse cx="86" cy="126" rx="8" ry="5" fill="{PINK}" opacity=".8" stroke="none"/><ellipse cx="156" cy="126" rx="8" ry="5" fill="{PINK}" opacity=".8" stroke="none"/>'

def face_parts(eyes='cool', brows='cool', mouth_='smirk', look=(0,0), wink=False, shades=False, cheeks=True):
    """Gesicht in Teilen: Wangen, Augen (+ Blinzel-Variante), Brauen, Mund."""
    if shades:
        e=SHADES; eb=SHADES
    else:
        wk=f'<path d="M130 106Q140 94 150 106" stroke="{INK}" stroke-width="6"/>'
        e=eye(101,104,eyes,look)+(wk if wink else eye(139,104,eyes,look))
        eb=eye(101,104,'closed')+(wk if wink else eye(139,104,'closed'))
    return dict(cheeks=CHEEKS if cheeks else '', eyes=e, eyes_blink=eb,
                brows=brow(brows) if not shades else brow('cool'), mouth=mouth(mouth_), look=list(look))
def face(eyes='cool', brows='cool', mouth_='smirk', look=(0,0), wink=False, shades=False, cheeks=True):
    p=face_parts(eyes,brows,mouth_,look,wink,shades,cheeks)
    return p['cheeks']+p['eyes']+p['brows']+p['mouth']

# ---------------- Körper
BARREL='M72 66H168V150L152 162L136 148L120 162L104 148L88 162L72 150Z'
def body(face_svg):
    return (
      # Holzkegel
      f'<path d="M72 148H168L127 198Q120 208 113 198Z" fill="{WOOD}" stroke="{INK}" stroke-width="5"/>'
      f'<path d="M72 148H112L113 198L72 148Z" fill="{WOOD_D}" opacity=".0"/>'
      f'<path d="M72 150L96 150L114 198Q106 196 104 190Z" fill="{WOOD_D}"/>'
      f'<path d="M103.5 186H136.5L127 198Q120 208 113 198Z" fill="{INK}"/>'
      f'<path d="M72 148H168L127 198Q120 208 113 198Z" fill="none" stroke="{INK}" stroke-width="5"/>'
      # Walze
      f'<path d="{BARREL}" fill="{BLUE}"/>'
      f'<path d="M72 66H92V150L88 162L72 150Z" fill="{BLUE_D}"/>'
      f'<path d="M72 66H168V76H72Z" fill="{BLUE_D}" opacity=".55"/>'
      f'<path d="M152 84V138" stroke="#fff" stroke-width="6" opacity=".28"/>'
      f'<path d="{BARREL}" fill="none" stroke="{INK}" stroke-width="5"/>'
      # Zwinge
      f'<rect x="67" y="46" width="106" height="22" rx="5" fill="{SILVER}" stroke="{INK}" stroke-width="5"/>'
      f'<path d="M72 61H168" stroke="{SILVER_D}" stroke-width="3"/><path d="M78 52H104" stroke="#fff" stroke-width="4" opacity=".85"/>'
      # Radiergummi-Tolle
      f'<path d="M76 47V34Q78 14 108 13Q138 8 156 22Q169 33 164 47Z" fill="{PINK}" stroke="{INK}" stroke-width="5"/>'
      f'<path d="M150 20Q164 30 162 45H150Q154 32 150 20Z" fill="{PINK_D}"/>'
      f'<path d="M88 28Q96 20 112 20" stroke="#fff" stroke-width="5" opacity=".6"/>'
      + face_svg)

def shadow(cx=120,cy=226,rx=52,op=.14): return f'<ellipse cx="{cx}" cy="{cy}" rx="{rx}" ry="7" fill="{INK}" opacity="{op}" stroke="none"/>'
def zig(pts,w=7,color=BLUE):
    d='M'+' L'.join(f'{x} {y}' for x,y in pts)
    return f'<path d="{d}" stroke="{color}" stroke-width="{w}" stroke-linejoin="round"/>'
def curl(x,y,rot=0,s=1):
    d='M0 0C2 -12 20 -14 22 -3C23 6 12 8 10 1C9 -3 15 -4 15 -1'
    return f'<g transform="translate({x} {y}) rotate({rot}) scale({s})"><path d="{d}" stroke="{INK}" stroke-width="7"/><path d="{d}" stroke="{WOOD}" stroke-width="3.2"/></g>'
def bang(path,w=5): return f'<path d="{path}" stroke="{INK}" stroke-width="{w}"/>'
def confetti():
    c=[(30,40,YEL,0),(206,34,PINK,30),(18,96,BLUE_L,60),(222,92,YEL,10),(52,16,PINK,-20),(188,12,BLUE_L,40)]
    return ''.join(f'<rect x="{x}" y="{y}" width="9" height="5" rx="1.5" transform="rotate({r} {x+4} {y+2})" fill="{col}" stroke="{INK}" stroke-width="2.4"/>' for x,y,col,r in c)

class Pose(str):
    parts=None   # Teile der Pose, für den Rig-Export
def pose(arms='', face_svg='', rot=0, dy=0, under='', over='', shadow_svg=None, pivot=(120,208)):
    sh = shadow() if shadow_svg is None else shadow_svg
    px,py=pivot
    out = Pose(sh+under+f'<g transform="translate({px} {py}) scale(.92) translate({-px} {-py}) translate(0 {dy}) rotate({rot} {px} {py})">{body(face_svg)}{arms}</g>'+over)
    out.parts = dict(arms=arms, face=face_svg, rot=rot, dy=dy, under=under, over=over, shadow=sh, pivot=list(pivot))
    return out

P={}
# 1 Hero: Daumen hoch, Zwinkern
P['hero']=pose(
  arms=arm("M72 120Q42 124 46 152",glove('fist',46,156))+arm("M168 116Q194 118 202 92",glove('thumb',203,88,8)),
  face_svg=face('cool','one','smirk',wink=True), rot=-5, dy=-6,
  under=zig([(114,206),(92,216),(106,224),(76,232),(58,222),(28,230)],7), shadow_svg=shadow(120,234,44,.12))
# 2 Dash (Schreiben)
P['dash']=pose(
  arms=arm("M72 118Q48 112 34 130",glove('fist',32,134,-30))+arm("M168 114Q192 98 206 108",glove('fist',208,110,60)),
  face_svg=face('focus','focus','smirk'), rot=16, dy=-4,
  under=zig([(118,214),(96,206),(88,224),(60,214),(52,232),(24,222)],7), over=curl(86,196,-10,1)+curl(64,204,-30,.8)+bang("M30 156h-16M34 172h-22"),
  shadow_svg=shadow(120,236,40,.10))
# 3 Zeigen
ZEIGEN_BASE=arm("M72 122Q44 128 52 152",glove('fist',53,156))
ZEIGEN_PTR=arm("M168 112Q186 106 198 108",glove('point',202,108,90))
ZEIGEN_TICKS=bang("M238 94l8 -5M242 108h9M238 122l8 5")   # Strichlein an der Fingerspitze, falls der Arm gedreht wird
P['zeigen']=pose(
  arms=ZEIGEN_BASE+ZEIGEN_PTR,
  face_svg=face('open','one','grin',look=(3,0)), rot=-3, dy=-4,
  over=bang("M222 84l8 -5M226 98h9M222 112l8 5"), shadow_svg=shadow(120,226,48,.14))
# 4 Staunen
P['staunen']=pose(
  arms=arm("M72 112Q44 102 38 72",glove('open',37,64,-12))+arm("M168 112Q196 102 202 72",glove('open',203,64,12)),
  face_svg=face('wide','up','o'), rot=0, dy=-14,
  over=bang("M16 120v14M16 144v1")+bang("M224 120v14M224 144v1")+bang("M98 226l-9 6M120 228v9M142 226l9 6",4), shadow_svg=shadow(120,232,30,.10))
# 5 Winken
P['winken']=pose(
  arms=arm("M72 122Q54 142 62 162",glove('fist',62,166))+arm("M168 116Q202 112 208 80",glove('open',209,70,14)),
  face_svg=face('open','up','grin'), rot=-4, dy=-4,
  over=bang("M186 52Q196 44 208 46")+bang("M228 66Q234 74 232 84",4)+'', shadow_svg=shadow(120,226,48,.14))
# 6 Denken
P['denken']=pose(
  arms=arm("M72 124Q58 146 66 166",glove('fist',66,170))+arm("M168 122Q190 150 150 146",glove('fist',146,144,-60)),
  face_svg=face('open','one','flat',look=(-3,-5)), rot=4, dy=-4,
  over=bang("M186 52Q186 36 202 36Q218 36 218 50Q218 60 204 66V74",5.5)+bang("M204 88v1",6), shadow_svg=shadow(120,226,48,.14))
# 7 Schlafen
P['schlafen']=pose(
  arms=arm("M72 124Q52 146 64 176",glove('fist',64,180))+arm("M168 124Q188 146 176 176",glove('fist',176,180)),
  face_svg=face('closed','none','sleep',cheeks=True), rot=12, dy=4,
  over=bang("M190 52h16l-16 18h16",5)+bang("M212 28h11l-11 12h11",4.5)+bang("M170 78h10l-10 11h10",4), shadow_svg=shadow(124,226,50,.14))
# 8 Cool (Sonnenbrille, verschränkte Arme)
P['cool']=pose(
  arms=arm("M72 126Q100 156 152 140",glove('fist',158,140,60))+arm("M168 126Q140 154 90 142",glove('fist',84,142,-60)),
  face_svg=face(shades=True,mouth_='smirk',cheeks=False), rot=-4, dy=-4,
  shadow_svg=shadow(120,226,48,.14))
# 9 Jubeln
P['jubeln']=pose(
  arms=arm("M72 112Q40 98 34 66",glove('fist',33,58,-10))+arm("M168 112Q200 98 206 66",glove('fist',207,58,10)),
  face_svg=face('happy','up','big'), rot=0, dy=-14, over=confetti()+bang("M98 226l-9 6M120 228v9M142 226l9 6",4), shadow_svg=shadow(120,232,30,.10))

# 10 Gähnen (Schlafmütze wird wach: streckt sich)
P['gaehnen']=pose(
  arms=arm("M72 118Q46 100 48 72",glove('fist',48,66,-6))+arm("M168 118Q194 100 192 72",glove('fist',192,66,6)),
  face_svg=face('closed','none','yawn',cheeks=True), rot=0, dy=-8,
  over=bang("M26 92l-9 -5M22 110h-11")+bang("M214 92l9 -5M218 110h11")+bang("M170 40Q182 34 190 38",4), shadow_svg=shadow(120,230,38,.12))
# 11 Spähen (guckt über eine Kante: nur Kopf und Hände sind zu sehen, der Rest verschwindet hinter der Kante)
PEEK_CUT=188  # y in der viewBox, ab hier schneidet die Seite die Figur ab
P['spaehen']=pose(
  arms=arm("M74 130Q46 138 52 172",glove('open',51,177,-8))+arm("M166 130Q194 138 188 172",glove('open',189,177,8)),
  face_svg=face('open','one','smirk',look=(3,0)), rot=0, dy=0, shadow_svg='')

# Gesichter (Mimik-Blatt) ohne Arme
F={}
F['smirk']=face('cool','one','smirk')
F['zwinkern']=face('open','one','grin',wink=True)
F['begeistert']=face('happy','up','big')
F['staunen']=face('wide','up','o')
F['konzentriert']=face('focus','focus','flat')
F['muede']=face('closed','none','sleep')
F['oops']=face('wide','worry','flat',look=(0,3))
F['cool']=face(shades=True,mouth_='smirk',cheeks=False)
F['zunge']=face('happy','up','tongue')
def face_card(name): return wrap(shadow(cx=120,cy=300,rx=1)+body(F[name]),"48 8 144 144",240)

# ---------------- Rig für die Webseite (js/zack-rig.js)
# Dieselben Teile wie oben, aber einzeln, damit die Seite Pose, Gesicht, Blinzeln und Blick getrennt steuern kann.
FACE_ARGS = {
  # Ausschnitte laut Figurenbibel
  'smirk':        dict(eyes='cool', brows='one', mouth_='smirk'),
  'zwinkern':     dict(eyes='open', brows='one', mouth_='grin', wink=True),
  'begeistert':   dict(eyes='happy', brows='up', mouth_='big'),
  'staunen':      dict(eyes='wide', brows='up', mouth_='o'),
  'konzentriert': dict(eyes='focus', brows='focus', mouth_='flat'),
  'muede':        dict(eyes='closed', brows='none', mouth_='sleep'),
  'oops':         dict(eyes='wide', brows='worry', mouth_='flat', look=(0,3)),
  'cool':         dict(shades=True, mouth_='smirk', cheeks=False),
  'zunge':        dict(eyes='happy', brows='up', mouth_='tongue'),
  # Gesichter der Posen
  'hero':         dict(eyes='cool', brows='one', mouth_='smirk', wink=True),
  'dash':         dict(eyes='focus', brows='focus', mouth_='smirk'),
  'zeigen':       dict(eyes='open', brows='one', mouth_='grin', look=(3,0)),
  'offen':        dict(eyes='open', brows='up', mouth_='grin'),
  'denken':       dict(eyes='open', brows='one', mouth_='flat', look=(-3,-5)),
  # neu, nur aus vorhandenen Teilen: „Ich guck nicht“ (Passwortfeld) und Kichern (Kitzeln)
  'wegschauen':   dict(eyes='closed', brows='one', mouth_='smirk'),
  'kichern':      dict(eyes='happy', brows='up', mouth_='grin'),
  # Runde 2: Gähnen, Spähen (Blick zur Seite, dreht mit dem Spiegeln), noch nicht ganz wach
  'gaehnen':      dict(eyes='closed', brows='none', mouth_='yawn'),
  'spaehen':      dict(eyes='open', brows='one', mouth_='smirk', look=(3,0)),
  'benommen':     dict(eyes='focus', brows='none', mouth_='flat'),
}
POSE_FACE = {'hero':'hero','dash':'dash','zeigen':'zeigen','staunen':'staunen','winken':'offen','denken':'denken',
             'schlafen':'muede','cool':'cool','jubeln':'begeistert','gaehnen':'gaehnen','spaehen':'spaehen'}

def rig():
    global RIG_MODE
    # Kontrolle: Die Gesichter der Posen sind dieselben wie in den statischen Dateien.
    for name,fname in POSE_FACE.items():
        assert P[name].parts['face']==face(**FACE_ARGS[fname]), f'Gesicht von {name} weicht ab'
    RIG_MODE=True
    try:
        faces={}
        for name,args in FACE_ARGS.items():
            fp=face_parts(**args)
            faces[name]=dict(cheeks=fp['cheeks'], eyes=fp['eyes'], eyesBlink=fp['eyes_blink'], brows=fp['brows'],
                             mouth=fp['mouth'], look=fp['look'], blink=args.get('eyes') in ('open','cool','wide','focus'))
    finally:
        RIG_MODE=False
    poses={}
    for name,ps in P.items():
        q=ps.parts
        poses[name]=dict(face=POSE_FACE[name], rot=q['rot'], dy=q['dy'], arms=q['arms'], under=q['under'], over=q['over'], shadow=q['shadow'])
    poses['zeigen'].update(armsBase=ZEIGEN_BASE, ptr=ZEIGEN_PTR, ptrTicks=ZEIGEN_TICKS, ptrPivot=[168,112])
    poses['spaehen']['cut']=PEEK_CUT
    return dict(viewBox='0 0 240 240', headViewBox='48 8 144 144', pivot=[120,208], scale=.92,
                body=body(''), faces=faces, poses=poses,
                colors=dict(ink=INK, blue=BLUE, blueLight=BLUE_L, pink=PINK, yellow=YEL, sky=SKY, cream=CREAM))

def write_rig(path):
    import json
    data=rig()
    head=('// GENERIERT von scripts/maskottchen/zack.py (python3 scripts/maskottchen/zack.py) – nicht von Hand ändern.\n'
          '// Zack in Einzelteilen: Körper, Gesichter (mit Blinzel-Variante), Posen (Arme, Spur, Deko).\n'
          '// Zusammengesetzt und animiert wird er in js/zack.js.\n')
    body_='export const RIG = '+json.dumps(data, ensure_ascii=False, indent=1)+';\n'
    path.write_text(head+body_)

if __name__=='__main__':
    import pathlib
    OUT=pathlib.Path(__file__).resolve().parents[2]/'img'/'maskottchen'; OUT.mkdir(parents=True,exist_ok=True)
    for k,v in P.items(): (OUT/f'zack-{k}.svg').write_text(wrap(v))
    for k in F: (OUT/f'zack-gesicht-{k}.svg').write_text(face_card(k))
    write_rig(OUT.parents[1]/'js'/'zack-rig.js')
