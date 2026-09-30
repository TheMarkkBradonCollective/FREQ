const PALETTES: [string, string][] = [
  ['#9147ff', '#ff4ecd'],
  ['#00b2ff', '#5b3cff'],
  ['#ff7a1a', '#ff2f6d'],
  ['#19d36b', '#0a7a8f'],
  ['#ffb800', '#ff3d00'],
  ['#7c5cff', '#00d1c1'],
];

function hash(text: string) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function rng(seed: number) {
  let s = seed || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return ((s >>> 0) % 1000) / 1000;
  };
}

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
}

function toUri(svg: string) {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function palette(name: string) {
  return PALETTES[hash(name) % PALETTES.length];
}

/** 16:9 stream preview drawn locally so the app needs no image hosting. */
export function stationThumb(name: string): string {
  const [a, b] = palette(name);
  const rand = rng(hash(name));
  const bars = Array.from({ length: 48 }, (_, i) => {
    const height = 30 + rand() * 150;
    return `<rect x="${20 + i * 12.9}" y="${230 - height / 2}" width="7" height="${height}" rx="3.5" fill="#fff" opacity="${0.16 + rand() * 0.28}"/>`;
  }).join('');
  return toUri(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 360"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient><radialGradient id="r" cx=".3" cy=".2" r=".9"><stop offset="0" stop-color="#fff" stop-opacity=".28"/><stop offset="1" stop-color="#000" stop-opacity=".55"/></radialGradient></defs><rect width="640" height="360" fill="url(#g)"/><rect width="640" height="360" fill="url(#r)"/>${bars}<text x="28" y="86" font-family="Inter,Arial,sans-serif" font-weight="800" font-size="64" fill="#fff" opacity=".9">${initials(name)}</text></svg>`,
  );
}

export function stationAvatar(name: string): string {
  const [a, b] = palette(name);
  return toUri(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="120" height="120" fill="url(#g)"/><text x="60" y="76" text-anchor="middle" font-family="Inter,Arial,sans-serif" font-weight="800" font-size="46" fill="#fff">${initials(name)}</text></svg>`,
  );
}

/** Portrait category tile art, like Twitch's Browse grid. */
export function categoryArt(name: string): string {
  const [a, b] = palette(`cat-${name}`);
  const rand = rng(hash(name));
  const rings = Array.from({ length: 5 }, (_, i) => `<circle cx="${60 + rand() * 170}" cy="${80 + rand() * 220}" r="${30 + i * 26}" fill="none" stroke="#fff" stroke-opacity="${0.08 + rand() * 0.14}" stroke-width="3"/>`).join('');
  return toUri(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 285 380"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="285" height="380" fill="url(#g)"/>${rings}<text x="20" y="340" font-family="Inter,Arial,sans-serif" font-weight="800" font-size="34" fill="#fff">${name.replace(/&/g, '&amp;')}</text></svg>`,
  );
}
