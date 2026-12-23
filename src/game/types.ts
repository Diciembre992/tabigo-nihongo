export type GameThemeMode = 'light' | 'dark';

export type WordScript = 'hiragana' | 'katakana';

export type WordLevel = 1 | 2 | 3;

export type GameMode = 'words' | 'kana' | 'panels_words' | 'panels_kana';

export type KanaScriptFilter = 'both' | WordScript;

export type PanelPromptStyle = 'romaji' | 'hiragana' | 'katakana' | 'kanji' | 'kana_cross';

export type PracticePanelPrompt = 'romaji' | 'hiragana' | 'katakana' | 'kanji' | 'mixed';

export type GamePhase =
  | 'MENU'
  | 'BATTLE'
  | 'REWARD'
  | 'GAME_OVER'
  | 'VICTORY'
  | 'RECORD_ENTRY'
  | 'RANKING'
  | 'TROPHIES'
  | 'SHOP'
  | 'PRACTICE_SETUP'
  | 'PRACTICE';

export interface RunRewardItem {
  id: string;
  kind: 'trophy' | 'challenge' | 'offering';
  icon: string;
  name: string;
  bonusPoints: number;
  tier?: TrophyTier;
}

export interface ShopBonusDef {
  id: string;
  name: string;
  icon: string;
  cost: number;
  shortEffect: string;
  description: string;
  apply: (state: RuntimeGameState) => void;
}

export interface GameShopSave {
  bonusPoints: number;
  totalPointsEarned: number;
  equippedBonusIds: string[];
  totalPurchases: number;
}

export type PracticeContent = 'words' | 'kana';

export type PracticeDrill = 'guided' | 'forge' | 'panels' | 'warmup';

export type PracticeLevelFilter = 'all' | 1 | 2 | 3 | 'weak';

export interface PracticeConfig {
  content: PracticeContent;
  drill: PracticeDrill;
  scriptFilter: KanaScriptFilter;
  levelFilter: PracticeLevelFilter;
  panelPrompt: PracticePanelPrompt;
}

export interface PanelTileState {
  index: number;
  entry: WordEntry;
  status: 'hidden' | 'wrong' | 'correct' | 'discarded';
}

export interface PanelBoardState {
  target: WordEntry;
  promptStyle: PanelPromptStyle;
  promptLabel: string;
  promptSublabel: string;
  content: PracticeContent;
  tiles: PanelTileState[];
  romajiRevealed: boolean;
  hintRevealed: boolean;
  hintText: string | null;
  audioUsedCount: number;
  wrongFlipsInRound: number;
  elapsedSec: number;
}

export interface PracticeForgeTile {
  tileId: string;
  char: string;
  romaji?: string;
  used: boolean;
}

export interface PracticeFeedbackState {
  kind: 'hit' | 'miss';
  chosenOptionId?: string;
  builtText?: string;
  accidentalWord?: WordEntry;
  message: string;
  elapsedSec: number;
}

export interface ForgedWordBadge {
  emoji: string;
  kana: string;
  romaji: string;
  meaning: string;
}

export interface PracticeWarmupSummary {
  totalSeals: number;
  correctCount: number;
  accuracyPct: number;
  avgSecPerSeal: number;
  bestStreak: number;
  rankTitle: string;
  rankEmoji: string;
  xpEarned: number;
}

export interface PracticeSessionState {
  config: PracticeConfig;
  target: WordEntry;
  /** En modo guided/warmup: 4 opciones. */
  options: WordEntry[];
  /** En modo panels: tablero 3x3 de 9 paneles ocultos. */
  panelBoard: PanelBoardState | null;
  /** En modo forge: secuencia de caracteres esperados de la palabra a construir. */
  forgeExpectedChars: string[];
  /** Etiquetas Romaji por ranura (ej. ['mi', 'zu'] para みず). */
  forgeSlotLabels: string[];
  /** En modo forge: entradas asociadas para seguimiento de dominio. */
  forgeSequenceEntries: WordEntry[];
  forgeTiles: PracticeForgeTile[];
  forgeSelectedTileIds: string[];
  forgeHintsUsedOnCard: number;
  /** Palabras reales ya forjadas en esta sesión (icono + kana + significado). */
  forgedCollection: ForgedWordBadge[];
  /** Estados de ayuda libre en el Dojo */
  showRomajiAid: boolean;
  hintText: string | null;
  /** Cola de repaso espaciado para elementos fallados */
  reviewQueue: string[];
  recentIds: string[];
  turnsSinceReview: number;
  /** Estadísticas de la sesión actual */
  completedCount: number;
  correctCount: number;
  streak: number;
  bestStreak: number;
  cardElapsedSec: number;
  totalResponseSec: number;
  /** Feedback y animaciones del muñeco de paja */
  feedback: PracticeFeedbackState | null;
  dummyHitAnim: number; // 0..1 impacto exitoso
  dummyWobble: number; // 0..1 rebote suave al fallar
  strikeElapsedSec: number; // >= 0 cuando vuela el talismán al poste
  strikeEmoji?: string; // Icono de la palabra forjada que brota al impactar
  warmupSummary: PracticeWarmupSummary | null;
}

export interface GamePracticeSave {
  totalSealsPracticed: number;
  sessionsCompleted: number;
  masteredIds: string[];
  weakIds: string[];
  bestWarmupAccuracy: number;
  bestWarmupAvgSec: number;
}

export type TrophyTier = 'bronze' | 'silver' | 'gold' | 'mythic';

export interface AchievementCounters {
  yokaisExorcised: number;
  powersUsed: number;
  kanaSealsCleared: number;
  wordSealsCleared: number;
  perfectBosses: number;
  recordsSigned: number;
}

export interface AchievementDef {
  id: string;
  name: string;
  icon: string;
  tier: TrophyTier;
  description: string;
  xpReward: number;
  progressTarget?: number;
  counterKey?: keyof AchievementCounters;
}

export interface ChallengeDef {
  id: string;
  name: string;
  icon: string;
  description: string;
  rewardLabel: string;
  scoreBonus: number;
  powerReward?: 'romaji' | 'hint' | 'discard' | 'all';
  healSpirit?: number;
}

export interface GameAchievementsSave {
  unlockedTrophyIds: string[];
  completedChallengeIds: string[];
  counters: AchievementCounters;
}

export interface TrophyBannerNotification {
  kind: 'trophy' | 'challenge';
  icon: string;
  title: string;
  subtitle: string;
  tier?: TrophyTier;
  remainingSec: number;
  durationSec: number;
}

export type TalismanChallengeType = 'classic' | 'crossed' | 'mist';

export type YokaiShape =
  | 'lantern'
  | 'umbrella'
  | 'fox'
  | 'oni'
  | 'noppera'
  | 'tengu'
  | 'yuki'
  | 'bakeneko'
  | 'raijin'
  | 'kyubi';

export interface WordEntry {
  id: string;
  kana: string;
  kanji?: string;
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

export interface TempleDef {
  number: number;
  id: string;
  name: string;
  jpName: string;
  subtitle: string;
  mechanicBadge: string;
  mechanicDescription: string;
  speedMultiplier: number;
  extraSeals: number;
  crossedChance: number;
  mistChance: number;
  yokais: readonly YokaiDef[];
}

export interface PowerCharges {
  romaji: number;
  hint: number;
  discard: number;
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
  romajiRevealCountPerUse: number;
  hintSlowAmount: number;
  templeClearHealBonus: number;
  templeClearPowerBonus: number;
  discardBonusPerTemple: number;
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
  challengeType: TalismanChallengeType;
  elapsedSec: number;
  audioUsedCount: number;
  revealedRomajiIds: string[];
  discardedOptionIds: string[];
  hintRevealed: boolean;
  hintText: string | null;
}

export interface FeedbackEffect {
  kind: 'hit' | 'crit' | 'miss' | 'timeout' | 'audio' | 'curse' | 'exorcise' | 'power';
  message: string;
  remainingSec: number;
  durationSec: number;
}

export interface RevealCinematicState {
  kind: 'hit' | 'miss' | 'timeout';
  target: WordEntry;
  options: WordEntry[];
  chosenOptionId?: string;
  sealDamage: number;
  gainedScore: number;
  isCrit: boolean;
  yokaiDefeated: boolean;
  spiritDepleted: boolean;
  curseApplied: boolean;
  cursePercent: number;
  reasonText?: string;
  elapsedSec: number;
  durationSec: number;
}

export interface RuntimeGameState {
  phase: GamePhase;
  mode: GameMode;
  kanaScriptFilter: KanaScriptFilter;
  templeNumber: number;
  currentTemple: TempleDef;
  templesClearedInRun: number;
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
  powers: PowerCharges;
  roomCurseStacks: number;
  roomCurseShieldUsed: boolean;
  talisman: TalismanChallenge | null;
  panelBoard: PanelBoardState | null;
  monkHurtFlash: number; // 0..1 daño directo al fallar un panel
  yokaiAttackAnimSec: number; // >= 0 cuando el yokai ejecuta animación de ataque en vivo (sin pausar tablero)
  yokaiAttackCursePct: number;
  spiritAnimKind: 'none' | 'heal' | 'loss';
  spiritAnimSec: number; // >= 0 mientras dura la animación de curación o pérdida de vida
  spiritAnimDelta: number; // +1, +2 o -1
  spiritAnimPrevCount: number; // vidas antes del cambio para animar el corazón exacto
  recentWordIds: string[];
  activeUpgradeIds: string[];
  rewardChoices: UpgradeDef[];
  modifiers: UpgradeModifiers;
  feedback: FeedbackEffect | null;
  revealCinematic: RevealCinematicState | null;
  pendingRecord: PendingRecordState | null;
  lastRegisteredRankingId: string | null;
  roomAudioUsedCount: number;
  fastSealsInRun: number;
  specialSealsInRun: number;
  runCompletedChallengeIds: string[];
  /** Premios/logros ganados durante esta ronda para recopilarlos al final (GAME_OVER) */
  runEarnedRewards: RunRewardItem[];
  runBonusPointsAwarded: number;
  /** Si esta partida clasificó al Top 10, se ofrece botón desde GAME_OVER tras ver los premios */
  canSignRecordFromEnd: boolean;
  /** Bonificaciones de la Tienda activas en la partida actual */
  activeShopBonusIds: string[];
  trophyBanner: TrophyBannerNotification | null;
  trophyQueue: Omit<TrophyBannerNotification, 'remainingSec' | 'durationSec'>[];
  trophiesTab: 'trophies' | 'challenges';
  practiceConfig: PracticeConfig;
  practice: PracticeSessionState | null;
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
  templesCleared: number;
  maxTempleReached: number;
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

export interface RankingEntry {
  id: string;
  kanjiCode: [string, string, string];
  kanjiEmojis: [string, string, string];
  score: number;
  templeReached: number;
  mode: GameMode;
  bestStreak: number;
  date: string;
}

export interface PendingRecordState {
  score: number;
  templeReached: number;
  mode: GameMode;
  bestStreak: number;
  won: boolean;
  isTopRecord: boolean;
  projectedRank: number;
  selectedKanjis: { kanji: string; emoji: string; meaning: string }[];
}

export interface GameSaveData {
  schemaVersion: number;
  updatedAt: string;
  settings: GameSettings;
  stats: GameStats;
  progress: GameProgress;
  ranking: RankingEntry[];
  achievements: GameAchievementsSave;
  practice: GamePracticeSave;
  shop: GameShopSave;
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
