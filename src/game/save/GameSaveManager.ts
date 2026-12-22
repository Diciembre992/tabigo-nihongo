import { createDefaultGameSave, GAME_META } from '../config';
import type {
  GameHostBridge,
  GameProgress,
  GameSaveData,
  GameSettings,
  GameStats,
} from '../types';

export function normalizeGameSave(raw?: Partial<GameSaveData>): GameSaveData {
  const defaults = createDefaultGameSave();
  if (!raw || typeof raw !== 'object') {
    return defaults;
  }

  const rawSettings = (raw.settings || {}) as Partial<GameSettings>;
  const rawStats = (raw.stats || {}) as Partial<GameStats>;
  const rawProgress = (raw.progress || {}) as Partial<GameProgress>;

  return {
    schemaVersion: GAME_META.saveSchemaVersion,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : defaults.updatedAt,
    settings: {
      soundEnabled:
        typeof rawSettings.soundEnabled === 'boolean'
          ? rawSettings.soundEnabled
          : defaults.settings.soundEnabled,
      voiceAudioEnabled:
        typeof rawSettings.voiceAudioEnabled === 'boolean'
          ? rawSettings.voiceAudioEnabled
          : defaults.settings.voiceAudioEnabled,
      showRomajiHints:
        typeof rawSettings.showRomajiHints === 'boolean'
          ? rawSettings.showRomajiHints
          : defaults.settings.showRomajiHints,
      difficulty:
        rawSettings.difficulty === 'intro' ||
        rawSettings.difficulty === 'normal' ||
        rawSettings.difficulty === 'desafio'
          ? rawSettings.difficulty
          : defaults.settings.difficulty,
      kanaScriptFilter:
        rawSettings.kanaScriptFilter === 'both' ||
        rawSettings.kanaScriptFilter === 'hiragana' ||
        rawSettings.kanaScriptFilter === 'katakana'
          ? rawSettings.kanaScriptFilter
          : 'both',
    },
    stats: {
      sessionsPlayed: Number.isFinite(rawStats.sessionsPlayed)
        ? Number(rawStats.sessionsPlayed)
        : defaults.stats.sessionsPlayed,
      victories: Number.isFinite(rawStats.victories)
        ? Number(rawStats.victories)
        : defaults.stats.victories,
      bestScore: Number.isFinite(rawStats.bestScore)
        ? Number(rawStats.bestScore)
        : defaults.stats.bestScore,
      totalScore: Number.isFinite(rawStats.totalScore)
        ? Number(rawStats.totalScore)
        : defaults.stats.totalScore,
      bestCombo: Number.isFinite(rawStats.bestCombo)
        ? Number(rawStats.bestCombo)
        : defaults.stats.bestCombo,
      totalPlayTimeSec: Number.isFinite(rawStats.totalPlayTimeSec)
        ? Number(rawStats.totalPlayTimeSec)
        : defaults.stats.totalPlayTimeSec,
      wordsCleared: Number.isFinite(rawStats.wordsCleared)
        ? Number(rawStats.wordsCleared)
        : defaults.stats.wordsCleared,
    },
    progress: {
      hasActiveRun:
        typeof rawProgress.hasActiveRun === 'boolean'
          ? rawProgress.hasActiveRun
          : defaults.progress.hasActiveRun,
      currentStage:
        typeof rawProgress.currentStage === 'number' && rawProgress.currentStage >= 1
          ? Math.floor(rawProgress.currentStage)
          : defaults.progress.currentStage,
      unlockedStages:
        Array.isArray(rawProgress.unlockedStages) && rawProgress.unlockedStages.length > 0
          ? Array.from(new Set(rawProgress.unlockedStages.filter((n) => typeof n === 'number' && n >= 1)))
          : [...defaults.progress.unlockedStages],
      unlockedBadges: Array.isArray(rawProgress.unlockedBadges)
        ? rawProgress.unlockedBadges.filter((b): b is string => typeof b === 'string')
        : [],
      lastScene: typeof rawProgress.lastScene === 'string' ? rawProgress.lastScene : 'MENU',
      checkpointData:
        rawProgress.checkpointData && typeof rawProgress.checkpointData === 'object'
          ? { ...rawProgress.checkpointData }
          : {},
    },
  };
}

export class GameSaveManager {
  private data: GameSaveData;
  private bridge: GameHostBridge;
  private onSaveListeners = new Set<(saved: GameSaveData) => void>();

  constructor(bridge: GameHostBridge) {
    this.bridge = bridge;
    this.data = normalizeGameSave(bridge.getGameSave());
  }

  public onSave(listener: (saved: GameSaveData) => void): () => void {
    this.onSaveListeners.add(listener);
    return () => this.onSaveListeners.delete(listener);
  }

  public getData(): GameSaveData {
    return structuredClone(this.data);
  }

  public syncFromExternal(raw?: Partial<GameSaveData>): void {
    this.data = normalizeGameSave(raw);
    this.notifyListeners();
  }

  public recordRunStart(): GameSaveData {
    this.data.stats.sessionsPlayed += 1;
    this.data.progress.hasActiveRun = true;
    this.data.progress.currentStage = 1;
    this.data.progress.lastScene = 'BATTLE';
    return this.commit();
  }

  public recordStageProgress(stageNumber: number): GameSaveData {
    this.data.progress.currentStage = stageNumber;
    if (!this.data.progress.unlockedStages.includes(stageNumber)) {
      this.data.progress.unlockedStages.push(stageNumber);
      this.data.progress.unlockedStages.sort((a, b) => a - b);
    }
    return this.commit();
  }

  public recordRunOutcome(params: {
    won: boolean;
    score: number;
    bestRunStreak: number;
    wordsCleared: number;
    elapsedSec: number;
  }): GameSaveData {
    this.data.progress.hasActiveRun = false;
    this.data.progress.lastScene = params.won ? 'VICTORY' : 'GAME_OVER';
    if (params.won) {
      this.data.stats.victories += 1;
    }
    this.data.stats.bestScore = Math.max(this.data.stats.bestScore, params.score);
    this.data.stats.totalScore += params.score;
    this.data.stats.bestCombo = Math.max(this.data.stats.bestCombo, params.bestRunStreak);
    this.data.stats.wordsCleared += params.wordsCleared;
    this.data.stats.totalPlayTimeSec += Math.round(params.elapsedSec);
    return this.commit();
  }

  public updateSettings(partial: Partial<GameSettings>): GameSaveData {
    this.data.settings = { ...this.data.settings, ...partial };
    return this.commit();
  }

  private commit(): GameSaveData {
    this.data.updatedAt = new Date().toISOString();
    const snapshot = this.getData();
    this.bridge.persistGameSave(snapshot);
    this.notifyListeners();
    return snapshot;
  }

  private notifyListeners(): void {
    const snapshot = this.getData();
    this.onSaveListeners.forEach((fn) => fn(snapshot));
  }
}
