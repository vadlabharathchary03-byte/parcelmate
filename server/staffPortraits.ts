import fs from 'node:fs';
import path from 'node:path';
import { seedStaffStorageDir } from './db.js';

interface PortraitSpec {
  fileName: string;
  bgStart: string;
  bgEnd: string;
  skin: string;
  shirt: string;
  accent: string;
  hair: string;
  isFemale?: boolean;
  glasses?: boolean;
  mustache?: boolean;
}

const PORTRAITS: PortraitSpec[] = [
  {
    fileName: 'staff-vikram.svg',
    bgStart: '#1E293B',
    bgEnd: '#0F172A',
    skin: '#C88D68',
    shirt: '#1E3A5F',
    accent: '#F59E0B',
    hair: '#1A1A1A',
    mustache: true,
  },
  {
    fileName: 'staff-rajesh.svg',
    bgStart: '#1C1917',
    bgEnd: '#0B0B0B',
    skin: '#D69B75',
    shirt: '#262626',
    accent: '#FF6B00',
    hair: '#171717',
  },
  {
    fileName: 'staff-kiran.svg',
    bgStart: '#0F2928',
    bgEnd: '#091414',
    skin: '#BD815C',
    shirt: '#115E59',
    accent: '#14B8A6',
    hair: '#18181B',
    glasses: true,
  },
  {
    fileName: 'staff-manoj.svg',
    bgStart: '#272017',
    bgEnd: '#110E0B',
    skin: '#BA7E5A',
    shirt: '#334155',
    accent: '#F59E0B',
    hair: '#222222',
    mustache: true,
  },
  {
    fileName: 'staff-meera.svg',
    bgStart: '#172554',
    bgEnd: '#090F26',
    skin: '#D8A17B',
    shirt: '#1D4ED8',
    accent: '#FF6B00',
    hair: '#1E1B18',
    isFemale: true,
  },
  {
    fileName: 'staff-sanjay.svg',
    bgStart: '#1E1B4B',
    bgEnd: '#0F0D24',
    skin: '#C78A63',
    shirt: '#3730A3',
    accent: '#FF9F43',
    hair: '#27272A',
    glasses: true,
  },
];

export function ensureSeedStaffPortraits(): Record<string, string> {
  const paths: Record<string, string> = {};
  for (const spec of PORTRAITS) {
    const dest = path.join(seedStaffStorageDir, spec.fileName);
    paths[spec.fileName] = dest;
    if (!fs.existsSync(dest)) {
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240" width="240" height="240">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${spec.bgStart}"/>
      <stop offset="100%" stop-color="${spec.bgEnd}"/>
    </linearGradient>
    <linearGradient id="glow" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="${spec.accent}" stop-opacity="0.28"/>
      <stop offset="100%" stop-color="${spec.accent}" stop-opacity="0"/>
    </linearGradient>
  </defs>
  <rect width="240" height="240" fill="url(#bg)"/>
  <circle cx="120" cy="70" r="90" fill="url(#glow)"/>
  <!-- Shoulders & Uniform -->
  <path d="M32 240 C36 182 70 165 120 165 C170 165 204 182 208 240 Z" fill="${spec.shirt}"/>
  <path d="M96 165 L120 202 L144 165" fill="none" stroke="${spec.accent}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>
  <rect x="148" y="192" width="28" height="16" rx="3" fill="${spec.accent}" opacity="0.9"/>
  <!-- Neck -->
  <rect x="103" y="138" width="34" height="32" rx="14" fill="${spec.skin}"/>
  <path d="M103 148 Q120 158 137 148" fill="#000000" opacity="0.14"/>
  ${
    spec.isFemale
      ? `<path d="M70 112 C68 62 94 42 120 42 C146 42 172 62 170 112 L175 154 C160 144 150 132 146 118 L94 118 C90 132 80 144 65 154 Z" fill="${spec.hair}"/>`
      : ''
  }
  <!-- Head -->
  <ellipse cx="120" cy="102" rx="40" ry="48" fill="${spec.skin}"/>
  <!-- Ears -->
  <ellipse cx="79" cy="106" rx="6" ry="11" fill="${spec.skin}"/>
  <ellipse cx="161" cy="106" rx="6" ry="11" fill="${spec.skin}"/>
  <!-- Hair Top -->
  <path d="M79 96 C78 58 98 44 120 44 C142 44 162 58 161 96 C153 74 138 66 120 66 C102 66 87 74 79 96 Z" fill="${spec.hair}"/>
  <!-- Brows & Eyes -->
  <path d="M94 90 Q103 85 111 89" fill="none" stroke="${spec.hair}" stroke-width="3" stroke-linecap="round"/>
  <path d="M129 89 Q137 85 146 90" fill="none" stroke="${spec.hair}" stroke-width="3" stroke-linecap="round"/>
  <circle cx="103" cy="99" r="3.8" fill="#111827"/>
  <circle cx="137" cy="99" r="3.8" fill="#111827"/>
  <circle cx="104.2" cy="97.8" r="1.2" fill="#FFFFFF"/>
  <circle cx="138.2" cy="97.8" r="1.2" fill="#FFFFFF"/>
  ${
    spec.glasses
      ? `<rect x="89" y="91" width="26" height="16" rx="5" fill="none" stroke="#E5E7EB" stroke-width="2.2"/>
         <rect x="125" y="91" width="26" height="16" rx="5" fill="none" stroke="#E5E7EB" stroke-width="2.2"/>
         <line x1="115" y1="98" x2="125" y2="98" stroke="#E5E7EB" stroke-width="2"/>`
      : ''
  }
  <!-- Nose -->
  <path d="M120 99 L117 115 Q120 118 124 115" fill="none" stroke="#8C5436" stroke-width="2" stroke-linecap="round"/>
  ${
    spec.mustache
      ? `<path d="M104 123 Q120 117 136 123 Q128 127 120 124 Q112 127 104 123 Z" fill="${spec.hair}"/>`
      : ''
  }
  <!-- Smile -->
  <path d="M107 127 Q120 136 133 127" fill="none" stroke="#7C2D12" stroke-width="2.5" stroke-linecap="round"/>
</svg>`;
      fs.writeFileSync(dest, svg, 'utf8');
    }
  }
  return paths;
}
