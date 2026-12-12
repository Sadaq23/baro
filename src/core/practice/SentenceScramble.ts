export interface ScrambleChunk {
  id: string;
  text: string;
}

export interface ScramblePuzzle {
  expectedChunks: ScrambleChunk[];
  shuffledChunks: ScrambleChunk[];
}

/**
 * Splits any English sentence into 4-6 natural spoken chunks so mobile learners
 * practice real phrase structure (SOV -> SVO) without tapping 12 tiny tiles.
 */
export function buildScramblePuzzle(sentence: string): ScramblePuzzle {
  const words = sentence.trim().split(/\s+/).filter(Boolean);
  const rawChunks: string[] = [];

  if (words.length <= 5) {
    rawChunks.push(...words);
  } else {
    // Group into natural 2-word chunks (leaving single trailing word if odd)
    for (let i = 0; i < words.length; i += 2) {
      if (i + 1 < words.length) {
        rawChunks.push(`${words[i]} ${words[i + 1]}`);
      } else {
        rawChunks.push(words[i]);
      }
    }
  }

  const expectedChunks: ScrambleChunk[] = rawChunks.map((text, idx) => ({
    id: `chk_${idx}_${text.toLowerCase().replace(/[^a-z0-9]/g, '')}`,
    text
  }));

  const shuffled = [...expectedChunks];
  if (shuffled.length > 1) {
    for (let attempt = 0; attempt < 5; attempt++) {
      for (let i = shuffled.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
      }
      const sameOrder = shuffled.every((c, i) => c.id === expectedChunks[i].id);
      if (!sameOrder) break;
    }
  }

  return { expectedChunks, shuffledChunks: shuffled };
}

export function isScrambleSolved(
  picked: ScrambleChunk[],
  expected: ScrambleChunk[]
): boolean {
  if (picked.length !== expected.length) return false;
  return picked.every((c, i) => c.text === expected[i].text);
}
