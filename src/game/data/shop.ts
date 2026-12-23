import { GAME_CONFIG } from '../config';
import type { ShopBonusDef } from '../types';

/**
 * 6 Bonificaciones pre-partida comprables con los puntos extra
 * obtenidos de logros y desafíos en la Tienda del Santuario.
 * Se equipan antes de iniciar y se aplican al comenzar la siguiente expedición.
 */
export const SHOP_BONUSES: readonly ShopBonusDef[] = [
  {
    id: 'vitality-charm',
    name: 'Amuleto de Vitalidad',
    icon: '❤️',
    cost: GAME_CONFIG.SHOP_COST_VITALITY,
    shortEffect: '+1 ♥ Vida máx. y actual',
    description: 'Comienza la expedición con 1 corazón extra de Espíritu.',
    apply: (state) => {
      state.maxSpirit = Math.min(GAME_CONFIG.MAX_SPIRIT_CAP, state.maxSpirit + 1);
      state.spirit = Math.min(state.maxSpirit, state.spirit + 1);
    },
  },
  {
    id: 'serene-hourglass',
    name: 'Arena Serena',
    icon: '⏳',
    cost: GAME_CONFIG.SHOP_COST_HOURGLASS,
    shortEffect: '+3s tiempo por sello',
    description: 'Añade +3 segundos base a la barra de presión de cada yokai.',
    apply: (state) => {
      state.modifiers.baseTimeDeltaSec += 3;
    },
  },
  {
    id: 'initial-flame',
    name: 'Llama Inicial',
    icon: '🔥',
    cost: GAME_CONFIG.SHOP_COST_FLAME,
    shortEffect: 'Empiezas con Racha x2',
    description: 'Arranca en combo x2: ¡tu primer acierto ya prepara el crítico!',
    apply: (state) => {
      state.streak = Math.max(state.streak, 2);
      state.bestRunStreak = Math.max(state.bestRunStreak, state.streak);
    },
  },
  {
    id: 'monk-satchel',
    name: 'Mochila del Monje',
    icon: '🎒',
    cost: GAME_CONFIG.SHOP_COST_SATCHEL,
    shortEffect: '+2 a todos los poderes',
    description: 'Suma +2 cargas a Romaji, Pista y Descartar desde el inicio.',
    apply: (state) => {
      state.powers.romaji += 2;
      state.powers.hint += 2;
      state.powers.discard += 2;
    },
  },
  {
    id: 'purifying-ward',
    name: 'Sello Purificador',
    icon: '🛡️',
    cost: GAME_CONFIG.SHOP_COST_WARD,
    shortEffect: 'Escudo 1ª Maldición/sala',
    description: 'Anula la primera Maldición que recibirías en cada sala.',
    apply: (state) => {
      state.modifiers.firstCurseShieldPerRoom = true;
    },
  },
  {
    id: 'golden-blessing',
    name: 'Bendición Dorada',
    icon: '✨',
    cost: GAME_CONFIG.SHOP_COST_BLESSING,
    shortEffect: '+25% pts · +1 Audio gratis',
    description: 'Aumenta tus puntos en +25% y añade +1 audio gratis por yokai.',
    apply: (state) => {
      state.modifiers.scoreMultiplier = Number((state.modifiers.scoreMultiplier * 1.25).toFixed(2));
      state.modifiers.freeAudioChargesDelta += 1;
    },
  },
];
