import type { WordEntry, WordLevel, WordScript } from '../types';

interface KanaPairSpec {
  romaji: string;
  hira: string;
  kata: string;
  row: string;
  level: WordLevel;
}

/**
 * Los 46 caracteres básicos (Gojūon) en Hiragana y Katakana (92 entradas en total):
 * - Nivel 1 (50): Vocales + filas K, S, T, N (25 Hiragana + 25 Katakana)
 * - Nivel 2 (42): Filas H, M, Y, R, W/N (21 Hiragana + 21 Katakana)
 */
const KANA_PAIRS: readonly KanaPairSpec[] = [
  // Nivel 1: Vocales
  { romaji: 'a', hira: 'あ', kata: 'ア', row: 'a', level: 1 },
  { romaji: 'i', hira: 'い', kata: 'イ', row: 'a', level: 1 },
  { romaji: 'u', hira: 'う', kata: 'ウ', row: 'a', level: 1 },
  { romaji: 'e', hira: 'え', kata: 'エ', row: 'a', level: 1 },
  { romaji: 'o', hira: 'お', kata: 'オ', row: 'a', level: 1 },

  // Nivel 1: Fila K
  { romaji: 'ka', hira: 'か', kata: 'カ', row: 'k', level: 1 },
  { romaji: 'ki', hira: 'き', kata: 'キ', row: 'k', level: 1 },
  { romaji: 'ku', hira: 'く', kata: 'ク', row: 'k', level: 1 },
  { romaji: 'ke', hira: 'け', kata: 'ケ', row: 'k', level: 1 },
  { romaji: 'ko', hira: 'こ', kata: 'コ', row: 'k', level: 1 },

  // Nivel 1: Fila S
  { romaji: 'sa', hira: 'さ', kata: 'サ', row: 's', level: 1 },
  { romaji: 'shi', hira: 'し', kata: 'シ', row: 's', level: 1 },
  { romaji: 'su', hira: 'す', kata: 'ス', row: 's', level: 1 },
  { romaji: 'se', hira: 'せ', kata: 'セ', row: 's', level: 1 },
  { romaji: 'so', hira: 'そ', kata: 'ソ', row: 's', level: 1 },

  // Nivel 1: Fila T
  { romaji: 'ta', hira: 'た', kata: 'タ', row: 't', level: 1 },
  { romaji: 'chi', hira: 'ち', kata: 'チ', row: 't', level: 1 },
  { romaji: 'tsu', hira: 'つ', kata: 'ツ', row: 't', level: 1 },
  { romaji: 'te', hira: 'て', kata: 'テ', row: 't', level: 1 },
  { romaji: 'to', hira: 'と', kata: 'ト', row: 't', level: 1 },

  // Nivel 1: Fila N
  { romaji: 'na', hira: 'な', kata: 'ナ', row: 'n', level: 1 },
  { romaji: 'ni', hira: 'に', kata: 'ニ', row: 'n', level: 1 },
  { romaji: 'nu', hira: 'ぬ', kata: 'ヌ', row: 'n', level: 1 },
  { romaji: 'ne', hira: 'ね', kata: 'ネ', row: 'n', level: 1 },
  { romaji: 'no', hira: 'の', kata: 'ノ', row: 'n', level: 1 },

  // Nivel 2: Fila H
  { romaji: 'ha', hira: 'は', kata: 'ハ', row: 'h', level: 2 },
  { romaji: 'hi', hira: 'ひ', kata: 'ヒ', row: 'h', level: 2 },
  { romaji: 'fu', hira: 'ふ', kata: 'フ', row: 'h', level: 2 },
  { romaji: 'he', hira: 'へ', kata: 'ヘ', row: 'h', level: 2 },
  { romaji: 'ho', hira: 'ほ', kata: 'ホ', row: 'h', level: 2 },

  // Nivel 2: Fila M
  { romaji: 'ma', hira: 'ま', kata: 'マ', row: 'm', level: 2 },
  { romaji: 'mi', hira: 'み', kata: 'ミ', row: 'm', level: 2 },
  { romaji: 'mu', hira: 'む', kata: 'ム', row: 'm', level: 2 },
  { romaji: 'me', hira: 'め', kata: 'メ', row: 'm', level: 2 },
  { romaji: 'mo', hira: 'も', kata: 'モ', row: 'm', level: 2 },

  // Nivel 2: Fila Y
  { romaji: 'ya', hira: 'や', kata: 'ヤ', row: 'y', level: 2 },
  { romaji: 'yu', hira: 'ゆ', kata: 'ユ', row: 'y', level: 2 },
  { romaji: 'yo', hira: 'よ', kata: 'ヨ', row: 'y', level: 2 },

  // Nivel 2: Fila R
  { romaji: 'ra', hira: 'ら', kata: 'ラ', row: 'r', level: 2 },
  { romaji: 'ri', hira: 'り', kata: 'リ', row: 'r', level: 2 },
  { romaji: 'ru', hira: 'る', kata: 'ル', row: 'r', level: 2 },
  { romaji: 're', hira: 'れ', kata: 'レ', row: 'r', level: 2 },
  { romaji: 'ro', hira: 'ろ', kata: 'ロ', row: 'r', level: 2 },

  // Nivel 2: Fila W y N
  { romaji: 'wa', hira: 'わ', kata: 'ワ', row: 'w', level: 2 },
  { romaji: 'wo', hira: 'を', kata: 'ヲ', row: 'w', level: 2 },
  { romaji: 'n', hira: 'ん', kata: 'ン', row: 'w', level: 2 },
];

export const KANA_BANK: readonly WordEntry[] = KANA_PAIRS.flatMap((pair): WordEntry[] => [
  {
    id: `kana-h-${pair.romaji}`,
    kana: pair.hira,
    romaji: pair.romaji,
    meaning: `Katakana: ${pair.kata}`,
    emoji: pair.romaji.toUpperCase(),
    script: 'hiragana',
    level: pair.level,
    length: 1,
    kanaRow: pair.row,
    counterpart: pair.kata,
  },
  {
    id: `kana-k-${pair.romaji}`,
    kana: pair.kata,
    romaji: pair.romaji,
    meaning: `Hiragana: ${pair.hira}`,
    emoji: pair.romaji.toUpperCase(),
    script: 'katakana',
    level: pair.level,
    length: 1,
    kanaRow: pair.row,
    counterpart: pair.hira,
  },
]);

export function getKanaByLevelsAndScript(
  levels: readonly WordLevel[],
  scriptFilter: 'both' | WordScript = 'both'
): WordEntry[] {
  const allowedLevels = new Set(levels);
  return KANA_BANK.filter(
    (entry) =>
      allowedLevels.has(entry.level) &&
      (scriptFilter === 'both' || entry.script === scriptFilter)
  );
}
