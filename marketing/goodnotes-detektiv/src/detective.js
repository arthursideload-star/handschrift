// Der GoodNotes-Detektiv – eigene Comic-Figur als animierbares SVG-Rig.
// Koordinaten: Figur steht in einer 600 × 1000-Box, Blick im Dreiviertelprofil nach links.
// Licht: warme Lampe von links (Key), kühles Fensterlicht von rechts (Rim).
// Detective.create(prefix) → <svg>-String;  Detective.pose(svgEl, prefix, params) setzt die Pose.
(function () {
  const C = {
    ink: '#0b0f1a',
    coat: '#24345a', coatShade: '#16213d', coatHi: '#36507f', coatDeep: '#0f1730',
    hat: '#2a2e3a', hatShade: '#1a1d26', hatHi: '#454c5e', band: '#2b4acb', bandHi: '#5b78f0',
    skin: '#f0c39d', skinShade: '#cf9570', skinHi: '#fbe0c6', blush: '#e8957a',
    hair: '#33241d', hairHi: '#5b4033',
    shirt: '#ede7d8', shirtShade: '#c9c0ad', tie: '#c9433b', tieShade: '#922c27',
    pants: '#232835', pantsShade: '#171b25', shoe: '#6b2a20', shoeHi: '#a34a37',
    glove: '#4b3024', gloveHi: '#7a5240', gloveShade: '#2e1c15',
    brass: '#dcaa3e', brassShade: '#9a7224', brassHi: '#f8de8f',
    wood: '#5b3a22', woodHi: '#8a5a36',
    warm: '#ffc15e', cool: '#86d8ff', eyeIris: '#7a4a22', eyeWhite: '#fbf7ef',
  };
  const S = `stroke="${C.ink}" stroke-width="4.5" stroke-linejoin="round" stroke-linecap="round"`;
  const S3 = `stroke="${C.ink}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"`;

  // Mundformen (Kopf-Koordinaten)
  const MOUTH = {
    smirk: { line: 'M 270 271 C 284 276, 300 276, 318 264', fill: '' },
    closed: { line: 'M 272 272 C 286 275, 302 274, 316 268', fill: '' },
    e: { line: '', fill: 'M 268 266 C 284 268, 302 266, 318 260 C 315 273, 302 281, 289 281 C 277 281, 270 274, 268 266 Z' },
    a: { line: '', fill: 'M 269 264 C 285 263, 302 260, 317 256 C 318 276, 305 293, 290 293 C 277 293, 269 280, 269 264 Z' },
    o: { line: '', fill: 'M 281 262 C 290 258, 302 259, 305 266 C 309 276, 303 289, 293 290 C 283 291, 277 282, 277 272 C 277 267, 278 264, 281 262 Z' },
    smile: { line: '', fill: 'M 266 262 C 284 268, 304 266, 322 254 C 319 274, 304 288, 288 287 C 275 286, 268 276, 266 262 Z' },
  };

  function create(p) {
    const id = (n) => `${p}-${n}`;
    const coatPath = 'M 248 316 C 214 320, 182 332, 164 356 C 152 380, 156 420, 170 460 C 182 494, 196 528, 202 556 C 194 630, 184 720, 176 812 C 220 828, 380 828, 424 812 C 416 720, 406 630, 398 556 C 404 528, 418 494, 430 460 C 444 420, 448 380, 436 356 C 418 332, 386 320, 352 316 Z';
    const facePath = 'M 238 150 C 230 186, 226 220, 233 248 C 240 276, 258 298, 284 304 C 310 310, 336 296, 350 274 C 362 254, 366 230, 365 204 L 362 150 Z';
    const crown = 'M 238 152 C 233 114, 240 82, 257 66 C 278 48, 332 46, 354 62 C 370 76, 377 112, 374 152 Z';
    const brim = 'M 170 162 C 186 142, 250 142, 302 144 C 352 142, 408 136, 430 150 C 436 164, 414 174, 384 179 C 340 186, 262 188, 220 183 C 190 179, 164 174, 170 162 Z';

    // Arm-Teile in lokalen Koordinaten (Schulter bei 0,0, Arm hängt nach +y)
    const upper = 'M -30 -8 C -36 40, -33 92, -25 142 L 25 142 C 31 92, 33 40, 28 -10 Z';
    const fore = 'M -25 -4 C -27 42, -24 88, -20 116 L 20 116 C 23 88, 25 42, 25 -4 Z';
    const cuff = 'M -24 94 C -10 99, 10 99, 24 94 L 26 122 C 10 127, -10 127, -26 122 Z';
    const fist = 'M -22 118 C -29 132, -27 154, -13 161 C 0 167, 17 162, 24 150 C 29 137, 25 123, 15 118 Z';
    const point = 'M -22 118 C -29 132, -27 152, -16 158 L -12 158 L -11 196 C -11 208, 7 208, 7 196 L 8 158 C 17 156, 25 148, 25 136 C 25 124, 18 118, 12 118 Z';

    const magnifier = `
      <g id="${id('mag')}">
        <rect x="-10" y="150" width="20" height="74" rx="9" fill="${C.wood}" ${S}/>
        <path d="M -5 158 L -5 214" stroke="${C.woodHi}" stroke-width="3" stroke-linecap="round"/>
        <rect x="-13" y="214" width="26" height="14" rx="4" fill="${C.brass}" ${S3}/>
        <circle id="${id('lens')}" cx="0" cy="290" r="54" fill="url(#${id('glass')})"/>
        <g id="${id('lensview')}"></g>
        <circle cx="0" cy="290" r="62" fill="none" stroke="${C.ink}" stroke-width="22"/>
        <circle cx="0" cy="290" r="62" fill="none" stroke="${C.brass}" stroke-width="13"/>
        <path d="M -52 268 A 57 57 0 0 1 -14 233" fill="none" stroke="${C.brassHi}" stroke-width="4" stroke-linecap="round"/>
        <path d="M 40 330 A 57 57 0 0 1 10 346" fill="none" stroke="${C.brassShade}" stroke-width="4" stroke-linecap="round"/>
        <path d="M -30 262 C -24 248, -12 240, 2 238" fill="none" stroke="#fff" stroke-width="7" stroke-linecap="round" opacity=".75"/>
        <path d="M -36 282 C -36 278, -35 274, -34 271" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" opacity=".6"/>
      </g>`;

    const arm = (side, withMag) => `
      <g id="${id('arm' + side)}">
        <path d="${upper}" fill="${C.coat}" ${S}/>
        <path d="M 6 -6 C 12 40, 14 92, 12 142 L 25 142 C 31 92, 33 40, 28 -10 Z" fill="${C.coatShade}"/>
        <path d="M -20 30 C -16 60, -14 90, -12 120" fill="none" stroke="${C.coatHi}" stroke-width="3" opacity=".7"/>
        <g id="${id('fore' + side)}" transform="translate(0,138)">
          <path d="${fore}" fill="${C.coat}" ${S}/>
          <path d="M 6 0 C 10 40, 12 86, 10 116 L 20 116 C 23 88, 25 42, 25 -4 Z" fill="${C.coatShade}"/>
          ${withMag ? magnifier : ''}
          <path d="${cuff}" fill="${C.coatShade}" ${S}/>
          <g id="${id('hand' + side + '-fist')}">
            <path d="${fist}" fill="${C.glove}" ${S}/>
            <path d="M -14 132 C -6 136, 6 136, 16 132 M -16 145 C -6 149, 6 149, 18 145" fill="none" stroke="${C.gloveShade}" stroke-width="3" stroke-linecap="round"/>
            <path d="M -18 126 C -20 136, -18 146, -12 152" fill="none" stroke="${C.gloveHi}" stroke-width="3" stroke-linecap="round"/>
          </g>
          <g id="${id('hand' + side + '-point')}" style="display:none">
            <path d="${point}" fill="${C.glove}" ${S}/>
            <path d="M -18 130 C -8 134, 4 134, 14 130 M -18 143 C -10 146, -2 146, 4 144" fill="none" stroke="${C.gloveShade}" stroke-width="3" stroke-linecap="round"/>
            <path d="M -6 166 L -6 194" stroke="${C.gloveHi}" stroke-width="3" stroke-linecap="round"/>
          </g>
        </g>
      </g>`;

    return `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 1000" width="600" height="1000" overflow="visible">
  <defs>
    <pattern id="${id('ht')}" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(30)">
      <circle cx="3.5" cy="3.5" r="1.5" fill="#000" opacity=".42"/>
    </pattern>
    <radialGradient id="${id('glass')}" cx="40%" cy="35%" r="70%">
      <stop offset="0" stop-color="#e9f7ff" stop-opacity=".55"/>
      <stop offset=".7" stop-color="#9fd2f2" stop-opacity=".28"/>
      <stop offset="1" stop-color="#5b9cc8" stop-opacity=".45"/>
    </radialGradient>
    <linearGradient id="${id('coatg')}" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="${C.coatHi}"/><stop offset=".35" stop-color="${C.coat}"/><stop offset="1" stop-color="${C.coat}"/>
    </linearGradient>
    <clipPath id="${id('coatclip')}"><path d="${coatPath}"/></clipPath>
    <clipPath id="${id('faceclip')}"><path d="${facePath}"/></clipPath>
    <clipPath id="${id('crownclip')}"><path d="${crown}"/></clipPath>
    <clipPath id="${id('eyeN')}"><path d="M 297 218 C 304 204, 330 202, 340 215 C 332 227, 306 230, 297 218 Z"/></clipPath>
    <clipPath id="${id('eyeF')}"><path d="M 246 220 C 251 209, 268 208, 274 218 C 268 227, 252 228, 246 220 Z"/></clipPath>
  </defs>
  <g id="${id('root')}">
    <ellipse cx="300" cy="986" rx="150" ry="16" fill="#000" opacity=".35"/>
    <!-- ferner Arm (links im Bild) -->
    <g id="${id('farArm')}" transform="translate(186,362)">${arm('F', false)}</g>

    <!-- Beine -->
    <path d="M 226 806 L 220 950 L 272 950 L 292 806 Z" fill="${C.pants}" ${S}/>
    <path d="M 310 806 L 330 950 L 382 950 L 378 806 Z" fill="${C.pants}" ${S}/>
    <path d="M 352 806 L 362 950 L 382 950 L 378 806 Z" fill="${C.pantsShade}"/>
    <path d="M 214 944 L 272 944 C 276 960, 274 976, 264 982 C 242 988, 208 986, 190 980 C 182 970, 194 958, 214 944 Z" fill="${C.shoe}" ${S}/>
    <path d="M 200 966 C 210 960, 226 958, 240 960" fill="none" stroke="${C.shoeHi}" stroke-width="4" stroke-linecap="round"/>
    <path d="M 330 944 L 382 944 C 394 956, 406 966, 410 976 C 406 986, 372 988, 342 984 C 330 978, 326 962, 330 944 Z" fill="${C.shoe}" ${S}/>
    <path d="M 352 962 C 366 958, 382 960, 394 966" fill="none" stroke="${C.shoeHi}" stroke-width="4" stroke-linecap="round"/>

    <!-- Mantel -->
    <path d="${coatPath}" fill="url(#${id('coatg')})" ${S}/>
    <g clip-path="url(#${id('coatclip')})">
      <path d="M 334 300 L 470 300 L 470 840 L 318 840 C 314 720, 322 610, 334 556 C 346 500, 352 420, 334 300 Z" fill="${C.coatShade}"/>
      <path d="M 334 300 L 470 300 L 470 840 L 318 840 C 314 720, 322 610, 334 556 C 346 500, 352 420, 334 300 Z" fill="url(#${id('ht')})" opacity=".55"/>
      <path d="M 150 700 L 450 700 L 450 840 L 150 840 Z" fill="${C.coatDeep}" opacity=".35"/>
      <path d="M 244 600 C 240 680, 236 744, 230 816 M 362 600 C 368 680, 374 744, 380 816 M 206 470 C 230 500, 250 520, 262 548" fill="none" stroke="${C.coatDeep}" stroke-width="5" stroke-linecap="round" opacity=".8"/>
      <path d="M 304 592 C 302 680, 298 760, 296 820" fill="none" stroke="${C.ink}" stroke-width="4"/>
      <path d="M 309 594 C 307 680, 304 760, 302 820" fill="none" stroke="${C.coatHi}" stroke-width="3" opacity=".6"/>
    </g>
    <path d="M 168 362 C 156 392, 160 430, 174 462 C 186 494, 198 526, 205 556 C 198 630, 189 720, 181 806" fill="none" stroke="${C.warm}" stroke-width="4" stroke-linecap="round" opacity=".9"/>
    <path d="M 433 362 C 444 392, 441 430, 427 462 C 415 494, 402 526, 395 556 C 402 630, 411 720, 419 806" fill="none" stroke="${C.cool}" stroke-width="3.5" stroke-linecap="round" opacity=".85"/>
    <!-- Taschen, Gürtel -->
    <path d="M 210 640 C 230 644, 250 646, 268 644 L 266 664 C 248 666, 228 664, 210 660 Z" fill="${C.coatShade}" ${S3}/>
    <path d="M 334 644 C 352 646, 372 644, 392 640 L 392 660 C 374 664, 354 666, 336 664 Z" fill="${C.coatDeep}" ${S3}/>
    <path d="M 199 548 C 260 563, 340 563, 401 548 L 403 581 C 340 596, 260 596, 197 581 Z" fill="${C.coatShade}" ${S}/>
    <path d="M 203 556 C 262 570, 338 570, 398 556" fill="none" stroke="${C.coatHi}" stroke-width="2.5" opacity=".6"/>
    <rect x="286" y="552" width="32" height="38" rx="5" fill="none" stroke="${C.ink}" stroke-width="9"/>
    <rect x="286" y="552" width="32" height="38" rx="5" fill="none" stroke="${C.brass}" stroke-width="5"/>
    <path d="M 290 571 L 314 571" stroke="${C.brassShade}" stroke-width="4" stroke-linecap="round"/>
    <path d="M 318 576 L 344 604 L 332 612 L 308 584 Z" fill="${C.coatShade}" ${S3}/>
    <!-- Hemd, Krawatte -->
    <path d="M 266 326 L 300 438 L 334 326 Z" fill="${C.shirt}" ${S3}/>
    <path d="M 300 330 L 334 326 L 300 438 Z" fill="${C.shirtShade}" opacity=".7"/>
    <path d="M 290 332 L 311 332 L 307 349 L 294 349 Z" fill="${C.tie}" ${S3}/>
    <path d="M 294 349 L 307 349 L 314 420 L 301 438 L 287 420 Z" fill="${C.tie}" ${S3}/>
    <path d="M 302 350 L 307 349 L 314 420 L 301 438 Z" fill="${C.tieShade}"/>
    <!-- Revers -->
    <path d="M 266 328 L 300 442 L 284 448 L 248 372 L 228 362 L 242 336 Z" fill="${C.coatHi}" ${S}/>
    <path d="M 334 328 L 300 442 L 318 448 L 354 372 L 374 362 L 360 336 Z" fill="${C.coatShade}" ${S}/>
    <path d="M 250 344 L 286 432" stroke="${C.warm}" stroke-width="3" stroke-linecap="round" opacity=".55"/>
    <!-- Knöpfe -->
    <g fill="${C.brass}" ${S3}>
      <circle cx="268" cy="474" r="7"/><circle cx="332" cy="474" r="7"/><circle cx="270" cy="522" r="7"/><circle cx="330" cy="522" r="7"/>
    </g>
    <!-- Hals -->
    <path d="M 280 288 C 284 304, 284 320, 282 336 L 334 336 C 330 318, 330 300, 338 282 Z" fill="${C.skin}" ${S}/>
    <path d="M 280 292 C 298 306, 322 302, 338 284 L 334 316 C 316 322, 296 320, 282 312 Z" fill="${C.skinShade}"/>
    <!-- Kragen (hochgestellt) -->
    <path d="M 264 334 L 244 280 C 258 274, 274 282, 288 302 L 292 334 Z" fill="${C.coatHi}" ${S}/>
    <path d="M 336 334 L 362 276 C 348 270, 330 278, 314 298 L 308 334 Z" fill="${C.coatShade}" ${S}/>

    <!-- Kopf -->
    <g id="${id('head')}">
      <path d="M 344 156 L 382 162 C 390 190, 388 220, 376 238 L 362 214 L 356 176 Z" fill="${C.hair}" ${S}/>
      <path d="${facePath}" fill="${C.skin}" ${S}/>
      <g clip-path="url(#${id('faceclip')})">
        <path d="M 334 150 L 380 150 L 380 320 L 300 320 C 330 296, 346 266, 344 230 C 343 200, 338 172, 334 150 Z" fill="${C.skinShade}"/>
        <path d="M 222 166 C 270 186, 330 190, 372 176 L 372 198 C 330 210, 270 208, 222 192 Z" fill="${C.skinShade}" opacity=".6"/>
        <path d="M 238 232 C 236 250, 242 266, 250 276" fill="none" stroke="${C.skinHi}" stroke-width="5" stroke-linecap="round" opacity=".8"/>
        <ellipse cx="258" cy="246" rx="11" ry="6" fill="${C.blush}" opacity=".35"/>
        <ellipse cx="330" cy="246" rx="12" ry="6" fill="${C.blush}" opacity=".3"/>
      </g>
      <path d="M 233 214 C 228 232, 231 252, 240 270" fill="none" stroke="${C.warm}" stroke-width="3.5" stroke-linecap="round" opacity=".85"/>
      <!-- Ohr -->
      <path d="M 358 206 C 376 198, 388 214, 382 234 C 378 250, 366 256, 356 250 Z" fill="${C.skin}" ${S}/>
      <path d="M 364 214 C 374 212, 378 224, 372 236" fill="none" stroke="${C.skinShade}" stroke-width="4" stroke-linecap="round"/>
      <path d="M 374 214 C 380 220, 381 228, 378 238" fill="none" stroke="${C.cool}" stroke-width="3" stroke-linecap="round" opacity=".8"/>
      <!-- Haare unter der Krempe -->
      <path d="M 236 164 C 244 186, 256 194, 266 184 C 270 198, 284 200, 294 188 C 298 198, 310 200, 318 190 C 324 198, 336 196, 342 184 L 346 164 Z" fill="${C.hair}" ${S}/>
      <path d="M 262 176 C 266 182, 270 184, 274 182 M 300 178 C 304 184, 308 186, 312 184" fill="none" stroke="${C.hairHi}" stroke-width="3" stroke-linecap="round"/>
      <!-- Augen -->
      <g id="${id('eyes')}">
        <path d="M 297 218 C 304 204, 330 202, 340 215 C 332 227, 306 230, 297 218 Z" fill="${C.eyeWhite}"/>
        <g clip-path="url(#${id('eyeN')})">
          <g id="${id('irisN')}">
            <circle cx="318" cy="216" r="9.5" fill="${C.eyeIris}"/><circle cx="318" cy="216" r="5" fill="${C.ink}"/>
            <circle cx="321.5" cy="212.5" r="2.6" fill="#fff"/>
          </g>
          <rect id="${id('lidN')}" x="290" y="198" width="56" height="0" fill="${C.skin}"/>
        </g>
        <path id="${id('lashN')}" d="M 295 217 C 303 203, 330 200, 343 213 L 348 210" fill="none" stroke="${C.ink}" stroke-width="5" stroke-linecap="round"/>
        <path d="M 246 220 C 251 209, 268 208, 274 218 C 268 227, 252 228, 246 220 Z" fill="${C.eyeWhite}"/>
        <g clip-path="url(#${id('eyeF')})">
          <g id="${id('irisF')}">
            <circle cx="261" cy="218" r="7.5" fill="${C.eyeIris}"/><circle cx="261" cy="218" r="4" fill="${C.ink}"/>
            <circle cx="263.5" cy="215.5" r="2" fill="#fff"/>
          </g>
          <rect id="${id('lidF')}" x="240" y="202" width="40" height="0" fill="${C.skin}"/>
        </g>
        <path id="${id('lashF')}" d="M 244 220 C 250 207, 268 205, 276 216" fill="none" stroke="${C.ink}" stroke-width="4.5" stroke-linecap="round"/>
      </g>
      <path d="M 302 206 C 312 199, 328 198, 338 205" fill="none" stroke="${C.skinShade}" stroke-width="2.5" stroke-linecap="round"/>
      <!-- Brauen -->
      <path id="${id('browN')}" d="M 296 196 C 308 186, 328 184, 344 192" fill="none" stroke="${C.hair}" stroke-width="8" stroke-linecap="round"/>
      <path id="${id('browF')}" d="M 244 200 C 252 192, 264 191, 274 195" fill="none" stroke="${C.hair}" stroke-width="7" stroke-linecap="round"/>
      <!-- Nase -->
      <path d="M 284 212 C 280 228, 272 240, 266 247 C 272 253, 282 255, 290 250" fill="${C.skin}" ${S3}/>
      <path d="M 284 214 C 288 228, 292 240, 290 250 C 286 252, 282 252, 280 250 Z" fill="${C.skinShade}" opacity=".6"/>
      <!-- Mund -->
      <g id="${id('mouth')}">
        <path id="${id('mouthFill')}" d="" fill="#3b1218" ${S3}/>
        <path id="${id('teeth')}" d="" fill="#fff"/>
        <path id="${id('mouthLine')}" d="" fill="none" stroke="${C.ink}" stroke-width="4.5" stroke-linecap="round"/>
        <path id="${id('dimple')}" d="M 318 263 L 324 258" fill="none" stroke="${C.ink}" stroke-width="3.5" stroke-linecap="round"/>
      </g>
      <path d="M 276 300 C 286 304, 298 304, 308 300" fill="none" stroke="${C.skinShade}" stroke-width="4" stroke-linecap="round" opacity=".8"/>
      <!-- Hut -->
      <path d="${crown}" fill="${C.hat}" ${S}/>
      <g clip-path="url(#${id('crownclip')})">
        <path d="M 330 40 C 360 60, 384 100, 384 160 L 420 160 L 420 40 Z" fill="${C.hatShade}"/>
        <path d="M 330 40 C 360 60, 384 100, 384 160 L 420 160 L 420 40 Z" fill="url(#${id('ht')})" opacity=".5"/>
        <path d="M 246 120 C 244 98, 250 80, 262 70" fill="none" stroke="${C.hatHi}" stroke-width="6" stroke-linecap="round"/>
      </g>
      <path d="M 262 72 C 282 90, 318 88, 344 70" fill="none" stroke="${C.ink}" stroke-width="3.5" stroke-linecap="round"/>
      <path d="M 266 80 C 286 94, 314 93, 338 79" fill="none" stroke="${C.hatHi}" stroke-width="2.5" stroke-linecap="round" opacity=".7"/>
      <path d="M 236 128 C 280 137, 330 137, 375 126 L 376 152 C 330 162, 280 162, 236 154 Z" fill="${C.band}" ${S}/>
      <path d="M 240 134 C 280 142, 324 142, 352 136" fill="none" stroke="${C.bandHi}" stroke-width="3" stroke-linecap="round" opacity=".9"/>
      <path d="${brim}" fill="${C.hat}" ${S}/>
      <path d="M 176 170 C 210 180, 270 184, 320 182 C 360 180, 404 172, 428 156 C 432 166, 414 176, 384 181 C 340 188, 262 190, 220 185 C 192 181, 170 176, 176 170 Z" fill="${C.hatShade}"/>
      <path d="M 180 158 C 200 146, 250 146, 290 147" fill="none" stroke="${C.warm}" stroke-width="3.5" stroke-linecap="round" opacity=".9"/>
      <path d="M 360 72 C 368 92, 371 116, 370 146" fill="none" stroke="${C.cool}" stroke-width="3" stroke-linecap="round" opacity=".8"/>
    </g>

    <!-- naher Arm (rechts im Bild) mit Lupe -->
    <g id="${id('nearArm')}" transform="translate(414,362)">${arm('N', true)}</g>
  </g>
</svg>`;
  }

  // Grund-Pose
  const BASE = {
    x: 0, y: 0, scale: 1, rot: 0, // ganze Figur
    headRot: 0, headX: 0, headY: 0,
    lookX: 0, lookY: 0, blink: 0, brow: 0, browTilt: 0,
    mouth: 'smirk', talk: 0, talkPhase: 0,
    farSh: 12, farEl: -10, farHand: 'fist',
    nearSh: -14, nearEl: 18, nearHand: 'fist', mag: true,
    breathe: 0,
  };

  function pose(svg, p, o) {
    const q = Object.assign({}, BASE, o);
    const $ = (n) => svg.querySelector('#' + p + '-' + n);
    const b = Math.sin(q.breathe) * 2.5;
    $('root').setAttribute('transform', `translate(${q.x},${q.y + b * 0.3}) rotate(${q.rot},300,980) translate(300,980) scale(${q.scale}) translate(-300,-980)`);
    $('head').setAttribute('transform', `translate(${q.headX},${q.headY + b * 0.4}) rotate(${q.headRot},305,320)`);
    // Arme
    $('farArm').setAttribute('transform', `translate(186,${362 + b * 0.3}) rotate(${q.farSh})`);
    $('foreF').setAttribute('transform', `translate(0,138) rotate(${q.farEl})`);
    $('nearArm').setAttribute('transform', `translate(414,${362 + b * 0.3}) rotate(${q.nearSh})`);
    $('foreN').setAttribute('transform', `translate(0,138) rotate(${q.nearEl})`);
    for (const s of ['F', 'N']) {
      const h = s === 'F' ? q.farHand : q.nearHand;
      $('hand' + s + '-fist').style.display = h === 'point' ? 'none' : '';
      $('hand' + s + '-point').style.display = h === 'point' ? '' : 'none';
    }
    $('mag').style.display = q.mag ? '' : 'none';
    // Augen
    const lx = Math.max(-1, Math.min(1, q.lookX)), ly = Math.max(-1, Math.min(1, q.lookY));
    $('irisN').setAttribute('transform', `translate(${lx * 9},${ly * 4})`);
    $('irisF').setAttribute('transform', `translate(${lx * 7},${ly * 3})`);
    const bl = Math.max(0, Math.min(1, q.blink));
    $('lidN').setAttribute('height', String(32 * bl));
    $('lidF').setAttribute('height', String(28 * bl));
    $('lashN').setAttribute('transform', `translate(0,${bl * 13})`);
    $('lashF').setAttribute('transform', `translate(0,${bl * 10})`);
    // Brauen: brow > 0 hoch (überrascht), < 0 runter (skeptisch); browTilt hebt die nahe Braue einseitig
    $('browN').setAttribute('transform', `translate(0,${-q.brow * 7 - q.browTilt * 6}) rotate(${-q.browTilt * 6},320,190)`);
    $('browF').setAttribute('transform', `translate(0,${-q.brow * 6 + q.browTilt * 3}) rotate(${q.browTilt * 4},258,196)`);
    // Mund: beim Sprechen Form nach Lautstärke
    let m = q.mouth;
    if (q.talk > 0.08) {
      const cyc = ['e', 'a', 'o', 'a', 'e'][Math.floor(q.talkPhase) % 5];
      m = q.talk < 0.3 ? 'e' : q.talk < 0.6 ? (cyc === 'o' ? 'o' : 'e') : cyc;
    }
    const sh = MOUTH[m] || MOUTH.smirk;
    $('mouthFill').setAttribute('d', sh.fill);
    $('mouthLine').setAttribute('d', sh.line);
    $('teeth').setAttribute('d', m === 'a' || m === 'smile' ? 'M 272 266 C 286 265, 302 262, 314 258 L 312 266 C 300 269, 286 271, 273 271 Z' : m === 'e' ? 'M 272 267 C 286 268, 302 266, 315 261 L 313 266 C 300 270, 286 271, 273 271 Z' : '');
    $('mouthFill').style.display = sh.fill ? '' : 'none';
    $('dimple').style.display = m === 'smirk' || m === 'smile' ? '' : 'none';
  }

  window.Detective = { create, pose, colors: C };
})();
