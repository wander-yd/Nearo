// Things around the people: cushion, cup, speech bubble, heart.
import { line } from './geometry.js';
import { body } from './layout.js';

export const cushion = () => `<ellipse cx="0" cy="8" rx="40" ry="16" fill="#c9d98f" ${line}/>
    <ellipse cx="0" cy="2" rx="36" ry="13" fill="#c9d98f"/>`;

// A cup standing on the table at (x, y), with a small shadow under it.
export const cup = ([x, y]) => `<g class="cup" transform="translate(${x.toFixed(1)},${y.toFixed(1)})">
  <ellipse cx="0" cy="1" rx="11" ry="4" fill="#5a3a2a" opacity=".22"/>
  <rect x="-8" y="-14" width="16" height="15" rx="4" fill="#f4efe0" ${line}/>
  <path class="steam" d="M -5 -21 q 3 -6 0 -10 M 3 -21 q 3 -6 0 -10" fill="none" stroke="#b9a58f" stroke-width="2" stroke-linecap="round"/></g>`;

// The bubble sits above the head, and drops onto the empty cushion when the
// person is away (CSS reads --away-drop).
export const bubble = () => `<g class="bubble-spot" transform="translate(0,${body.bubbleY})" style="--away-drop:${body.awayBubbleY - body.bubbleY}px">
    <g class="bubble">
      <rect x="-24" y="-24" width="48" height="40" rx="18" fill="#fffaf0" ${line}/>
      <path d="M -6 15 l 6 10 l 6 -10" fill="#fffaf0" ${line}/>
      <rect x="-8" y="12" width="16" height="6" fill="#fffaf0"/>
      <text class="bubble-emoji" x="0" y="5" font-size="22" text-anchor="middle" dominant-baseline="middle">🙂</text>
    </g></g>`;

export const heart = dir => `<g class="heart" transform="translate(${dir * body.heart.x},${body.heart.y})"><text font-size="26" text-anchor="middle">❤️</text></g>`;
