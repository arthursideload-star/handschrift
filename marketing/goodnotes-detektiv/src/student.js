// Der Schüler – sitzend im Profil (Blick nach rechts zum iPad). Box 520 × 760.
// Student.create(prefix) → SVG-String; Student.pose(svg, prefix, {mood:'stress'|'relief', talk, blink, armUp})
(function () {
  const C = {
    ink: '#0b0f1a', hood: '#2f7d8c', hoodShade: '#1f5864', hoodHi: '#47a2b3', string: '#e9e4d8',
    skin: '#f2c8a2', skinShade: '#d39a74', hair: '#b8813f', hairShade: '#8c5e2a', hairHi: '#d9a75e',
    pants: '#2c3344', chair: '#1b2131', chairHi: '#2b3347', warm: '#ffc15e', cool: '#86d8ff',
  };
  const S = `stroke="${C.ink}" stroke-width="4.5" stroke-linejoin="round" stroke-linecap="round"`;
  const S3 = `stroke="${C.ink}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"`;
  const MOUTH = {
    worried: 'M 290 238 C 296 233, 304 233, 310 238',
    talk1: 'M 292 232 C 299 229, 308 230, 311 235 C 309 244, 298 246, 292 239 Z',
    talk2: 'M 292 230 C 300 226, 309 229, 311 236 C 309 250, 296 250, 291 241 Z',
    smile: 'M 288 229 C 296 239, 306 239, 313 228 C 310 245, 294 246, 288 229 Z',
  };
  function create(p) {
    const id = (n) => `${p}-${n}`;
    return `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 520 760" width="520" height="760" overflow="visible">
  <g id="${id('root')}">
    <!-- Stuhl -->
    <path d="M 70 300 C 66 380, 70 520, 80 620 L 120 620 L 128 300 Z" fill="${C.chair}" ${S}/>
    <path d="M 60 600 L 300 600 L 296 640 L 64 640 Z" fill="${C.chairHi}" ${S}/>
    <path d="M 100 640 L 92 760 M 260 640 L 268 760" stroke="${C.ink}" stroke-width="12" stroke-linecap="round"/>
    <!-- Bein -->
    <path d="M 130 560 C 200 556, 300 560, 380 572 L 384 630 C 300 626, 200 624, 130 624 Z" fill="${C.pants}" ${S}/>
    <path d="M 340 580 L 360 760 L 410 760 L 390 576 Z" fill="${C.pants}" ${S}/>
    <!-- ferner Arm -->
    <g id="${id('farArm')}"><path d="M 230 330 C 260 380, 300 420, 360 440 L 372 410 C 320 392, 290 360, 270 320 Z" fill="${C.hoodShade}" ${S}/></g>
    <!-- Oberkörper (Hoodie) -->
    <path d="M 130 320 C 140 270, 190 246, 240 250 C 292 254, 322 288, 326 340 L 336 580 C 270 596, 190 596, 126 580 Z" fill="${C.hood}" ${S}/>
    <path d="M 270 262 C 310 280, 326 320, 328 360 L 336 580 C 316 586, 296 590, 280 592 C 292 480, 296 360, 270 262 Z" fill="${C.hoodHi}" opacity=".55"/>
    <path d="M 132 330 C 128 420, 128 500, 128 580 C 150 586, 170 590, 186 592 C 172 500, 168 400, 170 300 Z" fill="${C.hoodShade}"/>
    <path d="M 150 360 C 190 380, 240 382, 290 372" fill="none" stroke="${C.hoodShade}" stroke-width="5" stroke-linecap="round"/>
    <path d="M 160 512 C 200 520, 260 520, 310 512 L 312 560 C 260 568, 200 568, 158 560 Z" fill="${C.hoodShade}" ${S3}/>
    <!-- Kapuze -->
    <path d="M 150 300 C 132 250, 160 214, 206 216 C 230 218, 246 236, 250 262 C 226 276, 186 290, 150 300 Z" fill="${C.hoodShade}" ${S}/>
    <path d="M 268 270 L 274 330 M 284 266 L 292 322" stroke="${C.string}" stroke-width="4" stroke-linecap="round"/>
    <!-- Kopf -->
    <g id="${id('head')}">
      <path d="M 186 182 C 182 120, 226 88, 270 96 C 306 102, 326 132, 326 168 L 336 190 C 340 198, 336 202, 328 203 L 330 214 C 328 222, 322 224, 318 224 C 318 240, 312 254, 294 256 C 278 258, 262 252, 252 246 C 230 254, 206 248, 194 230 C 186 216, 186 198, 186 182 Z" fill="${C.skin}" ${S}/>
      <path d="M 186 182 C 186 200, 188 218, 196 232 C 206 248, 228 254, 252 246 C 236 236, 222 214, 222 190 Z" fill="${C.skinShade}" opacity=".7"/>
      <path d="M 324 170 L 334 190" stroke="${C.warm}" stroke-width="3" stroke-linecap="round" opacity=".8"/>
      <!-- Ohr -->
      <path d="M 214 176 C 200 166, 188 182, 196 198 C 202 210, 214 212, 222 204 Z" fill="${C.skin}" ${S3}/>
      <path d="M 208 182 C 202 186, 202 196, 210 200" fill="none" stroke="${C.skinShade}" stroke-width="3" stroke-linecap="round"/>
      <!-- Haare -->
      <path d="M 180 186 C 166 140, 182 92, 230 78 C 270 66, 318 80, 334 116 C 340 130, 338 146, 332 150 C 318 136, 304 132, 292 138 C 290 126, 280 118, 268 122 C 262 110, 248 108, 238 116 C 236 132, 232 150, 222 164 C 214 154, 206 154, 200 166 C 196 176, 190 184, 180 186 Z" fill="${C.hair}" ${S}/>
      <path d="M 252 74 C 248 58, 262 46, 280 50 C 270 54, 266 62, 270 72 Z" fill="${C.hair}" ${S3}/>
      <path d="M 192 110 C 180 104, 176 94, 182 86 C 186 96, 194 100, 202 102 Z" fill="${C.hair}" ${S3}/>
      <path d="M 210 110 C 230 96, 260 92, 290 100" fill="none" stroke="${C.hairHi}" stroke-width="5" stroke-linecap="round"/>
      <path d="M 186 170 C 192 150, 200 136, 214 128" fill="none" stroke="${C.hairShade}" stroke-width="4" stroke-linecap="round"/>
      <!-- Auge -->
      <ellipse cx="296" cy="172" rx="10" ry="13" fill="#fbf7ef" ${S3}/>
      <g id="${id('iris')}"><circle cx="300" cy="173" r="6.5" fill="#3d5f7a"/><circle cx="301" cy="173" r="3.4" fill="${C.ink}"/><circle cx="303" cy="170" r="1.8" fill="#fff"/></g>
      <path id="${id('lid')}" d="M 284 160 L 310 160 L 310 160 L 284 160 Z" fill="${C.skin}"/>
      <path id="${id('brow')}" d="M 280 146 C 290 140, 302 140, 312 146" fill="none" stroke="${C.hairShade}" stroke-width="6" stroke-linecap="round"/>
      <path d="M 302 236 C 300 244, 298 248, 294 250" fill="none" stroke="${C.skinShade}" stroke-width="3" stroke-linecap="round"/>
      <path id="${id('mouth')}" d="" fill="#4a1a20" ${S3}/>
      <path id="${id('sweat')}" d="M 250 132 C 244 146, 246 154, 252 156 C 258 154, 260 146, 250 132 Z" fill="${C.cool}" ${S3}/>
    </g>
    <!-- naher Arm -->
    <g id="${id('armDown')}">
      <path d="M 190 330 C 214 400, 250 450, 330 470 L 420 466 L 424 432 L 336 432 C 276 420, 248 380, 236 320 Z" fill="${C.hood}" ${S}/>
      <path d="M 420 430 C 440 428, 456 436, 458 450 C 458 462, 446 470, 420 468 Z" fill="${C.skin}" ${S3}/>
    </g>
    <g id="${id('armUp')}" style="display:none">
      <path d="M 180 330 C 160 270, 168 200, 200 150 L 236 170 C 214 206, 210 264, 228 320 Z" fill="${C.hood}" ${S}/>
      <path d="M 192 150 C 186 128, 204 114, 222 120 C 238 126, 244 144, 236 160 C 228 170, 206 168, 192 150 Z" fill="${C.skin}" ${S3}/>
      <path d="M 202 124 L 196 108 M 214 120 L 212 102 M 226 124 L 228 106" stroke="${C.ink}" stroke-width="7" stroke-linecap="round"/>
      <path d="M 202 124 L 196 108 M 214 120 L 212 102 M 226 124 L 228 106" stroke="${C.skin}" stroke-width="3.5" stroke-linecap="round"/>
    </g>
    <g id="${id('armCheer')}" style="display:none">
      <path d="M 170 330 C 150 250, 150 150, 168 60 L 210 66 C 196 150, 200 250, 222 326 Z" fill="${C.hood}" ${S}/>
      <path d="M 158 62 C 150 40, 160 14, 186 10 C 212 8, 226 26, 222 50 C 220 66, 206 74, 186 74 C 170 74, 162 70, 158 62 Z" fill="${C.skin}" ${S3}/>
      <path d="M 166 30 C 176 26, 188 26, 196 30 M 168 44 C 180 40, 192 40, 202 44 M 194 18 C 210 20, 218 30, 214 44" fill="none" stroke="${C.ink}" stroke-width="3" stroke-linecap="round"/>
    </g>
  </g>
</svg>`;
  }
  function pose(svg, p, o) {
    const $ = (n) => svg.querySelector('#' + p + '-' + n);
    const mood = o.mood || 'stress';
    $('armDown').style.display = o.arm === 'down' ? '' : 'none';
    $('armUp').style.display = o.arm === 'up' ? '' : 'none';
    $('armCheer').style.display = o.arm === 'cheer' ? '' : 'none';
    let m = mood === 'relief' ? 'smile' : 'worried';
    if ((o.talk || 0) > 0.1) m = o.talk > 0.5 ? 'talk2' : 'talk1';
    $('mouth').setAttribute('d', MOUTH[m]);
    $('mouth').setAttribute('fill', m === 'worried' ? 'none' : '#4a1a20');
    $('brow').setAttribute('d', mood === 'relief' ? 'M 280 142 C 290 134, 302 134, 312 140' : 'M 280 140 C 290 146, 302 146, 314 136');
    const bl = Math.max(0, Math.min(1, o.blink || 0));
    $('lid').setAttribute('d', `M 284 158 L 310 158 L 310 ${158 + 28 * bl} L 284 ${158 + 28 * bl} Z`);
    $('iris').setAttribute('transform', `translate(${(o.lookX || 0) * 4},${(o.lookY || 0) * 4})`);
    $('sweat').style.display = mood === 'stress' ? '' : 'none';
    $('sweat').setAttribute('transform', `translate(0,${((o.t || 0) * 30) % 24})`);
    $('head').setAttribute('transform', `rotate(${o.headRot || 0},250,250)`);
    $('root').setAttribute('transform', `translate(0,${o.bob || 0})`);
  }
  window.Student = { create, pose, colors: C };
})();
