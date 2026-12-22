import type { YokaiDef } from '../types';

/**
 * 4 tipos de Yokai en progresión dentro del templo:
 * - 3 yokais normales (2 a 3 sellos)
 * - 1 mini-jefe final (5 sellos)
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
