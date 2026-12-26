/** Titles in capitals are shouting. This gives them ordinary title case. */
const SMALL = new Set('a an and as at but by for from in into nor of on or the to vs via with der die das den dem des ein eine einer und oder von vom zu zum zur im am auf für mit aus de la le les du des et un une el los las y del di da e il lo van het en'.split(' '));
const KEEP = new Set('AI BBC CD CIA DIY DNA DVD EP EU FBI GDR HTML IKEA IQ LCD LED LGBT LP LSD MIT MTV NASA NATO NYC PDF PC RAF RGB SS TV UFO UK UN USA USB USSR VHS VR WW XXL ADHD CEO CSS DDR BRD UX UI'.split(' '));
const ROMAN = /^(?=[IVX]{2,})(X{0,3})(IX|IV|V?I{0,3})$/;
const up = (w: string) => w.replace(/^([^\p{L}]*)(\p{L})/u, (_, a, b) => a + b.toLocaleUpperCase());

/** Only capitals, and more than a short name like IKEA or NASA. */
export function loud(s: string) {
  const l = s.match(/\p{L}/gu) ?? []; if (/\p{Ll}/u.test(s) || !l.some((c) => c !== c.toLowerCase())) return false;
  return l.length > 5 || (s.match(/\p{L}{2,}/gu) ?? []).length > 1;
}
export function calm(s: string, force = false) {
  if (/\p{Ll}/u.test(s) || (!force && !loud(s))) return s;
  const parts = s.split(/(\s+|,)/), real = parts.map((p, i) => (/\p{L}/u.test(p) ? i : -1)).filter((i) => i >= 0); let start = true;
  return parts.map((p, i) => {
    if (!/\p{L}/u.test(p)) { if (/[:.!?–—|]/.test(p)) start = true; return p; }
    const bare = p.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ''), low = bare.toLocaleLowerCase(), first = start || i === real[0], last = i === real.at(-1);
    start = /[:.!?]["”'’)]*$/.test(p) && bare.length > 1 && !bare.includes('.');
    if (KEEP.has(bare) || ROMAN.test(bare) || /\d/.test(bare) || /^(\p{L}\.){2,}\p{L}?$/u.test(bare + (p.includes(bare + '.') ? '.' : ''))) return p;
    if (!first && !last && SMALL.has(low)) return p.toLocaleLowerCase();
    /* O'BRIEN, L'ÉTRANGER, but DON'T and MASTER'S. */
    return p.toLocaleLowerCase().split(/([-/])/).map((x) => up(x).replace(/^([^\p{L}]*)(\p{L}['’])(\p{L})(?=\p{L})/u, (_, a, b, c) => a + b + c.toLocaleUpperCase())).join('');
  }).join('');
}
