import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';

const here = import.meta.dirname;
export const VERSION = process.env.TANK_VERSION || 'dev';
/** Goes up when Tank learns to read more from pages, so that people are told their older links can be looked at again. */
export const READER = 2;
export const DATA = resolve(process.env.TANK_DATA || join(here, '../../data'));
export const WEB = resolve(process.env.TANK_WEB || join(here, '../../web/dist'));
export const PORT = Number(process.env.PORT || 8080);
export const HOST = process.env.HOST || '0.0.0.0';
/** One-time code the installer prints. Nobody can claim a fresh server without it. */
export const SETUP_CODE = process.env.TANK_SETUP_CODE || '';
export const FX = process.env.TANK_FX || 'https://api.fxtwitter.com/2';
export const AGENT = 'Tank/0.1 (self-hosted)';
export const DAY = 86_400_000;
export const TRASH_DAYS = 60;
export const PRIORITIES = ['High', 'Middle', 'Low', 'No'] as const;
/** How long an item stays on Surface, by priority. */
export const LIFE = [120 * DAY, 30 * DAY, 14 * DAY, 4 * DAY];

export const dirs = { media: join(DATA, 'media'), thumbs: join(DATA, 'thumbs'), tmp: join(DATA, 'tmp'), fonts: join(DATA, 'fonts'), icons: join(DATA, 'icons') };
export function makeDirs() { for (const d of [DATA, ...Object.values(dirs)]) mkdirSync(d, { recursive: true }); }
