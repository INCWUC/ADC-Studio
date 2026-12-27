// Each pair of printable characters carries 13 bits. Excluding angle
// brackets and ampersands keeps the payload inert in a raw HTML script.
// The build checks every byte against the unpacker shipped in the page.
const alphabet = Array.from({ length: 94 }, (_, i) => String.fromCharCode(33 + i))
  .filter((c) => !'&<>'.includes(c))
  .join('')

export function encode(bytes) {
  let bits = 0,
    word = 0,
    text = ''
  function pair(v) {
    text += alphabet[v % 91] + alphabet[Math.floor(v / 91)]
  }
  for (const byte of bytes) {
    word |= byte << bits
    bits += 8
    if (bits >= 13) {
      pair(word & 8191)
      word >>>= 13
      bits -= 13
    }
  }
  if (bits) pair(word)
  return text
}
export function decode(text, length) {
  if (!Number.isSafeInteger(length) || length < 0 || text.length !== 2 * Math.ceil((length * 8) / 13))
    throw Error('Length')
  const index = new Int16Array(128).fill(-1)
  for (let i = 0; i < alphabet.length; i++) index[alphabet.charCodeAt(i)] = i
  const out = new Uint8Array(length)
  let word = 0,
    bits = 0,
    pos = 0
  for (let i = 0; i < text.length; i += 2) {
    const a = index[text.charCodeAt(i)],
      b = index[text.charCodeAt(i + 1)],
      v = a + 91 * b
    if (!(a >= 0 && b >= 0 && v < 8192)) throw Error('Encoding')
    word |= v << bits
    bits += 13
    while (bits >= 8 && pos < length) {
      out[pos++] = word & 255
      word >>>= 8
      bits -= 8
    }
  }
  if (word || pos !== length) throw Error('Padding')
  return out
}

// Verify the Adler-32 stored at the end of the zlib stream. This detects
// incomplete or damaged local copies before executing the bundled app.
export function adler32(plain) {
  let a = 1,
    b = 0
  for (let i = 0; i < plain.length; ) {
    const end = Math.min(i + 5552, plain.length)
    while (i < end) {
      a += plain[i++]
      b += a
    }
    a %= 65521
    b %= 65521
  }
  return b * 65536 + a
}
export function verifyZlib(bytes, plain) {
  if (
    new DataView(bytes.buffer, bytes.byteOffset, bytes.length).getUint32(bytes.length - 4) !== adler32(plain)
  )
    throw Error('Checksum')
}
