import { GAME_CONFIG } from './config';
import { KANA_BANK } from './data/kana';
import { WORDS_BANK } from './data/words';
import type {
  PracticeConfig,
  PracticeForgeTile,
  PracticeSessionState,
  PracticeWarmupSummary,
  WordEntry,
  WordScript,
} from './types';

function shuffleCopy<T>(items: readonly T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

const LOOKALIKE_GROUPS: readonly (readonly string[])[] = [
  ['シ', 'ツ', 'ソ', 'ン', 'ノ'],
  ['ク', 'ケ', 'タ', 'ワ', 'ウ', 'フ'],
  ['コ', 'ユ', 'ヨ', 'ニ', 'エ'],
  ['ア', 'マ', 'ム', 'ヤ'],
  ['チ', 'テ', 'ナ', 'メ', 'ヌ'],
  ['レ', 'ル', 'ハ', 'ヘ', 'リ'],
  ['ロ', 'カ', '力', 'セ', 'ヒ'],
  ['わ', 'れ', 'ね'],
  ['ぬ', 'め', 'の'],
  ['は', 'ほ', 'ま', 'よ'],
  ['る', 'ろ', 'そ', 'て'],
  ['さ', 'き', 'ち', 'ら'],
  ['あ', 'お', 'す', 'む'],
  ['い', 'り', 'こ', 'に'],
  ['う', 'つ', 'く', 'へ'],
];

const LOOKALIKE_MAP = new Map<string, string[]>();
for (const group of LOOKALIKE_GROUPS) {
  for (const ch of group) {
    const existing = LOOKALIKE_MAP.get(ch) ?? [];
    for (const other of group) {
      if (other !== ch && !existing.includes(other)) {
        existing.push(other);
      }
    }
    LOOKALIKE_MAP.set(ch, existing);
  }
}

export const KANA_CHAR_ROMAJI: Readonly<Record<string, string>> = {
  // Hiragana básico
  あ: 'a', い: 'i', う: 'u', え: 'e', お: 'o',
  か: 'ka', き: 'ki', く: 'ku', け: 'ke', こ: 'ko',
  さ: 'sa', し: 'shi', す: 'su', せ: 'se', そ: 'so',
  た: 'ta', ち: 'chi', つ: 'tsu', て: 'te', と: 'to',
  な: 'na', に: 'ni', ぬ: 'nu', ね: 'ne', の: 'no',
  は: 'ha', ひ: 'hi', ふ: 'fu', へ: 'he', ほ: 'ho',
  ま: 'ma', み: 'mi', む: 'mu', め: 'me', も: 'mo',
  や: 'ya', ゆ: 'yu', よ: 'yo',
  ら: 'ra', り: 'ri', る: 'ru', れ: 're', ろ: 'ro',
  わ: 'wa', を: 'wo', ん: 'n',
  // Hiragana dakuten / handakuten
  が: 'ga', ぎ: 'gi', ぐ: 'gu', げ: 'ge', ご: 'go',
  ざ: 'za', じ: 'ji', ず: 'zu', ぜ: 'ze', ぞ: 'zo',
  だ: 'da', ぢ: 'ji', づ: 'zu', で: 'de', ど: 'do',
  ば: 'ba', び: 'bi', ぶ: 'bu', べ: 'be', ぼ: 'bo',
  ぱ: 'pa', ぴ: 'pi', ぷ: 'pu', ぺ: 'pe', ぽ: 'po',
  // Hiragana pequeño
  っ: 'doble', ゃ: 'ya', ゅ: 'yu', ょ: 'yo',
  // Katakana básico
  ア: 'a', イ: 'i', ウ: 'u', エ: 'e', オ: 'o',
  カ: 'ka', キ: 'ki', ク: 'ku', ケ: 'ke', コ: 'ko',
  サ: 'sa', シ: 'shi', ス: 'su', セ: 'se', ソ: 'so',
  タ: 'ta', チ: 'chi', ツ: 'tsu', テ: 'te', ト: 'to',
  ナ: 'na', ニ: 'ni', ヌ: 'nu', ネ: 'ne', ノ: 'no',
  ハ: 'ha', ヒ: 'hi', フ: 'fu', ヘ: 'he', ホ: 'ho',
  マ: 'ma', ミ: 'mi', ム: 'mu', メ: 'me', モ: 'mo',
  ヤ: 'ya', ユ: 'yu', ヨ: 'yo',
  ラ: 'ra', リ: 'ri', ル: 'ru', レ: 're', ロ: 'ro',
  ワ: 'wa', ヲ: 'wo', ン: 'n',
  // Katakana dakuten / handakuten
  ガ: 'ga', ギ: 'gi', グ: 'gu', ゲ: 'ge', ゴ: 'go',
  ザ: 'za', ジ: 'ji', ズ: 'zu', ゼ: 'ze', ゾ: 'zo',
  ダ: 'da', ヂ: 'ji', ヅ: 'zu', デ: 'de', ド: 'do',
  バ: 'ba', ビ: 'bi', ブ: 'bu', ベ: 'be', ボ: 'bo',
  パ: 'pa', ピ: 'pi', プ: 'pu', ペ: 'pe', ポ: 'po',
  // Katakana pequeño y alargador
  ッ: 'doble', ャ: 'ya', ュ: 'yu', ョ: 'yo',
  ァ: 'a', ィ: 'i', ゥ: 'u', ェ: 'e', ォ: 'o',
  ー: '—',
};

const SPECIAL_SMALL_OR_DASH = new Set(['っ', 'ゃ', 'ゅ', 'ょ', 'ッ', 'ャ', 'ュ', 'ョ', 'ァ', 'ィ', 'ゥ', 'ェ', 'ォ', 'ー']);

export function getSlotRomajiLabels(kana: string): string[] {
  return Array.from(kana).map((ch) => KANA_CHAR_ROMAJI[ch] ?? ch);
}

export function findWordByKana(kana: string): WordEntry | undefined {
  return WORDS_BANK.find((w) => w.kana === kana);
}

/** Palabras reales de 2–4 sílabas puras (sin っ/ー/pequeñas) ideales para forjar desde Letras Kana */
function isCleanSyllableWord(w: WordEntry): boolean {
  const chars = Array.from(w.kana);
  if (chars.length < 2 || chars.length > 4) return false;
  return chars.every((ch) => !SPECIAL_SMALL_OR_DASH.has(ch));
}

export function createDefaultPracticeConfig(): PracticeConfig {
  return {
    content: 'words',
    drill: 'guided',
    scriptFilter: 'both',
    levelFilter: 'all',
    panelPrompt: 'romaji',
  };
}

/**
 * Devuelve todos los elementos filtrados según la configuración del Dojo.
 * Si el filtro es 'weak' pero no hay fallos en esa categoría, hace fallback limpio
 * al banco completo de ese contenido/silabario.
 */
export function getPracticePool(
  config: PracticeConfig,
  weakIds: readonly string[]
): { pool: WordEntry[]; usingWeakFallback: boolean } {
  // En "Forja de Sellos" SIEMPRE construimos palabras reales con icono y significado:
  // si eligió "Letras Kana", seleccionamos palabras reales de 2–4 sílabas puras del silabario elegido
  if (config.drill === 'forge' && config.content === 'kana') {
    const syllableWords = WORDS_BANK.filter(
      (w) =>
        isCleanSyllableWord(w) &&
        (config.scriptFilter === 'both' || w.script === config.scriptFilter)
    );
    if (config.levelFilter === 'weak') {
      const weakSet = new Set(weakIds);
      const weakMatches = syllableWords.filter((w) => weakSet.has(w.id));
      if (weakMatches.length > 0) {
        return { pool: weakMatches, usingWeakFallback: false };
      }
      return { pool: syllableWords, usingWeakFallback: true };
    }
    if (config.levelFilter === 1 || config.levelFilter === 2) {
      const byLvl = syllableWords.filter((w) => w.level === config.levelFilter);
      if (byLvl.length > 0) return { pool: byLvl, usingWeakFallback: false };
    }
    return { pool: syllableWords, usingWeakFallback: false };
  }

  const baseBank = config.content === 'kana' ? KANA_BANK : WORDS_BANK;
  const byScript =
    config.scriptFilter === 'both'
      ? [...baseBank]
      : baseBank.filter((entry) => entry.script === config.scriptFilter);

  if (config.levelFilter === 'weak') {
    const weakSet = new Set(weakIds);
    const weakMatches = byScript.filter((entry) => weakSet.has(entry.id));
    if (weakMatches.length > 0) {
      return { pool: weakMatches, usingWeakFallback: false };
    }
    return { pool: byScript, usingWeakFallback: true };
  }

  if (config.levelFilter === 'all') {
    return { pool: byScript, usingWeakFallback: false };
  }

  const byLevel = byScript.filter((entry) => entry.level === config.levelFilter);
  if (byLevel.length > 0) {
    return { pool: byLevel, usingWeakFallback: false };
  }

  // En modo Kana solo existen niveles 1 y 2; si el filtro era 3, devolver todos
  return { pool: byScript, usingWeakFallback: false };
}

export function countWeakItemsForConfig(
  config: Pick<PracticeConfig, 'content' | 'scriptFilter'>,
  weakIds: readonly string[]
): number {
  const baseBank = config.content === 'kana' ? KANA_BANK : WORDS_BANK;
  const weakSet = new Set(weakIds);
  return baseBank.filter(
    (entry) =>
      weakSet.has(entry.id) &&
      (config.scriptFilter === 'both' || entry.script === config.scriptFilter)
  ).length;
}

export function countMasteredForContent(
  content: PracticeConfig['content'],
  masteredIds: readonly string[]
): { mastered: number; total: number } {
  const baseBank = content === 'kana' ? KANA_BANK : WORDS_BANK;
  const masteredSet = new Set(masteredIds);
  let mastered = 0;
  for (const item of baseBank) {
    if (masteredSet.has(item.id)) mastered += 1;
  }
  return { mastered, total: baseBank.length };
}

/**
 * Selecciona el próximo elemento a entrenar:
 * 1) Prioriza elementos en la cola de repaso tras `PRACTICE_REVIEW_GAP` turnos.
 * 2) Luego prioriza elementos aún no dominados que no hayan salido recientemente.
 * 3) Por último elige del resto del pool evitando repetir el inmediatamente anterior.
 */
export function pickNextPracticeEntry(params: {
  pool: readonly WordEntry[];
  reviewQueue: readonly string[];
  turnsSinceReview: number;
  recentIds: readonly string[];
  masteredIds: readonly string[];
  excludeId?: string;
}): { entry: WordEntry; fromReview: boolean } {
  const { pool, reviewQueue, turnsSinceReview, recentIds, masteredIds, excludeId } = params;
  const poolById = new Map(pool.map((e) => [e.id, e]));

  // 1) Repaso espaciado si ya pasaron suficientes turnos
  if (reviewQueue.length > 0 && turnsSinceReview >= GAME_CONFIG.PRACTICE_REVIEW_GAP) {
    for (const revId of reviewQueue) {
      if (revId === excludeId) continue;
      const found = poolById.get(revId);
      if (found) {
        return { entry: found, fromReview: true };
      }
    }
  }

  const recentSet = new Set(recentIds);
  const masteredSet = new Set(masteredIds);

  // 2) Elementos no dominados y no recientes
  const freshUnmastered = pool.filter(
    (e) => e.id !== excludeId && !recentSet.has(e.id) && !masteredSet.has(e.id)
  );
  if (freshUnmastered.length > 0) {
    return {
      entry: freshUnmastered[Math.floor(Math.random() * freshUnmastered.length)],
      fromReview: false,
    };
  }

  // 3) Elementos no recientes
  const nonRecent = pool.filter((e) => e.id !== excludeId && !recentSet.has(e.id));
  if (nonRecent.length > 0) {
    return {
      entry: nonRecent[Math.floor(Math.random() * nonRecent.length)],
      fromReview: false,
    };
  }

  // 4) Cualquiera distinto del último
  const notExcluded = pool.filter((e) => e.id !== excludeId);
  const finalPool = notExcluded.length > 0 ? notExcluded : pool;
  return {
    entry: finalPool[Math.floor(Math.random() * finalPool.length)],
    fromReview: false,
  };
}

/**
 * Construye 4 opciones equilibradas para Sellos Guiados y Prueba de 10 Sellos.
 */
export function buildPracticeOptions(
  target: WordEntry,
  content: PracticeConfig['content']
): WordEntry[] {
  const fullBank = content === 'kana' ? KANA_BANK : WORDS_BANK;
  const distractors: WordEntry[] = [];
  const usedIds = new Set<string>([target.id]);
  const usedKana = new Set<string>([target.kana]);

  const tryPick = (candidates: readonly WordEntry[], maxTotal: number): void => {
    for (const c of shuffleCopy(candidates)) {
      if (distractors.length >= maxTotal) break;
      if (usedIds.has(c.id) || usedKana.has(c.kana)) continue;
      usedIds.add(c.id);
      usedKana.add(c.kana);
      distractors.push(c);
    }
  };

  if (content === 'kana') {
    // 1 distractor visualmente parecido si existe (ideal para entrenar el ojo)
    const lookalikes = LOOKALIKE_MAP.get(target.kana) ?? [];
    if (lookalikes.length > 0) {
      tryPick(
        fullBank.filter((k) => k.script === target.script && lookalikes.includes(k.kana)),
        1
      );
    }
    // 1 distractor de la misma fila fonética
    if (target.kanaRow) {
      tryPick(
        fullBank.filter((k) => k.script === target.script && k.kanaRow === target.kanaRow),
        2
      );
    }
    // Completa con el mismo silabario
    tryPick(
      fullBank.filter((k) => k.script === target.script),
      GAME_CONFIG.DISTRACTOR_COUNT
    );
  } else {
    // Palabras del mismo script y longitud ±1
    tryPick(
      fullBank.filter(
        (w) =>
          w.script === target.script &&
          Math.abs(w.length - target.length) <= GAME_CONFIG.TARGET_LENGTH_WINDOW
      ),
      GAME_CONFIG.DISTRACTOR_COUNT
    );
    // Fallback relajado por script
    if (distractors.length < GAME_CONFIG.DISTRACTOR_COUNT) {
      tryPick(
        fullBank.filter((w) => w.script === target.script),
        GAME_CONFIG.DISTRACTOR_COUNT
      );
    }
  }

  return shuffleCopy([target, ...distractors]);
}

function getScriptCharacterPool(script: WordScript): { char: string; romaji: string }[] {
  return KANA_BANK.filter((k) => k.script === script).map((k) => ({
    char: k.kana,
    romaji: k.romaji,
  }));
}

/**
 * Construye un desafío de "Forja de Sellos" siempre basado en una palabra real con icono y significado:
 * descompone `target.kana` en caracteres individuales + fichas señuelo parecidas del mismo silabario,
 * y entrega las etiquetas Romaji de cada ranura (ej. `みず` → `['mi', 'zu']`).
 */
export function buildForgeChallenge(params: {
  target: WordEntry;
  pool: readonly WordEntry[];
  content: PracticeConfig['content'];
}): {
  expectedChars: string[];
  slotLabels: string[];
  sequenceEntries: WordEntry[];
  tiles: PracticeForgeTile[];
} {
  const { target } = params;
  const expectedChars = Array.from(target.kana);
  const slotLabels = getSlotRomajiLabels(target.kana);
  const charPool = getScriptCharacterPool(target.script);
  const romajiByChar = new Map(charPool.map((c) => [c.char, c.romaji]));

  const tiles: PracticeForgeTile[] = expectedChars.map((ch, idx) => ({
    tileId: `ft-t-${idx}-${ch}`,
    char: ch,
    romaji: KANA_CHAR_ROMAJI[ch] ?? romajiByChar.get(ch),
    used: false,
  }));

  // Máximo 10 fichas totales para que la bandeja 2x4 o 2x5 sea súper clara en móvil y escritorio
  const maxTiles = Math.max(
    expectedChars.length + 3,
    Math.min(10, expectedChars.length + GAME_CONFIG.PRACTICE_FORGE_EXTRA_TILES)
  );
  const decoysNeeded = Math.max(2, maxTiles - expectedChars.length);

  const usedDecoyChars = new Set<string>(expectedChars);
  const lookalikeCandidates: string[] = [];
  for (const ch of expectedChars) {
    for (const lk of LOOKALIKE_MAP.get(ch) ?? []) {
      if (!usedDecoyChars.has(lk) && romajiByChar.has(lk) && !lookalikeCandidates.includes(lk)) {
        lookalikeCandidates.push(lk);
      }
    }
  }

  let added = 0;
  for (const lk of shuffleCopy(lookalikeCandidates)) {
    if (added >= Math.min(2, decoysNeeded)) break;
    usedDecoyChars.add(lk);
    tiles.push({
      tileId: `ft-d-${added}-${lk}`,
      char: lk,
      romaji: KANA_CHAR_ROMAJI[lk] ?? romajiByChar.get(lk),
      used: false,
    });
    added += 1;
  }

  for (const item of shuffleCopy(charPool)) {
    if (added >= decoysNeeded) break;
    if (usedDecoyChars.has(item.char)) continue;
    usedDecoyChars.add(item.char);
    tiles.push({
      tileId: `ft-d-${added}-${item.char}`,
      char: item.char,
      romaji: item.romaji,
      used: false,
    });
    added += 1;
  }

  return {
    expectedChars,
    slotLabels,
    sequenceEntries: [target],
    tiles: shuffleCopy(tiles),
  };
}

export function buildPracticeHint(session: PracticeSessionState): string {
  const { target, config, forgeExpectedChars, forgeSelectedTileIds } = session;
  const scriptName = target.script === 'hiragana' ? 'Hiragana' : 'Katakana';

  if (config.drill === 'forge') {
    const nextIdx = forgeSelectedTileIds.length;
    if (nextIdx < forgeExpectedChars.length) {
      const nextChar = forgeExpectedChars[nextIdx];
      const nextRomaji = session.forgeSlotLabels[nextIdx] ?? '';
      return `💡 Siguiente letra (#${nextIdx + 1}): «${nextChar}» (${nextRomaji}) · Significa ${target.emoji} ${target.meaning}`;
    }
    return `💡 Palabra: ${target.kana} (${target.romaji}) — ${target.emoji} ${target.meaning}`;
  }

  if (config.content === 'kana') {
    const rowLabel = target.kanaRow ? `fila «${target.kanaRow.toUpperCase()}»` : 'silabario básico';
    return `💡 ${scriptName} (${rowLabel}) · Equivalente ${target.meaning}`;
  }

  const firstChar = Array.from(target.kana)[0] || '';
  return `💡 ${scriptName} (${target.length} letras) · Empieza por «${firstChar}» · Romaji: ${target.romaji}`;
}

export function computeWarmupSummary(session: PracticeSessionState): PracticeWarmupSummary {
  const totalSeals = GAME_CONFIG.PRACTICE_WARMUP_TOTAL_SEALS;
  const correctCount = session.correctCount;
  const accuracyPct = Math.round((correctCount / Math.max(1, totalSeals)) * 100);
  const avgSecPerSeal = Number(
    (session.totalResponseSec / Math.max(1, session.completedCount)).toFixed(1)
  );

  let rankTitle = 'Aprendiz del Dojo';
  let rankEmoji = '🌱';
  if (accuracyPct >= 90 && avgSecPerSeal <= 3.5) {
    rankTitle = 'Maestro del Sello';
    rankEmoji = '🏯';
  } else if (accuracyPct >= 80) {
    rankTitle = 'Exorcista Preparado';
    rankEmoji = '🔥';
  } else if (accuracyPct >= 60) {
    rankTitle = 'Discípulo Constante';
    rankEmoji = '🎋';
  }

  return {
    totalSeals,
    correctCount,
    accuracyPct,
    avgSecPerSeal,
    bestStreak: session.bestStreak,
    rankTitle,
    rankEmoji,
    xpEarned: GAME_CONFIG.PRACTICE_WARMUP_XP,
  };
}
