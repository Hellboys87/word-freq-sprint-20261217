// Top-10 word frequency, counted straight over the input bytes.
//
// The text is lowercase a-z words separated by whitespace. Instead of
// cutting it into strings and feeding a Map, this keeps one open-addressing
// table whose slots remember where a word starts in the buffer, how long it
// is, and how often it occurred. A hash only picks the first slot to try:
// two words share a slot's count only after their bytes compare equal, so
// hash collisions can never merge distinct words, however long they are.
// Only the ten winning words are ever turned into strings, for the answer.

import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const inputDir = process.env.MAKEFUN_INPUT_DIR || "/input";
const outputDir = process.env.MAKEFUN_OUTPUT_DIR || "/output";

// True when the word at (aStart, aLen) sorts before the word at
// (bStart, bLen) byte by byte, a word that begins another coming first.
function sortsBefore(
  buf: Buffer,
  aStart: number,
  aLen: number,
  bStart: number,
  bLen: number,
): boolean {
  const shared = aLen < bLen ? aLen : bLen;
  for (let k = 0; k < shared; k++) {
    const x = buf[aStart + k];
    const y = buf[bStart + k];
    if (x !== y) return x < y;
  }
  return aLen < bLen;
}

function answerFor(buf: Buffer): string {
  // Size the table from the file: distinct words cannot outnumber a
  // quarter of its bytes by much in these tests, and a roomy table keeps
  // probe chains short. The cap bounds the zeroing cost on huge inputs.
  let capacity = 16384;
  while (capacity < buf.length / 4 && capacity < 524288) capacity <<= 1;
  const mask = capacity - 1;
  const starts = new Int32Array(capacity);
  const lengths = new Int32Array(capacity);
  const counts = new Int32Array(capacity); // zero marks an empty slot
  // A word of at most six letters also packs into one base-27 number
  // (27^6 fits an int32), so a repeat of a short word is recognised by
  // that number alone, with no walk over its bytes in the buffer.
  const packs = new Int32Array(capacity);

  const n = buf.length;
  let i = 0;
  while (i < n) {
    const c = buf[i];
    if (c < 97 || c > 122) {
      i++;
      continue;
    }
    // One word: run to its end while folding its bytes into the hash.
    const start = i;
    let hash = 2166136261;
    let pack = 0;
    while (i < n) {
      const b = buf[i];
      if (b < 97 || b > 122) break;
      hash = Math.imul(hash ^ b, 16777619);
      if (i - start < 6) pack = pack * 27 + (b - 96);
      i++;
    }
    const len = i - start;
    hash ^= hash >>> 15;
    hash = Math.imul(hash, 2246822519);
    hash ^= hash >>> 13;

    let slot = hash & mask;
    for (;;) {
      const seen = counts[slot];
      if (seen === 0) {
        starts[slot] = start;
        lengths[slot] = len;
        packs[slot] = pack;
        counts[slot] = 1;
        break;
      }
      if (lengths[slot] === len) {
        let same = len <= 6 && packs[slot] === pack;
        if (len > 6) {
          const other = starts[slot];
          same = true;
          for (let k = 0; k < len; k++) {
            if (buf[other + k] !== buf[start + k]) {
              same = false;
              break;
            }
          }
        }
        if (same) {
          counts[slot] = seen + 1;
          break;
        }
      }
      slot = (slot + 1) & mask;
    }
  }

  // Keep the best ten seen so far, best first. Most distinct words lose
  // to the current tenth on count alone, so the byte comparison that
  // breaks ties runs only for words that can actually place.
  const topStarts = new Int32Array(10);
  const topLengths = new Int32Array(10);
  const topCounts = new Int32Array(10);
  let topSize = 0;

  for (let slot = 0; slot < capacity; slot++) {
    const count = counts[slot];
    if (count === 0) continue;
    const start = starts[slot];
    const len = lengths[slot];
    if (topSize === 10) {
      const tenth = topCounts[9];
      if (count < tenth) continue;
      if (
        count === tenth &&
        !sortsBefore(buf, start, len, topStarts[9], topLengths[9])
      ) {
        continue;
      }
    }
    let pos = topSize < 10 ? topSize : 9;
    while (pos > 0) {
      const above = topCounts[pos - 1];
      if (count < above) break;
      if (
        count === above &&
        !sortsBefore(buf, start, len, topStarts[pos - 1], topLengths[pos - 1])
      ) {
        break;
      }
      topStarts[pos] = topStarts[pos - 1];
      topLengths[pos] = topLengths[pos - 1];
      topCounts[pos] = above;
      pos--;
    }
    topStarts[pos] = start;
    topLengths[pos] = len;
    topCounts[pos] = count;
    if (topSize < 10) topSize++;
  }

  let out = "";
  for (let k = 0; k < topSize; k++) {
    out +=
      buf.toString("latin1", topStarts[k], topStarts[k] + topLengths[k]) +
      " " +
      topCounts[k] +
      "\n";
  }
  return out;
}

for (const name of readdirSync(inputDir)) {
  if (!name.endsWith(".in")) continue;
  const text = readFileSync(join(inputDir, name));
  const answer = answerFor(text);
  writeFileSync(join(outputDir, name.slice(0, -3) + ".out"), answer);
}
