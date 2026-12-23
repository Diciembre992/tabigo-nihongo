import { GAME_CONFIG } from './config';
import { KANA_BANK } from './data/kana';
import { WORDS_BANK } from './data/words';
import type {
  GameMode,
  KanaScriptFilter,
  PanelBoardState,
  PanelPromptStyle,
  PanelTileState,
  PracticeConfig,
  WordEntry,
  WordLevel,
} from './types';

function shuffleCopy<T>(items: readonly T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function isPanelGameMode(mode: GameMode): boolean {
  return mode === 'panels_words' || mode === 'panels_kana';
}

/**
 * Curva de dificultad del modo Develar Paneles en combate normal:
 * - Palabras: comienza en Romaji -> avanza a Katakana (y Hiragana) -> culmina en Kanji.
 * - Letras: comienza en Hiragana -> Katakana -> Cruce Hiragana ↔ Katakana en jefes.
 */
export function resolveBattlePanelPromptStyle(
  mode: GameMode,
  templeNumber: number,
  yokaiIndex: number,
  kanaScriptFilter: KanaScriptFilter
): PanelPromptStyle {
  if (mode === 'panels_kana') {
    if (yokaiIndex >= 3) return 'kana_cross';
    if (kanaScriptFilter === 'hiragana') return 'hiragana';
    if (kanaScriptFilter === 'katakana') return 'katakana';
    if (templeNumber === 1) {
      return yokaiIndex <= 1 ? 'hiragana' : 'katakana';
    }
    return yokaiIndex % 2 === 0 ? 'katakana' : 'hiragana';
  }

  // Modo Paneles · Palabras
  if (templeNumber === 1) {
    if (yokaiIndex <= 1) return 'romaji';
    if (yokaiIndex === 2) return 'katakana';
    return 'kanji';
  }
  if (templeNumber === 2) {
    if (yokaiIndex === 0) return 'hiragana';
    if (yokaiIndex <= 2) return 'katakana';
    return 'kanji';
  }
  // Templo III+
  return yokaiIndex <= 1 ? 'katakana' : 'kanji';
}

export function resolvePracticePanelPromptStyle(config: PracticeConfig): PanelPromptStyle {
  if (config.content === 'kana') {
    if (config.scriptFilter === 'hiragana') return 'hiragana';
    if (config.scriptFilter === 'katakana') return 'katakana';
    return Math.random() < 0.5 ? 'hiragana' : 'katakana';
  }
  if (config.panelPrompt === 'mixed') {
    const options: PanelPromptStyle[] = ['romaji', 'hiragana', 'katakana', 'kanji'];
    return options[Math.floor(Math.random() * options.length)];
  }
  return config.panelPrompt;
}

export function getPromptStyleBadge(style: PanelPromptStyle): string {
  switch (style) {
    case 'romaji':
      return 'ROMAJI';
    case 'hiragana':
      return 'HIRAGANA';
    case 'katakana':
      return 'KATAKANA';
    case 'kanji':
      return 'KANJI';
    case 'kana_cross':
      return 'CRUCE KANA';
  }
}

export function buildPanelBoard(params: {
  content: 'words' | 'kana';
  promptStyle: PanelPromptStyle;
  allowedLevels?: readonly WordLevel[];
  weakIds?: readonly string[];
  onlyWeak?: boolean;
  recentIds: readonly string[];
  excludeId?: string;
  isPractice: boolean;
  templeNumber?: number;
  kanaScriptFilter?: KanaScriptFilter;
}): PanelBoardState {
  const {
    content,
    promptStyle,
    allowedLevels,
    weakIds = [],
    onlyWeak = false,
    recentIds,
    excludeId,
    isPractice,
    templeNumber = 1,
    kanaScriptFilter = 'both',
  } = params;

  const levelSet = allowedLevels ? new Set(allowedLevels) : null;
  const weakSet = new Set(weakIds);
  const recentSet = new Set(recentIds);

  // 1) Banco elegible para elegir la palabra/letra objetivo
  let fullCompatible: WordEntry[];
  if (content === 'kana') {
    const targetScript =
      promptStyle === 'hiragana'
        ? 'hiragana'
        : promptStyle === 'katakana'
        ? 'katakana'
        : kanaScriptFilter === 'both'
        ? Math.random() < 0.5
          ? 'hiragana'
          : 'katakana'
        : kanaScriptFilter;
    fullCompatible = KANA_BANK.filter((k) => k.script === targetScript);
  } else {
    if (promptStyle === 'kanji') {
      fullCompatible = WORDS_BANK.filter((w) => Boolean(w.kanji));
    } else if (promptStyle === 'katakana') {
      fullCompatible = WORDS_BANK.filter((w) => w.script === 'katakana');
    } else if (promptStyle === 'hiragana') {
      fullCompatible = WORDS_BANK.filter((w) => w.script === 'hiragana');
    } else {
      fullCompatible = [...WORDS_BANK];
    }
  }

  let candidatePool = fullCompatible;
  if (onlyWeak) {
    const weakPool = fullCompatible.filter((e) => weakSet.has(e.id));
    if (weakPool.length > 0) candidatePool = weakPool;
  } else if (levelSet) {
    const byLvl = fullCompatible.filter((e) => levelSet.has(e.level));
    if (byLvl.length > 0) candidatePool = byLvl;
  }

  const freshPool = candidatePool.filter((e) => e.id !== excludeId && !recentSet.has(e.id));
  const fallbackPool = candidatePool.filter((e) => e.id !== excludeId);
  const pickFrom = freshPool.length > 0 ? freshPool : fallbackPool.length > 0 ? fallbackPool : fullCompatible;
  const target = pickFrom[Math.floor(Math.random() * pickFrom.length)];

  // 2) Elegir 8 distractores con dibujos (emoji) o letras (kana) estrictamente únicos
  const needed = GAME_CONFIG.PANELS_GRID_SIZE - 1;
  const distractors: WordEntry[] = [];
  const usedIds = new Set<string>([target.id]);
  const usedVisualKeys = new Set<string>([content === 'words' ? target.emoji : target.kana]);

  const distractorSource =
    content === 'kana'
      ? KANA_BANK.filter((k) => k.script === target.script)
      : [...fullCompatible, ...WORDS_BANK];

  for (const item of shuffleCopy(distractorSource)) {
    if (distractors.length >= needed) break;
    if (usedIds.has(item.id)) continue;
    const visualKey = content === 'words' ? item.emoji : item.kana;
    if (usedVisualKeys.has(visualKey)) continue;
    usedIds.add(item.id);
    usedVisualKeys.add(visualKey);
    distractors.push(item);
  }

  const allEntries = shuffleCopy([target, ...distractors]);
  const tiles: PanelTileState[] = allEntries.map((entry, index) => ({
    index,
    entry,
    status: 'hidden',
  }));

  // 3) Construir el texto de arriba según estilo de dificultad
  let promptLabel = target.romaji.toUpperCase();
  let promptSublabel = 'ROMAJI · Enlaza con su dibujo entre los 9 paneles';

  if (content === 'kana') {
    if (promptStyle === 'kana_cross') {
      promptLabel = target.counterpart || target.romaji.toUpperCase();
      promptSublabel =
        target.script === 'hiragana'
          ? 'CRUCE · Enlaza con su equivalente HIRAGANA (あ)'
          : 'CRUCE · Enlaza con su equivalente KATAKANA (ア)';
    } else if (target.script === 'hiragana') {
      promptLabel = target.romaji.toUpperCase();
      promptSublabel = 'HIRAGANA (あ) · Enlaza el sonido con su letra';
    } else {
      promptLabel = target.romaji.toUpperCase();
      promptSublabel = 'KATAKANA (ア) · Enlaza el sonido con su letra';
    }
  } else {
    switch (promptStyle) {
      case 'romaji':
        promptLabel = target.romaji.toUpperCase();
        promptSublabel = 'ROMAJI · Toca el dibujo correcto entre los 9 paneles';
        break;
      case 'hiragana':
        promptLabel = target.kana;
        promptSublabel = 'HIRAGANA · Toca el dibujo correcto entre los 9 paneles';
        break;
      case 'katakana':
        promptLabel = target.kana;
        promptSublabel = 'KATAKANA · Toca el dibujo correcto entre los 9 paneles';
        break;
      case 'kanji':
        promptLabel = target.kanji || target.kana;
        promptSublabel = 'KANJI · Toca el dibujo correcto entre los 9 paneles';
        break;
      default:
        promptLabel = target.kana;
        promptSublabel = 'Toca el dibujo correcto entre los 9 paneles';
        break;
    }
  }

  return {
    target,
    promptStyle,
    promptLabel,
    promptSublabel,
    content,
    tiles,
    romajiRevealed: promptStyle === 'romaji',
    hintRevealed: false,
    hintText: null,
    audioUsedCount: 0,
    wrongFlipsInRound: 0,
    elapsedSec: 0,
  };
}
