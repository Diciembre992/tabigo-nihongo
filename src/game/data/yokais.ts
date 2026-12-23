import { GAME_CONFIG } from '../config';
import type { TempleDef, YokaiDef } from '../types';

/**
 * TEMPLO I · Santuario del Alba (Clásico)
 * 3 yokais normales (2–3 sellos) + 1 mini-jefe (5 sellos).
 */
export const TEMPLE_YOKAIS: readonly YokaiDef[] = [
  {
    id: 'chochin-obake',
    name: 'Chōchin-obake',
    jpName: '提灯お化け',
    title: 'Farol Errante · Sala 1',
    seals: 2,
    isBoss: false,
    attackSpeedMultiplier: 1.0,
    wordLevels: [1],
    shape: 'lantern',
    accentColorLight: '#C95628',
    accentColorDark: '#F29B6B',
  },
  {
    id: 'kasa-obake',
    name: 'Kasa-obake',
    jpName: '傘お化け',
    title: 'Paraguas Saltarín · Sala 2',
    seals: 3,
    isBoss: false,
    attackSpeedMultiplier: 1.08,
    wordLevels: [1, 2],
    shape: 'umbrella',
    accentColorLight: '#6F4A8E',
    accentColorDark: '#C39BE8',
  },
  {
    id: 'kitsune-bi',
    name: 'Kitsune-bi',
    jpName: '狐火',
    title: 'Zorro de Fuego Fatuo · Sala 3',
    seals: 3,
    isBoss: false,
    attackSpeedMultiplier: 1.16,
    wordLevels: [1, 2],
    shape: 'fox',
    accentColorLight: '#287271',
    accentColorDark: '#6FD1C9',
  },
  {
    id: 'oni-shrine-boss',
    name: 'Ō-Oni del Santuario',
    jpName: '大鬼・神殿主',
    title: 'Mini-Jefe · Altar Interior',
    seals: 5,
    isBoss: true,
    attackSpeedMultiplier: 1.24,
    wordLevels: [1, 2],
    shape: 'oni',
    accentColorLight: '#9E1F24',
    accentColorDark: '#FF6B70',
  },
];

/**
 * TEMPLO II · Pabellón de la Niebla (Sello Cruzado + Nivel 3)
 */
const TEMPLE_2_YOKAIS: readonly YokaiDef[] = [
  {
    id: 'noppera-bo',
    name: 'Noppera-bō',
    jpName: 'のっぺらぼう',
    title: 'Espíritu Sin Rostro · Sala 1',
    seals: 3,
    isBoss: false,
    attackSpeedMultiplier: 1.1,
    wordLevels: [1, 2, 3],
    shape: 'noppera',
    accentColorLight: '#496A81',
    accentColorDark: '#8CBCE0',
  },
  {
    id: 'tengu-viento',
    name: 'Karasu-Tengu',
    jpName: '烏天狗',
    title: 'Guardián Alado · Sala 2',
    seals: 3,
    isBoss: false,
    attackSpeedMultiplier: 1.18,
    wordLevels: [2, 3],
    shape: 'tengu',
    accentColorLight: '#B63E2A',
    accentColorDark: '#F08A78',
  },
  {
    id: 'kitsune-niebla',
    name: 'Kitsune de Niebla',
    jpName: '霧狐',
    title: 'Ilusionista · Sala 3',
    seals: 4,
    isBoss: false,
    attackSpeedMultiplier: 1.24,
    wordLevels: [2, 3],
    shape: 'fox',
    accentColorLight: '#2A7B88',
    accentColorDark: '#7AD7E6',
  },
  {
    id: 'yuki-onna-boss',
    name: 'Yuki-onna',
    jpName: '雪女・氷殿',
    title: 'Jefa del Pabellón Helado',
    seals: 5,
    isBoss: true,
    attackSpeedMultiplier: 1.32,
    wordLevels: [1, 2, 3],
    shape: 'yuki',
    accentColorLight: '#2D6B9E',
    accentColorDark: '#8DD0FF',
  },
];

/**
 * TEMPLO III · Pagoda Carmesí (Sello Cruzado + Niebla Espectral + Presión Alta)
 */
const TEMPLE_3_YOKAIS: readonly YokaiDef[] = [
  {
    id: 'bakeneko',
    name: 'Bakeneko',
    jpName: '化け猫',
    title: 'Gato de Dos Colas · Sala 1',
    seals: 3,
    isBoss: false,
    attackSpeedMultiplier: 1.2,
    wordLevels: [2, 3],
    shape: 'bakeneko',
    accentColorLight: '#8E44AD',
    accentColorDark: '#D291EC',
  },
  {
    id: 'tengu-carmesi',
    name: 'Dai-Tengu',
    jpName: '大天狗',
    title: 'Señor de la Montaña · Sala 2',
    seals: 4,
    isBoss: false,
    attackSpeedMultiplier: 1.26,
    wordLevels: [1, 2, 3],
    shape: 'tengu',
    accentColorLight: '#A83226',
    accentColorDark: '#FF8577',
  },
  {
    id: 'raijin-trueno',
    name: 'Raijin',
    jpName: '雷神',
    title: 'Tambor del Trueno · Sala 3',
    seals: 4,
    isBoss: false,
    attackSpeedMultiplier: 1.32,
    wordLevels: [2, 3],
    shape: 'raijin',
    accentColorLight: '#B97A13',
    accentColorDark: '#F2C15A',
  },
  {
    id: 'kyubi-boss',
    name: 'Kyūbi · 9 Colas',
    jpName: '九尾の狐',
    title: 'Jefe Supremo de la Pagoda',
    seals: 6,
    isBoss: true,
    attackSpeedMultiplier: 1.38,
    wordLevels: [1, 2, 3],
    shape: 'kyubi',
    accentColorLight: '#A61C3C',
    accentColorDark: '#FF6B93',
  },
];

export const TEMPLES: readonly TempleDef[] = [
  {
    number: 1,
    id: 'temple-dawn',
    name: 'Templo I · Santuario del Alba',
    jpName: '暁の神殿',
    subtitle: 'Ritual clásico de sellos',
    mechanicBadge: 'Clásico',
    mechanicDescription: 'Sellos estándar para dominar vocabulario y silabarios.',
    speedMultiplier: 1.0,
    extraSeals: 0,
    crossedChance: 0,
    mistChance: 0,
    yokais: TEMPLE_YOKAIS,
  },
  {
    number: 2,
    id: 'temple-mist',
    name: 'Templo II · Pabellón de la Niebla',
    jpName: '霧の堂',
    subtitle: 'Sellos Cruzados + Letras Parecidas',
    mechanicBadge: '🔀 Cruzado · Letras Similares',
    mechanicDescription: 'Opciones con letras parecidas (シ/ツ, わ/れ) y retos sin emoji o silabario inverso.',
    speedMultiplier: 1.14,
    extraSeals: 0,
    crossedChance: 0.55,
    mistChance: 0.2,
    yokais: TEMPLE_2_YOKAIS,
  },
  {
    number: 3,
    id: 'temple-crimson',
    name: 'Templo III · Pagoda Carmesí',
    jpName: '紅蓮の塔',
    subtitle: 'Niebla + Opciones Mezcladas',
    mechanicBadge: '🌫️ Niebla · Silabarios Mezclados',
    mechanicDescription: 'Pistas fugaces, letras casi idénticas y mezcla progresiva de Hiragana y Katakana.',
    speedMultiplier: 1.25,
    extraSeals: 0,
    crossedChance: 0.5,
    mistChance: 0.45,
    yokais: TEMPLE_3_YOKAIS,
  },
];

export function getTempleForNumber(templeNumber: number): TempleDef {
  const n = Math.max(1, Math.floor(templeNumber));
  if (n <= TEMPLES.length) {
    return TEMPLES[n - 1];
  }

  // Templo IV+ (Ascensión Infinita): rota yokais avanzados con escalado progresivo
  const extraTiers = n - TEMPLES.length;
  const baseTemplate = extraTiers % 2 === 1 ? TEMPLES[2] : TEMPLES[1];
  return {
    ...baseTemplate,
    number: n,
    id: `temple-ascension-${n}`,
    name: `Templo ${n} · Ascensión Celestial`,
    jpName: `天界の試練・第${n}`,
    subtitle: `Desafío infinito · Velocidad +${Math.round(extraTiers * GAME_CONFIG.ASCENSION_SPEED_STEP * 100)}%`,
    mechanicBadge: `⚡ Ascensión +${extraTiers}`,
    mechanicDescription: 'Combina sellos cruzados, niebla espectral y mayor resistencia.',
    speedMultiplier: Number((baseTemplate.speedMultiplier + extraTiers * GAME_CONFIG.ASCENSION_SPEED_STEP).toFixed(2)),
    extraSeals: Math.min(2, Math.floor((extraTiers + 1) / 2)),
    crossedChance: 0.5,
    mistChance: 0.5,
  };
}
