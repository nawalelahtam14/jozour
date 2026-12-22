// Generates the local SVG artwork set for Jozour (no external image hosts needed).
// Run: node scripts/gen-art.mjs
import fs from 'node:fs';
import path from 'node:path';

const OUT = path.join(process.cwd(), 'client', 'public', 'images');
fs.mkdirSync(OUT, { recursive: true });

const P = { green: '#174D2A', green2: '#477B42', beige: '#F7EBDD', white: '#FFFFFF', gold: '#C69A45', brown: '#8A6243' };

const leaf = (x, y, rot, s = 1, fill = P.green2) =>
  `<path transform="translate(${x} ${y}) rotate(${rot}) scale(${s})" d="M0 0 C 18 -26 48 -28 62 0 C 42 24 16 24 0 0 Z" fill="${fill}"/>`;

const motifs = {
  spice: () => `
    <ellipse cx="0" cy="118" rx="150" ry="22" fill="#000" opacity=".12"/>
    <path d="M-128 30 C -118 104 118 104 128 30 Z" fill="${P.brown}"/>
    <ellipse cx="0" cy="30" rx="130" ry="28" fill="#A97C57"/>
    <ellipse cx="0" cy="24" rx="112" ry="22" fill="#5B3A22"/>
    <circle cx="-58" cy="12" r="30" fill="#B7412F"/><circle cx="-18" cy="-2" r="34" fill="${P.gold}"/>
    <circle cx="34" cy="8" r="31" fill="#C97B2A"/><circle cx="70" cy="16" r="24" fill="#E0B458"/>
    <circle cx="8" cy="20" r="22" fill="#8E3B27"/><circle cx="-84" cy="22" r="20" fill="#D9A441"/>
    <path d="M-30 -34 L 66 -92" stroke="#7A4A22" stroke-width="13" stroke-linecap="round"/>
    <path d="M-18 -22 L 78 -80" stroke="#9C5E2C" stroke-width="13" stroke-linecap="round"/>
    <g transform="translate(58 -78) rotate(18)"><path d="M0 0 L 26 -14 L 14 12 Z" fill="#5A3418"/><path d="M0 0 L -26 -10 L -8 16 Z" fill="#6B3F1E"/></g>
    <path d="M-6 -30 C -10 -10 8 2 14 18" stroke="#3E2A17" stroke-width="6" stroke-linecap="round"/>
    ${leaf(-122, 58, -32, 0.65, P.green2)}`,

  herbs: () => `
    <ellipse cx="0" cy="126" rx="120" ry="18" fill="#000" opacity=".12"/>
    <g stroke="${P.green}" stroke-width="7" fill="none" stroke-linecap="round">
      <path d="M0 110 C -10 50 -30 -10 -46 -80"/><path d="M8 110 C 18 50 40 -20 52 -90"/>
      <path d="M-4 110 C 4 60 16 10 14 -60"/>
    </g>
    ${[-70, -40, -10, 20, 50].map((y, i) => leaf(-34 - i * 2, y, -122, 0.62)).join('')}
    ${[-74, -46, -16, 16, 46].map((y, i) => leaf(34 + i * 3, y, 60, 0.6)).join('')}
    ${[-60, -26, 8].map((y) => leaf(12, y, 6, 0.5, '#5C8F52')).join('')}
    <path d="M-34 62 C 0 46 44 48 70 60 L 66 92 C 36 80 0 80 -30 94 Z" fill="${P.gold}"/>
    <path d="M-28 78 C 4 66 34 66 62 76" stroke="${P.brown}" stroke-width="5" fill="none" opacity=".7"/>`,

  oil: () => `
    <ellipse cx="0" cy="140" rx="110" ry="18" fill="#000" opacity=".12"/>
    <rect x="-70" y="-30" width="140" height="166" rx="34" fill="#E9D9A6" stroke="${P.gold}" stroke-width="5"/>
    <rect x="-70" y="-30" width="46" height="166" rx="24" fill="#F6EFCB" opacity=".75"/>
    <path d="M-30 -30 L -30 -92 L 30 -92 L 30 -30 Z" fill="#E9D9A6" stroke="${P.gold}" stroke-width="5"/>
    <rect x="-38" y="-118" width="76" height="28" rx="9" fill="${P.green}"/>
    <rect x="-56" y="20" width="112" height="86" rx="12" fill="${P.beige}"/>
    <circle cx="0" cy="60" r="24" fill="${P.green2}" opacity=".85"/>
    ${leaf(-4, 54, -138, 0.42, P.white)}
    <circle cx="14" cy="72" r="9" fill="${P.green}"/>
    ${leaf(96, -70, -35, 0.8)}
    ${leaf(-96, -96, 200, 0.72)}
    ${leaf(118, -24, 92, 0.6, '#7FA36A')}`,

  olive: () => `
    <ellipse cx="0" cy="126" rx="140" ry="18" fill="#000" opacity=".12"/>
    <path d="M-140 90 C -70 -20 40 30 132 -84" stroke="${P.brown}" stroke-width="9" fill="none" stroke-linecap="round"/>
    ${leaf(-84, 16, -70, 0.8)} ${leaf(-20, 10, 28, 0.75, '#6B9455')} ${leaf(56, -20, -44, 0.8)} ${leaf(104, -62, -2, 0.68)}
    ${leaf(-60, 42, 140, 0.6, '#7FA36A')} ${leaf(28, -6, 116, 0.6)}
    <ellipse cx="-24" cy="70" rx="26" ry="32" fill="#3E5B2A"/><ellipse cx="-30" cy="60" rx="7" ry="10" fill="#7C9A5B" opacity=".7"/>
    <ellipse cx="44" cy="52" rx="24" ry="30" fill="#6B4530"/><ellipse cx="38" cy="42" rx="6" ry="9" fill="#A98263" opacity=".7"/>
    <ellipse cx="96" cy="-34" rx="22" ry="27" fill="#3E5B2A"/><ellipse cx="90" cy="-43" rx="6" ry="9" fill="#7C9A5B" opacity=".7"/>`,

  honey: () => `
    <ellipse cx="0" cy="134" rx="120" ry="18" fill="#000" opacity=".12"/>
    <rect x="-78" y="-26" width="156" height="160" rx="34" fill="#E7A93A"/>
    <rect x="-78" y="-26" width="50" height="160" rx="26" fill="#F4C866" opacity=".75"/>
    <rect x="-88" y="-48" width="176" height="34" rx="14" fill="${P.brown}"/>
    <rect x="-62" y="24" width="124" height="70" rx="10" fill="${P.beige}" opacity=".92"/>
    <path d="M-34 60 l 16 -24 l 32 0 l 16 24 l -16 24 l -32 0 Z" fill="${P.gold}"/>
    <path d="M96 -64 L 30 -10" stroke="${P.brown}" stroke-width="11" stroke-linecap="round"/>
    <ellipse cx="34" cy="-4" rx="18" ry="22" fill="${P.brown}" transform="rotate(-24 34 -4)"/>
    <path d="M-108 46 C -96 70 -84 86 -70 100" stroke="#E7A93A" stroke-width="8" stroke-linecap="round" fill="none"/>`,

  soap: () => `
    <ellipse cx="0" cy="126" rx="140" ry="20" fill="#000" opacity=".12"/>
    <rect x="-116" y="34" width="232" height="74" rx="24" fill="#EADFC8" stroke="${P.gold}" stroke-width="4"/>
    <rect x="-92" y="-40" width="184" height="74" rx="24" fill="#F6EEDC" stroke="${P.gold}" stroke-width="4"/>
    <rect x="-52" y="-10" width="104" height="14" rx="7" fill="${P.green2}" opacity=".8"/>
    ${leaf(72, 18, -34, 0.66)} ${leaf(90, 14, 40, 0.5, '#7FA36A')}
    <circle cx="82" cy="72" r="9" fill="#fff" opacity=".85"/><circle cx="104" cy="56" r="6" fill="#fff" opacity=".8"/>
    <circle cx="112" cy="82" r="4" fill="#fff" opacity=".8"/><circle cx="-92" cy="76" r="5" fill="#fff" opacity=".7"/>`,

  embroidery: () => `
    <rect x="-150" y="-150" width="300" height="300" rx="24" fill="${P.beige}" stroke="${P.brown}" stroke-width="10"/>
    <rect x="-128" y="-128" width="256" height="256" rx="12" fill="none" stroke="${P.green}" stroke-width="5" stroke-dasharray="14 10"/>
    ${[-96, -48, 0, 48, 96].map((y, r) =>
      [-96, -48, 0, 48, 96].map((x, c) => {
        const colors = [P.green, P.gold, '#B7412F', P.green2, P.brown];
        const col = colors[(r + c) % colors.length];
        return `<path transform="translate(${x} ${y})" d="M0 -22 L 22 0 L 0 22 L -22 0 Z" fill="${col}"/><path transform="translate(${x} ${y})" d="M0 -8 L 8 0 L 0 8 L -8 0 Z" fill="${P.beige}" opacity=".85"/>`;
      }).join('')).join('')}`,

  dress: () => `
    <ellipse cx="0" cy="146" rx="120" ry="18" fill="#000" opacity=".12"/>
    <path d="M-34 -120 L 34 -120 L 44 -74 L 116 132 C 40 150 -40 150 -116 132 L -44 -74 Z" fill="${P.green}"/>
    <path d="M-32 -116 L 0 -78 L 32 -116" stroke="${P.gold}" stroke-width="6" fill="none"/>
    <rect x="44" y="-2" width="12" height="70" rx="6" fill="${P.gold}" transform="rotate(-14 50 30)"/>
    ${[0, 1, 2].map((i) => `<path transform="translate(0 ${70 + i * 22})" d="M-78 0 L -52 -14 L -26 0 L 0 -14 L 26 0 L 52 -14 L 78 0" stroke="${P.gold}" stroke-width="6" fill="none" stroke-linecap="round"/>`).join('')}
    ${[-84, -56, -28, 0, 28, 56, 84].map((x) => `<path transform="translate(${x} 138)" d="M0 0 L 8 14 L -8 14 Z" fill="${P.gold}"/>`).join('')}`,

  bag: () => `
    <ellipse cx="0" cy="128" rx="130" ry="18" fill="#000" opacity=".12"/>
    <path d="M-96 -24 C -96 -106 96 -106 96 -24" stroke="${P.brown}" stroke-width="12" fill="none"/>
    <path d="M-118 26 L 118 26 L 96 132 L -96 132 Z" fill="${P.gold}"/>
    <rect x="-112" y="20" width="224" height="34" rx="8" fill="${P.brown}"/>
    ${[-84, -52, -20, 12, 44, 76].map((x) => `<path transform="translate(${x} 52)" d="M0 -12 L 12 0 L 0 12 L -12 0 Z" fill="${P.beige}"/>`).join('')}
    <circle cx="0" cy="36" r="10" fill="${P.green}"/>
    <path d="M112 30 C 128 60 120 92 108 108" stroke="${P.green}" stroke-width="6" fill="none"/>
    <path d="M104 108 L 112 132 L 120 108 Z" fill="${P.green}"/>`,

  cushion: () => `
    <ellipse cx="0" cy="136" rx="130" ry="18" fill="#000" opacity=".12"/>
    <rect x="-126" y="-118" width="252" height="252" rx="30" fill="${P.beige}" stroke="${P.brown}" stroke-width="8"/>
    <rect x="-108" y="-100" width="216" height="216" rx="18" fill="${P.green}"/>
    ${[-88, -56, -24, 8, 40, 72].map((y) => [-88, -56, -24, 8, 40, 72].map((x) =>
      `<path transform="translate(${x} ${y})" d="M0 -12 L 12 0 L 0 12 L -12 0 Z" fill="${(x + y) % 96 === 0 ? P.gold : P.beige}" opacity=".9"/>`).join('')).join('')}
    <path d="M0 -70 L 70 0 L 0 70 L -70 0 Z" fill="${P.gold}"/>
    <path d="M0 -38 L 38 0 L 0 38 L -38 0 Z" fill="${P.green}" opacity=".9"/>
    <circle cx="0" cy="0" r="12" fill="${P.beige}"/>
    ${[[-126, -112], [126, -112], [-126, 128], [126, 128]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="12" fill="${P.gold}"/>`).join('')}`,

  gift: () => `
    <ellipse cx="0" cy="128" rx="130" ry="18" fill="#000" opacity=".12"/>
    <rect x="-110" y="0" width="220" height="126" rx="16" fill="${P.brown}"/>
    <rect x="-126" y="-30" width="252" height="44" rx="12" fill="${P.green}"/>
    <rect x="-18" y="-30" width="36" height="156" fill="${P.gold}"/>
    <path d="M0 -32 C -46 -92 -96 -70 -68 -32 Z" fill="${P.gold}"/>
    <path d="M0 -32 C 46 -92 96 -70 68 -32 Z" fill="${P.gold}"/>
    <circle cx="0" cy="-34" r="16" fill="#DDB265"/>
    <rect x="42" y="46" width="78" height="46" rx="8" fill="${P.beige}"/>
    ${leaf(44, 66, -20, 0.34, P.green2)}
    <path d="M-74 56 L 34 34 L 38 54 L -70 76 Z" fill="${P.green2}" opacity=".7"/>`,

  fish: () => `
    <ellipse cx="0" cy="120" rx="150" ry="20" fill="#000" opacity=".12"/>
    <g stroke="#CFE3EE" stroke-width="7" fill="none" opacity=".55" stroke-linecap="round">
      <path d="M-170 86 C -140 66 -110 106 -80 86"/><path d="M-90 104 C -60 84 -30 124 0 104"/>
      <path d="M20 96 C 50 76 80 116 110 96"/><path d="M110 116 C 132 100 152 124 176 112"/>
    </g>
    <path d="M-118 0 C -78 -74 42 -78 92 -12 L 148 -60 L 132 0 L 148 60 L 92 12 C 42 78 -78 74 -118 0 Z" fill="#4E8FA8"/>
    <path d="M-118 0 C -78 -74 42 -76 92 -12 C 42 40 -70 44 -118 0 Z" fill="#6FB3C9" opacity=".9"/>
    <circle cx="-74" cy="-10" r="12" fill="${P.white}"/><circle cx="-77" cy="-10" r="6" fill="#12303E"/>
    <path d="M-34 -34 C -10 -2 -10 14 -34 40" stroke="#12303E" stroke-width="5" fill="none" opacity=".5"/>
    ${[8, 36, 64].map((x) => `<path d="M${x} -24 q 14 24 0 48" stroke="#245A6E" stroke-width="5" fill="none" opacity=".55"/>`).join('')}
    <path d="M-10 -66 C 6 -98 36 -96 46 -70 C 28 -56 8 -56 -10 -66Z" fill="#3F7F97"/>
    ${leaf(-140, -84, -18, 0.7, P.green2)}`,

  dates: () => `
    <ellipse cx="0" cy="132" rx="130" ry="18" fill="#000" opacity=".12"/>
    <path d="M-120 -120 C -40 -70 58 10 96 120" stroke="${P.brown}" stroke-width="12" fill="none" stroke-linecap="round"/>
    ${[-108, -84, -58, -32].map((x, i) => leaf(x, -108 + i * 26, -40 + i * 14, 0.74, P.green2)).join('')}
    ${[-60, -20, 20, 60].map((i) => `<ellipse cx="${-20 + i * 1}" cy="${10 + i}" rx="0" ry="0" fill="none"/>`).join('')}
    ${[[-34, -24], [8, -8], [-14, 22], [32, 26], [-46, 42], [6, 62], [-30, 78], [34, 74]].map(([x, y], i) =>
      `<ellipse cx="${x}" cy="${y}" rx="27" ry="23" fill="${i % 2 ? '#6B3B1E' : '#7F4A24'}"/><ellipse cx="${x - 6}" cy="${y - 7}" rx="9" ry="6" fill="#A57446" opacity=".65"/>`).join('')}
    <path d="M-56 -14 C -20 4 24 40 52 88" stroke="#4A2A12" stroke-width="6" fill="none" opacity=".7"/>`,
};

function art(file, { bg, bg2, motif, label }) {
  const m = motifs[motif]();
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 800" width="800" height="800" role="img" aria-label="${label}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${bg}"/><stop offset="1" stop-color="${bg2}"/>
    </linearGradient>
    <radialGradient id="glow" cx="50%" cy="42%" r="52%">
      <stop offset="0" stop-color="#FFFFFF" stop-opacity=".55"/><stop offset="1" stop-color="#FFFFFF" stop-opacity="0"/>
    </radialGradient>
    <pattern id="dots" width="26" height="26" patternUnits="userSpaceOnUse">
      <circle cx="4" cy="4" r="2.2" fill="#FFFFFF" opacity=".16"/>
    </pattern>
  </defs>
  <rect width="800" height="800" fill="url(#bg)"/>
  <rect width="800" height="800" fill="url(#dots)"/>
  <circle cx="400" cy="360" r="300" fill="url(#glow)"/>
  <circle cx="670" cy="130" r="86" fill="#FFFFFF" opacity=".12"/>
  <circle cx="120" cy="660" r="120" fill="#FFFFFF" opacity=".08"/>
  <path d="M0 690 C 180 620 360 740 560 668 C 680 626 760 660 800 640 L 800 800 L 0 800 Z" fill="#000" opacity=".1"/>
  <g transform="translate(400 388) scale(1.16)">${m}</g>
</svg>`;
  fs.writeFileSync(path.join(OUT, file), svg);
}

const BONE = [P.beige, '#EDD9C0'];
const GREEN = ['#1E6238', '#123B20'];
const WARM = ['#F1D9B4', '#E7C79B'];
const COOL = ['#DCE9EE', '#BFD6DF'];

const list = [
  // categories
  ['cat-attara', { bg: GREEN[0], bg2: GREEN[1], motif: 'spice', label: 'العطارة والأعشاب والتوابل' }],
  ['cat-olive', { bg: '#E8D7A8', bg2: '#C9A85C', motif: 'oil', label: 'زيت الزيتون والمنتجات السيناوية' }],
  ['cat-handmade', { bg: WARM[0], bg2: WARM[1], motif: 'embroidery', label: 'التطريز والمشغولات اليدوية' }],
  ['cat-seafood', { bg: COOL[0], bg2: COOL[1], motif: 'fish', label: 'الأسماك والمأكولات البحرية' }],
  // products
  ['p-mint', { bg: BONE[0], bg2: BONE[1], motif: 'herbs', label: 'نعناع مجدّف' }],
  ['p-marjoram', { bg: '#EDE4CF', bg2: '#DCCBA6', motif: 'herbs', label: 'بردقوش' }],
  ['p-anise', { bg: '#F3EAD8', bg2: '#E4D2B0', motif: 'herbs', label: 'يانسون' }],
  ['p-hibiscus', { bg: '#F6E4DE', bg2: '#E7C3B6', motif: 'herbs', label: 'كركديه' }],
  ['p-chamomile', { bg: '#F6EFDD', bg2: '#E8DBB8', motif: 'herbs', label: 'بابونج' }],
  ['p-thyme', { bg: '#E7EBD9', bg2: '#CBD4B4', motif: 'herbs', label: 'زعتر' }],
  ['p-cumin', { bg: '#F1E5CA', bg2: '#DFC48E', motif: 'spice', label: 'كمون مطحون' }],
  ['p-pepper', { bg: '#E9E2D6', bg2: '#CFC1AC', motif: 'spice', label: 'فلفل أسود' }],
  ['p-turmeric', { bg: '#F7E7C4', bg2: '#EBC87A', motif: 'spice', label: 'كركم' }],
  ['p-cinnamon', { bg: '#F2E0CC', bg2: '#DDB994', motif: 'spice', label: 'قرفة' }],
  ['p-chicken-spice', { bg: '#F3E7CC', bg2: '#E3C48D', motif: 'spice', label: 'بهارات فراخ' }],
  ['p-fish-spice', { bg: '#E4EAD9', bg2: '#C8D4B3', motif: 'spice', label: 'بهارات سمك' }],
  ['p-sesame', { bg: '#F6EEDB', bg2: '#E6D5B2', motif: 'spice', label: 'سمسم' }],
  ['p-sinai-mix', { bg: '#E8EDDD', bg2: '#C9D6B7', motif: 'herbs', label: 'خلطة الأعشاب السيناوية' }],
  ['p-olive-oil', { bg: '#EFE3B8', bg2: '#D3B464', motif: 'oil', label: 'زيت زيتون بكر ممتاز' }],
  ['p-olive-oil-cold', { bg: '#EDE6C6', bg2: '#CFC084', motif: 'oil', label: 'زيت زيتون معصور على البارد' }],
  ['p-olive-oil-gift', { bg: '#F3EBD3', bg2: '#DCC793', motif: 'oil', label: 'عبوة هدية زيت زيتون' }],
  ['p-green-olives', { bg: '#E9EBD6', bg2: '#C9D0AC', motif: 'olive', label: 'زيتون أخضر' }],
  ['p-black-olives', { bg: '#EDE3D8', bg2: '#D2BFAE', motif: 'olive', label: 'زيتون أسود' }],
  ['p-honey', { bg: '#F7E9C7', bg2: '#E7BC6A', motif: 'honey', label: 'عسل طبيعي' }],
  ['p-dates', { bg: '#EFE2CF', bg2: '#D4B692', motif: 'dates', label: 'تمور سيناوية' }],
  ['p-olive-soap', { bg: '#F2EBDD', bg2: '#DCCDB5', motif: 'soap', label: 'صابون زيت الزيتون' }],
  ['p-sinai-dress', { bg: '#F3E7D6', bg2: '#E0C5A4', motif: 'dress', label: 'فساتين سيناوية مطرزة' }],
  ['p-abaya', { bg: '#EDE2D1', bg2: '#D6C0A4', motif: 'dress', label: 'عباية مطرزة' }],
  ['p-embroidered-bag', { bg: '#F4E9D6', bg2: '#E0C69F', motif: 'bag', label: 'شنطة مطرزة' }],
  ['p-embroidered-cushion', { bg: '#F1E6D6', bg2: '#DAC2A1', motif: 'cushion', label: 'خداديات مطرزة' }],
  ['p-gift-box', { bg: '#F5EAD9', bg2: '#DFC7A4', motif: 'gift', label: 'بوكس هدايا سيناوي' }],
  ['p-souvenir', { bg: '#F2E7D8', bg2: '#DBC3A5', motif: 'gift', label: 'هدايا تذكارية' }],
  ['p-fresh-fish', { bg: '#E2ECEF', bg2: '#BED3DA', motif: 'fish', label: 'أسماك طازجة' }],
  ['p-shrimp', { bg: '#F0E6DC', bg2: '#D6C3B2', motif: 'fish', label: 'جمبري طازج' }],
  ['p-frozen-fillet', { bg: '#E6EDF0', bg2: '#C4D5DC', motif: 'fish', label: 'فيليه سمك مجمد' }],
  ['p-prepared-fish', { bg: '#ECE6DA', bg2: '#CDBFA9', motif: 'fish', label: 'سمك متبل جاهز للطهي' }],
  // banners
  ['banner-sinai', { bg: '#174D2A', bg2: '#2E6B3D', motif: 'olive', label: 'من قلب سينا لكل مصر' }],
  ['banner-olive', { bg: '#E3C784', bg2: '#C69A45', motif: 'oil', label: 'موسم زيت الزيتون' }],
  ['banner-handmade', { bg: '#EAD8BC', bg2: '#C9A77A', motif: 'embroidery', label: 'مشغولات يدوية بأيدي سيناوية' }],
  ['banner-fish', { bg: '#D7E6EC', bg2: '#9ABCC9', motif: 'fish', label: 'طازج من البحر' }],
];

for (const [file, opts] of list) art(`${file}.svg`, opts);
console.log(`generated ${list.length} svg artworks in ${OUT}`);
