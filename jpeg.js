// A photo as it may be stored: the picture and its colours, without what cameras
// write next to it (where and when it was taken, the phone, a small copy).
// The page already sends it like that; this makes sure. Null when it is not a JPEG.
export function cleanJpeg(bytes) {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  const kept = [bytes.subarray(0, 2)];
  let at = 2, picture = false;
  while (at + 4 <= bytes.length || (picture && at + 2 <= bytes.length)) {
    if (bytes[at] !== 0xff) return null;
    const marker = bytes[at + 1];
    if (marker === 0xff) { at++; continue; } // padding
    if (marker === 0xd9) { // the end; anything after it is dropped
      if (!picture) return null;
      kept.push(bytes.subarray(at, at + 2));
      return Buffer.concat(kept);
    }
    if (marker < 0xc0 || (marker >= 0xd0 && marker <= 0xd8)) return null;
    const length = bytes.readUInt16BE(at + 2);
    let end = at + 2 + length;
    if (length < 2 || end > bytes.length) return null;
    if (marker === 0xda) { // the picture itself runs until the next real marker
      picture = true;
      while (end + 1 < bytes.length && (bytes[end] !== 0xff || bytes[end + 1] === 0 || (bytes[end + 1] >= 0xd0 && bytes[end + 1] <= 0xd7))) end++;
    }
    const colours = marker === 0xe2 && bytes.toString('latin1', at + 4, at + 15) === 'ICC_PROFILE';
    const wanted = marker < 0xe0 || marker === 0xe0 || marker === 0xee || colours; // 0xe0 to 0xef are notes, 0xfe a comment
    if (wanted) kept.push(bytes.subarray(at, end));
    at = end;
  }
  return null;
}
