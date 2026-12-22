import { GAME_CONFIG } from '../config';
import type { UpgradeDef } from '../types';

/**
 * Mejoras roguelike: cada carta modifica reglas reales de combate
 * e impone un trade-off táctico claro.
 */
export const ROGUELIKE_UPGRADES: readonly UpgradeDef[] = [
  {
    id: 'tinta-carmesi',
    name: 'Tinta Carmesí',
    jpName: '朱墨',
    icon: '🖌️',
    benefitText: 'La racha se activa en 2 aciertos y quita 3 sellos.',
    tradeoffText: 'Cada fallo suma +5% extra a la Maldición (-15%).',
    apply: (state) => {
      state.modifiers.streakThresholdDelta -= 1;
      state.modifiers.streakDamageDelta += 1;
      state.modifiers.curseReductionPerStackDelta += 0.05;
    },
  },
  {
    id: 'campana-templo',
    name: 'Campana del Templo',
    jpName: '梵鐘',
    icon: '🔔',
    benefitText: '+2 cargas gratis de Escuchar y penalización baja a +15%.',
    tradeoffText: '-2.5s al tiempo base por sello.',
    apply: (state) => {
      state.modifiers.freeAudioChargesDelta += 2;
      state.modifiers.extraAudioPenaltyDelta -= 0.10;
      state.modifiers.baseTimeDeltaSec -= 2.5;
    },
  },
  {
    id: 'incienso-sandalo',
    name: 'Incienso de Sándalo',
    jpName: '白檀',
    icon: '🪔',
    benefitText: '+4s al tiempo base y la Maldición solo resta -5% por fallo.',
    tradeoffText: '-1 Espíritu máximo y -1 carga gratis de audio.',
    apply: (state) => {
      state.modifiers.baseTimeDeltaSec += 4;
      state.modifiers.curseReductionPerStackDelta -= 0.05;
      state.modifiers.freeAudioChargesDelta -= 1;
      state.maxSpirit = Math.max(GAME_CONFIG.MIN_SPIRIT_CAP, state.maxSpirit - 1);
      state.spirit = Math.min(state.spirit, state.maxSpirit);
    },
  },
  {
    id: 'rosario-jade',
    name: 'Rosario de Jade',
    jpName: '翡翠数珠',
    icon: '📿',
    benefitText: '+1 Espíritu máximo y recuperas +2 de Espíritu ahora.',
    tradeoffText: 'Los siguientes yokais ganan +1 sello adicional.',
    apply: (state) => {
      state.maxSpirit = Math.min(GAME_CONFIG.MAX_SPIRIT_CAP, state.maxSpirit + 1);
      state.spirit = Math.min(state.maxSpirit, state.spirit + 2);
      state.modifiers.yokaiExtraSeals += 1;
    },
  },
  {
    id: 'sello-viento',
    name: 'Sello del Viento',
    jpName: '風札',
    icon: '🌪️',
    benefitText: 'Acertar en menos de 4.5s quita +1 sello relámpago.',
    tradeoffText: 'La barra de ataque del yokai avanza un 20% más rápido.',
    apply: (state) => {
      state.modifiers.quickSealThresholdSec = 4.5;
      state.modifiers.quickSealBonusDamage += 1;
      state.modifiers.attackSpeedMultiplier *= 1.2;
    },
  },
  {
    id: 'meditacion-silenciosa',
    name: 'Meditación Silenciosa',
    jpName: '黙禅',
    icon: '🪷',
    benefitText: '+1 Espíritu, +50% puntos y 1er fallo por sala sin Maldición.',
    tradeoffText: 'Sin audio gratis y Escuchar avanza +35% la barra.',
    apply: (state) => {
      state.spirit = Math.min(state.maxSpirit, state.spirit + 1);
      state.modifiers.scoreMultiplier *= 1.5;
      state.modifiers.firstCurseShieldPerRoom = true;
      state.modifiers.freeAudioChargesDelta -= 10; // Garantiza 0 cargas gratis
      state.modifiers.extraAudioPenaltyDelta += 0.10;
    },
  },
];
