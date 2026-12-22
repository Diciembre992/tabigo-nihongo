import { GAME_CONFIG } from './config';
import type {
  GameMode,
  GamePhase,
  KanaScriptFilter,
  RuntimeGameState,
  UpgradeModifiers,
  YokaiDef,
} from './types';

export function createDefaultModifiers(): UpgradeModifiers {
  return {
    baseTimeDeltaSec: 0,
    attackSpeedMultiplier: 1,
    curseReductionPerStackDelta: 0,
    freeAudioChargesDelta: 0,
    extraAudioPenaltyDelta: 0,
    streakThresholdDelta: 0,
    streakDamageDelta: 0,
    yokaiExtraSeals: 0,
    quickSealThresholdSec: 0,
    quickSealBonusDamage: 0,
    scoreMultiplier: 1,
    firstCurseShieldPerRoom: false,
  };
}

export function createInitialRuntimeState(
  initialPhase: GamePhase = 'MENU',
  mode: GameMode = 'words',
  kanaScriptFilter: KanaScriptFilter = 'both'
): RuntimeGameState {
  return {
    phase: initialPhase,
    mode,
    kanaScriptFilter,
    spirit: GAME_CONFIG.INITIAL_SPIRIT,
    maxSpirit: GAME_CONFIG.INITIAL_SPIRIT,
    score: 0,
    streak: 0,
    bestRunStreak: 0,
    sealsClearedInRun: 0,
    yokaiIndex: 0,
    currentYokai: null,
    yokaiSealsRemaining: 0,
    yokaiSealsMax: 0,
    attackProgress: 0,
    attackDurationSec: GAME_CONFIG.BASE_ATTACK_TIME_SEC,
    audioChargesRemaining: GAME_CONFIG.FREE_AUDIO_CHARGES_PER_YOKAI,
    roomCurseStacks: 0,
    roomCurseShieldUsed: false,
    talisman: null,
    recentWordIds: [],
    activeUpgradeIds: [],
    rewardChoices: [],
    modifiers: createDefaultModifiers(),
    feedback: null,
    revealCinematic: null,
    monkPulse: 0,
    yokaiHitFlash: 0,
    screenShake: 0,
    runElapsedSec: 0,
  };
}

export function resetRunIntoState(
  state: RuntimeGameState,
  mode: GameMode = state.mode,
  kanaScriptFilter: KanaScriptFilter = state.kanaScriptFilter
): void {
  const fresh = createInitialRuntimeState('BATTLE', mode, kanaScriptFilter);
  Object.assign(state, fresh);
}

export function transitionPhase(state: RuntimeGameState, nextPhase: GamePhase): void {
  state.phase = nextPhase;
}

export function getEffectiveStreakThreshold(state: RuntimeGameState): number {
  return Math.max(
    GAME_CONFIG.MIN_STREAK_THRESHOLD,
    GAME_CONFIG.STREAK_BONUS_THRESHOLD + state.modifiers.streakThresholdDelta
  );
}

export function getEffectiveStreakDamage(state: RuntimeGameState): number {
  return Math.max(
    GAME_CONFIG.BASE_SEAL_DAMAGE + 1,
    GAME_CONFIG.STREAK_BONUS_SEAL_DAMAGE + state.modifiers.streakDamageDelta
  );
}

export function getFreeAudioChargesForYokai(state: RuntimeGameState): number {
  return Math.max(0, GAME_CONFIG.FREE_AUDIO_CHARGES_PER_YOKAI + state.modifiers.freeAudioChargesDelta);
}

export function getEffectiveAudioPenalty(state: RuntimeGameState): number {
  const raw = GAME_CONFIG.EXTRA_AUDIO_ATTACK_PENALTY + state.modifiers.extraAudioPenaltyDelta;
  return Math.min(
    GAME_CONFIG.MAX_EXTRA_AUDIO_PENALTY,
    Math.max(GAME_CONFIG.MIN_EXTRA_AUDIO_PENALTY, raw)
  );
}

export function getEffectiveCurseReductionPerStack(state: RuntimeGameState): number {
  return Math.max(
    GAME_CONFIG.MIN_CURSE_REDUCTION_PER_STACK,
    GAME_CONFIG.CURSE_TIME_REDUCTION_PER_STACK + state.modifiers.curseReductionPerStackDelta
  );
}

export function computeEffectiveAttackDuration(state: RuntimeGameState, yokai: YokaiDef): number {
  const baseWithUpgrades = Math.max(
    GAME_CONFIG.MIN_ATTACK_TIME_SEC,
    GAME_CONFIG.BASE_ATTACK_TIME_SEC + state.modifiers.baseTimeDeltaSec
  );
  const perStack = getEffectiveCurseReductionPerStack(state);
  const totalReduction = Math.min(
    GAME_CONFIG.MAX_CURSE_TOTAL_REDUCTION,
    state.roomCurseStacks * perStack
  );
  const afterCurse = baseWithUpgrades * (1 - totalReduction);
  const speedFactor = yokai.attackSpeedMultiplier * state.modifiers.attackSpeedMultiplier;
  return Math.max(GAME_CONFIG.MIN_ATTACK_TIME_SEC, afterCurse / Math.max(0.5, speedFactor));
}

export function isStreakBonusReady(state: RuntimeGameState): boolean {
  return state.streak >= getEffectiveStreakThreshold(state);
}

export function setFeedback(
  state: RuntimeGameState,
  kind: NonNullable<RuntimeGameState['feedback']>['kind'],
  message: string,
  durationSec: number = GAME_CONFIG.FEEDBACK_DURATION_SEC
): void {
  state.feedback = {
    kind,
    message,
    remainingSec: durationSec,
    durationSec,
  };
}
