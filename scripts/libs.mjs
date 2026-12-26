// Fremde Programmteile, die deinehandschrift.com selbst ausliefert statt von cdn.jsdelivr.net: pdf.js (PDF lesen) und
// Tesseract (Texterkennung). Feste Versionen mit Prüfsumme, wie die Modelle in js/local-ocr.js.
//   node scripts/fetch-models.mjs   lädt sie nach lib/ (nicht im Repository)
//   scripts/build-worker.mjs        legt sie als statische Dateien unter /lib/… ab
// Fehlen sie (GitHub Pages, lokal ohne Download), lädt die App dieselben Dateien von jsDelivr (js/pdfimport.js, js/ocr.js).
// file = Name unter /lib/ (Version im Ordner, deshalb dauerhaft zwischenspeicherbar), npm = Paket@Version/Datei bei jsDelivr.
// Neue Version: hier, in js/pdfimport.js und js/ocr.js ändern.
export const LIB_CDN = 'https://cdn.jsdelivr.net/npm/';

export const LIBS = [
  { file: 'pdfjs-3.11.174/pdf.min.js', npm: 'pdfjs-dist@3.11.174/build/pdf.min.js', bytes: 320004, sha256: '5b5799e6f8c680663207ac5b42ee14eed2a406fa7af48f50c154f0c0b1566946' },
  { file: 'pdfjs-3.11.174/pdf.worker.min.js', npm: 'pdfjs-dist@3.11.174/build/pdf.worker.min.js', bytes: 1087212, sha256: 'feabdf309770ed24bba31a5467836cdc8cf639c705af27d52b585b041bb8527b' },
  { file: 'tesseract-5.1.1/tesseract.min.js', npm: 'tesseract.js@5.1.1/dist/tesseract.min.js', bytes: 66695, sha256: 'a8e29918d098b2b06e1012bdaeffb4aec0445c5d5654709023e0bd1f442a80e8' },
  { file: 'tesseract-5.1.1/worker.min.js', npm: 'tesseract.js@5.1.1/dist/worker.min.js', bytes: 123724, sha256: 'aca1229639fc9907d86f96e825955a2b7c5716d17f3bc3acd71f9c7ab66181fc' },
  // Der Kern: mit SIMD (alle neueren Geräte) und ohne (iOS bis 16.3)
  { file: 'tesseract-5.1.1/core/tesseract-core-simd-lstm.wasm.js', npm: 'tesseract.js-core@5.1.0/tesseract-core-simd-lstm.wasm.js', bytes: 3938656, sha256: '18797eef96bab787636c40b53efaa445cf5ca1c97abd735c4fd8dc3d03652959' },
  { file: 'tesseract-5.1.1/core/tesseract-core-lstm.wasm.js', npm: 'tesseract.js-core@5.1.0/tesseract-core-lstm.wasm.js', bytes: 3938276, sha256: '50ec33088c93e69135b09917072c1b2c8cb77eb256946f16723cf6a83c7f8e49' },
  { file: 'tesseract-5.1.1/deu.traineddata.gz', npm: '@tesseract.js-data/deu@1.0.0/4.0.0_best_int/deu.traineddata.gz', bytes: 1333102, sha256: '306c4280d0cbed46fbff727486bd43b92730181bae80f56941a091f363bdf28b' },
];

export const LIB_LICENSES = `Fremde Programmteile in diesem Ordner (unverändert aus der npm-Registry)

pdfjs-dist 3.11.174 – Copyright Mozilla Foundation – Apache License 2.0 – https://github.com/mozilla/pdf.js/blob/master/LICENSE
tesseract.js 5.1.1, tesseract.js-core 5.1.0 – Apache License 2.0 – https://github.com/naptha/tesseract.js/blob/master/LICENSE.md
@tesseract.js-data/deu 1.0.0 (Sprachdaten von Tesseract) – Apache License 2.0 – https://github.com/tesseract-ocr/tessdata_best/blob/main/LICENSE
`;
