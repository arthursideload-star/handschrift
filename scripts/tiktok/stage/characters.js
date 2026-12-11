// Figuren für das TikTok (flache Vektorfiguren mit dunkler Kontur, wie Zack). Alle: viewBox 0 0 400 640,
// Füße bei y≈620, Mitte x=200. Zack selbst kommt unverändert aus img/maskottchen/.
// Keine echten Personen und keine fremden Marken-Figuren: alles eigene, allgemeine Archetypen.

const O = '#16121c';           // Kontur
const SW = 8;                  // Konturbreite
const SKIN = '#f3c9a2', SKIN_D = '#dea683';

const svg = (inner, vb = '0 0 400 640') =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}" width="800" height="${vb === '0 0 400 640' ? 1280 : 800}" stroke-linecap="round" stroke-linejoin="round">${inner}</svg>`;
const st = (w = SW) => `stroke="${O}" stroke-width="${w}"`;

function shoes(y = 600, c = '#2a2026') {
  return `<path d="M140 ${y} Q140 ${y - 16} 162 ${y - 16} L186 ${y - 16} Q196 ${y - 16} 196 ${y} L196 ${y + 10} L136 ${y + 10} Z" fill="${c}" ${st(7)}/>
  <path d="M204 ${y} Q204 ${y - 16} 214 ${y - 16} L238 ${y - 16} Q260 ${y - 16} 260 ${y} L264 ${y + 10} L204 ${y + 10} Z" fill="${c}" ${st(7)}/>`;
}

// ---------- Deutschlehrerin ----------
// mood: normal | scary | smile | annoyed
export function teacher({ mood = 'normal', pen = true } = {}) {
  const scary = mood === 'scary';
  const lens = scary ? '#ff2b2b' : '#ffffff';
  const lensOp = scary ? 1 : 0.92;
  const brows = mood === 'smile'
    ? `<path d="M146 128 Q166 118 188 126" fill="none" ${st(7)}/><path d="M254 128 Q234 118 212 126" fill="none" ${st(7)}/>`
    : `<path d="M144 124 L190 140" fill="none" ${st(8)}/><path d="M256 124 L210 140" fill="none" ${st(8)}/>`;
  let mouth;
  if (mood === 'smile' || scary) {
    mouth = `<path d="M156 206 Q200 252 244 206 Q200 222 156 206 Z" fill="#5a1020" ${st(6)}/>
      <path d="M166 210 Q200 224 234 210 L232 218 Q200 230 168 218 Z" fill="#fff" stroke="none"/>
      <path d="M182 213 L182 223 M200 215 L200 226 M218 213 L218 223" stroke="${O}" stroke-width="2.5"/>`;
  } else if (mood === 'annoyed') {
    mouth = `<path d="M178 222 Q200 210 222 222" fill="none" ${st(7)}/>`;
  } else {
    mouth = `<path d="M178 216 L222 216" fill="none" ${st(7)}/><path d="M176 212 L178 216" ${st(5)}/>`;
  }
  const pupils = scary
    ? `<circle cx="168" cy="164" r="7" fill="#fff" stroke="none"/><circle cx="232" cy="164" r="7" fill="#fff" stroke="none"/>`
    : `<circle cx="170" cy="166" r="6" fill="${O}"/><circle cx="230" cy="166" r="6" fill="${O}"/>
       <path d="M154 150 L162 142 M214 150 L222 142" stroke="#fff" stroke-width="5"/>`;
  return svg(`
  <ellipse cx="200" cy="624" rx="110" ry="12" fill="#000" opacity=".25"/>
  <rect x="152" y="500" width="34" height="100" rx="10" fill="#3b2f44" ${st()}/>
  <rect x="214" y="500" width="34" height="100" rx="10" fill="#3b2f44" ${st()}/>
  ${shoes(604, '#2b1d24')}
  <path d="M126 392 L274 392 L300 540 Q200 556 100 540 Z" fill="#3c3150" ${st()}/>
  <path d="M150 400 L140 536 M250 400 L262 536" stroke="#2c2340" stroke-width="5"/>
  <path d="M138 252 Q200 236 262 252 L276 404 L124 404 Z" fill="#f3eee5" ${st()}/>
  <path d="M138 252 Q114 262 108 306 L102 420 L166 420 L178 262 Z" fill="#7d3f8f" ${st()}/>
  <path d="M262 252 Q286 262 292 306 L298 420 L234 420 L222 262 Z" fill="#7d3f8f" ${st()}/>
  <path d="M112 330 L110 412 L130 412 L134 318 Z" fill="#62306f" stroke="none"/>
  <circle cx="166" cy="320" r="6" fill="#f5c542" ${st(4)}/><circle cx="166" cy="360" r="6" fill="#f5c542" ${st(4)}/>
  <path d="M124 266 Q92 304 90 404 L122 406 Q126 326 152 290 Z" fill="#7d3f8f" ${st()}/>
  <circle cx="106" cy="414" r="18" fill="${SKIN}" ${st(7)}/>
  ${pen ? '' : `<path d="M276 266 Q308 304 310 404 L278 406 Q274 326 248 290 Z" fill="#7d3f8f" ${st()}/><circle cx="294" cy="414" r="18" fill="${SKIN}" ${st(7)}/>`}
  ${!pen ? '' : `<path d="M274 266 Q330 254 340 196 L312 184 Q302 226 256 240 Z" fill="#7d3f8f" ${st()}/>
  <g transform="rotate(22 326 182)">
    <rect x="314" y="40" width="24" height="168" rx="7" fill="#d8232a" ${st(7)}/>
    <rect x="314" y="40" width="24" height="44" rx="7" fill="#a5161c" ${st(7)}/>
    <path d="M314 208 L326 244 L338 208 Z" fill="#f1d3a8" ${st(6)}/>
    <path d="M321 228 L326 244 L331 228 Z" fill="#d8232a" stroke="none"/>
    <path d="M320 96 L320 196" stroke="#ff8a8f" stroke-width="5"/>
  </g>
  <circle cx="324" cy="182" r="19" fill="${SKIN}" ${st(7)}/>`}
  <rect x="180" y="226" width="40" height="34" fill="${SKIN_D}" ${st(7)}/>
  <path d="M160 256 Q200 280 240 256" fill="none" stroke="#fff" stroke-width="9"/>
  ${[0, 1, 2, 3, 4, 5, 6].map((i) => `<circle cx="${166 + i * 11.3}" cy="${258 + Math.sin((i / 6) * Math.PI) * 14}" r="5.5" fill="#fff" ${st(3)}/>`).join('')}
  <circle cx="200" cy="76" r="36" fill="#6e5547" ${st()}/>
  <path d="M182 60 Q200 50 218 62" fill="none" stroke="#8d7263" stroke-width="5"/>
  <ellipse cx="200" cy="168" rx="74" ry="82" fill="${SKIN}" ${st()}/>
  <ellipse cx="128" cy="176" rx="11" ry="16" fill="${SKIN_D}" ${st(6)}/><ellipse cx="272" cy="176" rx="11" ry="16" fill="${SKIN_D}" ${st(6)}/>
  <path d="M126 176 Q118 92 200 90 Q282 92 274 176 Q270 128 236 116 Q214 134 168 122 Q134 130 126 176 Z" fill="#6e5547" ${st()}/>
  <path d="M232 104 Q250 112 262 140" fill="none" stroke="#b7a49a" stroke-width="7"/>
  ${brows}
  <circle cx="168" cy="164" r="27" fill="${lens}" opacity="${lensOp}" ${st(7)}/>
  <circle cx="232" cy="164" r="27" fill="${lens}" opacity="${lensOp}" ${st(7)}/>
  <path d="M195 160 Q200 154 205 160" fill="none" ${st(6)}/>
  <path d="M141 160 L128 156 M259 160 L272 156" ${st(6)}/>
  ${pupils}
  <path d="M200 176 Q192 196 202 198" fill="none" stroke="${SKIN_D}" stroke-width="6"/>
  ${mood === 'smile' || scary ? '' : '<ellipse cx="148" cy="200" rx="10" ry="6" fill="#f4a3a8" opacity=".7"/><ellipse cx="252" cy="200" rx="10" ry="6" fill="#f4a3a8" opacity=".7"/>'}
  ${mouth}
  `);
}

// Kopf der Lehrerin allein (für Gesicht im Fenster/Spiegel/Mond), viewBox um den Kopf
export function teacherHead({ mood = 'scary' } = {}) {
  return teacher({ mood }).replace('viewBox="0 0 400 640"', 'viewBox="100 30 200 240"').replace('width="800" height="1280"', 'width="800" height="960"');
}

// ---------- „Du“ (Kind im Kapuzenpulli) ----------
// eyes: normal | wide | happy | up | side ; mouth: flat | o | smile | worry | grin ; sweat, blush
export function kid({ eyes = 'normal', mouth = 'flat', sweat = false, blush = false, hands = 'down' } = {}) {
  const E = {
    normal: `<ellipse cx="166" cy="196" rx="17" ry="20" fill="#fff" ${st(6)}/><ellipse cx="234" cy="196" rx="17" ry="20" fill="#fff" ${st(6)}/>
             <circle cx="168" cy="200" r="8" fill="${O}"/><circle cx="232" cy="200" r="8" fill="${O}"/>`,
    wide: `<ellipse cx="164" cy="192" rx="22" ry="26" fill="#fff" ${st(6)}/><ellipse cx="236" cy="192" rx="22" ry="26" fill="#fff" ${st(6)}/>
           <circle cx="164" cy="194" r="6" fill="${O}"/><circle cx="236" cy="194" r="6" fill="${O}"/>
           <path d="M138 156 Q160 142 184 154 M216 154 Q240 142 262 156" fill="none" ${st(7)}/>`,
    up: `<ellipse cx="166" cy="196" rx="18" ry="22" fill="#fff" ${st(6)}/><ellipse cx="234" cy="196" rx="18" ry="22" fill="#fff" ${st(6)}/>
         <circle cx="170" cy="184" r="8" fill="${O}"/><circle cx="238" cy="184" r="8" fill="${O}"/>
         <path d="M142 158 Q164 148 186 160 M214 160 Q236 148 258 158" fill="none" ${st(7)}/>`,
    side: `<ellipse cx="166" cy="196" rx="17" ry="20" fill="#fff" ${st(6)}/><ellipse cx="234" cy="196" rx="17" ry="20" fill="#fff" ${st(6)}/>
           <circle cx="176" cy="198" r="8" fill="${O}"/><circle cx="244" cy="198" r="8" fill="${O}"/>`,
    happy: `<path d="M148 200 Q166 178 184 200 M216 200 Q234 178 252 200" fill="none" ${st(8)}/>`,
  }[eyes];
  const M = {
    flat: `<path d="M186 252 L214 252" fill="none" ${st(7)}/>`,
    worry: `<path d="M182 256 Q200 244 218 256" fill="none" ${st(7)}/>`,
    o: `<ellipse cx="200" cy="254" rx="13" ry="16" fill="#5a1d24" ${st(6)}/>`,
    smile: `<path d="M178 244 Q200 268 222 244" fill="none" ${st(7)}/>`,
    grin: `<path d="M174 240 Q200 284 226 240 Z" fill="#5a1d24" ${st(6)}/><path d="M184 246 Q200 252 216 246" stroke="#fff" stroke-width="6"/>`,
  }[mouth];
  const armsDown = `<path d="M124 352 Q100 400 104 470 L132 470 Q132 412 150 372 Z" fill="#f2a516" ${st()}/>
    <path d="M276 352 Q300 400 296 470 L268 470 Q268 412 250 372 Z" fill="#f2a516" ${st()}/>
    <circle cx="118" cy="478" r="17" fill="${SKIN}" ${st(7)}/><circle cx="282" cy="478" r="17" fill="${SKIN}" ${st(7)}/>`;
  const armsMouth = `<path d="M124 352 Q96 330 150 262 L176 280 Q140 330 150 372 Z" fill="#f2a516" ${st()}/>
    <path d="M276 352 Q304 330 250 262 L224 280 Q260 330 250 372 Z" fill="#f2a516" ${st()}/>
    <ellipse cx="184" cy="256" rx="26" ry="22" fill="${SKIN}" ${st(7)}/><ellipse cx="216" cy="256" rx="26" ry="22" fill="${SKIN}" ${st(7)}/>`;
  const armsCheer = `<path d="M128 356 Q66 316 44 214 L76 202 Q98 290 156 330 Z" fill="#f2a516" ${st()}/>
    <path d="M272 356 Q334 316 356 214 L324 202 Q302 290 244 330 Z" fill="#f2a516" ${st()}/>
    <circle cx="58" cy="196" r="20" fill="${SKIN}" ${st(7)}/><circle cx="342" cy="196" r="20" fill="${SKIN}" ${st(7)}/>`;
  return svg(`
  <ellipse cx="200" cy="624" rx="100" ry="12" fill="#000" opacity=".25"/>
  <rect x="156" y="500" width="40" height="100" rx="12" fill="#2f4a7a" ${st()}/>
  <rect x="204" y="500" width="40" height="100" rx="12" fill="#2f4a7a" ${st()}/>
  <path d="M140 600 Q140 584 162 584 L190 584 Q200 584 200 600 L200 612 L136 612 Z" fill="#fff" ${st(7)}/>
  <path d="M200 600 Q200 584 210 584 L238 584 Q260 584 260 600 L264 612 L200 612 Z" fill="#fff" ${st(7)}/>
  <path d="M140 604 L200 604 M200 604 L262 604" stroke="#d8232a" stroke-width="5"/>
  <path d="M128 344 Q200 314 272 344 L284 512 Q200 528 116 512 Z" fill="#f2a516" ${st()}/>
  <path d="M152 446 L248 446 L240 500 L160 500 Z" fill="#d98c0c" ${st(6)}/>
  <path d="M184 350 L180 400 M216 350 L220 400" stroke="#fff" stroke-width="5"/>
  ${hands === 'mouth' ? '' : hands === 'cheer' ? armsCheer : armsDown}
  <circle cx="200" cy="196" r="108" fill="${SKIN}" ${st()}/>
  <ellipse cx="92" cy="206" rx="16" ry="24" fill="${SKIN_D}" ${st(7)}/><ellipse cx="308" cy="206" rx="16" ry="24" fill="${SKIN_D}" ${st(7)}/>
  <path d="M94 190 Q84 84 200 80 Q318 84 306 190 Q296 140 262 130 Q232 150 196 128 Q164 150 128 136 Q104 150 94 190 Z" fill="#5b3a26" ${st()}/>
  <path d="M150 104 Q180 92 214 100" fill="none" stroke="#7a5238" stroke-width="7"/>
  ${E}
  ${blush || eyes === 'happy' ? '<ellipse cx="140" cy="236" rx="16" ry="9" fill="#f4a3a8" opacity=".85"/><ellipse cx="260" cy="236" rx="16" ry="9" fill="#f4a3a8" opacity=".85"/>' : ''}
  ${hands === 'mouth' ? '' : M}
  ${sweat ? `<path d="M290 120 Q306 146 296 160 Q282 168 278 152 Q278 138 290 120 Z" fill="#bfe3ff" ${st(5)}/>` : ''}
  ${hands === 'mouth' ? armsMouth : ''}
  `);
}

export function kidHead(opts) {
  return kid(opts).replace('viewBox="0 0 400 640"', 'viewBox="70 60 260 300"').replace('width="800" height="1280"', 'width="780" height="900"');
}

// ---------- Monster (obere Reihe) ----------
export function ogre() {
  return svg(`
  <ellipse cx="200" cy="624" rx="130" ry="12" fill="#000" opacity=".25"/>
  <rect x="140" y="500" width="50" height="100" rx="14" fill="#6b4f2a" ${st()}/><rect x="210" y="500" width="50" height="100" rx="14" fill="#6b4f2a" ${st()}/>
  ${shoes(606, '#3b2a1a')}
  <path d="M96 330 Q200 280 304 330 L318 520 Q200 548 82 520 Z" fill="#8fb33a" ${st()}/>
  <path d="M130 330 L150 520 L250 520 L270 330 Q200 306 130 330 Z" fill="#e7dcc0" ${st(7)}/>
  <path d="M110 330 L160 520 L120 520 L92 420 Z M290 330 L240 520 L280 520 L308 420 Z" fill="#6b4a2e" ${st(7)}/>
  <rect x="96" y="472" width="208" height="24" fill="#4a3322" ${st(6)}/>
  <path d="M96 340 Q48 400 60 486 L96 486 Q92 420 120 380 Z" fill="#8fb33a" ${st()}/>
  <path d="M304 340 Q352 400 340 486 L304 486 Q308 420 280 380 Z" fill="#8fb33a" ${st()}/>
  <circle cx="74" cy="494" r="26" fill="#8fb33a" ${st()}/><circle cx="326" cy="494" r="26" fill="#8fb33a" ${st()}/>
  <path d="M112 196 L84 176 L96 210 Z M288 196 L316 176 L304 210 Z" fill="#7a9c2c" ${st(7)}/>
  <ellipse cx="200" cy="214" rx="96" ry="104" fill="#8fb33a" ${st()}/>
  <path d="M132 170 Q170 150 196 172 M204 172 Q230 150 268 170" fill="none" ${st(10)}/>
  <circle cx="166" cy="196" r="15" fill="#fff9c7" ${st(6)}/><circle cx="234" cy="196" r="15" fill="#fff9c7" ${st(6)}/>
  <circle cx="168" cy="198" r="7" fill="${O}"/><circle cx="232" cy="198" r="7" fill="${O}"/>
  <ellipse cx="200" cy="236" rx="24" ry="16" fill="#7a9c2c" ${st(6)}/>
  <path d="M150 268 Q200 300 250 268 L246 290 Q200 312 154 290 Z" fill="#3a2414" ${st(6)}/>
  <path d="M164 290 L170 262 L178 292 Z M222 292 L230 262 L236 290 Z" fill="#fffbe8" ${st(4)}/>
  `);
}

export function darkKnight() {
  return svg(`
  <ellipse cx="200" cy="624" rx="130" ry="12" fill="#000" opacity=".3"/>
  <path d="M110 300 Q60 450 70 610 L330 610 Q340 450 290 300 Z" fill="#5c0d16" ${st()}/>
  <rect x="148" y="490" width="44" height="114" rx="10" fill="#22252d" ${st()}/><rect x="208" y="490" width="44" height="114" rx="10" fill="#22252d" ${st()}/>
  ${shoes(610, '#111318')}
  <path d="M120 300 Q200 272 280 300 L292 500 L108 500 Z" fill="#2b2f38" ${st()}/>
  <path d="M160 320 L240 320 L230 420 L170 420 Z" fill="#1b1e25" ${st(6)}/>
  <path d="M180 340 L220 340 M180 362 L220 362 M180 384 L220 384" stroke="#ff3b3b" stroke-width="5"/>
  <path d="M112 300 Q90 296 84 330 L96 420 L126 420 L132 330 Z" fill="#3a3f4b" ${st(7)}/>
  <path d="M288 300 Q310 296 316 330 L304 420 L274 420 L268 330 Z" fill="#3a3f4b" ${st(7)}/>
  <circle cx="110" cy="430" r="20" fill="#22252d" ${st(7)}/><circle cx="290" cy="430" r="20" fill="#22252d" ${st(7)}/>
  <g transform="rotate(-18 296 430)"><rect x="288" y="200" width="16" height="236" rx="4" fill="#ff4a4a" stroke="#ffb3b3" stroke-width="4"/><rect x="272" y="424" width="48" height="12" rx="4" fill="#22252d" ${st(5)}/><rect x="290" y="436" width="12" height="36" rx="4" fill="#3a3f4b" ${st(5)}/></g>
  <path d="M130 120 L96 60 L150 104 Z M270 120 L304 60 L250 104 Z" fill="#cfc7b6" ${st(7)}/>
  <path d="M124 270 Q118 140 200 120 Q282 140 276 270 Q200 294 124 270 Z" fill="#2b2f38" ${st()}/>
  <path d="M150 196 L250 196 L240 214 L160 214 Z" fill="#ff2b2b" ${st(6)}/>
  <path d="M200 120 L200 196" stroke="#4a505e" stroke-width="7"/>
  <path d="M160 236 L240 236 M166 252 L234 252" stroke="#4a505e" stroke-width="6"/>
  `);
}

export function vampire() {
  return svg(`
  <ellipse cx="200" cy="624" rx="120" ry="12" fill="#000" opacity=".25"/>
  <path d="M100 290 Q70 450 80 612 L320 612 Q330 450 300 290 Z" fill="#141018" ${st()}/>
  <path d="M120 300 Q100 450 110 600 L290 600 Q300 450 280 300 Z" fill="#9b1020" stroke="none"/>
  <path d="M150 290 L250 290 L262 560 L138 560 Z" fill="#1d1a24" ${st()}/>
  <path d="M176 290 L200 360 L224 290 Z" fill="#f3eee5" ${st(6)}/>
  <path d="M190 312 L200 324 L210 312 L200 300 Z" fill="#d8232a" ${st(4)}/>
  <path d="M100 290 L60 200 L160 260 Z M300 290 L340 200 L240 260 Z" fill="#9b1020" ${st(7)}/>
  <ellipse cx="200" cy="190" rx="72" ry="86" fill="#e8e4ef" ${st()}/>
  <path d="M128 176 Q124 96 200 96 Q276 96 272 176 Q258 128 222 126 L200 160 L178 126 Q142 128 128 176 Z" fill="#141018" ${st()}/>
  <path d="M150 170 L186 182 M250 170 L214 182" ${st(7)}/>
  <ellipse cx="170" cy="196" rx="12" ry="9" fill="#ff2b2b" ${st(5)}/><ellipse cx="230" cy="196" rx="12" ry="9" fill="#ff2b2b" ${st(5)}/>
  <path d="M170 236 Q200 254 230 236" fill="none" ${st(6)}/>
  <path d="M180 240 L186 258 L192 243 Z M208 243 L214 258 L220 240 Z" fill="#fff" ${st(3)}/>
  `);
}

export function clown() {
  return svg(`
  <ellipse cx="200" cy="624" rx="120" ry="12" fill="#000" opacity=".25"/>
  <rect x="150" y="500" width="42" height="100" rx="12" fill="#e9e1d0" ${st()}/><rect x="208" y="500" width="42" height="100" rx="12" fill="#d8232a" ${st()}/>
  <path d="M120 600 Q120 576 160 576 L196 576 L196 614 L110 614 Z" fill="#d8232a" ${st(7)}/><path d="M204 576 L240 576 Q280 576 280 600 L290 614 L204 614 Z" fill="#d8232a" ${st(7)}/>
  <path d="M120 320 Q200 290 280 320 L296 516 L104 516 Z" fill="#e9e1d0" ${st()}/>
  <path d="M150 316 L140 516 M200 304 L200 516 M250 316 L260 516" stroke="#d8232a" stroke-width="18"/>
  <circle cx="200" cy="370" r="12" fill="#3aa0ff" ${st(5)}/><circle cx="200" cy="430" r="12" fill="#f5c542" ${st(5)}/>
  <path d="M120 300 Q200 340 280 300 L300 320 Q200 368 100 320 Z" fill="#fff" ${st(6)}/>
  <path d="M120 330 Q86 400 92 466 L120 466 Q122 410 140 372 Z M280 330 Q314 400 308 466 L280 466 Q278 410 260 372 Z" fill="#e9e1d0" ${st()}/>
  <circle cx="106" cy="476" r="18" fill="#fff" ${st(7)}/><circle cx="294" cy="476" r="18" fill="#fff" ${st(7)}/>
  <path d="M118 170 Q70 120 96 92 Q100 140 132 150 Z M282 170 Q330 120 304 92 Q300 140 268 150 Z" fill="#f07a1a" ${st(7)}/>
  <circle cx="110" cy="180" r="34" fill="#f07a1a" ${st(7)}/><circle cx="290" cy="180" r="34" fill="#f07a1a" ${st(7)}/>
  <ellipse cx="200" cy="196" rx="84" ry="92" fill="#f6f3ee" ${st()}/>
  <path d="M154 150 L166 196 L178 150 Z M222 150 L234 196 L246 150 Z" fill="#3aa0ff" opacity=".7" stroke="none"/>
  <circle cx="166" cy="184" r="12" fill="#fff" ${st(5)}/><circle cx="234" cy="184" r="12" fill="#fff" ${st(5)}/>
  <circle cx="166" cy="186" r="5" fill="${O}"/><circle cx="234" cy="186" r="5" fill="${O}"/>
  <circle cx="200" cy="218" r="18" fill="#d8232a" ${st(6)}/>
  <path d="M136 236 Q200 300 264 236 Q200 262 136 236 Z" fill="#9b1020" ${st(6)}/>
  <path d="M152 244 L160 258 L168 248 L176 262 L186 250 L196 264 L206 250 L216 262 L226 248 L236 258 L246 244" fill="none" stroke="#fff" stroke-width="5"/>
  `);
}

export function zombie() {
  return svg(`
  <ellipse cx="200" cy="624" rx="120" ry="12" fill="#000" opacity=".25"/>
  <rect x="150" y="490" width="42" height="110" rx="10" fill="#3f4a5a" ${st()}/><rect x="208" y="490" width="42" height="110" rx="10" fill="#3f4a5a" ${st()}/>
  <path d="M208 560 L230 572 L250 556" fill="none" stroke="#2a313c" stroke-width="5"/>
  ${shoes(606, '#3a2c22')}
  <path d="M124 300 Q200 280 276 300 L290 506 L250 520 L232 500 L208 522 L180 500 L150 520 L110 506 Z" fill="#7a8f6a" ${st()}/>
  <path d="M160 350 L184 380 L170 410 M244 330 L228 372" fill="none" stroke="#4d5c42" stroke-width="6"/>
  <path d="M130 316 Q170 300 250 300 L360 250 L370 286 L270 340 Z" fill="#7a8f6a" ${st()}/>
  <path d="M140 352 Q190 330 250 344 L356 316 L362 352 L260 384 Q190 380 150 392 Z" fill="#7a8f6a" ${st()}/>
  <circle cx="370" cy="266" r="18" fill="#9fbf8a" ${st(7)}/><circle cx="366" cy="336" r="18" fill="#9fbf8a" ${st(7)}/>
  <ellipse cx="200" cy="196" rx="78" ry="88" fill="#9fbf8a" ${st()}/>
  <path d="M126 170 Q130 104 200 102 Q262 104 272 150 L250 132 L236 150 L214 124 L196 146 L170 120 L150 150 Z" fill="#3b4a2e" ${st(7)}/>
  <circle cx="168" cy="190" r="18" fill="#fff9c7" ${st(6)}/><circle cx="234" cy="196" r="13" fill="#fff9c7" ${st(6)}/>
  <circle cx="170" cy="194" r="5" fill="${O}"/><circle cx="232" cy="198" r="4" fill="${O}"/>
  <path d="M168 248 Q200 236 236 252 L232 262 Q200 254 172 260 Z" fill="#3a1a1a" ${st(5)}/>
  <path d="M184 250 L186 258 M204 248 L204 257 M220 250 L219 259" stroke="#fffbe8" stroke-width="5"/>
  <path d="M252 222 L262 236 L248 240" fill="none" stroke="#4d5c42" stroke-width="5"/>
  `);
}

export function werewolf() {
  return svg(`
  <ellipse cx="200" cy="624" rx="130" ry="12" fill="#000" opacity=".25"/>
  <path d="M146 500 L136 604 L196 604 L196 500 Z M254 500 L264 604 L204 604 L204 500 Z" fill="#5a4636" ${st()}/>
  <path d="M100 320 Q200 270 300 320 L312 512 Q200 540 88 512 Z" fill="#6d5644" ${st()}/>
  <path d="M150 330 Q200 380 250 330 L240 470 Q200 490 160 470 Z" fill="#a08670" ${st(6)}/>
  <rect x="120" y="470" width="160" height="56" fill="#3f4f6a" ${st(7)}/>
  <path d="M100 330 Q56 400 64 478 L96 478 Q96 410 124 370 Z M300 330 Q344 400 336 478 L304 478 Q304 410 276 370 Z" fill="#6d5644" ${st()}/>
  <path d="M60 476 L54 510 L72 494 L80 514 L90 492 L102 506 L100 476 Z M340 476 L346 510 L328 494 L320 514 L310 492 L298 506 L300 476 Z" fill="#6d5644" ${st(6)}/>
  <path d="M120 150 L110 60 L170 120 Z M280 150 L290 60 L230 120 Z" fill="#6d5644" ${st(7)}/>
  <path d="M126 134 L120 90 L150 120 Z M274 134 L280 90 L250 120 Z" fill="#c9a6a0" stroke="none"/>
  <ellipse cx="200" cy="200" rx="90" ry="92" fill="#6d5644" ${st()}/>
  <path d="M146 214 Q200 200 254 214 L246 292 Q200 312 154 292 Z" fill="#a08670" ${st(7)}/>
  <ellipse cx="200" cy="222" rx="20" ry="13" fill="${O}"/>
  <path d="M150 166 L190 180 M250 166 L210 180" ${st(8)}/>
  <ellipse cx="166" cy="188" rx="13" ry="9" fill="#f5c542" ${st(5)}/><ellipse cx="234" cy="188" rx="13" ry="9" fill="#f5c542" ${st(5)}/>
  <path d="M166 262 Q200 286 234 262" fill="none" ${st(6)}/>
  <path d="M172 264 L178 282 L184 268 Z M216 268 L222 282 L228 264 Z" fill="#fff" ${st(3)}/>
  `);
}

// ---------- Beschützer (untere Reihe) ----------
export function knight() {
  return svg(`
  <ellipse cx="200" cy="624" rx="120" ry="12" fill="#000" opacity=".25"/>
  <rect x="150" y="490" width="44" height="110" rx="10" fill="#aab3c2" ${st()}/><rect x="206" y="490" width="44" height="110" rx="10" fill="#aab3c2" ${st()}/>
  ${shoes(606, '#6b7384')}
  <path d="M120 300 Q200 276 280 300 L290 500 L110 500 Z" fill="#c9d0db" ${st()}/>
  <path d="M200 296 L200 500" stroke="#8d96a6" stroke-width="6"/>
  <path d="M120 300 Q94 300 90 340 L100 430 L130 430 L136 340 Z" fill="#c9d0db" ${st(7)}/>
  <path d="M40 300 L150 300 L150 420 Q150 480 95 500 Q40 480 40 420 Z" fill="#2b4acb" ${st()}/>
  <path d="M95 320 L95 470 M58 380 L132 380" stroke="#f5c542" stroke-width="14"/>
  <path d="M280 300 Q306 300 310 340 L300 430 L270 430 L264 340 Z" fill="#c9d0db" ${st(7)}/>
  <circle cx="290" cy="436" r="18" fill="#8d96a6" ${st(7)}/>
  <g transform="rotate(14 290 436)"><rect x="282" y="196" width="16" height="230" rx="3" fill="#e9eef5" ${st(6)}/><rect x="262" y="420" width="56" height="12" rx="4" fill="#f5c542" ${st(5)}/></g>
  <path d="M126 250 Q118 120 200 110 Q282 120 274 250 Q200 270 126 250 Z" fill="#c9d0db" ${st()}/>
  <path d="M146 180 L254 180 L254 200 L146 200 Z" fill="${O}"/>
  <path d="M200 110 Q220 60 260 66 Q232 80 214 116 Z" fill="#d8232a" ${st(6)}/>
  <path d="M170 220 L170 248 M186 222 L186 252 M200 222 L200 254 M214 222 L214 252 M230 220 L230 248" stroke="#8d96a6" stroke-width="5"/>
  `);
}

export function wizard() {
  return svg(`
  <ellipse cx="200" cy="624" rx="120" ry="12" fill="#000" opacity=".25"/>
  <path d="M120 290 Q90 450 96 612 L304 612 Q310 450 280 290 Z" fill="#4b3aa8" ${st()}/>
  <path d="M150 400 L160 420 L172 402 M230 470 L240 490 L252 472 M140 540 L150 560 L162 542" fill="none" stroke="#f5c542" stroke-width="5"/>
  <path d="M124 300 Q84 380 92 450 L124 450 Q126 380 150 340 Z" fill="#4b3aa8" ${st()}/>
  <circle cx="108" cy="458" r="17" fill="${SKIN}" ${st(7)}/>
  <rect x="296" y="200" width="14" height="410" rx="6" fill="#8a5a32" ${st(6)}/>
  <circle cx="303" cy="190" r="26" fill="#6fd3ff" ${st(6)}/><circle cx="296" cy="182" r="8" fill="#fff" stroke="none"/>
  <path d="M276 300 Q300 340 300 380" fill="none" stroke="#4b3aa8" stroke-width="30"/><circle cx="302" cy="388" r="17" fill="${SKIN}" ${st(7)}/>
  <ellipse cx="200" cy="200" rx="66" ry="72" fill="${SKIN}" ${st()}/>
  <path d="M140 220 Q140 360 200 380 Q260 360 260 220 Q230 250 200 246 Q170 250 140 220 Z" fill="#f2f2f2" ${st()}/>
  <path d="M176 236 Q200 226 224 236" fill="none" ${st(6)}/>
  <circle cx="176" cy="194" r="8" fill="${O}"/><circle cx="224" cy="194" r="8" fill="${O}"/>
  <path d="M156 176 L192 180 M244 176 L208 180" stroke="#f2f2f2" stroke-width="10"/>
  <path d="M110 160 Q200 130 290 160 L280 176 Q200 150 120 176 Z" fill="#4b3aa8" ${st(7)}/>
  <path d="M136 156 L200 20 L264 156 Z" fill="#4b3aa8" ${st()}/>
  <path d="M190 80 L196 96 L212 98 L200 108 L204 124 L190 114 L176 124 L180 108 L168 98 L184 96 Z" fill="#f5c542" ${st(4)}/>
  `);
}

export function ninja() {
  return svg(`
  <ellipse cx="200" cy="624" rx="120" ry="12" fill="#000" opacity=".25"/>
  <rect x="148" y="490" width="44" height="110" rx="12" fill="#1f2230" ${st()}/><rect x="208" y="490" width="44" height="110" rx="12" fill="#1f2230" ${st()}/>
  ${shoes(606, '#11131b')}
  <path d="M122 300 Q200 278 278 300 L290 504 L110 504 Z" fill="#262a3a" ${st()}/>
  <rect x="112" y="424" width="176" height="24" fill="#d8232a" ${st(6)}/>
  <path d="M122 304 Q80 330 70 390 L98 400 Q108 356 140 338 Z M278 304 Q320 330 330 390 L302 400 Q292 356 260 338 Z" fill="#262a3a" ${st()}/>
  <circle cx="82" cy="404" r="18" fill="#262a3a" ${st(7)}/><circle cx="318" cy="404" r="18" fill="#262a3a" ${st(7)}/>
  <path d="M300 300 L360 150" stroke="#cfd6e2" stroke-width="12"/><path d="M300 300 L322 246" stroke="#1f2230" stroke-width="14"/>
  <ellipse cx="200" cy="194" rx="80" ry="88" fill="#262a3a" ${st()}/>
  <path d="M128 186 Q200 166 272 186 L268 222 Q200 206 132 222 Z" fill="${SKIN}" ${st(6)}/>
  <path d="M150 196 L186 202 M250 196 L214 202" ${st(7)}/>
  <circle cx="172" cy="206" r="6" fill="${O}"/><circle cx="228" cy="206" r="6" fill="${O}"/>
  <path d="M124 150 Q200 130 276 150 L274 168 Q200 150 126 168 Z" fill="#d8232a" ${st(6)}/>
  <path d="M272 156 Q310 150 330 120 M272 162 Q318 170 336 150" fill="none" stroke="#d8232a" stroke-width="12"/>
  `);
}

export function robot() {
  return svg(`
  <ellipse cx="200" cy="624" rx="120" ry="12" fill="#000" opacity=".25"/>
  <rect x="150" y="500" width="40" height="100" rx="6" fill="#8d96a6" ${st()}/><rect x="210" y="500" width="40" height="100" rx="6" fill="#8d96a6" ${st()}/>
  <rect x="132" y="596" width="64" height="22" rx="6" fill="#5b6475" ${st(7)}/><rect x="204" y="596" width="64" height="22" rx="6" fill="#5b6475" ${st(7)}/>
  <rect x="110" y="300" width="180" height="210" rx="20" fill="#b9c2d0" ${st()}/>
  <rect x="146" y="340" width="108" height="80" rx="10" fill="#1d2433" ${st(6)}/>
  <path d="M158 380 L180 380 L190 358 L204 402 L214 380 L242 380" fill="none" stroke="#5fe08a" stroke-width="6"/>
  <circle cx="160" cy="460" r="12" fill="#d8232a" ${st(5)}/><circle cx="200" cy="460" r="12" fill="#f5c542" ${st(5)}/><circle cx="240" cy="460" r="12" fill="#3aa0ff" ${st(5)}/>
  <rect x="64" y="310" width="40" height="150" rx="18" fill="#8d96a6" ${st()}/><rect x="296" y="310" width="40" height="150" rx="18" fill="#8d96a6" ${st()}/>
  <path d="M64 470 L84 456 L104 470 L96 494 L72 494 Z M296 470 L316 456 L336 470 L328 494 L304 494 Z" fill="#5b6475" ${st(6)}/>
  <rect x="180" y="270" width="40" height="34" fill="#8d96a6" ${st(7)}/>
  <rect x="116" y="120" width="168" height="152" rx="24" fill="#b9c2d0" ${st()}/>
  <path d="M200 120 L200 70" ${st(7)}/><circle cx="200" cy="62" r="14" fill="#d8232a" ${st(6)}/>
  <rect x="140" y="160" width="120" height="56" rx="16" fill="#1d2433" ${st(6)}/>
  <circle cx="174" cy="188" r="13" fill="#6fd3ff"/><circle cx="226" cy="188" r="13" fill="#6fd3ff"/>
  <path d="M166 240 L234 240" stroke="#5b6475" stroke-width="8"/>
  <rect x="100" y="170" width="18" height="50" rx="6" fill="#8d96a6" ${st(6)}/><rect x="282" y="170" width="18" height="50" rx="6" fill="#8d96a6" ${st(6)}/>
  `);
}

export function grandma() {
  return svg(`
  <ellipse cx="200" cy="624" rx="110" ry="12" fill="#000" opacity=".25"/>
  <rect x="160" y="520" width="34" height="80" rx="10" fill="#e8cdb5" ${st()}/><rect x="206" y="520" width="34" height="80" rx="10" fill="#e8cdb5" ${st()}/>
  ${shoes(606, '#7a3b5a')}
  <path d="M120 310 Q200 284 280 310 L300 540 Q200 560 100 540 Z" fill="#7aa3d8" ${st()}/>
  ${[0, 1, 2, 3].map((r) => [0, 1, 2, 3].map((c) => `<circle cx="${136 + c * 44 + (r % 2) * 22}" cy="${350 + r * 50}" r="8" fill="#fff" opacity=".8" stroke="none"/>`).join('')).join('')}
  <path d="M150 420 L250 420 L254 520 L146 520 Z" fill="#fff" ${st(6)}/>
  <path d="M120 318 Q86 380 92 450 L122 450 Q124 390 146 350 Z" fill="#7aa3d8" ${st()}/>
  <circle cx="106" cy="458" r="17" fill="${SKIN}" ${st(7)}/>
  <path d="M276 318 Q330 300 340 236 L312 226 Q304 280 262 292 Z" fill="#7aa3d8" ${st()}/>
  <circle cx="326" cy="224" r="18" fill="${SKIN}" ${st(7)}/>
  <g transform="rotate(-30 330 200)"><path d="M300 110 Q300 80 330 80 Q360 80 360 110 L356 230 Q330 244 304 230 Z" fill="#d8232a" ${st(7)}/><path d="M306 120 Q330 104 354 120 L352 150 Q330 136 308 150 Z" fill="#fff" ${st(5)}/></g>
  <ellipse cx="200" cy="200" rx="70" ry="76" fill="${SKIN}" ${st()}/>
  <path d="M128 196 Q118 120 200 116 Q282 120 272 196 Q262 150 200 148 Q138 150 128 196 Z" fill="#e6e6ea" ${st()}/>
  <circle cx="200" cy="112" r="30" fill="#e6e6ea" ${st()}/>
  <circle cx="172" cy="200" r="18" fill="#fff" opacity=".6" ${st(5)}/><circle cx="228" cy="200" r="18" fill="#fff" opacity=".6" ${st(5)}/>
  <path d="M164 204 Q172 196 180 204 M220 204 Q228 196 236 204" fill="none" ${st(5)}/>
  <path d="M176 240 Q200 256 224 240" fill="none" ${st(6)}/>
  <ellipse cx="152" cy="228" rx="10" ry="6" fill="#f4a3a8" opacity=".8"/><ellipse cx="248" cy="228" rx="10" ry="6" fill="#f4a3a8" opacity=".8"/>
  `);
}

export function hero() {
  return svg(`
  <ellipse cx="200" cy="624" rx="120" ry="12" fill="#000" opacity=".25"/>
  <path d="M120 300 Q80 450 70 600 L330 600 Q320 450 280 300 Z" fill="#d8232a" ${st()}/>
  <rect x="150" y="490" width="44" height="110" rx="12" fill="#2b4acb" ${st()}/><rect x="206" y="490" width="44" height="110" rx="12" fill="#2b4acb" ${st()}/>
  ${shoes(606, '#d8232a')}
  <path d="M122 300 Q200 276 278 300 L288 500 L112 500 Z" fill="#2fa86b" ${st()}/>
  <path d="M168 350 L232 350 L200 410 Z" fill="#f5c542" ${st(6)}/>
  <rect x="112" y="470" width="176" height="22" fill="#f5c542" ${st(6)}/>
  <path d="M122 304 Q70 280 64 220 L94 212 Q100 260 140 280 Z M278 304 Q330 280 336 220 L306 212 Q300 260 260 280 Z" fill="#2fa86b" ${st()}/>
  <circle cx="78" cy="206" r="20" fill="#f5c542" ${st(7)}/><circle cx="322" cy="206" r="20" fill="#f5c542" ${st(7)}/>
  <ellipse cx="200" cy="196" rx="70" ry="80" fill="${SKIN}" ${st()}/>
  <path d="M130 186 Q126 112 200 110 Q274 112 270 186 Q256 146 200 140 Q144 146 130 186 Z" fill="#2a2026" ${st()}/>
  <path d="M136 176 Q200 160 264 176 L258 206 Q200 194 142 206 Z" fill="#2b4acb" ${st(6)}/>
  <ellipse cx="174" cy="188" rx="12" ry="9" fill="#fff" ${st(4)}/><ellipse cx="226" cy="188" rx="12" ry="9" fill="#fff" ${st(4)}/>
  <path d="M176 236 Q200 254 224 236" fill="none" ${st(6)}/>
  `);
}

export const MONSTERS = [
  { id: 'vampir', name: 'VAMPIR', art: vampire },
  { id: 'oger', name: 'SUMPF-OGER', art: ogre },
  { id: 'clown', name: 'HORROR-CLOWN', art: clown },
  { id: 'lehrerin', name: '???', art: () => teacher({ mood: 'scary' }), mystery: true },
  { id: 'ritter', name: 'DUNKLER RITTER', art: darkKnight },
  { id: 'zombie', name: 'ZOMBIE', art: zombie },
  { id: 'werwolf', name: 'WERWOLF', art: werewolf },
];

export const GUARDS = [
  { id: 'ritter', name: 'RITTER', art: knight },
  { id: 'oma', name: 'DEINE OMA', art: grandma },
  { id: 'ninja', name: 'NINJA', art: ninja },
  { id: 'zack', name: 'ZACK', img: 'zack-hero' },
  { id: 'roboter', name: 'ROBOTER', art: robot },
  { id: 'held', name: 'SUPERHELD', art: hero },
  { id: 'zauberer', name: 'ZAUBERER', art: wizard },
];
