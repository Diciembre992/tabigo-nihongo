import type { WordEntry, WordLevel, WordScript } from '../types';

type RawWord = Omit<WordEntry, 'length'>;

/**
 * Diccionario de 100 palabras esenciales para viajes y turismo en Japón:
 * - 50 Hiragana (16 Nivel 1, 16 Nivel 2, 18 Nivel 3)
 * - 50 Katakana (16 Nivel 1, 16 Nivel 2, 18 Nivel 3)
 * Diseñado con grupos densos de prefijos, sufijos y letras visualmente parecidas
 * para escalar la dificultad de los distractores en templos avanzados.
 */
const RAW_WORDS: RawWord[] = [
  // ================= HIRAGANA · NIVEL 1 (16 palabras · Viaje básico) =================
  { id: 'h-mizu', kana: 'みず', kanji: '水', romaji: 'mizu', meaning: 'Agua', emoji: '💧', script: 'hiragana', level: 1 },
  { id: 'h-eki', kana: 'えき', kanji: '駅', romaji: 'eki', meaning: 'Estación', emoji: '🚉', script: 'hiragana', level: 1 },
  { id: 'h-michi', kana: 'みち', kanji: '道', romaji: 'michi', meaning: 'Calle / Camino', emoji: '🛣️', script: 'hiragana', level: 1 },
  { id: 'h-chizu', kana: 'ちず', kanji: '地図', romaji: 'chizu', meaning: 'Mapa', emoji: '🗺️', script: 'hiragana', level: 1 },
  { id: 'h-kagi', kana: 'かぎ', kanji: '鍵', romaji: 'kagi', meaning: 'Llave', emoji: '🔑', script: 'hiragana', level: 1 },
  { id: 'h-yama', kana: 'やま', kanji: '山', romaji: 'yama', meaning: 'Montaña', emoji: '⛰️', script: 'hiragana', level: 1 },
  { id: 'h-inu', kana: 'いぬ', kanji: '犬', romaji: 'inu', meaning: 'Perro', emoji: '🐕', script: 'hiragana', level: 1 },
  { id: 'h-neko', kana: 'ねこ', kanji: '猫', romaji: 'neko', meaning: 'Gato', emoji: '🐈', script: 'hiragana', level: 1 },
  { id: 'h-kippu', kana: 'きっぷ', kanji: '切符', romaji: 'kippu', meaning: 'Billete tren', emoji: '🎟️', script: 'hiragana', level: 1 },
  { id: 'h-okane', kana: 'おかね', kanji: 'お金', romaji: 'okane', meaning: 'Dinero', emoji: '💴', script: 'hiragana', level: 1 },
  { id: 'h-kaban', kana: 'かばん', kanji: '鞄', romaji: 'kaban', meaning: 'Maleta / Bolso', emoji: '🎒', script: 'hiragana', level: 1 },
  { id: 'h-gohan', kana: 'ごはん', kanji: 'ご飯', romaji: 'gohan', meaning: 'Arroz / Comida', emoji: '🍚', script: 'hiragana', level: 1 },
  { id: 'h-sakana', kana: 'さかな', kanji: '魚', romaji: 'sakana', meaning: 'Pescado', emoji: '🐟', script: 'hiragana', level: 1 },
  { id: 'h-kuruma', kana: 'くるま', kanji: '車', romaji: 'kuruma', meaning: 'Coche', emoji: '🚗', script: 'hiragana', level: 1 },
  { id: 'h-tamago', kana: 'たまご', kanji: '卵', romaji: 'tamago', meaning: 'Huevo', emoji: '🥚', script: 'hiragana', level: 1 },
  { id: 'h-ringo', kana: 'りんご', kanji: '林檎', romaji: 'ringo', meaning: 'Manzana', emoji: '🍎', script: 'hiragana', level: 1 },

  // ================= HIRAGANA · NIVEL 2 (16 palabras · Turismo & Ciudad) =================
  { id: 'h-kawa', kana: 'かわ', kanji: '川', romaji: 'kawa', meaning: 'Río', emoji: '🏞️', script: 'hiragana', level: 2 },
  { id: 'h-hana', kana: 'はな', kanji: '花', romaji: 'hana', meaning: 'Flor', emoji: '🌸', script: 'hiragana', level: 2 },
  { id: 'h-migi', kana: 'みぎ', kanji: '右', romaji: 'migi', meaning: 'Derecha', emoji: '➡️', script: 'hiragana', level: 2 },
  { id: 'h-tenki', kana: 'てんき', kanji: '天気', romaji: 'tenki', meaning: 'Clima', emoji: '⛅', script: 'hiragana', level: 2 },
  { id: 'h-megane', kana: 'めがね', kanji: '眼鏡', romaji: 'megane', meaning: 'Gafas', emoji: '👓', script: 'hiragana', level: 2 },
  { id: 'h-ocha', kana: 'おちゃ', kanji: 'お茶', romaji: 'ocha', meaning: 'Té verde', emoji: '🍵', script: 'hiragana', level: 2 },
  { id: 'h-otera', kana: 'おてら', kanji: 'お寺', romaji: 'otera', meaning: 'Templo budista', emoji: '🛕', script: 'hiragana', level: 2 },
  { id: 'h-osake', kana: 'おさけ', kanji: 'お酒', romaji: 'osake', meaning: 'Sake', emoji: '🍶', script: 'hiragana', level: 2 },
  { id: 'h-hidari', kana: 'ひだり', kanji: '左', romaji: 'hidari', meaning: 'Izquierda', emoji: '⬅️', script: 'hiragana', level: 2 },
  { id: 'h-deguchi', kana: 'でぐち', kanji: '出口', romaji: 'deguchi', meaning: 'Salida', emoji: '🚶', script: 'hiragana', level: 2 },
  { id: 'h-densha', kana: 'でんしゃ', kanji: '電車', romaji: 'densha', meaning: 'Tren', emoji: '🚃', script: 'hiragana', level: 2 },
  { id: 'h-onigiri', kana: 'おにぎり', kanji: '握飯', romaji: 'onigiri', meaning: 'Onigiri', emoji: '🍙', script: 'hiragana', level: 2 },
  { id: 'h-hikouki', kana: 'ひこうき', kanji: '飛行機', romaji: 'hikōki', meaning: 'Avión', emoji: '✈️', script: 'hiragana', level: 2 },
  { id: 'h-iriguchi', kana: 'いりぐち', kanji: '入口', romaji: 'iriguchi', meaning: 'Entrada', emoji: '🚪', script: 'hiragana', level: 2 },
  { id: 'h-chikatetsu', kana: 'ちかてつ', kanji: '地下鉄', romaji: 'chikatetsu', meaning: 'Metro', emoji: '🚇', script: 'hiragana', level: 2 },
  { id: 'h-kuukou', kana: 'くうこう', kanji: '空港', romaji: 'kūkō', meaning: 'Aeropuerto', emoji: '🛫', script: 'hiragana', level: 2 },

  // ================= HIRAGANA · NIVEL 3 (18 palabras · Viajero Experto) =================
  { id: 'h-hoshi', kana: 'ほし', kanji: '星', romaji: 'hoshi', meaning: 'Estrella', emoji: '⭐', script: 'hiragana', level: 3 },
  { id: 'h-jitensha', kana: 'じてんしゃ', kanji: '自転車', romaji: 'jitensha', meaning: 'Bicicleta', emoji: '🚲', script: 'hiragana', level: 3 },
  { id: 'h-kasa', kana: 'かさ', kanji: '傘', romaji: 'kasa', meaning: 'Paraguas', emoji: '☂️', script: 'hiragana', level: 3 },
  { id: 'h-shiro', kana: 'しろ', kanji: '城', romaji: 'shiro', meaning: 'Castillo', emoji: '🏯', script: 'hiragana', level: 3 },
  { id: 'h-sakura', kana: 'さくら', kanji: '桜', romaji: 'sakura', meaning: 'Cerezo', emoji: '🌺', script: 'hiragana', level: 3 },
  { id: 'h-tokei', kana: 'とけい', kanji: '時計', romaji: 'tokei', meaning: 'Reloj', emoji: '⌚', script: 'hiragana', level: 3 },
  { id: 'h-noriba', kana: 'のりば', kanji: '乗り場', romaji: 'noriba', meaning: 'Andén / Parada', emoji: '🚏', script: 'hiragana', level: 3 },
  { id: 'h-yoyaku', kana: 'よやく', kanji: '予約', romaji: 'yoyaku', meaning: 'Reserva', emoji: '📅', script: 'hiragana', level: 3 },
  { id: 'h-nimotsu', kana: 'にもつ', kanji: '荷物', romaji: 'nimotsu', meaning: 'Equipaje', emoji: '🧳', script: 'hiragana', level: 3 },
  { id: 'h-kusuri', kana: 'くすり', kanji: '薬', romaji: 'kusuri', meaning: 'Medicina', emoji: '💊', script: 'hiragana', level: 3 },
  { id: 'h-jinja', kana: 'じんじゃ', kanji: '神社', romaji: 'jinja', meaning: 'Santuario', emoji: '⛩️', script: 'hiragana', level: 3 },
  { id: 'h-ryokan', kana: 'りょかん', kanji: '旅館', romaji: 'ryokan', meaning: 'Posada Ryokan', emoji: '🏮', script: 'hiragana', level: 3 },
  { id: 'h-onsen', kana: 'おんせん', kanji: '温泉', romaji: 'onsen', meaning: 'Aguas termales', emoji: '♨️', script: 'hiragana', level: 3 },
  { id: 'h-omiyage', kana: 'おみやげ', kanji: 'お土産', romaji: 'omiyage', meaning: 'Souvenir', emoji: '🎁', script: 'hiragana', level: 3 },
  { id: 'h-byouin', kana: 'びょういん', kanji: '病院', romaji: 'byōin', meaning: 'Hospital', emoji: '🏥', script: 'hiragana', level: 3 },
  { id: 'h-keisatsu', kana: 'けいさつ', kanji: '警察', romaji: 'keisatsu', meaning: 'Policía', emoji: '🚓', script: 'hiragana', level: 3 },
  { id: 'h-asagohan', kana: 'あさごはん', kanji: '朝ご飯', romaji: 'asagohan', meaning: 'Desayuno', emoji: '🥐', script: 'hiragana', level: 3 },
  { id: 'h-shinkansen', kana: 'しんかんせん', kanji: '新幹線', romaji: 'shinkansen', meaning: 'Tren bala', emoji: '🚅', script: 'hiragana', level: 3 },

  // ================= KATAKANA · NIVEL 1 (16 palabras · Viaje básico) =================
  { id: 'k-basu', kana: 'バス', romaji: 'basu', meaning: 'Autobús', emoji: '🚌', script: 'katakana', level: 1 },
  { id: 'k-pan', kana: 'パン', romaji: 'pan', meaning: 'Pan', emoji: '🍞', script: 'katakana', level: 1 },
  { id: 'k-doa', kana: 'ドア', romaji: 'doa', meaning: 'Puerta', emoji: '🚪', script: 'katakana', level: 1 },
  { id: 'k-kafe', kana: 'カフェ', romaji: 'kafe', meaning: 'Cafetería', emoji: '🧋', script: 'katakana', level: 1 },
  { id: 'k-kare', kana: 'カレー', romaji: 'karē', meaning: 'Curry japonés', emoji: '🍛', script: 'katakana', level: 1 },
  { id: 'k-kado', kana: 'カード', romaji: 'kādo', meaning: 'Tarjeta', emoji: '💳', script: 'katakana', level: 1 },
  { id: 'k-mappu', kana: 'マップ', romaji: 'mappu', meaning: 'Mapa turístico', emoji: '🗺️', script: 'katakana', level: 1 },
  { id: 'k-kamera', kana: 'カメラ', romaji: 'kamera', meaning: 'Cámara', emoji: '📷', script: 'katakana', level: 1 },
  { id: 'k-hoteru', kana: 'ホテル', romaji: 'hoteru', meaning: 'Hotel', emoji: '🏨', script: 'katakana', level: 1 },
  { id: 'k-toire', kana: 'トイレ', romaji: 'toire', meaning: 'Baño', emoji: '🚻', script: 'katakana', level: 1 },
  { id: 'k-banana', kana: 'バナナ', romaji: 'banana', meaning: 'Plátano', emoji: '🍌', script: 'katakana', level: 1 },
  { id: 'k-menyu', kana: 'メニュー', romaji: 'menyū', meaning: 'Menú / Carta', emoji: '📋', script: 'katakana', level: 1 },
  { id: 'k-ramen', kana: 'ラーメン', romaji: 'rāmen', meaning: 'Ramen', emoji: '🍜', script: 'katakana', level: 1 },
  { id: 'k-kohi', kana: 'コーヒー', romaji: 'kōhī', meaning: 'Café', emoji: '☕', script: 'katakana', level: 1 },
  { id: 'k-takushi', kana: 'タクシー', romaji: 'takushī', meaning: 'Taxi', emoji: '🚕', script: 'katakana', level: 1 },
  { id: 'k-konbini', kana: 'コンビニ', romaji: 'konbini', meaning: 'Tienda 24h', emoji: '🏪', script: 'katakana', level: 1 },

  // ================= KATAKANA · NIVEL 2 (16 palabras · Hotel, Compras & Tren) =================
  { id: 'k-sumaho', kana: 'スマホ', romaji: 'sumaho', meaning: 'Móvil', emoji: '📱', script: 'katakana', level: 2 },
  { id: 'k-keki', kana: 'ケーキ', romaji: 'kēki', meaning: 'Pastel', emoji: '🍰', script: 'katakana', level: 2 },
  { id: 'k-terebi', kana: 'テレビ', romaji: 'terebi', meaning: 'Televisor', emoji: '📺', script: 'katakana', level: 2 },
  { id: 'k-homu', kana: 'ホーム', romaji: 'hōmu', meaning: 'Andén tren', emoji: '🚉', script: 'katakana', level: 2 },
  { id: 'k-taoru', kana: 'タオル', romaji: 'taoru', meaning: 'Toalla', emoji: '🧻', script: 'katakana', level: 2 },
  { id: 'k-gaido', kana: 'ガイド', romaji: 'gaido', meaning: 'Guía turístico', emoji: '🧭', script: 'katakana', level: 2 },
  { id: 'k-robi', kana: 'ロビー', romaji: 'robī', meaning: 'Vestíbulo', emoji: '🛋️', script: 'katakana', level: 2 },
  { id: 'k-chiketto', kana: 'チケット', romaji: 'chiketto', meaning: 'Boleto', emoji: '🎫', script: 'katakana', level: 2 },
  { id: 'k-jusu', kana: 'ジュース', romaji: 'jūsu', meaning: 'Zumo', emoji: '🧃', script: 'katakana', level: 2 },
  { id: 'k-furonto', kana: 'フロント', romaji: 'furonto', meaning: 'Recepción', emoji: '🛎️', script: 'katakana', level: 2 },
  { id: 'k-supa', kana: 'スーパー', romaji: 'sūpā', meaning: 'Supermercado', emoji: '🛒', script: 'katakana', level: 2 },
  { id: 'k-reshito', kana: 'レシート', romaji: 'reshīto', meaning: 'Recibo / Ticket', emoji: '🧾', script: 'katakana', level: 2 },
  { id: 'k-kupon', kana: 'クーポン', romaji: 'kūpon', meaning: 'Cupón', emoji: '🏷️', script: 'katakana', level: 2 },
  { id: 'k-rokka', kana: 'ロッカー', romaji: 'rokkā', meaning: 'Taquilla', emoji: '🗄️', script: 'katakana', level: 2 },
  { id: 'k-pasupoto', kana: 'パスポート', romaji: 'pasupōto', meaning: 'Pasaporte', emoji: '🛂', script: 'katakana', level: 2 },
  { id: 'k-resutoran', kana: 'レストラン', romaji: 'resutoran', meaning: 'Restaurante', emoji: '🍽️', script: 'katakana', level: 2 },

  // ================= KATAKANA · NIVEL 3 (16 palabras · Turismo Avanzado) =================
  { id: 'k-biiru', kana: 'ビール', romaji: 'bīru', meaning: 'Cerveza', emoji: '🍺', script: 'katakana', level: 3 },
  { id: 'k-sarada', kana: 'サラダ', romaji: 'sarada', meaning: 'Ensalada', emoji: '🥗', script: 'katakana', level: 3 },
  { id: 'k-aisu', kana: 'アイス', romaji: 'aisu', meaning: 'Helado', emoji: '🍦', script: 'katakana', level: 3 },
  { id: 'k-suika', kana: 'スイカ', romaji: 'suika', meaning: 'Sandía / Suica', emoji: '🍉', script: 'katakana', level: 3 },
  { id: 'k-chekku', kana: 'チェック', romaji: 'chekku', meaning: 'Check-in / Pago', emoji: '✅', script: 'katakana', level: 3 },
  { id: 'k-shatoru', kana: 'シャトル', romaji: 'shatoru', meaning: 'Bus lanzadera', emoji: '🚐', script: 'katakana', level: 3 },
  { id: 'k-depato', kana: 'デパート', romaji: 'depāto', meaning: 'Gran almacén', emoji: '🏬', script: 'katakana', level: 3 },
  { id: 'k-pasokon', kana: 'パソコン', romaji: 'pasokon', meaning: 'Ordenador', emoji: '💻', script: 'katakana', level: 3 },
  { id: 'k-terasu', kana: 'テラス', romaji: 'terasu', meaning: 'Terraza', emoji: '🪴', script: 'katakana', level: 3 },
  { id: 'k-sento', kana: 'セント', romaji: 'sento', meaning: 'Centro / Baño', emoji: '🛁', script: 'katakana', level: 3 },
  { id: 'k-konsento', kana: 'コンセント', romaji: 'konsento', meaning: 'Enchufe', emoji: '🔌', script: 'katakana', level: 3 },
  { id: 'k-rentaka', kana: 'レンタカー', romaji: 'rentakā', meaning: 'Coche alquiler', emoji: '🚙', script: 'katakana', level: 3 },
  { id: 'k-taminaru', kana: 'ターミナル', romaji: 'tāminaru', meaning: 'Terminal', emoji: '🏢', script: 'katakana', level: 3 },
  { id: 'k-hanbaga', kana: 'ハンバーガー', romaji: 'hanbāgā', meaning: 'Hamburguesa', emoji: '🍔', script: 'katakana', level: 3 },
  { id: 'k-sutsukesu', kana: 'スーツケース', romaji: 'sūtsukēsu', meaning: 'Maleta viaje', emoji: '🧳', script: 'katakana', level: 3 },
  { id: 'k-gaidobukku', kana: 'ガイドブック', romaji: 'gaidobukku', meaning: 'Guía de viaje', emoji: '📘', script: 'katakana', level: 3 },
  { id: 'k-erebeta', kana: 'エレベーター', romaji: 'erebētā', meaning: 'Ascensor', emoji: '🛗', script: 'katakana', level: 3 },
  { id: 'k-esukareta', kana: 'エスカレーター', romaji: 'esukarētā', meaning: 'Escalera mec.', emoji: '🪜', script: 'katakana', level: 3 },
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
