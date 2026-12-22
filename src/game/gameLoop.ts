import { TempleAudio } from './audio';
import { GAME_CONFIG } from './config';
import { getKanaByLevelsAndScript, KANA_BANK } from './data/kana';
import { ROGUELIKE_UPGRADES } from './data/upgrades';
import { getWordsByLevels, WORDS_BANK } from './data/words';
import { TEMPLE_YOKAIS } from './data/yokais';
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
  RuntimeGameState,
  UpgradeDef,
  WordEntry,
  WordLevel,
} from './types';

function shuffleInPlace<T>(items: T[]): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}

/**
 * Generador inteligente de distractores con cascada de relajación de 4 niveles.
 * Garantiza 3 distractores únicos del mismo `script` y longitud `±1` siempre que sea posible,
 * sin romper jamás ante diccionarios reducidos ni filtrar la respuesta por alfabeto.
 */
export function pickDistractors(
  target: WordEntry,
  allowedLevels: readonly WordLevel[],
  count: number = GAME_CONFIG.DISTRACTOR_COUNT,
  mode: GameMode = 'words'
): WordEntry[] {
  const chosen: WordEntry[] = [];
  const seenIds = new Set<string>([target.id]);
  const seenKana = new Set<string>([target.kana]);

  const tryAddFromPool = (pool: WordEntry[]): void => {
    const shuffled = shuffleInPlace([...pool]);
    for (const candidate of shuffled) {
      if (chosen.length >= count) break;
      if (seenIds.has(candidate.id) || seenKana.has(candidate.kana)) continue;
      seenIds.add(candidate.id);
      seenKana.add(candidate.kana);
      chosen.push(candidate);
    }
  };

  if (mode === 'kana') {
    const levelPool = getKanaByLevelsAndScript(allowedLevels, target.script);
    // Nivel 1 (Óptimo en Kana): mismo script y misma fila fonética (p.ej. か con き/く/け/こ)
    if (target.kanaRow) {
      tryAddFromPool(levelPool.filter((k) => k.kanaRow === target.kanaRow));
    }
    // Nivel 2: mismo script dentro de los niveles de la sala
    if (chosen.length < count) {
      tryAddFromPool(levelPool);
    }
    // Nivel 3: mismo script en todo el banco Kana
    if (chosen.length < count) {
      tryAddFromPool(KANA_BANK.filter((k) => k.script === target.script));
    }
    return chosen;
  }

  const levelPool = getWordsByLevels(allowedLevels);
  const maxWin = GAME_CONFIG.TARGET_LENGTH_WINDOW;

  // Nivel 1 (Óptimo): mismo script, longitud ±1, dentro de los niveles de la sala
  tryAddFromPool(
    levelPool.filter(
      (w) => w.script === target.script && Math.abs(w.length - target.length) <= maxWin
    )
  );

  // Nivel 2: mismo script, longitud ±1, ampliando a todos los niveles del banco
  if (chosen.length < count) {
    tryAddFromPool(
      WORDS_BANK.filter(
        (w) => w.script === target.script && Math.abs(w.length - target.length) <= maxWin
      )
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
    this.save.recordRunStart();
    this.enterRoomForYokai(0);
    this.setPhase('BATTLE');
    this.audio.playTone('tap');
  }

  public returnToMenu(): void {
    this.audio.cancelSpeech();
    this.state.revealCinematic = null;
    this.setPhase('MENU');
  }

  private enterRoomForYokai(index: number): void {
    const yokai = TEMPLE_YOKAIS[index];
    if (!yokai) return;

    const totalSeals = Math.max(1, yokai.seals + this.state.modifiers.yokaiExtraSeals);
    this.state.yokaiIndex = index;
    this.state.currentYokai = yokai;
    this.state.yokaiSealsMax = totalSeals;
    this.state.yokaiSealsRemaining = totalSeals;
    this.state.roomCurseStacks = 0;
    this.state.roomCurseShieldUsed = false;
    this.state.audioChargesRemaining = getFreeAudioChargesForYokai(this.state);
    this.state.attackProgress = 0;
    this.state.revealCinematic = null;

    this.save.recordStageProgress(index + 1);
    this.spawnNextTalisman();
  }

  private spawnNextTalisman(excludeWordId?: string): void {
    const yokai = this.state.currentYokai;
    if (!yokai) return;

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
      this.state.mode
    );
    const options = shuffleInPlace([target, ...distractors]);

    this.state.recentWordIds.push(target.id);
    if (this.state.recentWordIds.length > GAME_CONFIG.RECENT_WORD_MEMORY) {
      this.state.recentWordIds.shift();
    }

    this.state.talisman = {
      target,
      options,
      elapsedSec: 0,
      audioUsedCount: 0,
    };

    // Reinicia barra de presión y calcula tiempo efectivo (base + mejoras + maldición)
    this.state.attackProgress = 0;
    this.state.attackDurationSec = computeEffectiveAttackDuration(this.state, yokai);
  }

  /**
   * Botón "Escuchar":
   * - 1 carga gratis por yokai (modificable por mejoras).
   * - Usar audio adicional avanza +25% (o valor modificado) la barra de ataque del yokai.
   */
  public triggerAudioHint(): void {
    if (this.state.phase !== 'BATTLE' || !this.state.talisman || this.state.revealCinematic) return;

    const word = this.state.talisman.target;
    this.state.talisman.audioUsedCount += 1;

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
    const isCorrect = wordId === currentTalisman.target.id;

    if (isCorrect) {
      this.handleCorrectSeal(currentTalisman.target, currentTalisman.options, currentTalisman.elapsedSec);
    } else {
      this.handleWrongSeal(currentTalisman.target);
    }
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

    if (cin.yokaiDefeated && this.state.currentYokai) {
      this.handleYokaiDefeated(this.state.currentYokai);
      return;
    }

    if (this.state.phase === 'BATTLE') {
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

    const gainedScore = Math.round(
      (GAME_CONFIG.SEAL_SCORE_BASE + this.state.streak * GAME_CONFIG.STREAK_SCORE_STEP) *
        this.state.modifiers.scoreMultiplier
    );
    this.state.score += gainedScore;

    this.state.yokaiSealsRemaining = Math.max(0, this.state.yokaiSealsRemaining - sealDamage);
    this.state.monkPulse = 1;
    this.state.yokaiHitFlash = 1;
    this.state.attackProgress = 0;

    const yokaiDefeated = this.state.yokaiSealsRemaining <= 0;
    const isCrit = streakBonusActive || quickTriggered;
    const nextThreshold = getEffectiveStreakThreshold(this.state);

    // Refuerzo auditivo tras acertar (nunca antes de responder)
    void this.audio.speakWord(target.kana);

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
      target,
      options: [...options],
      sealDamage,
      gainedScore,
      isCrit,
      yokaiDefeated,
      elapsedSec: 0,
      durationSec: GAME_CONFIG.REVEAL_CINEMATIC_DURATION_SEC,
    };
  }

  private handleWrongSeal(discardedTarget: WordEntry): void {
    this.state.spirit = Math.max(0, this.state.spirit - 1);
    this.state.streak = 0;
    this.state.screenShake = 1;
    this.audio.playTone('miss');

    // Maldición de sala (-10% tiempo por cada fallo, o escudo de Meditación Silenciosa)
    let curseApplied = false;
    if (this.state.modifiers.firstCurseShieldPerRoom && !this.state.roomCurseShieldUsed) {
      this.state.roomCurseShieldUsed = true;
    } else {
      this.state.roomCurseStacks += 1;
      curseApplied = true;
    }

    if (this.state.spirit <= 0) {
      this.triggerGameOver(`Fallaste ${discardedTarget.emoji} (${discardedTarget.kana}). Tu Espíritu se agotó.`);
      return;
    }

    const cursePct = Math.round(
      Math.min(
        GAME_CONFIG.MAX_CURSE_TOTAL_REDUCTION,
        this.state.roomCurseStacks * getEffectiveCurseReductionPerStack(this.state)
      ) * 100
    );

    setFeedback(
      this.state,
      'miss',
      curseApplied
        ? `❌ Era ${discardedTarget.kana} · -1 Espíritu · Maldición -${cursePct}% tiempo`
        : `❌ Era ${discardedTarget.kana} · -1 Espíritu (Escudo bloqueó Maldición)`
    );

    // Regla 3: NO puede reintentar la misma palabra; se descarta y se genera nueva palabra + distractores
    this.spawnNextTalisman(discardedTarget.id);
  }

  private handleYokaiAttack(customPrefix?: string): void {
    const discardedId = this.state.talisman?.target.id;
    const discardedKana = this.state.talisman?.target.kana || '';

    this.state.spirit = Math.max(0, this.state.spirit - 1);
    this.state.streak = 0;
    this.state.screenShake = 1;
    this.audio.playTone('miss');

    if (this.state.spirit <= 0) {
      this.triggerGameOver('El yokai rompió tu concentración y agotó tu Espíritu.');
      return;
    }

    setFeedback(
      this.state,
      'timeout',
      customPrefix
        ? `${customPrefix} (-1 Espíritu · Era ${discardedKana})`
        : `💥 ¡El yokai atacó! -1 Espíritu · Racha a 0 (Era ${discardedKana})`
    );

    // Regla 5: resetea racha y cambia la palabra
    this.spawnNextTalisman(discardedId);
  }

  private handleYokaiDefeated(yokai: (typeof TEMPLE_YOKAIS)[number]): void {
    const bonus = Math.round(
      (yokai.isBoss ? GAME_CONFIG.BOSS_DEFEAT_BONUS : GAME_CONFIG.YOKAI_DEFEAT_BONUS) *
        this.state.modifiers.scoreMultiplier
    );
    this.state.score += bonus;
    this.state.talisman = null;
    this.state.attackProgress = 0;

    this.bridge.awardXp?.(
      yokai.isBoss ? GAME_CONFIG.VICTORY_XP_REWARD : GAME_CONFIG.YOKAI_XP_REWARD,
      yokai.isBoss ? `Exorcismo final: ${yokai.name}` : `Yokai exorcizado: ${yokai.name}`
    );

    // ¿Era el jefe final? -> VICTORY
    if (yokai.isBoss || this.state.yokaiIndex >= TEMPLE_YOKAIS.length - 1) {
      this.audio.playTone('victory');
      setFeedback(this.state, 'exorcise', `⛩️ ¡${yokai.name} purificado! Templo a salvo (+${bonus})`, 2.5);
      this.save.recordRunOutcome({
        won: true,
        score: this.state.score,
        bestRunStreak: this.state.bestRunStreak,
        wordsCleared: this.state.sealsClearedInRun,
        elapsedSec: this.state.runElapsedSec,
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

    chosen.apply(this.state);
    if (!this.state.activeUpgradeIds.includes(chosen.id)) {
      this.state.activeUpgradeIds.push(chosen.id);
    }
    this.state.rewardChoices = [];
    this.audio.playTone('hit');
    this.bridge.notify?.(`Reliquia obtenida: ${chosen.name}`, chosen.icon);

    const nextIndex = this.state.yokaiIndex + 1;
    this.enterRoomForYokai(nextIndex);
    this.setPhase('BATTLE');
  }

  private triggerGameOver(reason: string): void {
    this.audio.cancelSpeech();
    this.state.talisman = null;
    this.state.attackProgress = 0;
    setFeedback(this.state, 'miss', reason, 3);
    this.save.recordRunOutcome({
      won: false,
      score: this.state.score,
      bestRunStreak: this.state.bestRunStreak,
      wordsCleared: this.state.sealsClearedInRun,
      elapsedSec: this.state.runElapsedSec,
    });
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

    if (this.state.phase === 'BATTLE' && this.state.revealCinematic) {
      this.state.revealCinematic.elapsedSec += dt;
      if (this.state.revealCinematic.elapsedSec >= this.state.revealCinematic.durationSec) {
        this.completeRevealCinematic();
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
}
