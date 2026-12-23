export interface KanjiBadgeDef {
  kanji: string;
  emoji: string;
  reading: string;
  meaning: string;
}

/**
 * 16 Kanjis seleccionables con su imagen (emoji) y significado
 * para firmar la combinación de 3 kanjis al romper un récord en el Ranking.
 */
export const KANJI_BADGES: readonly KanjiBadgeDef[] = [
  { kanji: '火', emoji: '🔥', reading: 'hi', meaning: 'Fuego' },
  { kanji: '水', emoji: '💧', reading: 'mizu', meaning: 'Agua' },
  { kanji: '風', emoji: '🌬️', reading: 'kaze', meaning: 'Viento' },
  { kanji: '雷', emoji: '⚡', reading: 'rai', meaning: 'Rayo' },
  { kanji: '山', emoji: '⛰️', reading: 'yama', meaning: 'Montaña' },
  { kanji: '月', emoji: '🌙', reading: 'tsuki', meaning: 'Luna' },
  { kanji: '星', emoji: '⭐', reading: 'hoshi', meaning: 'Estrella' },
  { kanji: '桜', emoji: '🌸', reading: 'sakura', meaning: 'Cerezo' },
  { kanji: '龍', emoji: '🐉', reading: 'ryū', meaning: 'Dragón' },
  { kanji: '虎', emoji: '🐯', reading: 'tora', meaning: 'Tigre' },
  { kanji: '狐', emoji: '🦊', reading: 'kitsune', meaning: 'Zorro' },
  { kanji: '鬼', emoji: '👹', reading: 'oni', meaning: 'Oni' },
  { kanji: '剣', emoji: '⚔️', reading: 'ken', meaning: 'Espada' },
  { kanji: '心', emoji: '❤️', reading: 'kokoro', meaning: 'Corazón' },
  { kanji: '光', emoji: '✨', reading: 'hikari', meaning: 'Luz' },
  { kanji: '旅', emoji: '⛩️', reading: 'tabi', meaning: 'Viaje' },
];
