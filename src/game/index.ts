import { TempleAudio } from './audio';
import { createDefaultGameSave, GAME_CONFIG, GAME_META, GAME_PALETTES } from './config';
import { ACHIEVEMENTS, ACTIVE_CHALLENGES } from './data/achievements';
import { KANA_BANK } from './data/kana';
import { KANJI_BADGES } from './data/kanjiBadges';
import { getTempleForNumber, TEMPLES } from './data/yokais';
import { TempleGameLoop, pickDistractors } from './gameLoop';
import { GameSaveManager, normalizeGameSave } from './save/GameSaveManager';
import { TempleGameUI } from './ui';
import type { GameHostBridge, GamePhase, GameSaveData, GameThemeMode } from './types';

export {
  ACHIEVEMENTS,
  ACTIVE_CHALLENGES,
  GAME_CONFIG,
  GAME_META,
  GAME_PALETTES,
  KANA_BANK,
  KANJI_BADGES,
  TEMPLES,
  getTempleForNumber,
  createDefaultGameSave,
};
export { TempleAudio, TempleGameLoop, pickDistractors, GameSaveManager, normalizeGameSave, TempleGameUI };
export type {
  GameHostBridge,
  GameMode,
  GamePhase,
  GameSaveData,
  GameThemeMode,
  KanaScriptFilter,
  RankingEntry,
  RuntimeGameState,
  UpgradeDef,
  WordEntry,
  YokaiDef,
} from './types';

export class GameEngine {
  public readonly audio: TempleAudio;
  public readonly save: GameSaveManager;
  public readonly loop: TempleGameLoop;
  public readonly ui: TempleGameUI;

  private running = false;
  private rafId: number | null = null;
  private lastTimestamp = 0;

  constructor(
    canvas: HTMLCanvasElement,
    bridge: GameHostBridge,
    initialTheme: GameThemeMode = 'light'
  ) {
    this.audio = new TempleAudio();
    this.save = new GameSaveManager(bridge);
    this.loop = new TempleGameLoop(this.audio, this.save, bridge);
    this.ui = new TempleGameUI(canvas, this.loop, bridge, initialTheme);
  }

  public onPhaseChange(listener: (phase: GamePhase) => void): () => void {
    return this.loop.onPhaseChange(listener);
  }

  public onSave(listener: (saved: GameSaveData) => void): () => void {
    return this.save.onSave(listener);
  }

  public setTheme(mode: GameThemeMode): void {
    this.ui.setTheme(mode);
  }

  public syncSave(raw?: Partial<GameSaveData>): void {
    this.save.syncFromExternal(raw);
    this.audio.setSfxEnabled(this.save.getData().settings.soundEnabled);
  }

  public start(): void {
    this.ui.resize();
    this.resume();
  }

  public resume(): void {
    if (this.running) return;
    this.running = true;
    this.ui.setEnabled(true);
    this.ui.resize();
    this.lastTimestamp = performance.now();
    this.rafId = requestAnimationFrame(this.frame);
  }

  public pause(): void {
    this.running = false;
    this.ui.setEnabled(false);
    this.audio.cancelSpeech();
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  private frame = (timestamp: number): void => {
    if (!this.running) return;
    const rawDt = (timestamp - this.lastTimestamp) / 1000;
    this.lastTimestamp = timestamp;

    this.loop.tick(rawDt);
    this.ui.render(Math.min(GAME_CONFIG.MAX_DELTA_TIME_SEC, Math.max(0, rawDt)));

    this.rafId = requestAnimationFrame(this.frame);
  };

  public destroy(): void {
    this.pause();
    this.ui.destroy();
    this.audio.destroy();
  }
}

export function createTabiGoGame(
  canvas: HTMLCanvasElement,
  bridge: GameHostBridge,
  initialTheme: GameThemeMode = 'light'
): GameEngine {
  return new GameEngine(canvas, bridge, initialTheme);
}
