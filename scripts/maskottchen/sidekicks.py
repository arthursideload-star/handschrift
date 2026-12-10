# Karo (Papier) und Gummi (Radiergummi): Nebenfiguren neben Zack. Nutzt Farben und Bausteine aus zack.py.
from zack import *
def shoe(cx,cy,flip=1):
    return (f'<path d="M{cx-15} {cy}Q{cx-15} {cy-9} {cx-3} {cy-9}H{cx+9}Q{cx+17} {cy-9} {cx+17} {cy-1}V{cy+1}Q{cx+17} {cy+5} {cx+11} {cy+5}H{cx-11}Q{cx-15} {cy+5} {cx-15} {cy}Z" fill="{CREAM}" stroke="{INK}" stroke-width="4.5"/>'
            f'<path d="M{cx-14} {cy+2}H{cx+16}" stroke="{BLUE}" stroke-width="3.5"/>')
def legs(x1,x2,y0,y1): return f'<path d="M{x1} {y0}V{y1-4}M{x2} {y0}V{y1-4}" stroke="{INK}" stroke-width="9.5"/>'+shoe(x1-2,y1)+shoe(x2+2,y1)

SHEET='M70 34H156L186 64V186Q186 194 178 194H70Q62 194 62 186V42Q62 34 70 34Z'
def karo_face(): # Die Ordentliche: ruhig, freundlich
    return CHEEKS.replace('cx="86"','cx="82"').replace('cx="156"','cx="160"')+eye(101,98,'open')+eye(139,98,'open')+f'<path d="M92 82Q101 77 110 81" stroke="{INK}" stroke-width="5"/><path d="M130 81Q139 77 148 82" stroke="{INK}" stroke-width="5"/>'+f'<path d="M108 120Q121 132 134 120" stroke="{INK}" stroke-width="5.5"/>'
def karo(rot=-3, arms=None):
    grid=''.join(f'M62 {y}H186' for y in range(50,194,16))+''.join(f'M{x} 34V194' for x in range(78,186,16))
    arms = arms or (arm("M62 118Q38 124 32 148",glove('fist',32,152))+arm("M186 110Q210 104 214 80",glove('open',215,72,14)))
    return (shadow(120,226,56)+legs(100,142,194,214).replace('','')
      +f'<g transform="rotate({rot} 120 200)"><defs><clipPath id="sh"><path d="{SHEET}"/></clipPath></defs>'
      f'<path d="{SHEET}" fill="{CREAM}"/><g clip-path="url(#sh)"><path d="{grid}" stroke="#bccaf4" stroke-width="1.6"/><path d="M62 34H80V194H62Z" fill="#dfe6fb" opacity=".75"/></g>'
      f'<path d="M156 34V64H186Z" fill="{SKY}" stroke="{INK}" stroke-width="4.5"/><path d="{SHEET}" stroke="{INK}" stroke-width="5"/>'
      +karo_face()+f'<path d="M80 152q8-9 16 0t16 0t16 0t16 0t10-3" stroke="{BLUE}" stroke-width="4.5"/><path d="M80 172q8-9 16 0t16 0t12-3" stroke="{BLUE}" stroke-width="4.5"/>'
      +arms+'</g>')
ERA='M72 70Q72 50 94 50H148Q168 50 168 72V184Q168 192 160 192H80Q72 192 72 184Z'
def gummi(rot=3, arms=None):
    arms = arms or (arm("M72 122Q46 126 44 150",glove('fist',44,154))+arm("M168 118Q196 114 200 92",glove('thumb',201,86,8)))
    face=(f'<ellipse cx="86" cy="116" rx="8" ry="5" fill="#fff" opacity=".5" stroke="none"/><ellipse cx="154" cy="116" rx="8" ry="5" fill="#fff" opacity=".5" stroke="none"/>'
          +eye(101,94,'cool')+eye(139,94,'cool')+f'<path d="M91 80L112 83" stroke="{INK}" stroke-width="5.5"/><path d="M129 79Q140 71 151 77" stroke="{INK}" stroke-width="5.5"/>'
          +f'<path d="M108 120H134" stroke="{INK}" stroke-width="5.5"/>')
    crumbs=''.join(f'<circle cx="{x}" cy="{y}" r="{r}" fill="{PINK}" stroke="{INK}" stroke-width="2.6"/>' for x,y,r in [(46,60,4),(34,78,3),(204,52,4.5),(214,70,3)])
    return (shadow(120,226,54)+legs(104,138,192,214)
      +f'<g transform="rotate({rot} 120 200)"><defs><clipPath id="eb"><path d="{ERA}"/></clipPath></defs>'
      f'<g clip-path="url(#eb)"><rect x="60" y="40" width="120" height="160" fill="{PINK}"/><rect x="60" y="40" width="22" height="160" fill="{PINK_D}"/><rect x="60" y="140" width="120" height="60" fill="{BLUE}"/><rect x="60" y="140" width="22" height="60" fill="{BLUE_D}"/>'
      f'<path d="M92 152H112M92 164H136M92 176H120" stroke="#fff" stroke-width="5" opacity=".88"/><path d="M60 140H180" stroke="{INK}" stroke-width="4.5"/></g>'
      f'<path d="{ERA}" stroke="{INK}" stroke-width="5"/><path d="M156 62V122" stroke="#fff" stroke-width="6" opacity=".4"/>'
      +face+arms+'</g>'+crumbs)
if __name__=='__main__':
    import pathlib
    OUT=pathlib.Path(__file__).resolve().parents[2]/'img'/'maskottchen'; OUT.mkdir(parents=True,exist_ok=True)
    (OUT/'karo.svg').write_text(wrap(karo())); (OUT/'gummi.svg').write_text(wrap(gummi()))
