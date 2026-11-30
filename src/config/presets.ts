import type { PresetId, Theme, Typography } from '../types/widget';

export interface Preset {
  id: PresetId;
  name: string;
  theme: Theme;
  /** Font size is left alone so applying a preset never changes the layout size. */
  typography: Omit<Typography, 'fontSize'>;
}

export const PRESETS: readonly Preset[] = [
  {
    id: 'minimal-dark',
    name: 'Minimal Dark',
    typography: { fontFamily: 'Inter', fontWeight: 600, letterSpacing: 0, uppercase: false },
    theme: {
      preset: 'minimal-dark',
      textColor: '#f4f4f5',
      accentColor: '#6366f1',
      accentColor2: '#a855f7',
      backgroundColor: '#18181b',
      backgroundOpacity: 0.92,
      borderColor: '#3f3f46',
      borderWidth: 1,
      borderRadius: 14,
      shadow: 'soft',
      blur: 0,
    },
  },
  {
    id: 'neon-cyber',
    name: 'Neon Cyber',
    typography: { fontFamily: 'Orbitron', fontWeight: 700, letterSpacing: 0.04, uppercase: true },
    theme: {
      preset: 'neon-cyber',
      textColor: '#e0fbff',
      accentColor: '#22d3ee',
      accentColor2: '#f0abfc',
      backgroundColor: '#0b0720',
      backgroundOpacity: 0.88,
      borderColor: '#22d3ee',
      borderWidth: 2,
      borderRadius: 6,
      shadow: 'glow',
      blur: 0,
    },
  },
  {
    // A browser source cannot blur the scene behind it, so the look relies on translucency.
    id: 'glass',
    name: 'Glassmorphism',
    typography: { fontFamily: 'Poppins', fontWeight: 600, letterSpacing: 0.01, uppercase: false },
    theme: {
      preset: 'glass',
      textColor: '#ffffff',
      accentColor: '#7dd3fc',
      accentColor2: '#c4b5fd',
      backgroundColor: '#94a3b8',
      backgroundOpacity: 0.34,
      borderColor: '#e2e8f0',
      borderWidth: 1,
      borderRadius: 22,
      shadow: 'soft',
      blur: 12,
    },
  },
  {
    id: 'brutalist',
    name: 'Brutalist',
    typography: { fontFamily: 'Archivo Black', fontWeight: 400, letterSpacing: 0, uppercase: true },
    theme: {
      preset: 'brutalist',
      textColor: '#0a0a0a',
      accentColor: '#ff4d00',
      accentColor2: '#ff4d00',
      backgroundColor: '#fde047',
      backgroundOpacity: 1,
      borderColor: '#0a0a0a',
      borderWidth: 4,
      borderRadius: 0,
      shadow: 'hard',
      blur: 0,
    },
  },
  {
    id: 'cozy-pastel',
    name: 'Cozy Pastel',
    typography: { fontFamily: 'Quicksand', fontWeight: 700, letterSpacing: 0.01, uppercase: false },
    theme: {
      preset: 'cozy-pastel',
      textColor: '#5b3a5e',
      accentColor: '#f472b6',
      accentColor2: '#fdba74',
      backgroundColor: '#fff1f2',
      backgroundOpacity: 0.96,
      borderColor: '#fbcfe8',
      borderWidth: 3,
      borderRadius: 26,
      shadow: 'soft',
      blur: 0,
    },
  },
];
