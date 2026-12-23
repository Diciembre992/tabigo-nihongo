import { GAME_CONFIG, GAME_META, GAME_PALETTES } from './config';
import { ACHIEVEMENTS, ACTIVE_CHALLENGES } from './data/achievements';
import { KANJI_BADGES } from './data/kanjiBadges';
import { SHOP_BONUSES } from './data/shop';
import { getTempleForNumber, TEMPLE_YOKAIS } from './data/yokais';
import type { TempleGameLoop } from './gameLoop';
import { getPromptStyleBadge } from './panels';
import { countMasteredForContent, countWeakItemsForConfig } from './practice';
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
  PanelBoardState,
  PracticeDrill,
  PracticeLevelFilter,
  PracticePanelPrompt,
  PracticeSessionState,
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
    const defaultH = isNarrow ? 660 : 600;
    const cssH = Math.max(
      defaultH,
      Math.min(760, Math.floor(rect.height > 200 ? rect.height : defaultH))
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
    if (state.phase === 'BATTLE' && state.panelBoard) {
      if (e.key >= '1' && e.key <= '9') {
        e.preventDefault();
        this.loop.selectPanel(parseInt(e.key, 10) - 1);
      } else if (e.key === ' ' || e.key.toLowerCase() === 'e') {
        e.preventDefault();
        this.loop.triggerAudioHint();
      } else if (e.key.toLowerCase() === 'r') {
        e.preventDefault();
        this.loop.usePowerRomaji();
      } else if (e.key.toLowerCase() === 'h') {
        e.preventDefault();
        this.loop.usePowerHint();
      } else if (e.key.toLowerCase() === 'x') {
        e.preventDefault();
        this.loop.usePowerDiscard();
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
      } else if (e.key.toLowerCase() === 'r') {
        e.preventDefault();
        this.loop.usePowerRomaji();
      } else if (e.key.toLowerCase() === 'h') {
        e.preventDefault();
        this.loop.usePowerHint();
      } else if (e.key.toLowerCase() === 'x') {
        e.preventDefault();
        this.loop.usePowerDiscard();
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
    } else if (state.phase === 'RECORD_ENTRY') {
      if (e.key === 'Backspace') {
        e.preventDefault();
        this.loop.removeRecordKanji();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        this.loop.confirmRecordEntry();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        this.loop.skipRecordEntry();
      }
    } else if (state.phase === 'RANKING' || state.phase === 'TROPHIES' || state.phase === 'SHOP') {
      if (e.key === 'Escape') {
        e.preventDefault();
        this.loop.returnToMenu();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        this.loop.startNewRun();
      }
    } else if (state.phase === 'VICTORY') {
      if (e.key === 'Enter') {
        e.preventDefault();
        this.loop.continueNextTemple();
      }
    } else if (state.phase === 'PRACTICE_SETUP') {
      if (e.key === 'Enter') {
        e.preventDefault();
        this.loop.startPracticeSession();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        this.loop.returnToMenu();
      }
    } else if (state.phase === 'PRACTICE' && state.practice) {
      const pr = state.practice;
      if (e.key === 'Escape') {
        e.preventDefault();
        this.loop.openPracticeSetup();
        return;
      }
      if (pr.warmupSummary) {
        if (e.key === 'Enter') {
          e.preventDefault();
          this.loop.practiceRestartWarmup();
        }
        return;
      }
      if (pr.feedback) {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          this.loop.practiceNextCard();
        } else if (e.key.toLowerCase() === 'r' && pr.feedback.kind === 'miss' && pr.config.drill !== 'warmup') {
          e.preventDefault();
          this.loop.practiceRetryCard();
        }
        return;
      }
      if (e.key === ' ' || e.key.toLowerCase() === 'e') {
        e.preventDefault();
        this.loop.practiceSpeakCurrent();
        return;
      }
      if (pr.config.drill === 'panels' && pr.panelBoard) {
        if (e.key >= '1' && e.key <= '9') {
          e.preventDefault();
          this.loop.practiceSelectPanel(parseInt(e.key, 10) - 1);
        } else if (e.key.toLowerCase() === 'r') {
          e.preventDefault();
          this.loop.practiceToggleRomaji();
        } else if (e.key.toLowerCase() === 'h') {
          e.preventDefault();
          this.loop.practiceHintPanel();
        }
        return;
      }
      if (pr.config.drill === 'forge') {
        if (e.key === 'Backspace') {
          e.preventDefault();
          this.loop.practiceUndoForgeTile();
        } else if (e.key.toLowerCase() === 'r') {
          e.preventDefault();
          this.loop.practiceToggleRomaji();
        } else if (e.key.toLowerCase() === 'h') {
          e.preventDefault();
          this.loop.practiceRevealForgeNext();
        } else if (e.key >= '1' && e.key <= '9') {
          const idx = parseInt(e.key, 10) - 1;
          const tile = pr.forgeTiles[idx];
          if (tile && !tile.used) {
            e.preventDefault();
            this.loop.practiceTapForgeTile(tile.tileId);
          }
        } else if (e.key === '0' && pr.forgeTiles[9] && !pr.forgeTiles[9].used) {
          e.preventDefault();
          this.loop.practiceTapForgeTile(pr.forgeTiles[9].tileId);
        }
      } else {
        if (e.key === '1' || e.key === '2' || e.key === '3' || e.key === '4') {
          const idx = parseInt(e.key, 10) - 1;
          const opt = pr.options[idx];
          if (opt) {
            e.preventDefault();
            this.loop.practiceSelectOption(opt.id);
          }
        } else if (e.key.toLowerCase() === 'r' && pr.config.drill === 'guided') {
          e.preventDefault();
          this.loop.practiceToggleRomaji();
        } else if (e.key.toLowerCase() === 'h' && pr.config.drill === 'guided') {
          e.preventDefault();
          this.loop.practiceShowHint();
        }
      }
    } else if (state.phase === 'MENU' || state.phase === 'GAME_OVER') {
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
      case 'RECORD_ENTRY':
        this.renderRecordEntry(g, palette, state);
        break;
      case 'RANKING':
        this.renderRanking(g, palette, state);
        break;
      case 'TROPHIES':
        this.renderTrophies(g, palette, state);
        break;
      case 'SHOP':
        this.renderShop(g, palette, state);
        break;
      case 'PRACTICE_SETUP':
        this.renderPracticeSetup(g, palette, state);
        break;
      case 'PRACTICE':
        this.renderPractice(g, palette, state);
        break;
    }

    // Banner flotante animado al desbloquear un Trofeo o completar un Desafío en tiempo real
    if (state.trophyBanner) {
      this.drawTrophyBanner(g, palette, state.trophyBanner);
    }

    // Viñeta pulsante carmesí en los bordes cuando queda solo 1 vida (alerta visual de peligro)
    if (state.phase === 'BATTLE' && state.spirit === 1) {
      this.drawCriticalDangerVignette(g, palette);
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
    const headerY = isNarrow ? 14 : 22;
    if (!isNarrow) {
      this.drawGeometricMonk(g, palette, cx - 205, headerY + 52, 0.8, 0);
      this.drawGeometricYokai(g, palette, TEMPLE_YOKAIS[0], cx + 205, headerY + 52, 0.78, 0);
    }

    g.save();
    drawRoundedRect(g, cx - 20, headerY, 40, 40, 11);
    g.fillStyle = palette.primarySoft;
    g.fill();
    g.lineWidth = 2;
    g.strokeStyle = palette.primary;
    g.stroke();

    g.fillStyle = palette.primary;
    g.font = '700 20px "Noto Serif JP", serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('封', cx, headerY + 21);

    g.font = '700 10.5px "Plus Jakarta Sans", sans-serif';
    g.fillText(`${GAME_META.jpTitle} · TALISMANES Y PANELES 3×3`, cx, headerY + 53);

    g.fillStyle = palette.text;
    g.font = `700 ${isNarrow ? 21 : 26}px "Noto Serif JP", "Plus Jakarta Sans", serif`;
    g.fillText(GAME_META.title, cx, headerY + 78);

    g.fillStyle = palette.textMuted;
    g.font = '400 12px "Plus Jakarta Sans", sans-serif';
    g.fillText('Exorciza con Talismanes o Develando Paneles · Palabras o Letras', cx, headerY + 100);
    g.restore();

    // Tarjeta compacta de reglas clave
    const cardW = Math.min(560, this.width - 28);
    const cardX = cx - cardW / 2;
    const cardY = headerY + 114;
    const cardH = isNarrow ? 66 : 74;

    g.save();
    drawRoundedRect(g, cardX, cardY, cardW, cardH, 14);
    g.fillStyle = palette.surface;
    g.fill();
    g.lineWidth = 1.2;
    g.strokeStyle = palette.outline;
    g.stroke();

    const rules = [
      '🔥 3 aciertos seguidos activan golpe x2 sellos · Fallar resta ♥ y añade Maldición (-10%)',
      '🃏 Nuevo Modo Paneles (3×3): enlaza la palabra de arriba con su dibujo · Romaji → Katakana → Kanji',
      '🔊 1 Escuchar gratis por yokai · Reliquias entre salas · Dojo libre para entrenar',
    ];
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    g.fillStyle = palette.textMuted;
    g.font = `500 ${isNarrow ? 9.8 : 11}px "Plus Jakarta Sans", sans-serif`;
    rules.forEach((line, i) => {
      g.fillText(line, cardX + 13, cardY + (isNarrow ? 15 + i * 18 : 17 + i * 20));
    });
    g.restore();

    // MODOS DE COMBATE (TALISMANES + 9 PANELES) + DOJO DE PRÁCTICA
    const modesY = cardY + cardH + 10;
    const modeGap = 10;

    const filterLabel =
      this.loop.state.kanaScriptFilter === 'hiragana'
        ? 'Solo Hiragana (あ)'
        : this.loop.state.kanaScriptFilter === 'katakana'
        ? 'Solo Katakana (ア)'
        : 'Ambos (あ + ア)';
    const weakCount = saved.practice.weakIds.length;
    const dojoBadge = weakCount > 0 ? `🔥 ${weakCount} FALLOS` : 'ENTRENA';

    if (isNarrow) {
      const bw = this.width - 28;
      const bx = cx - bw / 2;
      const halfW = (bw - 8) / 2;

      this.drawInteractiveButton(g, palette, {
        id: 'menu-start-words',
        x: bx,
        y: modesY,
        w: halfW,
        h: 50,
        label: '🎴 Palabras',
        sublabel: 'Talismán · 4 opc.',
        variant: 'primary',
        onClick: () => this.loop.startNewRun('words'),
      });

      this.drawInteractiveButton(g, palette, {
        id: 'menu-start-kana',
        x: bx + halfW + 8,
        y: modesY,
        w: halfW,
        h: 50,
        label: 'あ/ア Letras',
        sublabel: 'Talismán · 92 kana',
        variant: 'primary',
        onClick: () => this.loop.startNewRun('kana'),
      });

      this.drawInteractiveButton(g, palette, {
        id: 'menu-start-panels-words',
        x: bx,
        y: modesY + 58,
        w: halfW,
        h: 50,
        label: '🃏 Pan. Palabras',
        sublabel: '9 paneles · Rom→Kanji',
        badge: 'NUEVO',
        variant: 'primary',
        onClick: () => this.loop.startNewRun('panels_words'),
      });

      this.drawInteractiveButton(g, palette, {
        id: 'menu-start-panels-kana',
        x: bx + halfW + 8,
        y: modesY + 58,
        w: halfW,
        h: 50,
        label: '🀄 Pan. Letras',
        sublabel: '9 paneles · Kana',
        badge: '3×3',
        variant: 'primary',
        onClick: () => this.loop.startNewRun('panels_kana'),
      });

      this.drawInteractiveButton(g, palette, {
        id: 'menu-practice-dojo',
        x: bx,
        y: modesY + 116,
        w: bw,
        h: 48,
        label: '🥋 Dojo de Sellos (Práctica)',
        sublabel: 'Guiado · Forja · 9 Paneles · Sin vidas',
        badge: dojoBadge,
        variant: 'secondary',
        onClick: () => this.loop.openPracticeSetup(),
      });

      const shop = saved.shop;
      const shopSub =
        shop.equippedBonusIds.length > 0
          ? `${shop.bonusPoints} pts · ${shop.equippedBonusIds.length} lista(s)`
          : `${shop.bonusPoints} pts disponibles`;

      this.drawInteractiveButton(g, palette, {
        id: 'menu-shop',
        x: bx,
        y: modesY + 172,
        w: bw,
        h: 38,
        label: '🏮 Tienda de Bonificaciones',
        badge: shopSub,
        variant: 'secondary',
        onClick: () => this.loop.openShop(),
      });

      const unlockedTrophies = saved.achievements.unlockedTrophyIds.length;
      this.drawInteractiveButton(g, palette, {
        id: 'menu-ranking',
        x: bx,
        y: modesY + 216,
        w: halfW,
        h: 36,
        label: `🏆 Ranking (${saved.ranking.length})`,
        variant: 'secondary',
        onClick: () => this.loop.openRanking(),
      });

      this.drawInteractiveButton(g, palette, {
        id: 'menu-trophies',
        x: bx + halfW + 8,
        y: modesY + 216,
        w: halfW,
        h: 36,
        label: `🎖️ Trofeos (${unlockedTrophies}/${ACHIEVEMENTS.length})`,
        variant: 'secondary',
        onClick: () => this.loop.openTrophies('trophies'),
      });

      const thirdW = (bw - 12) / 3;
      this.drawInteractiveButton(g, palette, {
        id: 'menu-kana-filter',
        x: bx,
        y: modesY + 258,
        w: thirdW,
        h: 34,
        label: filterLabel.replace('Solo ', ''),
        variant: 'ghost',
        onClick: () => this.loop.cycleKanaScriptFilter(),
      });

      this.drawInteractiveButton(g, palette, {
        id: 'menu-sfx',
        x: bx + thirdW + 6,
        y: modesY + 258,
        w: thirdW,
        h: 34,
        label: saved.settings.soundEnabled ? '🔊 Voz' : '🔇 Mudo',
        variant: 'ghost',
        onClick: () => {
          const next = !saved.settings.soundEnabled;
          this.loop.save.updateSettings({ soundEnabled: next });
          this.loop.audio.setSfxEnabled(next);
          if (next) this.loop.audio.playTone('tap');
        },
      });

      this.drawInteractiveButton(g, palette, {
        id: 'menu-exit',
        x: bx + (thirdW + 6) * 2,
        y: modesY + 258,
        w: thirdW,
        h: 34,
        label: '← Inicio',
        variant: 'ghost',
        onClick: () => this.bridge.exitToHome(),
      });
    } else {
      const colW = (cardW - modeGap) / 2;
      const leftX = cx - cardW / 2;
      const rightX = leftX + colW + modeGap;

      // Fila 1: Exorcismo clásico con Talismanes
      this.drawInteractiveButton(g, palette, {
        id: 'menu-start-words',
        x: leftX,
        y: modesY,
        w: colW,
        h: 52,
        label: '🎴 Talismán · Palabras',
        sublabel: 'Emoji → Hiragana / Katakana',
        badge: '4 OPC',
        variant: 'primary',
        onClick: () => this.loop.startNewRun('words'),
      });

      this.drawInteractiveButton(g, palette, {
        id: 'menu-start-kana',
        x: rightX,
        y: modesY,
        w: colW,
        h: 52,
        label: 'あ/ア Talismán · Letras',
        sublabel: 'Romaji → Hiragana y Katakana',
        badge: 'KANA',
        variant: 'primary',
        onClick: () => this.loop.startNewRun('kana'),
      });

      // Fila 2: NUEVO Modo Develar Paneles (3x3)
      this.drawInteractiveButton(g, palette, {
        id: 'menu-start-panels-words',
        x: leftX,
        y: modesY + 60,
        w: colW,
        h: 52,
        label: '🃏 Paneles · Palabras',
        sublabel: '9 dibujos · Romaji → Katakana → Kanji',
        badge: 'NUEVO',
        variant: 'primary',
        onClick: () => this.loop.startNewRun('panels_words'),
      });

      this.drawInteractiveButton(g, palette, {
        id: 'menu-start-panels-kana',
        x: rightX,
        y: modesY + 60,
        w: colW,
        h: 52,
        label: '🀄 Paneles · Letras',
        sublabel: '9 paneles con letras · Hiragana / Katakana',
        badge: '3×3',
        variant: 'primary',
        onClick: () => this.loop.startNewRun('panels_kana'),
      });

      // Fila 3: Dojo de Sellos (Modo Práctica con 4 disciplinas)
      this.drawInteractiveButton(g, palette, {
        id: 'menu-practice-dojo',
        x: leftX,
        y: modesY + 120,
        w: cardW,
        h: 48,
        label: '🥋 Dojo de Sellos · Modo Práctica',
        sublabel: 'Guiado · Forja de Sellos · Develar Paneles (elige escritura) · Prueba 10',
        badge: dojoBadge,
        variant: 'secondary',
        onClick: () => this.loop.openPracticeSetup(),
      });

      const utilGap = 7;
      const utilW = (cardW - utilGap * 4) / 5;
      const utilStartX = leftX;
      const unlockedTrophies = saved.achievements.unlockedTrophyIds.length;
      const shop = saved.shop;
      const shopSub =
        shop.equippedBonusIds.length > 0
          ? `${shop.equippedBonusIds.length} equipada(s)`
          : `${shop.bonusPoints} pts`;

      this.drawInteractiveButton(g, palette, {
        id: 'menu-shop',
        x: utilStartX,
        y: modesY + 176,
        w: utilW,
        h: 46,
        label: '🏮 Tienda',
        sublabel: shopSub,
        variant: 'secondary',
        onClick: () => this.loop.openShop(),
      });

      this.drawInteractiveButton(g, palette, {
        id: 'menu-trophies',
        x: utilStartX + (utilW + utilGap),
        y: modesY + 176,
        w: utilW,
        h: 46,
        label: '🎖️ Trofeos',
        sublabel: `${unlockedTrophies}/${ACHIEVEMENTS.length}`,
        variant: 'secondary',
        onClick: () => this.loop.openTrophies('trophies'),
      });

      this.drawInteractiveButton(g, palette, {
        id: 'menu-ranking',
        x: utilStartX + (utilW + utilGap) * 2,
        y: modesY + 176,
        w: utilW,
        h: 46,
        label: '🏆 Ranking',
        sublabel: `${saved.ranking.length} récords`,
        variant: 'secondary',
        onClick: () => this.loop.openRanking(),
      });

      this.drawInteractiveButton(g, palette, {
        id: 'menu-kana-filter',
        x: utilStartX + (utilW + utilGap) * 3,
        y: modesY + 176,
        w: utilW,
        h: 46,
        label: 'Letras',
        sublabel: filterLabel.replace('Solo ', ''),
        variant: 'secondary',
        onClick: () => this.loop.cycleKanaScriptFilter(),
      });

      this.drawInteractiveButton(g, palette, {
        id: 'menu-sfx',
        x: utilStartX + (utilW + utilGap) * 4,
        y: modesY + 176,
        w: utilW,
        h: 46,
        label: 'Sonido',
        sublabel: saved.settings.soundEnabled ? 'Activo' : 'Mudo',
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
        x: cx - 150,
        y: modesY + 228,
        w: 300,
        h: 34,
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
      `Récord: ${saved.stats.bestScore} pts · Templo máx: ${saved.stats.maxTempleReached || 1} · Mejor racha: x${saved.stats.bestCombo} · Sellos: ${saved.stats.wordsCleared}`,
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
    const panelBoard = state.panelBoard;
    const reveal = state.revealCinematic;
    if (!yokai || (!talisman && !panelBoard && !reveal)) return;

    const isNarrow = this.width < 560;
    const pad = isNarrow ? 12 : 20;

    // --- HUD SUPERIOR ---
    const hudY = 12;
    const hudH = 46;
    const isCritical = state.spirit === 1;
    const isHealing = state.spiritAnimKind === 'heal' && state.spiritAnimSec >= 0;
    const isLosing = state.spiritAnimKind === 'loss' && state.spiritAnimSec >= 0;
    const hbRaw =
      Math.pow(Math.max(0, Math.sin(this.animTime * 4.6)), 4) +
      0.55 * Math.pow(Math.max(0, Math.sin(this.animTime * 4.6 - 0.85)), 4);
    const heartbeat = isCritical ? Math.min(1, hbRaw) : 0;

    g.save();
    drawRoundedRect(g, pad, hudY, this.width - pad * 2, hudH, 14);
    g.fillStyle = isCritical
      ? palette.mode === 'dark'
        ? '#2B1616'
        : '#FFF5F5'
      : isHealing
      ? palette.mode === 'dark'
        ? '#18281E'
        : '#F4FBF6'
      : palette.surface;
    g.fill();
    g.lineWidth = isCritical || isHealing ? 1.8 : 1;
    g.strokeStyle = isCritical
      ? palette.danger
      : isHealing
      ? palette.secondary
      : palette.outline;
    g.stroke();

    // Corazones vectoriales de Espíritu (prominentes, con animación de daño, curación y peligro)
    const spiritEndX = this.drawSpiritHud(
      g,
      palette,
      state,
      pad + 12,
      hudY + hudH / 2,
      isNarrow,
      heartbeat
    );

    // Sala + Maldición + Racha
    const streakReady = isStreakBonusReady(state);
    const streakThreshold = getEffectiveStreakThreshold(state);
    const streakDamage = getEffectiveStreakDamage(state);

    const menuBtnW = 58;
    const menuBtnX = this.width - pad - menuBtnW - 6;
    const scoreAreaLeft = isNarrow ? menuBtnX - 6 : menuBtnX - 74;
    const centerAvailX = (spiritEndX + scoreAreaLeft) / 2;
    const centerAvailW = scoreAreaLeft - spiritEndX;

    const templeLen = state.currentTemple.yokais.length;
    g.textBaseline = 'middle';
    g.textAlign = 'center';
    if (centerAvailW > 110) {
      if (streakReady) {
        g.fillStyle = palette.primary;
        g.font = `700 ${isNarrow ? 10.5 : 12}px "Plus Jakarta Sans", sans-serif`;
        g.fillText(
          isNarrow
            ? `🔥 x${state.streak} · -${streakDamage}`
            : `T${state.templeNumber} · 🔥 RACHA x${state.streak} · ¡SELLO -${streakDamage}!`,
          centerAvailX,
          hudY + hudH / 2
        );
      } else {
        g.fillStyle = palette.textMuted;
        g.font = `600 ${isNarrow ? 10 : 11.5}px "Plus Jakarta Sans", sans-serif`;
        g.fillText(
          isNarrow
            ? `T${state.templeNumber} · ${state.yokaiIndex + 1}/${templeLen}`
            : `Templo ${state.templeNumber} · Sala ${state.yokaiIndex + 1}/${templeLen} · Racha ${state.streak}/${streakThreshold}`,
          centerAvailX,
          hudY + hudH / 2
        );
      }
    }

    // Puntos + Botón Menú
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
      y: hudY + 8,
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

    // Destello verde sagrado en la arena cuando el monje se cura (+♥)
    if (isHealing && state.spiritAnimSec < 1.1) {
      const healAlpha = Math.max(0, 1 - state.spiritAnimSec / 1.1) * 0.22;
      g.save();
      drawRoundedRect(g, pad, arenaY, arenaW, arenaH, 18);
      g.fillStyle = palette.secondary;
      g.globalAlpha = healAlpha;
      g.fill();
      g.globalAlpha = Math.min(1, healAlpha * 3.5);
      g.lineWidth = 2.4;
      g.strokeStyle = palette.secondary;
      g.stroke();
      g.restore();
    }

    // Destello rojo de alerta en la arena cuando el yokai ataca (cinemática o fallo en panel)
    const isYokaiAttack = Boolean(reveal && reveal.kind !== 'hit');
    const liveAttackT = !reveal && state.yokaiAttackAnimSec >= 0 ? state.yokaiAttackAnimSec : -1;
    const attackAnimT = isYokaiAttack && reveal ? reveal.elapsedSec : liveAttackT;

    const hurtFlashAlpha =
      attackAnimT >= 0 && attackAnimT < 0.9
        ? Math.max(0, 1 - attackAnimT / 0.9) * 0.28
        : isLosing && state.spiritAnimSec < 0.7
        ? Math.max(0, 1 - state.spiritAnimSec / 0.7) * 0.2
        : state.monkHurtFlash > 0
        ? state.monkHurtFlash * 0.22
        : 0;
    if (hurtFlashAlpha > 0.01) {
      g.save();
      drawRoundedRect(g, pad, arenaY, arenaW, arenaH, 18);
      g.fillStyle = palette.danger;
      g.globalAlpha = hurtFlashAlpha;
      g.fill();
      g.globalAlpha = Math.min(1, hurtFlashAlpha * 3);
      g.lineWidth = 2.5;
      g.strokeStyle = palette.danger;
      g.stroke();
      g.restore();
    }

    // Desplazamientos dinámicos de combate (embestida y retroceso)
    let monkOffsetX = 0;
    let monkHurtFlash = state.monkHurtFlash;
    let yokaiOffsetX = 0;
    let yokaiFlash = state.yokaiHitFlash;

    if (reveal && reveal.kind === 'hit') {
      const t = reveal.elapsedSec;
      if (t < 0.45) {
        monkOffsetX = Math.sin((t / 0.45) * Math.PI) * 20;
      }
      if (t >= 0.36 && t < 0.95) {
        const hitT = (t - 0.36) / 0.59;
        yokaiOffsetX = Math.sin(hitT * Math.PI) * 18;
        yokaiFlash = Math.max(yokaiFlash, (1 - hitT) * 0.95);
      }
    } else if (attackAnimT >= 0) {
      // El yokai embiste hacia el monje; el monje retrocede y parpadea en rojo
      if (attackAnimT < 0.46) {
        yokaiOffsetX = -Math.sin((attackAnimT / 0.46) * Math.PI) * 32;
      }
      if (attackAnimT >= 0.32 && attackAnimT < 0.98) {
        const hitT = (attackAnimT - 0.32) / 0.66;
        monkOffsetX = -Math.sin(hitT * Math.PI) * 18;
        monkHurtFlash = Math.max(monkHurtFlash, 1 - hitT);
      }
    }

    // Monje a la izquierda + indicador visual de vida/peligro/curación sobre el personaje
    const monkBaseX = pad + arenaW * (isNarrow ? 0.2 : 0.22);
    const monkX = monkBaseX + monkOffsetX;
    const charY = floorY - 36;
    this.drawMonkSpiritAuraBack(g, palette, state, monkX, charY, heartbeat);
    this.drawGeometricMonk(g, palette, monkX, charY, isNarrow ? 0.85 : 1.0, state.monkPulse, monkHurtFlash);
    this.drawMonkSpiritOverlay(g, palette, state, monkX, charY, floorY, isNarrow, heartbeat);

    // Yokai a la derecha
    const yokaiBaseX = pad + arenaW * (isNarrow ? 0.78 : 0.76);
    const yokaiX = yokaiBaseX + yokaiOffsetX;
    this.drawGeometricYokai(g, palette, yokai, yokaiX, charY, isNarrow ? 0.88 : 1.05, yokaiFlash);

    // Animaciones de proyectiles, chispas y cortes en la arena
    if (reveal && reveal.kind === 'hit') {
      this.drawRevealStrikeAnimation(
        g,
        palette,
        monkBaseX + 22,
        charY,
        yokaiBaseX,
        charY - 4,
        reveal.elapsedSec,
        reveal.isCrit,
        reveal.sealDamage
      );
    } else if (attackAnimT >= 0) {
      this.drawYokaiAttackAnimation(
        g,
        palette,
        yokaiBaseX - 24,
        charY - 6,
        monkBaseX,
        charY - 2,
        attackAnimT,
        isYokaiAttack && reveal
          ? reveal.curseApplied
            ? reveal.cursePercent
            : 0
          : state.yokaiAttackCursePct
      );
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
      ? reveal.kind === 'hit'
        ? '✨ Sello en curso · Tiempo pausado para repasar'
        : '💥 ¡El yokai atacó! Revisa cuál era la respuesta correcta'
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

    // En Modo Paneles (3x3) SIEMPRE se mantiene el tablero de 9 paneles (revelando los 9 nombres al acertar/fallar)
    if (panelBoard) {
      this.renderBattlePanelBoard(
        g,
        palette,
        state,
        panelBoard,
        talismanX,
        talismanY,
        talismanW,
        talismanH,
        isNarrow,
        reveal
      );
      return;
    }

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
    const challengeType = talisman.challengeType;
    const isCrossed = challengeType === 'crossed';
    const isMist = challengeType === 'mist';

    // Cálculo de opacidad por Niebla Espectral (se disipa si el usuario usa el poder Pista)
    let clueAlpha = 1;
    if (isMist && !talisman.hintRevealed && talisman.elapsedSec > GAME_CONFIG.MIST_FADE_START_SEC) {
      const fadeT = Math.min(
        1,
        (talisman.elapsedSec - GAME_CONFIG.MIST_FADE_START_SEC) / GAME_CONFIG.MIST_FADE_DURATION_SEC
      );
      clueAlpha = Math.max(GAME_CONFIG.MIST_MIN_OPACITY, 1 - fadeT * (1 - GAME_CONFIG.MIST_MIN_OPACITY));
    }

    g.save();
    drawRoundedRect(g, talismanX, talismanY, talismanW, talismanH, 18);
    g.fillStyle = palette.talismanPaper;
    g.fill();
    g.lineWidth = 2;
    g.strokeStyle = isMist ? palette.primary : isCrossed ? palette.secondary : palette.talismanBorder;
    g.stroke();
    g.restore();

    // Cabecera del talismán: Pista principal (Clásica / Cruzada / Niebla)
    const headerRowY = talismanY + 12;
    const emojiBoxSize = isNarrow ? 54 : 60;
    const emojiX = talismanX + 14;

    g.save();
    drawRoundedRect(g, emojiX, headerRowY, emojiBoxSize, emojiBoxSize, 14);
    g.fillStyle = isKanaMode || isCrossed ? palette.primarySoft : palette.surface;
    g.fill();
    g.lineWidth = 1.6;
    g.strokeStyle = isKanaMode || isCrossed ? palette.primary : palette.talismanBorder;
    g.stroke();

    g.globalAlpha = clueAlpha;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    if (isKanaMode) {
      g.fillStyle = palette.primary;
      if (isCrossed && talisman.target.counterpart) {
        // Reto Cruzado en Modo Letras: muestra el silabario contrario (ej. カ -> busca か)
        g.font = `700 ${isNarrow ? 26 : 30}px "Noto Sans JP", "Noto Serif JP", sans-serif`;
        g.fillText(talisman.target.counterpart, emojiX + emojiBoxSize / 2, headerRowY + emojiBoxSize / 2 + 1);
      } else {
        const romajiUpper = talisman.target.romaji.toUpperCase();
        const romajiSize = romajiUpper.length >= 3 ? (isNarrow ? 18 : 21) : isNarrow ? 23 : 27;
        g.font = `700 ${romajiSize}px "Plus Jakarta Sans", sans-serif`;
        g.fillText(romajiUpper, emojiX + emojiBoxSize / 2, headerRowY + emojiBoxSize / 2 + 1);
      }
    } else if (isCrossed) {
      // Reto Cruzado en Modo Palabras: lectura pura desde español (sin emoji directo)
      g.fillStyle = palette.primary;
      g.font = `700 ${isNarrow ? 22 : 26}px "Noto Serif JP", serif`;
      g.fillText('訳', emojiX + emojiBoxSize / 2, headerRowY + emojiBoxSize / 2 + 1);
    } else {
      g.font = `${isNarrow ? 32 : 36}px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif`;
      g.fillText(talisman.target.emoji, emojiX + emojiBoxSize / 2, headerRowY + emojiBoxSize / 2 + 2);
    }
    g.globalAlpha = 1;

    // Texto guía junto a la pista
    const textColX = emojiX + emojiBoxSize + 12;
    g.textAlign = 'left';
    g.fillStyle = isMist ? palette.danger : isCrossed ? palette.secondary : palette.primary;
    g.font = '700 10.5px "Plus Jakarta Sans", "Noto Sans JP", sans-serif';
    const hasMixedScripts = new Set(talisman.options.map((o) => o.script)).size > 1;
    const scriptTag = hasMixedScripts
      ? 'かな/カナ · MIXTO'
      : talisman.target.script === 'hiragana'
      ? 'ひらがな · HIRAGANA'
      : 'カタカナ · KATAKANA';
    const challengeTag = isMist
      ? '🌫️ NIEBLA · '
      : isCrossed
      ? '🔀 CRUZADO · '
      : '';
    g.fillText(`${challengeTag}${scriptTag}`, textColX, headerRowY + 12);

    g.fillStyle = palette.text;
    g.font = `700 ${isNarrow ? 13.5 : 15.5}px "Plus Jakarta Sans", sans-serif`;
    let mainPrompt = 'Elige el sello correcto';
    if (isKanaMode) {
      if (isCrossed && talisman.target.counterpart) {
        mainPrompt = `Equivalente de «${talisman.target.counterpart}» en ${talisman.target.script === 'hiragana' ? 'Hiragana' : 'Katakana'}`;
      } else {
        mainPrompt = `Encuentra «${talisman.target.romaji}» en ${talisman.target.script === 'hiragana' ? 'Hiragana' : 'Katakana'}`;
      }
    } else if (isCrossed) {
      mainPrompt = `Traduce: «${talisman.target.meaning}»`;
    } else if (isMist) {
      mainPrompt = '¡La pista se desvanece en la niebla!';
    }
    g.fillText(mainPrompt, textColX, headerRowY + 33);

    g.fillStyle = talisman.hintRevealed ? palette.tertiary : palette.textMuted;
    g.font = `${talisman.hintRevealed ? 700 : 500} 11px "Plus Jakarta Sans", sans-serif`;
    g.fillText(
      talisman.hintRevealed && talisman.hintText
        ? talisman.hintText
        : isKanaMode
        ? '4 letras del mismo silabario · Teclas 1–4'
        : `Longitud: ${talisman.target.length} caracteres · Teclas 1–4`,
      textColX,
      headerRowY + 51
    );
    g.restore();

    // BARRA DE 4 PODERES TÁCTICOS (Escuchar, Ver Romaji, Ver Pista, Descartar)
    const powerRowY = headerRowY + emojiBoxSize + 10;
    const powerPad = 14;
    const powerGap = 8;
    const powerW = (talismanW - powerPad * 2 - powerGap * 3) / 4;
    const powerH = isNarrow ? 36 : 38;
    const hasFreeCharge = state.audioChargesRemaining > 0;
    const penaltyPct = Math.round(getEffectiveAudioPenalty(state) * 100);

    const powerButtons: {
      id: string;
      label: string;
      active: boolean;
      warn?: boolean;
      onClick: () => void;
    }[] = [
      {
        id: 'battle-audio-btn',
        label: hasFreeCharge
          ? `🔊 Voz (${state.audioChargesRemaining})`
          : `🔊 Voz +${penaltyPct}%`,
        active: true,
        warn: !hasFreeCharge,
        onClick: () => this.loop.triggerAudioHint(),
      },
      {
        id: 'power-romaji-btn',
        label: `👁️ Romaji (${state.powers.romaji})`,
        active: state.powers.romaji > 0,
        onClick: () => this.loop.usePowerRomaji(),
      },
      {
        id: 'power-hint-btn',
        label: `💡 Pista (${state.powers.hint})`,
        active: state.powers.hint > 0 && !talisman.hintRevealed,
        onClick: () => this.loop.usePowerHint(),
      },
      {
        id: 'power-discard-btn',
        label: `✂️ Quitar (${state.powers.discard})`,
        active: state.powers.discard > 0,
        onClick: () => this.loop.usePowerDiscard(),
      },
    ];

    powerButtons.forEach((pb, i) => {
      const px = talismanX + powerPad + i * (powerW + powerGap);
      const hovered = this.hoveredId === pb.id;
      if (pb.active) {
        this.hitBoxes.push({
          id: pb.id,
          x: px,
          y: powerRowY,
          w: powerW,
          h: powerH,
          onClick: pb.onClick,
        });
      }

      g.save();
      if (!pb.active) g.globalAlpha = 0.45;
      drawRoundedRect(g, px, powerRowY, powerW, powerH, 10);
      if (pb.warn) {
        g.fillStyle = hovered ? palette.dangerSoft : palette.tertiarySoft;
        g.fill();
        g.lineWidth = 1.2;
        g.strokeStyle = palette.tertiary;
        g.stroke();
      } else {
        g.fillStyle = hovered ? palette.primarySoft : palette.surface;
        g.fill();
        g.lineWidth = hovered ? 1.6 : 1.1;
        g.strokeStyle = hovered ? palette.primary : palette.outline;
        g.stroke();
      }

      g.fillStyle = pb.warn ? palette.tertiary : hovered ? palette.primary : palette.text;
      g.font = `700 ${isNarrow ? 10.5 : 11.5}px "Plus Jakarta Sans", sans-serif`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(pb.label, px + powerW / 2, powerRowY + powerH / 2 + 0.5);
      g.restore();
    });

    // Cuadrícula 2x2 de 4 opciones seleccionables
    const gridTop = powerRowY + powerH + 10;
    const gridPad = 14;
    const gridGap = 10;
    const availW = talismanW - gridPad * 2;
    const availH = talismanY + talismanH - gridTop - 12;
    const cellW = (availW - gridGap) / 2;
    const cellH = Math.max(48, Math.min(68, (availH - gridGap) / 2));

    talisman.options.forEach((opt, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const bx = talismanX + gridPad + col * (cellW + gridGap);
      const by = gridTop + row * (cellH + gridGap);
      const boxId = `opt-${opt.id}`;
      const isDiscarded = talisman.discardedOptionIds.includes(opt.id);
      const isRomajiShown = talisman.revealedRomajiIds.includes(opt.id);
      const hovered = !isDiscarded && this.hoveredId === boxId;

      if (!isDiscarded) {
        this.hitBoxes.push({
          id: boxId,
          x: bx,
          y: by,
          w: cellW,
          h: cellH,
          onClick: () => this.loop.selectOption(opt.id),
        });
      }

      g.save();
      if (isDiscarded) {
        g.globalAlpha = 0.35;
      } else if (hovered) {
        g.shadowColor = palette.shadow;
        g.shadowBlur = 10;
        g.shadowOffsetY = 3;
      }
      drawRoundedRect(g, bx, by, cellW, cellH, 13);
      g.fillStyle = isDiscarded
        ? palette.surfaceLow
        : hovered
        ? palette.primarySoft
        : palette.surface;
      g.fill();
      g.lineWidth = hovered ? 2 : 1.3;
      g.strokeStyle = isDiscarded
        ? palette.outline
        : isRomajiShown
        ? palette.secondary
        : hovered
        ? palette.primary
        : palette.outline;
      g.stroke();

      g.shadowColor = 'transparent';
      g.shadowBlur = 0;

      // Número de atajo (1–4)
      g.fillStyle = hovered ? palette.primary : palette.textMuted;
      g.font = '700 11px "Plus Jakarta Sans", sans-serif';
      g.textAlign = 'left';
      g.textBaseline = 'top';
      g.fillText(isDiscarded ? '✕' : String(idx + 1), bx + 10, by + 8);

      // Palabra o letra japonesa grande (hiragana o katakana)
      g.fillStyle = isDiscarded ? palette.textMuted : hovered ? palette.primary : palette.text;
      const optFontSize = isKanaMode ? (isNarrow ? 24 : 28) : isNarrow ? 18 : 21;
      g.font = `700 ${optFontSize}px "Noto Sans JP", "Noto Serif JP", sans-serif`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      const kanaY = isRomajiShown && !isDiscarded ? by + cellH * 0.42 : by + cellH / 2 + 1;
      g.fillText(opt.kana, bx + cellW / 2, kanaY);

      // Si se usó el poder "Ver Romaji" sobre esta opción, mostrar su lectura debajo
      if (isRomajiShown && !isDiscarded) {
        g.fillStyle = palette.secondary;
        g.font = '700 11.5px "Plus Jakarta Sans", sans-serif';
        g.fillText(opt.romaji, bx + cellW / 2, by + cellH * 0.78);
      }

      // Tachado visual si fue descartada por el poder "Descartar"
      if (isDiscarded) {
        g.strokeStyle = palette.danger;
        g.lineWidth = 2;
        g.beginPath();
        g.moveTo(bx + 18, by + cellH / 2);
        g.lineTo(bx + cellW - 18, by + cellH / 2);
        g.stroke();
      }
      g.restore();
    });
  }

  /** Proyectil geométrico Ofuda + chispas + ondas de sellado al acertar */
  private drawRevealStrikeAnimation(
    g: CanvasRenderingContext2D,
    palette: ThemePalette,
    fromX: number,
    fromY: number,
    toX: number,
    toY: number,
    elapsedSec: number,
    isCrit: boolean,
    sealDamage: number
  ): void {
    const flyDur = 0.38;
    g.save();

    if (elapsedSec <= flyDur) {
      const t = Math.min(1, elapsedSec / flyDur);
      const px = fromX + (toX - fromX) * t;
      const py = fromY + (toY - fromY) * t - Math.sin(t * Math.PI) * 36;

      // Estela luminosa dorada/carmesí
      g.strokeStyle = isCrit ? palette.tertiary : palette.primary;
      g.globalAlpha = 0.5;
      g.lineWidth = isCrit ? 6 : 3.5;
      g.beginPath();
      g.moveTo(fromX, fromY);
      g.quadraticCurveTo((fromX + toX) / 2, fromY - 42, px, py);
      g.stroke();

      // Partículas de estela
      for (let i = 1; i <= 4; i++) {
        const pt = Math.max(0, t - i * 0.08);
        const spX = fromX + (toX - fromX) * pt;
        const spY = fromY + (toY - fromY) * pt - Math.sin(pt * Math.PI) * 36;
        g.beginPath();
        g.arc(spX, spY, 4 - i * 0.7, 0, Math.PI * 2);
        g.fillStyle = isCrit ? palette.tertiary : palette.primary;
        g.globalAlpha = 0.75 - i * 0.14;
        g.fill();
      }

      // Talismán girando en vuelo
      g.globalAlpha = 1;
      g.translate(px, py);
      g.rotate(t * Math.PI * 2.6);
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
      // Impacto: ondas sagradas + 10 chispas geométricas + texto flotante de daño
      const burstT = Math.min(1, (elapsedSec - flyDur) / 0.95);
      const alpha = Math.max(0, 1 - burstT);

      // Onda exterior e interior
      g.beginPath();
      g.arc(toX, toY, 20 + burstT * 52, 0, Math.PI * 2);
      g.strokeStyle = isCrit ? palette.tertiary : palette.primary;
      g.globalAlpha = alpha * 0.88;
      g.lineWidth = isCrit ? 4.5 : 2.8;
      g.stroke();

      g.beginPath();
      g.arc(toX, toY, 10 + burstT * 30, 0, Math.PI * 2);
      g.strokeStyle = palette.secondary;
      g.globalAlpha = alpha * 0.72;
      g.lineWidth = 2;
      g.stroke();

      // 10 chispas radiales en forma de rombo
      const sparkCount = isCrit ? 12 : 8;
      for (let i = 0; i < sparkCount; i++) {
        const ang = (Math.PI * 2 * i) / sparkCount + 0.3;
        const dist = 16 + burstT * (isCrit ? 62 : 46);
        const sx = toX + Math.cos(ang) * dist;
        const sy = toY + Math.sin(ang) * dist;
        g.save();
        g.translate(sx, sy);
        g.rotate(ang);
        g.globalAlpha = alpha;
        g.fillStyle = i % 2 === 0 ? palette.tertiary : palette.primary;
        g.fillRect(-3.5, -2, 7, 4);
        g.restore();
      }

      // Sello y número flotante (-1 SELLO / ⚡ -2 SELLOS)
      if (burstT < 0.85) {
        const txtAlpha = Math.max(0, 1 - burstT / 0.85);
        g.globalAlpha = txtAlpha;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillStyle = isCrit ? palette.tertiary : palette.primary;
        g.font = `700 ${isCrit ? 26 : 21}px "Noto Serif JP", serif`;
        g.fillText(isCrit ? '極' : '封', toX, toY - 6 - burstT * 14);

        g.fillStyle = isCrit ? palette.tertiary : palette.secondary;
        g.font = `800 ${isCrit ? 15 : 13}px "Plus Jakarta Sans", sans-serif`;
        g.fillText(
          isCrit ? `⚡ -${sealDamage} SELLOS` : `-${sealDamage} SELLO`,
          toX,
          toY - 34 - burstT * 22
        );
      }
    }

    g.restore();
  }

  /**
   * Animación de contraataque del Yokai al fallar un sello o agotarse el tiempo:
   * orbe maldito volando hacia el monje, corte diagonal en garra (✕), chispas carmesí y texto -1 ♥.
   */
  private drawYokaiAttackAnimation(
    g: CanvasRenderingContext2D,
    palette: ThemePalette,
    fromX: number,
    fromY: number,
    toX: number,
    toY: number,
    elapsedSec: number,
    cursePercent: number
  ): void {
    const flyDur = 0.34;
    g.save();

    if (elapsedSec <= flyDur) {
      const t = Math.min(1, elapsedSec / flyDur);
      const px = fromX + (toX - fromX) * t;
      const py = fromY + (toY - fromY) * t + Math.sin(t * Math.PI * 2) * 8;

      // Rayo espectral carmesí desde el yokai hacia el monje
      g.strokeStyle = palette.danger;
      g.globalAlpha = 0.72;
      g.lineWidth = 4.5;
      g.beginPath();
      g.moveTo(fromX, fromY);
      g.lineTo((fromX + px) / 2, fromY - 12);
      g.lineTo(px, py);
      g.stroke();

      // Orbe de maldición
      g.globalAlpha = 1;
      g.beginPath();
      g.arc(px, py, 12, 0, Math.PI * 2);
      g.fillStyle = palette.danger;
      g.fill();
      g.lineWidth = 2.5;
      g.strokeStyle = '#FFE082';
      g.stroke();

      g.fillStyle = '#FFFFFF';
      g.font = '700 12px "Noto Serif JP", serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('呪', px, py + 1);
    } else {
      const burstT = Math.min(1, (elapsedSec - flyDur) / 0.95);
      const alpha = Math.max(0, 1 - burstT);

      // Onda de choque oscura sobre el monje
      g.beginPath();
      g.arc(toX, toY, 16 + burstT * 48, 0, Math.PI * 2);
      g.strokeStyle = palette.danger;
      g.globalAlpha = alpha * 0.9;
      g.lineWidth = 4;
      g.stroke();

      // Cortes diagonales de garra (✕)
      const slashScale = Math.min(1, burstT * 4.5);
      g.strokeStyle = palette.danger;
      g.globalAlpha = alpha;
      g.lineWidth = 4;
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(toX - 24 * slashScale, toY - 24 * slashScale);
      g.lineTo(toX + 24 * slashScale, toY + 24 * slashScale);
      g.moveTo(toX + 24 * slashScale, toY - 24 * slashScale);
      g.lineTo(toX - 24 * slashScale, toY + 24 * slashScale);
      g.stroke();

      // 10 brasas de maldición saliendo despedidas
      for (let i = 0; i < 10; i++) {
        const ang = (Math.PI * 2 * i) / 10 + 0.15;
        const dist = 14 + burstT * 52;
        g.beginPath();
        g.arc(toX + Math.cos(ang) * dist, toY + Math.sin(ang) * dist, 3.2, 0, Math.PI * 2);
        g.fillStyle = i % 2 === 0 ? palette.danger : palette.tertiary;
        g.globalAlpha = alpha;
        g.fill();
      }

      // Texto flotante de daño sobre el monje (-1 ♥ ESPÍRITU)
      if (burstT < 0.88) {
        g.globalAlpha = Math.max(0, 1 - burstT / 0.88);
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillStyle = palette.danger;
        g.font = '800 15px "Plus Jakarta Sans", sans-serif';
        g.fillText('-1 ♥ ESPÍRITU', toX, toY - 34 - burstT * 20);

        if (cursePercent > 0) {
          g.fillStyle = palette.tertiary;
          g.font = '700 11.5px "Plus Jakarta Sans", sans-serif';
          g.fillText(`☠️ Maldición -${cursePercent}%`, toX, toY - 16 - burstT * 18);
        }
      }
    }

    g.restore();
  }

  /**
   * Cinemática unificada tras acertar O fallar un sello:
   * - Al acertar: revela Kana + Romaji + significado de las 4 opciones.
   * - Al fallar / tiempo agotado: destaca en ROJO tu elección errónea y en VERDE pulsante
   *   cuál era la respuesta correcta (con su romaji y significado en español).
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
    const isKanaMode = mode === 'kana' || mode === 'panels_kana';
    const isMiss = reveal.kind !== 'hit';
    const enterT = Math.min(1, reveal.elapsedSec / 0.25);
    const fadeAlpha = 0.45 + 0.55 * enterT;
    const progress = Math.min(1, reveal.elapsedSec / Math.max(0.1, reveal.durationSec));
    const target = reveal.target;

    // Fondo de tarjeta con borde rojo al fallar o verde/dorado al acertar
    g.save();
    g.globalAlpha = fadeAlpha;
    drawRoundedRect(g, x, y, w, h, 18);
    g.fillStyle = palette.talismanPaper;
    g.fill();
    g.lineWidth = 2.4;
    g.strokeStyle = isMiss
      ? palette.danger
      : reveal.isCrit || reveal.yokaiDefeated
      ? palette.tertiary
      : palette.secondary;
    g.stroke();

    // Cabecera de revelación principal
    const headY = y + 12;
    const badgeSize = isNarrow ? 50 : 58;
    const badgeX = x + 14;

    drawRoundedRect(g, badgeX, headY, badgeSize, badgeSize, 14);
    g.fillStyle = isMiss ? palette.dangerSoft : palette.secondarySoft;
    g.fill();
    g.lineWidth = 1.8;
    g.strokeStyle = isMiss ? palette.danger : palette.secondary;
    g.stroke();

    g.textAlign = 'center';
    g.textBaseline = 'middle';
    if (isKanaMode) {
      g.fillStyle = isMiss ? palette.danger : palette.secondary;
      g.font = `700 ${isNarrow ? 28 : 34}px "Noto Serif JP", "Noto Sans JP", serif`;
      g.fillText(target.kana, badgeX + badgeSize / 2, headY + badgeSize / 2 + 2);
    } else {
      g.font = `${isNarrow ? 28 : 34}px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif`;
      g.fillText(target.emoji, badgeX + badgeSize / 2, headY + badgeSize / 2 + 2);
    }

    const colX = badgeX + badgeSize + 12;
    g.textAlign = 'left';

    // Etiqueta de impacto (Hit vs Miss/Timeout)
    g.fillStyle = isMiss ? palette.danger : reveal.isCrit ? palette.tertiary : palette.secondary;
    g.font = '700 10.5px "Plus Jakarta Sans", sans-serif';
    const impactLabel = isMiss
      ? reveal.kind === 'timeout'
        ? '⏰ ¡TIEMPO AGOTADO! · EL YOKAI TE ATACÓ (-1 ♥)'
        : reveal.curseApplied
        ? `💥 ¡FALLO! (-1 ♥ · Maldición -${reveal.cursePercent}%) · LA CORRECTA ERA:`
        : '💥 ¡FALLO! (-1 ♥ · Escudo evitó Maldición) · LA CORRECTA ERA:'
      : reveal.yokaiDefeated
      ? `✨ ¡EXORCISMO COMPLETADO! · +${reveal.gainedScore} pts`
      : reveal.isCrit
      ? `⚡ ¡SELLO CRÍTICO -${reveal.sealDamage}! · +${reveal.gainedScore} pts`
      : `💮 SELLO SELLADO (-${reveal.sealDamage}) · +${reveal.gainedScore} pts`;
    g.fillText(impactLabel, colX, headY + 11);

    // Kana (+ Kanji si existe) + Romaji destacados de la respuesta CORRECTA
    g.fillStyle = isMiss ? palette.secondary : palette.text;
    g.font = `700 ${isNarrow ? 17 : 21}px "Noto Sans JP", "Noto Serif JP", sans-serif`;
    const baseJp = target.kanji && !isKanaMode ? `${target.kanji} · ${target.kana}` : target.kana;
    const kanaText = isMiss ? `✓ ${baseJp}` : baseJp;
    g.fillText(kanaText, colX, headY + 33);
    const kanaW = g.measureText(kanaText).width;

    // Pill de Romaji
    const romajiText = target.romaji;
    g.font = `700 ${isNarrow ? 12 : 13}px "Plus Jakarta Sans", sans-serif`;
    const romajiW = g.measureText(romajiText).width + 16;
    const romajiX = colX + kanaW + 10;
    const romajiY = headY + 23;
    drawRoundedRect(g, romajiX, romajiY, romajiW, 20, 10);
    g.fillStyle = isMiss ? palette.secondarySoft : palette.primarySoft;
    g.fill();
    g.fillStyle = isMiss ? palette.secondary : palette.primary;
    g.textAlign = 'center';
    g.fillText(romajiText, romajiX + romajiW / 2, romajiY + 10.5);

    // Significado en español o equivalente
    g.textAlign = 'left';
    g.fillStyle = palette.textMuted;
    g.font = `600 ${isNarrow ? 12 : 13}px "Plus Jakarta Sans", sans-serif`;
    g.fillText(
      isKanaMode ? `Equivalente · ${target.meaning}` : `Significado: ${target.meaning}`,
      colX,
      headY + 52
    );
    g.restore();

    // Botón Continuar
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
      label: reveal.spiritDepleted
        ? 'Resultado ›'
        : reveal.yokaiDefeated
        ? 'Avanzar ›'
        : 'Siguiente ›',
      variant: 'primary',
      onClick: () => this.loop.skipRevealCinematic(),
    });

    // Subtítulo de la tabla de las 4 opciones reveladas
    const listTitleY = headY + badgeSize + 13;
    g.save();
    g.fillStyle = isMiss ? palette.danger : palette.textMuted;
    g.font = '700 10.5px "Plus Jakarta Sans", sans-serif';
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    g.fillText(
      isMiss
        ? 'COMPARACIÓN: ✕ TU ELECCIÓN (ROJO) vs ✓ RESPUESTA CORRECTA (VERDE):'
        : isKanaMode
        ? 'LECTURA EN ROMAJI Y EQUIVALENTE DE LAS 4 LETRAS:'
        : 'SIGNIFICADO DE LAS 4 OPCIONES DEL TALISMÁN:',
      x + 16,
      listTitleY
    );
    g.restore();

    // Cuadrícula 2x2 revelando las 4 opciones con clara distinción visual
    const gridTop = listTitleY + 12;
    const gridPad = 14;
    const gridGap = 8;
    const availW = w - gridPad * 2;
    const availH = y + h - gridTop - 16;
    const cellW = (availW - gridGap) / 2;
    const cellH = Math.max(46, Math.min(64, (availH - gridGap) / 2));
    const pulseHighlight = 0.5 + 0.5 * Math.sin(this.animTime * 9);

    reveal.options.forEach((opt, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const bx = x + gridPad + col * (cellW + gridGap);
      const by = gridTop + row * (cellH + gridGap);
      const isTarget = opt.id === target.id;
      const isChosenWrong = isMiss && opt.id === reveal.chosenOptionId && !isTarget;

      g.save();
      if (isMiss && !isTarget && !isChosenWrong) {
        g.globalAlpha = 0.62;
      }

      drawRoundedRect(g, bx, by, cellW, cellH, 12);
      if (isTarget) {
        g.fillStyle = palette.secondarySoft;
        g.fill();
        g.lineWidth = isMiss ? 2.4 + pulseHighlight * 1.2 : 2;
        g.strokeStyle = palette.secondary;
        g.stroke();
      } else if (isChosenWrong) {
        g.fillStyle = palette.dangerSoft;
        g.fill();
        g.lineWidth = 2.4;
        g.strokeStyle = palette.danger;
        g.stroke();
      } else {
        g.fillStyle = palette.surface;
        g.fill();
        g.lineWidth = 1.1;
        g.strokeStyle = palette.outline;
        g.stroke();
      }

      // Línea 1: Emoji/Kana + Etiqueta clara (✓ ERA ESTA / ✕ Tu error)
      g.textAlign = 'left';
      g.textBaseline = 'middle';
      g.fillStyle = isTarget ? palette.secondary : isChosenWrong ? palette.danger : palette.text;
      g.font = `700 ${isNarrow ? 13.5 : 15.5}px "Noto Sans JP", "Plus Jakarta Sans", sans-serif`;
      g.fillText(
        isKanaMode ? `${opt.kana}  (${opt.romaji})` : `${opt.emoji} ${opt.kana}`,
        bx + 10,
        by + cellH * 0.34
      );

      if (isTarget) {
        g.textAlign = 'right';
        g.fillStyle = palette.secondary;
        g.font = '800 11px "Plus Jakarta Sans", sans-serif';
        g.fillText(isMiss ? '✓ ERA ESTA' : '✓ Correcta', bx + cellW - 10, by + cellH * 0.34);
      } else if (isChosenWrong) {
        g.textAlign = 'right';
        g.fillStyle = palette.danger;
        g.font = '800 11px "Plus Jakarta Sans", sans-serif';
        g.fillText('✕ Elegiste esta', bx + cellW - 10, by + cellH * 0.34);
      }

      // Línea 2: Romaji + Significado en español
      g.textAlign = 'left';
      g.fillStyle = isTarget || isChosenWrong ? palette.text : palette.textMuted;
      g.font = `${isTarget || isChosenWrong ? 600 : 500} ${isNarrow ? 11 : 12}px "Plus Jakarta Sans", sans-serif`;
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
    g.fillStyle = isMiss ? palette.danger : reveal.isCrit ? palette.tertiary : palette.secondary;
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
      `Templo ${state.templeNumber} · Espíritu: ${state.spirit}/${state.maxSpirit} · Siguiente sala: ${state.yokaiIndex + 2}/${state.currentTemple.yokais.length}`,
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
  // 4. PANTALLAS GAME_OVER (CON RECOPILACIÓN DE PREMIOS/LOGROS) Y VICTORY
  // =========================================================================
  private renderEndScreen(
    g: CanvasRenderingContext2D,
    palette: ThemePalette,
    state: RuntimeGameState,
    victory: boolean
  ): void {
    const cx = this.width / 2;
    const isNarrow = this.width < 520;

    if (!victory) {
      // --- GAME OVER: Resumen + Recopilación de Premios/Logros ganados + Puntos para Tienda ---
      const shop = this.loop.save.getShop();
      const cardW = Math.min(540, this.width - 24);
      const cardX = cx - cardW / 2;
      const cardY = 16;
      const cardH = isNarrow ? 430 : 416;

      g.save();
      drawRoundedRect(g, cardX, cardY, cardW, cardH, 20);
      g.fillStyle = palette.surface;
      g.fill();
      g.lineWidth = 2;
      g.strokeStyle = palette.primary;
      g.stroke();

      // Cabecera compacta de derrota
      const hankoX = cardX + 16;
      const hankoY = cardY + 14;
      drawRoundedRect(g, hankoX, hankoY, 44, 44, 12);
      g.fillStyle = palette.dangerSoft;
      g.fill();
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillStyle = palette.danger;
      g.font = '700 22px "Noto Serif JP", serif';
      g.fillText('破', hankoX + 22, hankoY + 23);

      g.textAlign = 'left';
      g.fillStyle = palette.text;
      g.font = `700 ${isNarrow ? 18 : 21}px "Noto Serif JP", "Plus Jakarta Sans", serif`;
      g.fillText('Fin de la Ronda · Espíritu Agotado', hankoX + 56, hankoY + 15);

      g.fillStyle = palette.textMuted;
      g.font = `500 ${isNarrow ? 10.5 : 11.5}px "Plus Jakarta Sans", sans-serif`;
      g.fillText(
        `Templo ${state.templeNumber} · ${state.sealsClearedInRun} sellos · Mejor racha x${state.bestRunStreak} · Total: ${state.score} pts`,
        hankoX + 56,
        hankoY + 35
      );

      // Panel central: Premios y Logros ganados en esta ronda
      const boxX = cardX + 14;
      const boxY = cardY + 70;
      const boxW = cardW - 28;
      const boxH = cardH - 138;
      drawRoundedRect(g, boxX, boxY, boxW, boxH, 15);
      g.fillStyle = palette.talismanPaper;
      g.fill();
      g.lineWidth = 1.6;
      g.strokeStyle = palette.talismanBorder;
      g.stroke();

      g.textAlign = 'left';
      g.fillStyle = palette.tertiary;
      g.font = '800 10.5px "Plus Jakarta Sans", sans-serif';
      g.fillText('🏅 PREMIOS Y LOGROS RECOPILADOS EN ESTA RONDA', boxX + 12, boxY + 18);

      g.textAlign = 'right';
      g.fillStyle = palette.secondary;
      g.font = '800 11.5px "Plus Jakarta Sans", sans-serif';
      g.fillText(`+${state.runBonusPointsAwarded} pts extra`, boxX + boxW - 12, boxY + 18);

      const rewards = state.runEarnedRewards;
      if (rewards.length === 0) {
        g.textAlign = 'center';
        g.fillStyle = palette.textMuted;
        g.font = '500 12px "Plus Jakarta Sans", sans-serif';
        g.fillText('Aún no ganaste premios en esta ronda.', boxX + boxW / 2, boxY + boxH * 0.48);
        g.font = '500 11px "Plus Jakarta Sans", sans-serif';
        g.fillText(
          '¡Completa sellos, rachas y desafíos para sumar puntos en la Tienda!',
          boxX + boxW / 2,
          boxY + boxH * 0.62
        );
      } else {
        const listTop = boxY + 34;
        const maxRows = Math.min(6, rewards.length);
        const rowH = Math.min(38, Math.floor((boxH - 44) / Math.max(1, maxRows)));

        rewards.slice(0, maxRows).forEach((item, idx) => {
          const ry = listTop + idx * rowH;
          drawRoundedRect(g, boxX + 10, ry, boxW - 20, rowH - 5, 9);
          g.fillStyle = palette.surface;
          g.fill();
          g.lineWidth = 1;
          g.strokeStyle =
            item.kind === 'trophy'
              ? palette.tertiary
              : item.kind === 'challenge'
              ? palette.secondary
              : palette.outline;
          g.stroke();

          const midY = ry + (rowH - 5) / 2;
          g.textAlign = 'left';
          g.textBaseline = 'middle';
          g.font = '15px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';
          g.fillText(item.icon, boxX + 18, midY + 1);

          g.fillStyle = palette.text;
          g.font = `700 ${isNarrow ? 11 : 12}px "Plus Jakarta Sans", sans-serif`;
          const kindLabel =
            item.kind === 'trophy'
              ? 'Trofeo'
              : item.kind === 'challenge'
              ? 'Desafío'
              : 'Ofrenda';
          g.fillText(`${item.name}  ·  ${kindLabel}`, boxX + 42, midY);

          g.textAlign = 'right';
          g.fillStyle = palette.secondary;
          g.font = '800 11.5px "Plus Jakarta Sans", sans-serif';
          g.fillText(`+${item.bonusPoints} pts`, boxX + boxW - 18, midY);
        });

        if (rewards.length > maxRows) {
          g.textAlign = 'center';
          g.fillStyle = palette.textMuted;
          g.font = '600 10px "Plus Jakarta Sans", sans-serif';
          g.fillText(`+ ${rewards.length - maxRows} premio(s) adicional(es) sumados`, boxX + boxW / 2, boxY + boxH - 8);
        }
      }

      // Franja del monedero para la Tienda de Bonificaciones
      const walletY = boxY + boxH + 10;
      const walletH = 44;
      drawRoundedRect(g, boxX, walletY, boxW, walletH, 12);
      g.fillStyle = palette.secondarySoft;
      g.fill();
      g.lineWidth = 1.4;
      g.strokeStyle = palette.secondary;
      g.stroke();

      g.textAlign = 'left';
      g.textBaseline = 'middle';
      g.fillStyle = palette.secondary;
      g.font = `800 ${isNarrow ? 11 : 12.5}px "Plus Jakarta Sans", sans-serif`;
      g.fillText(
        `🏮 Puntos ganados para Tienda: +${state.runBonusPointsAwarded} pts`,
        boxX + 12,
        walletY + 15
      );

      g.fillStyle = palette.text;
      g.font = `600 ${isNarrow ? 10.5 : 11.5}px "Plus Jakarta Sans", sans-serif`;
      g.fillText(
        `Saldo total disponible: ${shop.bonusPoints} pts · Úsalos antes de empezar tu próxima partida`,
        boxX + 12,
        walletY + 32
      );
      g.restore();

      // Botones de acción en GAME_OVER
      const btnW = cardW;
      const btnX = cardX;
      const btnY = cardY + cardH + 12;
      const halfW = (btnW - 10) / 2;

      if (state.canSignRecordFromEnd && state.pendingRecord) {
        this.drawInteractiveButton(g, palette, {
          id: 'end-sign-record',
          x: btnX,
          y: btnY,
          w: halfW,
          h: 48,
          label: `🏆 Firmar Récord (#${state.pendingRecord.projectedRank})`,
          sublabel: 'Elige 3 Kanjis',
          variant: 'primary',
          onClick: () => this.loop.openPendingRecordEntry(),
        });

        this.drawInteractiveButton(g, palette, {
          id: 'end-shop',
          x: btnX + halfW + 10,
          y: btnY,
          w: halfW,
          h: 48,
          label: `🏮 Tienda (${shop.bonusPoints} pts)`,
          sublabel: 'Comprar bonificaciones',
          variant: 'secondary',
          onClick: () => this.loop.openShop(),
        });
      } else {
        this.drawInteractiveButton(g, palette, {
          id: 'end-shop',
          x: btnX,
          y: btnY,
          w: halfW,
          h: 48,
          label: `🏮 Tienda (${shop.bonusPoints} pts)`,
          sublabel: 'Bonificaciones pre-partida',
          variant: 'primary',
          onClick: () => this.loop.openShop(),
        });

        this.drawInteractiveButton(g, palette, {
          id: 'end-restart',
          x: btnX + halfW + 10,
          y: btnY,
          w: halfW,
          h: 48,
          label: '↺ Reintentar',
          sublabel: 'Desde Templo I (Enter)',
          variant: 'secondary',
          onClick: () => this.loop.startNewRun(),
        });
      }

      const row2Y = btnY + 56;
      if (state.canSignRecordFromEnd && state.pendingRecord) {
        this.drawInteractiveButton(g, palette, {
          id: 'end-restart',
          x: btnX,
          y: row2Y,
          w: halfW,
          h: 38,
          label: '↺ Reintentar ahora',
          variant: 'secondary',
          onClick: () => this.loop.startNewRun(),
        });
      } else {
        this.drawInteractiveButton(g, palette, {
          id: 'end-ranking',
          x: btnX,
          y: row2Y,
          w: halfW,
          h: 38,
          label: '🏆 Ver Ranking',
          variant: 'secondary',
          onClick: () => this.loop.openRanking(),
        });
      }

      this.drawInteractiveButton(g, palette, {
        id: 'end-menu',
        x: btnX + halfW + 10,
        y: row2Y,
        w: halfW,
        h: 38,
        label: '← Menú principal',
        variant: 'ghost',
        onClick: () => this.loop.returnToMenu(),
      });
      return;
    }

    // --- VICTORY (Purificación de Templo) ---
    const cardW = Math.min(480, this.width - 28);
    const cardX = cx - cardW / 2;
    const cardY = 28;
    const cardH = 326;
    const nextTemple = getTempleForNumber(state.templeNumber + 1);

    g.save();
    drawRoundedRect(g, cardX, cardY, cardW, cardH, 22);
    g.fillStyle = palette.surface;
    g.fill();
    g.lineWidth = 2;
    g.strokeStyle = palette.secondary;
    g.stroke();

    // Sello superior
    drawRoundedRect(g, cx - 26, cardY + 18, 52, 52, 14);
    g.fillStyle = palette.secondarySoft;
    g.fill();
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = palette.secondary;
    g.font = '700 26px "Noto Serif JP", serif';
    g.fillText('勝', cx, cardY + 45);

    g.fillStyle = palette.text;
    g.font = `700 ${isNarrow ? 20 : 23}px "Noto Serif JP", "Plus Jakarta Sans", serif`;
    g.fillText(`¡${state.currentTemple.name} Purificado!`, cx, cardY + 92);

    g.fillStyle = palette.textMuted;
    g.font = '400 12px "Plus Jakarta Sans", sans-serif';
    g.fillText(
      `Exorcizaste al jefe del Templo ${state.templeNumber}. ¿Listo para un desafío mayor?`,
      cx,
      cardY + 116
    );

    const rows: [string, string][] = [
      [
        'Templo · Modo',
        `Templo ${state.templeNumber} · ${
          state.mode === 'kana'
            ? 'Letras Kana'
            : state.mode === 'panels_words'
            ? 'Paneles Palabras'
            : state.mode === 'panels_kana'
            ? 'Paneles Letras'
            : 'Palabras'
        }`,
      ],
      ['Puntuación acumulada', `${state.score} pts`],
      ['Sellos · Premios acumulados', `${state.sealsClearedInRun} sellos · ${state.runEarnedRewards.length} premio(s)`],
      ['Espíritu · Reliquias', `${state.spirit}/${state.maxSpirit} ♥ · ${state.activeUpgradeIds.length} reliquias`],
    ];
    rows.forEach(([label, val], i) => {
      const y = cardY + 146 + i * 23;
      g.textAlign = 'left';
      g.fillStyle = palette.textMuted;
      g.font = '500 12px "Plus Jakarta Sans", sans-serif';
      g.fillText(label, cardX + 20, y);
      g.textAlign = 'right';
      g.fillStyle = palette.text;
      g.font = '700 12.5px "Plus Jakarta Sans", sans-serif';
      g.fillText(val, cardX + cardW - 20, y);
    });

    // Vista previa del siguiente templo en VICTORY
    const preY = cardY + 244;
    drawRoundedRect(g, cardX + 16, preY, cardW - 32, 68, 14);
    g.fillStyle = palette.tertiarySoft;
    g.fill();
    g.lineWidth = 1.2;
    g.strokeStyle = palette.tertiary;
    g.stroke();

    g.textAlign = 'left';
    g.fillStyle = palette.tertiary;
    g.font = '700 11.5px "Plus Jakarta Sans", sans-serif';
    g.fillText(`SIGUIENTE DESAFÍO · ${nextTemple.mechanicBadge}`, cardX + 28, preY + 18);

    g.fillStyle = palette.text;
    g.font = '700 13.5px "Noto Serif JP", "Plus Jakarta Sans", sans-serif';
    g.fillText(`${nextTemple.name} (${nextTemple.jpName})`, cardX + 28, preY + 37);

    g.fillStyle = palette.textMuted;
    g.font = '500 11px "Plus Jakarta Sans", sans-serif';
    g.fillText(nextTemple.mechanicDescription, cardX + 28, preY + 55);
    g.restore();

    const btnW = Math.min(390, this.width - 36);
    const btnX = cx - btnW / 2;
    const btnY = cardY + cardH + 16;

    const heal = GAME_CONFIG.TEMPLE_CLEAR_SPIRIT_HEAL + state.modifiers.templeClearHealBonus;
    const refill = GAME_CONFIG.TEMPLE_CLEAR_POWER_REFILL + state.modifiers.templeClearPowerBonus;
    this.drawInteractiveButton(g, palette, {
      id: 'end-continue-temple',
      x: btnX,
      y: btnY,
      w: btnW,
      h: 58,
      label: `⛩️ Continuar al Templo ${nextTemple.number}`,
      sublabel: `+${heal} Espíritu, +${refill} a poderes · Conservas reliquias`,
      badge: 'ENTER',
      variant: 'primary',
      onClick: () => this.loop.continueNextTemple(),
    });

    const qual = this.loop.save.evaluateRankingQualification(state.score);
    this.drawInteractiveButton(g, palette, {
      id: 'end-menu',
      x: btnX,
      y: btnY + 70,
      w: btnW,
      h: 46,
      label: qual.qualifies ? '🏆 Registrar récord (3 Kanjis) y cobrar premios' : 'Cobrar premios y volver al menú',
      variant: 'secondary',
      onClick: () => this.loop.finishVictoryRun(),
    });
  }

  // =========================================================================
  // 5. PANTALLA REGISTRO DE RÉCORD · COMBINACIÓN DE 3 KANJIS CON IMAGEN
  // =========================================================================
  private renderRecordEntry(
    g: CanvasRenderingContext2D,
    palette: ThemePalette,
    state: RuntimeGameState
  ): void {
    const rec = state.pendingRecord;
    if (!rec) return;

    const cx = this.width / 2;
    const isNarrow = this.width < 520;
    const panelW = Math.min(580, this.width - 24);
    const panelX = cx - panelW / 2;

    // Cabecera de récord roto
    g.save();
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = rec.isTopRecord ? palette.tertiary : palette.primary;
    g.font = '700 12px "Plus Jakarta Sans", sans-serif';
    g.fillText(
      rec.isTopRecord
        ? `👑 ¡NUEVO RÉCORD ABSOLUTO #1! · ${rec.score} PTS`
        : `🏆 ¡ENTRASTE AL TOP 10 (PUESTO #${rec.projectedRank})! · ${rec.score} PTS`,
      cx,
      28
    );

    g.fillStyle = palette.text;
    g.font = `700 ${isNarrow ? 18 : 22}px "Noto Serif JP", "Plus Jakarta Sans", serif`;
    g.fillText('Elige 3 Kanjis para firmar tu récord', cx, 54);

    g.fillStyle = palette.textMuted;
    g.font = '500 11.5px "Plus Jakarta Sans", sans-serif';
    g.fillText(
      `Templo ${rec.templeReached} · ${
        rec.mode === 'kana'
          ? 'Modo Letras'
          : rec.mode === 'panels_words'
          ? 'Paneles Palabras'
          : rec.mode === 'panels_kana'
          ? 'Paneles Letras'
          : 'Modo Palabras'
      } · Racha x${rec.bestStreak}`,
      cx,
      76
    );
    g.restore();

    // 3 Ranuras de Sello Hanko (muestra Kanji + Imagen + Significado)
    const slotW = isNarrow ? 94 : 114;
    const slotH = 74;
    const slotGap = 12;
    const slotsTotalW = slotW * 3 + slotGap * 2;
    const slotStartX = cx - slotsTotalW / 2;
    const slotY = 92;

    for (let i = 0; i < GAME_CONFIG.RANKING_KANJI_SLOTS; i++) {
      const sx = slotStartX + i * (slotW + slotGap);
      const picked = rec.selectedKanjis[i];
      const isNext = i === rec.selectedKanjis.length;
      const slotId = `record-slot-${i}`;
      const hovered = Boolean(picked && this.hoveredId === slotId);

      if (picked) {
        this.hitBoxes.push({
          id: slotId,
          x: sx,
          y: slotY,
          w: slotW,
          h: slotH,
          onClick: () => this.loop.removeRecordKanji(i),
        });
      }

      g.save();
      drawRoundedRect(g, sx, slotY, slotW, slotH, 14);
      g.fillStyle = picked ? palette.primarySoft : palette.surface;
      g.fill();
      g.lineWidth = isNext || hovered ? 2.2 : 1.4;
      g.strokeStyle = picked || isNext ? palette.primary : palette.outline;
      if (!picked) g.setLineDash([5, 4]);
      g.stroke();
      g.setLineDash([]);

      g.textAlign = 'center';
      g.textBaseline = 'middle';
      if (picked) {
        g.font = '18px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';
        g.fillText(picked.emoji, sx + slotW * 0.28, slotY + 28);

        g.fillStyle = palette.primary;
        g.font = '700 28px "Noto Serif JP", serif';
        g.fillText(picked.kanji, sx + slotW * 0.68, slotY + 30);

        g.fillStyle = palette.textMuted;
        g.font = '600 10.5px "Plus Jakarta Sans", sans-serif';
        g.fillText(hovered ? '✕ Quitar' : picked.meaning, sx + slotW / 2, slotY + 58);
      } else {
        g.fillStyle = palette.textMuted;
        g.font = '700 12px "Plus Jakarta Sans", sans-serif';
        g.fillText(`Sello ${i + 1}`, sx + slotW / 2, slotY + 30);
        g.font = '500 10.5px "Plus Jakarta Sans", sans-serif';
        g.fillText(isNext ? 'Elige abajo' : 'Vacío', sx + slotW / 2, slotY + 50);
      }
      g.restore();
    }

    // Cuadrícula 4x4 de los 16 Kanjis seleccionables CON SU IMAGEN (emoji) + Kanji + Significado
    const gridY = slotY + slotH + 14;
    const gridGap = 8;
    const cols = 4;
    const rows = 4;
    const cellW = (panelW - gridGap * (cols - 1)) / cols;
    const availH = this.height - gridY - 76;
    const cellH = Math.max(54, Math.min(72, (availH - gridGap * (rows - 1)) / rows));
    const slotsFull = rec.selectedKanjis.length >= GAME_CONFIG.RANKING_KANJI_SLOTS;

    KANJI_BADGES.forEach((badge, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const bx = panelX + col * (cellW + gridGap);
      const by = gridY + row * (cellH + gridGap);
      const boxId = `kanji-pick-${badge.kanji}`;
      const hovered = !slotsFull && this.hoveredId === boxId;

      if (!slotsFull) {
        this.hitBoxes.push({
          id: boxId,
          x: bx,
          y: by,
          w: cellW,
          h: cellH,
          onClick: () => this.loop.pickRecordKanji(badge),
        });
      }

      g.save();
      if (slotsFull) g.globalAlpha = 0.55;
      drawRoundedRect(g, bx, by, cellW, cellH, 12);
      g.fillStyle = hovered ? palette.primarySoft : palette.surface;
      g.fill();
      g.lineWidth = hovered ? 2 : 1.1;
      g.strokeStyle = hovered ? palette.primary : palette.outline;
      g.stroke();

      // Imagen (emoji) + Kanji grande arriba, significado abajo
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.font = `${isNarrow ? 16 : 20}px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif`;
      g.fillText(badge.emoji, bx + cellW * 0.3, by + cellH * 0.38);

      g.fillStyle = hovered ? palette.primary : palette.text;
      g.font = `700 ${isNarrow ? 20 : 24}px "Noto Serif JP", serif`;
      g.fillText(badge.kanji, bx + cellW * 0.68, by + cellH * 0.4);

      g.fillStyle = palette.textMuted;
      g.font = `600 ${isNarrow ? 9.5 : 11}px "Plus Jakarta Sans", sans-serif`;
      g.fillText(badge.meaning, bx + cellW / 2, by + cellH * 0.78);
      g.restore();
    });

    // Barra inferior de acciones (Borrar, Azar, Registrar, Omitir)
    const actionsY = gridY + rows * cellH + (rows - 1) * gridGap + 12;
    const actionH = 44;
    const ready = rec.selectedKanjis.length === GAME_CONFIG.RANKING_KANJI_SLOTS;

    const delW = isNarrow ? 70 : 94;
    const randW = isNarrow ? 70 : 94;
    const skipW = isNarrow ? 64 : 84;
    const gap = 8;
    const confirmW = panelW - delW - randW - skipW - gap * 3;

    this.drawInteractiveButton(g, palette, {
      id: 'record-del',
      x: panelX,
      y: actionsY,
      w: delW,
      h: actionH,
      label: '⌫ Borrar',
      variant: 'secondary',
      onClick: () => this.loop.removeRecordKanji(),
    });

    this.drawInteractiveButton(g, palette, {
      id: 'record-rand',
      x: panelX + delW + gap,
      y: actionsY,
      w: randW,
      h: actionH,
      label: '🎲 Azar',
      variant: 'secondary',
      onClick: () => this.loop.randomizeRecordKanjis(),
    });

    if (ready) {
      this.drawInteractiveButton(g, palette, {
        id: 'record-confirm',
        x: panelX + delW + randW + gap * 2,
        y: actionsY,
        w: confirmW,
        h: actionH,
        label: isNarrow ? '📕 Registrar' : '📕 Registrar en Ranking',
        variant: 'primary',
        onClick: () => this.loop.confirmRecordEntry(),
      });
    } else {
      g.save();
      g.globalAlpha = 0.45;
      drawRoundedRect(g, panelX + delW + randW + gap * 2, actionsY, confirmW, actionH, 14);
      g.fillStyle = palette.surfaceLow;
      g.fill();
      g.strokeStyle = palette.outline;
      g.lineWidth = 1;
      g.stroke();
      g.fillStyle = palette.textMuted;
      g.font = '600 12.5px "Plus Jakarta Sans", sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(
        `Elige ${GAME_CONFIG.RANKING_KANJI_SLOTS - rec.selectedKanjis.length} kanji(s) más`,
        panelX + delW + randW + gap * 2 + confirmW / 2,
        actionsY + actionH / 2
      );
      g.restore();
    }

    this.drawInteractiveButton(g, palette, {
      id: 'record-skip',
      x: panelX + panelW - skipW,
      y: actionsY,
      w: skipW,
      h: actionH,
      label: 'Omitir',
      variant: 'ghost',
      onClick: () => this.loop.skipRecordEntry(),
    });
  }

  // =========================================================================
  // 6. PANTALLA RANKING DE PUNTUACIONES (SALÓN DE SELLOS · TOP 10)
  // =========================================================================
  private renderRanking(
    g: CanvasRenderingContext2D,
    palette: ThemePalette,
    state: RuntimeGameState
  ): void {
    const cx = this.width / 2;
    const isNarrow = this.width < 520;
    const panelW = Math.min(580, this.width - 24);
    const panelX = cx - panelW / 2;
    const ranking = this.loop.save.getRanking();

    // Cabecera
    g.save();
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = palette.tertiary;
    g.font = '700 11.5px "Plus Jakarta Sans", sans-serif';
    g.fillText('御朱印ランキング · SALÓN DE SELLOS DEL TEMPLO', cx, 32);

    g.fillStyle = palette.text;
    g.font = `700 ${isNarrow ? 21 : 25}px "Noto Serif JP", "Plus Jakarta Sans", serif`;
    g.fillText('🏆 Ranking de Puntuaciones', cx, 60);
    g.restore();

    // Contenedor de la tabla Top 10
    const tableY = 86;
    const tableH = this.height - tableY - 76;
    g.save();
    drawRoundedRect(g, panelX, tableY, panelW, tableH, 18);
    g.fillStyle = palette.surface;
    g.fill();
    g.lineWidth = 1.4;
    g.strokeStyle = palette.outline;
    g.stroke();

    if (ranking.length === 0) {
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillStyle = palette.textMuted;
      g.font = '600 14px "Plus Jakarta Sans", sans-serif';
      g.fillText('Aún no hay récords sellados en el templo.', cx, tableY + tableH / 2 - 12);
      g.font = '400 12.5px "Plus Jakarta Sans", sans-serif';
      g.fillText('Juega una partida y firma tu puntuación con 3 Kanjis.', cx, tableY + tableH / 2 + 14);
    } else {
      const padY = 12;
      const rowGap = 6;
      const maxRows = Math.min(ranking.length, GAME_CONFIG.RANKING_MAX_ENTRIES);
      const rowH = Math.min(40, (tableH - padY * 2 - rowGap * (GAME_CONFIG.RANKING_MAX_ENTRIES - 1)) / GAME_CONFIG.RANKING_MAX_ENTRIES);

      for (let i = 0; i < maxRows; i++) {
        const entry = ranking[i];
        const ry = tableY + padY + i * (rowH + rowGap);
        const isJustAdded = entry.id === state.lastRegisteredRankingId;

        drawRoundedRect(g, panelX + 12, ry, panelW - 24, rowH, 10);
        g.fillStyle = isJustAdded
          ? palette.secondarySoft
          : i === 0
          ? palette.tertiarySoft
          : palette.surfaceLow;
        g.fill();
        if (isJustAdded || i === 0) {
          g.lineWidth = 1.5;
          g.strokeStyle = isJustAdded ? palette.secondary : palette.tertiary;
          g.stroke();
        }

        const midY = ry + rowH / 2;
        g.textBaseline = 'middle';

        // Puesto / Medalla
        g.textAlign = 'left';
        g.fillStyle = i === 0 ? palette.tertiary : palette.text;
        g.font = '700 13px "Plus Jakarta Sans", sans-serif';
        const rankBadge = i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : `#${i + 1}`;
        g.fillText(rankBadge, panelX + 22, midY);

        // Sello de 3 Kanjis + sus 3 imágenes
        g.fillStyle = palette.primary;
        g.font = `700 ${isNarrow ? 15 : 17}px "Noto Serif JP", serif`;
        g.fillText(entry.kanjiCode.join(''), panelX + 58, midY + 0.5);

        g.font = `${isNarrow ? 12 : 14}px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif`;
        g.fillText(entry.kanjiEmojis.join(''), panelX + (isNarrow ? 114 : 126), midY + 1);

        // Metadatos (Templo, Modo, Racha)
        if (!isNarrow) {
          g.fillStyle = palette.textMuted;
          g.font = '500 11.5px "Plus Jakarta Sans", sans-serif';
          const modeLabel =
            entry.mode === 'kana'
              ? 'Letras'
              : entry.mode === 'panels_words'
              ? 'Pan. Pal.'
              : entry.mode === 'panels_kana'
              ? 'Pan. Let.'
              : 'Palabras';
          g.fillText(
            `Templo ${entry.templeReached} · ${modeLabel} · x${entry.bestStreak}`,
            panelX + 206,
            midY
          );
        }

        // Puntuación a la derecha
        g.textAlign = 'right';
        g.fillStyle = palette.text;
        g.font = `700 ${isNarrow ? 13 : 14.5}px "Plus Jakarta Sans", sans-serif`;
        g.fillText(`${entry.score} pts`, panelX + panelW - 22, midY);
      }
    }
    g.restore();

    // Botones inferiores
    const btnY = this.height - 58;
    const halfW = (panelW - 12) / 2;

    this.drawInteractiveButton(g, palette, {
      id: 'ranking-back',
      x: panelX,
      y: btnY,
      w: halfW,
      h: 44,
      label: '← Volver al menú',
      variant: 'secondary',
      onClick: () => this.loop.returnToMenu(),
    });

    this.drawInteractiveButton(g, palette, {
      id: 'ranking-play',
      x: panelX + halfW + 12,
      y: btnY,
      w: halfW,
      h: 44,
      label: '⛩️ Nueva expedición',
      variant: 'primary',
      onClick: () => this.loop.startNewRun(),
    });
  }

  // =========================================================================
  // 7. SALÓN DE TROFEOS Y DESAFÍOS (TROPHIES)
  // =========================================================================
  private renderTrophies(
    g: CanvasRenderingContext2D,
    palette: ThemePalette,
    state: RuntimeGameState
  ): void {
    const cx = this.width / 2;
    const isNarrow = this.width < 560;
    const panelW = Math.min(680, this.width - 24);
    const panelX = cx - panelW / 2;

    const achData = this.loop.save.getAchievements();
    const unlockedSet = new Set(achData.unlockedTrophyIds);
    const doneChallengeSet = new Set(achData.completedChallengeIds);

    // Cabecera
    g.save();
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = palette.tertiary;
    g.font = '700 11px "Plus Jakarta Sans", sans-serif';
    g.fillText('勲章と試練 · PROGRESO GUARDADO EN USER-PROGRESS.JSON', cx, 26);

    g.fillStyle = palette.text;
    g.font = `700 ${isNarrow ? 20 : 24}px "Noto Serif JP", "Plus Jakarta Sans", serif`;
    g.fillText('🎖️ Trofeos y Desafíos', cx, 52);
    g.restore();

    // Pestañas: Trofeos vs Desafíos
    const tabY = 74;
    const tabH = 36;
    const tabGap = 10;
    const tabW = Math.min(220, (panelW - tabGap) / 2);
    const tabStartX = cx - tabW - tabGap / 2;

    this.drawInteractiveButton(g, palette, {
      id: 'tab-trophies',
      x: tabStartX,
      y: tabY,
      w: tabW,
      h: tabH,
      label: `🏆 Trofeos (${unlockedSet.size}/${ACHIEVEMENTS.length})`,
      variant: state.trophiesTab === 'trophies' ? 'primary' : 'secondary',
      onClick: () => this.loop.setTrophiesTab('trophies'),
    });

    this.drawInteractiveButton(g, palette, {
      id: 'tab-challenges',
      x: tabStartX + tabW + tabGap,
      y: tabY,
      w: tabW,
      h: tabH,
      label: `🎯 Desafíos (${doneChallengeSet.size}/${ACTIVE_CHALLENGES.length})`,
      variant: state.trophiesTab === 'challenges' ? 'primary' : 'secondary',
      onClick: () => this.loop.setTrophiesTab('challenges'),
    });

    const contentY = tabY + tabH + 12;
    const contentH = this.height - contentY - 66;

    if (state.trophiesTab === 'trophies') {
      const cols = isNarrow ? 2 : 3;
      const rows = Math.ceil(ACHIEVEMENTS.length / cols);
      const gap = 8;
      const cellW = (panelW - gap * (cols - 1)) / cols;
      const cellH = Math.max(66, (contentH - gap * (rows - 1)) / rows);

      const tierMeta: Record<string, { label: string; color: string }> = {
        bronze: { label: '🥉 Bronce', color: '#B87333' },
        silver: { label: '🥈 Plata', color: '#8A95A5' },
        gold: { label: '🥇 Oro', color: palette.tertiary },
        mythic: { label: '👑 Mítico', color: palette.primary },
      };

      ACHIEVEMENTS.forEach((ach, idx) => {
        const col = idx % cols;
        const row = Math.floor(idx / cols);
        const bx = panelX + col * (cellW + gap);
        const by = contentY + row * (cellH + gap);
        const unlocked = unlockedSet.has(ach.id);
        const tInfo = tierMeta[ach.tier] || tierMeta.bronze;

        g.save();
        drawRoundedRect(g, bx, by, cellW, cellH, 12);
        g.fillStyle = unlocked ? palette.surface : palette.surfaceLow;
        g.fill();
        g.lineWidth = unlocked ? 1.8 : 1;
        g.strokeStyle = unlocked ? tInfo.color : palette.outline;
        g.stroke();

        if (!unlocked) g.globalAlpha = 0.62;

        // Icono + Nombre + Tier
        g.textAlign = 'left';
        g.textBaseline = 'middle';
        g.font = `${isNarrow ? 18 : 20}px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif`;
        g.fillText(unlocked ? ach.icon : '🔒', bx + 10, by + 22);

        g.fillStyle = palette.text;
        g.font = `700 ${isNarrow ? 11 : 12}px "Plus Jakarta Sans", sans-serif`;
        g.fillText(ach.name, bx + 36, by + 16);

        g.fillStyle = unlocked ? tInfo.color : palette.textMuted;
        g.font = '700 9.5px "Plus Jakarta Sans", sans-serif';
        const statusStr = unlocked
          ? `${tInfo.label} · ✓`
          : ach.counterKey && ach.progressTarget
          ? `${tInfo.label} · ${Math.min(ach.progressTarget, achData.counters[ach.counterKey] || 0)}/${ach.progressTarget}`
          : `${tInfo.label} · +${ach.xpReward} XP`;
        g.fillText(statusStr, bx + 36, by + 31);

        // Descripción compacta
        g.fillStyle = palette.textMuted;
        g.font = `500 ${isNarrow ? 9.5 : 10.5}px "Plus Jakarta Sans", sans-serif`;
        const lines = wrapText(g, ach.description, cellW - 20);
        lines.slice(0, 2).forEach((ln, li) => {
          g.fillText(ln, bx + 10, by + 48 + li * 13);
        });
        g.restore();
      });
    } else {
      // Pestaña Desafíos (6 desafíos con recompensa inmediata en combate)
      const cols = isNarrow ? 1 : 2;
      const rows = Math.ceil(ACTIVE_CHALLENGES.length / cols);
      const gap = 10;
      const cellW = (panelW - gap * (cols - 1)) / cols;
      const cellH = Math.max(64, (contentH - gap * (rows - 1)) / rows);

      ACTIVE_CHALLENGES.forEach((ch, idx) => {
        const col = idx % cols;
        const row = Math.floor(idx / cols);
        const bx = panelX + col * (cellW + gap);
        const by = contentY + row * (cellH + gap);
        const completedEver = doneChallengeSet.has(ch.id);

        g.save();
        drawRoundedRect(g, bx, by, cellW, cellH, 14);
        g.fillStyle = completedEver ? palette.secondarySoft : palette.surface;
        g.fill();
        g.lineWidth = completedEver ? 1.8 : 1.1;
        g.strokeStyle = completedEver ? palette.secondary : palette.outline;
        g.stroke();

        g.textAlign = 'left';
        g.textBaseline = 'middle';
        g.font = '24px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';
        g.fillText(ch.icon, bx + 14, by + cellH * 0.42);

        g.fillStyle = completedEver ? palette.secondary : palette.text;
        g.font = '700 13.5px "Plus Jakarta Sans", sans-serif';
        g.fillText(ch.name, bx + 48, by + 22);

        if (completedEver) {
          g.textAlign = 'right';
          g.fillStyle = palette.secondary;
          g.font = '700 11px "Plus Jakarta Sans", sans-serif';
          g.fillText('✓ Superado', bx + cellW - 14, by + 22);
        }

        g.textAlign = 'left';
        g.fillStyle = palette.textMuted;
        g.font = '500 11.5px "Plus Jakarta Sans", sans-serif';
        g.fillText(ch.description, bx + 48, by + 44);

        g.fillStyle = palette.tertiary;
        g.font = '700 11px "Plus Jakarta Sans", sans-serif';
        g.fillText(`Recompensa en partida: ${ch.rewardLabel}`, bx + 48, by + 64);
        g.restore();
      });
    }

    // Botones inferiores
    const btnY = this.height - 54;
    const halfW = (panelW - 12) / 2;

    this.drawInteractiveButton(g, palette, {
      id: 'trophies-back',
      x: panelX,
      y: btnY,
      w: halfW,
      h: 42,
      label: '← Volver al menú',
      variant: 'secondary',
      onClick: () => this.loop.returnToMenu(),
    });

    this.drawInteractiveButton(g, palette, {
      id: 'trophies-play',
      x: panelX + halfW + 12,
      y: btnY,
      w: halfW,
      h: 42,
      label: '⛩️ Entrar al Templo',
      variant: 'primary',
      onClick: () => this.loop.startNewRun(),
    });
  }

  /** Banner flotante animado en tiempo real al conseguir un Trofeo o Desafío */
  private drawTrophyBanner(
    g: CanvasRenderingContext2D,
    palette: ThemePalette,
    banner: NonNullable<RuntimeGameState['trophyBanner']>
  ): void {
    const elapsed = banner.durationSec - banner.remainingSec;
    const enterT = Math.min(1, elapsed / 0.25);
    const exitT = Math.min(1, banner.remainingSec / 0.3);
    const anim = Math.min(enterT, exitT);

    const bw = Math.min(400, this.width - 28);
    const bh = 54;
    const bx = this.width / 2 - bw / 2;
    const by = 10 - (1 - anim) * 44;

    const accent =
      banner.kind === 'challenge'
        ? palette.secondary
        : banner.tier === 'mythic'
        ? palette.primary
        : palette.tertiary;

    g.save();
    g.globalAlpha = anim;
    g.shadowColor = palette.shadow;
    g.shadowBlur = 18;
    g.shadowOffsetY = 5;

    drawRoundedRect(g, bx, by, bw, bh, 16);
    g.fillStyle = palette.surface;
    g.fill();
    g.lineWidth = 2.2;
    g.strokeStyle = accent;
    g.stroke();

    g.shadowColor = 'transparent';
    g.shadowBlur = 0;

    // Medallón izquierdo
    drawRoundedRect(g, bx + 10, by + 9, 36, 36, 10);
    g.fillStyle = banner.kind === 'challenge' ? palette.secondarySoft : palette.tertiarySoft;
    g.fill();

    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = '20px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';
    g.fillText(banner.icon, bx + 28, by + 28);

    g.textAlign = 'left';
    g.fillStyle = accent;
    g.font = '700 12.5px "Plus Jakarta Sans", sans-serif';
    g.fillText(banner.title, bx + 56, by + 20);

    g.fillStyle = palette.textMuted;
    g.font = '500 11px "Plus Jakarta Sans", sans-serif';
    g.fillText(banner.subtitle, bx + 56, by + 37);
    g.restore();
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
    pulse: number,
    hurtFlash = 0
  ): void {
    const bob = Math.sin(this.animTime * 2.4) * 3;
    g.save();
    g.translate(x, y + bob);
    g.scale(scale, scale);

    // Destello rojo cuando el monje recibe un golpe del yokai
    if (hurtFlash > 0) {
      g.beginPath();
      g.arc(0, 2, 34 + (1 - hurtFlash) * 14, 0, Math.PI * 2);
      g.fillStyle = palette.danger;
      g.globalAlpha = hurtFlash * 0.35;
      g.fill();
      g.globalAlpha = 1;
    }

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

    // Túnica triangular (parpadea en carmesí si recibe daño)
    g.beginPath();
    g.moveTo(-14, -4);
    g.lineTo(14, -4);
    g.lineTo(26, 34);
    g.lineTo(-26, 34);
    g.closePath();
    g.fillStyle = hurtFlash > 0.35 ? palette.danger : palette.secondary;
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
    } else if (yokai.shape === 'noppera') {
      // Noppera-bō: óvalo espectral sin rostro envuelto en niebla
      g.beginPath();
      g.ellipse(0, 6, 26, 30, 0, 0, Math.PI * 2);
      g.fillStyle = bodyFill;
      g.fill();
      g.beginPath();
      g.ellipse(0, -14, 17, 21, 0, 0, Math.PI * 2);
      g.fillStyle = hitFlash > 0.35 ? '#FFFFFF' : palette.talismanPaper;
      g.fill();
      g.lineWidth = 1.8;
      g.strokeStyle = bodyFill;
      g.stroke();
    } else if (yokai.shape === 'tengu') {
      // Tengu: alas triangulares + máscara carmesí con nariz afilada
      g.fillStyle = palette.text;
      g.beginPath();
      g.moveTo(-22, -4);
      g.lineTo(-42, -22);
      g.lineTo(-32, 16);
      g.closePath();
      g.fill();
      g.beginPath();
      g.moveTo(22, -4);
      g.lineTo(42, -22);
      g.lineTo(32, 16);
      g.closePath();
      g.fill();

      drawRoundedRect(g, -22, -26, 44, 48, 12);
      g.fillStyle = bodyFill;
      g.fill();
      g.lineWidth = 1.6;
      g.strokeStyle = palette.text;
      g.stroke();

      // Ojos intensos + nariz triángulo
      g.fillStyle = '#FFE082';
      g.fillRect(-13, -12, 8, 5);
      g.fillRect(5, -12, 8, 5);
      g.beginPath();
      g.moveTo(0, -5);
      g.lineTo(5, 10);
      g.lineTo(-5, 10);
      g.closePath();
      g.fillStyle = palette.tertiary;
      g.fill();
    } else if (yokai.shape === 'yuki') {
      // Yuki-onna (Jefa): cristal hexagonal helado + halo de escarcha
      g.save();
      g.rotate(-this.animTime * 0.5);
      g.beginPath();
      g.arc(0, -4, 38, 0, Math.PI * 2);
      g.setLineDash([5, 6]);
      g.strokeStyle = accent;
      g.lineWidth = 2;
      g.stroke();
      g.restore();

      g.beginPath();
      g.moveTo(0, -38);
      g.lineTo(26, -6);
      g.lineTo(18, 32);
      g.lineTo(-18, 32);
      g.lineTo(-26, -6);
      g.closePath();
      g.fillStyle = bodyFill;
      g.fill();
      g.strokeStyle = '#FFFFFF';
      g.lineWidth = 1.8;
      g.stroke();

      g.fillStyle = '#E6F7FF';
      g.beginPath();
      g.arc(-8, -8, 3.5, 0, Math.PI * 2);
      g.arc(8, -8, 3.5, 0, Math.PI * 2);
      g.fill();
    } else if (yokai.shape === 'bakeneko') {
      // Bakeneko: gato espectral con dos colas en arco y orejas puntiagudas
      g.strokeStyle = bodyFill;
      g.lineWidth = 4;
      g.beginPath();
      g.arc(-22, 10, 14, Math.PI * 0.5, Math.PI * 1.6);
      g.stroke();
      g.beginPath();
      g.arc(22, 10, 14, -Math.PI * 0.6, Math.PI * 0.5);
      g.stroke();

      g.beginPath();
      g.moveTo(-20, -10);
      g.lineTo(-16, -34);
      g.lineTo(-4, -18);
      g.lineTo(4, -18);
      g.lineTo(16, -34);
      g.lineTo(20, -10);
      g.lineTo(22, 22);
      g.lineTo(-22, 22);
      g.closePath();
      g.fillStyle = bodyFill;
      g.fill();
      g.strokeStyle = palette.text;
      g.lineWidth = 1.5;
      g.stroke();

      g.fillStyle = '#FFE082';
      g.beginPath();
      g.arc(-8, -4, 4, 0, Math.PI * 2);
      g.arc(8, -4, 4, 0, Math.PI * 2);
      g.fill();
    } else if (yokai.shape === 'raijin') {
      // Raijin: anillo de tambores taiko flotantes alrededor de un núcleo dorado
      for (let i = 0; i < 6; i++) {
        const ang = this.animTime * 1.4 + (i * Math.PI * 2) / 6;
        g.beginPath();
        g.arc(Math.cos(ang) * 32, Math.sin(ang) * 26 - 4, 7, 0, Math.PI * 2);
        g.fillStyle = palette.talismanPaper;
        g.fill();
        g.strokeStyle = bodyFill;
        g.lineWidth = 2;
        g.stroke();
      }
      g.beginPath();
      g.arc(0, -4, 20, 0, Math.PI * 2);
      g.fillStyle = bodyFill;
      g.fill();
      g.strokeStyle = palette.text;
      g.lineWidth = 1.6;
      g.stroke();
      g.fillStyle = '#1D1B18';
      g.font = '700 18px "Noto Serif JP", serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('雷', 0, -3);
    } else if (yokai.shape === 'kyubi') {
      // Kyūbi (Jefe 9 Colas): abanico de 9 colas geométricas + corona dorada
      for (let i = -4; i <= 4; i++) {
        const ang = -Math.PI / 2 + i * 0.25 + Math.sin(this.animTime * 2 + i) * 0.04;
        g.beginPath();
        g.moveTo(0, 6);
        g.lineTo(Math.cos(ang) * 44, 6 + Math.sin(ang) * 44);
        g.strokeStyle = i % 2 === 0 ? bodyFill : palette.tertiary;
        g.lineWidth = 4.5;
        g.stroke();
      }
      g.beginPath();
      g.moveTo(0, -24);
      g.lineTo(24, 0);
      g.lineTo(0, 26);
      g.lineTo(-24, 0);
      g.closePath();
      g.fillStyle = hitFlash > 0.35 ? '#FFFFFF' : palette.talismanPaper;
      g.fill();
      g.lineWidth = 2.4;
      g.strokeStyle = bodyFill;
      g.stroke();

      g.fillStyle = bodyFill;
      g.font = '700 16px "Noto Serif JP", serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('九', 0, 2);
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

  // =========================================================================
  // 8. MODO PRÁCTICA: LOBBY DEL DOJO DE SELLOS (PRACTICE_SETUP)
  // =========================================================================
  private renderPracticeSetup(
    g: CanvasRenderingContext2D,
    palette: ThemePalette,
    state: RuntimeGameState
  ): void {
    const cx = this.width / 2;
    const isNarrow = this.width < 560;
    const cfg = state.practiceConfig;
    const savedPr = this.loop.save.getPractice();
    const wordsMastery = countMasteredForContent('words', savedPr.masteredIds);
    const kanaMastery = countMasteredForContent('kana', savedPr.masteredIds);
    const weakCountHere = countWeakItemsForConfig(cfg, savedPr.weakIds);

    const cardW = Math.min(640, this.width - 24);
    const cardX = cx - cardW / 2;

    // Decoración zen: Monje + Poste de Entrenamiento en escritorio
    if (!isNarrow) {
      this.drawGeometricMonk(g, palette, cx - 235, 58, 0.72, 0);
      this.drawTrainingDummy(g, palette, cx + 235, 58, 0.74, 0, 0);
    }

    // Cabecera del Dojo
    g.save();
    drawRoundedRect(g, cx - 20, 14, 40, 40, 11);
    g.fillStyle = palette.secondarySoft;
    g.fill();
    g.lineWidth = 2;
    g.strokeStyle = palette.secondary;
    g.stroke();

    g.fillStyle = palette.secondary;
    g.font = '700 20px "Noto Serif JP", serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('道', cx, 35);

    g.fillStyle = palette.text;
    g.font = `700 ${isNarrow ? 18 : 22}px "Noto Serif JP", "Plus Jakarta Sans", serif`;
    g.fillText('Dojo de Sellos · Entrenamiento', cx, 70);

    g.fillStyle = palette.textMuted;
    g.font = `500 ${isNarrow ? 10.5 : 12}px "Plus Jakarta Sans", sans-serif`;
    g.fillText('Entrena haciendo sellos antes de exorcizar · Sin vidas ni tiempo límite', cx, 90);
    g.restore();

    // Franja de dominio guardado
    const statY = 104;
    const statH = 32;
    g.save();
    drawRoundedRect(g, cardX, statY, cardW, statH, 11);
    g.fillStyle = palette.surface;
    g.fill();
    g.lineWidth = 1;
    g.strokeStyle = palette.outline;
    g.stroke();

    g.fillStyle = palette.textMuted;
    g.font = `600 ${isNarrow ? 10 : 11.5}px "Plus Jakarta Sans", sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(
      `🎴 Palabras: ${wordsMastery.mastered}/${wordsMastery.total}  ·  あ Letras: ${kanaMastery.mastered}/${kanaMastery.total}  ·  🔥 Fallos guardados: ${savedPr.weakIds.length}`,
      cx,
      statY + statH / 2 + 0.5
    );
    g.restore();

    // Helper para dibujar botones tipo "pill" seleccionables
    const drawTogglePill = (opts: {
      id: string;
      x: number;
      y: number;
      w: number;
      h: number;
      label: string;
      active: boolean;
      accent?: 'secondary' | 'primary' | 'tertiary';
      onClick: () => void;
    }): void => {
      const hovered = this.hoveredId === opts.id;
      this.hitBoxes.push({
        id: opts.id,
        x: opts.x,
        y: opts.y,
        w: opts.w,
        h: opts.h,
        onClick: opts.onClick,
      });

      const accentStroke =
        opts.accent === 'primary'
          ? palette.primary
          : opts.accent === 'tertiary'
          ? palette.tertiary
          : palette.secondary;
      const accentBg =
        opts.accent === 'primary'
          ? palette.primarySoft
          : opts.accent === 'tertiary'
          ? palette.tertiarySoft
          : palette.secondarySoft;

      g.save();
      drawRoundedRect(g, opts.x, opts.y, opts.w, opts.h, 10);
      g.fillStyle = opts.active ? accentBg : hovered ? palette.surfaceHover : palette.surface;
      g.fill();
      g.lineWidth = opts.active ? 2 : 1.1;
      g.strokeStyle = opts.active ? accentStroke : hovered ? palette.outlineStrong : palette.outline;
      g.stroke();

      g.fillStyle = opts.active ? accentStroke : palette.text;
      g.font = `${opts.active ? 700 : 600} ${isNarrow ? 10.5 : 11.5}px "Plus Jakarta Sans", sans-serif`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(opts.label, opts.x + opts.w / 2, opts.y + opts.h / 2 + 0.5);
      g.restore();
    };

    // --- SECCIÓN 1: CONTENIDO, SILABARIO Y ENFOQUE ---
    const sec1Y = statY + statH + 12;
    g.save();
    g.fillStyle = palette.textMuted;
    g.font = '700 10.5px "Plus Jakarta Sans", sans-serif';
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    g.fillText('1. CONFIGURA TU ENTRENAMIENTO', cardX + 2, sec1Y + 6);
    g.restore();

    const gap = 8;
    // Fila A: Contenido (Vocabulario vs Letras Kana)
    const rowAY = sec1Y + 18;
    const rowAH = 34;
    const halfW = (cardW - gap) / 2;
    drawTogglePill({
      id: 'pr-content-words',
      x: cardX,
      y: rowAY,
      w: halfW,
      h: rowAH,
      label: '🎴 Vocabulario de Viaje (100)',
      active: cfg.content === 'words',
      accent: 'secondary',
      onClick: () => this.loop.setPracticeConfig({ content: 'words' }),
    });
    drawTogglePill({
      id: 'pr-content-kana',
      x: cardX + halfW + gap,
      y: rowAY,
      w: halfW,
      h: rowAH,
      label: 'あ/ア Letras Kana (92)',
      active: cfg.content === 'kana',
      accent: 'secondary',
      onClick: () => this.loop.setPracticeConfig({ content: 'kana' }),
    });

    // Fila B: Silabario (o Escritura del Prompt si está en Develar Paneles + Palabras!)
    const rowBY = rowAY + rowAH + 7;
    const rowBH = 30;
    if (cfg.drill === 'panels' && cfg.content === 'words') {
      const promptOpts: { val: PracticePanelPrompt; label: string }[] = [
        { val: 'romaji', label: 'Romaji' },
        { val: 'hiragana', label: 'Hiragana' },
        { val: 'katakana', label: 'Katakana' },
        { val: 'kanji', label: 'Kanji' },
        { val: 'mixed', label: 'Mixto' },
      ];
      const pw = (cardW - gap * (promptOpts.length - 1)) / promptOpts.length;
      promptOpts.forEach((po, i) => {
        drawTogglePill({
          id: `pr-pprompt-${po.val}`,
          x: cardX + i * (pw + gap),
          y: rowBY,
          w: pw,
          h: rowBH,
          label: po.label,
          active: cfg.panelPrompt === po.val,
          accent: 'primary',
          onClick: () => this.loop.setPracticeConfig({ panelPrompt: po.val }),
        });
      });
    } else {
      const thirdW = (cardW - gap * 2) / 3;
      const scripts: { val: 'both' | 'hiragana' | 'katakana'; label: string }[] = [
        { val: 'both', label: 'Ambos (あ + ア)' },
        { val: 'hiragana', label: 'Solo Hiragana (あ)' },
        { val: 'katakana', label: 'Solo Katakana (ア)' },
      ];
      scripts.forEach((sc, i) => {
        drawTogglePill({
          id: `pr-script-${sc.val}`,
          x: cardX + i * (thirdW + gap),
          y: rowBY,
          w: thirdW,
          h: rowBH,
          label: sc.label,
          active: cfg.scriptFilter === sc.val,
          accent: 'secondary',
          onClick: () => this.loop.setPracticeConfig({ scriptFilter: sc.val }),
        });
      });
    }

    // Fila C: Nivel / Enfoque (incluyendo 🔥 Mis Fallos)
    const rowCY = rowBY + rowBH + 7;
    const rowCH = 30;
    const levelSpecs: { val: PracticeLevelFilter; label: string; isWeak?: boolean }[] =
      cfg.content === 'words'
        ? [
            { val: 'all', label: 'Todos' },
            { val: 1, label: 'Nivel 1' },
            { val: 2, label: 'Nivel 2' },
            { val: 3, label: 'Nivel 3' },
            { val: 'weak', label: `🔥 Fallos (${weakCountHere})`, isWeak: true },
          ]
        : [
            { val: 'all', label: 'Todas' },
            { val: 1, label: isNarrow ? 'A–N' : 'Vocales y K–N' },
            { val: 2, label: isNarrow ? 'H–W' : 'Filas H–W' },
            { val: 'weak', label: `🔥 Fallos (${weakCountHere})`, isWeak: true },
          ];
    const lvlW = (cardW - gap * (levelSpecs.length - 1)) / levelSpecs.length;
    levelSpecs.forEach((lv, i) => {
      drawTogglePill({
        id: `pr-lvl-${lv.val}`,
        x: cardX + i * (lvlW + gap),
        y: rowCY,
        w: lvlW,
        h: rowCH,
        label: lv.label,
        active: cfg.levelFilter === lv.val,
        accent: lv.isWeak ? 'primary' : 'tertiary',
        onClick: () => this.loop.setPracticeConfig({ levelFilter: lv.val }),
      });
    });

    // --- SECCIÓN 2: ELIGE DISCIPLINA DEL DOJO ---
    const sec2Y = rowCY + rowCH + 14;
    g.save();
    g.fillStyle = palette.textMuted;
    g.font = '700 10.5px "Plus Jakarta Sans", sans-serif';
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    g.fillText('2. ELIGE TU DISCIPLINA DE SELLADO', cardX + 2, sec2Y + 6);
    g.restore();

    const drills: {
      id: PracticeDrill;
      icon: string;
      title: string;
      badge: string;
      lines: string[];
    }[] = [
      {
        id: 'guided',
        icon: '🎯',
        title: 'Sellos Guiados',
        badge: '4 OPC',
        lines: ['4 opciones sin tiempo', 'Romaji y pistas libres', 'Repasa tus fallos'],
      },
      {
        id: 'forge',
        icon: '🖌️',
        title: 'Forja Sellos',
        badge: 'TRAZOS',
        lines: ['Construye palabras', 'Revela icono al forjar', 'Ej: mizu → 💧 Agua'],
      },
      {
        id: 'panels',
        icon: '🃏',
        title: 'Develar Paneles',
        badge: 'NUEVO',
        lines: ['9 paneles con dibujos 3×3', 'Elige Romaji/Kana/Kanji', 'Enlaza y revela sin vidas'],
      },
      {
        id: 'warmup',
        icon: '⚡',
        title: 'Prueba 10',
        badge: '+30 XP',
        lines: ['Serie de 10 sellos', 'Precisión y velocidad', 'Rango del Dojo'],
      },
    ];

    const drillTop = sec2Y + 18;
    let afterDrillsY = drillTop;

    if (isNarrow) {
      const colW = (cardW - gap) / 2;
      const rowH = 68;
      drills.forEach((d, idx) => {
        const col = idx % 2;
        const row = Math.floor(idx / 2);
        const dx = cardX + col * (colW + gap);
        const dy = drillTop + row * (rowH + 8);
        const active = cfg.drill === d.id;
        const boxId = `pr-drill-${d.id}`;
        const hovered = this.hoveredId === boxId;

        this.hitBoxes.push({
          id: boxId,
          x: dx,
          y: dy,
          w: colW,
          h: rowH,
          onClick: () => this.loop.setPracticeConfig({ drill: d.id }),
        });

        g.save();
        drawRoundedRect(g, dx, dy, colW, rowH, 13);
        g.fillStyle = active ? palette.secondarySoft : hovered ? palette.surfaceHover : palette.surface;
        g.fill();
        g.lineWidth = active ? 2.2 : 1.2;
        g.strokeStyle = active ? palette.secondary : palette.outline;
        g.stroke();

        g.textAlign = 'left';
        g.textBaseline = 'middle';
        g.fillStyle = active ? palette.secondary : palette.text;
        g.font = '700 12px "Plus Jakarta Sans", sans-serif';
        g.fillText(`${d.icon} ${d.title}`, dx + 10, dy + 18);

        g.fillStyle = palette.textMuted;
        g.font = '500 9.8px "Plus Jakarta Sans", sans-serif';
        g.fillText(d.lines[0], dx + 10, dy + 38);
        g.fillText(d.lines[1], dx + 10, dy + 53);

        g.textAlign = 'right';
        g.fillStyle = active ? palette.secondary : palette.tertiary;
        g.font = '700 8.5px "Plus Jakarta Sans", sans-serif';
        g.fillText(d.badge, dx + colW - 8, dy + 17);
        g.restore();
      });
      afterDrillsY = drillTop + 2 * (rowH + 8) + 8;
    } else {
      const colW = (cardW - gap * 3) / 4;
      const colH = 148;
      drills.forEach((d, idx) => {
        const dx = cardX + idx * (colW + gap);
        const active = cfg.drill === d.id;
        const boxId = `pr-drill-${d.id}`;
        const hovered = this.hoveredId === boxId;

        this.hitBoxes.push({
          id: boxId,
          x: dx,
          y: drillTop,
          w: colW,
          h: colH,
          onClick: () => this.loop.setPracticeConfig({ drill: d.id }),
        });

        g.save();
        if (active || hovered) {
          g.shadowColor = palette.shadow;
          g.shadowBlur = 12;
          g.shadowOffsetY = 4;
        }
        drawRoundedRect(g, dx, drillTop, colW, colH, 14);
        g.fillStyle = active ? palette.secondarySoft : hovered ? palette.surfaceHover : palette.surface;
        g.fill();
        g.lineWidth = active ? 2.4 : 1.2;
        g.strokeStyle = active ? palette.secondary : palette.outline;
        g.stroke();
        g.shadowBlur = 0;

        // Icono + Badge
        g.textAlign = 'left';
        g.textBaseline = 'middle';
        g.font = '22px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';
        g.fillText(d.icon, dx + 11, drillTop + 25);

        g.textAlign = 'right';
        g.fillStyle = active ? palette.secondary : palette.tertiary;
        g.font = '700 9px "Plus Jakarta Sans", sans-serif';
        g.fillText(d.badge, dx + colW - 10, drillTop + 23);

        // Título
        g.textAlign = 'left';
        g.fillStyle = active ? palette.secondary : palette.text;
        g.font = '700 13px "Plus Jakarta Sans", sans-serif';
        g.fillText(d.title, dx + 11, drillTop + 54);

        // Bullets
        g.fillStyle = palette.textMuted;
        g.font = '500 10.2px "Plus Jakarta Sans", sans-serif';
        d.lines.forEach((line, li) => {
          g.fillText(`• ${line}`, dx + 10, drillTop + 80 + li * 20);
        });
        g.restore();
      });
      afterDrillsY = drillTop + colH + 18;
    }

    // --- BOTONES DE ACCIÓN ---
    const btnY = Math.min(this.height - 96, afterDrillsY);
    if (isNarrow) {
      this.drawInteractiveButton(g, palette, {
        id: 'pr-start-btn',
        x: cardX,
        y: btnY,
        w: cardW,
        h: 46,
        label: '🥋 Comenzar Entrenamiento',
        badge: 'ENTER',
        variant: 'primary',
        onClick: () => this.loop.startPracticeSession(),
      });
      const halfBtn = (cardW - 8) / 2;
      this.drawInteractiveButton(g, palette, {
        id: 'pr-go-temple',
        x: cardX,
        y: btnY + 54,
        w: halfBtn,
        h: 36,
        label: '⛩️ Ir al Templo',
        variant: 'secondary',
        onClick: () => this.loop.practiceLaunchRealTemple(),
      });
      this.drawInteractiveButton(g, palette, {
        id: 'pr-back-menu',
        x: cardX + halfBtn + 8,
        y: btnY + 54,
        w: halfBtn,
        h: 36,
        label: '← Menú',
        variant: 'ghost',
        onClick: () => this.loop.returnToMenu(),
      });
    } else {
      const startW = Math.min(280, cardW * 0.46);
      const templeW = Math.min(180, cardW * 0.3);
      const backW = cardW - startW - templeW - 16;

      this.drawInteractiveButton(g, palette, {
        id: 'pr-start-btn',
        x: cardX,
        y: btnY,
        w: startW,
        h: 50,
        label: '🥋 Comenzar Entrenamiento',
        badge: 'ENTER',
        variant: 'primary',
        onClick: () => this.loop.startPracticeSession(),
      });

      this.drawInteractiveButton(g, palette, {
        id: 'pr-go-temple',
        x: cardX + startW + 8,
        y: btnY,
        w: templeW,
        h: 50,
        label: '⛩️ Ir al Templo',
        sublabel: 'Combate real',
        variant: 'secondary',
        onClick: () => this.loop.practiceLaunchRealTemple(),
      });

      this.drawInteractiveButton(g, palette, {
        id: 'pr-back-menu',
        x: cardX + startW + templeW + 16,
        y: btnY,
        w: backW,
        h: 50,
        label: '← Menú',
        variant: 'ghost',
        onClick: () => this.loop.returnToMenu(),
      });
    }

    // Mejor calentamiento guardado
    if (savedPr.sessionsCompleted > 0) {
      g.save();
      g.fillStyle = palette.textMuted;
      g.font = '500 11px "Plus Jakarta Sans", sans-serif';
      g.textAlign = 'center';
      g.fillText(
        `Sellos practicados: ${savedPr.totalSealsPracticed} · Mejor Prueba 10: ${savedPr.bestWarmupAccuracy}%` +
          (savedPr.bestWarmupAvgSec > 0 ? ` (${savedPr.bestWarmupAvgSec.toFixed(1)}s/sello)` : ''),
        cx,
        this.height - 14
      );
      g.restore();
    }
  }

  // =========================================================================
  // 9. MODO PRÁCTICA: SESIÓN ACTIVA EN EL DOJO (PRACTICE)
  // =========================================================================
  private renderPractice(
    g: CanvasRenderingContext2D,
    palette: ThemePalette,
    state: RuntimeGameState
  ): void {
    const pr = state.practice;
    if (!pr) return;

    const isNarrow = this.width < 560;
    const pad = isNarrow ? 12 : 20;
    const savedPr = this.loop.save.getPractice();
    const mastery = countMasteredForContent(pr.config.content, savedPr.masteredIds);

    // --- HUD SUPERIOR DEL DOJO ---
    const hudY = 12;
    const hudH = 42;
    g.save();
    drawRoundedRect(g, pad, hudY, this.width - pad * 2, hudH, 14);
    g.fillStyle = palette.surface;
    g.fill();
    g.lineWidth = 1;
    g.strokeStyle = palette.outline;
    g.stroke();

    g.textBaseline = 'middle';
    g.textAlign = 'left';
    g.fillStyle = palette.secondary;
    g.font = `700 ${isNarrow ? 11.5 : 13}px "Plus Jakarta Sans", sans-serif`;
    const drillLabel =
      pr.config.drill === 'forge'
        ? '🖌️ Forja de Sellos'
        : pr.config.drill === 'panels'
        ? '🃏 Develar Paneles'
        : pr.config.drill === 'warmup'
        ? `⚡ Prueba ${Math.min(pr.completedCount + (pr.feedback || pr.warmupSummary ? 0 : 1), GAME_CONFIG.PRACTICE_WARMUP_TOTAL_SEALS)}/${GAME_CONFIG.PRACTICE_WARMUP_TOTAL_SEALS}`
        : '🎯 Sellos Guiados';
    g.fillText(drillLabel, pad + 14, hudY + hudH / 2);

    // Centro: Racha + Dominadas + Repaso
    g.textAlign = 'center';
    g.fillStyle = palette.textMuted;
    g.font = `600 ${isNarrow ? 10.5 : 11.5}px "Plus Jakarta Sans", sans-serif`;
    const centerHud =
      pr.reviewQueue.length > 0 && pr.config.drill !== 'warmup'
        ? `🔥 Racha x${pr.streak} · 🔁 Repaso: ${pr.reviewQueue.length} · Dominadas ${mastery.mastered}/${mastery.total}`
        : `🔥 Racha x${pr.streak} · Dominadas ${mastery.mastered}/${mastery.total}`;
    if (!isNarrow) {
      g.fillText(centerHud, this.width / 2 - 14, hudY + hudH / 2);
    }
    g.restore();

    const menuW = 54;
    const setupW = 68;
    const menuX = this.width - pad - menuW - 6;
    const setupX = menuX - setupW - 6;

    this.drawInteractiveButton(g, palette, {
      id: 'pr-hud-setup',
      x: setupX,
      y: hudY + 6,
      w: setupW,
      h: 30,
      label: '⚙ Dojo',
      variant: 'secondary',
      onClick: () => this.loop.openPracticeSetup(),
    });

    this.drawInteractiveButton(g, palette, {
      id: 'pr-hud-menu',
      x: menuX,
      y: hudY + 6,
      w: menuW,
      h: 30,
      label: 'Menú',
      variant: 'ghost',
      onClick: () => this.loop.returnToMenu(),
    });

    // --- ARENA ZEN DEL DOJO (MONJE vs POSTE DE ENTRENAMIENTO) ---
    const arenaY = hudY + hudH + 10;
    const arenaH = isNarrow ? 116 : 132;
    const arenaW = this.width - pad * 2;

    g.save();
    drawRoundedRect(g, pad, arenaY, arenaW, arenaH, 18);
    g.fillStyle = palette.surface;
    g.globalAlpha = 0.88;
    g.fill();
    g.globalAlpha = 1;
    g.lineWidth = 1.2;
    g.strokeStyle = palette.secondary;
    g.globalAlpha = 0.35;
    g.stroke();
    g.globalAlpha = 1;

    // Cuerda sagrada Shimenawa decorativa arriba de la arena
    g.strokeStyle = palette.talismanBorder;
    g.lineWidth = 2.5;
    g.beginPath();
    g.moveTo(pad + 26, arenaY + 12);
    g.quadraticCurveTo(this.width / 2, arenaY + 24, pad + arenaW - 26, arenaY + 12);
    g.stroke();

    // Pequeños shide (papeles blancos en zigzag) colgando de la cuerda
    const shideXs = [this.width / 2 - 70, this.width / 2, this.width / 2 + 70];
    shideXs.forEach((sx) => {
      g.fillStyle = palette.talismanPaper;
      g.strokeStyle = palette.outlineStrong;
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(sx - 3, arenaY + 18);
      g.lineTo(sx + 3, arenaY + 18);
      g.lineTo(sx + 1, arenaY + 26);
      g.lineTo(sx + 4, arenaY + 32);
      g.lineTo(sx - 2, arenaY + 32);
      g.lineTo(sx - 4, arenaY + 24);
      g.closePath();
      g.fill();
      g.stroke();
    });

    // Suelo de tatami del Dojo
    const floorY = arenaY + arenaH - 18;
    g.strokeStyle = palette.outline;
    g.lineWidth = 1.2;
    g.beginPath();
    g.moveTo(pad + 20, floorY);
    g.lineTo(pad + arenaW - 20, floorY);
    g.stroke();
    g.restore();

    // Animaciones de avance del monje al lanzar sello
    const monkBaseX = pad + arenaW * (isNarrow ? 0.2 : 0.22);
    const dummyBaseX = pad + arenaW * (isNarrow ? 0.8 : 0.78);
    const charY = floorY - 32;
    const monkStep =
      pr.strikeElapsedSec >= 0 && pr.strikeElapsedSec < 0.4
        ? Math.sin((pr.strikeElapsedSec / 0.4) * Math.PI) * 18
        : 0;

    this.drawGeometricMonk(
      g,
      palette,
      monkBaseX + monkStep,
      charY,
      isNarrow ? 0.76 : 0.9,
      state.monkPulse,
      0
    );

    this.drawTrainingDummy(
      g,
      palette,
      dummyBaseX,
      charY,
      isNarrow ? 0.78 : 0.92,
      pr.dummyHitAnim,
      pr.dummyWobble
    );

    // Proyectil dorado del sello hacia el poste de paja al acertar (con icono de palabra forjada!)
    if (pr.strikeElapsedSec >= 0) {
      this.drawDojoStrikeAnimation(
        g,
        palette,
        monkBaseX + 20,
        charY,
        dummyBaseX,
        charY - 6,
        pr.strikeElapsedSec,
        pr.config.drill === 'forge',
        pr.strikeEmoji
      );
    }

    // Texto central en la arena del Dojo
    g.save();
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    if (state.feedback) {
      g.fillStyle = palette.secondary;
      g.font = `700 ${isNarrow ? 11 : 12.5}px "Plus Jakarta Sans", sans-serif`;
      g.fillText(state.feedback.message, this.width / 2, arenaY + arenaH * 0.56);
    } else if (pr.config.drill === 'warmup' && !pr.warmupSummary) {
      const done = pr.completedCount;
      const pct = done > 0 ? Math.round((pr.correctCount / done) * 100) : 100;
      g.fillStyle = palette.tertiary;
      g.font = `700 ${isNarrow ? 12 : 13.5}px "Plus Jakarta Sans", sans-serif`;
      g.fillText(
        `⚡ Calentamiento · ${done}/${GAME_CONFIG.PRACTICE_WARMUP_TOTAL_SEALS}`,
        this.width / 2,
        arenaY + arenaH * 0.50
      );
      g.fillStyle = palette.textMuted;
      g.font = '600 11px "Plus Jakarta Sans", sans-serif';
      g.fillText(`Precisión actual: ${pct}% · Sin vidas`, this.width / 2, arenaY + arenaH * 0.70);
    } else if (pr.config.drill === 'forge' && pr.forgedCollection.length > 0) {
      g.fillStyle = palette.secondary;
      g.font = `700 ${isNarrow ? 11 : 12.5}px "Plus Jakarta Sans", sans-serif`;
      g.fillText(`🖌️ Sellos forjados (${pr.forgedCollection.length})`, this.width / 2, arenaY + arenaH * 0.48);
      const maxShown = isNarrow ? 3 : 4;
      const strip = pr.forgedCollection
        .slice(0, maxShown)
        .map((item) => `${item.emoji} ${item.kana}`)
        .join('  ·  ');
      g.fillStyle = palette.text;
      g.font = `600 ${isNarrow ? 11 : 12.5}px "Noto Sans JP", "Plus Jakarta Sans", sans-serif`;
      g.fillText(strip, this.width / 2, arenaY + arenaH * 0.70);
    } else {
      g.fillStyle = palette.secondary;
      g.font = `700 ${isNarrow ? 11.5 : 13}px "Noto Serif JP", "Plus Jakarta Sans", sans-serif`;
      g.fillText('道場 · Entrenamiento Libre', this.width / 2, arenaY + arenaH * 0.50);
      g.fillStyle = palette.textMuted;
      g.font = `500 ${isNarrow ? 10 : 11}px "Plus Jakarta Sans", sans-serif`;
      g.fillText(
        pr.config.drill === 'forge'
          ? 'Construye la palabra para revelar su icono y significado'
          : 'Sin temporizador ni daño · Practica a tu ritmo',
        this.width / 2,
        arenaY + arenaH * 0.70
      );
    }
    g.restore();

    // --- PANEL INFERIOR DE ENTRENAMIENTO ---
    const panelY = arenaY + arenaH + 10;
    const panelW = Math.min(720, this.width - pad * 2);
    const panelX = this.width / 2 - panelW / 2;
    const panelH = Math.max(245, this.height - panelY - 12);

    if (pr.warmupSummary) {
      this.renderPracticeWarmupSummary(g, palette, pr, panelX, panelY, panelW, panelH, isNarrow);
    } else if (pr.config.drill === 'forge') {
      this.renderPracticeForgeCard(g, palette, pr, panelX, panelY, panelW, panelH, isNarrow);
    } else if (pr.config.drill === 'panels' && pr.panelBoard) {
      this.renderPracticePanelsCard(g, palette, pr, pr.panelBoard, panelX, panelY, panelW, panelH, isNarrow);
    } else {
      this.renderPracticeGuidedCard(g, palette, pr, panelX, panelY, panelW, panelH, isNarrow);
    }
  }

  /** Tarjeta interactiva de Sellos Guiados y Prueba de 10 Sellos */
  private renderPracticeGuidedCard(
    g: CanvasRenderingContext2D,
    palette: ThemePalette,
    pr: PracticeSessionState,
    x: number,
    y: number,
    w: number,
    h: number,
    isNarrow: boolean
  ): void {
    const isKana = pr.config.content === 'kana';
    const isGuided = pr.config.drill === 'guided';
    const target = pr.target;
    const fb = pr.feedback;

    // Fondo pergamino
    g.save();
    drawRoundedRect(g, x, y, w, h, 18);
    g.fillStyle = palette.talismanPaper;
    g.fill();
    g.lineWidth = 2;
    g.strokeStyle = fb
      ? fb.kind === 'hit'
        ? palette.secondary
        : palette.danger
      : palette.talismanBorder;
    g.stroke();

    // Cabecera de pista visual
    const topY = y + 12;
    const badgeSize = isNarrow ? 50 : 58;
    const badgeX = x + 14;
    drawRoundedRect(g, badgeX, topY, badgeSize, badgeSize, 14);
    g.fillStyle = palette.surface;
    g.fill();
    g.lineWidth = 1.5;
    g.strokeStyle = palette.outline;
    g.stroke();

    g.textAlign = 'center';
    g.textBaseline = 'middle';
    if (isKana) {
      g.fillStyle = palette.primary;
      g.font = `700 ${isNarrow ? 18 : 22}px "Plus Jakarta Sans", sans-serif`;
      g.fillText(target.romaji.toUpperCase(), badgeX + badgeSize / 2, topY + badgeSize / 2 + 1);
    } else {
      g.font = `${isNarrow ? 28 : 34}px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif`;
      g.fillText(target.emoji, badgeX + badgeSize / 2, topY + badgeSize / 2 + 2);
    }

    const colX = badgeX + badgeSize + 12;
    g.textAlign = 'left';
    g.fillStyle = palette.secondary;
    g.font = '700 10.5px "Plus Jakarta Sans", sans-serif';
    const scriptTag = target.script === 'hiragana' ? 'HIRAGANA (あ)' : 'KATAKANA (ア)';
    g.fillText(
      isKana ? `ENCUENTRA LA LETRA · ${scriptTag}` : `SELLA EL VOCABULARIO · ${scriptTag}`,
      colX,
      topY + 13
    );

    g.fillStyle = palette.text;
    g.font = `700 ${isNarrow ? 15 : 18}px "Plus Jakarta Sans", sans-serif`;
    g.fillText(
      isKana
        ? `Sonido «${target.romaji}»`
        : `${target.meaning}${pr.showRomajiAid || fb ? ` (${target.romaji})` : ''}`,
      colX,
      topY + 35
    );

    g.fillStyle = palette.textMuted;
    g.font = '500 11px "Plus Jakarta Sans", sans-serif';
    g.fillText(
      fb
        ? fb.message
        : pr.hintText ?? (isKana ? `Equivalente: ${target.meaning}` : `${target.length} caracteres · Teclas 1–4`),
      colX,
      topY + 53
    );
    g.restore();

    // Herramientas gratuitas a la derecha (Escuchar, Romaji, Pista)
    const toolsY = topY + badgeSize + 10;
    const toolH = 30;
    const toolGap = 8;
    const toolDefs: { id: string; label: string; active?: boolean; onClick: () => void }[] = [
      {
        id: 'pr-tool-audio',
        label: '🔊 Escuchar (Gratis)',
        onClick: () => this.loop.practiceSpeakCurrent(),
      },
    ];
    if (isGuided) {
      toolDefs.push({
        id: 'pr-tool-romaji',
        label: pr.showRomajiAid ? '👁️ Romaji: ON' : '👁️ Ver Romaji',
        active: pr.showRomajiAid,
        onClick: () => this.loop.practiceToggleRomaji(),
      });
      toolDefs.push({
        id: 'pr-tool-hint',
        label: '💡 Pista',
        active: Boolean(pr.hintText),
        onClick: () => this.loop.practiceShowHint(),
      });
    }

    const toolW = (w - 28 - toolGap * (toolDefs.length - 1)) / toolDefs.length;
    toolDefs.forEach((td, i) => {
      const tx = x + 14 + i * (toolW + toolGap);
      const hovered = this.hoveredId === td.id;
      this.hitBoxes.push({
        id: td.id,
        x: tx,
        y: toolsY,
        w: toolW,
        h: toolH,
        onClick: td.onClick,
      });
      g.save();
      drawRoundedRect(g, tx, toolsY, toolW, toolH, 9);
      g.fillStyle = td.active ? palette.secondarySoft : hovered ? palette.surfaceHover : palette.surface;
      g.fill();
      g.lineWidth = td.active ? 1.8 : 1.1;
      g.strokeStyle = td.active ? palette.secondary : palette.outline;
      g.stroke();

      g.fillStyle = td.active ? palette.secondary : palette.text;
      g.font = `700 ${isNarrow ? 10.5 : 11.5}px "Plus Jakarta Sans", sans-serif`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(td.label, tx + toolW / 2, toolsY + toolH / 2 + 0.5);
      g.restore();
    });

    // Cuadrícula 2x2 de opciones
    const gridTop = toolsY + toolH + 10;
    const footerReserve = fb && isGuided ? 48 : 14;
    const gridPad = 14;
    const gridGap = 10;
    const availW = w - gridPad * 2;
    const availH = y + h - gridTop - footerReserve;
    const cellW = (availW - gridGap) / 2;
    const cellH = Math.max(46, Math.min(68, (availH - gridGap) / 2));
    const pulse = 0.5 + 0.5 * Math.sin(this.animTime * 9);

    pr.options.forEach((opt, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const bx = x + gridPad + col * (cellW + gridGap);
      const by = gridTop + row * (cellH + gridGap);
      const boxId = `pr-opt-${opt.id}`;
      const hovered = !fb && this.hoveredId === boxId;
      const isTarget = opt.id === target.id;
      const isWrongChosen = Boolean(fb && fb.chosenOptionId === opt.id && !isTarget);

      if (!fb) {
        this.hitBoxes.push({
          id: boxId,
          x: bx,
          y: by,
          w: cellW,
          h: cellH,
          onClick: () => this.loop.practiceSelectOption(opt.id),
        });
      }

      g.save();
      if (fb && !isTarget && !isWrongChosen) {
        g.globalAlpha = 0.62;
      }

      drawRoundedRect(g, bx, by, cellW, cellH, 13);
      if (fb && isTarget) {
        g.fillStyle = palette.secondarySoft;
        g.fill();
        g.lineWidth = fb.kind === 'miss' ? 2.4 + pulse * 1.1 : 2.2;
        g.strokeStyle = palette.secondary;
        g.stroke();
      } else if (isWrongChosen) {
        g.fillStyle = palette.dangerSoft;
        g.fill();
        g.lineWidth = 2.4;
        g.strokeStyle = palette.danger;
        g.stroke();
      } else {
        g.fillStyle = hovered ? palette.secondarySoft : palette.surface;
        g.fill();
        g.lineWidth = hovered ? 2 : 1.2;
        g.strokeStyle = hovered ? palette.secondary : palette.outline;
        g.stroke();
      }

      // Número o insignia
      g.textAlign = 'left';
      g.textBaseline = 'top';
      g.font = '700 10.5px "Plus Jakarta Sans", sans-serif';
      g.fillStyle =
        fb && isTarget
          ? palette.secondary
          : isWrongChosen
          ? palette.danger
          : palette.textMuted;
      g.fillText(
        fb && isTarget
          ? fb.kind === 'miss'
            ? '✓ ERA ESTA'
            : '✓ CORRECTA'
          : isWrongChosen
          ? '✕ Tu elección'
          : String(idx + 1),
        bx + 10,
        by + 7
      );

      // Kana principal
      const showSub = pr.showRomajiAid || Boolean(fb);
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillStyle =
        fb && isTarget
          ? palette.secondary
          : isWrongChosen
          ? palette.danger
          : palette.text;
      g.font = `700 ${isKana ? (isNarrow ? 22 : 26) : isNarrow ? 17 : 20}px "Noto Sans JP", "Noto Serif JP", sans-serif`;
      g.fillText(opt.kana, bx + cellW / 2, showSub ? by + cellH * 0.44 : by + cellH * 0.54);

      // Romaji + significado debajo al activar ayuda o responder
      if (showSub) {
        g.fillStyle = isWrongChosen ? palette.danger : palette.textMuted;
        g.font = `600 ${isNarrow ? 10 : 11}px "Plus Jakarta Sans", sans-serif`;
        const subText = fb
          ? isKana
            ? `${opt.romaji} · ${opt.meaning}`
            : `${opt.romaji} · ${opt.meaning}`
          : opt.romaji;
        g.fillText(subText, bx + cellW / 2, by + cellH * 0.79);
      }
      g.restore();
    });

    // Botones de acción tras responder en modo guiado
    if (fb && isGuided) {
      const barY = y + h - 42;
      if (fb.kind === 'miss') {
        const halfBtn = (w - 28 - 10) / 2;
        this.drawInteractiveButton(g, palette, {
          id: 'pr-retry-btn',
          x: x + 14,
          y: barY,
          w: halfBtn,
          h: 34,
          label: '↺ Reintentar este sello (R)',
          variant: 'secondary',
          onClick: () => this.loop.practiceRetryCard(),
        });
        this.drawInteractiveButton(g, palette, {
          id: 'pr-next-btn',
          x: x + 14 + halfBtn + 10,
          y: barY,
          w: halfBtn,
          h: 34,
          label: 'Siguiente sello ›',
          variant: 'primary',
          onClick: () => this.loop.practiceNextCard(),
        });
      } else {
        this.drawInteractiveButton(g, palette, {
          id: 'pr-next-btn',
          x: x + w / 2 - 120,
          y: barY,
          w: 240,
          h: 34,
          label: 'Siguiente sello › (Enter)',
          variant: 'primary',
          onClick: () => this.loop.practiceNextCard(),
        });
      }
    }
  }

  /**
   * Tarjeta interactiva de Forja de Sellos:
   * Construye palabras reales en japonés (ej. "mizu" -> みず) y al completarlas
   * revela de forma visual y destacada su icono (💧) y significado en español (Agua).
   */
  private renderPracticeForgeCard(
    g: CanvasRenderingContext2D,
    palette: ThemePalette,
    pr: PracticeSessionState,
    x: number,
    y: number,
    w: number,
    h: number,
    isNarrow: boolean
  ): void {
    const target = pr.target;
    const fb = pr.feedback;
    const scriptTag = target.script === 'hiragana' ? 'HIRAGANA (あ)' : 'KATAKANA (ア)';

    // Fondo pergamino
    g.save();
    drawRoundedRect(g, x, y, w, h, 18);
    g.fillStyle = palette.talismanPaper;
    g.fill();
    g.lineWidth = 2;
    g.strokeStyle = fb
      ? fb.kind === 'hit'
        ? palette.secondary
        : palette.danger
      : palette.talismanBorder;
    g.stroke();

    // Cabecera: insignia sellada (❓) mientras construyes -> se revela el icono real (💧) al forjar!
    const topY = y + 12;
    const badgeSize = isNarrow ? 44 : 48;
    const badgeX = x + 14;
    drawRoundedRect(g, badgeX, topY, badgeSize, badgeSize, 13);
    g.fillStyle = fb
      ? fb.kind === 'hit'
        ? palette.secondarySoft
        : palette.dangerSoft
      : palette.surfaceLow;
    g.fill();
    g.lineWidth = fb ? 2 : 1.5;
    g.strokeStyle = fb
      ? fb.kind === 'hit'
        ? palette.secondary
        : palette.danger
      : palette.talismanBorder;
    g.stroke();

    g.textAlign = 'center';
    g.textBaseline = 'middle';
    if (fb) {
      g.font = `${isNarrow ? 26 : 30}px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif`;
      g.fillText(target.emoji, badgeX + badgeSize / 2, topY + badgeSize / 2 + 2);
    } else {
      g.fillStyle = palette.talismanBorder;
      g.font = '700 22px "Plus Jakarta Sans", sans-serif';
      g.fillText('?', badgeX + badgeSize / 2, topY + badgeSize / 2 + 1);
    }

    const headX = badgeX + badgeSize + 12;
    g.textAlign = 'left';
    g.fillStyle = fb ? (fb.kind === 'hit' ? palette.secondary : palette.danger) : palette.secondary;
    g.font = '700 10.5px "Plus Jakarta Sans", sans-serif';
    g.fillText(
      fb
        ? fb.kind === 'hit'
          ? `✨ ¡PALABRA FORJADA! · ${scriptTag}`
          : `💡 COMPARACIÓN DEL SELLO · ${scriptTag}`
        : `🖌️ CONSTRUYE LA PALABRA · ${scriptTag} (${pr.forgeExpectedChars.length} letras)`,
      headX,
      topY + 12
    );

    g.fillStyle = palette.text;
    g.font = `700 ${isNarrow ? 16 : 19}px "Plus Jakarta Sans", sans-serif`;
    g.fillText(
      fb ? `${target.meaning} (${target.romaji})` : `«${target.romaji}»`,
      headX,
      topY + 33
    );
    g.restore();

    // Herramientas (Escuchar, Sílabas, +1 letra, Borrar)
    const toolH = 28;
    const toolGap = 6;
    const forgeTools = [
      { id: 'pr-fg-audio', label: '🔊 Audio', active: false, onClick: () => this.loop.practiceSpeakCurrent() },
      {
        id: 'pr-fg-syl',
        label: pr.showRomajiAid ? '👁️ Sílabas: ON' : '👁️ Sílabas',
        active: pr.showRomajiAid,
        onClick: () => this.loop.practiceToggleRomaji(),
      },
      { id: 'pr-fg-hint', label: '💡 +1 letra', active: false, onClick: () => this.loop.practiceRevealForgeNext() },
      { id: 'pr-fg-undo', label: '⌫ Borrar', active: false, onClick: () => this.loop.practiceUndoForgeTile() },
    ];
    const toolsBelowHeader = isNarrow || w < 680;
    const toolW = toolsBelowHeader ? (w - 28 - toolGap * 3) / 4 : 84;
    const toolsY = toolsBelowHeader ? topY + badgeSize + 8 : topY + 10;
    const toolsRight = x + w - 14;

    if (!fb) {
      forgeTools.forEach((ft, i) => {
        const tx = toolsBelowHeader
          ? x + 14 + i * (toolW + toolGap)
          : toolsRight - (forgeTools.length - i) * toolW - (forgeTools.length - 1 - i) * toolGap;
        const hovered = this.hoveredId === ft.id;
        this.hitBoxes.push({
          id: ft.id,
          x: tx,
          y: toolsY,
          w: toolW,
          h: toolH,
          onClick: ft.onClick,
        });
        g.save();
        drawRoundedRect(g, tx, toolsY, toolW, toolH, 9);
        g.fillStyle = ft.active ? palette.secondarySoft : hovered ? palette.surfaceHover : palette.surface;
        g.fill();
        g.lineWidth = ft.active ? 1.8 : 1.1;
        g.strokeStyle = ft.active ? palette.secondary : hovered ? palette.secondary : palette.outline;
        g.stroke();

        g.fillStyle = ft.active || hovered ? palette.secondary : palette.text;
        g.font = `700 ${isNarrow ? 9.5 : 10.5}px "Plus Jakarta Sans", sans-serif`;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText(ft.label, tx + toolW / 2, toolsY + toolH / 2 + 0.5);
        g.restore();
      });
    }

    // --- RANURAS DEL TALISMÁN EN FORJA ---
    const slotCount = pr.forgeExpectedChars.length;
    const slotGap = isNarrow ? 6 : 10;
    const slotSize = Math.min(
      isNarrow ? 42 : 50,
      Math.floor((w - 40 - slotGap * (slotCount - 1)) / Math.max(1, slotCount))
    );
    const totalSlotsW = slotCount * slotSize + (slotCount - 1) * slotGap;
    const slotsStartX = x + (w - totalSlotsW) / 2;
    const showSyllables = pr.showRomajiAid || Boolean(fb);
    const slotsY = toolsBelowHeader
      ? (fb ? topY + badgeSize + 24 : toolsY + toolH + (showSyllables ? 22 : 10))
      : topY + badgeSize + (showSyllables ? 24 : 12);

    for (let i = 0; i < slotCount; i++) {
      const sx = slotsStartX + i * (slotSize + slotGap);
      const selectedId = pr.forgeSelectedTileIds[i];
      const tile = selectedId ? pr.forgeTiles.find((t) => t.tileId === selectedId) : null;
      const isCurrentSlot = !fb && i === pr.forgeSelectedTileIds.length;
      const expectedChar = pr.forgeExpectedChars[i];
      const slotMatches = Boolean(fb && tile && tile.char === expectedChar);
      const slotWrong = Boolean(fb && (!tile || tile.char !== expectedChar));

      g.save();
      // Sílaba Romaji encima de cada ranura (ej. MI | ZU)
      if (showSyllables && pr.forgeSlotLabels[i]) {
        g.fillStyle = slotMatches
          ? palette.secondary
          : slotWrong
          ? palette.danger
          : isCurrentSlot
          ? palette.primary
          : palette.textMuted;
        g.font = '700 11.5px "Plus Jakarta Sans", sans-serif';
        g.textAlign = 'center';
        g.textBaseline = 'bottom';
        g.fillText(pr.forgeSlotLabels[i].toUpperCase(), sx + slotSize / 2, slotsY - 4);
      }

      drawRoundedRect(g, sx, slotsY, slotSize, slotSize, 12);
      g.fillStyle = slotMatches
        ? palette.secondarySoft
        : slotWrong
        ? palette.dangerSoft
        : tile
        ? palette.surface
        : palette.surfaceLow;
      g.fill();
      g.lineWidth = isCurrentSlot ? 2.4 : fb ? 2 : 1.4;
      g.strokeStyle = slotMatches
        ? palette.secondary
        : slotWrong
        ? palette.danger
        : isCurrentSlot
        ? palette.primary
        : palette.talismanBorder;
      g.stroke();

      g.textAlign = 'center';
      g.textBaseline = 'middle';
      if (tile) {
        g.fillStyle = slotMatches ? palette.secondary : slotWrong ? palette.danger : palette.text;
        g.font = `700 ${Math.max(18, Math.floor(slotSize * 0.52))}px "Noto Sans JP", "Noto Serif JP", sans-serif`;
        g.fillText(tile.char, sx + slotSize / 2, slotsY + slotSize / 2 + 1);
      } else {
        g.fillStyle = palette.outlineStrong;
        g.font = '600 16px "Plus Jakarta Sans", sans-serif';
        g.fillText('_', sx + slotSize / 2, slotsY + slotSize / 2);
      }
      g.restore();
    }

    // Sub-zona inferior: Tarjeta visual con ICONO + SIGNIFICADO al completar, o bandeja de fichas Kana
    const trayTop = slotsY + slotSize + 12;
    if (fb) {
      const revealBoxW = Math.min(w - 28, 480);
      const revealBoxX = x + (w - revealBoxW) / 2;
      const revealBoxH = fb.accidentalWord ? 86 : 74;
      const revealBoxY = trayTop;

      g.save();
      drawRoundedRect(g, revealBoxX, revealBoxY, revealBoxW, revealBoxH, 15);
      g.fillStyle = fb.kind === 'hit' ? palette.secondarySoft : palette.surface;
      g.fill();
      g.lineWidth = 2;
      g.strokeStyle = fb.kind === 'hit' ? palette.secondary : palette.talismanBorder;
      g.stroke();

      // Gran icono visual del significado (ej. 💧 para みず)
      const icoSize = 54;
      const icoX = revealBoxX + 12;
      const icoY = revealBoxY + (revealBoxH - icoSize) / 2;
      drawRoundedRect(g, icoX, icoY, icoSize, icoSize, 13);
      g.fillStyle = palette.surface;
      g.fill();
      g.lineWidth = 1.6;
      g.strokeStyle = palette.secondary;
      g.stroke();

      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.font = '34px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';
      g.fillText(target.emoji, icoX + icoSize / 2, icoY + icoSize / 2 + 2);

      // Palabra japonesa + Romaji + Significado claro en español
      const textX = icoX + icoSize + 14;
      g.textAlign = 'left';
      g.fillStyle = palette.secondary;
      g.font = `700 ${isNarrow ? 18 : 22}px "Noto Sans JP", "Noto Serif JP", sans-serif`;
      const kanaLabel = fb.kind === 'hit' ? target.kana : `✓ ${target.kana}`;
      g.fillText(kanaLabel, textX, revealBoxY + 24);
      const kanaW = g.measureText(kanaLabel).width;

      // Pill Romaji al lado
      g.font = '700 11.5px "Plus Jakarta Sans", sans-serif';
      const rW = g.measureText(target.romaji).width + 14;
      drawRoundedRect(g, textX + kanaW + 8, revealBoxY + 14, rW, 20, 10);
      g.fillStyle = palette.primarySoft;
      g.fill();
      g.fillStyle = palette.primary;
      g.textAlign = 'center';
      g.fillText(target.romaji, textX + kanaW + 8 + rW / 2, revealBoxY + 24.5);

      // Significado destacado
      g.textAlign = 'left';
      g.fillStyle = palette.text;
      g.font = `700 ${isNarrow ? 14 : 16}px "Plus Jakarta Sans", sans-serif`;
      g.fillText(`Significado: ${target.meaning}`, textX, revealBoxY + 50);

      // Si accidentalmente formó otra palabra real, mostrarla también!
      if (fb.accidentalWord) {
        g.fillStyle = palette.tertiary;
        g.font = '600 10.5px "Plus Jakarta Sans", sans-serif';
        g.fillText(
          `✨ Bonus: «${fb.accidentalWord.kana}» es ${fb.accidentalWord.emoji} ${fb.accidentalWord.meaning} (${fb.accidentalWord.romaji})`,
          textX,
          revealBoxY + 71
        );
      }
      g.restore();

      // Botón rápido para volver a escuchar la palabra revelada
      this.drawInteractiveButton(g, palette, {
        id: 'pr-fg-replay-audio',
        x: revealBoxX + revealBoxW - 44,
        y: revealBoxY + (revealBoxH - 34) / 2,
        w: 34,
        h: 34,
        label: '🔊',
        variant: 'secondary',
        onClick: () => this.loop.practiceSpeakCurrent(),
      });

      const btnY = y + h - 44;
      if (fb.kind === 'miss') {
        const halfBtn = (w - 38) / 2;
        this.drawInteractiveButton(g, palette, {
          id: 'pr-fg-retry',
          x: x + 14,
          y: btnY,
          w: halfBtn,
          h: 35,
          label: '↺ Reintentar forja (R)',
          variant: 'secondary',
          onClick: () => this.loop.practiceRetryCard(),
        });
        this.drawInteractiveButton(g, palette, {
          id: 'pr-fg-next',
          x: x + 14 + halfBtn + 10,
          y: btnY,
          w: halfBtn,
          h: 35,
          label: 'Siguiente palabra ›',
          variant: 'primary',
          onClick: () => this.loop.practiceNextCard(),
        });
      } else {
        this.drawInteractiveButton(g, palette, {
          id: 'pr-fg-next',
          x: x + w / 2 - 125,
          y: btnY,
          w: 250,
          h: 35,
          label: 'Forjar siguiente palabra › (Enter)',
          variant: 'primary',
          onClick: () => this.loop.practiceNextCard(),
        });
      }
      return;
    }

    // Bandeja de fichas Kana (2 filas limpias)
    if (pr.hintText) {
      g.save();
      g.fillStyle = palette.secondary;
      g.font = '600 11px "Plus Jakarta Sans", sans-serif';
      g.textAlign = 'center';
      g.fillText(pr.hintText, x + w / 2, trayTop + 2);
      g.restore();
    }

    const tilesStartY = trayTop + (pr.hintText ? 16 : 4);
    const tiles = pr.forgeTiles;
    const cols = tiles.length <= 6 ? 3 : tiles.length <= 8 ? 4 : 5;
    const rows = Math.ceil(tiles.length / cols);
    const tGap = 8;
    const tPad = 16;
    const tW = (w - tPad * 2 - tGap * (cols - 1)) / cols;
    const tH = Math.max(40, Math.min(54, (y + h - tilesStartY - 14 - tGap * (rows - 1)) / Math.max(1, rows)));

    tiles.forEach((tile, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const bx = x + tPad + col * (tW + tGap);
      const by = tilesStartY + row * (tH + tGap);
      const boxId = `pr-tile-${tile.tileId}`;
      const hovered = !tile.used && this.hoveredId === boxId;

      if (!tile.used) {
        this.hitBoxes.push({
          id: boxId,
          x: bx,
          y: by,
          w: tW,
          h: tH,
          onClick: () => this.loop.practiceTapForgeTile(tile.tileId),
        });
      }

      g.save();
      if (tile.used) {
        g.globalAlpha = 0.28;
      } else if (hovered) {
        g.shadowColor = palette.shadow;
        g.shadowBlur = 8;
        g.shadowOffsetY = 2;
      }
      drawRoundedRect(g, bx, by, tW, tH, 12);
      g.fillStyle = hovered ? palette.secondarySoft : palette.surface;
      g.fill();
      g.lineWidth = hovered ? 2 : 1.2;
      g.strokeStyle = hovered ? palette.secondary : palette.outline;
      g.stroke();
      g.shadowBlur = 0;

      // Atajo numérico 1..9, 0
      g.fillStyle = palette.textMuted;
      g.font = '600 9.5px "Plus Jakarta Sans", sans-serif';
      g.textAlign = 'left';
      g.textBaseline = 'top';
      g.fillText(idx < 9 ? String(idx + 1) : '0', bx + 7, by + 5);

      // Carácter Kana
      g.fillStyle = hovered ? palette.secondary : palette.text;
      g.font = `700 ${isNarrow ? 20 : 23}px "Noto Sans JP", "Noto Serif JP", sans-serif`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(tile.char, bx + tW / 2, by + tH / 2 + 1);
      g.restore();
    });
  }

  /** Resumen final de la Prueba de 10 Sellos */
  private renderPracticeWarmupSummary(
    g: CanvasRenderingContext2D,
    palette: ThemePalette,
    pr: PracticeSessionState,
    x: number,
    y: number,
    w: number,
    h: number,
    isNarrow: boolean
  ): void {
    const sum = pr.warmupSummary;
    if (!sum) return;
    const cx = x + w / 2;

    g.save();
    drawRoundedRect(g, x, y, w, h, 18);
    g.fillStyle = palette.surface;
    g.fill();
    g.lineWidth = 2.2;
    g.strokeStyle = palette.secondary;
    g.stroke();

    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = '36px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';
    g.fillText(sum.rankEmoji, cx, y + 36);

    g.fillStyle = palette.secondary;
    g.font = '700 11px "Plus Jakarta Sans", sans-serif';
    g.fillText('PRUEBA DE 10 SELLOS COMPLETADA', cx, y + 66);

    g.fillStyle = palette.text;
    g.font = `700 ${isNarrow ? 19 : 23}px "Noto Serif JP", "Plus Jakarta Sans", sans-serif`;
    g.fillText(sum.rankTitle, cx, y + 92);

    // 3 métricas en cajitas
    const stats = [
      { label: 'Precisión', value: `${sum.accuracyPct}% (${sum.correctCount}/${sum.totalSeals})` },
      { label: 'Velocidad media', value: `${sum.avgSecPerSeal.toFixed(1)} s/sello` },
      { label: 'Mejor Racha', value: `x${sum.bestStreak} · +${sum.xpEarned} XP` },
    ];
    const sGap = 10;
    const sW = (w - 32 - sGap * 2) / 3;
    const sY = y + 116;
    const sH = 54;
    stats.forEach((st, i) => {
      const sx = x + 16 + i * (sW + sGap);
      drawRoundedRect(g, sx, sY, sW, sH, 12);
      g.fillStyle = palette.surfaceLow;
      g.fill();
      g.strokeStyle = palette.outline;
      g.lineWidth = 1;
      g.stroke();

      g.fillStyle = palette.textMuted;
      g.font = '600 10px "Plus Jakarta Sans", sans-serif';
      g.fillText(st.label, sx + sW / 2, sY + 18);

      g.fillStyle = i === 0 ? palette.secondary : palette.text;
      g.font = `700 ${isNarrow ? 11.5 : 13.5}px "Plus Jakarta Sans", sans-serif`;
      g.fillText(st.value, sx + sW / 2, sY + 38);
    });
    g.restore();

    const btnY = y + h - 54;
    const bGap = 8;
    const bW = (w - 32 - bGap * 2) / 3;

    this.drawInteractiveButton(g, palette, {
      id: 'pr-sum-again',
      x: x + 16,
      y: btnY,
      w: bW,
      h: 40,
      label: '🔁 Otra serie',
      variant: 'secondary',
      onClick: () => this.loop.practiceRestartWarmup(),
    });

    this.drawInteractiveButton(g, palette, {
      id: 'pr-sum-temple',
      x: x + 16 + bW + bGap,
      y: btnY,
      w: bW,
      h: 40,
      label: '⛩️ ¡Exorcizar!',
      variant: 'primary',
      onClick: () => this.loop.practiceLaunchRealTemple(),
    });

    this.drawInteractiveButton(g, palette, {
      id: 'pr-sum-setup',
      x: x + 16 + (bW + bGap) * 2,
      y: btnY,
      w: bW,
      h: 40,
      label: '⚙ Dojo',
      variant: 'ghost',
      onClick: () => this.loop.openPracticeSetup(),
    });
  }

  /**
   * Muñeco geométrico de entrenamiento del Dojo (Makiwara / poste de paja con cuerda shimenawa
   * y talismán objetivo). Reacciona con brillo dorado al sellar o bamboleo suave al fallar.
   */
  private drawTrainingDummy(
    g: CanvasRenderingContext2D,
    palette: ThemePalette,
    cx: number,
    cy: number,
    scale: number,
    hitAnim: number,
    wobble: number
  ): void {
    g.save();
    const tilt = wobble > 0 ? Math.sin(wobble * Math.PI * 3) * 0.16 * wobble : 0;
    const recoil = hitAnim > 0 ? Math.sin(hitAnim * Math.PI) * 6 : 0;
    g.translate(cx + recoil, cy + 32 * scale);
    g.rotate(tilt);
    g.scale(scale, scale);
    g.translate(0, -32);

    // Base de piedra zen
    drawRoundedRect(g, -26, 22, 52, 12, 5);
    g.fillStyle = palette.outlineStrong;
    g.fill();

    // Poste central de madera
    drawRoundedRect(g, -9, -30, 18, 56, 5);
    g.fillStyle = palette.mode === 'dark' ? '#6D4C3D' : '#8D6E63';
    g.fill();
    g.strokeStyle = palette.text;
    g.lineWidth = 1.4;
    g.stroke();

    // Brazos de madera cruzados
    drawRoundedRect(g, -30, -10, 60, 8, 4);
    g.fillStyle = palette.mode === 'dark' ? '#6D4C3D' : '#8D6E63';
    g.fill();
    g.stroke();

    // Cuerpo de paja atado (Makiwara)
    drawRoundedRect(g, -18, -22, 36, 36, 9);
    g.fillStyle = hitAnim > 0 ? palette.secondarySoft : palette.tertiarySoft;
    g.fill();
    g.lineWidth = 2;
    g.strokeStyle = hitAnim > 0 ? palette.secondary : palette.talismanBorder;
    g.stroke();

    // Bandas de cuerda atando la paja
    g.strokeStyle = palette.talismanBorder;
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(-17, -10);
    g.lineTo(17, -10);
    g.moveTo(-17, 4);
    g.lineTo(17, 4);
    g.stroke();

    // Cabeza de paja con pañuelo de entrenamiento
    g.beginPath();
    g.arc(0, -34, 13, 0, Math.PI * 2);
    g.fillStyle = palette.tertiarySoft;
    g.fill();
    g.strokeStyle = palette.talismanBorder;
    g.lineWidth = 1.8;
    g.stroke();

    // Cinta roja/verde en la frente del poste
    g.fillStyle = palette.secondary;
    g.fillRect(-13, -38, 26, 5);

    // Papel Ofuda objetivo pegado en el pecho
    drawRoundedRect(g, -9, -18, 18, 26, 3);
    g.fillStyle = palette.talismanPaper;
    g.fill();
    g.lineWidth = 1.6;
    g.strokeStyle = hitAnim > 0 ? palette.secondary : palette.primary;
    g.stroke();

    g.fillStyle = hitAnim > 0 ? palette.secondary : palette.primary;
    g.font = '700 13px "Noto Serif JP", serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(hitAnim > 0 ? '封' : '練', 0, -4);

    // Aura de sello limpio al acertar
    if (hitAnim > 0) {
      g.beginPath();
      g.arc(0, -4, 24 + (1 - hitAnim) * 24, 0, Math.PI * 2);
      g.strokeStyle = palette.secondary;
      g.globalAlpha = hitAnim * 0.85;
      g.lineWidth = 3;
      g.stroke();
    }

    // Pequeña nubecita amable '?' si falló
    if (wobble > 0.15) {
      g.globalAlpha = Math.min(1, wobble * 1.4);
      g.fillStyle = palette.tertiary;
      g.font = '700 16px "Plus Jakarta Sans", sans-serif';
      g.fillText('？', 22, -40 - (1 - wobble) * 10);
    }

    g.restore();
  }

  /** Vuelo del talismán hacia el poste de entrenamiento en el Dojo (brota el icono de la palabra!) */
  private drawDojoStrikeAnimation(
    g: CanvasRenderingContext2D,
    palette: ThemePalette,
    fromX: number,
    fromY: number,
    toX: number,
    toY: number,
    elapsedSec: number,
    isForge: boolean,
    strikeEmoji?: string
  ): void {
    const flyDur = 0.34;
    g.save();
    if (elapsedSec <= flyDur) {
      const t = Math.min(1, elapsedSec / flyDur);
      const px = fromX + (toX - fromX) * t;
      const py = fromY + (toY - fromY) * t - Math.sin(t * Math.PI) * 28;

      g.strokeStyle = palette.secondary;
      g.globalAlpha = 0.5;
      g.lineWidth = 3.5;
      g.beginPath();
      g.moveTo(fromX, fromY);
      g.quadraticCurveTo((fromX + toX) / 2, fromY - 32, px, py);
      g.stroke();

      g.globalAlpha = 1;
      g.translate(px, py);
      g.rotate(t * Math.PI * 2.2);
      drawRoundedRect(g, -8, -13, 16, 26, 3);
      g.fillStyle = palette.talismanPaper;
      g.fill();
      g.lineWidth = 2;
      g.strokeStyle = palette.secondary;
      g.stroke();

      g.fillStyle = palette.secondary;
      g.font = '700 11px "Noto Serif JP", serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(isForge ? '印' : '封', 0, 1);
    } else {
      const burstT = Math.min(1, (elapsedSec - flyDur) / 0.7);
      const alpha = Math.max(0, 1 - burstT);
      for (let i = 0; i < 8; i++) {
        const ang = (Math.PI * 2 * i) / 8 + 0.25;
        const dist = 12 + burstT * 42;
        g.beginPath();
        g.arc(toX + Math.cos(ang) * dist, toY + Math.sin(ang) * dist, 3, 0, Math.PI * 2);
        g.fillStyle = i % 2 === 0 ? palette.secondary : palette.tertiary;
        g.globalAlpha = alpha;
        g.fill();
      }
      g.globalAlpha = alpha;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      if (strikeEmoji) {
        g.font = '26px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';
        g.fillText(strikeEmoji, toX, toY - 22 - burstT * 18);
      }
      g.fillStyle = palette.secondary;
      g.font = '800 12px "Plus Jakarta Sans", sans-serif';
      g.fillText(isForge ? '¡FORJADO!' : '💮 ¡DOMINADO!', toX, toY - (strikeEmoji ? 44 : 30) - burstT * 14);
    }
    g.restore();
  }

  // =========================================================================
  // 10. MODO DEVELAR PANELES 3×3 (COMBATE Y DOJO DE PRÁCTICA)
  // =========================================================================
  private renderBattlePanelBoard(
    g: CanvasRenderingContext2D,
    palette: ThemePalette,
    state: RuntimeGameState,
    board: PanelBoardState,
    x: number,
    y: number,
    w: number,
    h: number,
    isNarrow: boolean,
    reveal: RevealCinematicState | null
  ): void {
    const isReveal = Boolean(reveal);
    const isMissReveal = Boolean(reveal && reveal.kind !== 'hit');

    // Marco pergamino del tablero de 9 paneles
    g.save();
    drawRoundedRect(g, x, y, w, h, 18);
    g.fillStyle = palette.talismanPaper;
    g.fill();
    g.lineWidth = isReveal ? 2.4 : 2;
    g.strokeStyle = isMissReveal
      ? palette.danger
      : isReveal
      ? reveal?.isCrit || reveal?.yokaiDefeated
        ? palette.tertiary
        : palette.secondary
      : palette.talismanBorder;
    g.stroke();

    const topY = y + 10;
    const styleBadge = getPromptStyleBadge(board.promptStyle);
    const badgeColor =
      board.promptStyle === 'kanji'
        ? palette.primary
        : board.promptStyle === 'katakana' || board.promptStyle === 'kana_cross'
        ? palette.tertiary
        : palette.secondary;

    g.textBaseline = 'middle';
    g.textAlign = 'left';

    if (reveal) {
      // Cabecera de revelación tras acertar o agotarse tiempo/vidas: conserva el tablero de 9 paneles!
      const tgt = board.target;
      const kanjiPart = tgt.kanji && board.content === 'words' ? `${tgt.kanji} · ` : '';
      const headerTag = isMissReveal
        ? reveal.kind === 'timeout'
          ? '⏰ ¡TIEMPO AGOTADO! · EL PANEL CORRECTO ERA:'
          : '💥 ¡SIN ESPÍRITU! · EL PANEL CORRECTO ERA:'
        : reveal.yokaiDefeated
        ? `✨ ¡YOKAI EXORCIZADO! · +${reveal.gainedScore} pts`
        : reveal.isCrit
        ? `⚡ ¡SELLO CRÍTICO -${reveal.sealDamage}! · +${reveal.gainedScore} pts`
        : `💮 ¡CORRECTO! (-${reveal.sealDamage} SELLO) · +${reveal.gainedScore} pts`;

      g.fillStyle = isMissReveal ? palette.danger : reveal.isCrit ? palette.tertiary : palette.secondary;
      g.font = '700 10px "Plus Jakarta Sans", sans-serif';
      g.fillText(headerTag, x + 14, topY + 9);

      g.fillStyle = palette.text;
      g.font = `800 ${isNarrow ? 14 : 17}px "Noto Sans JP", "Plus Jakarta Sans", sans-serif`;
      const summaryLine =
        board.content === 'kana'
          ? `${tgt.kana}  (${tgt.romaji}) · ${tgt.meaning}`
          : `${tgt.emoji} ${kanjiPart}${tgt.kana} (${tgt.romaji}) — ${tgt.meaning}`;
      g.fillText(summaryLine, x + 14, topY + 31);
      g.restore();

      // Botón Siguiente › a la derecha de la cabecera
      const nextW = isNarrow ? 90 : 118;
      this.drawInteractiveButton(g, palette, {
        id: 'pn-reveal-next',
        x: x + w - nextW - 12,
        y: topY + 4,
        w: nextW,
        h: 34,
        label: reveal.spiritDepleted
          ? 'Resultado ›'
          : reveal.yokaiDefeated
          ? 'Avanzar ›'
          : 'Siguiente ›',
        variant: 'primary',
        onClick: () => this.loop.skipRevealCinematic(),
      });

      // Barra de tiempo para revisar los 9 nombres revelados
      const barY = topY + 46;
      const barH = 22;
      const progress = Math.max(0, Math.min(1, reveal.elapsedSec / Math.max(0.1, reveal.durationSec)));
      g.save();
      drawRoundedRect(g, x + 14, barY, w - 28, barH, 8);
      g.fillStyle = isMissReveal ? palette.dangerSoft : palette.secondarySoft;
      g.fill();

      drawRoundedRect(g, x + 14, barY, Math.max(8, (w - 28) * (1 - progress)), barH, 8);
      g.fillStyle = isMissReveal ? palette.danger : palette.secondary;
      g.globalAlpha = 0.22;
      g.fill();
      g.globalAlpha = 1;

      g.fillStyle = isMissReveal ? palette.danger : palette.secondary;
      g.font = `700 ${isNarrow ? 9.5 : 10.5}px "Plus Jakarta Sans", sans-serif`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(
        '📖 Todos los paneles revelados para repasar · Pulsa Siguiente o Enter',
        x + w / 2,
        barY + barH / 2 + 0.5
      );
      g.restore();

      // Cuadrícula 3×3 con TODOS los nombres revelados!
      const gridTop = barY + barH + 8;
      const gridH = y + h - gridTop - 10;
      this.drawHiddenPanelsGrid(
        g,
        palette,
        board,
        x + 14,
        gridTop,
        w - 28,
        gridH,
        isNarrow,
        true,
        () => this.loop.skipRevealCinematic()
      );
      return;
    }

    // Cabecera normal de búsqueda: palabra/letra objetivo arriba (Romaji -> Katakana -> Kanji)
    g.fillStyle = badgeColor;
    g.font = '700 10px "Plus Jakarta Sans", sans-serif';
    g.fillText(
      `🃏 ${styleBadge} · ENLAZA CON SU ${board.content === 'kana' ? 'LETRA' : 'DIBUJO'}`,
      x + 14,
      topY + 9
    );

    g.fillStyle = palette.text;
    const promptFontSize =
      board.promptStyle === 'kanji' || board.promptStyle === 'hiragana' || board.promptStyle === 'katakana'
        ? isNarrow
          ? 20
          : 24
        : isNarrow
        ? 18
        : 22;
    g.font = `800 ${promptFontSize}px "Noto Sans JP", "Plus Jakarta Sans", sans-serif`;
    const promptDisplay =
      board.romajiRevealed && board.promptStyle !== 'romaji'
        ? `${board.promptLabel}  (${board.target.romaji})`
        : board.promptLabel;
    g.fillText(promptDisplay, x + 14, topY + 31);

    if (board.hintText) {
      g.textAlign = 'right';
      g.fillStyle = palette.secondary;
      g.font = `600 ${isNarrow ? 9.5 : 11}px "Plus Jakarta Sans", sans-serif`;
      g.fillText(board.hintText, x + w - 14, topY + 31);
    }
    g.restore();

    // Fila de poderes (Audio, Romaji, Pista, Descartar 2)
    const barY = topY + 46;
    const barH = 26;
    const audioFree = state.audioChargesRemaining > 0;
    const penPct = Math.round(getEffectiveAudioPenalty(state) * 100);
    const btns = [
      {
        id: 'pn-audio',
        label: audioFree ? `🔊 Audio (${state.audioChargesRemaining})` : `🔊 +${penPct}%`,
        warn: !audioFree,
        onClick: () => this.loop.triggerAudioHint(),
      },
      {
        id: 'pn-romaji',
        label: `🔤 Romaji (${state.powers.romaji})`,
        warn: false,
        onClick: () => this.loop.usePowerRomaji(),
      },
      {
        id: 'pn-hint',
        label: `💡 Pista (${state.powers.hint})`,
        warn: false,
        onClick: () => this.loop.usePowerHint(),
      },
      {
        id: 'pn-discard',
        label: `✂️ -2 (${state.powers.discard})`,
        warn: false,
        onClick: () => this.loop.usePowerDiscard(),
      },
    ];
    const gap = 6;
    const bw = (w - 28 - gap * (btns.length - 1)) / btns.length;
    btns.forEach((b, i) => {
      const bx = x + 14 + i * (bw + gap);
      const hovered = this.hoveredId === b.id;
      this.hitBoxes.push({ id: b.id, x: bx, y: barY, w: bw, h: barH, onClick: b.onClick });
      g.save();
      drawRoundedRect(g, bx, barY, bw, barH, 8);
      g.fillStyle = b.warn
        ? hovered
          ? palette.dangerSoft
          : palette.tertiarySoft
        : hovered
        ? palette.primarySoft
        : palette.surface;
      g.fill();
      g.lineWidth = hovered ? 1.5 : 1;
      g.strokeStyle = b.warn ? palette.tertiary : hovered ? palette.primary : palette.outline;
      g.stroke();

      g.fillStyle = b.warn ? palette.tertiary : hovered ? palette.primary : palette.text;
      g.font = `700 ${isNarrow ? 9.5 : 10.5}px "Plus Jakarta Sans", sans-serif`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(b.label, bx + bw / 2, barY + barH / 2 + 0.5);
      g.restore();
    });

    // Cuadrícula 3×3 de 9 paneles con sus dibujos visibles desde el inicio
    const gridTop = barY + barH + 8;
    const gridH = y + h - gridTop - 10;
    this.drawHiddenPanelsGrid(
      g,
      palette,
      board,
      x + 14,
      gridTop,
      w - 28,
      gridH,
      isNarrow,
      false,
      (idx) => this.loop.selectPanel(idx)
    );
  }

  private renderPracticePanelsCard(
    g: CanvasRenderingContext2D,
    palette: ThemePalette,
    pr: PracticeSessionState,
    board: PanelBoardState,
    x: number,
    y: number,
    w: number,
    h: number,
    isNarrow: boolean
  ): void {
    const fb = pr.feedback;

    g.save();
    drawRoundedRect(g, x, y, w, h, 18);
    g.fillStyle = palette.talismanPaper;
    g.fill();
    g.lineWidth = 2;
    g.strokeStyle = fb ? palette.secondary : palette.talismanBorder;
    g.stroke();

    const topY = y + 10;
    const styleBadge = getPromptStyleBadge(board.promptStyle);
    g.textBaseline = 'middle';
    g.textAlign = 'left';
    g.fillStyle = palette.secondary;
    g.font = '700 10px "Plus Jakarta Sans", sans-serif';
    g.fillText(`🃏 DOJO PANELES · ${styleBadge}`, x + 14, topY + 9);

    g.fillStyle = palette.text;
    g.font = `800 ${isNarrow ? 18 : 22}px "Noto Sans JP", "Plus Jakarta Sans", sans-serif`;
    const showRom = (pr.showRomajiAid || Boolean(fb)) && board.promptStyle !== 'romaji';
    const promptTxt = showRom ? `${board.promptLabel}  (${board.target.romaji})` : board.promptLabel;
    g.fillText(promptTxt, x + 14, topY + 31);

    if (board.hintText && !fb) {
      g.textAlign = 'right';
      g.fillStyle = palette.secondary;
      g.font = `600 ${isNarrow ? 9.5 : 11}px "Plus Jakarta Sans", sans-serif`;
      g.fillText(board.hintText, x + w - 14, topY + 31);
    }
    g.restore();

    const barY = topY + 46;
    const barH = 26;
    if (fb) {
      g.save();
      drawRoundedRect(g, x + 14, barY, w - 28, barH, 9);
      g.fillStyle = palette.secondarySoft;
      g.fill();
      g.strokeStyle = palette.secondary;
      g.lineWidth = 1.4;
      g.stroke();

      g.fillStyle = palette.secondary;
      g.font = `700 ${isNarrow ? 10 : 11.5}px "Plus Jakarta Sans", sans-serif`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(fb.message, x + w / 2, barY + barH / 2 + 0.5);
      g.restore();
    } else {
      const tools = [
        { id: 'pr-pn-audio', label: '🔊 Escuchar (Gratis)', active: false, onClick: () => this.loop.practiceSpeakCurrent() },
        { id: 'pr-pn-hint', label: '💡 Pista (H)', active: board.hintRevealed, onClick: () => this.loop.practiceHintPanel() },
        {
          id: 'pr-pn-romaji',
          label: pr.showRomajiAid ? '👁️ Romaji: ON' : '👁️ Ver Romaji (R)',
          active: pr.showRomajiAid,
          onClick: () => this.loop.practiceToggleRomaji(),
        },
      ];
      const gap = 6;
      const tw = (w - 28 - gap * 2) / 3;
      tools.forEach((t, i) => {
        const tx = x + 14 + i * (tw + gap);
        const hovered = this.hoveredId === t.id;
        this.hitBoxes.push({ id: t.id, x: tx, y: barY, w: tw, h: barH, onClick: t.onClick });
        g.save();
        drawRoundedRect(g, tx, barY, tw, barH, 8);
        g.fillStyle = t.active ? palette.secondarySoft : hovered ? palette.surfaceHover : palette.surface;
        g.fill();
        g.lineWidth = t.active ? 1.6 : 1;
        g.strokeStyle = t.active || hovered ? palette.secondary : palette.outline;
        g.stroke();

        g.fillStyle = t.active || hovered ? palette.secondary : palette.text;
        g.font = `700 ${isNarrow ? 9.5 : 10.5}px "Plus Jakarta Sans", sans-serif`;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText(t.label, tx + tw / 2, barY + barH / 2 + 0.5);
        g.restore();
      });
    }

    const footerReserve = fb ? 44 : 10;
    const gridTop = barY + barH + 8;
    const gridH = y + h - gridTop - footerReserve;

    this.drawHiddenPanelsGrid(
      g,
      palette,
      board,
      x + 14,
      gridTop,
      w - 28,
      gridH,
      isNarrow,
      Boolean(fb),
      (idx) => this.loop.practiceSelectPanel(idx)
    );

    if (fb) {
      this.drawInteractiveButton(g, palette, {
        id: 'pr-pn-next',
        x: x + w / 2 - 125,
        y: y + h - 40,
        w: 250,
        h: 34,
        label: 'Nuevos 9 paneles › (Enter)',
        variant: 'primary',
        onClick: () => this.loop.practiceNextCard(),
      });
    }
  }

  /**
   * Cuadrícula 3×3 de 9 paneles:
   * Cada panel muestra SIEMPRE su dibujo (o letra Kana) sin temporizador de memorización;
   * su significado/lectura y si es correcto o erróneo solo se revelan al enlazarlo.
   */
  private drawHiddenPanelsGrid(
    g: CanvasRenderingContext2D,
    palette: ThemePalette,
    board: PanelBoardState,
    x: number,
    y: number,
    w: number,
    h: number,
    isNarrow: boolean,
    revealAll: boolean,
    onSelect: (index: number) => void
  ): void {
    const gap = isNarrow ? 6 : 8;
    const cellW = (w - gap * 2) / 3;
    const cellH = Math.max(44, (h - gap * 2) / 3);
    const isKana = board.content === 'kana';

    board.tiles.forEach((tile, idx) => {
      const col = idx % 3;
      const row = Math.floor(idx / 3);
      const bx = x + col * (cellW + gap);
      const by = y + row * (cellH + gap);
      const boxId = `panel-tile-${idx}`;
      const isClickable = !revealAll && tile.status === 'hidden';
      const hovered = isClickable && this.hoveredId === boxId;

      if (isClickable) {
        this.hitBoxes.push({
          id: boxId,
          x: bx,
          y: by,
          w: cellW,
          h: cellH,
          onClick: () => onSelect(idx),
        });
      }

      const isTargetTile = tile.entry.id === board.target.id;
      const isCorrect = tile.status === 'correct' || (revealAll && isTargetTile);
      const isWrong = tile.status === 'wrong';
      const isDiscarded = tile.status === 'discarded';
      const isRevealed = revealAll || isCorrect || isWrong || isDiscarded;
      const pulse = 0.5 + 0.5 * Math.sin(this.animTime * 8);

      g.save();
      if (isDiscarded && !revealAll) {
        g.globalAlpha = 0.36;
      } else if (revealAll && !isCorrect && !isWrong) {
        g.globalAlpha = 0.9;
      } else if (hovered) {
        g.shadowColor = palette.shadow;
        g.shadowBlur = 8;
        g.shadowOffsetY = 2;
      }

      drawRoundedRect(g, bx, by, cellW, cellH, 11);
      if (isCorrect) {
        g.fillStyle = palette.secondarySoft;
        g.fill();
        g.lineWidth = revealAll && tile.status !== 'correct' ? 2.4 + pulse * 1.1 : 2.5;
        g.strokeStyle = palette.secondary;
        g.stroke();
      } else if (isWrong) {
        g.fillStyle = palette.dangerSoft;
        g.fill();
        g.lineWidth = 2.2;
        g.strokeStyle = palette.danger;
        g.stroke();
      } else if (isDiscarded && !revealAll) {
        g.fillStyle = palette.surfaceLow;
        g.fill();
        g.lineWidth = 1;
        g.strokeStyle = palette.outline;
        g.stroke();
      } else {
        // Panel listo para enlazar (o revelado al final mostrando su nombre completo)
        g.fillStyle = hovered ? palette.primarySoft : palette.surface;
        g.fill();
        g.lineWidth = hovered ? 2 : 1.2;
        g.strokeStyle = hovered ? palette.primary : palette.outline;
        g.stroke();
      }
      g.shadowBlur = 0;

      // Número de atajo 1–9 o insignia de revelación (✓ / ✕ / ✂)
      g.textAlign = 'left';
      g.textBaseline = 'top';
      g.font = '700 9.5px "Plus Jakarta Sans", sans-serif';
      g.fillStyle = isCorrect
        ? palette.secondary
        : isWrong
        ? palette.danger
        : hovered
        ? palette.primary
        : palette.textMuted;
      g.fillText(
        isCorrect ? '✓' : isWrong ? '✕' : isDiscarded ? '✂' : String(idx + 1),
        bx + 7,
        by + 5
      );

      // Contenido central: SIEMPRE el dibujo (o letra Kana); al revelar muestra nombre + romaji
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      if (isKana) {
        g.fillStyle = isCorrect
          ? palette.secondary
          : isWrong
          ? palette.danger
          : hovered
          ? palette.primary
          : palette.text;
        g.font = `700 ${Math.min(24, Math.floor(cellH * (isRevealed ? 0.44 : 0.50)))}px "Noto Sans JP", "Noto Serif JP", sans-serif`;
        g.fillText(tile.entry.kana, bx + cellW / 2, isRevealed ? by + cellH * 0.40 : by + cellH * 0.53);
        if (isRevealed) {
          g.fillStyle = isWrong ? palette.danger : isCorrect ? palette.secondary : palette.text;
          g.font = '700 10px "Plus Jakarta Sans", sans-serif';
          g.fillText(
            `${tile.entry.romaji}${tile.entry.counterpart ? ` · ${tile.entry.counterpart}` : ''}`,
            bx + cellW / 2,
            by + cellH * 0.80
          );
        }
      } else {
        const emojiSize = Math.min(isNarrow ? 22 : 26, Math.floor(cellH * (isRevealed ? 0.40 : 0.56)));
        g.font = `${emojiSize}px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif`;
        g.fillText(tile.entry.emoji, bx + cellW / 2, isRevealed ? by + cellH * 0.34 : by + cellH * 0.54);
        if (isRevealed) {
          g.fillStyle = isCorrect ? palette.secondary : isWrong ? palette.danger : palette.text;
          g.font = `700 ${isNarrow ? 8.8 : 9.8}px "Plus Jakarta Sans", sans-serif`;
          const cap =
            tile.entry.meaning.length > 13
              ? `${tile.entry.meaning.slice(0, 12)}…`
              : tile.entry.meaning;
          g.fillText(cap, bx + cellW / 2, by + cellH * 0.67);

          g.fillStyle = isWrong ? palette.danger : palette.textMuted;
          g.font = `600 ${isNarrow ? 8 : 8.8}px "Plus Jakarta Sans", sans-serif`;
          const jpSub = tile.entry.kanji ? `${tile.entry.kanji} · ${tile.entry.romaji}` : tile.entry.romaji;
          g.fillText(jpSub, bx + cellW / 2, by + cellH * 0.87);
        }
      }

      g.restore();
    });
  }

  // =========================================================================
  // 11. SISTEMA VISUAL DE VIDAS / ESPÍRITU (CORAZONES, PELIGRO Y CURACIÓN)
  // =========================================================================

  /** Corazón vectorial nítido con brillo interior */
  private drawVectorHeart(
    g: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    size: number,
    filled: boolean,
    fillColor: string,
    strokeColor: string,
    emptyBg: string
  ): void {
    g.save();
    g.translate(cx, cy);
    const s = size;
    g.beginPath();
    g.moveTo(0, s * 0.72);
    g.bezierCurveTo(-s * 1.15, s * 0.05, -s * 1.05, -s * 0.88, -s * 0.42, -s * 0.88);
    g.bezierCurveTo(-s * 0.12, -s * 0.88, 0, -s * 0.52, 0, -s * 0.42);
    g.bezierCurveTo(0, -s * 0.52, s * 0.12, -s * 0.88, s * 0.42, -s * 0.88);
    g.bezierCurveTo(s * 1.05, -s * 0.88, s * 1.15, s * 0.05, 0, s * 0.72);
    g.closePath();

    g.fillStyle = filled ? fillColor : emptyBg;
    g.fill();
    g.lineWidth = filled ? 1.5 : 1.2;
    g.strokeStyle = strokeColor;
    g.stroke();

    if (filled) {
      // Pequeño brillo especular para aspecto de gema espiritual
      g.beginPath();
      g.arc(-s * 0.36, -s * 0.42, s * 0.17, 0, Math.PI * 2);
      g.fillStyle = 'rgba(255, 255, 255, 0.48)';
      g.fill();
    } else {
      // Grieta sutil en el corazón vacío para destacar la vida perdida
      g.strokeStyle = strokeColor;
      g.globalAlpha = 0.45;
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(-s * 0.12, -s * 0.35);
      g.lineTo(s * 0.1, -s * 0.02);
      g.lineTo(-s * 0.08, s * 0.25);
      g.stroke();
    }
    g.restore();
  }

  /**
   * Barra visual de vidas en el HUD:
   * - Corazones grandes con latido en peligro (1 vida), estallido al perder vida y brillo verde al curar.
   * - Devuelve la coordenada X final ocupada para centrar el resto del HUD sin solapes.
   */
  private drawSpiritHud(
    g: CanvasRenderingContext2D,
    palette: ThemePalette,
    state: RuntimeGameState,
    startX: number,
    cy: number,
    isNarrow: boolean,
    heartbeat: number
  ): number {
    const maxH = state.maxSpirit;
    const isCritical = state.spirit === 1;
    const isHealing = state.spiritAnimKind === 'heal' && state.spiritAnimSec >= 0;
    const isLosing = state.spiritAnimKind === 'loss' && state.spiritAnimSec >= 0;

    const heartR = isNarrow ? (maxH > 5 ? 6.5 : 8) : maxH > 6 ? 7.5 : 9.2;
    const step = heartR * 2.25;
    const heartFill = isCritical
      ? palette.danger
      : palette.mode === 'dark'
      ? '#FF6B6B'
      : '#D93025';
    const emptyBg = palette.mode === 'dark' ? 'rgba(255,255,255,0.06)' : 'rgba(29,27,24,0.06)';

    let cursorX = startX + heartR;
    for (let i = 0; i < maxH; i++) {
      const filled = i < state.spirit;
      const justHealed = isHealing && i >= state.spiritAnimPrevCount && i < state.spirit;
      const justLost = isLosing && i >= state.spirit && i < state.spiritAnimPrevCount;

      let scale = 1;
      let ox = 0;
      let oy = 0;

      if (isCritical && filled) {
        scale = 1 + heartbeat * 0.28;
      } else if (justHealed) {
        const t = Math.min(1, state.spiritAnimSec / 0.55);
        scale = 1 + Math.sin(t * Math.PI) * 0.45;
      } else if (justLost) {
        const t = Math.min(1, state.spiritAnimSec / 0.45);
        ox = Math.sin(t * Math.PI * 6) * 3.5 * (1 - t);
      }

      g.save();
      // Halo pulsante en peligro (1 vida) o halo esmeralda al curarse
      if (isCritical && filled) {
        g.beginPath();
        g.arc(cursorX, cy, heartR * (1.25 + heartbeat * 0.55), 0, Math.PI * 2);
        g.fillStyle = palette.danger;
        g.globalAlpha = 0.16 + heartbeat * 0.24;
        g.fill();
        g.globalAlpha = 1;
      } else if (justHealed) {
        const t = Math.min(1, state.spiritAnimSec / 1.1);
        g.beginPath();
        g.arc(cursorX, cy, heartR * (1.1 + t * 1.25), 0, Math.PI * 2);
        g.strokeStyle = palette.secondary;
        g.globalAlpha = Math.max(0, 1 - t) * 0.9;
        g.lineWidth = 2.4;
        g.stroke();
        g.globalAlpha = 1;
      }

      this.drawVectorHeart(
        g,
        cursorX + ox,
        cy + oy,
        heartR * scale,
        filled,
        justHealed ? palette.secondary : heartFill,
        filled ? (justHealed ? palette.secondary : palette.danger) : palette.outlineStrong,
        emptyBg
      );

      // Fragmentos saliendo disparados del corazón recién perdido
      if (justLost && state.spiritAnimSec < 0.75) {
        const st = state.spiritAnimSec / 0.75;
        for (let s = 0; s < 6; s++) {
          const ang = (Math.PI * 2 * s) / 6 + 0.3;
          const dist = 6 + st * 22;
          g.beginPath();
          g.arc(cursorX + Math.cos(ang) * dist, cy + Math.sin(ang) * dist, 2.2 * (1 - st), 0, Math.PI * 2);
          g.fillStyle = palette.danger;
          g.globalAlpha = Math.max(0, 1 - st);
          g.fill();
        }
      }
      g.restore();

      cursorX += step;
    }

    // Pill numérico claro (ej. "3/4") + insignia contextual ("⚠ ÚLTIMA VIDA" o "+1 ♥ CURADO")
    const pillX = cursorX - heartR + 4;
    const countText = `${state.spirit}/${maxH}`;
    g.save();
    g.font = '800 11px "Plus Jakarta Sans", sans-serif';
    const countW = g.measureText(countText).width + 12;
    drawRoundedRect(g, pillX, cy - 10, countW, 20, 10);
    g.fillStyle = isCritical
      ? palette.danger
      : isHealing
      ? palette.secondary
      : state.spirit === 2
      ? palette.tertiarySoft
      : palette.primarySoft;
    g.fill();

    g.fillStyle =
      isCritical || isHealing
        ? '#FFFFFF'
        : state.spirit === 2
        ? palette.tertiary
        : palette.primary;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(countText, pillX + countW / 2, cy + 0.5);

    let endX = pillX + countW + 6;

    // Etiqueta llamativa en peligro o al curarse
    if (isHealing && state.spiritAnimDelta > 0) {
      const alpha = Math.min(1, Math.max(0, 1 - Math.max(0, state.spiritAnimSec - 1.1) / 0.65));
      const badgeTxt = isNarrow ? `+${state.spiritAnimDelta}♥` : `+${state.spiritAnimDelta} ♥ CURADO`;
      g.globalAlpha = alpha;
      g.font = '800 10px "Plus Jakarta Sans", sans-serif';
      const bw = g.measureText(badgeTxt).width + 12;
      drawRoundedRect(g, endX, cy - 10, bw, 20, 10);
      g.fillStyle = palette.secondarySoft;
      g.fill();
      g.lineWidth = 1.4;
      g.strokeStyle = palette.secondary;
      g.stroke();
      g.fillStyle = palette.secondary;
      g.fillText(badgeTxt, endX + bw / 2, cy + 0.5);
      endX += bw + 6;
    } else if (isCritical) {
      const warnTxt = isNarrow ? '⚠ PELIGRO' : '⚠ ÚLTIMA VIDA';
      g.globalAlpha = 0.72 + heartbeat * 0.28;
      g.font = '800 10px "Plus Jakarta Sans", sans-serif';
      const bw = g.measureText(warnTxt).width + 12;
      drawRoundedRect(g, endX, cy - 10, bw, 20, 10);
      g.fillStyle = palette.dangerSoft;
      g.fill();
      g.lineWidth = 1.5;
      g.strokeStyle = palette.danger;
      g.stroke();
      g.fillStyle = palette.danger;
      g.fillText(warnTxt, endX + bw / 2, cy + 0.5);
      endX += bw + 6;
    }

    g.restore();
    return endX;
  }

  /** Aura detrás del Monje: pilar verde de curación o pulso carmesí en peligro (1 vida) */
  private drawMonkSpiritAuraBack(
    g: CanvasRenderingContext2D,
    palette: ThemePalette,
    state: RuntimeGameState,
    monkX: number,
    charY: number,
    heartbeat: number
  ): void {
    g.save();
    if (state.spiritAnimKind === 'heal' && state.spiritAnimSec >= 0) {
      const t = Math.min(1, state.spiritAnimSec / GAME_CONFIG.SPIRIT_HEAL_ANIM_SEC);
      const alpha = Math.max(0, 1 - t);
      // Pilar de luz curativa esmeralda
      const grad = g.createLinearGradient(monkX, charY - 64, monkX, charY + 42);
      grad.addColorStop(0, 'rgba(59, 100, 76, 0)');
      grad.addColorStop(0.5, palette.mode === 'dark' ? 'rgba(143, 199, 164, 0.38)' : 'rgba(59, 100, 76, 0.28)');
      grad.addColorStop(1, 'rgba(59, 100, 76, 0)');
      g.fillStyle = grad;
      g.globalAlpha = alpha;
      g.fillRect(monkX - 28, charY - 64, 56, 104);

      // Onda de sanación expansiva
      g.beginPath();
      g.arc(monkX, charY, 24 + t * 44, 0, Math.PI * 2);
      g.strokeStyle = palette.secondary;
      g.lineWidth = 3;
      g.globalAlpha = alpha * 0.85;
      g.stroke();
    } else if (state.spirit === 1) {
      // Anillo de alerta pulsante alrededor del monje al borde de perder
      g.beginPath();
      g.arc(monkX, charY, 34 + heartbeat * 10, 0, Math.PI * 2);
      g.strokeStyle = palette.danger;
      g.lineWidth = 2 + heartbeat * 1.6;
      g.globalAlpha = 0.24 + heartbeat * 0.42;
      g.stroke();
    }
    g.restore();
  }

  /** Mini-barra de vida bajo los pies del Monje + partículas de curación / etiqueta de peligro */
  private drawMonkSpiritOverlay(
    g: CanvasRenderingContext2D,
    palette: ThemePalette,
    state: RuntimeGameState,
    monkX: number,
    charY: number,
    floorY: number,
    isNarrow: boolean,
    heartbeat: number
  ): void {
    g.save();
    // Mini-barra de segmentos de vida justo debajo del Monje (siempre visible en la arena)
    const segCount = state.maxSpirit;
    const barW = Math.min(isNarrow ? 64 : 84, Math.max(48, segCount * 14));
    const barH = 7;
    const barX = monkX - barW / 2;
    const barY = floorY + 7;
    const segGap = 2.5;
    const segW = (barW - segGap * (segCount - 1)) / Math.max(1, segCount);

    const activeColor =
      state.spirit === 1
        ? palette.danger
        : state.spirit === 2
        ? palette.tertiary
        : palette.secondary;

    for (let i = 0; i < segCount; i++) {
      const sx = barX + i * (segW + segGap);
      drawRoundedRect(g, sx, barY, segW, barH, 3);
      g.fillStyle = i < state.spirit ? activeColor : palette.surfaceLow;
      g.fill();
      g.lineWidth = 0.9;
      g.strokeStyle = i < state.spirit ? activeColor : palette.outlineStrong;
      g.stroke();
    }

    // Alerta flotante sobre el Monje cuando está a 1 vida
    if (state.spirit === 1 && state.spiritAnimKind !== 'heal') {
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.globalAlpha = 0.72 + heartbeat * 0.28;
      g.fillStyle = palette.danger;
      g.font = '800 10.5px "Plus Jakarta Sans", sans-serif';
      g.fillText('⚠ 1 VIDA', monkX, charY - 46 - heartbeat * 2.5);
      g.globalAlpha = 1;
    }

    // Partículas ascendentes y texto flotante al curarse (+1 ♥ / +2 ♥)
    if (state.spiritAnimKind === 'heal' && state.spiritAnimSec >= 0) {
      const t = Math.min(1, state.spiritAnimSec / GAME_CONFIG.SPIRIT_HEAL_ANIM_SEC);
      const alpha = Math.max(0, 1 - Math.max(0, t - 0.35) / 0.65);

      for (let i = 0; i < 8; i++) {
        const seed = (i / 8) * Math.PI * 2;
        const px = monkX + Math.cos(seed + t * 2) * (18 + (i % 3) * 8);
        const py = charY + 26 - t * (58 + (i % 3) * 14);
        g.globalAlpha = alpha * 0.9;
        g.fillStyle = i % 2 === 0 ? palette.secondary : palette.tertiary;
        g.font = '700 12px "Plus Jakarta Sans", sans-serif';
        g.textAlign = 'center';
        g.fillText(i % 2 === 0 ? '+' : '♥', px, py);
      }

      g.globalAlpha = alpha;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillStyle = palette.secondary;
      g.font = '800 14px "Plus Jakarta Sans", sans-serif';
      g.fillText(
        `✨ +${Math.max(1, state.spiritAnimDelta)} ♥ CURADO`,
        monkX,
        charY - 46 - t * 20
      );
    }

    // Corazón roto flotante si perdió vida sin cinemática de ataque completa
    if (state.spiritAnimKind === 'loss' && state.spiritAnimSec >= 0 && state.spiritAnimSec < 1.1) {
      const lt = state.spiritAnimSec / 1.1;
      g.globalAlpha = Math.max(0, 1 - lt);
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.font = '18px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';
      g.fillText('💔', monkX + 26, charY - 30 - lt * 18);
    }

    g.restore();
  }

  /** Viñeta pulsante suave en los 4 bordes del lienzo al quedar 1 sola vida */
  private drawCriticalDangerVignette(g: CanvasRenderingContext2D, palette: ThemePalette): void {
    const hb =
      Math.pow(Math.max(0, Math.sin(this.animTime * 4.6)), 4) +
      0.55 * Math.pow(Math.max(0, Math.sin(this.animTime * 4.6 - 0.85)), 4);
    const edgeAlpha = 0.08 + Math.min(1, hb) * 0.14;
    const edge = 28;

    g.save();
    const topGrad = g.createLinearGradient(0, 0, 0, edge);
    topGrad.addColorStop(0, palette.danger);
    topGrad.addColorStop(1, 'rgba(198, 40, 40, 0)');
    g.globalAlpha = edgeAlpha;
    g.fillStyle = topGrad;
    g.fillRect(0, 0, this.width, edge);

    const botGrad = g.createLinearGradient(0, this.height, 0, this.height - edge);
    botGrad.addColorStop(0, palette.danger);
    botGrad.addColorStop(1, 'rgba(198, 40, 40, 0)');
    g.fillStyle = botGrad;
    g.fillRect(0, this.height - edge, this.width, edge);

    const leftGrad = g.createLinearGradient(0, 0, edge, 0);
    leftGrad.addColorStop(0, palette.danger);
    leftGrad.addColorStop(1, 'rgba(198, 40, 40, 0)');
    g.fillStyle = leftGrad;
    g.fillRect(0, 0, edge, this.height);

    const rightGrad = g.createLinearGradient(this.width, 0, this.width - edge, 0);
    rightGrad.addColorStop(0, palette.danger);
    rightGrad.addColorStop(1, 'rgba(198, 40, 40, 0)');
    g.fillStyle = rightGrad;
    g.fillRect(this.width - edge, 0, edge, this.height);

    // Marco interior fino carmesí
    g.globalAlpha = edgeAlpha * 2.2;
    g.lineWidth = 3;
    g.strokeStyle = palette.danger;
    g.strokeRect(1.5, 1.5, this.width - 3, this.height - 3);
    g.restore();
  }

  // =========================================================================
  // 12. TIENDA DE BONIFICACIONES PRE-PARTIDA (SHOP)
  // =========================================================================
  private renderShop(
    g: CanvasRenderingContext2D,
    palette: ThemePalette,
    state: RuntimeGameState
  ): void {
    const cx = this.width / 2;
    const isNarrow = this.width < 560;
    const shop = this.loop.save.getShop();
    const cardW = Math.min(640, this.width - 24);
    const cardX = cx - cardW / 2;

    // Cabecera de la Tienda del Santuario
    g.save();
    drawRoundedRect(g, cx - 20, 14, 40, 40, 11);
    g.fillStyle = palette.tertiarySoft;
    g.fill();
    g.lineWidth = 2;
    g.strokeStyle = palette.tertiary;
    g.stroke();

    g.fillStyle = palette.tertiary;
    g.font = '700 20px "Noto Serif JP", serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('店', cx, 35);

    g.fillStyle = palette.text;
    g.font = `700 ${isNarrow ? 18 : 22}px "Noto Serif JP", "Plus Jakarta Sans", serif`;
    g.fillText('Tienda de Bonificaciones', cx, 69);

    g.fillStyle = palette.textMuted;
    g.font = `500 ${isNarrow ? 10 : 11.5}px "Plus Jakarta Sans", sans-serif`;
    g.fillText(
      'Canjea los puntos extra de tus logros y equipa ventajas antes de empezar la partida',
      cx,
      89
    );

    // Barra de saldo disponible y equipadas
    const balY = 104;
    const balH = 34;
    drawRoundedRect(g, cardX, balY, cardW, balH, 11);
    g.fillStyle = palette.secondarySoft;
    g.fill();
    g.lineWidth = 1.4;
    g.strokeStyle = palette.secondary;
    g.stroke();

    g.textAlign = 'left';
    g.fillStyle = palette.secondary;
    g.font = `800 ${isNarrow ? 11.5 : 13}px "Plus Jakarta Sans", sans-serif`;
    g.fillText(`🏮 Saldo disponible: ${shop.bonusPoints} pts`, cardX + 14, balY + balH / 2 + 0.5);

    g.textAlign = 'right';
    g.fillStyle = palette.text;
    g.font = `700 ${isNarrow ? 10.5 : 12}px "Plus Jakarta Sans", sans-serif`;
    g.fillText(
      `Equipadas: ${shop.equippedBonusIds.length}/${SHOP_BONUSES.length}`,
      cardX + cardW - 14,
      balY + balH / 2 + 0.5
    );
    g.restore();

    // Feedback temporal (ej. saldo insuficiente o equipada)
    const fbY = balY + balH + 6;
    if (state.feedback) {
      g.save();
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillStyle = state.feedback.kind === 'miss' ? palette.danger : palette.secondary;
      g.font = '700 11px "Plus Jakarta Sans", sans-serif';
      g.fillText(state.feedback.message, cx, fbY + 8);
      g.restore();
    }

    // Cuadrícula de 6 bonificaciones comprables (3x2 en escritorio, 2x3 en móvil)
    const gridY = fbY + 20;
    const cols = isNarrow ? 2 : 3;
    const rows = Math.ceil(SHOP_BONUSES.length / cols);
    const gap = isNarrow ? 8 : 10;
    const cellW = (cardW - gap * (cols - 1)) / cols;
    const footerH = isNarrow ? 128 : 112;
    const availH = this.height - gridY - footerH;
    const cellH = Math.max(88, Math.min(138, (availH - gap * (rows - 1)) / rows));

    SHOP_BONUSES.forEach((bonus, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const bx = cardX + col * (cellW + gap);
      const by = gridY + row * (cellH + gap);
      const boxId = `shop-bonus-${bonus.id}`;
      const equipped = shop.equippedBonusIds.includes(bonus.id);
      const affordable = shop.bonusPoints >= bonus.cost;
      const hovered = this.hoveredId === boxId;

      this.hitBoxes.push({
        id: boxId,
        x: bx,
        y: by,
        w: cellW,
        h: cellH,
        onClick: () => this.loop.toggleShopBonus(bonus.id),
      });

      g.save();
      if (!equipped && !affordable) {
        g.globalAlpha = 0.65;
      } else if (hovered || equipped) {
        g.shadowColor = palette.shadow;
        g.shadowBlur = 10;
        g.shadowOffsetY = 3;
      }

      drawRoundedRect(g, bx, by, cellW, cellH, 14);
      g.fillStyle = equipped
        ? palette.secondarySoft
        : hovered && affordable
        ? palette.talismanPaper
        : palette.surface;
      g.fill();
      g.lineWidth = equipped ? 2.4 : hovered && affordable ? 1.8 : 1.1;
      g.strokeStyle = equipped
        ? palette.secondary
        : hovered && affordable
        ? palette.tertiary
        : palette.outline;
      g.stroke();
      g.shadowBlur = 0;

      // Icono + Título
      g.textAlign = 'left';
      g.textBaseline = 'middle';
      g.font = `${isNarrow ? 18 : 22}px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif`;
      g.fillText(bonus.icon, bx + 11, by + 22);

      g.fillStyle = equipped ? palette.secondary : palette.text;
      g.font = `700 ${isNarrow ? 11 : 12.5}px "Plus Jakarta Sans", sans-serif`;
      g.fillText(bonus.name, bx + (isNarrow ? 36 : 40), by + 22);

      // Efecto principal
      g.fillStyle = equipped ? palette.secondary : palette.primary;
      g.font = `700 ${isNarrow ? 10 : 11}px "Plus Jakarta Sans", sans-serif`;
      g.fillText(bonus.shortEffect, bx + 11, by + (isNarrow ? 45 : 49));

      // Descripción (solo en escritorio si cabe)
      if (!isNarrow && cellH >= 115) {
        g.fillStyle = palette.textMuted;
        g.font = '500 10px "Plus Jakarta Sans", sans-serif';
        const desc =
          bonus.description.length > 36
            ? `${bonus.description.slice(0, 35)}…`
            : bonus.description;
        g.fillText(desc, bx + 11, by + 71);
      }

      // Pill inferior de estado / precio
      const pillH = 24;
      const pillY = by + cellH - pillH - 9;
      drawRoundedRect(g, bx + 10, pillY, cellW - 20, pillH, 8);
      if (equipped) {
        g.fillStyle = palette.secondary;
        g.fill();
        g.fillStyle = '#FFFFFF';
        g.font = '800 10px "Plus Jakarta Sans", sans-serif';
        g.textAlign = 'center';
        g.fillText(hovered ? '↩ Quitar (reembolsar)' : '✓ EQUIPADA', bx + cellW / 2, pillY + pillH / 2 + 0.5);
      } else if (affordable) {
        g.fillStyle = palette.tertiarySoft;
        g.fill();
        g.strokeStyle = palette.tertiary;
        g.lineWidth = 1;
        g.stroke();
        g.fillStyle = palette.tertiary;
        g.font = '800 10.5px "Plus Jakarta Sans", sans-serif';
        g.textAlign = 'center';
        g.fillText(`🏮 ${bonus.cost} pts · Equipar`, bx + cellW / 2, pillY + pillH / 2 + 0.5);
      } else {
        g.fillStyle = palette.surfaceLow;
        g.fill();
        g.fillStyle = palette.textMuted;
        g.font = '700 10px "Plus Jakarta Sans", sans-serif';
        g.textAlign = 'center';
        g.fillText(`🔒 ${bonus.cost} pts`, bx + cellW / 2, pillY + pillH / 2 + 0.5);
      }
      g.restore();
    });

    // Barra inferior para empezar inmediatamente la partida con las bonificaciones equipadas
    const launchLabelY = this.height - footerH + 14;
    g.save();
    g.fillStyle = palette.textMuted;
    g.font = '700 10px "Plus Jakarta Sans", sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(
      shop.equippedBonusIds.length > 0
        ? `⛩️ EMPEZAR PARTIDA CON ${shop.equippedBonusIds.length} BONIFICACIÓN(ES) ACTIVA(S):`
        : '⛩️ EMPEZAR PARTIDA DIRECTAMENTE:',
      cx,
      launchLabelY
    );
    g.restore();

    const launchY = launchLabelY + 14;
    const launchGap = 6;
    const launchModes: { id: string; label: string; mode: 'words' | 'kana' | 'panels_words' | 'panels_kana' }[] = [
      { id: 'shop-go-words', label: '🎴 Palabras', mode: 'words' },
      { id: 'shop-go-kana', label: 'あ Letras', mode: 'kana' },
      { id: 'shop-go-pwords', label: '🃏 Pan. Pal.', mode: 'panels_words' },
      { id: 'shop-go-pkana', label: '🀄 Pan. Let.', mode: 'panels_kana' },
    ];
    const lw = (cardW - launchGap * 3) / 4;
    launchModes.forEach((m, i) => {
      this.drawInteractiveButton(g, palette, {
        id: m.id,
        x: cardX + i * (lw + launchGap),
        y: launchY,
        w: lw,
        h: 36,
        label: m.label,
        variant: 'primary',
        onClick: () => this.loop.startNewRun(m.mode),
      });
    });

    this.drawInteractiveButton(g, palette, {
      id: 'shop-back-menu',
      x: cx - 120,
      y: launchY + 44,
      w: 240,
      h: 32,
      label: '← Volver al Menú principal',
      variant: 'ghost',
      onClick: () => this.loop.returnToMenu(),
    });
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
