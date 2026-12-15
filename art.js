/* Gym Log — minimal black line drawings on white (inline SVG).
   The mascot is Buddy, a chunky line-drawn gym cat. window.ART.name(size) → SVG string. */
(function () {
  // black line art + white, with pops of pink and yellow
  // monochrome: ink, white, two greys
  const INK = '#111111', BL = 'none', L = '#111111', LD = '#111111', P = '#d4d4d4', PD = '#9a9a9a', M = '#e8e8e8', MD = '#9a9a9a', Y = '#ededed', YD = '#9a9a9a', OUT = '#111111';
  const CR = '#ffffff', FUR = '#ffffff', FUR2 = '#111111';
  /** Fuzzy outline: a squarish blob with little scalloped tufts all round. */
  const fur = (cx, cy, rx, ryT, ryB, n, bump) => {
    const e = (v) => Math.sign(v) * Math.pow(Math.abs(v), 0.78);
    const pts = Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2 - Math.PI / 2, c = Math.cos(a), sn = Math.sin(a); return [cx + rx * e(c), cy + (sn < 0 ? ryT : ryB) * e(sn)]; });
    let d = `M${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
    pts.forEach((a0, i) => {
      const a1 = pts[(i + 1) % n], mx = (a0[0] + a1[0]) / 2, my = (a0[1] + a1[1]) / 2, l = Math.hypot(mx - cx, my - cy) || 1;
      const b = bump * (0.35 + ((i * 7) % 5) / 3.2);
      d += ` Q${(mx + ((mx - cx) / l) * b).toFixed(1)} ${(my + ((my - cy) / l) * b).toFixed(1)} ${a1[0].toFixed(1)} ${a1[1].toFixed(1)}`;
    });
    return `${d} Z`;
  };
  /** Short fur hatch strokes scattered over a body (deterministic), skipping the face. */
  const hatch = (cx, cy, rx, ry, n, len, skip) => {
    let out = '';
    for (let i = 0; i < n; i++) {
      const a = i * 2.39996, r = Math.sqrt((i + 0.5) / n) * 0.86;
      const x = cx + Math.cos(a) * rx * r, y = cy + Math.sin(a) * ry * r;
      if (skip && skip(x, y)) continue;
      const t = ((i * 13) % 7 - 3) * 0.12;
      out += `M${x.toFixed(1)} ${y.toFixed(1)} l${(len * t).toFixed(1)} ${len.toFixed(1)} `;
    }
    return out;
  };
  const face = (x, y, k = 1, mood = 'smile') => {
    const e = 1.3 * k, dx = 4.2 * k; y -= 9 * k;
    const eyes = mood === 'sleep'
      ? `<path d="M${x - dx - 2.2 * k} ${y} q${2.2 * k} ${1.8 * k} ${4.4 * k} 0 M${x + dx - 2.2 * k} ${y} q${2.2 * k} ${1.8 * k} ${4.4 * k} 0" stroke="${INK}" stroke-width="${1.6 * k}" fill="none" stroke-linecap="round"/>`
      : `<circle cx="${x - dx}" cy="${y}" r="${e}" fill="${INK}"/><circle cx="${x + dx}" cy="${y}" r="${e}" fill="${INK}"/><circle cx="${x - dx + 0.8 * k}" cy="${y - 0.9 * k}" r="${0.8 * k}" fill="${CR}"/><circle cx="${x + dx + 0.8 * k}" cy="${y - 0.9 * k}" r="${0.8 * k}" fill="${CR}"/>`;
    const mouth = mood === 'open'
      ? `<ellipse cx="${x}" cy="${y + 4.6 * k}" rx="${2.4 * k}" ry="${2 * k}" fill="${INK}"/>`
      : `<path d="M${x - 1.6 * k} ${y + 2.6 * k} q${1.6 * k} ${1.2 * k} ${3.2 * k} 0" stroke="${INK}" stroke-width="${1.1 * k}" fill="none" stroke-linecap="round"/>`;
    return `${eyes}<ellipse cx="${x - 10 * k}" cy="${y + 4 * k}" rx="${3.2 * k}" ry="${2 * k}" fill="${BL}" opacity=".85"/><ellipse cx="${x + 10 * k}" cy="${y + 4 * k}" rx="${3.2 * k}" ry="${2 * k}" fill="${BL}" opacity=".85"/>${mouth}`;
  };
  // Buddy's silhouette: a chunky pear-shaped cat, ears drawn into the outline (Buddy coordinates, 220×206 box)
  const CAT = [['M', 72, 98], ['C', 68, 78, 70, 62, 76, 44], ['L', 96, 60], ['C', 104, 57, 116, 57, 124, 60], ['L', 144, 44], ['C', 150, 62, 152, 78, 148, 98],
    ['C', 168, 112, 176, 138, 172, 160], ['C', 168, 180, 140, 186, 110, 186], ['C', 80, 186, 52, 180, 48, 160], ['C', 44, 138, 52, 112, 72, 98]];
  const catD = (cx, cy, s) => CAT.map(([c, ...n]) => c + n.map((v, i) => (i % 2 ? cy + ((v - 120) * s) / 2.5 : cx + ((v - 110) * s) / 2.5).toFixed(1)).join(' ')).join(' ') + ' Z';
  const horn = () => '';
  const blob = (cx = 32, cy = 40, s = 1) => `<path d="M${cx + 16 * s} ${cy + 18 * s} q${9 * s} ${-1 * s} ${8 * s} ${-12 * s}" stroke="${OUT}" stroke-width="2" fill="none" stroke-linecap="round"/><path d="${catD(cx, cy - 2 * s, s)}" fill="#fff" stroke="${OUT}" stroke-width="2" stroke-linejoin="round"/>`;
  const arm = (d) => `<path d="${d}" stroke="${OUT}" stroke-width="6.5" stroke-linecap="round" fill="none"/><path d="${d}" stroke="#fff" stroke-width="3" stroke-linecap="round" fill="none"/>`;
  const sparkle = (x, y, r, c = '#fff') => `<path d="M${x} ${y - r} L${x + r * 0.28} ${y - r * 0.28} L${x + r} ${y} L${x + r * 0.28} ${y + r * 0.28} L${x} ${y + r} L${x - r * 0.28} ${y + r * 0.28} L${x - r} ${y} L${x - r * 0.28} ${y - r * 0.28} Z" fill="${c}"/>`;
  const svg = (inner, size, label) => `<svg class="art" width="${size}" height="${size}" viewBox="0 0 64 64" ${label ? `role="img" aria-label="${label}"` : 'aria-hidden="true"'}>${inner}</svg>`;

  const A = {
    lift: (s = 40) => `<img class="art art-cat" src="mascot/dumbbell-curl-still.webp" width="${s}" height="${s}" alt="" draggable="false">`,
    jog: (s = 40) => `<img class="art art-cat" src="mascot/treadmill-run-still.webp" width="${s}" height="${s}" alt="" draggable="false">`,
    dance: (s = 40) => `<img class="art art-cat" src="mascot/jump-rope-still.webp" width="${s}" height="${s}" alt="" draggable="false">`,
    watch: (s = 40) => svg(`<rect x="22" y="2" width="20" height="14" rx="5" fill="${L}"/><rect x="22" y="48" width="20" height="14" rx="5" fill="${L}"/>
      <rect x="11" y="11" width="42" height="42" rx="13" fill="${INK}"/><rect x="15" y="15" width="34" height="34" rx="10" fill="${CR}"/><rect x="53" y="26" width="4" height="10" rx="2" fill="${LD}"/>${face(32, 30, 0.9)}`, s),
    calendar: (s = 40) => svg(`<rect x="6" y="10" width="52" height="48" rx="13" fill="${CR}" stroke="${OUT}" stroke-width="2"/><path d="M6 23 V22 a12 12 0 0 1 12 -12 h28 a12 12 0 0 1 12 12 v1z" fill="${L}"/>
      <rect x="18" y="4" width="5" height="12" rx="2.5" fill="${LD}"/><rect x="41" y="4" width="5" height="12" rx="2.5" fill="${LD}"/>
      <path d="M32 51 s-10 -6 -10 -12.5 a5.2 5.2 0 0 1 10 -2.2 a5.2 5.2 0 0 1 10 2.2 c0 6.5 -10 12.5 -10 12.5z" fill="${P}"/>`, s),
    scan: (s = 40) => svg(`<rect x="13" y="3" width="38" height="58" rx="11" fill="${L}"/><rect x="17" y="9" width="30" height="46" rx="7" fill="${CR}"/>
      <rect x="22" y="38" width="5" height="10" rx="2.5" fill="${P}"/><rect x="29.5" y="32" width="5" height="16" rx="2.5" fill="${M}"/><rect x="37" y="35" width="5" height="13" rx="2.5" fill="${LD}"/>${face(32, 19, 0.75)}`, s),
    medal: (kind = 'gold', s = 40) => {
      const c = { gold: ['#f9c23c', '#e0950a'], silver: ['#e6e8f0', '#a9b0c3'], bronze: ['#f5b07d', '#cf7f45'] }[kind] || ['#f9c23c', '#e0950a'];
      return svg(`<path d="M18 2 h11 l6 16 -9 4z" fill="#8b63f2"/><path d="M46 2 h-11 l-6 16 9 4z" fill="#f2557a"/>
        <circle cx="32" cy="39" r="21" fill="${c[1]}"/><circle cx="32" cy="39" r="17" fill="${c[0]}"/><path d="M32 30 l2.6 5.4 5.9 .8 -4.3 4.1 1 5.9 -5.2 -2.8 -5.2 2.8 1 -5.9 -4.3 -4.1 5.9 -.8z" fill="#fff"/>${kind === 'gold' ? sparkle(51, 22, 5) : ''}`, s, `${kind} medal`);
    },
    noMedal: (s = 40) => `<span class="art no-medal" role="img" aria-label="no medal" style="width:${s}px;height:${s}px"><img src="mascot/sleeping-still.webp" alt="" draggable="false"></span>`,
    flame: (s = 40) => svg(`<path d="M32 3 C36 14 52 20 52 38 C52 51 43 60 32 60 C21 60 12 51 12 38 C12 27 19 22 22 14 C25 22 28 24 30 24 C30 16 29 9 32 3 Z" fill="${PD}"/>
      <path d="M32 22 C36 30 45 33 45 44 C45 52 39 57 32 57 C25 57 19 52 19 44 C19 37 24 34 27 29 C29 33 30 34 32 22 Z" fill="${Y}"/>${face(32, 44, 0.75)}`, s),
    star: (s = 40) => svg(`<path d="M32 4 C34 4 35 5 36 7 L41 18 L53 19.5 C57 20 58 23 55.5 25.5 L46.5 34 L49 46 C49.8 50 47 52 43.5 50 L32 44 L20.5 50 C17 52 14.2 50 15 46 L17.5 34 L8.5 25.5 C6 23 7 20 11 19.5 L23 18 L28 7 C29 5 30 4 32 4 Z" fill="${Y}" stroke="${YD}" stroke-width="2" stroke-linejoin="round"/>${face(32, 28, 0.8)}`, s),
    target: (s = 40) => svg(`<circle cx="30" cy="34" r="25" fill="${P}"/><circle cx="30" cy="34" r="18" fill="${CR}"/><circle cx="30" cy="34" r="11" fill="${P}"/>
      <path d="M30 34 L54 10" stroke="${LD}" stroke-width="3.5" stroke-linecap="round"/><path d="M50 6 l8 0 0 8 -6 -2z" fill="${L}"/>${face(30, 32, 0.6)}`, s),
    pie: (s = 40) => svg(`<circle cx="32" cy="32" r="26" fill="#9a9a9a"/><path d="M32 32 L32 6 A26 26 0 0 1 56.7 40 Z" fill="#d4d4d4"/><path d="M32 32 L56.7 40 A26 26 0 0 1 40 56.7 Z" fill="#ededed"/>
      <circle cx="32" cy="32" r="15" fill="${CR}"/>${face(32, 30, 0.7)}`, s),
    flex: (s = 40) => `<img class="art art-cat" src="mascot/overhead-press-still.webp" width="${s}" height="${s}" alt="" draggable="false">`,
    heart: (s = 40) => svg(`<path d="M32 57 C32 57 6 42 6 23 C6 13 13 7 21 7 C26 7 30 10 32 14 C34 10 38 7 43 7 C51 7 58 13 58 23 C58 42 32 57 32 57 Z" fill="#e2e2e2"/>
      <ellipse cx="19" cy="18" rx="5" ry="3" fill="${CR}" opacity=".55" transform="rotate(-30 19 18)"/>${face(32, 28, 0.85)}`, s),
    scale: (s = 40) => svg(`<rect x="6" y="14" width="52" height="44" rx="15" fill="${L}"/><circle cx="32" cy="33" r="15" fill="${CR}"/><path d="M32 33 L39 25" stroke="${PD}" stroke-width="3" stroke-linecap="round"/>
      ${face(32, 38, 0.6)}<rect x="12" y="52" width="10" height="5" rx="2.5" fill="${LD}"/><rect x="42" y="52" width="10" height="5" rx="2.5" fill="${LD}"/>`, s),
    drop: (s = 40) => svg(`<path d="M32 4 C40 18 52 28 52 41 C52 52 43 60 32 60 C21 60 12 52 12 41 C12 28 24 18 32 4 Z" fill="${Y}"/><ellipse cx="23" cy="36" rx="3" ry="6" fill="${CR}" opacity=".6"/>${face(32, 40, 0.85)}`, s),
    sprout: (s = 40) => svg(`<path d="M32 30 C32 22 30 16 32 10" stroke="${MD}" stroke-width="3" stroke-linecap="round" fill="none"/>
      <path d="M32 16 C24 4 10 10 12 16 C18 22 28 20 32 16 Z" fill="${M}"/><path d="M32 14 C40 2 54 8 52 14 C46 20 36 18 32 14 Z" fill="${MD}"/>
      <path d="M12 30 h40 l-5 26 a6 6 0 0 1 -6 5 h-18 a6 6 0 0 1 -6 -5z" fill="${P}"/>${face(32, 42, 0.75)}`, s),
    chart: (s = 40) => svg(`<rect x="4" y="8" width="56" height="48" rx="14" fill="${CR}" stroke="${OUT}" stroke-width="2"/>
      <path d="M13 44 L24 34 L33 39 L49 20" stroke="${LD}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" fill="none"/><circle cx="49" cy="20" r="5" fill="${P}"/>${sparkle(52, 9, 5, Y)}`, s),
    tape: (s = 40) => svg(`<path d="M44 44 h16 v10 h-16z" fill="${Y}"/><path d="M48 44v4M52 44v6M56 44v4" stroke="${YD}" stroke-width="1.5"/>
      <circle cx="28" cy="34" r="24" fill="${M}"/><circle cx="28" cy="34" r="18" fill="${CR}"/>${face(28, 32, 0.8)}`, s),
    avocado: (s = 40) => svg(`<path d="M32 3 C42 3 46 14 50 24 C55 36 54 60 32 60 C10 60 9 36 14 24 C18 14 22 3 32 3 Z" fill="#111111"/>
      <path d="M32 9 C40 9 43 18 46 26 C50 36 49 55 32 55 C15 55 14 36 18 26 C21 18 24 9 32 9 Z" fill="#f2f2f2"/><circle cx="32" cy="41" r="9" fill="#9a9a9a"/>${face(32, 24, 0.75)}`, s),
    trophy: (s = 40) => svg(`<path d="M16 10 C6 10 6 26 18 28" stroke="${YD}" stroke-width="4" fill="none" stroke-linecap="round"/><path d="M48 10 C58 10 58 26 46 28" stroke="${YD}" stroke-width="4" fill="none" stroke-linecap="round"/>
      <path d="M14 6 h36 v14 c0 12 -8 20 -18 20 s-18 -8 -18 -20z" fill="${Y}"/><rect x="28" y="38" width="8" height="10" fill="${YD}"/><rect x="18" y="48" width="28" height="10" rx="4" fill="${L}"/>
      ${face(32, 19, 0.85)}${sparkle(55, 40, 5, Y)}${sparkle(8, 40, 4, Y)}`, s),
    flag: (s = 40) => svg(`<rect x="12" y="4" width="4" height="58" rx="2" fill="${INK}"/><path d="M16 7 h34 l-6 11 6 11 h-34z" fill="${P}"/>
      <path d="M16 7h8v7h-8zM32 7h8v7h-8zM24 14h8v8h-8zM40 14h6l-2 4 2 4h-6zM16 22h8v7h-8zM32 22h8v7h-8z" fill="${CR}" opacity=".9"/>`, s),
    wave: (s = 40) => `<img class="art art-cat" src="mascot/water-break-still.webp" width="${s}" height="${s}" alt="" draggable="false">`,
  };

  /* Buddy — the big mascot.
     m = muscle power (this week's lifts / goal), j = leg power (this week's jog minutes / goal); 0 … 1 … 1.25.
     Arms thicken + biceps bulge with m; legs, sneakers, headband, sweat and speed lines grow with j; gold adds a crown. */
  // Buddy: the user's own animated gym-cat loops (mascot/*.webp, transparent background). Old pose names map onto them.
  const MASCOT = { treadmill: 'treadmill-run', press: 'overhead-press', curl: 'dumbbell-curl', row: 'cable-row', jumprope: 'jump-rope',
    boxing: 'punching-bag', bench: 'bench-press', legpress: 'leg-press', water: 'water-break', nap: 'sleeping' };
  const ALIAS = { run: 'treadmill', squat: 'legpress', flex: 'curl', victory: 'boxing', wave: 'water' };
  A.POSES = Object.keys(MASCOT);
  A.buddy = ({ gold = false, size = 160, pose = 'curl' } = {}) => {
    const name = MASCOT[pose] ? pose : ALIAS[pose] || 'curl';
    return `<img class="buddy pose-${name}" data-pose="${name}" data-gold="${gold ? 1 : ''}" src="mascot/${MASCOT[name]}.webp" width="${size}" height="${size}" alt="" draggable="false">`;
  };
  /* Treasures Buddy brings home: black line art with one colour pop each; shiny ones sparkle. */
  const O = `stroke="${OUT}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"`;
  const GOLD = '#f9c23c', GOLD2 = '#e0950a', SPK = '#f7b52b';
  const ring = (n, r1, r2, cx = 32, cy = 32) => Array.from({ length: n * 2 }, (_, i) => {
    const a = (i / (n * 2)) * Math.PI * 2 - Math.PI / 2, r = i % 2 ? r2 : r1;
    return `${i ? 'L' : 'M'}${(cx + Math.cos(a) * r).toFixed(1)} ${(cy + Math.sin(a) * r).toFixed(1)}`;
  }).join(' ') + 'Z';
  const TREASURE = {
    leaf: `<path d="M12 52 C10 28 26 12 52 10 C54 36 38 52 12 52Z" fill="#f7a259" ${O}/><path d="M12 52 L40 22 M24 40 l-2 -10 M31 33 l9 1" fill="none" ${O}/>`,
    pebble: `<path d="M9 40 C9 27 23 18 36 20 C50 22 57 32 55 42 C53 51 40 55 28 53 C16 51 9 47 9 40Z" fill="#dcdcdc" ${O}/><path d="M21 31 q6 -5 13 -4" stroke="#fff" stroke-width="3.5" stroke-linecap="round" fill="none"/>`,
    feather: `<path d="M48 10 C58 24 46 44 22 47 C20 32 31 17 48 10Z" fill="#e8e8e8" ${O}/><path d="M12 56 L46 14 M30 34 l-8 -3 M36 27 l-6 -5 M30 34 l7 4 M37 26 l6 4" fill="none" ${O}/>`,
    flower: `<path d="M32 60 V36 M32 50 q-8 -2 -11 -8" fill="none" ${O}/><circle cx="32" cy="22" r="15" fill="#fff" ${O}/>
      <path d="${Array.from({ length: 12 }, (_, i) => { const a = (i / 12) * Math.PI * 2; return `M${(32 + Math.cos(a) * 7).toFixed(1)} ${(22 + Math.sin(a) * 7).toFixed(1)} L${(32 + Math.cos(a) * 13).toFixed(1)} ${(22 + Math.sin(a) * 13).toFixed(1)}`; }).join(' ')}" stroke="${OUT}" stroke-width="1.6" stroke-linecap="round"/>
      <circle cx="32" cy="22" r="5" fill="#ffd24d" ${O}/>`,
    acorn: `<path d="M20 30 C20 46 26 57 32 57 C38 57 44 46 44 30Z" fill="#f0c08a" ${O}/><path d="M15 31 C15 20 23 15 32 15 C41 15 49 20 49 31Z" fill="#b5773f" ${O}/><path d="M32 15 q2 -6 7 -8" fill="none" ${O}/><path d="M22 24 h20 M20 28 h24" stroke="#7a4c22" stroke-width="1.6"/>`,
    sock: `<path d="M23 7 H41 V33 L52 42 C57 47 53 57 46 55 L25 47 C21 45 23 40 23 36Z" fill="#fff" ${O}/><path d="M23 13 H41 M23 19 H41" stroke="#f2557a" stroke-width="3.5"/>`,
    hairtie: `<circle cx="32" cy="32" r="18" fill="none" stroke="${OUT}" stroke-width="14"/><circle cx="32" cy="32" r="18" fill="none" stroke="#a685fb" stroke-width="9"/>
      <path d="M32 14 v0 M50 32 v0 M32 50 v0 M14 32 v0 M45 19 v0 M45 45 v0 M19 45 v0 M19 19 v0" stroke="#fff" stroke-width="3" stroke-linecap="round"/>`,
    cap: `<path d="${ring(14, 24, 20)}" fill="#f2557a" ${O}/><circle cx="32" cy="32" r="14" fill="#fff" ${O}/><path d="M26 30 q6 -6 12 0" fill="none" ${O}/>`,
    sweatband: `<rect x="9" y="19" width="46" height="26" rx="13" fill="#fff" ${O}/><path d="M11 28 H53 M11 36 H53" stroke="#4b9ef5" stroke-width="3.5"/>`,
    ribbon: `<path d="M31 34 L22 56 L28 52 L32 58 L35 35Z M33 34 L42 56 L36 52 L32 58Z" fill="#f2557a" ${O}/>
      <path d="M32 30 C22 16 7 19 9 30 C11 41 24 38 32 30Z M32 30 C42 16 57 19 55 30 C53 41 40 38 32 30Z" fill="#f2557a" ${O}/><circle cx="32" cy="31" r="5" fill="#f2557a" ${O}/>`,
    bead: `<path d="M6 32 H14 M50 32 H58" fill="none" ${O}/><circle cx="32" cy="32" r="18" fill="#22a55a" ${O}/><circle cx="32" cy="32" r="5" fill="#fff" ${O}/><path d="M21 24 q4 -6 10 -7" stroke="#fff" stroke-width="3" stroke-linecap="round" fill="none"/>`,
    yarn: `<path d="M44 46 C52 52 56 56 60 52" fill="none" ${O}/><circle cx="30" cy="32" r="20" fill="#a685fb" ${O}/>
      <path d="M14 24 C24 30 32 44 30 52 M18 16 C30 22 42 36 46 46 M28 12 C38 18 48 28 50 36 M12 36 C20 38 26 46 24 52" fill="none" stroke="${OUT}" stroke-width="1.8" stroke-linecap="round"/>`,
    bell: `<path d="M32 6 v6" fill="none" ${O}/><path d="M14 44 C18 40 18 34 18 28 C18 19 24 12 32 12 C40 12 46 19 46 28 C46 34 46 40 50 44Z" fill="${SPK}" ${O}/>
      <path d="M12 44 H52" fill="none" ${O}/><circle cx="32" cy="50" r="5" fill="${SPK}" ${O}/><path d="M24 22 q3 -5 8 -6" stroke="#fff" stroke-width="3" stroke-linecap="round" fill="none"/>`,
    goldfish: `<path d="M8 32 C16 18 36 16 46 32 C36 48 16 46 8 32Z" fill="${GOLD}" ${O}/><path d="M46 32 L58 22 L56 32 L58 42Z" fill="${GOLD2}" ${O}/>
      <circle cx="18" cy="29" r="2.4" fill="${OUT}"/><path d="M26 24 q6 8 0 16 M33 24 q6 8 0 16" fill="none" stroke="${GOLD2}" stroke-width="2"/>${sparkle(14, 12, 5, SPK)}${sparkle(52, 52, 4, SPK)}`,
    crown: `<path d="M10 46 L8 20 L22 32 L32 14 L42 32 L56 20 L54 46Z" fill="${GOLD}" ${O}/><rect x="10" y="46" width="44" height="8" rx="3" fill="${GOLD2}" ${O}/>
      <circle cx="32" cy="36" r="4" fill="#f2557a" ${O}/><circle cx="20" cy="40" r="3" fill="#4b9ef5" ${O}/><circle cx="44" cy="40" r="3" fill="#22a55a" ${O}/>${sparkle(54, 10, 5, SPK)}`,
    star: `<path d="${ring(5, 24, 10, 34, 34)}" fill="${GOLD}" ${O}/><path d="M28 32 v0 M40 32 v0" stroke="${OUT}" stroke-width="3.5" stroke-linecap="round"/><path d="M30 39 q4 3 8 0" fill="none" stroke="${OUT}" stroke-width="2" stroke-linecap="round"/>
      ${sparkle(9, 10, 5, SPK)}${sparkle(14, 26, 3, SPK)}`,
  };
  A.treasure = (id, s = 40, label) => svg(TREASURE[id] || TREASURE.pebble, s, label);

  /* Buddy's emotions — a hand-drawn sitting cat (white fill, thick ink outline, like the gym loops) that acts out
     each mood with CSS animation: ecstatic cheers and hops with hearts, happy sways and swishes, okay sits and blinks,
     gloomy droops under a cloud and sighs, sad curls up and cries in the rain. Animations live in styles.css (.emo-*). */
  const W = '#ffffff', K = '#111111', PINK = '#ff9ab5', HEARTC = '#f2557a', TEAR = '#7fb2ff';
  const ol = (w = 5) => `stroke="${K}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round"`;
  const limb = (d, w = 15) => `<path d="${d}" stroke="${K}" stroke-width="${w}" stroke-linecap="round" fill="none"/><path d="${d}" stroke="${W}" stroke-width="${w - 9}" stroke-linecap="round" fill="none"/>`;
  const heartP = (x, y, s) => `M${x} ${y + 6 * s} c${-8 * s} ${-5 * s} ${-12 * s} ${-10 * s} ${-9 * s} ${-15 * s} c${2 * s} ${-3 * s} ${7 * s} ${-4 * s} ${9 * s} 0 c${2 * s} ${-4 * s} ${7 * s} ${-3 * s} ${9 * s} 0 c${3 * s} ${5 * s} ${-1 * s} ${10 * s} ${-9 * s} ${15 * s}z`;
  const star4 = (x, y, r) => `M${x} ${y - r} Q${x + r * 0.18} ${y - r * 0.18} ${x + r} ${y} Q${x + r * 0.18} ${y + r * 0.18} ${x} ${y + r} Q${x - r * 0.18} ${y + r * 0.18} ${x - r} ${y} Q${x - r * 0.18} ${y - r * 0.18} ${x} ${y - r}Z`;
  const cloud = (x, y, s, fill) => `<path d="M${x - 30 * s} ${y + 12 * s} a${12 * s} ${12 * s} 0 0 1 ${2 * s} ${-23 * s} a${17 * s} ${17 * s} 0 0 1 ${31 * s} ${-6 * s} a${13 * s} ${13 * s} 0 0 1 ${24 * s} ${8 * s} a${10.5 * s} ${10.5 * s} 0 0 1 ${3 * s} ${21 * s}z" fill="${fill}" ${ol(4)}/>`;
  const EMO = {
    // [ears, eyes, brows, mouth, paws, extras-behind, extras-front, blush]
    ecstatic: {
      ears: 'up', blush: true,
      eyes: `<path d="M71 93 q9 -11 18 0 M111 93 q9 -11 18 0" fill="none" ${ol(5)}/>`,
      mouth: `<path d="M89 103 q11 16 22 0z" fill="${K}" ${ol(3.5)}/><path d="M94 110 q6 4 12 0" fill="${PINK}"/>`,
      paws: `<g class="e-arm l">${limb('M68 136 Q52 118 46 96')}</g><g class="e-arm r">${limb('M132 136 Q148 118 154 96')}</g>`,
      back: `<g class="e-spark">${[[30, 52, 9], [170, 46, 11], [178, 104, 7], [24, 112, 6]].map(([x, y, r], i) => `<path style="--d:${i * 0.35}s" d="${star4(x, y, r)}" fill="#ffd24d" ${ol(2.5)}/>`).join('')}</g>`,
      front: `<g class="e-hearts">${[[150, 70, 0.9], [44, 66, 0.7], [164, 32, 0.6]].map(([x, y, s], i) => `<path style="--d:${i * 0.6}s" d="${heartP(x, y, s)}" fill="${HEARTC}" ${ol(2.5)}/>`).join('')}</g>`,
    },
    happy: {
      ears: 'up', blush: true,
      eyes: `<g class="e-blink"><path d="M72 92 q8 -9 16 0 M112 92 q8 -9 16 0" fill="none" ${ol(5)}/></g>`,
      mouth: `<path d="M91 104 q5 6 9 0 q4 6 9 0" fill="none" ${ol(4)}/>`,
      paws: `<ellipse cx="84" cy="180" rx="13" ry="9" fill="${W}" ${ol(4.5)}/><ellipse cx="116" cy="180" rx="13" ry="9" fill="${W}" ${ol(4.5)}/>`,
      back: `<g class="e-spark">${[[36, 60, 7], [166, 54, 8]].map(([x, y, r], i) => `<path style="--d:${i * 0.8}s" d="${star4(x, y, r)}" fill="#ffd24d" ${ol(2.5)}/>`).join('')}</g>`,
      front: '',
    },
    okay: {
      ears: 'up',
      eyes: `<g class="e-blink"><circle cx="80" cy="90" r="5.5" fill="${K}"/><circle cx="120" cy="90" r="5.5" fill="${K}"/></g>`,
      mouth: `<path d="M92 106 q4 3 8 0 q4 3 8 0" fill="none" ${ol(3.5)}/>`,
      paws: `<ellipse cx="84" cy="180" rx="13" ry="9" fill="${W}" ${ol(4.5)}/><ellipse cx="116" cy="180" rx="13" ry="9" fill="${W}" ${ol(4.5)}/>`,
      back: '', front: '',
    },
    gloomy: {
      ears: 'droop',
      brows: `<path d="M70 80 L88 75 M130 80 L112 75" fill="none" ${ol(4)}/>`,
      eyes: `<path d="M71 90 h18 M111 90 h18" fill="none" ${ol(4.5)}/><circle cx="80" cy="94" r="4" fill="${K}"/><circle cx="120" cy="94" r="4" fill="${K}"/>`,
      mouth: `<path d="M92 111 q8 -6 16 0" fill="none" ${ol(4)}/>`,
      paws: `<ellipse cx="86" cy="181" rx="13" ry="8" fill="${W}" ${ol(4.5)}/><ellipse cx="114" cy="181" rx="13" ry="8" fill="${W}" ${ol(4.5)}/>`,
      back: `<g class="e-cloud">${cloud(100, 22, 1, '#c9cede')}</g>`,
      front: `<g class="e-sigh"><path d="M64 112 a6 6 0 1 1 -8 -6 a5 5 0 1 1 -6 -6" fill="${W}" ${ol(3)}/></g>`,
    },
    sad: {
      ears: 'flat',
      brows: `<path d="M69 82 L88 74 M131 82 L112 74" fill="none" ${ol(4)}/>`,
      eyes: `<path d="M71 90 q9 6 18 0 M111 90 q9 6 18 0" fill="none" ${ol(5)}/>`,
      mouth: `<path d="M89 113 q5 -7 11 -2 q6 -5 11 2" fill="none" ${ol(4)}/>`,
      paws: `<ellipse cx="88" cy="181" rx="12" ry="8" fill="${W}" ${ol(4.5)}/><ellipse cx="112" cy="181" rx="12" ry="8" fill="${W}" ${ol(4.5)}/>`,
      back: `<g class="e-cloud">${cloud(100, 20, 1.1, '#8f97b3')}</g><g class="e-rain">${[62, 84, 106, 128, 146].map((x, i) => `<path style="--d:${(i * 0.23).toFixed(2)}s" d="M${x} 44 l-3 12" stroke="${TEAR}" stroke-width="4" stroke-linecap="round"/>`).join('')}</g>`,
      front: `<g class="e-tears"><path style="--d:0s" d="M73 97 c-4 6 -6 10 -3 13 c3 3 8 1 7 -4 c0 -3 -2 -6 -4 -9z" fill="${TEAR}" ${ol(2.5)}/><path style="--d:.7s" d="M127 97 c4 6 6 10 3 13 c-3 3 -8 1 -7 -4 c0 -3 2 -6 4 -9z" fill="${TEAR}" ${ol(2.5)}/></g>`,
    },
  };
  const EARS = {
    up: [`<path d="M60 70 L56 30 L90 52Z" fill="${W}" ${ol()}/>`, `<path d="M140 70 L144 30 L110 52Z" fill="${W}" ${ol()}/>`],
    droop: [`<path d="M62 74 Q44 64 34 72 Q50 50 84 54Z" fill="${W}" ${ol()}/><path d="M60 66 Q50 62 44 66" fill="none" stroke="${PINK}" stroke-width="3" stroke-linecap="round"/>`,
      `<path d="M138 74 Q156 64 166 72 Q150 50 116 54Z" fill="${W}" ${ol()}/><path d="M140 66 Q150 62 156 66" fill="none" stroke="${PINK}" stroke-width="3" stroke-linecap="round"/>`],
    flat: [`<path d="M60 80 Q44 86 38 98 Q36 70 78 56Z" fill="${W}" ${ol()}/><path d="M56 76 Q48 80 44 88" fill="none" stroke="${PINK}" stroke-width="3" stroke-linecap="round"/>`,
      `<path d="M140 80 Q156 86 162 98 Q164 70 122 56Z" fill="${W}" ${ol()}/><path d="M144 76 Q152 80 156 88" fill="none" stroke="${PINK}" stroke-width="3" stroke-linecap="round"/>`],
  };
  A.emotion = (k = 'okay', size = 200, label) => {
    const e = EMO[k] || EMO.okay, [el, er] = EARS[e.ears];
    return `<svg class="emo emo-${k}" width="${size}" height="${size}" viewBox="0 0 200 200" ${label ? `role="img" aria-label="${label}"` : 'aria-hidden="true"'}>
      <ellipse class="e-shadow" cx="100" cy="188" rx="52" ry="7" fill="${K}" opacity=".14"/>
      ${e.back}
      <g class="e-all">
        <g class="e-tail"><path d="M134 174 C166 178 182 152 168 128" stroke="${K}" stroke-width="15" stroke-linecap="round" fill="none"/><path d="M134 174 C166 178 182 152 168 128" stroke="${W}" stroke-width="6" stroke-linecap="round" fill="none"/></g>
        <g class="e-body"><path d="M64 122 C52 142 50 170 64 184 Q100 192 136 184 C150 170 148 142 136 122Z" fill="${W}" ${ol()}/>
          <path d="M88 150 q12 8 24 0" fill="none" stroke="${K}" stroke-width="2.5" stroke-linecap="round" opacity=".35"/></g>
        ${e.paws}
        <g class="e-head">
          <g class="e-ear l">${el}</g><g class="e-ear r">${er}</g>
          <path d="M52 94 C50 66 66 50 100 50 C134 50 150 66 148 94 C146 120 126 130 100 130 C74 130 54 120 52 94Z" fill="${W}" ${ol()}/>
          ${e.blush ? `<ellipse cx="66" cy="104" rx="8" ry="5" fill="${PINK}" opacity=".85"/><ellipse cx="134" cy="104" rx="8" ry="5" fill="${PINK}" opacity=".85"/>` : ''}
          ${e.brows || ''}${e.eyes}${e.mouth}
        </g>
      </g>
      ${e.front}
    </svg>`;
  };
  /** Swap Buddy for its new state and give it a little "pump" bounce. */
  A.buddySet = (el) => {
    if (!el || !el.parentNode) return;
    el.classList.remove('bd-pump'); void el.offsetWidth; el.classList.add('bd-pump');
  };
  window.ART = A;
}());
