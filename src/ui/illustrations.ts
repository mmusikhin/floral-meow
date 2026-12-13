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
  <path d="M20 10 21 32" stroke-width="1.8"/>
  <path fill="#fff3cd" d="M6 17q4-6 9 0l3-2v6l-3-2q-6 4-9-2Z" stroke-width="1.5"/>
  <circle cx="9.3" cy="17" r=".9" fill="#483a2d" stroke="none"/>
  <path fill="#f58b68" d="M26 7v13l3-3 3 1V5Z" stroke-width="1.6"/>`);

export const pauseBars = icon(`
  <rect x="8" y="6" width="9" height="28" rx="3" fill="#efb44b"/>
  <rect x="23" y="6" width="9" height="28" rx="3" fill="#efb44b"/>
  <path d="M11 11v9M26 11v9" stroke="#fff1bc" stroke-width="2"/>`);

export const flower = icon(`
  <path fill="#87ae60" d="M20 36Q8 37 6 28Q16 27 20 36Q24 26 34 27Q31 37 20 36Z"/>
  <path fill="currentColor" d="M14 8C14 0 26 0 26 8C34 4 39 13 32 16C39 21 33 30 26 25C25 33 15 33 14 25C6 30 1 21 8 16C1 12 7 4 14 8Z"/>
  <circle cx="20" cy="16.5" r="5.2" fill="#ffc34e" stroke-width="1.6"/>`);

export const riverFish = `<svg viewBox="0 0 174 72" fill="none" stroke="#67472f" stroke-linecap="round" stroke-linejoin="round" stroke-width="2.1" aria-hidden="true">
  <g stroke="#618e85"><path d="M9 53q8 4 16 0t16 0t16 0m47 0q8 4 16 0t16 0t16 0M51 62q8-4 16 0t16 0t16 0t16 0"/>
    <path d="M34 38q3-5 7-6m-2 12 8-3m75-3 6 4m-34 8 5-6"/></g>
  <g transform="rotate(-16 83 32)">
    <path fill="#e99768" d="M70 27q1-12 14-15l6 10m-26 8Q53 19 44 21l5 12-6 11q12 2 22-8"/>
    <path fill="#78af9c" d="M60 33C78 10 105 13 116 30Q95 58 60 33Z"/>
    <path fill="#ffedbd" d="M63 34q33 2 51-5Q95 56 63 34Z" stroke="none"/>
    <path d="M96 21q-6 9 2 18M73 28l2 2m4-6 2 2"/>
    <path fill="#f3a268" d="M89 33q-7 0-13 6 8 5 13-6Z"/>
    <circle cx="104" cy="26.8" r="2.4" fill="#473425"/>
  </g>
  <path d="M125 14q10-6 15 4l5 11" stroke-width="1.6" stroke-dasharray="3 4"/>
  <g transform="rotate(19 146 37)"><path d="M146 24v24"/><ellipse cx="146" cy="37" rx="5" ry="9" fill="#fff1ce"/><path d="M141 37a5 9 0 0 1 10 0Z" fill="#e07756"/></g>
</svg>`;
