// Draws the app icon: three waves on dark grey. Run once: node icons.mjs
import { createRequire } from 'node:module'; import { mkdirSync, writeFileSync } from 'node:fs';
const sharp = createRequire(new URL('../server/package.json', import.meta.url))('sharp');
const wave = (y, w, o) => `<path d="M196 ${y}c52-46 105-46 158 0s106 46 158 0 105-46 158 0 106 46 158 0" fill="none" stroke="#f4f4f4" stroke-opacity="${o}" stroke-width="${w}" stroke-linecap="round"/>`;
const svg = (r) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#383838"/><stop offset="1" stop-color="#101010"/></linearGradient></defs><rect width="1024" height="1024" rx="${r}" fill="url(#g)"/>${wave(352, 52, 1)}${wave(512, 52, 0.62)}${wave(672, 52, 0.3)}</svg>`;
writeFileSync('public/icon.svg', svg(228)); for (const s of [180, 512]) await sharp(Buffer.from(svg(0))).resize(s, s).flatten().png().toFile(`public/icon-${s}.png`);
mkdirSync('../ios/App/Assets.xcassets/AppIcon.appiconset', { recursive: true }); await sharp(Buffer.from(svg(0))).resize(1024, 1024).flatten().removeAlpha().png().toFile('../ios/App/Assets.xcassets/AppIcon.appiconset/icon.png');
