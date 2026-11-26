// Drawing helpers shared by every part of the room.

export const ink = '#5a3a2a';
export const skin = '#f6d2b8';
export const line = `stroke="${ink}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"`;

// Floor point: a runs toward the left corner, b toward the right corner, h is height.
export const F = (a, b, h = 0) => [400 - 300 * a + 300 * b, 300 + 150 * a + 150 * b - h];
// Points on the right and left walls.
export const RW = (u, v) => [400 + 300 * u, 300 + 150 * u - 240 * v];
export const LW = (u, v) => [100 + 300 * u, 450 - 150 * u - 240 * v];

export const pt = p => p.map(v => v.toFixed(1)).join(',');
export const poly = (pts, fill, extra = '') => `<polygon points="${pts.map(pt).join(' ')}" fill="${fill}" ${extra}/>`;

// A box on the floor: a and b ranges, from height h0 to h1.
export function box(a0, a1, b0, b1, h0, h1, top, left, right) {
  return poly([F(a0, b1, h0), F(a1, b1, h0), F(a1, b1, h1), F(a0, b1, h1)], right, line)
    + poly([F(a1, b0, h0), F(a1, b1, h0), F(a1, b1, h1), F(a1, b0, h1)], left, line)
    + poly([F(a0, b0, h1), F(a1, b0, h1), F(a1, b1, h1), F(a0, b1, h1)], top, line);
}
