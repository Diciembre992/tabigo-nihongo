import type { WordEntry, WordLevel, WordScript } from '../types';

type RawWord = Omit<WordEntry, 'length'>;

const RAW_WORDS: RawWord[] = [
  // ================= HIRAGANA · NIVEL 1 (8 palabras, longitudes 2–3) =================
  { id: 'h-mizu', kana: 'みず', romaji: 'mizu', meaning: 'Agua', emoji: '💧', script: 'hiragana', level: 1 },
  { id: 'h-yama', kana: 'やま', romaji: 'yama', meaning: 'Montaña', emoji: '⛰️', script: 'hiragana', level: 1 },
  { id: 'h-inu', kana: 'いぬ', romaji: 'inu', meaning: 'Perro', emoji: '🐕', script: 'hiragana', level: 1 },
  { id: 'h-neko', kana: 'ねこ', romaji: 'neko', meaning: 'Gato', emoji: '🐈', script: 'hiragana', level: 1 },
  { id: 'h-sakana', kana: 'さかな', romaji: 'sakana', meaning: 'Pescado', emoji: '🐟', script: 'hiragana', level: 1 },
  { id: 'h-kuruma', kana: 'くるま', romaji: 'kuruma', meaning: 'Coche', emoji: '🚗', script: 'hiragana', level: 1 },
  { id: 'h-tamago', kana: 'たまご', romaji: 'tamago', meaning: 'Huevo', emoji: '🥚', script: 'hiragana', level: 1 },
  { id: 'h-ringo', kana: 'りんご', romaji: 'ringo', meaning: 'Manzana', emoji: '🍎', script: 'hiragana', level: 1 },

  // ================= HIRAGANA · NIVEL 2 (8 palabras, longitudes 2–4) =================
  { id: 'h-kawa', kana: 'かわ', romaji: 'kawa', meaning: 'Río', emoji: '🏞️', script: 'hiragana', level: 2 },
  { id: 'h-hana', kana: 'はな', romaji: 'hana', meaning: 'Flor', emoji: '🌸', script: 'hiragana', level: 2 },
  { id: 'h-tenki', kana: 'てんき', romaji: 'tenki', meaning: 'Clima', emoji: '⛅', script: 'hiragana', level: 2 },
  { id: 'h-megane', kana: 'めがね', romaji: 'megane', meaning: 'Gafas', emoji: '👓', script: 'hiragana', level: 2 },
  { id: 'h-ocha', kana: 'おちゃ', romaji: 'ocha', meaning: 'Té verde', emoji: '🍵', script: 'hiragana', level: 2 },
  { id: 'h-densha', kana: 'でんしゃ', romaji: 'densha', meaning: 'Tren', emoji: '🚃', script: 'hiragana', level: 2 },
  { id: 'h-onigiri', kana: 'おにぎり', romaji: 'onigiri', meaning: 'Onigiri', emoji: '🍙', script: 'hiragana', level: 2 },
  { id: 'h-hikouki', kana: 'ひこうき', romaji: 'hikouki', meaning: 'Avión', emoji: '✈️', script: 'hiragana', level: 2 },

  // ================= KATAKANA · NIVEL 1 (8 palabras, longitudes 3–4) =================
  { id: 'k-kamera', kana: 'カメラ', romaji: 'kamera', meaning: 'Cámara', emoji: '📷', script: 'katakana', level: 1 },
  { id: 'k-hoteru', kana: 'ホテル', romaji: 'hoteru', meaning: 'Hotel', emoji: '🏨', script: 'katakana', level: 1 },
  { id: 'k-toire', kana: 'トイレ', romaji: 'toire', meaning: 'Baño', emoji: '🚻', script: 'katakana', level: 1 },
  { id: 'k-banana', kana: 'バナナ', romaji: 'banana', meaning: 'Plátano', emoji: '🍌', script: 'katakana', level: 1 },
  { id: 'k-ramen', kana: 'ラーメン', romaji: 'rāmen', meaning: 'Ramen', emoji: '🍜', script: 'katakana', level: 1 },
  { id: 'k-kohi', kana: 'コーヒー', romaji: 'kōhī', meaning: 'Café', emoji: '☕', script: 'katakana', level: 1 },
  { id: 'k-takushi', kana: 'タクシー', romaji: 'takushī', meaning: 'Taxi', emoji: '🚕', script: 'katakana', level: 1 },
  { id: 'k-konbini', kana: 'コンビニ', romaji: 'konbini', meaning: 'Tienda 24h', emoji: '🏪', script: 'katakana', level: 1 },

  // ================= KATAKANA · NIVEL 2 (8 palabras, longitudes 3–5) =================
  { id: 'k-sumaho', kana: 'スマホ', romaji: 'sumaho', meaning: 'Móvil', emoji: '📱', script: 'katakana', level: 2 },
  { id: 'k-keki', kana: 'ケーキ', romaji: 'kēki', meaning: 'Pastel', emoji: '🍰', script: 'katakana', level: 2 },
  { id: 'k-terebi', kana: 'テレビ', romaji: 'terebi', meaning: 'Televisor', emoji: '📺', script: 'katakana', level: 2 },
  { id: 'k-chiketto', kana: 'チケット', romaji: 'chiketto', meaning: 'Boleto', emoji: '🎫', script: 'katakana', level: 2 },
  { id: 'k-robotto', kana: 'ロボット', romaji: 'robotto', meaning: 'Robot', emoji: '🤖', script: 'katakana', level: 2 },
  { id: 'k-jusu', kana: 'ジュース', romaji: 'jūsu', meaning: 'Zumo', emoji: '🧃', script: 'katakana', level: 2 },
  { id: 'k-pasupoto', kana: 'パスポート', romaji: 'pasupōto', meaning: 'Pasaporte', emoji: '🛂', script: 'katakana', level: 2 },
  { id: 'k-resutoran', kana: 'レストラン', romaji: 'resutoran', meaning: 'Restaurante', emoji: '🍽️', script: 'katakana', level: 2 },
];

export const WORDS_BANK: readonly WordEntry[] = RAW_WORDS.map((w) => ({
  ...w,
  length: Array.from(w.kana).length,
}));

export function getWordsByLevels(levels: readonly WordLevel[]): WordEntry[] {
  const allowed = new Set(levels);
  return WORDS_BANK.filter((w) => allowed.has(w.level));
}

export function groupWordsByScript(words: readonly WordEntry[]): Record<WordScript, WordEntry[]> {
  return {
    hiragana: words.filter((w) => w.script === 'hiragana'),
    katakana: words.filter((w) => w.script === 'katakana'),
  };
}

export function groupWordsByScriptAndLength(
  words: readonly WordEntry[]
): Record<WordScript, Record<number, WordEntry[]>> {
  const grouped: Record<WordScript, Record<number, WordEntry[]>> = {
    hiragana: {},
    katakana: {},
  };
  for (const w of words) {
    if (!grouped[w.script][w.length]) {
      grouped[w.script][w.length] = [];
    }
    grouped[w.script][w.length].push(w);
  }
  return grouped;
}
