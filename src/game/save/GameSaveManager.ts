import { createDefaultGameSave, GAME_CONFIG, GAME_META } from '../config';
import type {
  AchievementCounters,
  GameAchievementsSave,
  GameHostBridge,
  GameMode,
  GamePracticeSave,
  GameProgress,
  GameSaveData,
  GameSettings,
  GameShopSave,
  GameStats,
  RankingEntry,
} from '../types';

function normalizeShop(raw: unknown): GameShopSave {
  const defaults = createDefaultGameSave().shop;
  if (!raw || typeof raw !== 'object') return defaults;
  const s = raw as Partial<GameShopSave>;
  return {
    bonusPoints: Number.isFinite(s.bonusPoints) ? Math.max(0, Math.floor(Number(s.bonusPoints))) : 0,
    totalPointsEarned: Number.isFinite(s.totalPointsEarned)
      ? Math.max(0, Math.floor(Number(s.totalPointsEarned)))
      : 0,
    equippedBonusIds: Array.isArray(s.equippedBonusIds)
      ? Array.from(new Set(s.equippedBonusIds.filter((x): x is string => typeof x === 'string')))
      : [],
    totalPurchases: Number.isFinite(s.totalPurchases)
      ? Math.max(0, Math.floor(Number(s.totalPurchases)))
      : 0,
  };
}

function normalizePractice(raw: unknown): GamePracticeSave {
  const defaults = createDefaultGameSave().practice;
  if (!raw || typeof raw !== 'object') return defaults;
  const p = raw as Partial<GamePracticeSave>;
  return {
    totalSealsPracticed: Number.isFinite(p.totalSealsPracticed) ? Math.max(0, Math.floor(Number(p.totalSealsPracticed))) : 0,
    sessionsCompleted: Number.isFinite(p.sessionsCompleted) ? Math.max(0, Math.floor(Number(p.sessionsCompleted))) : 0,
    masteredIds: Array.isArray(p.masteredIds)
      ? Array.from(new Set(p.masteredIds.filter((x): x is string => typeof x === 'string')))
      : [],
    weakIds: Array.isArray(p.weakIds)
      ? Array.from(new Set(p.weakIds.filter((x): x is string => typeof x === 'string'))).slice(
          0,
          GAME_CONFIG.PRACTICE_MAX_WEAK_ITEMS
        )
      : [],
    bestWarmupAccuracy: Number.isFinite(p.bestWarmupAccuracy)
      ? Math.max(0, Math.min(100, Math.round(Number(p.bestWarmupAccuracy))))
      : 0,
    bestWarmupAvgSec: Number.isFinite(p.bestWarmupAvgSec)
      ? Math.max(0, Number(p.bestWarmupAvgSec))
      : 0,
  };
}

function normalizeAchievements(raw: unknown): GameAchievementsSave {
  const defaults = createDefaultGameSave().achievements;
  if (!raw || typeof raw !== 'object') return defaults;
  const a = raw as Partial<GameAchievementsSave>;
  const c = (a.counters || {}) as Partial<AchievementCounters>;
  return {
    unlockedTrophyIds: Array.isArray(a.unlockedTrophyIds)
      ? Array.from(new Set(a.unlockedTrophyIds.filter((x): x is string => typeof x === 'string')))
      : [],
    completedChallengeIds: Array.isArray(a.completedChallengeIds)
      ? Array.from(new Set(a.completedChallengeIds.filter((x): x is string => typeof x === 'string')))
      : [],
    counters: {
      yokaisExorcised: Number.isFinite(c.yokaisExorcised) ? Number(c.yokaisExorcised) : 0,
      powersUsed: Number.isFinite(c.powersUsed) ? Number(c.powersUsed) : 0,
      kanaSealsCleared: Number.isFinite(c.kanaSealsCleared) ? Number(c.kanaSealsCleared) : 0,
      wordSealsCleared: Number.isFinite(c.wordSealsCleared) ? Number(c.wordSealsCleared) : 0,
      perfectBosses: Number.isFinite(c.perfectBosses) ? Number(c.perfectBosses) : 0,
      recordsSigned: Number.isFinite(c.recordsSigned) ? Number(c.recordsSigned) : 0,
    },
  };
}

function normalizeRankingList(rawRanking: unknown): RankingEntry[] {
  if (!Array.isArray(rawRanking)) return [];
  const valid: RankingEntry[] = [];
  for (const item of rawRanking) {
    if (!item || typeof item !== 'object') continue;
    const r = item as Partial<RankingEntry>;
    if (
      typeof r.score === 'number' &&
      Number.isFinite(r.score) &&
      r.score > 0 &&
      Array.isArray(r.kanjiCode) &&
      r.kanjiCode.length === 3
    ) {
      valid.push({
        id: typeof r.id === 'string' ? r.id : `rk-${valid.length}-${r.score}`,
        kanjiCode: [String(r.kanjiCode[0]), String(r.kanjiCode[1]), String(r.kanjiCode[2])],
        kanjiEmojis:
          Array.isArray(r.kanjiEmojis) && r.kanjiEmojis.length === 3
            ? [String(r.kanjiEmojis[0]), String(r.kanjiEmojis[1]), String(r.kanjiEmojis[2])]
            : ['🔥', '⛩️', '✨'],
        score: Math.floor(r.score),
        templeReached: typeof r.templeReached === 'number' && r.templeReached >= 1 ? Math.floor(r.templeReached) : 1,
        mode:
          r.mode === 'kana' || r.mode === 'panels_words' || r.mode === 'panels_kana'
            ? r.mode
            : 'words',
        bestStreak: typeof r.bestStreak === 'number' && r.bestStreak >= 0 ? Math.floor(r.bestStreak) : 0,
        date: typeof r.date === 'string' ? r.date : new Date().toISOString(),
      });
    }
  }
  return valid.sort((a, b) => b.score - a.score).slice(0, GAME_CONFIG.RANKING_MAX_ENTRIES);
}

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
      templesCleared: Number.isFinite(rawStats.templesCleared)
        ? Number(rawStats.templesCleared)
        : defaults.stats.templesCleared,
      maxTempleReached: Number.isFinite(rawStats.maxTempleReached)
        ? Math.max(1, Number(rawStats.maxTempleReached))
        : defaults.stats.maxTempleReached,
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
    ranking: normalizeRankingList(raw.ranking),
    achievements: normalizeAchievements(raw.achievements),
    practice: normalizePractice(raw.practice),
    shop: normalizeShop(raw.shop),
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

  public recordTempleCleared(params: {
    templeNumber: number;
    score: number;
    bestRunStreak: number;
    wordsCleared: number;
  }): GameSaveData {
    this.data.stats.victories += 1;
    this.data.stats.templesCleared += 1;
    this.data.stats.maxTempleReached = Math.max(this.data.stats.maxTempleReached, params.templeNumber + 1);
    this.data.stats.bestScore = Math.max(this.data.stats.bestScore, params.score);
    this.data.stats.bestCombo = Math.max(this.data.stats.bestCombo, params.bestRunStreak);
    this.data.progress.lastScene = 'VICTORY';
    return this.commit();
  }

  public recordRunOutcome(params: {
    won: boolean;
    templeNumber: number;
    score: number;
    bestRunStreak: number;
    wordsCleared: number;
    elapsedSec: number;
  }): GameSaveData {
    this.data.progress.hasActiveRun = false;
    this.data.progress.lastScene = params.won ? 'VICTORY' : 'GAME_OVER';
    this.data.stats.maxTempleReached = Math.max(this.data.stats.maxTempleReached, params.templeNumber);
    this.data.stats.bestScore = Math.max(this.data.stats.bestScore, params.score);
    this.data.stats.totalScore += params.score;
    this.data.stats.bestCombo = Math.max(this.data.stats.bestCombo, params.bestRunStreak);
    this.data.stats.wordsCleared += params.wordsCleared;
    this.data.stats.totalPlayTimeSec += Math.round(params.elapsedSec);
    return this.commit();
  }

  public getRanking(): RankingEntry[] {
    return structuredClone(this.data.ranking);
  }

  public evaluateRankingQualification(score: number): {
    qualifies: boolean;
    isTopRecord: boolean;
    projectedRank: number;
  } {
    if (score <= 0) {
      return { qualifies: false, isTopRecord: false, projectedRank: -1 };
    }
    const list = this.data.ranking;
    const topScore = list.length > 0 ? list[0].score : 0;
    const isTopRecord = score > topScore;

    let projectedRank = list.findIndex((entry) => score > entry.score) + 1;
    if (projectedRank === 0) {
      projectedRank = list.length + 1;
    }

    const qualifies =
      list.length < GAME_CONFIG.RANKING_MAX_ENTRIES ||
      score > list[list.length - 1].score;

    return {
      qualifies,
      isTopRecord,
      projectedRank: qualifies ? projectedRank : -1,
    };
  }

  public addRankingEntry(params: {
    kanjiCode: [string, string, string];
    kanjiEmojis: [string, string, string];
    score: number;
    templeReached: number;
    mode: GameMode;
    bestStreak: number;
  }): RankingEntry {
    const entry: RankingEntry = {
      id: `rk-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      kanjiCode: params.kanjiCode,
      kanjiEmojis: params.kanjiEmojis,
      score: Math.floor(params.score),
      templeReached: Math.max(1, Math.floor(params.templeReached)),
      mode: params.mode,
      bestStreak: Math.max(0, Math.floor(params.bestStreak)),
      date: new Date().toISOString(),
    };

    const next = [...this.data.ranking, entry]
      .sort((a, b) => b.score - a.score)
      .slice(0, GAME_CONFIG.RANKING_MAX_ENTRIES);

    this.data.ranking = next;
    this.data.stats.bestScore = Math.max(this.data.stats.bestScore, entry.score);
    this.commit();
    return entry;
  }

  public getAchievements(): GameAchievementsSave {
    return structuredClone(this.data.achievements);
  }

  public incrementAchievementCounter(key: keyof AchievementCounters, delta = 1): number {
    const next = (this.data.achievements.counters[key] || 0) + delta;
    this.data.achievements.counters[key] = next;
    this.commit();
    return next;
  }

  public unlockTrophy(trophyId: string): boolean {
    if (this.data.achievements.unlockedTrophyIds.includes(trophyId)) {
      return false;
    }
    this.data.achievements.unlockedTrophyIds.push(trophyId);
    this.commit();
    return true;
  }

  public markChallengeCompleted(challengeId: string): boolean {
    if (this.data.achievements.completedChallengeIds.includes(challengeId)) {
      return false;
    }
    this.data.achievements.completedChallengeIds.push(challengeId);
    this.commit();
    return true;
  }

  public getPractice(): GamePracticeSave {
    return structuredClone(this.data.practice);
  }

  /** Registra una palabra o letra fallada (en combate o práctica) para repasarla en el Dojo */
  public recordWeakItem(entryId: string): void {
    const filtered = this.data.practice.weakIds.filter((id) => id !== entryId);
    filtered.unshift(entryId);
    this.data.practice.weakIds = filtered.slice(0, GAME_CONFIG.PRACTICE_MAX_WEAK_ITEMS);
    this.commit();
  }

  /** Registra un sello practicado en el Dojo; si acierta, lo domina y lo saca de weakIds */
  public recordPracticeResult(entryIds: readonly string[], correct: boolean): GamePracticeSave {
    this.data.practice.totalSealsPracticed += 1;
    if (correct) {
      for (const id of entryIds) {
        if (!this.data.practice.masteredIds.includes(id)) {
          this.data.practice.masteredIds.push(id);
        }
        this.data.practice.weakIds = this.data.practice.weakIds.filter((w) => w !== id);
      }
    } else {
      for (const id of entryIds) {
        const filtered = this.data.practice.weakIds.filter((w) => w !== id);
        filtered.unshift(id);
        this.data.practice.weakIds = filtered.slice(0, GAME_CONFIG.PRACTICE_MAX_WEAK_ITEMS);
      }
    }
    this.commit();
    return this.getPractice();
  }

  public recordPracticeWarmupComplete(accuracyPct: number, avgSec: number): GamePracticeSave {
    this.data.practice.sessionsCompleted += 1;
    if (accuracyPct > this.data.practice.bestWarmupAccuracy) {
      this.data.practice.bestWarmupAccuracy = accuracyPct;
    }
    if (
      accuracyPct >= 70 &&
      (this.data.practice.bestWarmupAvgSec === 0 || avgSec < this.data.practice.bestWarmupAvgSec)
    ) {
      this.data.practice.bestWarmupAvgSec = avgSec;
    }
    this.commit();
    return this.getPractice();
  }

  public getShop(): GameShopSave {
    return structuredClone(this.data.shop);
  }

  public addShopBonusPoints(amount: number): GameShopSave {
    const clean = Math.max(0, Math.floor(amount));
    if (clean <= 0) return this.getShop();
    this.data.shop.bonusPoints += clean;
    this.data.shop.totalPointsEarned += clean;
    this.commit();
    return this.getShop();
  }

  /** Compra y equipa (o reembolsa y desequipa) una bonificación antes de empezar partida */
  public toggleShopBonus(bonusId: string, cost: number): {
    action: 'equipped' | 'refunded' | 'insufficient';
    shop: GameShopSave;
  } {
    const idx = this.data.shop.equippedBonusIds.indexOf(bonusId);
    if (idx >= 0) {
      this.data.shop.equippedBonusIds.splice(idx, 1);
      this.data.shop.bonusPoints += cost;
      this.commit();
      return { action: 'refunded', shop: this.getShop() };
    }
    if (this.data.shop.bonusPoints < cost) {
      return { action: 'insufficient', shop: this.getShop() };
    }
    this.data.shop.bonusPoints -= cost;
    this.data.shop.equippedBonusIds.push(bonusId);
    this.data.shop.totalPurchases += 1;
    this.commit();
    return { action: 'equipped', shop: this.getShop() };
  }

  /** Consume las bonificaciones equipadas al comenzar una nueva partida */
  public consumeEquippedShopBonuses(): string[] {
    const consumed = [...this.data.shop.equippedBonusIds];
    if (consumed.length > 0) {
      this.data.shop.equippedBonusIds = [];
      this.commit();
    }
    return consumed;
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
