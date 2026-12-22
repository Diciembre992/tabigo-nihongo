import type { GameSaveData, GameThemeMode, ThemePalette } from './types';

export const GAME_META = {
  id: 'tabigo-exorcist',
  title: 'Sello del Templo',
  jpTitle: '旅語・除霊',
  subtitle: 'Exorciza yokais completando talismanes en japonés',
  version: '1.0.0-mvp',
  saveSchemaVersion: 2,
} as const;

/**
 * Constantes numéricas centralizadas del roguelike.
 * Cualquier ajuste de balance se realiza únicamente aquí.
 */
export const GAME_CONFIG = {
  // Vidas (Espíritu del monje)
  INITIAL_SPIRIT: 4,
  MIN_SPIRIT_CAP: 1,
  MAX_SPIRIT_CAP: 8,

  // Temporizador y barra de presión del yokai
  BASE_ATTACK_TIME_SEC: 15,
  MIN_ATTACK_TIME_SEC: 4,
  MAX_DELTA_TIME_SEC: 0.05,

  // Generación de talismanes y distractores
  DISTRACTOR_COUNT: 3,
  TOTAL_OPTIONS: 4,
  TARGET_LENGTH_WINDOW: 1,
  RECENT_WORD_MEMORY: 4,

  // Audio bajo demanda (anti-fuerza bruta)
  FREE_AUDIO_CHARGES_PER_YOKAI: 1,
  EXTRA_AUDIO_ATTACK_PENALTY: 0.25, // +25% barra de ataque del yokai
  MIN_EXTRA_AUDIO_PENALTY: 0.05,
  MAX_EXTRA_AUDIO_PENALTY: 0.6,

  // Maldición de sala al fallar un sello
  CURSE_TIME_REDUCTION_PER_STACK: 0.10, // -10% tiempo por fallo
  MIN_CURSE_REDUCTION_PER_STACK: 0.03,
  MAX_CURSE_TOTAL_REDUCTION: 0.60,

  // Racha (Combo) y daño de sellos
  BASE_SEAL_DAMAGE: 1,
  STREAK_BONUS_THRESHOLD: 3, // tras 3 seguidos, el siguiente acierto resta 2 sellos
  STREAK_BONUS_SEAL_DAMAGE: 2,
  MIN_STREAK_THRESHOLD: 2,

  // Cartas de recompensa roguelike
  REWARD_CHOICES_COUNT: 3,

  // Puntuación y XP integrada con TabiGo
  SEAL_SCORE_BASE: 100,
  STREAK_SCORE_STEP: 25,
  YOKAI_DEFEAT_BONUS: 250,
  BOSS_DEFEAT_BONUS: 600,
  YOKAI_XP_REWARD: 25,
  VICTORY_XP_REWARD: 80,

  // Duraciones de feedback visual y cinemática de acierto
  FEEDBACK_DURATION_SEC: 1.45,
  HIT_FLASH_DURATION_SEC: 0.35,
  SHAKE_DURATION_SEC: 0.32,
  MONK_PULSE_DURATION_SEC: 0.35,
  REVEAL_CINEMATIC_DURATION_SEC: 3.4,
  REVEAL_SKIP_GUARD_SEC: 0.35,
} as const;

export const GAME_PALETTES: Record<GameThemeMode, ThemePalette> = {
  light: {
    mode: 'light',
    bg: '#FBF9F5',
    bgAccent: '#F2EAE0',
    surface: '#FFFFFF',
    surfaceLow: '#F5F0E8',
    surfaceHover: '#EDE5D8',
    outline: '#E2D8C8',
    outlineStrong: '#C5B8A5',
    text: '#1D1B18',
    textMuted: '#5E5A52',
    primary: '#B93829',
    primarySoft: '#FCEAE6',
    onPrimary: '#FFFFFF',
    secondary: '#3B644C',
    secondarySoft: '#E1EFE6',
    tertiary: '#8F6414',
    tertiarySoft: '#F9ECCF',
    danger: '#C62828',
    dangerSoft: '#FDECEC',
    talismanPaper: '#FFFBF0',
    talismanBorder: '#C79A3B',
    shadow: 'rgba(29, 27, 24, 0.09)',
    petal: 'rgba(185, 56, 41, 0.14)',
  },
  dark: {
    mode: 'dark',
    bg: '#14110F',
    bgAccent: '#1C1714',
    surface: '#221D1A',
    surfaceLow: '#2A2420',
    surfaceHover: '#352E29',
    outline: '#3E3630',
    outlineStrong: '#5C5047',
    text: '#F2ECE2',
    textMuted: '#C4BCAF',
    primary: '#F08A78',
    primarySoft: '#4A1F18',
    onPrimary: '#3A0C05',
    secondary: '#8FC7A4',
    secondarySoft: '#1F3A2A',
    tertiary: '#E3B65C',
    tertiarySoft: '#40300F',
    danger: '#FF7B72',
    dangerSoft: '#491B1B',
    talismanPaper: '#2B241B',
    talismanBorder: '#D4A54A',
    shadow: 'rgba(0, 0, 0, 0.45)',
    petal: 'rgba(240, 138, 120, 0.14)',
  },
};

export function createDefaultGameSave(): GameSaveData {
  return {
    schemaVersion: GAME_META.saveSchemaVersion,
    updatedAt: new Date().toISOString(),
    settings: {
      soundEnabled: true,
      voiceAudioEnabled: true,
      showRomajiHints: false,
      difficulty: 'normal',
      kanaScriptFilter: 'both',
    },
    stats: {
      sessionsPlayed: 0,
      victories: 0,
      bestScore: 0,
      totalScore: 0,
      bestCombo: 0,
      totalPlayTimeSec: 0,
      wordsCleared: 0,
    },
    progress: {
      hasActiveRun: false,
      currentStage: 1,
      unlockedStages: [1],
      unlockedBadges: [],
      lastScene: 'MENU',
      checkpointData: {},
    },
  };
}
