import type { Animal } from '../content/types';

export function portrait(animal: Animal | 'cat') {
  return `<span class="portrait" data-animal="${animal}" aria-hidden="true"></span>`;
}

function icon(shapes: string) {
  return `<svg viewBox="0 0 40 40" fill="none" stroke="#483a2d" stroke-width="2.4"
    stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">${shapes}</svg>`;
}

export const headphones = icon(`
  <path fill="#f3bc61" d="M4 23C2 0 37-3 36 23l-5 1C32 5 8 6 9 23Z"/>
  <rect x="3" y="19" width="10" height="15" rx="4" fill="#ed9863" transform="rotate(-13 8 27)"/>
  <rect x="27" y="19" width="10" height="15" rx="4" fill="#ed9863" transform="rotate(13 32 27)"/>
  <path stroke="#fff4cc" stroke-width="2" d="m6 23 1 4M30 27l1-4"/>
  <path class="muted" stroke="#8c3832" stroke-width="4" d="M5 36 35 5"/>`);

export const journal = icon(`
  <path fill="#ffefca" d="M6 9Q13 7 20 12Q26 7 34 8L36 33Q26 31 21 35Q13 31 4 33Z"/>
  <path fill="#87b69c" d="M4 6Q14 5 20 10Q25 5 36 5L37 29Q27 27 21 32Q14 28 3 30Z"/>
  <path d="M20 10 21 32M9 13l6 1M9 19l5 1" stroke-width="1.8"/>
  <path fill="#f58b68" d="M26 7v13l3-3 3 1V5Z" stroke-width="1.6"/>`);

export const pauseBars = icon(`
  <rect x="8" y="6" width="9" height="28" rx="3" fill="#efb44b"/>
  <rect x="23" y="6" width="9" height="28" rx="3" fill="#efb44b"/>
  <path d="M11 11v9M26 11v9" stroke="#fff1bc" stroke-width="2"/>`);

export const flower = icon(`
  <path fill="#598b57" d="M21 36Q8 38 4 26Q15 25 21 36Q24 24 36 24Q35 36 21 36Z"/>
  <path fill="currentColor" d="M13 8C12 0 27-1 27 8C36 5 39 19 30 20C36 29 22 34 20 25C16 34 4 28 10 20C1 19 4 5 13 8Z"/>
  <circle cx="20" cy="15" r="5" fill="#ffbb42" stroke-width="1.6"/>`);