import { GAME_CONFIG, GAME_META, GAME_PALETTES } from './config';
import { TEMPLE_YOKAIS } from './data/yokais';
import type { TempleGameLoop } from './gameLoop';
import {
  getEffectiveAudioPenalty,
  getEffectiveCurseReductionPerStack,
  getEffectiveStreakDamage,
  getEffectiveStreakThreshold,
  isStreakBonusReady,
} from './state';
import type {
  GameHostBridge,
  GameThemeMode,
  RevealCinematicState,
  RuntimeGameState,
  ThemePalette,
  UpgradeDef,
  YokaiDef,
} from './types';

interface HitBox {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  onClick: () => void;
}

interface FloatingPetal {
  x: number;
  y: number;
  size: number;
  vy: number;
  vx: number;
  angle: number;
  spin: number;
}

function drawRoundedRect(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const rad = Math.min(r, w / 2, h / 2);
  g.beginPath();
  g.moveTo(x + rad, y);
  g.arcTo(x + w, y, x + w, y + h, rad);
  g.arcTo(x + w, y + h, x, y + h, rad);
  g.arcTo(x, y + h, x, y, rad);
  g.arcTo(x, y, x + w, y, rad);
  g.closePath();
}

function wrapText(
  g: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.split(' ');
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (g.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines;
}

export class TempleGameUI {
  private canvas: HTMLCanvasElement;
  private g: CanvasRenderingContext2D;
  private container: HTMLElement;
  private loop: TempleGameLoop;
  private bridge: GameHostBridge;

  private theme: GameThemeMode = 'light';
  private width = 820;
  private height = 560;
  private animTime = 0;

  private hitBoxes: HitBox[] = [];
  private pointerX = -9999;
  private pointerY = -9999;
  private hoveredId: string | null = null;
  private enabled = false;

  private petals: FloatingPetal[] = [];
  private resizeObserver: ResizeObserver | null = null;

  constructor(
    canvas: HTMLCanvasElement,
    loop: TempleGameLoop,
    bridge: GameHostBridge,
    initialTheme: GameThemeMode = 'light'
  ) {
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('No se pudo obtener el contexto 2D del Canvas');
    }
    this.canvas = canvas;
    this.g = ctx;
    this.container = canvas.parentElement || canvas;
    this.loop = loop;
    this.bridge = bridge;
    this.theme = initialTheme;

    this.initPetals();
    this.attachEvents();
    this.resize();
  }

  private initPetals(): void {
    this.petals = [];
    for (let i = 0; i < 14; i++) {
      this.petals.push({
        x: Math.random() * 820,
        y: Math.random() * 560,
        size: 3.5 + Math.random() * 4.5,
        vy: 10 + Math.random() * 14,
        vx: -5 - Math.random() * 10,
        angle: Math.random() * Math.PI * 2,
        spin: (Math.random() - 0.5) * 1.4,
      });
    }
  }

  public setTheme(mode: GameThemeMode): void {
    this.theme = mode;
  }

  public setEnabled(active: boolean): void {
    this.enabled = active;
    if (!active) {
      this.hoveredId = null;
      this.canvas.style.cursor = 'default';
    }
  }

  public resize(): void {
    const rect = this.container.getBoundingClientRect();
    const cssW = Math.max(310, Math.floor(rect.width || 820));
    const isNarrow = cssW < 560;
    const defaultH = isNarrow ? 610 : 560;
    const cssH = Math.max(
      defaultH,
      Math.min(720, Math.floor(rect.height > 200 ? rect.height : defaultH))
    );

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = cssW;
    this.height = cssH;

    this.canvas.width = Math.floor(cssW * dpr);
    this.canvas.height = Math.floor(cssH * dpr);
    this.canvas.style.width = `${cssW}px`;
    this.canvas.style.height = `${cssH}px`;

    this.g.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  private toCanvasCoords(clientX: number, clientY: number): { x: number; y: number } {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return { x: -9999, y: -9999 };
    return {
      x: ((clientX - rect.left) / rect.width) * this.width,
      y: ((clientY - rect.top) / rect.height) * this.height,
    };
  }

  private findHitBox(x: number, y: number): HitBox | null {
    for (let i = this.hitBoxes.length - 1; i >= 0; i--) {
      const b = this.hitBoxes[i];
      if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) {
        return b;
      }
    }
    return null;
  }

  private handlePointerMove = (e: PointerEvent): void => {
    if (!this.enabled) return;
    const p = this.toCanvasCoords(e.clientX, e.clientY);
    this.pointerX = p.x;
    this.pointerY = p.y;
    const hit = this.findHitBox(p.x, p.y);
    this.hoveredId = hit ? hit.id : null;
    this.canvas.style.cursor = hit ? 'pointer' : 'default';
  };

  private handlePointerDown = (e: PointerEvent): void => {
    if (!this.enabled) return;
    const p = this.toCanvasCoords(e.clientX, e.clientY);
    this.pointerX = p.x;
    this.pointerY = p.y;
    const hit = this.findHitBox(p.x, p.y);
    if (hit) {
      hit.onClick();
    }
  };

  private handlePointerLeave = (): void => {
    this.pointerX = -9999;
    this.pointerY = -9999;
    this.hoveredId = null;
    this.canvas.style.cursor = 'default';
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (!this.enabled) return;
    const activeTag = (document.activeElement?.tagName || '').toLowerCase();
    if (activeTag === 'input' || activeTag === 'textarea') return;

    const state = this.loop.state;
    if (state.phase === 'BATTLE' && state.revealCinematic) {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        this.loop.skipRevealCinematic();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        this.loop.returnToMenu();
      }
      return;
    }
    if (state.phase === 'BATTLE' && state.talisman) {
      if (e.key === '1' || e.key === '2' || e.key === '3' || e.key === '4') {
        const idx = parseInt(e.key, 10) - 1;
        const opt = state.talisman.options[idx];
        if (opt) {
          e.preventDefault();
          this.loop.selectOption(opt.id);
        }
      } else if (e.key === ' ' || e.key.toLowerCase() === 'e') {
        e.preventDefault();
        this.loop.triggerAudioHint();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        this.loop.returnToMenu();
      }
    } else if (state.phase === 'REWARD') {
      if (e.key === '1' || e.key === '2' || e.key === '3') {
        const idx = parseInt(e.key, 10) - 1;
        const choice = state.rewardChoices[idx];
        if (choice) {
          e.preventDefault();
          this.loop.chooseUpgrade(choice.id);
        }
      }
    } else if (state.phase === 'MENU' || state.phase === 'GAME_OVER' || state.phase === 'VICTORY') {
      if (e.key === 'Enter') {
        e.preventDefault();
        this.loop.startNewRun();
      }
    }
  };

  private handleWindowResize = (): void => {
    this.resize();
  };

  private attachEvents(): void {
    this.canvas.addEventListener('pointermove', this.handlePointerMove);
    this.canvas.addEventListener('pointerdown', this.handlePointerDown);
    this.canvas.addEventListener('pointerleave', this.handlePointerLeave);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('resize', this.handleWindowResize);
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.resize());
      this.resizeObserver.observe(this.container);
    }
  }

  public render(dt: number): void {
    this.animTime += dt;
    this.hitBoxes = [];

    const state = this.loop.state;
    const palette = GAME_PALETTES[this.theme];
    const g = this.g;

    g.save();
    // Sacudida breve al recibir daño
    if (state.screenShake > 0) {
      const mag = state.screenShake * 7;
      g.translate((Math.random() - 0.5) * mag, (Math.random() - 0.5) * mag);
    }

    this.drawTempleBackdrop(g, palette, dt);

    switch (state.phase) {
      case 'MENU':
        this.renderMenu(g, palette, state);
        break;
      case 'BATTLE':
        this.renderBattle(g, palette, state);
        break;
      case 'REWARD':
        this.renderReward(g, palette, state);
        break;
      case 'GAME_OVER':
        this.renderEndScreen(g, palette, state, false);
        break;
      case 'VICTORY':
        this.renderEndScreen(g, palette, state, true);
        break;
    }

    g.restore();

    // Actualiza hover para el cursor tras construir los hitboxes del frame
    const hit = this.findHitBox(this.pointerX, this.pointerY);
    this.hoveredId = hit ? hit.id : null;
    this.canvas.style.cursor = hit ? 'pointer' : 'default';
  }

  private drawTempleBackdrop(g: CanvasRenderingContext2D, palette: ThemePalette, dt: number): void {
    const grad = g.createLinearGradient(0, 0, 0, this.height);
    grad.addColorStop(0, palette.bg);
    grad.addColorStop(1, palette.bgAccent);
    g.fillStyle = grad;
    g.fillRect(0, 0, this.width, this.height);

    // Silueta geométrica sutil de puerta Torii en el fondo
    g.save();
    g.fillStyle = palette.primarySoft;
    g.globalAlpha = palette.mode === 'dark' ? 0.25 : 0.45;
    const cx = this.width / 2;
    const topBarY = 58;
    const span = Math.min(340, this.width * 0.55);
    g.fillRect(cx - span / 2 - 14, topBarY, span + 28, 10);
    g.fillRect(cx - span / 2, topBarY + 22, span, 7);
    g.fillRect(cx - span * 0.34, topBarY + 8, 10, this.height * 0.44);
    g.fillRect(cx + span * 0.34 - 10, topBarY + 8, 10, this.height * 0.44);
    g.restore();

    // Pétalos sakura flotando
    g.save();
    g.fillStyle = palette.petal;
    for (const p of this.petals) {
      p.y += p.vy * dt;
      p.x += (p.vx + Math.sin(p.angle) * 7) * dt;
      p.angle += p.spin * dt;
      if (p.y > this.height + 12) {
        p.y = -10;
        p.x = Math.random() * (this.width + 40);
      }
      if (p.x < -16) p.x = this.width + 12;

      g.save();
      g.translate(p.x, p.y);
      g.rotate(p.angle);
      g.beginPath();
      g.ellipse(0, 0, p.size, p.size * 0.52, 0, 0, Math.PI * 2);
      g.fill();
      g.restore();
    }
    g.restore();
  }

  private drawInteractiveButton(
    g: CanvasRenderingContext2D,
    palette: ThemePalette,
    opts: {
      id: string;
      x: number;
      y: number;
      w: number;
      h: number;
      label: string;
      sublabel?: string;
      badge?: string;
      variant?: 'primary' | 'secondary' | 'ghost' | 'warning';
      onClick: () => void;
    }
  ): void {
    this.hitBoxes.push({
      id: opts.id,
      x: opts.x,
      y: opts.y,
      w: opts.w,
      h: opts.h,
      onClick: opts.onClick,
    });

    const hovered = this.hoveredId === opts.id;
    const variant = opts.variant || 'secondary';

    g.save();
    if (variant === 'primary' || hovered) {
      g.shadowColor = palette.shadow;
      g.shadowBlur = hovered ? 14 : 8;
      g.shadowOffsetY = hovered ? 4 : 2;
    }

    drawRoundedRect(g, opts.x, opts.y, opts.w, opts.h, 14);
    if (variant === 'primary') {
      g.fillStyle = palette.primary;
      g.fill();
    } else if (variant === 'warning') {
      g.fillStyle = hovered ? palette.dangerSoft : palette.tertiarySoft;
      g.fill();
      g.lineWidth = 1.5;
      g.strokeStyle = palette.tertiary;
      g.stroke();
    } else if (variant === 'ghost') {
      g.fillStyle = hovered ? palette.surfaceHover : 'transparent';
      g.fill();
      g.lineWidth = 1;
      g.strokeStyle = hovered ? palette.outlineStrong : palette.outline;
      g.stroke();
    } else {
      g.fillStyle = hovered ? palette.surfaceHover : palette.surface;
      g.fill();
      g.lineWidth = hovered ? 1.8 : 1.2;
      g.strokeStyle = hovered ? palette.primary : palette.outline;
      g.stroke();
    }

    g.shadowColor = 'transparent';
    g.shadowBlur = 0;

    const cy = opts.y + opts.h / 2;
    const textColor =
      variant === 'primary'
        ? palette.onPrimary
        : variant === 'warning'
        ? palette.tertiary
        : palette.text;

    g.textBaseline = 'middle';
    if (opts.sublabel) {
      g.textAlign = 'left';
      g.fillStyle = textColor;
      g.font = '700 15px "Plus Jakarta Sans", "Noto Sans JP", sans-serif';
      g.fillText(opts.label, opts.x + 16, cy - 8);

      g.fillStyle = variant === 'primary' ? palette.onPrimary : palette.textMuted;
      g.globalAlpha = variant === 'primary' ? 0.88 : 1;
      g.font = '400 12px "Plus Jakarta Sans", sans-serif';
      g.fillText(opts.sublabel, opts.x + 16, cy + 10);
    } else {
      g.textAlign = 'center';
      g.fillStyle = textColor;
      g.font = '700 15px "Plus Jakarta Sans", "Noto Sans JP", sans-serif';
      g.fillText(opts.label, opts.x + opts.w / 2, cy);
    }

    if (opts.badge) {
      g.globalAlpha = 1;
      g.font = '700 11px "Plus Jakarta Sans", sans-serif';
      const bw = g.measureText(opts.badge).width + 16;
      const bh = 22;
      const bx = opts.x + opts.w - bw - 12;
      const by = cy - bh / 2;
      drawRoundedRect(g, bx, by, bw, bh, 11);
      g.fillStyle = variant === 'primary' ? 'rgba(255,255,255,0.2)' : palette.primarySoft;
      g.fill();
      g.fillStyle = variant === 'primary' ? palette.onPrimary : palette.primary;
      g.textAlign = 'center';
      g.fillText(opts.badge, bx + bw / 2, cy + 0.5);
    }

    g.restore();
  }

  // =========================================================================
  // 1. PANTALLA MENÚ PRINCIPAL
  // =========================================================================
  private renderMenu(g: CanvasRenderingContext2D, palette: ThemePalette, _state: RuntimeGameState): void {
    const cx = this.width / 2;
    const isNarrow = this.width < 520;
    const saved = this.loop.save.getData();

    // Sello Hanko + figuras geométricas decorativas (monje y farol)
    const headerY = isNarrow ? 22 : 34;
    if (!isNarrow) {
      this.drawGeometricMonk(g, palette, cx - 190, headerY + 56, 0.85, 0);
      this.drawGeometricYokai(g, palette, TEMPLE_YOKAIS[0], cx + 190, headerY + 56, 0.82, 0);
    }

    g.save();
    drawRoundedRect(g, cx - 22, headerY, 44, 44, 12);
    g.fillStyle = palette.primarySoft;
    g.fill();
    g.lineWidth = 2;
    g.strokeStyle = palette.primary;
    g.stroke();

    g.fillStyle = palette.primary;
    g.font = '700 22px "Noto Serif JP", serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('封', cx, headerY + 23);

    g.font = '700 11px "Plus Jakarta Sans", sans-serif';
    g.fillText(`${GAME_META.jpTitle} · DOS MODOS ROGUELIKE`, cx, headerY + 59);

    g.fillStyle = palette.text;
    g.font = `700 ${isNarrow ? 22 : 28}px "Noto Serif JP", "Plus Jakarta Sans", serif`;
    g.fillText(GAME_META.title, cx, headerY + 86);

    g.fillStyle = palette.textMuted;
    g.font = '400 12.5px "Plus Jakarta Sans", sans-serif';
    g.fillText('Elige exorcizar con Palabras (emoji) o Letras (Hiragana / Katakana)', cx, headerY + 110);
    g.restore();

    // Tarjeta compacta de reglas clave
    const cardW = Math.min(540, this.width - 28);
    const cardX = cx - cardW / 2;
    const cardY = headerY + 130;
    const cardH = 88;

    g.save();
    drawRoundedRect(g, cardX, cardY, cardW, cardH, 16);
    g.fillStyle = palette.surface;
    g.fill();
    g.lineWidth = 1.2;
    g.strokeStyle = palette.outline;
    g.stroke();

    const rules = [
      '🔥 3 aciertos seguidos activan golpe x2 sellos · Fallar añade Maldición (-10%)',
      '🔊 1 Escuchar gratis por yokai · Audio extra avanza +25% su barra de ataque',
      '⛩️ Derrota 3 yokais + Mini-Jefe eligiendo reliquias · Cinemática en Romaji al acertar',
    ];
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    g.fillStyle = palette.textMuted;
    g.font = `500 ${isNarrow ? 10.5 : 11.5}px "Plus Jakarta Sans", sans-serif`;
    rules.forEach((line, i) => {
      g.fillText(line, cardX + 14, cardY + 21 + i * 23);
    });
    g.restore();

    // DOS MODOS PRINCIPALES: PALABRAS vs LETRAS KANA (HIRAGANA / KATAKANA)
    const modesY = cardY + cardH + 16;
    const modeGap = 12;

    const filterLabel =
      this.loop.state.kanaScriptFilter === 'hiragana'
        ? 'Solo Hiragana (あ)'
        : this.loop.state.kanaScriptFilter === 'katakana'
        ? 'Solo Katakana (ア)'
        : 'Ambos (あ + ア)';

    if (isNarrow) {
      const bw = this.width - 32;
      const bx = cx - bw / 2;
      this.drawInteractiveButton(g, palette, {
        id: 'menu-start-words',
        x: bx,
        y: modesY,
        w: bw,
        h: 54,
        label: '🎴 Modo Palabras',
        sublabel: 'Emoji → Palabra en Hiragana / Katakana',
        badge: 'JUGAR',
        variant: 'primary',
        onClick: () => this.loop.startNewRun('words'),
      });

      this.drawInteractiveButton(g, palette, {
        id: 'menu-start-kana',
        x: bx,
        y: modesY + 64,
        w: bw,
        h: 54,
        label: 'あ/ア Modo Letras Kana',
        sublabel: `Romaji → 92 letras · ${filterLabel}`,
        badge: 'KANA',
        variant: 'primary',
        onClick: () => this.loop.startNewRun('kana'),
      });

      this.drawInteractiveButton(g, palette, {
        id: 'menu-kana-filter',
        x: bx,
        y: modesY + 128,
        w: bw,
        h: 44,
        label: 'Alfabeto Modo Letras',
        sublabel: 'Pulsa para cambiar',
        badge: filterLabel,
        variant: 'secondary',
        onClick: () => this.loop.cycleKanaScriptFilter(),
      });

      this.drawInteractiveButton(g, palette, {
        id: 'menu-sfx',
        x: bx,
        y: modesY + 180,
        w: bw,
        h: 42,
        label: `Efectos sonoros: ${saved.settings.soundEnabled ? 'Activos' : 'Mudo'}`,
        variant: 'secondary',
        onClick: () => {
          const next = !saved.settings.soundEnabled;
          this.loop.save.updateSettings({ soundEnabled: next });
          this.loop.audio.setSfxEnabled(next);
          if (next) this.loop.audio.playTone('tap');
        },
      });

      this.drawInteractiveButton(g, palette, {
        id: 'menu-exit',
        x: bx,
        y: modesY + 230,
        w: bw,
        h: 38,
        label: '← Volver al inicio de TabiGo',
        variant: 'ghost',
        onClick: () => this.bridge.exitToHome(),
      });
    } else {
      const colW = Math.min(264, (cardW - modeGap) / 2);
      const leftX = cx - colW - modeGap / 2;
      const rightX = cx + modeGap / 2;

      this.drawInteractiveButton(g, palette, {
        id: 'menu-start-words',
        x: leftX,
        y: modesY,
        w: colW,
        h: 66,
        label: '🎴 Modo Palabras',
        sublabel: 'Emoji → Hiragana / Katakana',
        badge: 'JUGAR',
        variant: 'primary',
        onClick: () => this.loop.startNewRun('words'),
      });

      this.drawInteractiveButton(g, palette, {
        id: 'menu-start-kana',
        x: rightX,
        y: modesY,
        w: colW,
        h: 66,
        label: 'あ/ア Modo Letras',
        sublabel: 'Romaji → Hiragana y Katakana',
        badge: 'KANA',
        variant: 'primary',
        onClick: () => this.loop.startNewRun('kana'),
      });

      this.drawInteractiveButton(g, palette, {
        id: 'menu-kana-filter',
        x: leftX,
        y: modesY + 78,
        w: colW,
        h: 50,
        label: 'Filtro Modo Letras',
        sublabel: filterLabel,
        badge: 'CAMBIAR',
        variant: 'secondary',
        onClick: () => this.loop.cycleKanaScriptFilter(),
      });

      this.drawInteractiveButton(g, palette, {
        id: 'menu-sfx',
        x: rightX,
        y: modesY + 78,
        w: colW,
        h: 50,
        label: 'Efectos sonoros',
        sublabel: 'Tonos del templo',
        badge: saved.settings.soundEnabled ? 'ACTIVO' : 'MUDO',
        variant: 'secondary',
        onClick: () => {
          const next = !saved.settings.soundEnabled;
          this.loop.save.updateSettings({ soundEnabled: next });
          this.loop.audio.setSfxEnabled(next);
          if (next) this.loop.audio.playTone('tap');
        },
      });

      this.drawInteractiveButton(g, palette, {
        id: 'menu-exit',
        x: cx - 160,
        y: modesY + 142,
        w: 320,
        h: 40,
        label: '← Volver al inicio de TabiGo',
        variant: 'ghost',
        onClick: () => this.bridge.exitToHome(),
      });
    }

    // Resumen guardado en user-progress.json
    g.save();
    g.fillStyle = palette.textMuted;
    g.font = '500 11.5px "Plus Jakarta Sans", sans-serif';
    g.textAlign = 'center';
    g.fillText(
      `Récord: ${saved.stats.bestScore} pts · Victorias: ${saved.stats.victories} · Mejor racha: x${saved.stats.bestCombo} · Sellos: ${saved.stats.wordsCleared}`,
      cx,
      this.height - 14
    );
    g.restore();
  }

  // =========================================================================
  // 2. PANTALLA DE COMBATE (BATTLE)
  // =========================================================================
  private renderBattle(g: CanvasRenderingContext2D, palette: ThemePalette, state: RuntimeGameState): void {
    const yokai = state.currentYokai;
    const talisman = state.talisman;
    const reveal = state.revealCinematic;
    if (!yokai || (!talisman && !reveal)) return;

    const isNarrow = this.width < 560;
    const pad = isNarrow ? 12 : 20;

    // --- HUD SUPERIOR ---
    const hudY = 12;
    const hudH = 44;
    g.save();
    drawRoundedRect(g, pad, hudY, this.width - pad * 2, hudH, 14);
    g.fillStyle = palette.surface;
    g.fill();
    g.lineWidth = 1;
    g.strokeStyle = palette.outline;
    g.stroke();

    // Vidas (Espíritu)
    const heartStartX = pad + 14;
    g.textBaseline = 'middle';
    g.textAlign = 'left';
    g.font = '700 13px "Plus Jakarta Sans", sans-serif';
    let spiritStr = '';
    for (let i = 0; i < state.maxSpirit; i++) {
      spiritStr += i < state.spirit ? '♥' : '♡';
    }
    g.fillStyle = palette.primary;
    g.fillText(`Espíritu ${spiritStr}`, heartStartX, hudY + hudH / 2);

    // Sala + Maldición + Racha
    const streakReady = isStreakBonusReady(state);
    const streakThreshold = getEffectiveStreakThreshold(state);
    const streakDamage = getEffectiveStreakDamage(state);

    g.textAlign = 'center';
    if (streakReady) {
      g.fillStyle = palette.primary;
      g.font = '700 12.5px "Plus Jakarta Sans", sans-serif';
      g.fillText(`🔥 RACHA x${state.streak} · ¡PRÓXIMO SELLO -${streakDamage}!`, this.width / 2, hudY + hudH / 2);
    } else {
      g.fillStyle = palette.textMuted;
      g.font = '600 12px "Plus Jakarta Sans", sans-serif';
      g.fillText(
        `Sala ${state.yokaiIndex + 1}/${TEMPLE_YOKAIS.length} · Racha ${state.streak}/${streakThreshold}`,
        this.width / 2,
        hudY + hudH / 2
      );
    }

    // Puntos + Botón Menú
    const menuBtnW = 58;
    const menuBtnX = this.width - pad - menuBtnW - 6;
    g.textAlign = 'right';
    g.fillStyle = palette.text;
    g.font = '700 12.5px "Plus Jakarta Sans", sans-serif';
    if (!isNarrow) {
      g.fillText(`${state.score} pts`, menuBtnX - 10, hudY + hudH / 2);
    }
    g.restore();

    this.drawInteractiveButton(g, palette, {
      id: 'battle-menu-btn',
      x: menuBtnX,
      y: hudY + 7,
      w: menuBtnW,
      h: 30,
      label: 'Menú',
      variant: 'ghost',
      onClick: () => this.loop.returnToMenu(),
    });

    // --- ARENA DE COMBATE (MONJE vs YOKAI) ---
    const arenaY = hudY + hudH + 10;
    const arenaH = isNarrow ? 154 : 168;
    const arenaW = this.width - pad * 2;

    g.save();
    drawRoundedRect(g, pad, arenaY, arenaW, arenaH, 18);
    g.fillStyle = palette.surface;
    g.globalAlpha = 0.84;
    g.fill();
    g.globalAlpha = 1;
    g.lineWidth = 1.2;
    g.strokeStyle = palette.outline;
    g.stroke();

    // Suelo zen del templo
    const floorY = arenaY + arenaH - 26;
    g.strokeStyle = palette.outline;
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(pad + 20, floorY);
    g.lineTo(pad + arenaW - 20, floorY);
    g.stroke();
    g.restore();

    // Monje a la izquierda
    const monkX = pad + arenaW * (isNarrow ? 0.2 : 0.22);
    const charY = floorY - 36;
    this.drawGeometricMonk(g, palette, monkX, charY, isNarrow ? 0.85 : 1.0, state.monkPulse);

    // Yokai a la derecha
    const yokaiX = pad + arenaW * (isNarrow ? 0.78 : 0.76);
    this.drawGeometricYokai(g, palette, yokai, yokaiX, charY, isNarrow ? 0.88 : 1.05, state.yokaiHitFlash);

    // Cinemática de ataque del talismán (proyectil Ofuda + ondas de sellado sobre el yokai)
    if (reveal) {
      this.drawRevealStrikeAnimation(g, palette, monkX + 22, charY, yokaiX, charY - 4, reveal.elapsedSec, reveal.isCrit);
    }

    // Info central del Yokai: nombre, sellos restantes y barra de ataque
    const infoW = Math.min(280, arenaW * (isNarrow ? 0.48 : 0.4));
    const infoX = this.width / 2 - infoW / 2;
    const infoY = arenaY + 14;

    g.save();
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = yokai.isBoss ? palette.primary : palette.text;
    g.font = `700 ${isNarrow ? 13 : 15}px "Noto Serif JP", "Plus Jakarta Sans", sans-serif`;
    g.fillText(`${yokai.name}`, this.width / 2, infoY + 8);

    g.fillStyle = palette.textMuted;
    g.font = '500 11px "Plus Jakarta Sans", sans-serif';
    g.fillText(yokai.title, this.width / 2, infoY + 25);

    // Orbes de sellos restantes del Yokai
    const sealR = 11;
    const sealGap = 6;
    const totalSealsW = state.yokaiSealsMax * (sealR * 2) + (state.yokaiSealsMax - 1) * sealGap;
    let sx = this.width / 2 - totalSealsW / 2 + sealR;
    const sy = infoY + 52;
    for (let i = 0; i < state.yokaiSealsMax; i++) {
      const intact = i < state.yokaiSealsRemaining;
      g.beginPath();
      g.arc(sx, sy, sealR, 0, Math.PI * 2);
      g.fillStyle = intact ? palette.primarySoft : palette.surfaceLow;
      g.fill();
      g.lineWidth = intact ? 1.8 : 1;
      g.strokeStyle = intact ? palette.primary : palette.outline;
      g.stroke();

      g.fillStyle = intact ? palette.primary : palette.outlineStrong;
      g.font = '700 11px "Noto Serif JP", serif';
      g.fillText(intact ? '印' : '済', sx, sy + 1);
      sx += sealR * 2 + sealGap;
    }

    // Barra de presión de ataque del Yokai
    const barY = infoY + 76;
    const barH = 14;
    drawRoundedRect(g, infoX, barY, infoW, barH, 7);
    g.fillStyle = palette.surfaceLow;
    g.fill();
    g.strokeStyle = palette.outline;
    g.lineWidth = 1;
    g.stroke();

    const progress = Math.max(0, Math.min(1, state.attackProgress));
    if (progress > 0.01) {
      drawRoundedRect(g, infoX + 1, barY + 1, Math.max(8, (infoW - 2) * progress), barH - 2, 6);
      g.fillStyle =
        progress > 0.72 ? palette.danger : progress > 0.45 ? palette.tertiary : palette.secondary;
      g.fill();
    }

    const remainingSec = Math.max(0, state.attackDurationSec * (1 - progress));
    g.fillStyle = progress > 0.72 ? palette.danger : palette.textMuted;
    g.font = '600 11px "Plus Jakarta Sans", sans-serif';
    const cursePct = Math.round(
      Math.min(
        GAME_CONFIG.MAX_CURSE_TOTAL_REDUCTION,
        state.roomCurseStacks * getEffectiveCurseReductionPerStack(state)
      ) * 100
    );
    const barCaption = reveal
      ? '✨ Sello en curso · Tiempo pausado para repasar'
      : state.roomCurseStacks > 0
      ? `Ataque en ${remainingSec.toFixed(1)}s · ☠️ Maldición -${cursePct}%`
      : `Ataque del yokai en ${remainingSec.toFixed(1)}s`;
    g.fillText(barCaption, this.width / 2, barY + 26);
    g.restore();

    // --- BANNER DE FEEDBACK (SI ACTIVO) ---
    const feedbackY = arenaY + arenaH + 8;
    const feedbackH = 26;
    if (state.feedback) {
      g.save();
      drawRoundedRect(g, pad, feedbackY, arenaW, feedbackH, 10);
      const isBad = state.feedback.kind === 'miss' || state.feedback.kind === 'timeout';
      g.fillStyle = isBad ? palette.dangerSoft : palette.secondarySoft;
      g.fill();
      g.fillStyle = isBad ? palette.danger : palette.secondary;
      g.font = '600 12px "Plus Jakarta Sans", "Noto Sans JP", sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(state.feedback.message, this.width / 2, feedbackY + feedbackH / 2);
      g.restore();
    }

    // --- TALISMÁN OFUDA + 4 OPCIONES + BOTÓN ESCUCHAR (o CINEMÁTICA DE REVELACIÓN AL ACERTAR) ---
    const talismanY = feedbackY + feedbackH + 8;
    const talismanH = this.height - talismanY - 12;
    const talismanW = Math.min(680, arenaW);
    const talismanX = this.width / 2 - talismanW / 2;

    if (reveal) {
      this.renderRevealPanel(
        g,
        palette,
        reveal,
        state.mode,
        talismanX,
        talismanY,
        talismanW,
        talismanH,
        isNarrow
      );
      return;
    }

    if (!talisman) return;

    const isKanaMode = state.mode === 'kana';

    g.save();
    drawRoundedRect(g, talismanX, talismanY, talismanW, talismanH, 18);
    g.fillStyle = palette.talismanPaper;
    g.fill();
    g.lineWidth = 2;
    g.strokeStyle = palette.talismanBorder;
    g.stroke();
    g.restore();

    // Cabecera del talismán: Emoji pista (Modo Palabras) o Sílaba Romaji (Modo Kana) + Script badge + Botón Escuchar
    const headerRowY = talismanY + 14;
    const emojiBoxSize = isNarrow ? 58 : 66;
    const emojiX = talismanX + 16;

    g.save();
    drawRoundedRect(g, emojiX, headerRowY, emojiBoxSize, emojiBoxSize, 14);
    g.fillStyle = isKanaMode ? palette.primarySoft : palette.surface;
    g.fill();
    g.lineWidth = 1.6;
    g.strokeStyle = isKanaMode ? palette.primary : palette.talismanBorder;
    g.stroke();

    g.textAlign = 'center';
    g.textBaseline = 'middle';
    if (isKanaMode) {
      g.fillStyle = palette.primary;
      const romajiUpper = talisman.target.romaji.toUpperCase();
      const romajiSize = romajiUpper.length >= 3 ? (isNarrow ? 19 : 22) : isNarrow ? 24 : 28;
      g.font = `700 ${romajiSize}px "Plus Jakarta Sans", sans-serif`;
      g.fillText(romajiUpper, emojiX + emojiBoxSize / 2, headerRowY + emojiBoxSize / 2 + 1);
    } else {
      g.font = `${isNarrow ? 34 : 38}px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif`;
      g.fillText(talisman.target.emoji, emojiX + emojiBoxSize / 2, headerRowY + emojiBoxSize / 2 + 2);
    }

    // Texto guía junto a la pista
    const textColX = emojiX + emojiBoxSize + 14;
    g.textAlign = 'left';
    g.fillStyle = palette.primary;
    g.font = '700 11px "Plus Jakarta Sans", "Noto Sans JP", sans-serif';
    const scriptTag = talisman.target.script === 'hiragana' ? 'ひらがな · HIRAGANA' : 'カタカナ · KATAKANA';
    g.fillText(
      isKanaMode ? `MODO LETRAS · ${scriptTag}` : `TALISMÁN OFUDA · ${scriptTag}`,
      textColX,
      headerRowY + 14
    );

    g.fillStyle = palette.text;
    g.font = `700 ${isNarrow ? 14 : 16}px "Plus Jakarta Sans", sans-serif`;
    g.fillText(
      isKanaMode
        ? `Encuentra «${talisman.target.romaji}» en ${talisman.target.script === 'hiragana' ? 'Hiragana' : 'Katakana'}`
        : 'Elige el sello correcto',
      textColX,
      headerRowY + 36
    );

    g.fillStyle = palette.textMuted;
    g.font = '500 11.5px "Plus Jakarta Sans", sans-serif';
    g.fillText(
      isKanaMode
        ? '4 letras del mismo silabario · Teclas 1–4'
        : `Longitud: ${talisman.target.length} caracteres · Teclas 1–4`,
      textColX,
      headerRowY + 55
    );
    g.restore();

    // Botón "Escuchar" (1 carga gratis por yokai; extra = +25% barra ataque)
    const audioBtnW = isNarrow ? 132 : 168;
    const audioBtnH = 54;
    const audioBtnX = talismanX + talismanW - audioBtnW - 14;
    const audioBtnY = headerRowY + 6;
    const hasFreeCharge = state.audioChargesRemaining > 0;
    const penaltyPct = Math.round(getEffectiveAudioPenalty(state) * 100);

    this.drawInteractiveButton(g, palette, {
      id: 'battle-audio-btn',
      x: audioBtnX,
      y: audioBtnY,
      w: audioBtnW,
      h: audioBtnH,
      label: '🔊 Escuchar',
      sublabel: hasFreeCharge
        ? `${state.audioChargesRemaining} gratis`
        : `+${penaltyPct}% ataque`,
      variant: hasFreeCharge ? 'secondary' : 'warning',
      onClick: () => this.loop.triggerAudioHint(),
    });

    // Cuadrícula 2x2 de 4 pensamientos seleccionables
    const gridTop = headerRowY + emojiBoxSize + 14;
    const gridPad = 16;
    const gridGap = 10;
    const availW = talismanW - gridPad * 2;
    const availH = talismanY + talismanH - gridTop - 14;
    const cellW = (availW - gridGap) / 2;
    const cellH = Math.max(48, Math.min(68, (availH - gridGap) / 2));

    talisman.options.forEach((opt, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const bx = talismanX + gridPad + col * (cellW + gridGap);
      const by = gridTop + row * (cellH + gridGap);
      const boxId = `opt-${opt.id}`;
      const hovered = this.hoveredId === boxId;

      this.hitBoxes.push({
        id: boxId,
        x: bx,
        y: by,
        w: cellW,
        h: cellH,
        onClick: () => this.loop.selectOption(opt.id),
      });

      g.save();
      if (hovered) {
        g.shadowColor = palette.shadow;
        g.shadowBlur = 10;
        g.shadowOffsetY = 3;
      }
      drawRoundedRect(g, bx, by, cellW, cellH, 13);
      g.fillStyle = hovered ? palette.primarySoft : palette.surface;
      g.fill();
      g.lineWidth = hovered ? 2 : 1.3;
      g.strokeStyle = hovered ? palette.primary : palette.outline;
      g.stroke();

      g.shadowColor = 'transparent';
      g.shadowBlur = 0;

      // Número de atajo (1–4)
      g.fillStyle = hovered ? palette.primary : palette.textMuted;
      g.font = '700 11px "Plus Jakarta Sans", sans-serif';
      g.textAlign = 'left';
      g.textBaseline = 'top';
      g.fillText(String(idx + 1), bx + 10, by + 8);

      // Palabra o letra japonesa grande (hiragana o katakana)
      g.fillStyle = hovered ? palette.primary : palette.text;
      const optFontSize = isKanaMode ? (isNarrow ? 26 : 30) : isNarrow ? 19 : 22;
      g.font = `700 ${optFontSize}px "Noto Sans JP", "Noto Serif JP", sans-serif`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(opt.kana, bx + cellW / 2, by + cellH / 2 + 1);
      g.restore();
    });
  }

  /** Proyectil geométrico Ofuda + anillo de sellado al acertar */
  private drawRevealStrikeAnimation(
    g: CanvasRenderingContext2D,
    palette: ThemePalette,
    fromX: number,
    fromY: number,
    toX: number,
    toY: number,
    elapsedSec: number,
    isCrit: boolean
  ): void {
    const flyDur = 0.42;
    g.save();

    if (elapsedSec <= flyDur) {
      const t = Math.min(1, elapsedSec / flyDur);
      // Curva parabólica suave desde el monje hacia el yokai
      const px = fromX + (toX - fromX) * t;
      const py = fromY + (toY - fromY) * t - Math.sin(t * Math.PI) * 34;

      // Estela luminosa
      g.strokeStyle = isCrit ? palette.tertiary : palette.primary;
      g.globalAlpha = 0.45;
      g.lineWidth = isCrit ? 5 : 3;
      g.beginPath();
      g.moveTo(fromX, fromY);
      g.quadraticCurveTo((fromX + toX) / 2, fromY - 40, px, py);
      g.stroke();

      // Talismán girando en vuelo
      g.globalAlpha = 1;
      g.translate(px, py);
      g.rotate(t * Math.PI * 2.5);
      drawRoundedRect(g, -9, -15, 18, 30, 3);
      g.fillStyle = palette.talismanPaper;
      g.fill();
      g.lineWidth = 2;
      g.strokeStyle = isCrit ? palette.tertiary : palette.primary;
      g.stroke();

      g.fillStyle = palette.primary;
      g.font = '700 12px "Noto Serif JP", serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('封', 0, 1);
    } else {
      // Impacto y ondas sagradas sobre el yokai
      const burstT = Math.min(1, (elapsedSec - flyDur) / 0.85);
      const alpha = Math.max(0, 1 - burstT);

      // Onda exterior
      g.beginPath();
      g.arc(toX, toY, 20 + burstT * 46, 0, Math.PI * 2);
      g.strokeStyle = isCrit ? palette.tertiary : palette.primary;
      g.globalAlpha = alpha * 0.85;
      g.lineWidth = isCrit ? 4 : 2.5;
      g.stroke();

      // Onda interior + sello 済
      g.beginPath();
      g.arc(toX, toY, 10 + burstT * 26, 0, Math.PI * 2);
      g.strokeStyle = palette.secondary;
      g.globalAlpha = alpha * 0.7;
      g.lineWidth = 2;
      g.stroke();

      if (burstT < 0.75) {
        g.globalAlpha = Math.max(0, 1 - burstT / 0.75);
        g.fillStyle = isCrit ? palette.tertiary : palette.primary;
        g.font = `700 ${isCrit ? 28 : 22}px "Noto Serif JP", serif`;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText(isCrit ? '極' : '封', toX, toY - 10 - burstT * 18);
      }
    }

    g.restore();
  }

  /**
   * Cinemática de refuerzo tras acertar un sello:
   * revela en grande el Kana + Romaji + significado en español de la palabra correcta,
   * junto con el significado en español y romaji de las 4 opciones que aparecían.
   */
  private renderRevealPanel(
    g: CanvasRenderingContext2D,
    palette: ThemePalette,
    reveal: RevealCinematicState,
    mode: RuntimeGameState['mode'],
    x: number,
    y: number,
    w: number,
    h: number,
    isNarrow: boolean
  ): void {
    const isKanaMode = mode === 'kana';
    const enterT = Math.min(1, reveal.elapsedSec / 0.25);
    const fadeAlpha = 0.4 + 0.6 * enterT;
    const progress = Math.min(1, reveal.elapsedSec / Math.max(0.1, reveal.durationSec));
    const target = reveal.target;

    // Fondo de tarjeta sagrada con borde verde/dorado
    g.save();
    g.globalAlpha = fadeAlpha;
    drawRoundedRect(g, x, y, w, h, 18);
    g.fillStyle = palette.talismanPaper;
    g.fill();
    g.lineWidth = 2.2;
    g.strokeStyle = reveal.isCrit || reveal.yokaiDefeated ? palette.tertiary : palette.secondary;
    g.stroke();

    // Cabecera de revelación principal
    const headY = y + 12;
    const badgeSize = isNarrow ? 50 : 58;
    const badgeX = x + 14;

    drawRoundedRect(g, badgeX, headY, badgeSize, badgeSize, 14);
    g.fillStyle = palette.secondarySoft;
    g.fill();
    g.lineWidth = 1.6;
    g.strokeStyle = palette.secondary;
    g.stroke();

    g.textAlign = 'center';
    g.textBaseline = 'middle';
    if (isKanaMode) {
      g.fillStyle = palette.secondary;
      g.font = `700 ${isNarrow ? 28 : 34}px "Noto Serif JP", "Noto Sans JP", serif`;
      g.fillText(target.kana, badgeX + badgeSize / 2, headY + badgeSize / 2 + 2);
    } else {
      g.font = `${isNarrow ? 28 : 34}px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif`;
      g.fillText(target.emoji, badgeX + badgeSize / 2, headY + badgeSize / 2 + 2);
    }

    const colX = badgeX + badgeSize + 12;
    g.textAlign = 'left';

    // Etiqueta de impacto
    g.fillStyle = reveal.isCrit ? palette.tertiary : palette.secondary;
    g.font = '700 10.5px "Plus Jakarta Sans", sans-serif';
    const impactLabel = reveal.yokaiDefeated
      ? `✨ ¡EXORCISMO COMPLETADO! · +${reveal.gainedScore} pts`
      : reveal.isCrit
      ? `⚡ ¡SELLO CRÍTICO -${reveal.sealDamage}! · +${reveal.gainedScore} pts`
      : `💮 SELLO SELLADO (-${reveal.sealDamage}) · +${reveal.gainedScore} pts`;
    g.fillText(impactLabel, colX, headY + 11);

    // Kana + Romaji destacados
    g.fillStyle = palette.text;
    g.font = `700 ${isNarrow ? 17 : 21}px "Noto Sans JP", "Noto Serif JP", sans-serif`;
    const kanaText = target.kana;
    g.fillText(kanaText, colX, headY + 33);
    const kanaW = g.measureText(kanaText).width;

    // Pill de Romaji
    const romajiText = target.romaji;
    g.font = `700 ${isNarrow ? 12 : 13}px "Plus Jakarta Sans", sans-serif`;
    const romajiW = g.measureText(romajiText).width + 16;
    const romajiX = colX + kanaW + 10;
    const romajiY = headY + 23;
    drawRoundedRect(g, romajiX, romajiY, romajiW, 20, 10);
    g.fillStyle = palette.primarySoft;
    g.fill();
    g.fillStyle = palette.primary;
    g.textAlign = 'center';
    g.fillText(romajiText, romajiX + romajiW / 2, romajiY + 10.5);

    // Significado en español o equivalente en el otro silabario
    g.textAlign = 'left';
    g.fillStyle = palette.textMuted;
    g.font = `600 ${isNarrow ? 12 : 13}px "Plus Jakarta Sans", sans-serif`;
    g.fillText(
      isKanaMode ? `Equivalente · ${target.meaning}` : `Significado: ${target.meaning}`,
      colX,
      headY + 52
    );
    g.restore();

    // Botón Continuar (saltar espera tras breve guarda)
    const skipBtnW = isNarrow ? 94 : 124;
    const skipBtnH = 38;
    const skipBtnX = x + w - skipBtnW - 14;
    const skipBtnY = headY + 10;
    this.drawInteractiveButton(g, palette, {
      id: 'reveal-continue-btn',
      x: skipBtnX,
      y: skipBtnY,
      w: skipBtnW,
      h: skipBtnH,
      label: reveal.yokaiDefeated ? 'Avanzar ›' : 'Seguir ›',
      variant: 'primary',
      onClick: () => this.loop.skipRevealCinematic(),
    });

    // Subtítulo de la tabla de las 4 opciones reveladas
    const listTitleY = headY + badgeSize + 13;
    g.save();
    g.fillStyle = palette.textMuted;
    g.font = '700 10.5px "Plus Jakarta Sans", sans-serif';
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    g.fillText(
      isKanaMode
        ? 'LECTURA EN ROMAJI Y EQUIVALENTE DE LAS 4 LETRAS:'
        : 'SIGNIFICADO DE LAS 4 OPCIONES DEL TALISMÁN:',
      x + 16,
      listTitleY
    );
    g.restore();

    // Cuadrícula 2x2 revelando las 4 opciones con romaji + significado/equivalente
    const gridTop = listTitleY + 12;
    const gridPad = 14;
    const gridGap = 8;
    const availW = w - gridPad * 2;
    const availH = y + h - gridTop - 16;
    const cellW = (availW - gridGap) / 2;
    const cellH = Math.max(46, Math.min(62, (availH - gridGap) / 2));

    reveal.options.forEach((opt, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const bx = x + gridPad + col * (cellW + gridGap);
      const by = gridTop + row * (cellH + gridGap);
      const isTarget = opt.id === target.id;

      g.save();
      drawRoundedRect(g, bx, by, cellW, cellH, 12);
      g.fillStyle = isTarget ? palette.secondarySoft : palette.surface;
      g.fill();
      g.lineWidth = isTarget ? 2 : 1.1;
      g.strokeStyle = isTarget ? palette.secondary : palette.outline;
      g.stroke();

      // Línea 1
      g.textAlign = 'left';
      g.textBaseline = 'middle';
      g.fillStyle = isTarget ? palette.secondary : palette.text;
      g.font = `700 ${isNarrow ? 13.5 : 15.5}px "Noto Sans JP", "Plus Jakarta Sans", sans-serif`;
      g.fillText(
        isKanaMode ? `${opt.kana}  (${opt.romaji})` : `${opt.emoji} ${opt.kana}`,
        bx + 10,
        by + cellH * 0.34
      );

      if (isTarget) {
        g.textAlign = 'right';
        g.fillStyle = palette.secondary;
        g.font = '700 11px "Plus Jakarta Sans", sans-serif';
        g.fillText('✓ Correcta', bx + cellW - 10, by + cellH * 0.34);
      }

      // Línea 2
      g.textAlign = 'left';
      g.fillStyle = isTarget ? palette.text : palette.textMuted;
      g.font = `${isTarget ? 600 : 500} ${isNarrow ? 11 : 12}px "Plus Jakarta Sans", sans-serif`;
      g.fillText(
        isKanaMode ? `${opt.meaning}` : `${opt.romaji} · ${opt.meaning}`,
        bx + 10,
        by + cellH * 0.72
      );
      g.restore();
    });

    // Barra de progreso de avance automático en el borde inferior
    const barPad = 16;
    const barW = w - barPad * 2;
    const barY = y + h - 8;
    g.save();
    drawRoundedRect(g, x + barPad, barY, barW, 4, 2);
    g.fillStyle = palette.outline;
    g.fill();
    drawRoundedRect(g, x + barPad, barY, Math.max(4, barW * (1 - progress)), 4, 2);
    g.fillStyle = reveal.isCrit ? palette.tertiary : palette.secondary;
    g.fill();
    g.restore();
  }

  // =========================================================================
  // 3. PANTALLA DE RECOMPENSA ROGUELIKE (REWARD · 3 CARTAS)
  // =========================================================================
  private renderReward(g: CanvasRenderingContext2D, palette: ThemePalette, state: RuntimeGameState): void {
    const cx = this.width / 2;
    const isNarrow = this.width < 600;

    g.save();
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = palette.secondary;
    g.font = '700 12px "Plus Jakarta Sans", sans-serif';
    g.fillText('YOKAI PURIFICADO · ELIGE 1 RELIQUIA DEL TEMPLO', cx, 38);

    g.fillStyle = palette.text;
    g.font = `700 ${isNarrow ? 21 : 26}px "Noto Serif JP", "Plus Jakarta Sans", serif`;
    g.fillText('Bendición con sacrificio', cx, 68);

    g.fillStyle = palette.textMuted;
    g.font = '400 13px "Plus Jakarta Sans", sans-serif';
    g.fillText(
      `Espíritu: ${state.spirit}/${state.maxSpirit} · Siguiente sala: ${state.yokaiIndex + 2}/${TEMPLE_YOKAIS.length}`,
      cx,
      94
    );
    g.restore();

    const choices = state.rewardChoices;
    if (isNarrow) {
      const cardW = this.width - 28;
      const cardH = 136;
      const gap = 12;
      const startY = 118;
      choices.forEach((upg, idx) => {
        this.drawUpgradeCard(g, palette, upg, 14, startY + idx * (cardH + gap), cardW, cardH, idx + 1, true);
      });
    } else {
      const gap = 16;
      const pad = 24;
      const cardW = Math.min(248, (this.width - pad * 2 - gap * 2) / 3);
      const totalW = cardW * 3 + gap * 2;
      const startX = cx - totalW / 2;
      const cardY = 126;
      const cardH = 344;
      choices.forEach((upg, idx) => {
        this.drawUpgradeCard(g, palette, upg, startX + idx * (cardW + gap), cardY, cardW, cardH, idx + 1, false);
      });
    }

    g.save();
    g.fillStyle = palette.textMuted;
    g.font = '500 11.5px "Plus Jakarta Sans", sans-serif';
    g.textAlign = 'center';
    g.fillText('Haz clic en una carta o pulsa 1, 2 o 3 para continuar al siguiente yokai', cx, this.height - 16);
    g.restore();
  }

  private drawUpgradeCard(
    g: CanvasRenderingContext2D,
    palette: ThemePalette,
    upg: UpgradeDef,
    x: number,
    y: number,
    w: number,
    h: number,
    shortcutNum: number,
    compact: boolean
  ): void {
    const id = `reward-${upg.id}`;
    const hovered = this.hoveredId === id;

    this.hitBoxes.push({
      id,
      x,
      y,
      w,
      h,
      onClick: () => this.loop.chooseUpgrade(upg.id),
    });

    g.save();
    if (hovered) {
      g.shadowColor = palette.shadow;
      g.shadowBlur = 16;
      g.shadowOffsetY = 5;
    }
    drawRoundedRect(g, x, y, w, h, 18);
    g.fillStyle = hovered ? palette.surfaceHover : palette.surface;
    g.fill();
    g.lineWidth = hovered ? 2.2 : 1.3;
    g.strokeStyle = hovered ? palette.primary : palette.outline;
    g.stroke();

    g.shadowColor = 'transparent';
    g.shadowBlur = 0;

    if (compact) {
      // Diseño horizontal compacto para móvil
      g.font = '26px "Apple Color Emoji", "Segoe UI Emoji", sans-serif';
      g.textAlign = 'left';
      g.textBaseline = 'middle';
      g.fillText(upg.icon, x + 14, y + 30);

      g.fillStyle = palette.text;
      g.font = '700 15px "Noto Serif JP", "Plus Jakarta Sans", sans-serif';
      g.fillText(`${shortcutNum}. ${upg.name} (${upg.jpName})`, x + 50, y + 28);

      g.fillStyle = palette.secondary;
      g.font = '600 11.5px "Plus Jakarta Sans", sans-serif';
      const benLines = wrapText(g, `✓ ${upg.benefitText}`, w - 28);
      benLines.slice(0, 2).forEach((ln, i) => g.fillText(ln, x + 14, y + 60 + i * 15));

      g.fillStyle = palette.danger;
      g.font = '600 11.5px "Plus Jakarta Sans", sans-serif';
      const trLines = wrapText(g, `⚠ ${upg.tradeoffText}`, w - 28);
      trLines.slice(0, 2).forEach((ln, i) => g.fillText(ln, x + 14, y + 98 + i * 15));
    } else {
      // Diseño vertical tipo carta de santuario
      const cx = x + w / 2;
      drawRoundedRect(g, cx - 26, y + 22, 52, 52, 16);
      g.fillStyle = palette.primarySoft;
      g.fill();

      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.font = '28px "Apple Color Emoji", "Segoe UI Emoji", sans-serif';
      g.fillText(upg.icon, cx, y + 49);

      g.fillStyle = palette.primary;
      g.font = '700 11px "Noto Serif JP", sans-serif';
      g.fillText(upg.jpName, cx, y + 92);

      g.fillStyle = palette.text;
      g.font = '700 16px "Noto Serif JP", "Plus Jakarta Sans", serif';
      g.fillText(upg.name, cx, y + 114);

      // Caja beneficio
      drawRoundedRect(g, x + 14, y + 136, w - 28, 76, 12);
      g.fillStyle = palette.secondarySoft;
      g.fill();
      g.fillStyle = palette.secondary;
      g.font = '600 12px "Plus Jakarta Sans", sans-serif';
      g.textAlign = 'left';
      wrapText(g, `✓ ${upg.benefitText}`, w - 44)
        .slice(0, 4)
        .forEach((ln, i) => g.fillText(ln, x + 22, y + 154 + i * 16));

      // Caja trade-off
      drawRoundedRect(g, x + 14, y + 222, w - 28, 72, 12);
      g.fillStyle = palette.dangerSoft;
      g.fill();
      g.fillStyle = palette.danger;
      g.font = '600 12px "Plus Jakarta Sans", sans-serif';
      wrapText(g, `⚠ ${upg.tradeoffText}`, w - 44)
        .slice(0, 4)
        .forEach((ln, i) => g.fillText(ln, x + 22, y + 240 + i * 16));

      // CTA inferior
      g.textAlign = 'center';
      g.fillStyle = hovered ? palette.primary : palette.textMuted;
      g.font = '700 12px "Plus Jakarta Sans", sans-serif';
      g.fillText(`[${shortcutNum}] Elegir esta reliquia`, cx, y + h - 22);
    }

    g.restore();
  }

  // =========================================================================
  // 4. PANTALLAS GAME_OVER Y VICTORY
  // =========================================================================
  private renderEndScreen(
    g: CanvasRenderingContext2D,
    palette: ThemePalette,
    state: RuntimeGameState,
    victory: boolean
  ): void {
    const cx = this.width / 2;
    const cardW = Math.min(440, this.width - 32);
    const cardX = cx - cardW / 2;
    const cardY = 58;
    const cardH = 266;

    g.save();
    drawRoundedRect(g, cardX, cardY, cardW, cardH, 22);
    g.fillStyle = palette.surface;
    g.fill();
    g.lineWidth = 2;
    g.strokeStyle = victory ? palette.secondary : palette.primary;
    g.stroke();

    // Sello superior
    drawRoundedRect(g, cx - 28, cardY + 22, 56, 56, 16);
    g.fillStyle = victory ? palette.secondarySoft : palette.dangerSoft;
    g.fill();
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = victory ? palette.secondary : palette.danger;
    g.font = '700 28px "Noto Serif JP", serif';
    g.fillText(victory ? '勝' : '破', cx, cardY + 51);

    g.fillStyle = palette.text;
    g.font = '700 24px "Noto Serif JP", "Plus Jakarta Sans", serif';
    g.fillText(victory ? '¡Templo Purificado!' : 'Espíritu Agotado', cx, cardY + 104);

    g.fillStyle = palette.textMuted;
    g.font = '400 12.5px "Plus Jakarta Sans", sans-serif';
    g.fillText(
      victory
        ? 'Exorcizaste al Ō-Oni y devolviste la paz al santuario.'
        : state.feedback?.message || 'Los yokais superaron tu concentración.',
      cx,
      cardY + 130
    );

    const rows: [string, string][] = [
      ['Modo jugado', state.mode === 'kana' ? 'Letras Hiragana · Katakana' : 'Palabras y Vocabulario'],
      ['Puntuación final', `${state.score} pts`],
      ['Sellos completados', `${state.sealsClearedInRun}`],
      ['Mejor racha · Reliquias', `x${state.bestRunStreak} · ${state.activeUpgradeIds.length}`],
    ];
    rows.forEach(([label, val], i) => {
      const y = cardY + 164 + i * 24;
      g.textAlign = 'left';
      g.fillStyle = palette.textMuted;
      g.font = '500 12.5px "Plus Jakarta Sans", sans-serif';
      g.fillText(label, cardX + 24, y);
      g.textAlign = 'right';
      g.fillStyle = palette.text;
      g.font = '700 13px "Plus Jakarta Sans", sans-serif';
      g.fillText(val, cardX + cardW - 24, y);
    });
    g.restore();

    const btnW = Math.min(340, this.width - 40);
    const btnX = cx - btnW / 2;
    const btnY = cardY + cardH + 22;

    this.drawInteractiveButton(g, palette, {
      id: 'end-restart',
      x: btnX,
      y: btnY,
      w: btnW,
      h: 54,
      label: victory ? 'Nueva expedición al Templo' : 'Reintentar exorcismo',
      sublabel: 'Reinicio limpio de vidas, maldición y reliquias',
      badge: 'ENTER',
      variant: 'primary',
      onClick: () => this.loop.startNewRun(),
    });

    this.drawInteractiveButton(g, palette, {
      id: 'end-menu',
      x: btnX,
      y: btnY + 66,
      w: btnW,
      h: 44,
      label: 'Volver al menú del juego',
      variant: 'secondary',
      onClick: () => this.loop.returnToMenu(),
    });
  }

  // =========================================================================
  // FIGURAS GEOMÉTRICAS SIMPLES: MONJE Y 4 YOKAIS (SIN IMÁGENES EXTERNAS)
  // =========================================================================
  private drawGeometricMonk(
    g: CanvasRenderingContext2D,
    palette: ThemePalette,
    x: number,
    y: number,
    scale: number,
    pulse: number
  ): void {
    const bob = Math.sin(this.animTime * 2.4) * 3;
    g.save();
    g.translate(x, y + bob);
    g.scale(scale, scale);

    // Aura de conjuro al completar sello
    if (pulse > 0) {
      g.beginPath();
      g.arc(0, 0, 34 + (1 - pulse) * 24, 0, Math.PI * 2);
      g.strokeStyle = palette.primary;
      g.globalAlpha = pulse * 0.7;
      g.lineWidth = 3;
      g.stroke();
      g.globalAlpha = 1;
    }

    // Sombra base
    g.beginPath();
    g.ellipse(0, 36 - bob, 26, 6, 0, 0, Math.PI * 2);
    g.fillStyle = palette.shadow;
    g.fill();

    // Túnica triangular (trapecio limpio)
    g.beginPath();
    g.moveTo(-14, -4);
    g.lineTo(14, -4);
    g.lineTo(26, 34);
    g.lineTo(-26, 34);
    g.closePath();
    g.fillStyle = palette.secondary;
    g.fill();

    // Estola kesa diagonal
    g.beginPath();
    g.moveTo(-12, -2);
    g.lineTo(2, -2);
    g.lineTo(16, 34);
    g.lineTo(4, 34);
    g.closePath();
    g.fillStyle = palette.tertiary;
    g.fill();

    // Cabeza circular
    g.beginPath();
    g.arc(0, -16, 13, 0, Math.PI * 2);
    g.fillStyle = palette.talismanPaper;
    g.fill();
    g.lineWidth = 1.6;
    g.strokeStyle = palette.text;
    g.stroke();

    // Sombrero cónico kasa (triángulo minimalista)
    g.beginPath();
    g.moveTo(-26, -22);
    g.lineTo(0, -39);
    g.lineTo(26, -22);
    g.closePath();
    g.fillStyle = palette.tertiary;
    g.fill();
    g.strokeStyle = palette.text;
    g.lineWidth = 1.2;
    g.stroke();

    // Talismán flotante en mano del monje
    g.save();
    g.translate(22, 6 - pulse * 8);
    g.rotate(0.14);
    drawRoundedRect(g, -6, -11, 12, 22, 2);
    g.fillStyle = palette.talismanPaper;
    g.fill();
    g.strokeStyle = palette.primary;
    g.lineWidth = 1.4;
    g.stroke();
    g.restore();

    g.restore();
  }

  private drawGeometricYokai(
    g: CanvasRenderingContext2D,
    palette: ThemePalette,
    yokai: YokaiDef,
    x: number,
    y: number,
    scale: number,
    hitFlash: number
  ): void {
    const bob = Math.sin(this.animTime * 3.1 + 1.2) * 5;
    const accent = palette.mode === 'dark' ? yokai.accentColorDark : yokai.accentColorLight;
    const bodyFill = hitFlash > 0.35 ? '#FFFFFF' : accent;

    g.save();
    g.translate(x, y + bob);
    g.scale(scale, scale);

    // Sombra base
    g.beginPath();
    g.ellipse(0, 38 - bob, 28, 7, 0, 0, Math.PI * 2);
    g.fillStyle = palette.shadow;
    g.fill();

    if (yokai.shape === 'lantern') {
      // Chōchin-obake: farol geométrico con ojo y borla
      g.fillStyle = palette.text;
      g.fillRect(-14, -34, 28, 7);
      g.fillRect(-12, 24, 24, 6);

      drawRoundedRect(g, -24, -27, 48, 52, 18);
      g.fillStyle = bodyFill;
      g.fill();
      g.lineWidth = 1.6;
      g.strokeStyle = palette.text;
      g.stroke();

      // Ojo único
      g.beginPath();
      g.arc(0, -8, 9, 0, Math.PI * 2);
      g.fillStyle = '#FFFDF5';
      g.fill();
      g.beginPath();
      g.arc(-2, -8, 4, 0, Math.PI * 2);
      g.fillStyle = '#1D1B18';
      g.fill();

      // Boca geométrica
      g.beginPath();
      g.arc(0, 10, 11, 0, Math.PI);
      g.fillStyle = '#1D1B18';
      g.fill();
    } else if (yokai.shape === 'umbrella') {
      // Kasa-obake: paraguas triangular con ojo cíclope y pie de madera
      g.beginPath();
      g.moveTo(0, -38);
      g.lineTo(30, 8);
      g.lineTo(-30, 8);
      g.closePath();
      g.fillStyle = bodyFill;
      g.fill();
      g.lineWidth = 1.6;
      g.strokeStyle = palette.text;
      g.stroke();

      // Mango + geta
      g.fillStyle = palette.tertiary;
      g.fillRect(-3, 8, 6, 22);
      g.fillRect(-14, 28, 28, 6);

      // Ojo grande
      g.beginPath();
      g.arc(0, -10, 10, 0, Math.PI * 2);
      g.fillStyle = '#FFFDF5';
      g.fill();
      g.beginPath();
      g.arc(-2, -10, 4.5, 0, Math.PI * 2);
      g.fillStyle = '#1D1B18';
      g.fill();
    } else if (yokai.shape === 'fox') {
      // Kitsune-bi: máscara angular de zorro + fuegos fatuos orbitando
      for (let i = 0; i < 3; i++) {
        const ang = this.animTime * 2 + (i * Math.PI * 2) / 3;
        g.beginPath();
        g.arc(Math.cos(ang) * 34, Math.sin(ang) * 18 - 4, 5, 0, Math.PI * 2);
        g.fillStyle = palette.tertiary;
        g.fill();
      }

      // Orejas triangulares
      g.beginPath();
      g.moveTo(-22, -14);
      g.lineTo(-14, -40);
      g.lineTo(-4, -20);
      g.closePath();
      g.fillStyle = bodyFill;
      g.fill();

      g.beginPath();
      g.moveTo(22, -14);
      g.lineTo(14, -40);
      g.lineTo(4, -20);
      g.closePath();
      g.fill();

      // Rombo facial
      g.beginPath();
      g.moveTo(0, -24);
      g.lineTo(26, -4);
      g.lineTo(0, 26);
      g.lineTo(-26, -4);
      g.closePath();
      g.fillStyle = hitFlash > 0.35 ? '#FFFFFF' : palette.talismanPaper;
      g.fill();
      g.lineWidth = 2;
      g.strokeStyle = bodyFill;
      g.stroke();

      // Ojos rasgados
      g.strokeStyle = bodyFill;
      g.lineWidth = 2.4;
      g.beginPath();
      g.moveTo(-13, -6);
      g.lineTo(-5, -3);
      g.moveTo(13, -6);
      g.lineTo(5, -3);
      g.stroke();
    } else {
      // Ō-Oni Mini-Jefe: halo de sellos, cuernos dobles y máscara hexagonal
      g.save();
      g.rotate(this.animTime * 0.6);
      g.beginPath();
      g.arc(0, -2, 38, 0, Math.PI * 2);
      g.setLineDash([7, 7]);
      g.strokeStyle = accent;
      g.lineWidth = 2;
      g.stroke();
      g.restore();

      // Cuernos
      g.beginPath();
      g.moveTo(-16, -22);
      g.lineTo(-24, -46);
      g.lineTo(-6, -28);
      g.closePath();
      g.fillStyle = palette.tertiary;
      g.fill();

      g.beginPath();
      g.moveTo(16, -22);
      g.lineTo(24, -46);
      g.lineTo(6, -28);
      g.closePath();
      g.fill();

      // Hexágono imponente
      g.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI / 3) * i - Math.PI / 2;
        const px = Math.cos(a) * 30;
        const py = Math.sin(a) * 30 - 2;
        if (i === 0) g.moveTo(px, py);
        else g.lineTo(px, py);
      }
      g.closePath();
      g.fillStyle = bodyFill;
      g.fill();
      g.lineWidth = 2;
      g.strokeStyle = palette.text;
      g.stroke();

      // Ojos brillantes + colmillos
      g.fillStyle = '#FFE082';
      g.fillRect(-14, -10, 9, 6);
      g.fillRect(5, -10, 9, 6);

      g.fillStyle = '#FFFDF5';
      g.beginPath();
      g.moveTo(-10, 12);
      g.lineTo(-6, 4);
      g.lineTo(-2, 12);
      g.moveTo(2, 12);
      g.lineTo(6, 4);
      g.lineTo(10, 12);
      g.fill();
    }

    g.restore();
  }

  public destroy(): void {
    this.canvas.removeEventListener('pointermove', this.handlePointerMove);
    this.canvas.removeEventListener('pointerdown', this.handlePointerDown);
    this.canvas.removeEventListener('pointerleave', this.handlePointerLeave);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('resize', this.handleWindowResize);
    this.resizeObserver?.disconnect();
  }
}
