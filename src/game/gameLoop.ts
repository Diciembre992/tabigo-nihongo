import { TempleAudio } from './audio';
import { GAME_CONFIG } from './config';
import { ACHIEVEMENTS, ACTIVE_CHALLENGES } from './data/achievements';
import { getKanaByLevelsAndScript, KANA_BANK } from './data/kana';
import { KANJI_BADGES, type KanjiBadgeDef } from './data/kanjiBadges';
import { SHOP_BONUSES } from './data/shop';
import { ROGUELIKE_UPGRADES } from './data/upgrades';
import { getWordsByLevels, WORDS_BANK } from './data/words';
import { getTempleForNumber } from './data/yokais';
import {
  buildPanelBoard,
  isPanelGameMode,
  resolveBattlePanelPromptStyle,
  resolvePracticePanelPromptStyle,
} from './panels';
import {
  buildForgeChallenge,
  buildPracticeHint,
  buildPracticeOptions,
  computeWarmupSummary,
  findWordByKana,
  getPracticePool,
  pickNextPracticeEntry,
} from './practice';
import type { GameSaveManager } from './save/GameSaveManager';
import {
  computeEffectiveAttackDuration,
  createInitialRuntimeState,
  getEffectiveAudioPenalty,
  getEffectiveCurseReductionPerStack,
  getEffectiveStreakDamage,
  getEffectiveStreakThreshold,
  getFreeAudioChargesForYokai,
  isStreakBonusReady,
  resetRunIntoState,
  setFeedback,
  transitionPhase,
} from './state';
import type {
  GameHostBridge,
  GameMode,
  GamePhase,
  KanaScriptFilter,
  PracticeConfig,
  PracticeSessionState,
  RuntimeGameState,
  TalismanChallengeType,
  UpgradeDef,
  WordEntry,
  WordLevel,
  YokaiDef,
} from './types';

function shuffleInPlace<T>(items: T[]): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}

/**
 * Grupos de letras japonesas visualmente parecidas (trampas clásicas de lectura
 * en Hiragana y Katakana) usadas para aumentar la complejidad en Templos II+.
 */
const SIMILAR_KANA_GROUPS: readonly string[] = [
  // Katakana visualmente confundibles
  'シツソンノ',
  'クケタワウフ',
  'コユヨロ',
  'メヌナチ',
  'アマヤ',
  'レルム',
  'テデラヲ',
  'ニミエ',
  'ヒセモ',
  'ハバパ八',
  'カガサザ',
  'スズヌ',
  'トドイ',
  // Hiragana visualmente confundibles
  'めぬの',
  'われね',
  'さきちも',
  'はほまよ',
  'あおすむ',
  'るろそ',
  'いりこに',
  'つうてと',
  'くへしん',
  'かかが',
  'たなだ',
  'きぎさざ',
];

const SIMILAR_CHAR_MAP: Map<string, Set<string>> = (() => {
  const map = new Map<string, Set<string>>();
  for (const group of SIMILAR_KANA_GROUPS) {
    const chars = Array.from(group);
    for (const ch of chars) {
      let set = map.get(ch);
      if (!set) {
        set = new Set<string>();
        map.set(ch, set);
      }
      for (const other of chars) {
        if (other !== ch) set.add(other);
      }
    }
  }
  return map;
})();

/**
 * Puntúa cuán visual y estructuralmente parecida es una palabra candidata
 * respecto a la palabra objetivo (prefijos, sufijos, caracteres compartidos
 * y pares de letras visualmente confundibles como シ/ツ/ソ/ン o わ/れ/ね).
 */
export function computeWordSimilarity(target: WordEntry, candidate: WordEntry): number {
  const tChars = Array.from(target.kana);
  const cChars = Array.from(candidate.kana);
  const tSet = new Set(tChars);

  let score = 0;

  // Longitud idéntica o muy cercana
  const lenDiff = Math.abs(tChars.length - cChars.length);
  if (lenDiff === 0) score += 4.5;
  else if (lenDiff === 1) score += 1.5;

  // Misma letra inicial (obliga a leer más allá del primer carácter)
  if (tChars[0] && tChars[0] === cChars[0]) score += 5.5;
  else if (tChars[0] && SIMILAR_CHAR_MAP.get(tChars[0])?.has(cChars[0] || '')) score += 3.5;

  // Misma letra final (ej. いりぐち vs でぐち, エレベーター vs エスカレーター)
  const tLast = tChars[tChars.length - 1];
  const cLast = cChars[cChars.length - 1];
  if (tLast && tLast === cLast) score += 4.0;
  else if (tLast && SIMILAR_CHAR_MAP.get(tLast)?.has(cLast || '')) score += 2.5;

  // Caracteres exactos compartidos y letras visualmente parecidas
  let sharedHits = 0;
  let lookalikeHits = 0;
  for (const ch of cChars) {
    if (tSet.has(ch)) {
      sharedHits += 1;
    } else {
      for (const tch of tChars) {
        if (SIMILAR_CHAR_MAP.get(tch)?.has(ch)) {
          lookalikeHits += 1;
          break;
        }
      }
    }
  }
  score += sharedHits * 2.6 + lookalikeHits * 2.2;

  // Misma terminación de alargamiento ー en katakana
  if (target.kana.includes('ー') && candidate.kana.includes('ー')) {
    score += 1.8;
  }

  return score;
}

/**
 * Generador inteligente de distractores con complejidad progresiva por Templo:
 * - Templo I: mismo script y longitud ±1 (cascada de 4 niveles).
 * - Templo II: prioriza palabras con letras visualmente parecidas y prefijos/sufijos compartidos.
 * - Templo III+: máxima similitud visual + mezcla progresiva con opciones del otro silabario.
 */
export function pickDistractors(
  target: WordEntry,
  allowedLevels: readonly WordLevel[],
  count: number = GAME_CONFIG.DISTRACTOR_COUNT,
  mode: GameMode = 'words',
  templeNumber = 1
): WordEntry[] {
  const chosen: WordEntry[] = [];
  const seenIds = new Set<string>([target.id]);
  const seenKana = new Set<string>([target.kana]);

  const tryAddFromPool = (pool: WordEntry[], limit = count, prioritizeSimilar = false): void => {
    const ordered = prioritizeSimilar
      ? [...pool]
          .map((w) => ({
            w,
            // Pequeña variación aleatoria para no repetir siempre el mismo trío idéntico
            s: computeWordSimilarity(target, w) + Math.random() * (templeNumber >= 3 ? 1.4 : 2.6),
          }))
          .sort((a, b) => b.s - a.s)
          .map((x) => x.w)
      : shuffleInPlace([...pool]);

    for (const candidate of ordered) {
      if (chosen.length >= limit) break;
      if (seenIds.has(candidate.id) || seenKana.has(candidate.kana)) continue;
      seenIds.add(candidate.id);
      seenKana.add(candidate.kana);
      chosen.push(candidate);
    }
  };

  if (mode === 'kana') {
    const levelPool = getKanaByLevelsAndScript(allowedLevels, target.script);
    const lookalikeSet = SIMILAR_CHAR_MAP.get(target.kana);

    // Desde Templo II: prioriza letras visualmente parecidas (ej. シ/ツ/ソ/ン o わ/れ/ね)
    if (templeNumber >= GAME_CONFIG.SIMILARITY_MIN_TEMPLE && lookalikeSet && lookalikeSet.size > 0) {
      const visualTraps = KANA_BANK.filter(
        (k) => k.script === target.script && lookalikeSet.has(k.kana)
      );
      tryAddFromPool(visualTraps, Math.min(count, templeNumber >= 3 ? 2 : 1), false);
    }

    // Nivel 1 (Óptimo en Kana): mismo script y misma fila fonética (p.ej. か con き/く/け/こ)
    if (chosen.length < count && target.kanaRow) {
      tryAddFromPool(levelPool.filter((k) => k.kanaRow === target.kanaRow), count, false);
    }
    // Nivel 2: mismo script dentro de los niveles de la sala
    if (chosen.length < count) {
      tryAddFromPool(levelPool, count, false);
    }
    // Nivel 3: mismo script en todo el banco Kana
    if (chosen.length < count) {
      tryAddFromPool(KANA_BANK.filter((k) => k.script === target.script), count, false);
    }
    return chosen;
  }

  const levelPool = getWordsByLevels(allowedLevels);
  const maxWin = GAME_CONFIG.TARGET_LENGTH_WINDOW;
  const useSimilarity = templeNumber >= GAME_CONFIG.SIMILARITY_MIN_TEMPLE;

  // Desde Templo III+: mezcla progresiva con 1 opción (o hasta 2 en Ascensión IV+)
  // del otro silabario con longitud ±1 para que no baste mirar el alfabeto
  let crossMixTarget = 0;
  if (templeNumber >= GAME_CONFIG.CROSS_SCRIPT_MIX_MIN_TEMPLE) {
    const chance =
      templeNumber >= 4
        ? GAME_CONFIG.CROSS_SCRIPT_MIX_CHANCE_T4_PLUS
        : GAME_CONFIG.CROSS_SCRIPT_MIX_CHANCE_T3;
    if (Math.random() < chance) {
      crossMixTarget = templeNumber >= 4 && Math.random() < 0.35 ? 2 : 1;
    }
  }

  const sameScriptQuota = Math.max(1, count - crossMixTarget);

  // Nivel 1 (Óptimo): mismo script, longitud ±1, dentro de los niveles de la sala
  // (ordenado por similitud de letras desde Templo II)
  tryAddFromPool(
    levelPool.filter(
      (w) => w.script === target.script && Math.abs(w.length - target.length) <= maxWin
    ),
    sameScriptQuota,
    useSimilarity
  );

  // Nivel 2: mismo script, longitud ±1, ampliando a todos los niveles del banco
  if (chosen.length < sameScriptQuota) {
    tryAddFromPool(
      WORDS_BANK.filter(
        (w) => w.script === target.script && Math.abs(w.length - target.length) <= maxWin
      ),
      sameScriptQuota,
      useSimilarity
    );
  }

  // Mezcla progresiva en Templo III+: añade 1–2 distractores del otro silabario de longitud ±1
  if (crossMixTarget > 0 && chosen.length < count) {
    const otherScriptPool = WORDS_BANK.filter(
      (w) => w.script !== target.script && Math.abs(w.length - target.length) <= maxWin
    );
    tryAddFromPool(otherScriptPool, count, false);
  }

  // Completa si aún faltan distractores en mismo script longitud ±1
  if (chosen.length < count) {
    tryAddFromPool(
      WORDS_BANK.filter(
        (w) => w.script === target.script && Math.abs(w.length - target.length) <= maxWin
      ),
      count,
      useSimilarity
    );
  }

  // Nivel 3: mismo script, relajación progresiva de longitud ordenada por cercanía (±2, ±3...)
  if (chosen.length < count) {
    const sameScriptByDistance = WORDS_BANK.filter((w) => w.script === target.script).sort(
      (a, b) => Math.abs(a.length - target.length) - Math.abs(b.length - target.length)
    );
    for (const candidate of sameScriptByDistance) {
      if (chosen.length >= count) break;
      if (seenIds.has(candidate.id) || seenKana.has(candidate.kana)) continue;
      seenIds.add(candidate.id);
      seenKana.add(candidate.kana);
      chosen.push(candidate);
    }
  }

  // Nivel 4 (Fallback extremo de seguridad): solo si todo el script tuviera < 4 palabras
  if (chosen.length < count) {
    const otherScriptByDistance = [...WORDS_BANK].sort(
      (a, b) => Math.abs(a.length - target.length) - Math.abs(b.length - target.length)
    );
    for (const candidate of otherScriptByDistance) {
      if (chosen.length >= count) break;
      if (seenIds.has(candidate.id) || seenKana.has(candidate.kana)) continue;
      seenIds.add(candidate.id);
      seenKana.add(candidate.kana);
      chosen.push(candidate);
    }
  }

  return chosen;
}

export class TempleGameLoop {
  public readonly state: RuntimeGameState;
  public readonly audio: TempleAudio;
  public readonly save: GameSaveManager;
  private bridge: GameHostBridge;
  private phaseListeners = new Set<(phase: GamePhase) => void>();

  constructor(audio: TempleAudio, save: GameSaveManager, bridge: GameHostBridge) {
    const savedSettings = save.getData().settings;
    this.state = createInitialRuntimeState(
      'MENU',
      'words',
      savedSettings.kanaScriptFilter || 'both'
    );
    this.audio = audio;
    this.save = save;
    this.bridge = bridge;
    this.audio.setSfxEnabled(savedSettings.soundEnabled);
  }

  public onPhaseChange(listener: (phase: GamePhase) => void): () => void {
    this.phaseListeners.add(listener);
    return () => this.phaseListeners.delete(listener);
  }

  private setPhase(phase: GamePhase): void {
    transitionPhase(this.state, phase);
    this.phaseListeners.forEach((fn) => fn(phase));
  }

  public cycleKanaScriptFilter(): KanaScriptFilter {
    const order: KanaScriptFilter[] = ['both', 'hiragana', 'katakana'];
    const idx = order.indexOf(this.state.kanaScriptFilter);
    const next = order[(idx + 1) % order.length];
    this.state.kanaScriptFilter = next;
    this.save.updateSettings({ kanaScriptFilter: next });
    this.audio.playTone('tap');
    return next;
  }

  public startNewRun(mode?: GameMode): void {
    this.audio.cancelSpeech();
    const targetMode = mode ?? this.state.mode;
    const scriptFilter = this.save.getData().settings.kanaScriptFilter || this.state.kanaScriptFilter;
    resetRunIntoState(this.state, targetMode, scriptFilter);

    // Aplica las bonificaciones compradas/equipadas en la Tienda del Santuario
    const equippedIds = this.save.consumeEquippedShopBonuses();
    for (const bonusId of equippedIds) {
      const def = SHOP_BONUSES.find((b) => b.id === bonusId);
      if (def) {
        def.apply(this.state);
        this.state.activeShopBonusIds.push(def.id);
      }
    }

    this.save.recordRunStart();
    this.enterRoomForYokai(0);
    this.setPhase('BATTLE');
    this.audio.playTone(equippedIds.length > 0 ? 'heal' : 'tap');
    if (equippedIds.length > 0) {
      setFeedback(
        this.state,
        'exorcise',
        `🏮 ¡${equippedIds.length} bonificación(es) de la Tienda activadas!`,
        2.4
      );
    }
  }

  public openShop(): void {
    this.audio.cancelSpeech();
    this.state.revealCinematic = null;
    this.setPhase('SHOP');
    this.audio.playTone('tap');
  }

  public toggleShopBonus(bonusId: string): void {
    const def = SHOP_BONUSES.find((b) => b.id === bonusId);
    if (!def) return;
    const result = this.save.toggleShopBonus(def.id, def.cost);
    if (result.action === 'equipped') {
      this.audio.playTone('heal');
      setFeedback(this.state, 'exorcise', `🏮 ${def.name} equipada para tu próxima partida`, 2.0);
    } else if (result.action === 'refunded') {
      this.audio.playTone('tap');
      setFeedback(this.state, 'power', `↩️ ${def.name} retirada (+${def.cost} pts devueltos)`, 1.8);
    } else {
      this.audio.playTone('miss');
      setFeedback(
        this.state,
        'miss',
        `Necesitas ${def.cost} pts (tienes ${result.shop.bonusPoints} pts) · ¡Gana logros en partidas!`,
        2.0
      );
    }
  }

  public openPendingRecordEntry(): void {
    if (!this.state.pendingRecord) return;
    this.audio.playTone('victory');
    this.setPhase('RECORD_ENTRY');
  }

  /**
   * Continúa la misma expedición hacia el siguiente Templo (II, III, IV+ Ascensión):
   * conserva puntuación, reliquias, racha y Espíritu (+curación y recarga de poderes),
   * introduciendo nuevos yokais, mayor velocidad y mecánicas de reto (Cruzado / Niebla).
   */
  public continueNextTemple(): void {
    if (this.state.phase !== 'VICTORY') return;
    this.audio.cancelSpeech();

    const nextNumber = this.state.templeNumber + 1;
    const nextTemple = getTempleForNumber(nextNumber);
    this.state.templeNumber = nextNumber;
    this.state.currentTemple = nextTemple;

    // Recompensa entre templos: recupera Espíritu y recarga poderes tácticos
    const prevSpirit = this.state.spirit;
    const heal = GAME_CONFIG.TEMPLE_CLEAR_SPIRIT_HEAL + this.state.modifiers.templeClearHealBonus;
    this.state.spirit = Math.min(this.state.maxSpirit, this.state.spirit + heal);
    const actualHeal = this.state.spirit - prevSpirit;

    const refill = GAME_CONFIG.TEMPLE_CLEAR_POWER_REFILL + this.state.modifiers.templeClearPowerBonus;
    this.state.powers.romaji += refill;
    this.state.powers.hint += refill;
    this.state.powers.discard += refill + this.state.modifiers.discardBonusPerTemple;

    this.enterRoomForYokai(0);
    if (actualHeal > 0) {
      this.triggerSpiritVisualChange('heal', actualHeal, prevSpirit);
    }
    this.setPhase('BATTLE');
    this.audio.playTone(actualHeal > 0 ? 'heal' : 'exorcise');
    setFeedback(
      this.state,
      'exorcise',
      `⛩️ ${nextTemple.name} · +${heal} Espíritu y poderes recargados`,
      2.4
    );
    this.bridge.notify?.(`Entraste al ${nextTemple.name}`, '⛩️');
  }

  public openRanking(): void {
    this.audio.cancelSpeech();
    this.state.revealCinematic = null;
    this.setPhase('RANKING');
    this.audio.playTone('tap');
  }

  public openTrophies(tab: 'trophies' | 'challenges' = 'trophies'): void {
    this.audio.cancelSpeech();
    this.state.revealCinematic = null;
    this.state.trophiesTab = tab;
    this.setPhase('TROPHIES');
    this.audio.playTone('tap');
  }

  public setTrophiesTab(tab: 'trophies' | 'challenges'): void {
    if (this.state.trophiesTab === tab) return;
    this.state.trophiesTab = tab;
    this.audio.playTone('tap');
  }

  private enqueueTrophyBanner(
    item: Omit<NonNullable<RuntimeGameState['trophyBanner']>, 'remainingSec' | 'durationSec'>
  ): void {
    if (!this.state.trophyBanner) {
      this.state.trophyBanner = {
        ...item,
        remainingSec: GAME_CONFIG.TROPHY_BANNER_DURATION_SEC,
        durationSec: GAME_CONFIG.TROPHY_BANNER_DURATION_SEC,
      };
    } else {
      this.state.trophyQueue.push(item);
    }
  }

  private getTrophyBonusPoints(tier: 'bronze' | 'silver' | 'gold' | 'mythic'): number {
    switch (tier) {
      case 'bronze':
        return GAME_CONFIG.TROPHY_POINTS_BRONZE;
      case 'silver':
        return GAME_CONFIG.TROPHY_POINTS_SILVER;
      case 'gold':
        return GAME_CONFIG.TROPHY_POINTS_GOLD;
      case 'mythic':
        return GAME_CONFIG.TROPHY_POINTS_MYTHIC;
    }
  }

  private tryUnlockTrophy(trophyId: string): void {
    const def = ACHIEVEMENTS.find((a) => a.id === trophyId);
    if (!def) return;
    if (!this.save.unlockTrophy(trophyId)) return;

    // Recopila el trofeo ganado para mostrarlo al final de la ronda y sumar puntos de Tienda
    const bonusPoints = this.getTrophyBonusPoints(def.tier);
    if (this.state.phase === 'BATTLE' || this.state.phase === 'REWARD') {
      if (!this.state.runEarnedRewards.some((r) => r.id === def.id)) {
        this.state.runEarnedRewards.push({
          id: def.id,
          kind: 'trophy',
          icon: def.icon,
          name: def.name,
          bonusPoints,
          tier: def.tier,
        });
      }
    } else {
      // Logros desbloqueados fuera de combate (ej. firmar récord) acreditan de inmediato en Tienda
      this.save.addShopBonusPoints(bonusPoints);
      this.bridge.notify?.(`🏆 ${def.name}: +${bonusPoints} pts para la Tienda`, def.icon);
    }
    this.bridge.awardXp?.(def.xpReward, `Trofeo: ${def.name}`);
  }

  private tryCompleteChallenge(challengeId: string): void {
    if (this.state.runCompletedChallengeIds.includes(challengeId)) return;
    const def = ACTIVE_CHALLENGES.find((c) => c.id === challengeId);
    if (!def) return;

    this.state.runCompletedChallengeIds.push(challengeId);
    this.save.markChallengeCompleted(challengeId);

    // Efectos tácticos inmediatos durante la ronda
    if (def.powerReward === 'romaji') this.state.powers.romaji += 1;
    else if (def.powerReward === 'hint') this.state.powers.hint += 1;
    else if (def.powerReward === 'discard') this.state.powers.discard += 1;
    else if (def.powerReward === 'all') {
      this.state.powers.romaji += 1;
      this.state.powers.hint += 1;
      this.state.powers.discard += 1;
    }
    if (def.healSpirit) {
      const prevSpirit = this.state.spirit;
      this.state.spirit = Math.min(this.state.maxSpirit, this.state.spirit + def.healSpirit);
      const actualHeal = this.state.spirit - prevSpirit;
      if (actualHeal > 0) {
        this.triggerSpiritVisualChange('heal', actualHeal, prevSpirit);
      }
    }

    // Recopila el desafío superado para la entrega de premios y puntos extra al final de la ronda
    if (!this.state.runEarnedRewards.some((r) => r.id === def.id)) {
      this.state.runEarnedRewards.push({
        id: def.id,
        kind: 'challenge',
        icon: def.icon,
        name: def.name,
        bonusPoints: def.scoreBonus,
      });
    }
  }

  /**
   * Consolida los premios/logros ganados en la ronda al terminar, suma el puntaje extra
   * y deposita los puntos en la Tienda de Bonificaciones.
   */
  private settleRunRewards(): number {
    if (this.state.runBonusPointsAwarded > 0) {
      return this.state.runBonusPointsAwarded;
    }

    if (
      this.state.sealsClearedInRun > 0 &&
      !this.state.runEarnedRewards.some((r) => r.kind === 'offering')
    ) {
      const offeringPts = this.state.sealsClearedInRun * GAME_CONFIG.SEAL_OFFERING_POINTS_EACH;
      this.state.runEarnedRewards.push({
        id: 'run-seal-offering',
        kind: 'offering',
        icon: '🎴',
        name: `Ofrenda por ${this.state.sealsClearedInRun} sello${this.state.sealsClearedInRun === 1 ? '' : 's'}`,
        bonusPoints: offeringPts,
      });
    }

    const totalBonus = this.state.runEarnedRewards.reduce((acc, item) => acc + item.bonusPoints, 0);
    this.state.runBonusPointsAwarded = totalBonus;

    if (totalBonus > 0) {
      this.state.score += totalBonus;
      this.save.addShopBonusPoints(totalBonus);
    }
    return totalBonus;
  }

  public finishVictoryRun(): void {
    this.audio.cancelSpeech();
    this.settleRunRewards();
    const qual = this.save.evaluateRankingQualification(this.state.score);
    this.save.recordRunOutcome({
      won: true,
      templeNumber: this.state.templeNumber,
      score: this.state.score,
      bestRunStreak: this.state.bestRunStreak,
      wordsCleared: this.state.sealsClearedInRun,
      elapsedSec: this.state.runElapsedSec,
    });
    this.state.revealCinematic = null;

    if (qual.qualifies) {
      this.state.pendingRecord = {
        score: this.state.score,
        templeReached: this.state.templeNumber,
        mode: this.state.mode,
        bestStreak: this.state.bestRunStreak,
        won: true,
        isTopRecord: qual.isTopRecord,
        projectedRank: qual.projectedRank,
        selectedKanjis: [],
      };
      this.setPhase('RECORD_ENTRY');
      this.audio.playTone('victory');
      return;
    }

    this.setPhase('MENU');
  }

  public returnToMenu(): void {
    this.audio.cancelSpeech();
    this.state.revealCinematic = null;
    this.state.pendingRecord = null;
    this.setPhase('MENU');
  }

  public pickRecordKanji(badge: KanjiBadgeDef): void {
    const rec = this.state.pendingRecord;
    if (this.state.phase !== 'RECORD_ENTRY' || !rec) return;
    if (rec.selectedKanjis.length >= GAME_CONFIG.RANKING_KANJI_SLOTS) return;

    rec.selectedKanjis.push({
      kanji: badge.kanji,
      emoji: badge.emoji,
      meaning: badge.meaning,
    });
    this.audio.playTone('tap');
  }

  public removeRecordKanji(slotIndex?: number): void {
    const rec = this.state.pendingRecord;
    if (this.state.phase !== 'RECORD_ENTRY' || !rec || rec.selectedKanjis.length === 0) return;

    if (typeof slotIndex === 'number' && slotIndex >= 0 && slotIndex < rec.selectedKanjis.length) {
      rec.selectedKanjis.splice(slotIndex, 1);
    } else {
      rec.selectedKanjis.pop();
    }
    this.audio.playTone('tap');
  }

  public randomizeRecordKanjis(): void {
    const rec = this.state.pendingRecord;
    if (this.state.phase !== 'RECORD_ENTRY' || !rec) return;

    const picked = shuffleInPlace([...KANJI_BADGES]).slice(0, GAME_CONFIG.RANKING_KANJI_SLOTS);
    rec.selectedKanjis = picked.map((b) => ({
      kanji: b.kanji,
      emoji: b.emoji,
      meaning: b.meaning,
    }));
    this.audio.playTone('tap');
  }

  public confirmRecordEntry(): void {
    const rec = this.state.pendingRecord;
    if (this.state.phase !== 'RECORD_ENTRY' || !rec) return;
    if (rec.selectedKanjis.length < GAME_CONFIG.RANKING_KANJI_SLOTS) return;

    const [k0, k1, k2] = rec.selectedKanjis;
    const savedEntry = this.save.addRankingEntry({
      kanjiCode: [k0.kanji, k1.kanji, k2.kanji],
      kanjiEmojis: [k0.emoji, k1.emoji, k2.emoji],
      score: rec.score,
      templeReached: rec.templeReached,
      mode: rec.mode,
      bestStreak: rec.bestStreak,
    });

    this.state.lastRegisteredRankingId = savedEntry.id;
    this.state.pendingRecord = null;
    this.save.incrementAchievementCounter('recordsSigned', 1);
    this.tryUnlockTrophy('record-signer');
    this.audio.playTone('victory');
    this.bridge.notify?.(
      `Récord registrado: ${savedEntry.kanjiCode.join('')} (${savedEntry.score} pts)`,
      '🏆'
    );
    this.setPhase('RANKING');
  }

  public skipRecordEntry(): void {
    const rec = this.state.pendingRecord;
    const wasWin = Boolean(rec?.won);
    this.state.pendingRecord = null;
    this.setPhase(wasWin ? 'MENU' : 'GAME_OVER');
  }

  private enterRoomForYokai(index: number): void {
    const temple = this.state.currentTemple;
    const yokai = temple.yokais[index];
    if (!yokai) return;

    const totalSeals = Math.max(
      1,
      yokai.seals + temple.extraSeals + this.state.modifiers.yokaiExtraSeals
    );
    this.state.yokaiIndex = index;
    this.state.currentYokai = yokai;
    this.state.yokaiSealsMax = totalSeals;
    this.state.yokaiSealsRemaining = totalSeals;
    this.state.roomCurseStacks = 0;
    this.state.roomCurseShieldUsed = false;
    this.state.roomAudioUsedCount = 0;
    this.state.audioChargesRemaining = getFreeAudioChargesForYokai(this.state);
    this.state.attackProgress = 0;
    this.state.revealCinematic = null;

    this.save.recordStageProgress((this.state.templeNumber - 1) * 4 + index + 1);
    this.spawnNextTalisman();
  }

  private rollChallengeType(): TalismanChallengeType {
    const temple = this.state.currentTemple;
    const r = Math.random();
    if (r < temple.mistChance) {
      return 'mist';
    }
    if (r < temple.mistChance + temple.crossedChance) {
      return 'crossed';
    }
    return 'classic';
  }

  private buildContextualHint(target: WordEntry, challengeType: TalismanChallengeType): string {
    if (this.state.mode === 'kana') {
      const rowLabel = target.kanaRow ? target.kanaRow.toUpperCase() : '?';
      if (challengeType === 'crossed') {
        return `💡 Sonido «${target.romaji}» · Fila ${rowLabel} (${target.script === 'hiragana' ? 'Hiragana' : 'Katakana'})`;
      }
      return `💡 Fila ${rowLabel} · Su equivalente es ${target.meaning}`;
    }

    const firstSyllable = target.romaji.slice(0, Math.min(2, target.romaji.length));
    if (challengeType === 'crossed') {
      return `💡 Pista visual: ${target.emoji} · Empieza por «${firstSyllable}...»`;
    }
    return `💡 Significa «${target.meaning}» · Empieza por «${firstSyllable}...»`;
  }

  private spawnNextTalisman(excludeWordId?: string): void {
    const yokai = this.state.currentYokai;
    if (!yokai) return;

    // Modo Develar Paneles (3x3 = 9 paneles ocultos)
    if (isPanelGameMode(this.state.mode)) {
      const content = this.state.mode === 'panels_kana' ? 'kana' : 'words';
      const promptStyle = resolveBattlePanelPromptStyle(
        this.state.mode,
        this.state.templeNumber,
        this.state.yokaiIndex,
        this.state.kanaScriptFilter
      );
      const board = buildPanelBoard({
        content,
        promptStyle,
        allowedLevels: yokai.wordLevels,
        recentIds: this.state.recentWordIds,
        excludeId: excludeWordId,
        isPractice: false,
        templeNumber: this.state.templeNumber,
        kanaScriptFilter: this.state.kanaScriptFilter,
      });

      this.state.recentWordIds.push(board.target.id);
      if (this.state.recentWordIds.length > GAME_CONFIG.RECENT_WORD_MEMORY) {
        this.state.recentWordIds.shift();
      }

      this.state.talisman = null;
      this.state.panelBoard = board;
      this.state.attackProgress = 0;
      this.state.attackDurationSec = computeEffectiveAttackDuration(this.state, yokai);
      return;
    }

    this.state.panelBoard = null;
    const isKanaMode = this.state.mode === 'kana';
    const pool = isKanaMode
      ? getKanaByLevelsAndScript(yokai.wordLevels, this.state.kanaScriptFilter)
      : getWordsByLevels(yokai.wordLevels);

    const forbidden = new Set<string>(this.state.recentWordIds);
    if (excludeWordId) {
      forbidden.add(excludeWordId);
    }

    let candidates = pool.filter((w) => !forbidden.has(w.id));
    if (candidates.length === 0) {
      candidates = pool.filter((w) => w.id !== excludeWordId);
    }
    if (candidates.length === 0) {
      candidates = isKanaMode ? [...KANA_BANK] : [...WORDS_BANK];
    }

    const target = candidates[Math.floor(Math.random() * candidates.length)];
    const distractors = pickDistractors(
      target,
      yokai.wordLevels,
      GAME_CONFIG.DISTRACTOR_COUNT,
      this.state.mode,
      this.state.templeNumber
    );
    const options = shuffleInPlace([target, ...distractors]);

    this.state.recentWordIds.push(target.id);
    if (this.state.recentWordIds.length > GAME_CONFIG.RECENT_WORD_MEMORY) {
      this.state.recentWordIds.shift();
    }

    this.state.talisman = {
      target,
      options,
      challengeType: this.rollChallengeType(),
      elapsedSec: 0,
      audioUsedCount: 0,
      revealedRomajiIds: [],
      discardedOptionIds: [],
      hintRevealed: false,
      hintText: null,
    };

    // Reinicia barra de presión y calcula tiempo efectivo (base + templo + mejoras + maldición)
    this.state.attackProgress = 0;
    this.state.attackDurationSec = computeEffectiveAttackDuration(this.state, yokai);
  }

  /**
   * Poder 1 · Ver Romaji ([R]): revela la lectura en romaji en 1 opción (o en el objetivo en Paneles).
   */
  public usePowerRomaji(): void {
    if (this.state.phase !== 'BATTLE' || this.state.revealCinematic) return;

    if (this.state.panelBoard) {
      if (this.state.panelBoard.romajiRevealed) {
        setFeedback(this.state, 'power', `La lectura Romaji ya está visible: ${this.state.panelBoard.target.romaji}`);
        return;
      }
      if (this.state.powers.romaji <= 0) {
        setFeedback(this.state, 'power', 'Sin cargas de Romaji disponibles');
        return;
      }
      this.state.panelBoard.romajiRevealed = true;
      this.state.powers.romaji -= 1;
      const powersTotal = this.save.incrementAchievementCounter('powersUsed', 1);
      if (powersTotal >= 3) this.tryUnlockTrophy('tactician');
      this.audio.playTone('tap');
      setFeedback(
        this.state,
        'power',
        `👁️ Romaji revelado: ${this.state.panelBoard.target.romaji} (${this.state.panelBoard.target.kana})`
      );
      return;
    }

    const talisman = this.state.talisman;
    if (!talisman) return;
    if (this.state.powers.romaji <= 0) {
      setFeedback(this.state, 'power', 'Sin cargas de Romaji (recarga al cambiar de templo o con reliquias)');
      return;
    }

    const unrevealed = talisman.options.filter(
      (opt) =>
        !talisman.revealedRomajiIds.includes(opt.id) &&
        !talisman.discardedOptionIds.includes(opt.id)
    );
    if (unrevealed.length === 0) {
      setFeedback(this.state, 'power', 'Todas las opciones activas ya muestran su Romaji');
      return;
    }

    const revealCount = Math.max(1, this.state.modifiers.romajiRevealCountPerUse);
    const picked = shuffleInPlace([...unrevealed]).slice(0, revealCount);
    picked.forEach((p) => talisman.revealedRomajiIds.push(p.id));
    this.state.powers.romaji -= 1;
    const powersTotal = this.save.incrementAchievementCounter('powersUsed', 1);
    if (powersTotal >= 3) this.tryUnlockTrophy('tactician');
    this.audio.playTone('tap');

    const preview = picked.map((p) => `${p.kana} (${p.romaji})`).join(' · ');
    setFeedback(this.state, 'power', `👁️ Romaji revelado: ${preview}`);
  }

  /**
   * Poder 2 · Ver Pista ([H]): muestra una pista contextual sobre el talismán o tablero actual.
   */
  public usePowerHint(): void {
    if (this.state.phase !== 'BATTLE' || this.state.revealCinematic) return;

    if (this.state.panelBoard) {
      const board = this.state.panelBoard;
      if (board.hintRevealed) {
        setFeedback(this.state, 'power', 'Ya activaste la pista en este tablero');
        return;
      }
      if (this.state.powers.hint <= 0) {
        setFeedback(this.state, 'power', 'Sin cargas de Pista disponibles');
        return;
      }
      this.state.powers.hint -= 1;
      board.hintRevealed = true;
      board.hintText =
        board.content === 'kana'
          ? `💡 Fila «${(board.target.kanaRow || '?').toUpperCase()}» · ${board.target.meaning} (${board.target.romaji})`
          : `💡 Significa «${board.target.meaning}» · ${board.target.kana} (${board.target.romaji})`;
      if (this.state.modifiers.hintSlowAmount > 0) {
        this.state.attackProgress = Math.max(0, this.state.attackProgress - this.state.modifiers.hintSlowAmount);
      }
      const powersTotal = this.save.incrementAchievementCounter('powersUsed', 1);
      if (powersTotal >= 3) this.tryUnlockTrophy('tactician');
      this.audio.playTone('tap');
      setFeedback(this.state, 'power', board.hintText);
      return;
    }

    const talisman = this.state.talisman;
    if (!talisman) return;
    if (talisman.hintRevealed) {
      setFeedback(this.state, 'power', 'Ya activaste la pista en este talismán');
      return;
    }
    if (this.state.powers.hint <= 0) {
      setFeedback(this.state, 'power', 'Sin cargas de Pista disponibles');
      return;
    }

    this.state.powers.hint -= 1;
    talisman.hintRevealed = true;
    talisman.hintText = this.buildContextualHint(talisman.target, talisman.challengeType);

    if (this.state.modifiers.hintSlowAmount > 0) {
      this.state.attackProgress = Math.max(0, this.state.attackProgress - this.state.modifiers.hintSlowAmount);
    }

    const powersTotal = this.save.incrementAchievementCounter('powersUsed', 1);
    if (powersTotal >= 3) this.tryUnlockTrophy('tactician');
    this.audio.playTone('tap');
    setFeedback(this.state, 'power', talisman.hintText);
  }

  /**
   * Poder 3 · Descartar ([X]): elimina 1 opción incorrecta (o 2 paneles erróneos en modo Paneles).
   */
  public usePowerDiscard(): void {
    if (this.state.phase !== 'BATTLE' || this.state.revealCinematic) return;

    if (this.state.panelBoard) {
      if (this.state.powers.discard <= 0) {
        setFeedback(this.state, 'power', 'Sin cargas de Descartar disponibles');
        return;
      }
      const board = this.state.panelBoard;
      const hiddenWrong = board.tiles.filter(
        (t) => t.status === 'hidden' && t.entry.id !== board.target.id
      );
      if (hiddenWrong.length === 0) {
        setFeedback(this.state, 'power', 'No quedan paneles erróneos ocultos');
        return;
      }
      const toOpen = shuffleInPlace([...hiddenWrong]).slice(0, GAME_CONFIG.PANELS_DISCARD_COUNT);
      toOpen.forEach((t) => {
        t.status = 'discarded';
      });
      this.state.powers.discard -= 1;
      const powersTotal = this.save.incrementAchievementCounter('powersUsed', 1);
      if (powersTotal >= 3) this.tryUnlockTrophy('tactician');
      this.audio.playTone('tap');
      setFeedback(this.state, 'power', `✂️ ${toOpen.length} paneles erróneos descartados sin daño`);
      return;
    }

    const talisman = this.state.talisman;
    if (!talisman) return;
    if (this.state.powers.discard <= 0) {
      setFeedback(this.state, 'power', 'Sin cargas de Descartar disponibles');
      return;
    }

    const wrongCandidates = talisman.options.filter(
      (opt) => opt.id !== talisman.target.id && !talisman.discardedOptionIds.includes(opt.id)
    );
    if (wrongCandidates.length === 0) {
      setFeedback(this.state, 'power', 'No quedan opciones incorrectas por descartar');
      return;
    }

    const toEliminate = wrongCandidates[Math.floor(Math.random() * wrongCandidates.length)];
    talisman.discardedOptionIds.push(toEliminate.id);
    this.state.powers.discard -= 1;
    const powersTotal = this.save.incrementAchievementCounter('powersUsed', 1);
    if (powersTotal >= 3) this.tryUnlockTrophy('tactician');
    this.audio.playTone('tap');
    setFeedback(this.state, 'power', `✂️ Opción descartada: ${toEliminate.kana} (${toEliminate.meaning})`);
  }

  /**
   * Botón "Escuchar":
   * - 1 carga gratis por yokai (modificable por mejoras).
   * - Usar audio adicional avanza +25% (o valor modificado) la barra de ataque del yokai.
   */
  public triggerAudioHint(): void {
    if (this.state.phase !== 'BATTLE' || this.state.revealCinematic) return;
    const word = this.state.panelBoard?.target ?? this.state.talisman?.target;
    if (!word) return;

    if (this.state.talisman) this.state.talisman.audioUsedCount += 1;
    if (this.state.panelBoard) this.state.panelBoard.audioUsedCount += 1;
    this.state.roomAudioUsedCount += 1;

    const usedFreeCharge = this.state.audioChargesRemaining > 0;
    if (usedFreeCharge) {
      this.state.audioChargesRemaining -= 1;
      setFeedback(this.state, 'audio', '🔊 Escuchando talismán (carga gratis usada)');
    } else {
      const penalty = getEffectiveAudioPenalty(this.state);
      const penaltyPct = Math.round(penalty * 100);
      this.state.attackProgress = Math.min(1, this.state.attackProgress + penalty);
      setFeedback(this.state, 'audio', `🔊 Audio extra: ¡el yokai avanza +${penaltyPct}%!`);

      if (this.state.attackProgress >= 1) {
        void this.audio.speakWord(word.kana);
        this.handleYokaiAttack('¡El eco del audio despertó al yokai!');
        return;
      }
    }

    void this.audio.speakWord(word.kana).then((spoke) => {
      if (!spoke && this.state.phase === 'BATTLE') {
        setFeedback(
          this.state,
          'audio',
          usedFreeCharge
            ? '🔇 Voz japonesa no disponible en este momento (carga usada)'
            : '🔇 Voz japonesa no disponible en este momento'
        );
      }
    });
  }

  public selectOption(wordId: string): void {
    if (
      this.state.phase !== 'BATTLE' ||
      !this.state.talisman ||
      !this.state.currentYokai ||
      this.state.revealCinematic
    ) {
      return;
    }

    const currentTalisman = this.state.talisman;
    if (currentTalisman.discardedOptionIds.includes(wordId)) {
      return;
    }
    const isCorrect = wordId === currentTalisman.target.id;

    if (isCorrect) {
      this.handleCorrectSeal(currentTalisman.target, currentTalisman.options, currentTalisman.elapsedSec);
    } else {
      this.handleWrongSeal(currentTalisman.target, currentTalisman.options, wordId);
    }
  }

  /** Develar 1 de los 9 paneles en modo Combate (Paneles · Palabras o Letras) */
  public selectPanel(panelIndex: number): void {
    const board = this.state.panelBoard;
    const yokai = this.state.currentYokai;
    if (this.state.phase !== 'BATTLE' || !board || !yokai || this.state.revealCinematic) return;

    const tile = board.tiles[panelIndex];
    if (!tile || tile.status !== 'hidden') return;

    if (tile.entry.id === board.target.id) {
      tile.status = 'correct';
      const sampleWrong = board.tiles
        .filter((t) => t.entry.id !== board.target.id)
        .slice(0, 3)
        .map((t) => t.entry);
      const revealOptions = shuffleInPlace([board.target, ...sampleWrong]);
      this.handleCorrectSeal(board.target, revealOptions, board.elapsedSec);
      return;
    }

    // Panel erróneo: queda develado en rojo, pierde 1 vida y el yokai contraataca
    const prevSpirit = this.state.spirit;
    tile.status = 'wrong';
    board.wrongFlipsInRound += 1;
    this.state.spirit = Math.max(0, this.state.spirit - 1);
    this.triggerSpiritVisualChange('loss', -1, prevSpirit);
    this.state.streak = 0;
    this.state.screenShake = 1;
    this.state.monkHurtFlash = 1;
    this.audio.playTone('miss');
    this.save.recordWeakItem(board.target.id);

    // Maldición de sala por fallo (respetando escudo de Meditación Silenciosa)
    let curseApplied = false;
    if (this.state.modifiers.firstCurseShieldPerRoom && !this.state.roomCurseShieldUsed) {
      this.state.roomCurseShieldUsed = true;
    } else {
      this.state.roomCurseStacks += 1;
      curseApplied = true;
      this.state.attackDurationSec = computeEffectiveAttackDuration(this.state, yokai);
    }

    const wrongLabel =
      board.content === 'kana'
        ? `${tile.entry.kana} (${tile.entry.romaji})`
        : `${tile.entry.emoji} ${tile.entry.meaning} (${tile.entry.romaji})`;

      const cursePct = Math.round(
        Math.min(
          GAME_CONFIG.MAX_CURSE_TOTAL_REDUCTION,
          this.state.roomCurseStacks * getEffectiveCurseReductionPerStack(this.state)
        ) * 100
      );

      this.state.yokaiAttackAnimSec = 0;
      this.state.yokaiAttackCursePct = curseApplied ? cursePct : 0;

      if (this.state.spirit <= 0) {
        const sampleWrong = board.tiles
          .filter((t) => t.entry.id !== board.target.id)
          .slice(0, 3)
          .map((t) => t.entry);
        this.state.revealCinematic = {
          kind: 'miss',
          target: board.target,
          options: shuffleInPlace([board.target, ...sampleWrong]),
          chosenOptionId: tile.entry.id,
          sealDamage: 0,
          gainedScore: 0,
          isCrit: false,
          yokaiDefeated: false,
          spiritDepleted: true,
          curseApplied,
          cursePercent: cursePct,
          reasonText: `Develaste ${wrongLabel} en lugar de ${board.target.emoji} ${board.target.kana}. Tu Espíritu se agotó.`,
          elapsedSec: 0,
          durationSec: GAME_CONFIG.MISS_CINEMATIC_DURATION_SEC,
        };
        void this.audio.speakWord(board.target.kana);
        return;
      }

      setFeedback(
        this.state,
        'miss',
        `💥 ¡El yokai te ataca! Era ${wrongLabel} (-1 ♥) · Sigue buscando «${board.promptLabel}»`
      );
  }

  public skipRevealCinematic(): void {
    const cin = this.state.revealCinematic;
    if (!cin) return;
    if (cin.elapsedSec < GAME_CONFIG.REVEAL_SKIP_GUARD_SEC) return;
    this.completeRevealCinematic();
  }

  private completeRevealCinematic(): void {
    const cin = this.state.revealCinematic;
    if (!cin) return;
    this.state.revealCinematic = null;

    if (cin.spiritDepleted) {
      this.triggerGameOver(cin.reasonText || 'Tu Espíritu se agotó bajo el ataque del yokai.');
      return;
    }

    if (cin.yokaiDefeated && this.state.currentYokai) {
      this.handleYokaiDefeated(this.state.currentYokai);
      return;
    }

    if (this.state.phase === 'BATTLE') {
      // Regla anti-fuerza bruta: tanto al acertar como al fallar, siempre genera una nueva palabra
      this.spawnNextTalisman(cin.target.id);
    }
  }

  private handleCorrectSeal(target: WordEntry, options: WordEntry[], elapsedSec: number): void {
    const yokai = this.state.currentYokai;
    if (!yokai) return;

    // Regla 4: si ya tiene 3 seguidos (racha activa), este acierto resta 2 sellos (o modificado)
    const streakBonusActive = isStreakBonusReady(this.state);
    let sealDamage = streakBonusActive
      ? getEffectiveStreakDamage(this.state)
      : GAME_CONFIG.BASE_SEAL_DAMAGE;

    // Modificador opcional de mejora Sello del Viento (golpe relámpago)
    let quickTriggered = false;
    if (
      this.state.modifiers.quickSealThresholdSec > 0 &&
      elapsedSec <= this.state.modifiers.quickSealThresholdSec
    ) {
      sealDamage += this.state.modifiers.quickSealBonusDamage;
      quickTriggered = true;
    }

    this.state.streak += 1;
    this.state.bestRunStreak = Math.max(this.state.bestRunStreak, this.state.streak);
    this.state.sealsClearedInRun += 1;

    // Progreso de logros y desafíos en vivo durante el combate
    if (this.state.mode === 'kana' || this.state.mode === 'panels_kana') {
      const kTotal = this.save.incrementAchievementCounter('kanaSealsCleared', 1);
      if (kTotal >= 15) this.tryUnlockTrophy('kana-scholar');
    } else {
      const wTotal = this.save.incrementAchievementCounter('wordSealsCleared', 1);
      if (wTotal >= 25) this.tryUnlockTrophy('travel-lexicon');
    }
    if (this.state.streak >= 3) this.tryUnlockTrophy('streak-3');
    if (this.state.streak >= 7) this.tryUnlockTrophy('streak-7');
    if (this.state.sealsClearedInRun >= 5) this.tryCompleteChallenge('ch-seals-5');
    if (elapsedSec <= GAME_CONFIG.FAST_SEAL_CHALLENGE_SEC) {
      this.state.fastSealsInRun += 1;
      if (this.state.fastSealsInRun >= 3) this.tryCompleteChallenge('ch-fast-seals-3');
    }
    if (this.state.talisman && this.state.talisman.challengeType !== 'classic') {
      this.state.specialSealsInRun += 1;
      if (this.state.specialSealsInRun >= 3) this.tryCompleteChallenge('ch-special-3');
    }

    const gainedScore = Math.round(
      (GAME_CONFIG.SEAL_SCORE_BASE + this.state.streak * GAME_CONFIG.STREAK_SCORE_STEP) *
        this.state.modifiers.scoreMultiplier
    );
    this.state.score += gainedScore;
    if (this.state.score >= GAME_CONFIG.HIGH_SCORE_TROPHY_THRESHOLD) {
      this.tryUnlockTrophy('high-score-3000');
    }

    this.state.yokaiSealsRemaining = Math.max(0, this.state.yokaiSealsRemaining - sealDamage);
    this.state.monkPulse = 1;
    this.state.yokaiHitFlash = 1;
    this.state.attackProgress = 0;

    const yokaiDefeated = this.state.yokaiSealsRemaining <= 0;
    const isCrit = streakBonusActive || quickTriggered;
    const nextThreshold = getEffectiveStreakThreshold(this.state);

    // Refuerzo auditivo tras acertar (nunca antes de responder)
    void this.audio.speakWord(target.kana);
    this.save.recordWeakItem(target.id);

    if (yokaiDefeated) {
      this.audio.playTone(yokai.isBoss ? 'victory' : 'exorcise');
      setFeedback(this.state, 'exorcise', `✨ ¡Último sello completado! ${target.kana} (${target.romaji})`);
    } else if (isCrit) {
      this.audio.playTone('crit');
      setFeedback(
        this.state,
        'crit',
        `⚡ ¡Sello crítico -${sealDamage}! ${target.kana} (${target.romaji}) +${gainedScore}`
      );
    } else if (this.state.streak === nextThreshold) {
      this.audio.playTone('crit');
      setFeedback(
        this.state,
        'hit',
        `🔥 ¡Racha x${this.state.streak}! El próximo sello quitará ${getEffectiveStreakDamage(this.state)}`
      );
    } else {
      this.audio.playTone('hit');
      setFeedback(
        this.state,
        'hit',
        `💮 ¡Sello completado! ${target.kana} · ${target.romaji} (+${gainedScore})`
      );
    }

    // Inicia la cinemática de revelación (romaji + significado de las 4 opciones) pausando el ataque del yokai
    this.state.revealCinematic = {
      kind: 'hit',
      target,
      options: [...options],
      sealDamage,
      gainedScore,
      isCrit,
      yokaiDefeated,
      spiritDepleted: false,
      curseApplied: false,
      cursePercent: 0,
      elapsedSec: 0,
      durationSec: GAME_CONFIG.REVEAL_CINEMATIC_DURATION_SEC,
    };
  }

  private handleWrongSeal(
    discardedTarget: WordEntry,
    options: WordEntry[],
    chosenOptionId: string
  ): void {
    const prevSpirit = this.state.spirit;
    this.state.spirit = Math.max(0, this.state.spirit - 1);
    this.triggerSpiritVisualChange('loss', -1, prevSpirit);
    this.state.streak = 0;
    this.state.screenShake = 1;
    this.state.attackProgress = 0;
    this.audio.playTone('miss');

    // Refuerzo auditivo con la respuesta correcta tras el fallo + guardar en "Mis Fallos" del Dojo
    void this.audio.speakWord(discardedTarget.kana);
    this.save.recordWeakItem(discardedTarget.id);

    // Maldición de sala (-10% tiempo por cada fallo, o escudo de Meditación Silenciosa)
    let curseApplied = false;
    if (this.state.modifiers.firstCurseShieldPerRoom && !this.state.roomCurseShieldUsed) {
      this.state.roomCurseShieldUsed = true;
    } else {
      this.state.roomCurseStacks += 1;
      curseApplied = true;
    }

    const cursePct = Math.round(
      Math.min(
        GAME_CONFIG.MAX_CURSE_TOTAL_REDUCTION,
        this.state.roomCurseStacks * getEffectiveCurseReductionPerStack(this.state)
      ) * 100
    );

    const spiritDepleted = this.state.spirit <= 0;
    const reasonText = `Fallaste ${discardedTarget.emoji} (${discardedTarget.kana} · ${discardedTarget.romaji}). Tu Espíritu se agotó.`;

    setFeedback(
      this.state,
      'miss',
      curseApplied
        ? `💥 ¡El yokai contraataca! Era ${discardedTarget.kana} (${discardedTarget.romaji}) · Maldición -${cursePct}%`
        : `💥 ¡El yokai contraataca! Era ${discardedTarget.kana} (${discardedTarget.romaji}) · Escudo evitó Maldición`
    );

    // Cinemática de ataque del yokai + comparación clara (error en rojo vs correcta en verde)
    // Al finalizar la cinemática se descarta la palabra y se genera una nueva (sin reintento)
    this.state.revealCinematic = {
      kind: 'miss',
      target: discardedTarget,
      options: [...options],
      chosenOptionId,
      sealDamage: 0,
      gainedScore: 0,
      isCrit: false,
      yokaiDefeated: false,
      spiritDepleted,
      curseApplied,
      cursePercent: cursePct,
      reasonText,
      elapsedSec: 0,
      durationSec: GAME_CONFIG.MISS_CINEMATIC_DURATION_SEC,
    };
  }

  private handleYokaiAttack(customPrefix?: string): void {
    const currentTalisman = this.state.talisman;
    const currentBoard = this.state.panelBoard;
    const target = currentTalisman?.target ?? currentBoard?.target;
    const options = currentTalisman
      ? [...currentTalisman.options]
      : currentBoard
      ? shuffleInPlace([
          currentBoard.target,
          ...currentBoard.tiles
            .filter((t) => t.entry.id !== currentBoard.target.id)
            .slice(0, 3)
            .map((t) => t.entry),
        ])
      : [];

    const prevSpirit = this.state.spirit;
    this.state.spirit = Math.max(0, this.state.spirit - 1);
    this.triggerSpiritVisualChange('loss', -1, prevSpirit);
    this.state.streak = 0;
    this.state.screenShake = 1;
    this.state.attackProgress = 0;
    this.audio.playTone('miss');

    const spiritDepleted = this.state.spirit <= 0;
    const reasonText = 'El yokai rompió tu concentración y agotó tu Espíritu.';

    if (!target) {
      if (spiritDepleted) {
        this.triggerGameOver(reasonText);
      } else {
        this.spawnNextTalisman();
      }
      return;
    }

    void this.audio.speakWord(target.kana);
    this.save.recordWeakItem(target.id);

    setFeedback(
      this.state,
      'timeout',
      customPrefix
        ? `${customPrefix} (-1 ♥ · Era ${target.kana})`
        : `💥 ¡Ataque del yokai! -1 ♥ Espíritu · Era ${target.kana} (${target.romaji})`
    );

    this.state.revealCinematic = {
      kind: 'timeout',
      target,
      options,
      sealDamage: 0,
      gainedScore: 0,
      isCrit: false,
      yokaiDefeated: false,
      spiritDepleted,
      curseApplied: false,
      cursePercent: Math.round(
        Math.min(
          GAME_CONFIG.MAX_CURSE_TOTAL_REDUCTION,
          this.state.roomCurseStacks * getEffectiveCurseReductionPerStack(this.state)
        ) * 100
      ),
      reasonText,
      elapsedSec: 0,
      durationSec: GAME_CONFIG.MISS_CINEMATIC_DURATION_SEC,
    };
  }

  private handleYokaiDefeated(yokai: YokaiDef): void {
    const bonus = Math.round(
      (yokai.isBoss ? GAME_CONFIG.BOSS_DEFEAT_BONUS : GAME_CONFIG.YOKAI_DEFEAT_BONUS) *
        this.state.templeNumber *
        this.state.modifiers.scoreMultiplier
    );
    this.state.score += bonus;
    this.state.talisman = null;
    this.state.panelBoard = null;
    this.state.attackProgress = 0;

    // Trofeos y desafíos al purificar un yokai
    const exorcised = this.save.incrementAchievementCounter('yokaisExorcised', 1);
    if (exorcised >= 1) this.tryUnlockTrophy('first-exorcism');
    if (this.state.roomCurseStacks === 0) {
      this.tryCompleteChallenge('ch-perfect-room');
      if (yokai.isBoss) {
        this.save.incrementAchievementCounter('perfectBosses', 1);
        this.tryUnlockTrophy('clean-boss');
      }
    }
    if (this.state.roomAudioUsedCount === 0) {
      this.tryCompleteChallenge('ch-no-audio-yokai');
    }
    if (this.state.score >= GAME_CONFIG.HIGH_SCORE_TROPHY_THRESHOLD) {
      this.tryUnlockTrophy('high-score-3000');
    }

    this.bridge.awardXp?.(
      yokai.isBoss ? GAME_CONFIG.VICTORY_XP_REWARD : GAME_CONFIG.YOKAI_XP_REWARD,
      yokai.isBoss
        ? `Templo ${this.state.templeNumber} purificado: ${yokai.name}`
        : `Yokai exorcizado: ${yokai.name}`
    );

    const templeYokais = this.state.currentTemple.yokais;

    // ¿Era el jefe final del templo actual? -> VICTORY (con opción de continuar al siguiente templo!)
    if (yokai.isBoss || this.state.yokaiIndex >= templeYokais.length - 1) {
      this.state.templesClearedInRun += 1;
      if (this.state.templeNumber === 1) this.tryUnlockTrophy('temple-1-clear');
      if (this.state.templeNumber === 2) this.tryUnlockTrophy('temple-2-clear');
      if (this.state.templeNumber >= 3) this.tryUnlockTrophy('temple-3-clear');
      this.audio.playTone('victory');
      setFeedback(
        this.state,
        'exorcise',
        `⛩️ ¡${this.state.currentTemple.name} purificado! (+${bonus})`,
        2.5
      );
      this.save.recordTempleCleared({
        templeNumber: this.state.templeNumber,
        score: this.state.score,
        bestRunStreak: this.state.bestRunStreak,
        wordsCleared: this.state.sealsClearedInRun,
      });
      this.setPhase('VICTORY');
      return;
    }

    // Regla 6: pasar a REWARD y mostrar 3 cartas de mejora aleatorias
    this.audio.playTone('exorcise');
    this.state.rewardChoices = this.draftRewardChoices();
    setFeedback(this.state, 'exorcise', `✨ ¡${yokai.name} exorcizado! Elige 1 bendición`, 2.0);
    this.setPhase('REWARD');
  }

  private draftRewardChoices(): UpgradeDef[] {
    const owned = new Set(this.state.activeUpgradeIds);
    const available = ROGUELIKE_UPGRADES.filter((u) => !owned.has(u.id));
    const pool = available.length >= GAME_CONFIG.REWARD_CHOICES_COUNT ? available : [...ROGUELIKE_UPGRADES];
    return shuffleInPlace([...pool]).slice(0, GAME_CONFIG.REWARD_CHOICES_COUNT);
  }

  public chooseUpgrade(upgradeId: string): void {
    if (this.state.phase !== 'REWARD') return;
    const chosen = this.state.rewardChoices.find((u) => u.id === upgradeId);
    if (!chosen) return;

    const prevSpirit = this.state.spirit;
    chosen.apply(this.state);
    const deltaSpirit = this.state.spirit - prevSpirit;
    if (!this.state.activeUpgradeIds.includes(chosen.id)) {
      this.state.activeUpgradeIds.push(chosen.id);
    }
    if (this.state.activeUpgradeIds.length >= 3) {
      this.tryCompleteChallenge('ch-relic-3');
    }
    this.state.rewardChoices = [];
    this.audio.playTone(deltaSpirit > 0 ? 'heal' : 'hit');
    this.bridge.notify?.(`Reliquia obtenida: ${chosen.name}`, chosen.icon);

    const nextIndex = this.state.yokaiIndex + 1;
    this.enterRoomForYokai(nextIndex);
    if (deltaSpirit > 0) {
      this.triggerSpiritVisualChange('heal', deltaSpirit, prevSpirit);
    } else if (deltaSpirit < 0) {
      this.triggerSpiritVisualChange('loss', deltaSpirit, prevSpirit);
    }
    this.setPhase('BATTLE');
  }

  private triggerSpiritVisualChange(kind: 'heal' | 'loss', delta: number, prevCount: number): void {
    this.state.spiritAnimKind = kind;
    this.state.spiritAnimSec = 0;
    this.state.spiritAnimDelta = delta;
    this.state.spiritAnimPrevCount = prevCount;
    if (kind === 'heal') {
      this.audio.playTone('heal');
    }
  }

  private triggerGameOver(reason: string): void {
    this.audio.cancelSpeech();
    this.state.talisman = null;
    this.state.panelBoard = null;
    this.state.attackProgress = 0;
    setFeedback(this.state, 'miss', reason, 3);

    // Recopila los logros/premios ganados en esta ronda y deposita sus puntos extra en la Tienda
    this.settleRunRewards();

    const qual = this.save.evaluateRankingQualification(this.state.score);
    this.save.recordRunOutcome({
      won: false,
      templeNumber: this.state.templeNumber,
      score: this.state.score,
      bestRunStreak: this.state.bestRunStreak,
      wordsCleared: this.state.sealsClearedInRun,
      elapsedSec: this.state.runElapsedSec,
    });

    this.state.canSignRecordFromEnd = qual.qualifies;
    this.state.pendingRecord = qual.qualifies
      ? {
          score: this.state.score,
          templeReached: this.state.templeNumber,
          mode: this.state.mode,
          bestStreak: this.state.bestRunStreak,
          won: false,
          isTopRecord: qual.isTopRecord,
          projectedRank: qual.projectedRank,
          selectedKanjis: [],
        }
      : null;

    // Siempre pasa primero por GAME_OVER para mostrar la recopilación de premios y puntos de Tienda
    this.setPhase('GAME_OVER');
  }

  /**
   * Avance en tiempo real usando `deltaTime` (en segundos).
   */
  public tick(rawDt: number): void {
    const dt = Math.min(GAME_CONFIG.MAX_DELTA_TIME_SEC, Math.max(0, rawDt));

    if (this.state.monkPulse > 0) {
      this.state.monkPulse = Math.max(0, this.state.monkPulse - dt / GAME_CONFIG.MONK_PULSE_DURATION_SEC);
    }
    if (this.state.monkHurtFlash > 0) {
      this.state.monkHurtFlash = Math.max(0, this.state.monkHurtFlash - dt / 0.55);
    }
    if (this.state.yokaiAttackAnimSec >= 0) {
      this.state.yokaiAttackAnimSec += dt;
      if (this.state.yokaiAttackAnimSec >= 1.25) {
        this.state.yokaiAttackAnimSec = -1;
      }
    }
    if (this.state.spiritAnimSec >= 0 && this.state.spiritAnimKind !== 'none') {
      const maxDur =
        this.state.spiritAnimKind === 'heal'
          ? GAME_CONFIG.SPIRIT_HEAL_ANIM_SEC
          : GAME_CONFIG.SPIRIT_LOSS_ANIM_SEC;
      this.state.spiritAnimSec += dt;
      if (this.state.spiritAnimSec >= maxDur) {
        this.state.spiritAnimSec = -1;
        this.state.spiritAnimKind = 'none';
        this.state.spiritAnimDelta = 0;
      }
    }
    if (this.state.yokaiHitFlash > 0) {
      this.state.yokaiHitFlash = Math.max(0, this.state.yokaiHitFlash - dt / GAME_CONFIG.HIT_FLASH_DURATION_SEC);
    }
    if (this.state.screenShake > 0) {
      this.state.screenShake = Math.max(0, this.state.screenShake - dt / GAME_CONFIG.SHAKE_DURATION_SEC);
    }
    if (this.state.feedback) {
      this.state.feedback.remainingSec -= dt;
      if (this.state.feedback.remainingSec <= 0) {
        this.state.feedback = null;
      }
    }
    if (this.state.trophyBanner) {
      this.state.trophyBanner.remainingSec -= dt;
      if (this.state.trophyBanner.remainingSec <= 0) {
        const next = this.state.trophyQueue.shift();
        this.state.trophyBanner = next
          ? {
              ...next,
              remainingSec: GAME_CONFIG.TROPHY_BANNER_DURATION_SEC,
              durationSec: GAME_CONFIG.TROPHY_BANNER_DURATION_SEC,
            }
          : null;
      }
    }

    if (this.state.phase === 'BATTLE' && this.state.revealCinematic) {
      this.state.revealCinematic.elapsedSec += dt;
      if (this.state.revealCinematic.elapsedSec >= this.state.revealCinematic.durationSec) {
        this.completeRevealCinematic();
      }
      return;
    }

    if (this.state.phase === 'PRACTICE' && this.state.practice) {
      const pr = this.state.practice;
      if (pr.dummyHitAnim > 0) {
        pr.dummyHitAnim = Math.max(0, pr.dummyHitAnim - dt / 0.55);
      }
      if (pr.dummyWobble > 0) {
        pr.dummyWobble = Math.max(0, pr.dummyWobble - dt / 0.5);
      }
      if (pr.strikeElapsedSec >= 0) {
        pr.strikeElapsedSec += dt;
        if (pr.strikeElapsedSec >= GAME_CONFIG.PRACTICE_HIT_ANIM_SEC) {
          pr.strikeElapsedSec = -1;
        }
      }
      if (pr.feedback) {
        pr.feedback.elapsedSec += dt;
        // En Prueba de 10 Sellos avanza automáticamente tras ver el feedback
        if (
          pr.config.drill === 'warmup' &&
          !pr.warmupSummary &&
          pr.feedback.elapsedSec >= (pr.feedback.kind === 'hit' ? 1.05 : 1.75)
        ) {
          this.practiceNextCard();
        }
      } else if (!pr.warmupSummary) {
        pr.cardElapsedSec += dt;
      }
      return;
    }

    if (this.state.phase === 'BATTLE' && this.state.panelBoard && this.state.currentYokai) {
      this.state.runElapsedSec += dt;
      this.state.panelBoard.elapsedSec += dt;
      this.state.attackProgress += dt / Math.max(1, this.state.attackDurationSec);

      if (this.state.attackProgress >= 1) {
        this.state.attackProgress = 1;
        this.handleYokaiAttack();
      }
      return;
    }

    if (this.state.phase === 'BATTLE' && this.state.talisman && this.state.currentYokai) {
      this.state.runElapsedSec += dt;
      this.state.talisman.elapsedSec += dt;
      this.state.attackProgress += dt / Math.max(1, this.state.attackDurationSec);

      if (this.state.attackProgress >= 1) {
        this.state.attackProgress = 1;
        this.handleYokaiAttack();
      }
    }
  }

  // =========================================================================
  // MODO PRÁCTICA: DOJO DE SELLOS (道場 · 練習)
  // =========================================================================

  public openPracticeSetup(): void {
    this.audio.cancelSpeech();
    this.audio.playTone('tap');
    this.setPhase('PRACTICE_SETUP');
  }

  public setPracticeConfig(partial: Partial<PracticeConfig>): void {
    this.audio.playTone('tap');
    const next: PracticeConfig = {
      ...this.state.practiceConfig,
      ...partial,
    };
    // En Modo Letras Kana no existe nivel 3; normalizar a 'all' si se cambia de palabras a kana
    if (next.content === 'kana' && next.levelFilter === 3) {
      next.levelFilter = 'all';
    }
    this.state.practiceConfig = next;
  }

  public startPracticeSession(override?: Partial<PracticeConfig>): void {
    if (override) {
      this.setPracticeConfig(override);
    }
    this.audio.cancelSpeech();
    this.audio.playTone('tap');

    const config = { ...this.state.practiceConfig };
    const savedPractice = this.save.getPractice();
    const { pool, usingWeakFallback } = getPracticePool(config, savedPractice.weakIds);

    const { entry } = pickNextPracticeEntry({
      pool,
      reviewQueue: [],
      turnsSinceReview: 0,
      recentIds: [],
      masteredIds: savedPractice.masteredIds,
    });

    const session = this.createPracticeSessionForEntry(config, entry, pool, null);
    this.state.practice = session;

    if (usingWeakFallback) {
      setFeedback(
        this.state,
        'power',
        '✨ ¡Sin fallos pendientes aquí! Entrenando con todo el repertorio.',
        2.2
      );
    }

    this.setPhase('PRACTICE');
  }

  private createPracticeSessionForEntry(
    config: PracticeConfig,
    entry: WordEntry,
    pool: readonly WordEntry[],
    prev: PracticeSessionState | null
  ): PracticeSessionState {
    const savedPractice = this.save.getPractice();
    const isPanels = config.drill === 'panels';
    const panelBoard = isPanels
      ? buildPanelBoard({
          content: config.content,
          promptStyle: resolvePracticePanelPromptStyle(config),
          allowedLevels:
            config.levelFilter === 1 || config.levelFilter === 2 || config.levelFilter === 3
              ? [config.levelFilter]
              : undefined,
          weakIds: savedPractice.weakIds,
          onlyWeak: config.levelFilter === 'weak',
          recentIds: prev ? prev.recentIds : [],
          excludeId: prev?.target.id,
          isPractice: true,
          kanaScriptFilter: config.scriptFilter,
        })
      : null;

    const effectiveTarget = panelBoard ? panelBoard.target : entry;
    const options =
      config.drill === 'forge' || isPanels ? [] : buildPracticeOptions(effectiveTarget, config.content);
    const forge =
      config.drill === 'forge'
        ? buildForgeChallenge({ target: effectiveTarget, pool, content: config.content })
        : { expectedChars: [], slotLabels: [], sequenceEntries: [], tiles: [] };

    const recentIds = prev
      ? [...prev.recentIds.slice(-(GAME_CONFIG.RECENT_WORD_MEMORY - 1)), effectiveTarget.id]
      : [effectiveTarget.id];

    return {
      config,
      target: effectiveTarget,
      options,
      panelBoard,
      forgeExpectedChars: forge.expectedChars,
      forgeSlotLabels: forge.slotLabels,
      forgeSequenceEntries: forge.sequenceEntries,
      forgeTiles: forge.tiles,
      forgeSelectedTileIds: [],
      forgeHintsUsedOnCard: 0,
      forgedCollection: prev ? [...prev.forgedCollection] : [],
      showRomajiAid: prev ? prev.showRomajiAid : config.drill === 'forge',
      hintText: null,
      reviewQueue: prev ? [...prev.reviewQueue] : [],
      recentIds,
      turnsSinceReview: prev ? prev.turnsSinceReview : 0,
      completedCount: prev ? prev.completedCount : 0,
      correctCount: prev ? prev.correctCount : 0,
      streak: prev ? prev.streak : 0,
      bestStreak: prev ? prev.bestStreak : 0,
      cardElapsedSec: 0,
      totalResponseSec: prev ? prev.totalResponseSec : 0,
      feedback: null,
      dummyHitAnim: 0,
      dummyWobble: 0,
      strikeElapsedSec: -1,
      strikeEmoji: undefined,
      warmupSummary: null,
    };
  }

  public practiceSpeakCurrent(): void {
    const pr = this.state.practice;
    if (!pr || pr.warmupSummary) return;
    this.audio.playTone('tap');
    void this.audio.speakWord(pr.target.kana);
  }

  public practiceToggleRomaji(): void {
    const pr = this.state.practice;
    if (!pr || pr.warmupSummary) return;
    pr.showRomajiAid = !pr.showRomajiAid;
    this.audio.playTone('tap');
  }

  public practiceShowHint(): void {
    const pr = this.state.practice;
    if (!pr || pr.warmupSummary) return;
    pr.hintText = buildPracticeHint(pr);
    this.audio.playTone('tap');
  }

  /** Selección de opción en Sellos Guiados o Prueba de 10 Sellos */
  public practiceSelectOption(optionId: string): void {
    const pr = this.state.practice;
    if (!pr || pr.warmupSummary || pr.config.drill === 'forge') return;
    if (pr.feedback) return;

    const chosen = pr.options.find((o) => o.id === optionId);
    if (!chosen) return;

    const isCorrect = chosen.id === pr.target.id;
    const responseSec = Math.max(0.2, pr.cardElapsedSec);
    pr.completedCount += 1;
    pr.totalResponseSec += responseSec;

    void this.audio.speakWord(pr.target.kana);

    if (isCorrect) {
      pr.correctCount += 1;
      pr.streak += 1;
      pr.bestStreak = Math.max(pr.bestStreak, pr.streak);
      pr.reviewQueue = pr.reviewQueue.filter((id) => id !== pr.target.id);
      pr.dummyHitAnim = 1;
      pr.strikeElapsedSec = 0;
      this.state.monkPulse = 1;
      this.audio.playTone(pr.streak >= 3 ? 'crit' : 'hit');

      pr.feedback = {
        kind: 'hit',
        chosenOptionId: optionId,
        message: `💮 ¡Sello limpio! ${pr.target.kana} (${pr.target.romaji}) — ${pr.target.meaning}`,
        elapsedSec: 0,
      };

      const updatedSave = this.save.recordPracticeResult([pr.target.id], true);
      this.checkPracticeXpMilestone(updatedSave.totalSealsPracticed);
    } else {
      pr.streak = 0;
      pr.dummyWobble = 1;
      if (!pr.reviewQueue.includes(pr.target.id)) {
        pr.reviewQueue.push(pr.target.id);
      }
      this.audio.playTone('miss');

      pr.feedback = {
        kind: 'miss',
        chosenOptionId: optionId,
        message: `💡 ¡Sin presión! Era ${pr.target.kana} (${pr.target.romaji}). Añadido a tu repaso.`,
        elapsedSec: 0,
      };

      this.save.recordPracticeResult([pr.target.id], false);
    }

    if (
      pr.config.drill === 'warmup' &&
      pr.completedCount >= GAME_CONFIG.PRACTICE_WARMUP_TOTAL_SEALS
    ) {
      this.finishPracticeWarmup(pr);
    }
  }

  /** Tocar una ficha Kana en "Forja de Sellos" */
  public practiceTapForgeTile(tileId: string): void {
    const pr = this.state.practice;
    if (!pr || pr.warmupSummary || pr.config.drill !== 'forge') return;
    if (pr.feedback) return;

    const tile = pr.forgeTiles.find((t) => t.tileId === tileId);
    if (!tile || tile.used) return;
    if (pr.forgeSelectedTileIds.length >= pr.forgeExpectedChars.length) return;

    tile.used = true;
    pr.forgeSelectedTileIds.push(tile.tileId);
    this.audio.playTone('tap');

    // Al llenar todas las ranuras, evaluar el sello forjado
    if (pr.forgeSelectedTileIds.length === pr.forgeExpectedChars.length) {
      this.evaluateForgedSeal(pr);
    }
  }

  public practiceUndoForgeTile(): void {
    const pr = this.state.practice;
    if (!pr || pr.warmupSummary || pr.config.drill !== 'forge') return;
    if (pr.feedback) return;

    const lastId = pr.forgeSelectedTileIds.pop();
    if (!lastId) return;
    const tile = pr.forgeTiles.find((t) => t.tileId === lastId);
    if (tile) tile.used = false;
    this.audio.playTone('tap');
  }

  /** Revela y coloca automáticamente la siguiente ficha correcta en Forja de Sellos */
  public practiceRevealForgeNext(): void {
    const pr = this.state.practice;
    if (!pr || pr.warmupSummary || pr.config.drill !== 'forge') return;
    if (pr.feedback) return;

    const nextIdx = pr.forgeSelectedTileIds.length;
    if (nextIdx >= pr.forgeExpectedChars.length) return;

    const expectedChar = pr.forgeExpectedChars[nextIdx];
    const matchingTile = pr.forgeTiles.find((t) => !t.used && t.char === expectedChar);
    if (!matchingTile) {
      // Si el usuario ya había usado ese carácter en una posición errónea, limpiamos y ayudamos
      pr.hintText = buildPracticeHint(pr);
      this.audio.playTone('tap');
      return;
    }

    pr.forgeHintsUsedOnCard += 1;
    this.practiceTapForgeTile(matchingTile.tileId);
  }

  private evaluateForgedSeal(pr: PracticeSessionState): void {
    const builtChars = pr.forgeSelectedTileIds.map(
      (id) => pr.forgeTiles.find((t) => t.tileId === id)?.char ?? ''
    );
    const builtText = builtChars.join('');
    const expectedText = pr.forgeExpectedChars.join('');
    const isCorrect = builtText === expectedText;

    pr.completedCount += 1;
    pr.totalResponseSec += Math.max(0.3, pr.cardElapsedSec);

    const entryIds = [pr.target.id];

    void this.audio.speakWord(expectedText);

    if (isCorrect) {
      pr.correctCount += 1;
      pr.streak += 1;
      pr.bestStreak = Math.max(pr.bestStreak, pr.streak);
      pr.reviewQueue = pr.reviewQueue.filter((q) => q !== pr.target.id);
      pr.dummyHitAnim = 1;
      pr.strikeElapsedSec = 0;
      pr.strikeEmoji = pr.target.emoji;
      this.state.monkPulse = 1;
      this.audio.playTone(pr.streak >= 3 ? 'crit' : 'hit');

      // Añade la palabra forjada con su icono a la colección visible de la sesión
      const withoutDup = pr.forgedCollection.filter((b) => b.kana !== pr.target.kana);
      pr.forgedCollection = [
        {
          emoji: pr.target.emoji,
          kana: pr.target.kana,
          romaji: pr.target.romaji,
          meaning: pr.target.meaning,
        },
        ...withoutDup,
      ].slice(0, 6);

      pr.feedback = {
        kind: 'hit',
        builtText,
        message: `🖌️ ¡Sello forjado! ${pr.target.emoji} ${pr.target.kana} (${pr.target.romaji}) — ${pr.target.meaning}`,
        elapsedSec: 0,
      };

      const updatedSave = this.save.recordPracticeResult(entryIds, true);
      this.checkPracticeXpMilestone(updatedSave.totalSealsPracticed);
    } else {
      pr.streak = 0;
      pr.dummyWobble = 1;
      if (!pr.reviewQueue.includes(pr.target.id)) {
        pr.reviewQueue.push(pr.target.id);
      }
      this.audio.playTone('miss');

      const accidentalWord = findWordByKana(builtText);
      pr.feedback = {
        kind: 'miss',
        builtText,
        accidentalWord: accidentalWord && accidentalWord.id !== pr.target.id ? accidentalWord : undefined,
        message: `💡 Trazaste «${builtText}», la palabra «${pr.target.romaji}» se escribe «${expectedText}».`,
        elapsedSec: 0,
      };

      this.save.recordPracticeResult(entryIds, false);
    }
  }

  /** Permite reintentar el mismo talismán en el Dojo para fijar la memoria muscular */
  public practiceRetryCard(): void {
    const pr = this.state.practice;
    if (!pr || pr.warmupSummary) return;

    pr.feedback = null;
    pr.hintText = null;
    pr.cardElapsedSec = 0;
    pr.forgeSelectedTileIds = [];
    pr.forgeTiles.forEach((t) => {
      t.used = false;
    });
    this.audio.playTone('tap');
  }

  public practiceNextCard(): void {
    const pr = this.state.practice;
    if (!pr) return;

    if (pr.warmupSummary) {
      this.practiceRestartWarmup();
      return;
    }

    const savedPractice = this.save.getPractice();
    const { pool } = getPracticePool(pr.config, savedPractice.weakIds);

    const { entry, fromReview } = pickNextPracticeEntry({
      pool,
      reviewQueue: pr.reviewQueue,
      turnsSinceReview: pr.turnsSinceReview + 1,
      recentIds: pr.recentIds,
      masteredIds: savedPractice.masteredIds,
      excludeId: pr.target.id,
    });

    const next = this.createPracticeSessionForEntry(pr.config, entry, pool, pr);
    next.turnsSinceReview = fromReview ? 0 : pr.turnsSinceReview + 1;
    this.state.practice = next;
    this.audio.playTone('tap');
  }

  private finishPracticeWarmup(pr: PracticeSessionState): void {
    const summary = computeWarmupSummary(pr);
    pr.warmupSummary = summary;
    this.audio.playTone('victory');
    this.save.recordPracticeWarmupComplete(summary.accuracyPct, summary.avgSecPerSeal);
    this.bridge.awardXp?.(
      summary.xpEarned,
      `Dojo de Sellos: ${summary.rankTitle} (${summary.accuracyPct}%)`
    );
  }

  public practiceRestartWarmup(): void {
    this.startPracticeSession();
  }

  /** Muestra una pista libre sobre la palabra/letra objetivo en Modo Práctica · Paneles */
  public practiceHintPanel(): void {
    const pr = this.state.practice;
    if (!pr || !pr.panelBoard || pr.feedback) return;
    const b = pr.panelBoard;
    b.hintRevealed = true;
    b.hintText =
      b.content === 'kana'
        ? `💡 Fila «${(b.target.kanaRow || '?').toUpperCase()}» · ${b.target.meaning} (${b.target.romaji})`
        : `💡 Significa «${b.target.meaning}» · ${b.target.kana}${b.target.kanji ? ` (${b.target.kanji})` : ''}`;
    this.audio.playTone('tap');
  }

  /** Selecciona 1 de los 9 paneles en Modo Práctica · Develar Paneles (sin perder vidas) */
  public practiceSelectPanel(panelIndex: number): void {
    const pr = this.state.practice;
    if (!pr || !pr.panelBoard || pr.feedback) return;

    const board = pr.panelBoard;
    const tile = board.tiles[panelIndex];
    if (!tile || tile.status !== 'hidden') return;

    if (tile.entry.id === board.target.id) {
      tile.status = 'correct';
      pr.completedCount += 1;
      pr.correctCount += 1;
      pr.streak += 1;
      pr.bestStreak = Math.max(pr.bestStreak, pr.streak);
      pr.reviewQueue = pr.reviewQueue.filter((id) => id !== board.target.id);
      pr.dummyHitAnim = 1;
      pr.strikeElapsedSec = 0;
      pr.strikeEmoji = board.content === 'words' ? board.target.emoji : undefined;
      this.state.monkPulse = 1;
      this.audio.playTone(pr.streak >= 3 ? 'crit' : 'hit');
      void this.audio.speakWord(board.target.kana);

      const kanjiPart = board.target.kanji ? ` · ${board.target.kanji}` : '';
      pr.feedback = {
        kind: 'hit',
        message:
          board.content === 'kana'
            ? `🃏 ¡Panel correcto! ${board.target.kana} (${board.target.romaji}) — ${board.target.meaning}`
            : `🃏 ¡Panel correcto! ${board.target.emoji} ${board.target.kana}${kanjiPart} (${board.target.romaji}) — ${board.target.meaning}`,
        elapsedSec: 0,
      };

      const updatedSave = this.save.recordPracticeResult([board.target.id], true);
      this.checkPracticeXpMilestone(updatedSave.totalSealsPracticed);
      return;
    }

    // Panel erróneo en práctica: sin daño, queda abierto mostrando qué escondía
    tile.status = 'wrong';
    board.wrongFlipsInRound += 1;
    pr.streak = 0;
    pr.dummyWobble = 1;
    this.audio.playTone('miss');
    if (!pr.reviewQueue.includes(board.target.id)) {
      pr.reviewQueue.push(board.target.id);
    }
    this.save.recordWeakItem(board.target.id);

    const wrongInfo =
      board.content === 'kana'
        ? `${tile.entry.kana} (${tile.entry.romaji})`
        : `${tile.entry.emoji} ${tile.entry.meaning} (${tile.entry.romaji})`;
    setFeedback(
      this.state,
      'power',
      `💡 Ese panel era ${wrongInfo} · Sigue buscando «${board.promptLabel}» (sin perder vidas)`,
      2.2
    );
  }

  /** Salta directo desde el Dojo a un combate real en el Templo con el mismo contenido */
  public practiceLaunchRealTemple(): void {
    const cfg = this.state.practiceConfig;
    if (cfg.content === 'kana') {
      this.state.kanaScriptFilter = cfg.scriptFilter;
      this.save.updateSettings({ kanaScriptFilter: cfg.scriptFilter });
    }
    if (cfg.drill === 'panels') {
      this.startNewRun(cfg.content === 'kana' ? 'panels_kana' : 'panels_words');
      return;
    }
    this.startNewRun(cfg.content);
  }

  private checkPracticeXpMilestone(totalSealsPracticed: number): void {
    if (
      totalSealsPracticed > 0 &&
      totalSealsPracticed % GAME_CONFIG.PRACTICE_MILESTONE_SEALS === 0
    ) {
      this.bridge.awardXp?.(
        GAME_CONFIG.PRACTICE_MILESTONE_XP,
        `Entrenamiento Dojo (${totalSealsPracticed} sellos practicados)`
      );
      setFeedback(
        this.state,
        'exorcise',
        `🥋 ¡+${GAME_CONFIG.PRACTICE_MILESTONE_XP} XP de TabiGo por entrenar en el Dojo!`,
        2.0
      );
    }
  }
}
