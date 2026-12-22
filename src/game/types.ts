export type GameThemeMode = 'light' | 'dark';

export type WordScript = 'hiragana' | 'katakana';

export type WordLevel = 1 | 2;

export type GameMode = 'words' | 'kana';

export type KanaScriptFilter = 'both' | WordScript;

export type GamePhase = 'MENU' | 'BATTLE' | 'REWARD' | 'GAME_OVER' | 'VICTORY';

export type YokaiShape = 'lantern' | 'umbrella' | 'fox' | 'oni';

export interface WordEntry {
  id: string;
  kana: string;
  romaji: string;
  meaning: string;
  emoji: string;
  script: WordScript;
  level: WordLevel;
  length: number;
  kanaRow?: string;
  counterpart?: string;
}

export interface YokaiDef {
  id: string;
  name: string;
  jpName: string;
  title: string;
  seals: number;
  isBoss: boolean;
  attackSpeedMultiplier: number;
  wordLevels: WordLevel[];
  shape: YokaiShape;
  accentColorLight: string;
  accentColorDark: string;
}

export interface UpgradeModifiers {
  baseTimeDeltaSec: number;
  attackSpeedMultiplier: number;
  curseReductionPerStackDelta: number;
  freeAudioChargesDelta: number;
  extraAudioPenaltyDelta: number;
  streakThresholdDelta: number;
  streakDamageDelta: number;
  yokaiExtraSeals: number;
  quickSealThresholdSec: number;
  quickSealBonusDamage: number;
  scoreMultiplier: number;
  firstCurseShieldPerRoom: boolean;
}

export interface UpgradeDef {
  id: string;
  name: string;
  jpName: string;
  icon: string;
  benefitText: string;
  tradeoffText: string;
  apply: (state: RuntimeGameState) => void;
}

export interface TalismanChallenge {
  target: WordEntry;
  options: WordEntry[];
  elapsedSec: number;
  audioUsedCount: number;
}

export interface FeedbackEffect {
  kind: 'hit' | 'crit' | 'miss' | 'timeout' | 'audio' | 'curse' | 'exorcise';
  message: string;
  remainingSec: number;
  durationSec: number;
}

export interface RevealCinematicState {
  target: WordEntry;
  options: WordEntry[];
  sealDamage: number;
  gainedScore: number;
  isCrit: boolean;
  yokaiDefeated: boolean;
  elapsedSec: number;
  durationSec: number;
}

export interface RuntimeGameState {
  phase: GamePhase;
  mode: GameMode;
  kanaScriptFilter: KanaScriptFilter;
  spirit: number;
  maxSpirit: number;
  score: number;
  streak: number;
  bestRunStreak: number;
  sealsClearedInRun: number;
  yokaiIndex: number;
  currentYokai: YokaiDef | null;
  yokaiSealsRemaining: number;
  yokaiSealsMax: number;
  attackProgress: number; // 0..1
  attackDurationSec: number;
  audioChargesRemaining: number;
  roomCurseStacks: number;
  roomCurseShieldUsed: boolean;
  talisman: TalismanChallenge | null;
  recentWordIds: string[];
  activeUpgradeIds: string[];
  rewardChoices: UpgradeDef[];
  modifiers: UpgradeModifiers;
  feedback: FeedbackEffect | null;
  revealCinematic: RevealCinematicState | null;
  monkPulse: number; // 0..1 animacion
  yokaiHitFlash: number; // 0..1 animacion
  screenShake: number; // 0..1 animacion
  runElapsedSec: number;
}

export interface GameSettings {
  soundEnabled: boolean;
  voiceAudioEnabled: boolean;
  showRomajiHints: boolean;
  difficulty: 'intro' | 'normal' | 'desafio';
  kanaScriptFilter?: KanaScriptFilter;
}

export interface GameStats {
  sessionsPlayed: number;
  victories: number;
  bestScore: number;
  totalScore: number;
  bestCombo: number;
  totalPlayTimeSec: number;
  wordsCleared: number;
}

export interface GameProgress {
  hasActiveRun: boolean;
  currentStage: number;
  unlockedStages: number[];
  unlockedBadges: string[];
  lastScene: string;
  checkpointData: Record<string, unknown>;
}

export interface GameSaveData {
  schemaVersion: number;
  updatedAt: string;
  settings: GameSettings;
  stats: GameStats;
  progress: GameProgress;
}

export interface ThemePalette {
  mode: GameThemeMode;
  bg: string;
  bgAccent: string;
  surface: string;
  surfaceLow: string;
  surfaceHover: string;
  outline: string;
  outlineStrong: string;
  text: string;
  textMuted: string;
  primary: string;
  primarySoft: string;
  onPrimary: string;
  secondary: string;
  secondarySoft: string;
  tertiary: string;
  tertiarySoft: string;
  danger: string;
  dangerSoft: string;
  talismanPaper: string;
  talismanBorder: string;
  shadow: string;
  petal: string;
}

export interface GameHostBridge {
  getGameSave: () => Partial<GameSaveData> | undefined;
  persistGameSave: (data: GameSaveData) => void;
  exitToHome: () => void;
  notify?: (message: string, icon?: string) => void;
  awardXp?: (amount: number, reason: string) => void;
  speakJapanese?: (text: string, rate?: number) => void;
}
