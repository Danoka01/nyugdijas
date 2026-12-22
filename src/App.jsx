import React, { useState, useEffect, useMemo, useRef } from 'react';
import { initializeApp } from 'firebase/app';
import {
  getAuth,
  signInAnonymously,
  signInWithCustomToken,
  onAuthStateChanged,
} from 'firebase/auth';
import {
  getFirestore,
  collection,
  doc,
  setDoc,
  deleteDoc,
  onSnapshot,
  writeBatch,
} from 'firebase/firestore';
import {
  Search,
  Plus,
  Trophy,
  Users,
  Swords,
  Handshake,
  Shield,
  BarChart3,
  Edit3,
  Trash2,
  X,
  Upload,
  Check,
  RotateCcw,
  Crown,
  Dices,
  Sparkles,
  ArrowUpDown,
  Image as ImageIcon,
  AlertCircle,
  Calendar,
  MapPin,
  LayoutGrid,
  Clock,
  Info,
  Home,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  Cell,
} from 'recharts';

// ============================================================================
// FIREBASE INICIALIZÁLÁS (BIZTONSÁGOS FALLBACKKEL)
// ============================================================================
const rawFirebaseConfig =
  typeof __firebase_config !== 'undefined' && __firebase_config
    ? JSON.parse(__firebase_config)
    : {
        apiKey: 'AIzaSyB1CbXKKYr5AEQpcLraQ8uElUxmunMs_F4',
        authDomain: 'nyugdijas-a626c.firebaseapp.com',
        projectId: 'nyugdijas-a626c',
        storageBucket: 'nyugdijas-a626c.firebasestorage.app',
        messagingSenderId: '241890447823',
        appId: '1:241890447823:web:51892485439e72395702ba',
        measurementId: 'G-P0D0KHNHQB',
      };

const appId =
  typeof __app_id !== 'undefined' ? __app_id : 'nyugdijas-klub-polc';

let firebaseApp = null;
let auth = null;
let db = null;

if (rawFirebaseConfig) {
  try {
    firebaseApp = initializeApp(rawFirebaseConfig);
    auth = getAuth(firebaseApp);
    db = getFirestore(firebaseApp);
  } catch (err) {
    console.error('Firebase inicializálási hiba:', err);
  }
}

// ============================================================================
// KONSTANSOK ÉS A TELJES 88 JÁTÉKOS ADATBÁZIS (EXCEL IMPORT)
// ============================================================================
const SEED_VERSION = 'all_88_v3';
const TIMELINE_SEED_VERSION = 'timeline_10_v3';

const CLUB_MEMBERS = ['ÁRON', 'ÁKOS', 'BAKAI', 'DANI', 'DIMDOM', 'ZÉTI'];
const DEFAULT_OWNER_NAMES = ['Áron', 'Ákos', 'Bakai', 'Dani', 'Dimdom', 'Zéti'];
const DEFAULT_LOCATIONS = [
  'Áronnál',
  'Ákosnál',
  'Bakainál',
  'Daninál',
  'Dimdomnál',
  'Zétinél',
];

function formatSessionLabel(session) {
  if (!session) return '';
  return session.isBonus ? 'Bónusz alkalom' : `${session.number}. alkalom`;
}

// Régi kisbetűs nevek leképezése nagybetűsre a defenzív normalizáláshoz
const MEMBER_NAME_MAP = {
  áron: 'ÁRON',
  ákos: 'ÁKOS',
  bakai: 'BAKAI',
  dani: 'DANI',
  dimdom: 'DIMDOM',
  zéti: 'ZÉTI',
};

// Tulajdonos nevek egységesítése (pl. "Zéti" -> "Zéti", kis/nagybetű normalizálása)
function normalizeOwnerName(name) {
  const trimmed = String(name || '').trim();
  if (!trimmed) return '';
  const match = DEFAULT_OWNER_NAMES.find(
    (d) => d.toLowerCase() === trimmed.toLowerCase()
  );
  return match || trimmed;
}

// Tulajdonosok kinyerése szövegből vagy tömbből (visszafelé kompatibilis a régi Excel stringekkel)
function parseOwners(ownerStr, ownersArr) {
  if (Array.isArray(ownersArr) && ownersArr.length > 0) {
    const cleaned = ownersArr.map(normalizeOwnerName).filter(Boolean);
    return Array.from(new Set(cleaned));
  }
  const raw = String(ownerStr || '').trim();
  if (!raw) return [];
  const withoutSuffix = raw.replace(/\s+játékai?$/i, '').trim();
  if (!withoutSuffix) return [];
  const parts = withoutSuffix
    .split(/\s*,\s*|\s+és\s+/i)
    .map(normalizeOwnerName)
    .filter(Boolean);
  return Array.from(new Set(parts));
}

// Tulajdonosok tömbjének szép magyar formázása megjelenítéshez
function formatOwnersLabel(ownersArr) {
  const list = Array.isArray(ownersArr) ? ownersArr.filter(Boolean) : [];
  if (list.length === 0) return '';
  if (list.length === 1) return `${list[0]} játéka`;
  const last = list[list.length - 1];
  const rest = list.slice(0, -1);
  return `${rest.join(', ')} és ${last} játéka`;
}

const TYPE_META = {
  competitive: {
    label: 'Kompetitív (helyezés)',
    icon: Swords,
    badgeClass: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  },
  winloss: {
    label: 'Kompetitív (nyer/veszt)',
    icon: Trophy,
    badgeClass: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
  },
  cooperative: {
    label: 'Kooperatív (végkimenetel)',
    icon: Handshake,
    badgeClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  },
  coop_rounds: {
    label: 'Kooperatív (körök)',
    icon: Handshake,
    badgeClass: 'bg-teal-500/15 text-teal-300 border-teal-500/30',
  },
  coop_missions: {
    label: 'Kooperatív (küldetések)',
    icon: Handshake,
    badgeClass: 'bg-lime-500/15 text-lime-300 border-lime-500/30',
  },
  role: {
    label: 'Szerepalapú',
    icon: Shield,
    badgeClass: 'bg-violet-500/15 text-violet-300 border-violet-500/30',
  },
};

function isCompetitiveType(type) {
  return type === 'competitive' || type === 'winloss';
}

function isCooperativeType(type) {
  return (
    type === 'cooperative' || type === 'coop_rounds' || type === 'coop_missions'
  );
}

// Parti tényleges adatszerkezetének felismerése (típusváltás okozta hibák kiszűréséhez)
function detectMatchDataType(match) {
  if (!match || typeof match !== 'object') return null;
  if (match.recordedType) return match.recordedType;
  if (match.placements && Object.keys(match.placements).length > 0)
    return 'competitive';
  if (match.results && Object.keys(match.results).length > 0) return 'winloss';
  if (match.roleEntries && Object.keys(match.roleEntries).length > 0)
    return 'role';
  if (match.roundsReached !== undefined) return 'coop_rounds';
  if (match.missionNumber !== undefined || match.missionCompleted !== undefined)
    return 'coop_missions';
  if (match.outcome !== undefined && match.outcome !== '') return 'cooperative';
  if (match.winners && Object.keys(match.winners).length > 0) return 'role';
  return null;
}

// Ellenőrzi, hogy a parti rögzített adatai passzolnak-e a játék jelenlegi típusához
function getMatchMismatchError(match, game) {
  if (!game) return null;
  const dataType = detectMatchDataType(match);
  if (!dataType || dataType === game.type) return null;
  const oldLabel = TYPE_META[dataType]?.label || dataType;
  const newLabel = TYPE_META[game.type]?.label || game.type;
  return {
    dataType,
    gameType: game.type,
    message: `Ez a parti még „${oldLabel}” típusként lett rögzítve, de a játék jelenlegi típusa „${newLabel}”. Szerkeszd a partit a javításhoz!`,
  };
}

function getPlacementCount(maxPlayers) {
  const n = Number(maxPlayers) || 6;
  return Math.min(6, Math.max(2, n));
}

function slugifyGameId(name) {
  return (
    String(name || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || `game-${Date.now()}`
  );
}

function getLetterGroup(name) {
  const trimmed = String(name || '').trim();
  if (!trimmed) return '#';
  const first = trimmed[0].toUpperCase();
  if (/[0-9]/.test(first)) return '#';
  const accentMap = {
    Á: 'A',
    É: 'E',
    Í: 'I',
    Ó: 'O',
    Ú: 'U',
    Ő: 'Ö',
    Ű: 'Ü',
  };
  return accentMap[first] || first;
}

function createEmptyCompetitiveStats(maxPlayers = 6) {
  const count = getPlacementCount(maxPlayers);
  const stats = {};
  CLUB_MEMBERS.forEach((m) => {
    stats[m] = {};
    for (let i = 1; i <= count; i++) {
      stats[m][`p${i}`] = 0;
    }
  });
  return stats;
}

function createEmptyWinLossStats() {
  const stats = {};
  const playerPlays = {};
  CLUB_MEMBERS.forEach((m) => {
    stats[m] = { win: 0, lose: 0 };
    playerPlays[m] = 0;
  });
  return { stats, playerPlays };
}

function createEmptyRoleStats(
  roles = ['Sheriff', 'Deputy', 'Bandita', 'Renegát']
) {
  const stats = {};
  const rolePlays = {};
  const playerPlays = {};
  CLUB_MEMBERS.forEach((m) => {
    stats[m] = {};
    rolePlays[m] = {};
    roles.forEach((r) => {
      stats[m][r] = 0;
      rolePlays[m][r] = 0;
    });
    playerPlays[m] = 0;
  });
  return { stats, rolePlays, playerPlays };
}

function createEmptyCoopStats(outcomes = ['Győzelem', 'Vereség']) {
  const stats = {};
  const playerPlays = {};
  CLUB_MEMBERS.forEach((m) => {
    stats[m] = {};
    outcomes.forEach((o) => {
      stats[m][o] = 0;
    });
    playerPlays[m] = 0;
  });
  return { stats, playerPlays };
}

function createEmptyCoopRoundsStats() {
  const stats = {};
  const playerPlays = {};
  CLUB_MEMBERS.forEach((m) => {
    stats[m] = { totalRounds: 0, bestRound: 0 };
    playerPlays[m] = 0;
  });
  return { stats, playerPlays };
}

function createEmptyCoopMissionsStats() {
  const stats = {};
  const playerPlays = {};
  CLUB_MEMBERS.forEach((m) => {
    stats[m] = { completed: 0, failed: 0, maxMission: 0 };
    playerPlays[m] = 0;
  });
  return { stats, playerPlays };
}

// Egyedi témák a 7 kiemelt játékhoz
const SPECIAL_COVER_THEMES = {
  'a-tiltott-sivatag': 'sivatag',
  'a-mars-terraformalasa': 'mars',
  azul: 'azul',
  'bajos-kis-bestiak': 'bestiak',
  'bang-kockajatek': 'bang',
  'camel-up': 'camelup',
  'cat-lady': 'catlady',
};

// A teljes 88 játék kompakt adathalmaza az Excelből
const RAW_88_GAMES = [
  {
    n: 'A Tiltott Sivatag',
    o: 'Zéti játéka',
    t: 'k',
    tp: 2,
    min: 2,
    max: 6,
    oc: ['Győzelem', 'Vízhiány', 'Homok', 'Vihar'],
    co: { Vízhiány: [1, 1, 1, 1, 1, 1] },
    jp: [1, 1, 1, 1, 1, 1],
  },
  {
    n: 'A Mars terraformálása',
    o: 'Dimdom játéka',
    t: 'c',
    tp: 1,
    min: 2,
    max: 5,
    pl: {
      ÁRON: [0, 0, 0, 0, 1],
      BAKAI: [0, 0, 1, 0, 0],
      DANI: [0, 1, 0, 0, 0],
      DIMDOM: [1, 0, 0, 0, 0],
      ZÉTI: [0, 0, 0, 1, 0],
    },
  },
  { n: 'Azul', o: '', t: 'c', tp: 0, min: 2, max: 4, pl: {} },
  {
    n: 'Activity',
    o: 'Ákos és Zéti játéka',
    t: 'c',
    tp: 0,
    min: 2,
    max: 4,
    pl: {},
  },
  { n: 'Aljas 7-es', o: 'Zéti játéka', t: 'c', tp: 0, min: 2, max: 6, pl: {} },
  {
    n: 'Árnybestiák',
    o: 'Dani játéka',
    t: 'c',
    tp: 2,
    min: 2,
    max: 6,
    pl: {
      ÁKOS: [0, 0, 0, 1, 0, 0],
      DANI: [1, 0, 0, 0, 0, 0],
      DIMDOM: [0, 0, 1, 0, 0, 0],
      ZÉTI: [0, 1, 0, 0, 0, 0],
    },
  },
  {
    n: 'Azul - A királyi pavilon',
    o: 'Zéti játéka',
    t: 'c',
    tp: 0,
    min: 2,
    max: 4,
    pl: {},
  },
  {
    n: 'Bájos Kis Bestiák',
    o: 'Dani és Dimdom játéka',
    t: 'c',
    tp: 17,
    min: 2,
    max: 6,
    pl: {
      ÁRON: [2, 4, 4, 3, 1, 0],
      ÁKOS: [2, 0, 1, 2, 1, 0],
      BAKAI: [0, 6, 2, 2, 0, 2],
      DANI: [0, 4, 3, 4, 1, 0],
      DIMDOM: [5, 1, 5, 2, 1, 0],
      ZÉTI: [6, 3, 3, 1, 0, 0],
    },
  },
  {
    n: 'Bang! Kockajáték',
    o: 'Dani játéka',
    t: 'r',
    tp: 21,
    min: 3,
    max: 6,
    rl: ['Sheriff', 'Deputy', 'Bandita', 'Renegát', 'Élő', 'Élőhalott'],
    rs: {
      Bandita: [4, 6, 3, 3, 9, 6],
      Renegát: [0, 0, 0, 1, 1, 0],
      Élő: [1, 0, 2, 0, 4, 2],
      Élőhalott: [1, 0, 0, 0, 1, 0],
    },
    jp: [15, 10, 18, 18, 18, 18],
  },
  {
    n: 'Bájos árnyak',
    o: 'Dani játéka',
    t: 'c',
    tp: 1,
    min: 2,
    max: 4,
    pl: {
      ÁKOS: [0, 0, 1, 0],
      BAKAI: [1, 0, 0, 0],
      DANI: [0, 1, 0, 0],
      DIMDOM: [0, 0, 1, 0],
      ZÉTI: [0, 0, 0, 1],
    },
  },
  {
    n: 'Boldog kicsi dinók',
    o: 'Dimdom játéka',
    t: 'c',
    tp: 2,
    min: 2,
    max: 6,
    pl: {
      ÁRON: [1, 0, 1, 0, 0, 0],
      ÁKOS: [0, 1, 0, 1, 0, 0],
      DANI: [0, 0, 0, 0, 2, 0],
      DIMDOM: [1, 1, 0, 0, 0, 0],
      ZÉTI: [0, 1, 0, 1, 0, 0],
    },
  },
  {
    n: 'Bang!',
    o: 'Zéti játéka',
    t: 'r',
    tp: 0,
    min: 3,
    max: 6,
    rl: ['Sheriff', 'Deputy', 'Bandita', 'Renegát'],
    rs: {},
    jp: [0, 0, 0, 0, 0, 0],
  },
  {
    n: 'Camel Up',
    o: 'Zéti játéka',
    t: 'c',
    tp: 20,
    min: 2,
    max: 8,
    pl: {
      ÁRON: [5, 3, 3, 2, 0, 2],
      ÁKOS: [1, 3, 4, 0, 4, 0],
      BAKAI: [2, 3, 1, 1, 1, 1],
      DANI: [2, 0, 2, 1, 3, 2],
      DIMDOM: [4, 5, 5, 3, 1, 1],
      ZÉTI: [8, 3, 4, 2, 1, 0],
    },
  },
  {
    n: 'Cat Lady',
    o: 'Zéti játéka',
    t: 'c',
    tp: 5,
    min: 2,
    max: 6,
    pl: {
      ÁRON: [2, 2, 0, 1, 0, 0],
      ÁKOS: [0, 0, 0, 0, 2, 1],
      BAKAI: [0, 0, 0, 1, 1, 0],
      DANI: [2, 0, 1, 1, 0, 0],
      DIMDOM: [1, 1, 2, 0, 1, 0],
      ZÉTI: [1, 1, 2, 1, 0, 0],
    },
  },
  {
    n: 'Carcassone',
    o: 'Dani játéka',
    t: 'c',
    tp: 1,
    min: 2,
    max: 6,
    pl: {
      ÁRON: [0, 0, 0, 0, 1, 0],
      ÁKOS: [0, 1, 0, 0, 0, 0],
      DANI: [1, 0, 0, 0, 0, 0],
      DIMDOM: [0, 0, 0, 1, 0, 0],
      ZÉTI: [0, 0, 1, 0, 0, 0],
    },
  },
  {
    n: 'Colt Express',
    o: 'Zéti játéka',
    t: 'c',
    tp: 4,
    min: 2,
    max: 6,
    pl: {
      ÁRON: [1, 0, 1, 0, 1, 0],
      ÁKOS: [0, 0, 0, 1, 0, 1],
      BAKAI: [0, 1, 0, 0, 2, 0],
      DANI: [1, 1, 0, 0, 0, 1],
      DIMDOM: [1, 0, 0, 2, 0, 0],
      ZÉTI: [0, 2, 1, 0, 0, 0],
    },
  },
  { n: 'Csak egy', o: 'Dani játéka', t: 'kr', tp: 2, min: 2, max: 6 },
  {
    n: 'Csótánypóker - Royal',
    o: 'Zéti játéka',
    t: 'c',
    tp: 0,
    min: 2,
    max: 6,
    pl: {},
  },
  {
    n: 'Century - Fűszerút',
    o: 'Zéti játéka',
    t: 'c',
    tp: 1,
    min: 2,
    max: 5,
    pl: {
      ÁRON: [0, 0, 1, 0, 0],
      DIMDOM: [1, 0, 0, 0, 0],
      ZÉTI: [0, 1, 0, 0, 0],
    },
  },
  {
    n: 'Century - Homoktól a tengerig',
    o: 'Zéti játéka',
    t: 'c',
    tp: 2,
    min: 2,
    max: 4,
    pl: {
      ÁRON: [1, 1, 0, 0],
      BAKAI: [0, 1, 0, 0],
      DANI: [0, 0, 1, 1],
      DIMDOM: [0, 0, 1, 1],
      ZÉTI: [1, 0, 0, 1],
    },
  },
  {
    n: 'Century - A Kelet csodái',
    o: 'Zéti játéka',
    t: 'c',
    tp: 2,
    min: 2,
    max: 4,
    pl: {
      ÁRON: [0, 1, 1, 0],
      ÁKOS: [0, 0, 0, 1],
      BAKAI: [0, 0, 0, 2],
      DANI: [1, 0, 1, 0],
      DIMDOM: [0, 1, 0, 0],
      ZÉTI: [1, 1, 0, 0],
    },
  },
  { n: 'Claim', o: 'Zéti játéka', t: 'c', tp: 0, min: 2, max: 2, pl: {} },
  {
    n: 'Cica, pizza, taco, gida, sajt',
    o: 'Zéti játéka',
    t: 'c',
    tp: 0,
    min: 2,
    max: 6,
    pl: {},
  },
  {
    n: 'Catan Junior',
    o: 'Bakai játéka',
    t: 'c',
    tp: 1,
    min: 2,
    max: 4,
    pl: {
      ÁRON: [0, 1, 0, 0],
      BAKAI: [1, 0, 0, 0],
      DANI: [0, 0, 1, 0],
      DIMDOM: [0, 0, 1, 0],
    },
  },
  {
    n: 'Dűlőre jutunk',
    o: 'Dani játéka',
    t: 'c',
    tp: 2,
    min: 2,
    max: 4,
    pl: {
      ÁRON: [1, 0, 0, 1],
      BAKAI: [0, 0, 1, 0],
      DANI: [0, 1, 1, 0],
      DIMDOM: [1, 0, 1, 0],
      ZÉTI: [1, 1, 0, 0],
    },
  },
  {
    n: 'Dice Forge',
    o: 'Zéti játéka',
    t: 'c',
    tp: 1,
    min: 2,
    max: 4,
    pl: {
      ÁRON: [0, 0, 0, 1],
      ÁKOS: [0, 0, 0, 1],
      BAKAI: [0, 0, 1, 0],
      DANI: [0, 1, 0, 0],
      DIMDOM: [1, 0, 0, 0],
      ZÉTI: [0, 0, 1, 0],
    },
  },
  { n: 'Dixit', o: 'Zéti játéka', t: 'c', tp: 0, min: 2, max: 6, pl: {} },
  {
    n: 'Everdell',
    o: 'Zéti játéka',
    t: 'c',
    tp: 3,
    min: 2,
    max: 4,
    pl: {
      ÁRON: [1, 1, 0, 0],
      ÁKOS: [0, 0, 1, 0],
      BAKAI: [1, 0, 1, 0],
      DANI: [1, 1, 0, 1],
      DIMDOM: [1, 1, 0, 0],
      ZÉTI: [0, 1, 2, 0],
    },
  },
  {
    n: 'Elveszett kincsek tengere',
    o: '',
    t: 'c',
    tp: 0,
    min: 2,
    max: 4,
    pl: {},
  },
  {
    n: 'Elvetemült veteményes',
    o: 'Zéti játéka',
    t: 'c',
    tp: 0,
    min: 2,
    max: 4,
    pl: {},
  },
  {
    n: 'Fröccs',
    o: 'Dani és Zéti játéka',
    t: 'c',
    tp: 6,
    min: 2,
    max: 6,
    pl: {
      ÁRON: [0, 0, 1, 1, 1, 0],
      ÁKOS: [2, 0, 1, 0, 0, 0],
      BAKAI: [1, 0, 1, 0, 1, 1],
      DANI: [0, 0, 2, 1, 2, 0],
      DIMDOM: [1, 3, 1, 0, 0, 0],
      ZÉTI: [3, 0, 1, 1, 0, 0],
    },
  },
  {
    n: 'Flamme Rouge',
    o: 'Ákos játéka',
    t: 'c',
    tp: 1,
    min: 2,
    max: 4,
    pl: {
      ÁRON: [0, 1, 0, 0],
      ÁKOS: [0, 0, 1, 0],
      BAKAI: [1, 0, 0, 0],
      DANI: [0, 0, 0, 1],
      DIMDOM: [0, 1, 0, 0],
      ZÉTI: [0, 0, 0, 1],
    },
  },
  {
    n: 'Five Tribes',
    o: 'Zéti játéka',
    t: 'c',
    tp: 2,
    min: 2,
    max: 5,
    pl: {
      ÁRON: [0, 0, 1, 0, 0],
      ÁKOS: [1, 0, 0, 0, 0],
      DANI: [0, 0, 0, 0, 1],
      DIMDOM: [0, 0, 0, 1, 0],
      ZÉTI: [0, 1, 0, 0, 0],
    },
  },
  {
    n: 'Fedőnevek',
    o: 'Dani és Zéti játéka',
    t: 'c',
    tp: 3,
    min: 2,
    max: 2,
    pl: {
      ÁRON: [1, 2],
      ÁKOS: [1, 2],
      BAKAI: [2, 1],
      DANI: [2, 1],
      DIMDOM: [2, 1],
      ZÉTI: [1, 2],
    },
  },
  { n: 'Forró nyomon', o: 'Zéti játéka', t: 'km', tp: 5, min: 2, max: 6 },
  {
    n: 'Flip 7',
    o: 'Dimdom játéka',
    t: 'c',
    tp: 6,
    min: 2,
    max: 6,
    pl: {
      ÁRON: [1, 0, 1, 0, 1, 0],
      BAKAI: [0, 0, 1, 2, 0, 0],
      DANI: [2, 2, 1, 1, 0, 0],
      DIMDOM: [1, 4, 1, 0, 0, 0],
      ZÉTI: [2, 0, 2, 0, 0, 0],
    },
  },
  { n: 'Gépregény', o: 'Dani játéka', t: 'km', tp: 8, min: 2, max: 6 },
  {
    n: 'Hallatlan',
    o: 'Dani játéka',
    t: 'c',
    tp: 2,
    min: 2,
    max: 6,
    pl: {
      ÁKOS: [0, 0, 0, 1, 0, 0],
      BAKAI: [0, 0, 0, 0, 1, 0],
      DANI: [1, 0, 0, 0, 0, 0],
      DIMDOM: [0, 0, 1, 0, 0, 0],
      ZÉTI: [0, 1, 0, 0, 0, 0],
    },
  },
  {
    n: 'Hitster',
    o: 'Ákos és Zéti játéka',
    t: 'c',
    tp: 0,
    min: 2,
    max: 6,
    pl: {},
  },
  { n: 'Honfoglaló', o: 'Zéti játéka', t: 'c', tp: 0, min: 2, max: 3, pl: {} },
  { n: 'Hódvár', o: 'Zéti játéka', t: 'c', tp: 1, min: 2, max: 4, pl: {} },
  { n: 'Időfutár', o: 'Zéti játéka', t: 'c', tp: 0, min: 2, max: 4, pl: {} },
  { n: 'Időhurok', o: 'Dimdom játéka', t: 'km', tp: 3, min: 2, max: 6 },
  {
    n: 'Kingdomino',
    o: 'Zéti játéka',
    t: 'c',
    tp: 34,
    min: 2,
    max: 4,
    pl: {
      ÁRON: [3, 8, 8, 2],
      ÁKOS: [6, 2, 6, 3],
      BAKAI: [1, 7, 4, 6],
      DANI: [2, 4, 6, 8],
      DIMDOM: [15, 9, 8, 1],
      ZÉTI: [11, 11, 10, 1],
    },
  },
  {
    n: 'Kartográfusok',
    o: 'Dani játéka',
    t: 'c',
    tp: 2,
    min: 2,
    max: 6,
    pl: {
      ÁRON: [0, 0, 1, 0, 0, 0],
      ÁKOS: [0, 0, 0, 0, 1, 0],
      BAKAI: [0, 0, 0, 0, 0, 1],
      DANI: [1, 0, 0, 0, 0, 0],
      DIMDOM: [1, 0, 0, 0, 0, 0],
      ZÉTI: [0, 0, 0, 1, 0, 0],
    },
  },
  {
    n: 'Kronia',
    o: 'Dani játéka',
    t: 'c',
    tp: 1,
    min: 2,
    max: 5,
    pl: {
      BAKAI: [0, 0, 0, 1, 0],
      DANI: [1, 0, 0, 0, 0],
      DIMDOM: [0, 0, 1, 0, 0],
      ZÉTI: [0, 1, 0, 0, 0],
    },
  },
  {
    n: 'Klank! Katakombák',
    o: 'Dani játéka',
    t: 'c',
    tp: 4,
    min: 2,
    max: 6,
    pl: {
      ÁRON: [0, 0, 1, 0, 0, 0],
      ÁKOS: [0, 0, 1, 0, 0, 0],
      BAKAI: [0, 1, 0, 1, 0, 0],
      DANI: [1, 1, 0, 0, 1, 0],
      DIMDOM: [1, 1, 1, 0, 0, 0],
      ZÉTI: [1, 0, 0, 1, 0, 0],
    },
  },
  {
    n: 'Little Soldiers',
    o: 'Dani játéka',
    t: 'w',
    tp: 3,
    min: 2,
    max: 6,
    wl: [0, 1, 0, 1, 0, 1],
    jp: [1, 1, 0, 2, 1, 2],
  },
  {
    n: 'Mind MGMT',
    o: 'Dani játéka',
    t: 'k',
    tp: 1,
    min: 2,
    max: 6,
    oc: [
      'Fejvadász W',
      'Fejvadász L',
      'Ellenállás W',
      'Ellenállás L',
      'Próbakör',
    ],
    co: { Próbakör: [1, 0, 1, 1, 1, 1] },
    jp: null,
  },
  {
    n: 'Munchkin',
    o: 'Dani játéka',
    t: 'c',
    tp: 1,
    min: 2,
    max: 6,
    pl: {
      ÁKOS: [0, 0, 0, 0, 1, 0],
      BAKAI: [0, 1, 0, 0, 0, 0],
      DANI: [0, 0, 1, 0, 0, 0],
      DIMDOM: [0, 1, 0, 0, 0, 0],
      ZÉTI: [1, 0, 0, 0, 0, 0],
    },
  },
  {
    n: 'Muffin Time',
    o: 'Dani játéka',
    t: 'w',
    tp: 11,
    min: 2,
    max: 6,
    wl: [0, 0, 1, 1, 1, 1],
    jp: [4, 1, 4, 4, 4, 3],
  },
  {
    n: 'Menekülés a vulkánszigetről',
    o: 'Dani játéka',
    t: 'c',
    tp: 3,
    min: 2,
    max: 5,
    pl: {
      ÁRON: [1, 0, 0, 0, 0],
      BAKAI: [0, 0, 0, 0, 1],
      DANI: [0, 0, 1, 0, 0],
      DIMDOM: [0, 1, 0, 0, 0],
      ZÉTI: [0, 0, 0, 1, 0],
    },
  },
  {
    n: 'Marvel Villainous',
    o: 'Dani játéka',
    t: 'c',
    tp: 1,
    min: 2,
    max: 5,
    pl: {
      ÁRON: [0, 0, 0, 1, 0],
      ÁKOS: [0, 1, 0, 0, 0],
      BAKAI: [1, 0, 0, 0, 0],
      DANI: [0, 0, 0, 1, 0],
      DIMDOM: [0, 1, 0, 0, 0],
      ZÉTI: [0, 0, 0, 1, 0],
    },
  },
  {
    n: 'Nem én voltam!',
    o: 'Dani játéka',
    t: 'c',
    tp: 2,
    min: 2,
    max: 6,
    pl: {
      ÁRON: [0, 0, 1, 0, 1, 0],
      ÁKOS: [0, 1, 0, 0, 0, 0],
      BAKAI: [0, 0, 2, 0, 0, 0],
      DANI: [0, 0, 1, 0, 0, 1],
      DIMDOM: [2, 0, 0, 0, 0, 0],
      ZÉTI: [1, 0, 1, 0, 0, 0],
    },
  },
  {
    n: 'Nagyfeszültség',
    o: 'Dani játéka',
    t: 'c',
    tp: 1,
    min: 2,
    max: 6,
    pl: {
      ÁRON: [1, 0, 0, 0, 0, 0],
      BAKAI: [0, 0, 0, 1, 0, 0],
      DANI: [0, 0, 1, 0, 0, 0],
      DIMDOM: [0, 1, 0, 0, 0, 0],
      ZÉTI: [0, 0, 0, 1, 0, 0],
    },
  },
  {
    n: 'Nagyi régi kredence',
    o: 'Zéti játéka',
    t: 'c',
    tp: 0,
    min: 2,
    max: 4,
    pl: {},
  },
  {
    n: 'Nightshift',
    o: 'Dani játéka',
    t: 'c',
    tp: 3,
    min: 2,
    max: 5,
    pl: {
      ÁKOS: [0, 0, 1, 0, 0],
      DANI: [0, 1, 0, 0, 0],
      DIMDOM: [1, 0, 0, 0, 0],
      ZÉTI: [0, 0, 0, 1, 0],
    },
  },
  {
    n: 'Pohárköszöntő',
    o: 'Zéti játéka',
    t: 'c',
    tp: 10,
    min: 2,
    max: 6,
    pl: {
      ÁRON: [3, 3, 1, 2, 0, 1],
      ÁKOS: [0, 0, 1, 4, 1, 0],
      BAKAI: [1, 2, 1, 2, 1, 2],
      DANI: [0, 2, 2, 2, 3, 0],
      DIMDOM: [4, 2, 2, 2, 0, 0],
      ZÉTI: [3, 3, 3, 0, 0, 1],
    },
  },
  { n: 'Panic Lab', o: 'Zéti játéka', t: 'c', tp: 0, min: 2, max: 6, pl: {} },
  {
    n: 'Project L',
    o: 'Dani játéka',
    t: 'c',
    tp: 1,
    min: 2,
    max: 4,
    pl: {
      ÁKOS: [1, 0, 0, 0],
      BAKAI: [0, 1, 0, 0],
      DANI: [1, 0, 0, 0],
      DIMDOM: [0, 0, 1, 0],
      ZÉTI: [0, 0, 0, 1],
    },
  },
  {
    n: 'Queendomino',
    o: 'Dimdom játéka',
    t: 'c',
    tp: 3,
    min: 2,
    max: 6,
    pl: {
      ÁRON: [0, 0, 0, 0, 1, 0],
      ÁKOS: [1, 0, 0, 1, 0, 1],
      BAKAI: [0, 0, 2, 0, 0, 0],
      DANI: [2, 0, 0, 1, 0, 0],
      DIMDOM: [0, 1, 1, 1, 0, 0],
      ZÉTI: [1, 2, 0, 0, 0, 0],
    },
  },
  {
    n: 'Robbanó Cicák',
    o: 'Bakai, Dani és Dimdom játéka',
    t: 'c',
    tp: 4,
    min: 2,
    max: 6,
    pl: {
      ÁRON: [1, 0, 1, 0, 0, 1],
      ÁKOS: [1, 0, 0, 0, 1, 0],
      BAKAI: [0, 2, 1, 0, 0, 0],
      DANI: [0, 0, 0, 2, 0, 0],
      DIMDOM: [2, 1, 1, 0, 0, 0],
      ZÉTI: [0, 0, 1, 0, 1, 0],
    },
  },
  { n: 'Rizikó', o: 'Zéti játéka', t: 'c', tp: 0, min: 2, max: 5, pl: {} },
  {
    n: 'Sushi Go Party',
    o: 'Dani és Zéti játéka',
    t: 'c',
    tp: 15,
    min: 2,
    max: 6,
    pl: {
      ÁRON: [1, 3, 2, 3, 1, 3],
      ÁKOS: [1, 1, 1, 0, 4, 2],
      BAKAI: [4, 2, 0, 3, 4, 1],
      DANI: [0, 4, 3, 4, 1, 2],
      DIMDOM: [4, 3, 4, 1, 1, 0],
      ZÉTI: [5, 1, 3, 4, 1, 0],
    },
  },
  {
    n: 'Splendor Marvel',
    o: 'Zéti játéka',
    t: 'c',
    tp: 18,
    min: 2,
    max: 4,
    pl: {
      ÁRON: [5, 4, 3, 1],
      ÁKOS: [0, 0, 0, 4],
      BAKAI: [2, 3, 2, 4],
      DANI: [3, 3, 3, 5],
      DIMDOM: [7, 4, 3, 2],
      ZÉTI: [2, 7, 4, 1],
    },
  },
  {
    n: 'Steampunk Rally Fusion',
    o: 'Dani játéka',
    t: 'c',
    tp: 1,
    min: 2,
    max: 6,
    pl: {
      ÁRON: [1, 0, 0, 0, 0, 0],
      BAKAI: [0, 0, 0, 0, 1, 0],
      DANI: [0, 0, 1, 0, 0, 0],
      DIMDOM: [0, 0, 0, 1, 0, 0],
      ZÉTI: [1, 0, 0, 0, 0, 0],
    },
  },
  { n: 'SET', o: 'Zéti játéka', t: 'c', tp: 0, min: 2, max: 6, pl: {} },
  { n: 'Solo', o: '', t: 'c', tp: 0, min: 2, max: 6, pl: {} },
  {
    n: 'Sheriff of Nothingham',
    o: '',
    t: 'c',
    tp: 1,
    min: 2,
    max: 6,
    pl: {
      ÁRON: [0, 0, 1, 0, 0, 0],
      ÁKOS: [0, 0, 0, 0, 1, 0],
      BAKAI: [1, 0, 0, 0, 0, 0],
      DANI: [0, 0, 0, 0, 0, 1],
      DIMDOM: [0, 0, 0, 1, 0, 0],
      ZÉTI: [0, 1, 0, 0, 0, 0],
    },
  },
  {
    n: 'Szókapocs',
    o: 'Dimdom és Zéti játéka',
    t: 'k',
    tp: 10,
    min: 2,
    max: 6,
    oc: ['Győzelem', 'Vereség'],
    co: { Vereség: [10, 2, 7, 10, 10, 10] },
    jp: [10, 2, 7, 10, 10, 10],
  },
  {
    n: 'Spicy',
    o: 'Zéti játéka',
    t: 'c',
    tp: 11,
    min: 2,
    max: 6,
    pl: {
      ÁRON: [2, 2, 4, 1, 0, 1],
      ÁKOS: [1, 0, 2, 2, 1, 0],
      BAKAI: [1, 1, 0, 4, 2, 0],
      DANI: [0, 1, 3, 1, 5, 0],
      DIMDOM: [4, 2, 1, 1, 2, 0],
      ZÉTI: [2, 4, 1, 0, 1, 0],
    },
  },
  { n: 'Secret Hitler', o: '', t: 'c', tp: 0, min: 2, max: 2, pl: {} },
  { n: 'TOP 10', o: 'Dani és Dimdom játéka', t: 'kr', tp: 5, min: 2, max: 6 },
  { n: 'TOP 10 (18+)', o: 'Dani játéka', t: 'kr', tp: 3, min: 2, max: 6 },
  {
    n: 'Trio',
    o: 'Dani és Dimdom játéka',
    t: 'c',
    tp: 13,
    min: 2,
    max: 6,
    pl: {
      ÁKOS: [1, 2, 1, 0, 0, 0],
      BAKAI: [5, 1, 2, 0, 0, 0],
      DANI: [2, 2, 6, 2, 0, 0],
      DIMDOM: [6, 6, 1, 0, 0, 0],
      ZÉTI: [2, 1, 6, 0, 1, 0],
    },
  },
  {
    n: 'The Crew: A mélytengeri küldetés',
    o: 'Dimdom játéka',
    t: 'km',
    tp: 5,
    min: 2,
    max: 6,
  },
  { n: 'The Mind - Extrém', o: 'Zéti játéka', t: 'km', tp: 0, min: 2, max: 6 },
  {
    n: 'Unmatched',
    o: 'Ákos, Dani, Dimdom és Zéti játéka',
    t: 'c',
    tp: 33,
    min: 2,
    max: 6,
    pl: {
      ÁRON: [3, 2, 0, 2, 0, 0],
      ÁKOS: [3, 4, 2, 1, 1, 0],
      BAKAI: [4, 2, 2, 2, 0, 0],
      DANI: [8, 6, 2, 6, 0, 0],
      DIMDOM: [4, 6, 2, 5, 2, 0],
      ZÉTI: [5, 6, 10, 1, 0, 0],
    },
  },
  {
    n: 'Üdvözlet újra a mélyben',
    o: 'Zéti játéka',
    t: 'c',
    tp: 4,
    min: 2,
    max: 4,
    pl: {
      ÁRON: [0, 2, 0, 0],
      ÁKOS: [1, 3, 0, 0],
      BAKAI: [1, 3, 0, 0],
      DANI: [2, 1, 1, 0],
      DIMDOM: [0, 2, 0, 0],
      ZÉTI: [1, 2, 0, 0],
    },
  },
  { n: 'Uno: No Mercy', o: '', t: 'c', tp: 0, min: 2, max: 6, pl: {} },
  {
    n: 'Vezércsel',
    o: 'Zéti játéka',
    t: 'r',
    tp: 2,
    min: 2,
    max: 6,
    rl: ['Lemron', 'Kyra', 'Myrád', 'Xiadul', 'Pavyr', 'Enid'],
    rs: { Lemron: [0, 0, 0, 0, 0, 1], Xiadul: [0, 0, 1, 0, 0, 0] },
    jp: [2, 2, 2, 2, 2, 2],
  },
  {
    n: 'Villamos dilemma',
    o: 'Dani játéka',
    t: 'c',
    tp: 2,
    min: 2,
    max: 6,
    pl: {
      ÁRON: [0, 1, 0, 1, 0, 0],
      ÁKOS: [1, 0, 0, 0, 0, 0],
      BAKAI: [1, 0, 0, 1, 0, 0],
      DANI: [0, 0, 0, 1, 1, 0],
      DIMDOM: [0, 0, 2, 0, 0, 0],
      ZÉTI: [1, 0, 0, 1, 0, 0],
    },
  },
  {
    n: 'Vigyáz(z) 6!',
    o: 'Zéti játéka',
    t: 'c',
    tp: 2,
    min: 2,
    max: 6,
    pl: {
      ÁRON: [0, 0, 1, 0, 0, 0],
      ÁKOS: [0, 1, 0, 0, 0, 0],
      BAKAI: [0, 0, 0, 1, 0, 0],
      DANI: [1, 0, 1, 0, 0, 0],
      DIMDOM: [0, 0, 0, 0, 0, 0],
      ZÉTI: [0, 1, 0, 0, 1, 0],
    },
  },
  {
    n: 'Wanted',
    o: 'Dimdom és Zéti játéka',
    t: 'c',
    tp: 10,
    min: 2,
    max: 6,
    pl: {
      ÁRON: [2, 3, 2, 0, 0, 1],
      ÁKOS: [1, 2, 1, 0, 0, 0],
      BAKAI: [4, 5, 1, 0, 0, 0],
      DANI: [2, 3, 3, 0, 2, 0],
      DIMDOM: [2, 3, 3, 1, 1, 0],
      ZÉTI: [3, 1, 2, 2, 2, 0],
    },
  },
  { n: 'Wizard', o: 'Zéti játéka', t: 'c', tp: 0, min: 2, max: 6, pl: {} },
  { n: 'Zöld Kártya', o: 'Zéti játéka', t: 'c', tp: 0, min: 2, max: 6, pl: {} },
  {
    n: '7 Csoda',
    o: 'Zéti játéka',
    t: 'c',
    tp: 2,
    min: 2,
    max: 6,
    pl: {
      ÁRON: [0, 0, 0, 2, 0, 0],
      BAKAI: [0, 2, 0, 0, 0, 0],
      DANI: [0, 0, 2, 0, 0, 0],
      DIMDOM: [2, 0, 0, 0, 0, 0],
      ZÉTI: [0, 0, 0, 0, 2, 0],
    },
  },
  {
    n: '1% - A csekély esélyek játéka',
    o: 'Dimdom játéka',
    t: 'w',
    tp: 4,
    min: 2,
    max: 6,
    wl: [1, 0, 1, 0, 1, 1],
    jp: [4, 4, 4, 4, 4, 4],
  },
];

function expandRawGame(raw) {
  const id = slugifyGameId(raw.n);
  const coverTheme = SPECIAL_COVER_THEMES[id] || 'default';
  const owners = parseOwners(raw.o);
  const base = {
    id,
    name: raw.n,
    owners,
    owner: formatOwnersLabel(owners),
    minPlayers: raw.min || 2,
    maxPlayers: raw.max || 6,
    plays: raw.tp || 0,
    coverTheme,
    coverUrl: '',
    seedVersion: SEED_VERSION,
  };

  if (raw.t === 'c') {
    const pCount = getPlacementCount(raw.max || 6);
    const stats = {};
    CLUB_MEMBERS.forEach((m) => {
      const arr = raw.pl?.[m] || [];
      stats[m] = {};
      for (let i = 1; i <= pCount; i++) {
        stats[m][`p${i}`] = Number(arr[i - 1]) || 0;
      }
    });
    return { ...base, type: 'competitive', stats };
  }

  if (raw.t === 'w') {
    const stats = {};
    const playerPlays = {};
    CLUB_MEMBERS.forEach((m, idx) => {
      const w = Number(raw.wl?.[idx]) || 0;
      const p = Number(raw.jp?.[idx]) || 0;
      stats[m] = { win: w, lose: Math.max(0, p - w) };
      playerPlays[m] = p;
    });
    return { ...base, type: 'winloss', playerPlays, stats };
  }

  if (raw.t === 'k') {
    const outcomes =
      Array.isArray(raw.oc) && raw.oc.length > 0
        ? raw.oc
        : ['Győzelem', 'Vereség'];
    const stats = {};
    const playerPlays = {};
    CLUB_MEMBERS.forEach((m, idx) => {
      stats[m] = {};
      outcomes.forEach((o) => {
        stats[m][o] = Number(raw.co?.[o]?.[idx]) || 0;
      });
      playerPlays[m] = Array.isArray(raw.jp) ? Number(raw.jp[idx]) || 0 : 0;
    });
    return { ...base, type: 'cooperative', outcomes, playerPlays, stats };
  }

  if (raw.t === 'kr') {
    const { stats, playerPlays } = createEmptyCoopRoundsStats();
    return { ...base, type: 'coop_rounds', playerPlays, stats };
  }

  if (raw.t === 'km') {
    const { stats, playerPlays } = createEmptyCoopMissionsStats();
    return { ...base, type: 'coop_missions', playerPlays, stats };
  }

  // raw.t === 'r' (szerepalapú)
  const roles =
    Array.isArray(raw.rl) && raw.rl.length > 0
      ? raw.rl
      : ['Sheriff', 'Deputy', 'Bandita', 'Renegát'];
  const stats = {};
  const rolePlays = {};
  const playerPlays = {};
  CLUB_MEMBERS.forEach((m, idx) => {
    stats[m] = {};
    rolePlays[m] = {};
    roles.forEach((r) => {
      const w = Number(raw.rs?.[r]?.[idx]) || 0;
      stats[m][r] = w;
      rolePlays[m][r] = w;
    });
    playerPlays[m] = Array.isArray(raw.jp) ? Number(raw.jp[idx]) || 0 : 0;
  });
  return { ...base, type: 'role', roles, playerPlays, stats, rolePlays };
}

const ALL_88_GAMES = RAW_88_GAMES.map(expandRawGame);

// ============================================================================
// ELSŐ 10 ALKALOM (IDŐVONAL MINTAADATOK — ÉLŐBEN SZÁMOLJA A POLC STATJAIT)
// ============================================================================
const INITIAL_10_SESSIONS = [
  {
    id: 'alkalom-01',
    number: 1,
    date: '2024-01-12',
    location: 'Zétinél',
    attendees: ['ÁRON', 'ÁKOS', 'BAKAI', 'DANI', 'DIMDOM', 'ZÉTI'],
    notes:
      'Évindító klubest, bemelegítésnek Kingdomino és egy nagy Camel Up futam.',
    seedVersion: TIMELINE_SEED_VERSION,
    matches: [
      {
        id: 'm-01-1',
        gameId: 'kingdomino',
        gameName: 'Kingdomino',
        placements: { DIMDOM: 1, ZÉTI: 2, ÁRON: 3, DANI: 4 },
      },
      {
        id: 'm-01-2',
        gameId: 'camel-up',
        gameName: 'Camel Up',
        placements: { ZÉTI: 1, DIMDOM: 2, ÁRON: 3, BAKAI: 4, ÁKOS: 5, DANI: 6 },
      },
      {
        id: 'm-01-3',
        gameId: 'bang-kockajatek',
        gameName: 'Bang! Kockajáték',
        roleEntries: {
          ÁRON: { role: 'Sheriff', won: false },
          ÁKOS: { role: 'Bandita', won: true },
          BAKAI: { role: 'Deputy', won: false },
          DANI: { role: 'Renegát', won: false },
          DIMDOM: { role: 'Bandita', won: true },
          ZÉTI: { role: 'Bandita', won: true },
        },
      },
    ],
  },
  {
    id: 'alkalom-02',
    number: 2,
    date: '2024-01-26',
    location: 'Daninál',
    attendees: ['ÁRON', 'BAKAI', 'DANI', 'DIMDOM', 'ZÉTI'],
    notes: 'Bestiák és sivatagi túlélés.',
    seedVersion: TIMELINE_SEED_VERSION,
    matches: [
      {
        id: 'm-02-1',
        gameId: 'bajos-kis-bestiak',
        gameName: 'Bájos Kis Bestiák',
        placements: { ZÉTI: 1, BAKAI: 2, DANI: 3, ÁRON: 4, DIMDOM: 5 },
      },
      {
        id: 'm-02-2',
        gameId: 'a-tiltott-sivatag',
        gameName: 'A Tiltott Sivatag',
        players: ['ÁRON', 'BAKAI', 'DANI', 'DIMDOM', 'ZÉTI'],
        outcome: 'Vízhiány',
      },
      {
        id: 'm-02-3',
        gameId: 'sushi-go-party',
        gameName: 'Sushi Go Party',
        placements: { DIMDOM: 1, ÁRON: 2, ZÉTI: 3, DANI: 4, BAKAI: 5 },
      },
    ],
  },
  {
    id: 'alkalom-03',
    number: 3,
    date: '2024-02-09',
    location: 'Dimdomnál',
    attendees: ['ÁRON', 'ÁKOS', 'BAKAI', 'DANI', 'DIMDOM', 'ZÉTI'],
    notes:
      'Hosszabb stratégiai este, Mars terraformálása + könnyedebb levezetés.',
    seedVersion: TIMELINE_SEED_VERSION,
    matches: [
      {
        id: 'm-03-1',
        gameId: 'a-mars-terraformalasa',
        gameName: 'A Mars terraformálása',
        placements: { DIMDOM: 1, DANI: 2, BAKAI: 3, ZÉTI: 4, ÁRON: 5 },
      },
      {
        id: 'm-03-2',
        gameId: 'spicy',
        gameName: 'Spicy',
        placements: { ÁRON: 1, ZÉTI: 2, ÁKOS: 3, BAKAI: 4, DIMDOM: 5, DANI: 6 },
      },
    ],
  },
  {
    id: 'alkalom-04',
    number: 4,
    date: '2024-02-23',
    location: 'Zétinél',
    attendees: ['ÁRON', 'ÁKOS', 'DANI', 'DIMDOM', 'ZÉTI'],
    notes: 'Unmatched párbajok és Splendor.',
    seedVersion: TIMELINE_SEED_VERSION,
    matches: [
      {
        id: 'm-04-1',
        gameId: 'unmatched',
        gameName: 'Unmatched',
        placements: { DANI: 1, ZÉTI: 2, ÁRON: 3, ÁKOS: 4 },
      },
      {
        id: 'm-04-2',
        gameId: 'splendor-marvel',
        gameName: 'Splendor Marvel',
        placements: { DIMDOM: 1, ZÉTI: 2, ÁRON: 3, DANI: 4 },
      },
      {
        id: 'm-04-3',
        gameId: 'bang-kockajatek',
        gameName: 'Bang! Kockajáték',
        roleEntries: {
          ÁRON: { role: 'Sheriff', won: false },
          ÁKOS: { role: 'Bandita', won: false },
          DANI: { role: 'Renegát', won: true },
          DIMDOM: { role: 'Bandita', won: false },
          ZÉTI: { role: 'Deputy', won: false },
        },
      },
    ],
  },
  {
    id: 'alkalom-05',
    number: 5,
    date: '2024-03-08',
    location: 'Bakainál',
    attendees: ['ÁRON', 'ÁKOS', 'BAKAI', 'DANI', 'DIMDOM', 'ZÉTI'],
    notes: 'Teltházas péntek este, sok pörgős kártyajáték.',
    seedVersion: TIMELINE_SEED_VERSION,
    matches: [
      {
        id: 'm-05-1',
        gameId: 'cat-lady',
        gameName: 'Cat Lady',
        placements: { ÁRON: 1, DANI: 2, ZÉTI: 3, DIMDOM: 4, BAKAI: 5, ÁKOS: 6 },
      },
      {
        id: 'm-05-2',
        gameId: 'poharkoszonto',
        gameName: 'Pohárköszöntő',
        placements: { DIMDOM: 1, ÁRON: 2, ZÉTI: 3, ÁKOS: 4, BAKAI: 5, DANI: 6 },
      },
      {
        id: 'm-05-3',
        gameId: 'szokapocs',
        gameName: 'Szókapocs',
        players: ['ÁRON', 'ÁKOS', 'BAKAI', 'DANI', 'DIMDOM', 'ZÉTI'],
        outcome: 'Győzelem',
      },
      {
        id: 'm-05-4',
        gameId: 'trio',
        gameName: 'Trio',
        placements: { BAKAI: 1, DIMDOM: 2, DANI: 3, ZÉTI: 4, ÁKOS: 5 },
      },
    ],
  },
  {
    id: 'alkalom-06',
    number: 6,
    date: '2024-03-22',
    location: 'Daninál',
    attendees: ['ÁRON', 'BAKAI', 'DANI', 'DIMDOM', 'ZÉTI'],
    notes: 'Kooperatív kihívás és visszavágó a Bestiákban.',
    seedVersion: TIMELINE_SEED_VERSION,
    matches: [
      {
        id: 'm-06-1',
        gameId: 'bajos-kis-bestiak',
        gameName: 'Bájos Kis Bestiák',
        placements: { DIMDOM: 1, ÁRON: 2, ZÉTI: 3, DANI: 4, BAKAI: 5 },
      },
      {
        id: 'm-06-2',
        gameId: 'gepregeny',
        gameName: 'Gépregény',
        players: ['ÁRON', 'BAKAI', 'DANI', 'DIMDOM', 'ZÉTI'],
        missionNumber: 2,
        missionCompleted: true,
      },
      {
        id: 'm-06-3',
        gameId: 'wanted',
        gameName: 'Wanted',
        placements: { BAKAI: 1, ÁRON: 2, DIMDOM: 3, DANI: 4, ZÉTI: 5 },
      },
    ],
  },
  {
    id: 'alkalom-07',
    number: 7,
    date: '2024-04-05',
    location: 'Zétinél',
    attendees: ['ÁRON', 'ÁKOS', 'BAKAI', 'DANI', 'DIMDOM', 'ZÉTI'],
    notes: 'Teveverseny és Fröccs bajnokság.',
    seedVersion: TIMELINE_SEED_VERSION,
    matches: [
      {
        id: 'm-07-1',
        gameId: 'camel-up',
        gameName: 'Camel Up',
        placements: { ÁRON: 1, BAKAI: 2, DIMDOM: 3, ZÉTI: 4, DANI: 5, ÁKOS: 6 },
      },
      {
        id: 'm-07-2',
        gameId: 'froccs',
        gameName: 'Fröccs',
        placements: { ÁKOS: 1, DIMDOM: 2, ZÉTI: 3, ÁRON: 4, DANI: 5, BAKAI: 6 },
      },
      {
        id: 'm-07-3',
        gameId: 'bang-kockajatek',
        gameName: 'Bang! Kockajáték',
        roleEntries: {
          ÁRON: { role: 'Élő', won: true },
          ÁKOS: { role: 'Élőhalott', won: false },
          BAKAI: { role: 'Élőhalott', won: false },
          DANI: { role: 'Élőhalott', won: false },
          DIMDOM: { role: 'Élő', won: true },
          ZÉTI: { role: 'Élő', won: true },
        },
      },
    ],
  },
  {
    id: 'alkalom-08',
    number: 8,
    date: '2024-04-19',
    location: 'Dimdomnál',
    attendees: ['ÁRON', 'BAKAI', 'DANI', 'DIMDOM', 'ZÉTI'],
    notes: 'Flip 7 őrület és Kingdomino duplázás.',
    seedVersion: TIMELINE_SEED_VERSION,
    matches: [
      {
        id: 'm-08-1',
        gameId: 'flip-7',
        gameName: 'Flip 7',
        placements: { DANI: 1, DIMDOM: 2, ZÉTI: 3, BAKAI: 4, ÁRON: 5 },
      },
      {
        id: 'm-08-2',
        gameId: 'kingdomino',
        gameName: 'Kingdomino',
        placements: { ZÉTI: 1, ÁRON: 2, BAKAI: 3, DANI: 4 },
      },
      {
        id: 'm-08-3',
        gameId: 'a-tiltott-sivatag',
        gameName: 'A Tiltott Sivatag',
        players: ['ÁRON', 'BAKAI', 'DANI', 'DIMDOM', 'ZÉTI'],
        outcome: 'Győzelem',
      },
      {
        id: 'm-08-4',
        gameId: 'top-10',
        gameName: 'TOP 10',
        players: ['ÁRON', 'BAKAI', 'DANI', 'DIMDOM', 'ZÉTI'],
        roundsReached: 5,
      },
    ],
  },
  {
    id: 'alkalom-09',
    number: 9,
    date: '2024-05-03',
    location: 'Ákosnál',
    attendees: ['ÁRON', 'ÁKOS', 'BAKAI', 'DANI', 'DIMDOM', 'ZÉTI'],
    notes: 'Unmatched és Muffin Time káosz.',
    seedVersion: TIMELINE_SEED_VERSION,
    matches: [
      {
        id: 'm-09-1',
        gameId: 'unmatched',
        gameName: 'Unmatched',
        placements: { ÁKOS: 1, DANI: 2, BAKAI: 3, ZÉTI: 4 },
      },
      {
        id: 'm-09-2',
        gameId: 'muffin-time',
        gameName: 'Muffin Time',
        results: {
          ÁRON: 'lose',
          ÁKOS: 'lose',
          BAKAI: 'win',
          DANI: 'lose',
          DIMDOM: 'lose',
          ZÉTI: 'lose',
        },
      },
      {
        id: 'm-09-3',
        gameId: 'sushi-go-party',
        gameName: 'Sushi Go Party',
        placements: { ZÉTI: 1, BAKAI: 2, DANI: 3, ÁRON: 4, DIMDOM: 5, ÁKOS: 6 },
      },
    ],
  },
  {
    id: 'alkalom-10',
    number: 10,
    date: '2024-05-17',
    location: 'Zétinél',
    attendees: ['ÁRON', 'ÁKOS', 'BAKAI', 'DANI', 'DIMDOM', 'ZÉTI'],
    notes: 'Jubileumi 10. alkalom!',
    seedVersion: TIMELINE_SEED_VERSION,
    matches: [
      {
        id: 'm-10-1',
        gameId: 'splendor-marvel',
        gameName: 'Splendor Marvel',
        placements: { ÁRON: 1, DIMDOM: 2, ZÉTI: 3, BAKAI: 4 },
      },
      {
        id: 'm-10-2',
        gameId: 'bajos-kis-bestiak',
        gameName: 'Bájos Kis Bestiák',
        placements: { ÁKOS: 1, DANI: 2, ZÉTI: 3, ÁRON: 4, DIMDOM: 5, BAKAI: 6 },
      },
      {
        id: 'm-10-3',
        gameId: 'camel-up',
        gameName: 'Camel Up',
        placements: { DIMDOM: 1, ZÉTI: 2, ÁKOS: 3, ÁRON: 4, DANI: 5, BAKAI: 6 },
      },
      {
        id: 'm-10-4',
        gameId: 'trio',
        gameName: 'Trio',
        placements: { ZÉTI: 1, DANI: 2, DIMDOM: 3, BAKAI: 4, ÁKOS: 5 },
      },
    ],
  },
];

function formatDateHu(dateStr) {
  if (!dateStr) return 'Ismeretlen dátum';
  try {
    const [y, m, d] = dateStr.split('-').map(Number);
    if (!y || !m || !d) return dateStr;
    const months = [
      'jan.',
      'feb.',
      'márc.',
      'ápr.',
      'máj.',
      'jún.',
      'júl.',
      'aug.',
      'szept.',
      'okt.',
      'nov.',
      'dec.',
    ];
    return `${y}. ${months[m - 1] || ''} ${d}.`;
  } catch {
    return dateStr;
  }
}

// ============================================================================
// POLC STATISZTIKÁK ÉLŐ KISZÁMÍTÁSA AZ IDŐVONAL ALKALMAIBÓL (NULLÁZÁS + AGGREGÁLÁS)
// ============================================================================
function computeGamesWithTimelineStats(baseGames, sessions) {
  const map = new Map();

  // 1. Minden játék statisztikájának lenullázása
  baseGames.forEach((g) => {
    const norm = normalizeGame(g);
    if (!norm) return;

    if (norm.type === 'competitive') {
      map.set(norm.id, {
        ...norm,
        plays: 0,
        stats: createEmptyCompetitiveStats(norm.maxPlayers),
      });
    } else if (norm.type === 'winloss') {
      const { stats, playerPlays } = createEmptyWinLossStats();
      map.set(norm.id, {
        ...norm,
        plays: 0,
        stats,
        playerPlays,
      });
    } else if (norm.type === 'cooperative') {
      const { stats, playerPlays } = createEmptyCoopStats(norm.outcomes);
      map.set(norm.id, {
        ...norm,
        plays: 0,
        stats,
        playerPlays,
      });
    } else if (norm.type === 'coop_rounds') {
      const { stats, playerPlays } = createEmptyCoopRoundsStats();
      map.set(norm.id, {
        ...norm,
        plays: 0,
        bestRound: 0,
        totalRounds: 0,
        stats,
        playerPlays,
      });
    } else if (norm.type === 'coop_missions') {
      const { stats, playerPlays } = createEmptyCoopMissionsStats();
      map.set(norm.id, {
        ...norm,
        plays: 0,
        completedMissions: 0,
        failedMissions: 0,
        maxMission: 0,
        stats,
        playerPlays,
      });
    } else {
      const { stats, rolePlays, playerPlays } = createEmptyRoleStats(
        norm.roles
      );
      map.set(norm.id, {
        ...norm,
        plays: 0,
        stats,
        rolePlays,
        playerPlays,
      });
    }
  });

  // 2. Statisztikák felépítése kizárólag az Idővonal partijaiból
  (sessions || []).forEach((session) => {
    (session.matches || []).forEach((match) => {
      const game = map.get(match.gameId);
      if (!game) return;
      if (getMatchMismatchError(match, game)) return;

      game.plays += 1;

      if (game.type === 'competitive') {
        const pCount = getPlacementCount(game.maxPlayers);
        const placements = match.placements || {};
        Object.entries(placements).forEach(([member, place]) => {
          const p = Number(place);
          if (p >= 1 && p <= pCount && game.stats[member]) {
            game.stats[member][`p${p}`] =
              (game.stats[member][`p${p}`] || 0) + 1;
          }
        });
      } else if (game.type === 'winloss') {
        if (match.results && typeof match.results === 'object') {
          Object.entries(match.results).forEach(([member, res]) => {
            if (!game.stats[member]) return;
            if (res === 'win') {
              game.stats[member].win += 1;
              game.playerPlays[member] += 1;
            } else if (res === 'lose') {
              game.stats[member].lose += 1;
              game.playerPlays[member] += 1;
            }
          });
        } else {
          // Visszafelé kompatibilitás régi players + winners formátummal
          const participants =
            Array.isArray(match.players) && match.players.length > 0
              ? match.players
              : session.attendees || [];
          const legacyWinners = match.winners || {};
          participants.forEach((m) => {
            if (!game.stats[m]) return;
            game.playerPlays[m] += 1;
            if (legacyWinners[m]) {
              game.stats[m].win += 1;
            } else {
              game.stats[m].lose += 1;
            }
          });
        }
      } else if (game.type === 'cooperative') {
        const participants =
          Array.isArray(match.players) && match.players.length > 0
            ? match.players
            : session.attendees || [];
        const outcome = match.outcome || '';

        if (outcome && !game.outcomes.includes(outcome)) {
          game.outcomes = [...game.outcomes, outcome];
          CLUB_MEMBERS.forEach((m) => {
            game.stats[m][outcome] = 0;
          });
        }

        participants.forEach((m) => {
          if (game.playerPlays[m] !== undefined) {
            game.playerPlays[m] += 1;
          }
          if (
            outcome &&
            game.stats[m] &&
            game.stats[m][outcome] !== undefined
          ) {
            game.stats[m][outcome] += 1;
          }
        });
      } else if (game.type === 'coop_rounds') {
        const participants =
          Array.isArray(match.players) && match.players.length > 0
            ? match.players
            : session.attendees || [];
        const rounds = Math.max(0, Number(match.roundsReached) || 0);

        game.totalRounds = (game.totalRounds || 0) + rounds;
        game.bestRound = Math.max(game.bestRound || 0, rounds);

        participants.forEach((m) => {
          if (!game.stats[m]) return;
          game.playerPlays[m] += 1;
          game.stats[m].totalRounds += rounds;
          game.stats[m].bestRound = Math.max(game.stats[m].bestRound, rounds);
        });
      } else if (game.type === 'coop_missions') {
        const participants =
          Array.isArray(match.players) && match.players.length > 0
            ? match.players
            : session.attendees || [];
        const missionNum = Math.max(1, Number(match.missionNumber) || 1);
        const completed =
          match.missionCompleted !== undefined
            ? Boolean(match.missionCompleted)
            : match.outcome === 'Teljesített';

        if (completed) {
          game.completedMissions = (game.completedMissions || 0) + 1;
          game.maxMission = Math.max(game.maxMission || 0, missionNum);
        } else {
          game.failedMissions = (game.failedMissions || 0) + 1;
        }

        participants.forEach((m) => {
          if (!game.stats[m]) return;
          game.playerPlays[m] += 1;
          if (completed) {
            game.stats[m].completed += 1;
            game.stats[m].maxMission = Math.max(
              game.stats[m].maxMission,
              missionNum
            );
          } else {
            game.stats[m].failed += 1;
          }
        });
      } else if (game.type === 'role') {
        if (match.roleEntries && typeof match.roleEntries === 'object') {
          Object.entries(match.roleEntries).forEach(([member, entry]) => {
            if (!entry || !entry.role || !game.stats[member]) return;
            const role = entry.role;
            if (!game.roles.includes(role)) {
              game.roles = [...game.roles, role];
              CLUB_MEMBERS.forEach((m) => {
                game.stats[m][role] = 0;
                game.rolePlays[m][role] = 0;
              });
            }
            game.playerPlays[member] += 1;
            game.rolePlays[member][role] =
              (game.rolePlays[member][role] || 0) + 1;
            if (entry.won) {
              game.stats[member][role] = (game.stats[member][role] || 0) + 1;
            }
          });
        } else {
          // Visszafelé kompatibilitás régi players + winners formátummal
          const participants =
            Array.isArray(match.players) && match.players.length > 0
              ? match.players
              : session.attendees || [];
          participants.forEach((m) => {
            if (game.playerPlays[m] !== undefined) {
              game.playerPlays[m] += 1;
            }
          });

          const winners = match.winners || {};
          Object.entries(winners).forEach(([member, role]) => {
            if (!role || !game.stats[member]) return;
            if (!game.roles.includes(role)) {
              game.roles = [...game.roles, role];
              CLUB_MEMBERS.forEach((m) => {
                game.stats[m][role] = 0;
                game.rolePlays[m][role] = 0;
              });
            }
            game.stats[member][role] += 1;
            game.rolePlays[member][role] += 1;
          });
        }
      }
    });
  });

  return Array.from(map.values());
}

// ============================================================================
// JÁTÉKOS (TAG) STATISZTIKÁK ÉLŐ KISZÁMÍTÁSA A POLCBÓL ÉS AZ IDŐVONALBÓL
// ============================================================================
const MEMBER_DISPLAY_NAME = {
  ÁRON: 'Áron',
  ÁKOS: 'Ákos',
  BAKAI: 'Bakai',
  DANI: 'Dani',
  DIMDOM: 'Dimdom',
  ZÉTI: 'Zéti',
};

const MEMBER_HOST_KEYWORDS = {
  ÁRON: ['aron'],
  ÁKOS: ['akos'],
  BAKAI: ['bakai'],
  DANI: ['dani'],
  DIMDOM: ['dimdom'],
  ZÉTI: ['zeti'],
};

function normalizeSimpleText(str) {
  return String(str || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

function computePlayerStats(games, sessions) {
  const gameMap = new Map();
  (games || []).forEach((g) => gameMap.set(g.id, g));

  const statsMap = {};
  CLUB_MEMBERS.forEach((member) => {
    statsMap[member] = {
      name: member,
      displayName: MEMBER_DISPLAY_NAME[member] || member,
      attendances: 0,
      totalPlays: 0,
      nonCoopPlays: 0,
      wins: 0,
      winRate: 0,
      bestPlayerCount: 0,
      bestGames: [],
      hostedCount: 0,
      ownedGamesCount: 0,
    };
  });

  // 1. Részvételek, házigazdaság, játszmák és nem kooperatív győzelmek az Idővonalról
  (sessions || []).forEach((session) => {
    const attendees = Array.isArray(session.attendees) ? session.attendees : [];
    attendees.forEach((m) => {
      if (statsMap[m]) statsMap[m].attendances += 1;
    });

    // Házigazdaság felismerése a helyszín szövege alapján (pl. "Zétinél", "Áronék")
    const locNorm = normalizeSimpleText(session.location);
    if (locNorm) {
      CLUB_MEMBERS.forEach((m) => {
        const keywords = MEMBER_HOST_KEYWORDS[m] || [];
        if (keywords.some((kw) => locNorm.includes(kw))) {
          statsMap[m].hostedCount += 1;
        }
      });
    }

    // Partik feldolgozása
    (session.matches || []).forEach((match) => {
      const game = gameMap.get(match.gameId);
      if (!game) return;
      if (getMatchMismatchError(match, game)) return;

      if (game.type === 'competitive') {
        Object.entries(match.placements || {}).forEach(([member, place]) => {
          const p = Number(place);
          if (!statsMap[member] || p < 1) return;
          statsMap[member].totalPlays += 1;
          statsMap[member].nonCoopPlays += 1;
          if (p === 1) statsMap[member].wins += 1;
        });
      } else if (game.type === 'winloss') {
        if (match.results && typeof match.results === 'object') {
          Object.entries(match.results).forEach(([member, res]) => {
            if (!statsMap[member]) return;
            if (res === 'win' || res === 'lose') {
              statsMap[member].totalPlays += 1;
              statsMap[member].nonCoopPlays += 1;
              if (res === 'win') statsMap[member].wins += 1;
            }
          });
        } else {
          const participants =
            Array.isArray(match.players) && match.players.length > 0
              ? match.players
              : attendees;
          const legacyWinners = match.winners || {};
          participants.forEach((m) => {
            if (!statsMap[m]) return;
            statsMap[m].totalPlays += 1;
            statsMap[m].nonCoopPlays += 1;
            if (legacyWinners[m]) statsMap[m].wins += 1;
          });
        }
      } else if (game.type === 'role') {
        if (match.roleEntries && typeof match.roleEntries === 'object') {
          Object.entries(match.roleEntries).forEach(([member, entry]) => {
            if (!statsMap[member] || !entry || !entry.role) return;
            statsMap[member].totalPlays += 1;
            statsMap[member].nonCoopPlays += 1;
            if (entry.won) statsMap[member].wins += 1;
          });
        } else {
          const participants =
            Array.isArray(match.players) && match.players.length > 0
              ? match.players
              : attendees;
          const legacyWinners = match.winners || {};
          participants.forEach((m) => {
            if (!statsMap[m]) return;
            statsMap[m].totalPlays += 1;
            statsMap[m].nonCoopPlays += 1;
            if (legacyWinners[m]) statsMap[m].wins += 1;
          });
        }
      } else {
        // Kooperatív játékok: játszmába beleszámít, győzelembe NEM
        const participants =
          Array.isArray(match.players) && match.players.length > 0
            ? match.players
            : attendees;
        participants.forEach((m) => {
          if (statsMap[m]) statsMap[m].totalPlays += 1;
        });
      }
    });
  });

  // 2. Saját társasok száma és "Legjobb játékos" címek a Polcról
  (games || []).forEach((game) => {
    const owners = Array.isArray(game.owners)
      ? game.owners
      : parseOwners(game.owner);
    owners.forEach((ownerName) => {
      const normOwner = normalizeSimpleText(ownerName);
      CLUB_MEMBERS.forEach((m) => {
        if (normalizeSimpleText(MEMBER_DISPLAY_NAME[m]) === normOwner) {
          statsMap[m].ownedGamesCount += 1;
        }
      });
    });

    if (!isCooperativeType(game.type) && (Number(game.plays) || 0) > 0) {
      const { ranking } = getGameRanking(game);
      const active = ranking.filter((r) => r.plays > 0);
      if (active.length > 0) {
        const maxScore = Math.max(...active.map((r) => r.score));
        if (maxScore > 0) {
          active.forEach((r) => {
            if (Math.abs(r.score - maxScore) < 1e-9 && statsMap[r.name]) {
              statsMap[r.name].bestPlayerCount += 1;
              statsMap[r.name].bestGames.push({
                id: game.id,
                name: game.name,
                score: r.score,
              });
            }
          });
        }
      }
    }
  });

  // Győzelmi arány kiszámítása
  return CLUB_MEMBERS.map((m) => {
    const s = statsMap[m];
    s.winRate = s.nonCoopPlays > 0 ? (s.wins / s.nonCoopPlays) * 100 : 0;
    s.bestGames.sort((a, b) =>
      a.name.localeCompare(b.name, 'hu', { sensitivity: 'base' })
    );
    return s;
  });
}

// ============================================================================
// DEFENZÍV ADATNORMALIZÁLÁS ÉS PONTSZÁMÍTÁS
// ============================================================================
function lookupMemberObj(obj, member) {
  if (!obj || typeof obj !== 'object') return {};
  if (obj[member] && typeof obj[member] === 'object') return obj[member];
  const lower = member.toLowerCase();
  for (const key of Object.keys(obj)) {
    if (
      key.toLowerCase() === lower ||
      MEMBER_NAME_MAP[key.toLowerCase()] === member
    ) {
      if (obj[key] && typeof obj[key] === 'object') return obj[key];
    }
  }
  return {};
}

function lookupMemberNumber(obj, member) {
  if (!obj || typeof obj !== 'object') return 0;
  if (obj[member] !== undefined) return Number(obj[member]) || 0;
  const lower = member.toLowerCase();
  for (const key of Object.keys(obj)) {
    if (
      key.toLowerCase() === lower ||
      MEMBER_NAME_MAP[key.toLowerCase()] === member
    ) {
      return Number(obj[key]) || 0;
    }
  }
  return 0;
}

function normalizeGame(raw) {
  if (!raw || typeof raw !== 'object') return null;

  const type =
    raw.type === 'cooperative' ||
    raw.type === 'coop_rounds' ||
    raw.type === 'coop_missions' ||
    raw.type === 'role' ||
    raw.type === 'competitive' ||
    raw.type === 'winloss'
      ? raw.type
      : 'competitive';

  const minPlayers = Math.max(1, Number(raw.minPlayers) || 2);
  const maxPlayers = Math.max(minPlayers, Number(raw.maxPlayers) || 6);
  const plays = Math.max(0, Number(raw.plays) || 0);
  const owners = parseOwners(raw.owner, raw.owners);
  const ownerLabel = formatOwnersLabel(owners);

  if (type === 'competitive') {
    const pCount = getPlacementCount(maxPlayers);
    const normalizedStats = {};
    CLUB_MEMBERS.forEach((m) => {
      const mRaw = lookupMemberObj(raw.stats, m);
      normalizedStats[m] = {};
      for (let i = 1; i <= pCount; i++) {
        normalizedStats[m][`p${i}`] = Math.max(0, Number(mRaw[`p${i}`]) || 0);
      }
    });

    const scoreColumns = Array.isArray(raw.scoreColumns)
      ? raw.scoreColumns
          .map((s) => String(s || '').trim())
          .filter(Boolean)
          .slice(0, 3)
      : [];

    return {
      id: raw.id || `game-${Date.now()}`,
      name: raw.name || 'Névtelen játék',
      owners,
      owner: ownerLabel,
      type,
      minPlayers,
      maxPlayers,
      plays,
      scoreColumns,
      coverTheme: raw.coverTheme || 'default',
      coverUrl: raw.coverUrl || '',
      seedVersion: raw.seedVersion || null,
      stats: normalizedStats,
    };
  }

  if (type === 'winloss') {
    const normalizedStats = {};
    const normalizedPlayerPlays = {};
    CLUB_MEMBERS.forEach((m) => {
      const mRaw = lookupMemberObj(raw.stats, m);
      const win = Math.max(0, Number(mRaw.win) || 0);
      const lose = Math.max(0, Number(mRaw.lose) || 0);
      normalizedStats[m] = { win, lose };
      normalizedPlayerPlays[m] = Math.max(
        win + lose,
        lookupMemberNumber(raw.playerPlays, m)
      );
    });

    return {
      id: raw.id || `game-${Date.now()}`,
      name: raw.name || 'Névtelen játék',
      owners,
      owner: ownerLabel,
      type: 'winloss',
      minPlayers,
      maxPlayers,
      plays,
      coverTheme: raw.coverTheme || 'default',
      coverUrl: raw.coverUrl || '',
      seedVersion: raw.seedVersion || null,
      playerPlays: normalizedPlayerPlays,
      stats: normalizedStats,
    };
  }

  if (type === 'role') {
    const roles =
      Array.isArray(raw.roles) && raw.roles.length > 0
        ? raw.roles.map((r) => String(r).trim()).filter(Boolean)
        : ['Sheriff', 'Deputy', 'Bandita', 'Renegát'];

    const normalizedStats = {};
    const normalizedRolePlays = {};
    const normalizedPlayerPlays = {};

    CLUB_MEMBERS.forEach((m) => {
      const mRaw = lookupMemberObj(raw.stats, m);
      const mRolePlaysRaw = lookupMemberObj(raw.rolePlays, m);
      normalizedStats[m] = {};
      normalizedRolePlays[m] = {};
      roles.forEach((r) => {
        const w = Math.max(0, Number(mRaw[r]) || 0);
        normalizedStats[m][r] = w;
        normalizedRolePlays[m][r] = Math.max(w, Number(mRolePlaysRaw[r]) || 0);
      });
      const fallbackPlays = Number(mRaw.plays) || 0;
      normalizedPlayerPlays[m] = Math.max(
        0,
        lookupMemberNumber(raw.playerPlays, m) || fallbackPlays
      );
    });

    return {
      id: raw.id || `game-${Date.now()}`,
      name: raw.name || 'Névtelen játék',
      owners,
      owner: ownerLabel,
      type,
      minPlayers,
      maxPlayers,
      plays,
      coverTheme: raw.coverTheme || 'default',
      coverUrl: raw.coverUrl || '',
      seedVersion: raw.seedVersion || null,
      roles,
      playerPlays: normalizedPlayerPlays,
      rolePlays: normalizedRolePlays,
      stats: normalizedStats,
    };
  }

  if (type === 'coop_rounds') {
    const normalizedStats = {};
    const normalizedPlayerPlays = {};
    CLUB_MEMBERS.forEach((m) => {
      const mRaw = lookupMemberObj(raw.stats, m);
      normalizedStats[m] = {
        totalRounds: Math.max(0, Number(mRaw.totalRounds) || 0),
        bestRound: Math.max(0, Number(mRaw.bestRound) || 0),
      };
      normalizedPlayerPlays[m] = Math.max(
        0,
        lookupMemberNumber(raw.playerPlays, m)
      );
    });
    return {
      id: raw.id || `game-${Date.now()}`,
      name: raw.name || 'Névtelen játék',
      owners,
      owner: ownerLabel,
      type: 'coop_rounds',
      minPlayers,
      maxPlayers,
      plays,
      bestRound: Math.max(0, Number(raw.bestRound) || 0),
      totalRounds: Math.max(0, Number(raw.totalRounds) || 0),
      coverTheme: raw.coverTheme || 'default',
      coverUrl: raw.coverUrl || '',
      seedVersion: raw.seedVersion || null,
      playerPlays: normalizedPlayerPlays,
      stats: normalizedStats,
    };
  }

  if (type === 'coop_missions') {
    const normalizedStats = {};
    const normalizedPlayerPlays = {};
    CLUB_MEMBERS.forEach((m) => {
      const mRaw = lookupMemberObj(raw.stats, m);
      normalizedStats[m] = {
        completed: Math.max(0, Number(mRaw.completed) || 0),
        failed: Math.max(0, Number(mRaw.failed) || 0),
        maxMission: Math.max(0, Number(mRaw.maxMission) || 0),
      };
      normalizedPlayerPlays[m] = Math.max(
        0,
        lookupMemberNumber(raw.playerPlays, m)
      );
    });
    return {
      id: raw.id || `game-${Date.now()}`,
      name: raw.name || 'Névtelen játék',
      owners,
      owner: ownerLabel,
      type: 'coop_missions',
      minPlayers,
      maxPlayers,
      plays,
      completedMissions: Math.max(0, Number(raw.completedMissions) || 0),
      failedMissions: Math.max(0, Number(raw.failedMissions) || 0),
      maxMission: Math.max(0, Number(raw.maxMission) || 0),
      coverTheme: raw.coverTheme || 'default',
      coverUrl: raw.coverUrl || '',
      seedVersion: raw.seedVersion || null,
      playerPlays: normalizedPlayerPlays,
      stats: normalizedStats,
    };
  }

  // Kooperatív (végkimenetel) típus
  const outcomes =
    Array.isArray(raw.outcomes) && raw.outcomes.length > 0
      ? raw.outcomes.map((o) => String(o).trim()).filter(Boolean)
      : ['Győzelem', 'Vereség'];

  const normalizedStats = {};
  const normalizedPlayerPlays = {};

  CLUB_MEMBERS.forEach((m) => {
    const mRaw = lookupMemberObj(raw.stats, m);
    normalizedStats[m] = {};
    outcomes.forEach((o) => {
      normalizedStats[m][o] = Math.max(0, Number(mRaw[o]) || 0);
    });
    normalizedPlayerPlays[m] = Math.max(
      0,
      lookupMemberNumber(raw.playerPlays, m)
    );
  });

  return {
    id: raw.id || `game-${Date.now()}`,
    name: raw.name || 'Névtelen játék',
    owners,
    owner: ownerLabel,
    type: 'cooperative',
    minPlayers,
    maxPlayers,
    plays,
    coverTheme: raw.coverTheme || 'default',
    coverUrl: raw.coverUrl || '',
    seedVersion: raw.seedVersion || null,
    outcomes,
    playerPlays: normalizedPlayerPlays,
    stats: normalizedStats,
  };
}

function getGameRanking(game) {
  if (!game || isCooperativeType(game.type)) {
    return { ranking: [], best: null };
  }

  if (game.type === 'competitive') {
    const pCount = getPlacementCount(game.maxPlayers);
    const ranking = CLUB_MEMBERS.map((member) => {
      const mStats = game.stats?.[member] || {};
      let playerPlays = 0;
      for (let i = 1; i <= pCount; i++) {
        playerPlays += Number(mStats[`p${i}`]) || 0;
      }
      const p1 = Number(mStats.p1) || 0;
      const p2 = Number(mStats.p2) || 0;
      const p3 = Number(mStats.p3) || 0;
      const p4 = Number(mStats.p4) || 0;
      const p5 = Number(mStats.p5) || 0;

      const score =
        playerPlays > 0
          ? (p1 * 3 + p2 * 2 + p3 * 1 + p4 * 0.1 + p5 * 0.01) / playerPlays
          : 0;

      return {
        name: member,
        plays: playerPlays,
        wins: p1,
        score,
      };
    });

    const active = ranking
      .filter((r) => r.plays > 0)
      .sort((a, b) => b.score - a.score);
    return { ranking, best: active[0] || null };
  }

  if (game.type === 'winloss') {
    const ranking = CLUB_MEMBERS.map((member) => {
      const mStats = game.stats?.[member] || {};
      const wins = Number(mStats.win) || 0;
      const loses = Number(mStats.lose) || 0;
      const playerPlays = wins + loses;
      const score = playerPlays > 0 ? (wins * 3) / playerPlays : 0;

      return {
        name: member,
        plays: playerPlays,
        wins,
        score,
      };
    });

    const active = ranking
      .filter((r) => r.plays > 0)
      .sort((a, b) => b.score - a.score);
    return { ranking, best: active[0] || null };
  }

  // Szerepalapú pontszámítás: (szerep-győzelmek * 3) / egyéni játszmák
  const roles = game.roles || [];
  const ranking = CLUB_MEMBERS.map((member) => {
    const mStats = game.stats?.[member] || {};
    const totalWins = roles.reduce(
      (acc, r) => acc + (Number(mStats[r]) || 0),
      0
    );
    const playerPlays = Number(game.playerPlays?.[member]) || 0;
    const score = playerPlays > 0 ? (totalWins * 3) / playerPlays : 0;

    return {
      name: member,
      plays: playerPlays,
      wins: totalWins,
      score,
    };
  });

  const active = ranking
    .filter((r) => r.plays > 0)
    .sort((a, b) => b.score - a.score);
  return { ranking, best: active[0] || null };
}

// Képfájl átméretezése és base64-re konvertálása (Firestore 1MB limit miatt)
function compressImageFile(file, maxWidth = 640, quality = 0.8) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxWidth / img.width);
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.onerror = reject;
      img.src = e.target.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

// ============================================================================
// EGYEDI SVG DOBOZBORÍTÓK (SOSE LEGYEN TÖRÖTT KÉP)
// ============================================================================
const PROCEDURAL_PALETTES = [
  ['#1e1b4b', '#312e81', '#f59e0b'],
  ['#064e3b', '#0f766e', '#34d399'],
  ['#450a0a', '#991b1b', '#fbbf24'],
  ['#172554', '#1d4ed8', '#38bdf8'],
  ['#3b0764', '#7e22ce', '#e879f9'],
  ['#431407', '#9a3412', '#fb923c'],
  ['#1e293b', '#334155', '#94a3b8'],
  ['#4c0519', '#9f1239', '#fda4af'],
];

function hashString(str) {
  let h = 0;
  for (let i = 0; i < str.length; i++) {
    h = (h * 31 + str.charCodeAt(i)) >>> 0;
  }
  return h;
}

function GameCoverArt({ game, className = 'w-full h-48' }) {
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [game?.coverUrl]);

  if (game?.coverUrl && !imgError) {
    return (
      <div className={`relative overflow-hidden bg-slate-900 ${className}`}>
        <img
          src={game.coverUrl}
          alt={game.name}
          onError={() => setImgError(true)}
          className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/20 to-transparent" />
      </div>
    );
  }

  const theme = game?.coverTheme || 'default';
  const nameHash = hashString(game?.name || 'jatek');
  const [c1, c2, accent] =
    PROCEDURAL_PALETTES[nameHash % PROCEDURAL_PALETTES.length];
  const patternType = nameHash % 3;
  const initials = (game?.name || '?')
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || '')
    .join('');

  return (
    <div className={`relative overflow-hidden select-none ${className}`}>
      {theme === 'sivatag' && (
        <svg viewBox="0 0 400 220" className="w-full h-full object-cover">
          <defs>
            <linearGradient id="sivatagBg" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#7c2d12" />
              <stop offset="55%" stopColor="#d97706" />
              <stop offset="100%" stopColor="#451a03" />
            </linearGradient>
          </defs>
          <rect width="400" height="220" fill="url(#sivatagBg)" />
          <circle cx="305" cy="58" r="34" fill="#fde68a" opacity="0.85" />
          <path
            d="M0 155 Q110 110 220 148 T400 135 L400 220 L0 220 Z"
            fill="#92400e"
          />
          <path
            d="M0 175 Q140 145 270 178 T400 165 L400 220 L0 220 Z"
            fill="#451a03"
          />
          <polygon
            points="150,145 180,95 210,145"
            fill="#78350f"
            opacity="0.7"
          />
        </svg>
      )}

      {theme === 'mars' && (
        <svg viewBox="0 0 400 220" className="w-full h-full object-cover">
          <defs>
            <radialGradient id="marsPlanet" cx="65%" cy="45%" r="55%">
              <stop offset="0%" stopColor="#fb923c" />
              <stop offset="55%" stopColor="#b91c1c" />
              <stop offset="100%" stopColor="#450a0a" />
            </radialGradient>
          </defs>
          <rect width="400" height="220" fill="#090d16" />
          <circle cx="55" cy="35" r="1.5" fill="#fff" opacity="0.8" />
          <circle cx="110" cy="65" r="1" fill="#fff" opacity="0.6" />
          <circle cx="340" cy="35" r="1.5" fill="#fff" opacity="0.9" />
          <circle cx="290" cy="180" r="1" fill="#fff" opacity="0.5" />
          <circle cx="220" cy="115" r="78" fill="url(#marsPlanet)" />
          <path
            d="M170 115 Q205 90 245 110 Q220 135 170 115 Z"
            fill="#15803d"
            opacity="0.45"
          />
          <ellipse
            cx="220"
            cy="115"
            rx="115"
            ry="24"
            fill="none"
            stroke="#38bdf8"
            strokeWidth="1.5"
            opacity="0.4"
            transform="rotate(-14 220 115)"
          />
        </svg>
      )}

      {theme === 'azul' && (
        <svg viewBox="0 0 400 220" className="w-full h-full object-cover">
          <rect width="400" height="220" fill="#0c4a6e" />
          {[0, 1, 2, 3, 4].map((col) =>
            [0, 1, 2].map((row) => (
              <g
                key={`${col}-${row}`}
                transform={`translate(${col * 80 + 10}, ${row * 74 + 6})`}
              >
                <rect
                  x="0"
                  y="0"
                  width="64"
                  height="64"
                  rx="8"
                  fill={(col + row) % 2 === 0 ? '#0284c7' : '#e0f2fe'}
                  opacity="0.9"
                />
                <polygon
                  points="32,10 54,32 32,54 10,32"
                  fill={(col + row) % 2 === 0 ? '#bae6fd' : '#0369a1'}
                  opacity="0.85"
                />
                <circle
                  cx="32"
                  cy="32"
                  r="8"
                  fill={(col + row) % 2 === 0 ? '#f59e0b' : '#38bdf8'}
                />
              </g>
            ))
          )}
        </svg>
      )}

      {theme === 'bestiak' && (
        <svg viewBox="0 0 400 220" className="w-full h-full object-cover">
          <defs>
            <linearGradient id="bestiakBg" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#4c1d95" />
              <stop offset="50%" stopColor="#7e22ce" />
              <stop offset="100%" stopColor="#be185d" />
            </linearGradient>
          </defs>
          <rect width="400" height="220" fill="url(#bestiakBg)" />
          <circle cx="95" cy="95" r="46" fill="#fbbf24" opacity="0.22" />
          <circle cx="305" cy="85" r="56" fill="#34d399" opacity="0.2" />
          <path d="M160 155 L200 65 L240 155 Z" fill="#fef08a" opacity="0.25" />
          <circle cx="178" cy="108" r="7" fill="#fff" />
          <circle cx="222" cy="108" r="7" fill="#fff" />
          <circle cx="178" cy="108" r="3" fill="#1e1b4b" />
          <circle cx="222" cy="108" r="3" fill="#1e1b4b" />
        </svg>
      )}

      {theme === 'bang' && (
        <svg viewBox="0 0 400 220" className="w-full h-full object-cover">
          <defs>
            <linearGradient id="bangBg" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#7f1d1d" />
              <stop offset="55%" stopColor="#b45309" />
              <stop offset="100%" stopColor="#292524" />
            </linearGradient>
          </defs>
          <rect width="400" height="220" fill="url(#bangBg)" />
          <polygon
            points="200,32 214,74 258,74 222,100 236,142 200,116 164,142 178,100 142,74 186,74"
            fill="#fbbf24"
            opacity="0.88"
          />
          <rect
            x="65"
            y="110"
            width="44"
            height="44"
            rx="8"
            fill="#fef3c7"
            opacity="0.85"
            transform="rotate(-14 87 132)"
          />
          <rect
            x="292"
            y="102"
            width="44"
            height="44"
            rx="8"
            fill="#fef3c7"
            opacity="0.85"
            transform="rotate(12 314 124)"
          />
        </svg>
      )}

      {theme === 'camelup' && (
        <svg viewBox="0 0 400 220" className="w-full h-full object-cover">
          <defs>
            <linearGradient id="camelBg" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#eab308" />
              <stop offset="55%" stopColor="#ea580c" />
              <stop offset="100%" stopColor="#7c2d12" />
            </linearGradient>
          </defs>
          <rect width="400" height="220" fill="url(#camelBg)" />
          <polygon
            points="85,180 185,48 285,180"
            fill="#fde047"
            opacity="0.35"
          />
          <polygon
            points="185,180 275,72 365,180"
            fill="#fed7aa"
            opacity="0.28"
          />
          <rect x="130" y="128" width="46" height="22" rx="6" fill="#2563eb" />
          <rect x="136" y="108" width="46" height="22" rx="6" fill="#16a34a" />
          <rect x="142" y="88" width="46" height="22" rx="6" fill="#facc15" />
        </svg>
      )}

      {theme === 'catlady' && (
        <svg viewBox="0 0 400 220" className="w-full h-full object-cover">
          <defs>
            <linearGradient id="catBg" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#be185d" />
              <stop offset="55%" stopColor="#9333ea" />
              <stop offset="100%" stopColor="#312e81" />
            </linearGradient>
          </defs>
          <rect width="400" height="220" fill="url(#catBg)" />
          <circle cx="200" cy="115" r="46" fill="#fbcfe8" opacity="0.25" />
          <polygon
            points="164,90 176,55 196,80"
            fill="#fbcfe8"
            opacity="0.45"
          />
          <polygon
            points="236,90 224,55 204,80"
            fill="#fbcfe8"
            opacity="0.45"
          />
          <circle cx="185" cy="112" r="5" fill="#fff" />
          <circle cx="215" cy="112" r="5" fill="#fff" />
        </svg>
      )}

      {theme === 'default' && (
        <svg viewBox="0 0 400 220" className="w-full h-full object-cover">
          <defs>
            <linearGradient
              id={`procBg-${nameHash}`}
              x1="0"
              y1="0"
              x2="1"
              y2="1"
            >
              <stop offset="0%" stopColor={c1} />
              <stop offset="100%" stopColor={c2} />
            </linearGradient>
          </defs>
          <rect width="400" height="220" fill={`url(#procBg-${nameHash})`} />
          {patternType === 0 && (
            <g opacity="0.14" stroke={accent} strokeWidth="2" fill="none">
              <circle cx="320" cy="40" r="65" />
              <circle cx="320" cy="40" r="42" />
              <circle cx="70" cy="180" r="55" />
            </g>
          )}
          {patternType === 1 && (
            <g opacity="0.13" fill={accent}>
              <polygon points="330,10 390,70 330,130 270,70" />
              <polygon points="60,110 110,160 60,210 10,160" />
            </g>
          )}
          {patternType === 2 && (
            <g opacity="0.14" stroke={accent} strokeWidth="2" fill="none">
              <rect
                x="260"
                y="20"
                width="90"
                height="90"
                rx="18"
                transform="rotate(15 305 65)"
              />
              <rect
                x="40"
                y="100"
                width="70"
                height="70"
                rx="14"
                transform="rotate(-12 75 135)"
              />
            </g>
          )}
          <text
            x="200"
            y="108"
            textAnchor="middle"
            dominantBaseline="middle"
            fill={accent}
            opacity="0.28"
            fontSize="64"
            fontWeight="900"
            fontFamily="system-ui, sans-serif"
            letterSpacing="4"
          >
            {initials}
          </text>
        </svg>
      )}

      <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/15 to-transparent" />
    </div>
  );
}

// ============================================================================
// FŐ ALKALMAZÁS KOMPONENS
// ============================================================================
export default function App() {
  const [user, setUser] = useState(null);
  const [rawGames, setRawGames] = useState([]);
  const [sessions, setSessions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [dbError, setDbError] = useState('');

  // Fő navigációs fül: 'polc' | 'idovonal' | 'tagok'
  const [activeTab, setActiveTab] = useState('polc');

  // Polc szűrők és rendezés
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [ownerFilter, setOwnerFilter] = useState('all');
  const [sortBy, setSortBy] = useState('abc-asc'); // 'abc-asc' | 'abc-desc' | 'plays' | 'players'

  // Idővonal szűrők és modálok
  const [timelineSearch, setTimelineSearch] = useState('');
  const [timelineSort, setTimelineSort] = useState('asc'); // 'asc' (1->10) | 'desc' (10->1)
  const [editingSession, setEditingSession] = useState(null); // null | 'new' | sessionObj
  const [matchModalState, setMatchModalState] = useState(null); // null | { session, match: null | matchObj }

  // Polc modálok és visszajelzések állapota
  const [selectedGameId, setSelectedGameId] = useState(null);
  const [showNewGameModal, setShowNewGameModal] = useState(false);
  const [showResetConfirm, setShowResetConfirm] = useState(false);
  const [toastMessage, setToastMessage] = useState('');
  const hasSeededRef = useRef(false);
  const hasSeededTimelineRef = useRef(false);

  const showToast = (msg) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? '' : prev));
    }, 3200);
  };

  // A Polc összes játékának statisztikáját élőben az Idővonalról számoljuk ki!
  const games = useMemo(
    () => computeGamesWithTimelineStats(rawGames, sessions),
    [rawGames, sessions]
  );

  // A 6 klubtag élőben számolt statisztikái (Polc + Idővonal alapján)
  const playerStats = useMemo(
    () => computePlayerStats(games, sessions),
    [games, sessions]
  );

  // Típusváltás miatt hibássá vált partik száma az Idővonalon (0 esetén sehol sem jelenik meg)
  const totalMismatchCount = useMemo(() => {
    const gMap = new Map();
    games.forEach((g) => gMap.set(g.id, g));
    let count = 0;
    sessions.forEach((s) => {
      (s.matches || []).forEach((m) => {
        const g = gMap.get(m.gameId);
        if (g && getMatchMismatchError(m, g)) count += 1;
      });
    });
    return count;
  }, [games, sessions]);

  // 1. Firebase hitelesítés (vagy helyi mód, ha nincs Firebase konfig)
  useEffect(() => {
    if (!auth || !db) {
      setRawGames(ALL_88_GAMES.map(normalizeGame));
      setSessions(INITIAL_10_SESSIONS);
      setLoading(false);
      return;
    }

    let isMounted = true;
    const initAuth = async () => {
      try {
        if (
          typeof __initial_auth_token !== 'undefined' &&
          __initial_auth_token
        ) {
          await signInWithCustomToken(auth, __initial_auth_token);
        } else {
          await signInAnonymously(auth);
        }
      } catch (err) {
        console.error('Auth hiba:', err);
        if (isMounted) {
          setDbError(
            'Nem sikerült csatlakozni a felhős adatbázishoz (helyi mód aktív).'
          );
          setRawGames(ALL_88_GAMES.map(normalizeGame));
          setSessions(INITIAL_10_SESSIONS);
          setLoading(false);
        }
      }
    };

    initAuth();
    const unsubAuth = onAuthStateChanged(auth, (currentUser) => {
      if (isMounted) setUser(currentUser);
    });

    return () => {
      isMounted = false;
      unsubAuth();
    };
  }, []);

  // Alapértelmezett 88 Excel-játék feltöltése Firestore-ba
  const seedInitialGames = async (isManualReset = false) => {
    if (!db || !user) {
      setRawGames(ALL_88_GAMES.map(normalizeGame));
      if (isManualReset)
        showToast('A teljes 88 játékos polc sikeresen visszaállítva!');
      return;
    }
    try {
      const batch = writeBatch(db);
      ALL_88_GAMES.forEach((g) => {
        const ref = doc(
          db,
          'artifacts',
          appId,
          'public',
          'data',
          'games',
          g.id
        );
        batch.set(ref, g);
      });
      await batch.commit();
      if (isManualReset) {
        showToast('A teljes 88 játékos polc sikeresen visszaállítva!');
      }
    } catch (err) {
      console.error('Seed hiba:', err);
      setDbError('Hiba történt a 88 játék mentésekor.');
    }
  };

  // Első 10 alkalom feltöltése Firestore-ba
  const seedInitialSessions = async (isManualReset = false) => {
    if (!db || !user) {
      setSessions(INITIAL_10_SESSIONS);
      if (isManualReset)
        showToast('Az első 10 alkalom sikeresen visszaállítva!');
      return;
    }
    try {
      const batch = writeBatch(db);
      INITIAL_10_SESSIONS.forEach((s) => {
        const ref = doc(
          db,
          'artifacts',
          appId,
          'public',
          'data',
          'sessions',
          s.id
        );
        batch.set(ref, s);
      });
      await batch.commit();
      if (isManualReset) {
        showToast('Az első 10 alkalom sikeresen visszaállítva!');
      }
    } catch (err) {
      console.error('Idővonal seed hiba:', err);
      setDbError('Hiba történt az idővonal alkalmainak mentésekor.');
    }
  };

  // 2. Firestore adatfigyelés: Játékok (Polc) + Alkalmak (Idővonal)
  useEffect(() => {
    if (!db || !user) return;
    const gamesCol = collection(
      db,
      'artifacts',
      appId,
      'public',
      'data',
      'games'
    );
    const sessionsCol = collection(
      db,
      'artifacts',
      appId,
      'public',
      'data',
      'sessions'
    );

    const unsubGames = onSnapshot(
      gamesCol,
      async (snapshot) => {
        const list = [];
        snapshot.forEach((docSnap) => {
          const normalized = normalizeGame({
            id: docSnap.id,
            ...docSnap.data(),
          });
          if (normalized) list.push(normalized);
        });

        const hasFullSeed = list.some((g) => g.seedVersion === SEED_VERSION);
        if (
          (list.length === 0 ||
            (list.length <= 7 && !hasFullSeed) ||
            (!hasFullSeed &&
              list.some(
                (g) =>
                  g.seedVersion === 'all_88' || g.seedVersion === 'all_88_v2'
              ))) &&
          !hasSeededRef.current
        ) {
          hasSeededRef.current = true;
          await seedInitialGames(false);
          return;
        }

        hasSeededRef.current = true;
        setRawGames(list);
        setLoading(false);
        setDbError('');
      },
      (err) => {
        console.error('Firestore játék olvasási hiba:', err);
        setDbError('Nem sikerült betölteni a játékokat az adatbázisból.');
        setLoading(false);
      }
    );

    const unsubSessions = onSnapshot(
      sessionsCol,
      async (snapshot) => {
        const list = [];
        snapshot.forEach((docSnap) => {
          list.push({ id: docSnap.id, ...docSnap.data() });
        });
        const hasLatestTimeline = list.some(
          (s) => s.seedVersion === TIMELINE_SEED_VERSION
        );
        if (
          (list.length === 0 ||
            (!hasLatestTimeline &&
              list.some(
                (s) =>
                  s.seedVersion === 'timeline_10_v1' ||
                  s.seedVersion === 'timeline_10_v2'
              ))) &&
          !hasSeededTimelineRef.current
        ) {
          hasSeededTimelineRef.current = true;
          await seedInitialSessions(false);
          return;
        }

        hasSeededTimelineRef.current = true;
        setSessions(list);
      },
      (err) => {
        console.error('Firestore idővonal olvasási hiba:', err);
        setDbError('Nem sikerült betölteni az idővonal alkalmait.');
      }
    );

    return () => {
      unsubGames();
      unsubSessions();
    };
  }, [user]);

  // Játék mentése (létrehozás / frissítés)
  const handleSaveGame = async (gameData, isNew = false) => {
    const normalized = normalizeGame(gameData);
    if (!normalized) return false;

    if (!db || !user) {
      setRawGames((prev) => {
        const exists = prev.some((g) => g.id === normalized.id);
        return exists
          ? prev.map((g) => (g.id === normalized.id ? normalized : g))
          : [...prev, normalized];
      });
      showToast(
        isNew
          ? `„${normalized.name}” hozzáadva a polchoz!`
          : `„${normalized.name}” elmentve!`
      );
      return true;
    }

    try {
      const ref = doc(
        db,
        'artifacts',
        appId,
        'public',
        'data',
        'games',
        normalized.id
      );
      await setDoc(ref, normalized);
      showToast(
        isNew
          ? `„${normalized.name}” hozzáadva a polchoz!`
          : `„${normalized.name}” elmentve!`
      );
      return true;
    } catch (err) {
      console.error('Mentési hiba:', err);
      setDbError('Nem sikerült elmenteni a változtatásokat.');
      return false;
    }
  };

  // Játék törlése
  const handleDeleteGame = async (gameId, gameName) => {
    setSelectedGameId(null);
    if (!db || !user) {
      setRawGames((prev) => prev.filter((g) => g.id !== gameId));
      showToast(`„${gameName}” törölve a polcról.`);
      return;
    }
    try {
      await deleteDoc(
        doc(db, 'artifacts', appId, 'public', 'data', 'games', gameId)
      );
      showToast(`„${gameName}” törölve a polcról.`);
    } catch (err) {
      console.error('Törlési hiba:', err);
      setDbError('Nem sikerült törölni a játékot.');
    }
  };

  // Alkalom mentése (létrehozás / frissítés)
  const handleSaveSession = async (sessionData, isNew = false) => {
    const label = formatSessionLabel(sessionData);
    if (!db || !user) {
      setSessions((prev) => {
        const exists = prev.some((s) => s.id === sessionData.id);
        return exists
          ? prev.map((s) => (s.id === sessionData.id ? sessionData : s))
          : [...prev, sessionData];
      });
      showToast(
        isNew ? `${label} hozzáadva az idővonalhoz!` : `${label} frissítve!`
      );
      return true;
    }

    try {
      const ref = doc(
        db,
        'artifacts',
        appId,
        'public',
        'data',
        'sessions',
        sessionData.id
      );
      await setDoc(ref, sessionData);
      showToast(
        isNew ? `${label} hozzáadva az idővonalhoz!` : `${label} frissítve!`
      );
      return true;
    } catch (err) {
      console.error('Alkalom mentési hiba:', err);
      setDbError('Nem sikerült elmenteni az alkalmat.');
      return false;
    }
  };

  // Alkalom törlése
  const handleDeleteSession = async (session) => {
    const label = formatSessionLabel(session);
    if (!db || !user) {
      setSessions((prev) => prev.filter((s) => s.id !== session.id));
      showToast(`${label} törölve az idővonalról.`);
      return;
    }
    try {
      await deleteDoc(
        doc(db, 'artifacts', appId, 'public', 'data', 'sessions', session.id)
      );
      showToast(`${label} törölve az idővonalról.`);
    } catch (err) {
      console.error('Alkalom törlési hiba:', err);
      setDbError('Nem sikerült törölni az alkalmat.');
    }
  };

  // Parti mentése egy alkalomba (létrehozás vagy szerkesztés)
  const handleSaveMatch = async (session, matchData, isNew = false) => {
    const existingMatches = Array.isArray(session.matches)
      ? session.matches
      : [];
    const nextMatches = isNew
      ? [...existingMatches, matchData]
      : existingMatches.map((m) => (m.id === matchData.id ? matchData : m));

    const updatedSession = { ...session, matches: nextMatches };
    const ok = await handleSaveSession(updatedSession, false);
    if (ok) {
      showToast(
        isNew
          ? `„${matchData.gameName}” parti rögzítve — a Polc statisztikái frissültek!`
          : `„${matchData.gameName}” parti frissítve!`
      );
    }
    return ok;
  };

  // Parti törlése egy alkalomból
  const handleDeleteMatch = async (session, matchId, gameName) => {
    const nextMatches = (session.matches || []).filter((m) => m.id !== matchId);
    const updatedSession = { ...session, matches: nextMatches };
    const ok = await handleSaveSession(updatedSession, false);
    if (ok) {
      showToast(
        `„${gameName}” parti törölve — a Polc statisztikái frissültek.`
      );
    }
  };

  // Egyéni tulajdonosok kigyűjtése (nem kombinációk, hanem minden ember külön!)
  const { owners, hasUnknownOwner } = useMemo(() => {
    const set = new Set(DEFAULT_OWNER_NAMES);
    let unknown = false;
    games.forEach((g) => {
      const list = Array.isArray(g.owners) ? g.owners : parseOwners(g.owner);
      if (list.length === 0) {
        unknown = true;
      } else {
        list.forEach((person) => set.add(person));
      }
    });
    const extra = Array.from(set)
      .filter((n) => !DEFAULT_OWNER_NAMES.includes(n))
      .sort((a, b) => a.localeCompare(b, 'hu', { sensitivity: 'base' }));
    return {
      owners: [...DEFAULT_OWNER_NAMES, ...extra],
      hasUnknownOwner: unknown,
    };
  }, [games]);

  // Összesített fejléc-statisztikák
  const summaryStats = useMemo(() => {
    const totalPlays = games.reduce(
      (sum, g) => sum + (Number(g.plays) || 0),
      0
    );
    const playedGames = games.filter((g) => (Number(g.plays) || 0) > 0).length;
    const regularSessions = sessions.filter((s) => !s.isBonus).length;
    const bonusSessions = sessions.filter((s) => s.isBonus).length;
    return {
      totalGames: games.length,
      playedGames,
      totalPlays,
      totalSessions: regularSessions,
      bonusSessions,
    };
  }, [games, sessions]);

  // Eddig használt helyszínek összegyűjtése a választható listához
  const existingLocations = useMemo(() => {
    const set = new Set(DEFAULT_LOCATIONS);
    sessions.forEach((s) => {
      const loc = String(s.location || '').trim();
      if (loc) set.add(loc);
    });
    const extra = Array.from(set)
      .filter((l) => !DEFAULT_LOCATIONS.includes(l))
      .sort((a, b) => a.localeCompare(b, 'hu', { sensitivity: 'base' }));
    return [...DEFAULT_LOCATIONS, ...extra];
  }, [sessions]);

  // Szűrt és rendezett Idővonal lista (dátum szerint, hogy a bónusz alkalom a helyére kerüljön)
  const filteredSessions = useMemo(() => {
    return [...sessions]
      .filter((s) => {
        if (!timelineSearch.trim()) return true;
        const q = timelineSearch.toLowerCase();
        const label = formatSessionLabel(s).toLowerCase();
        const inMeta =
          label.includes(q) ||
          (s.location || '').toLowerCase().includes(q) ||
          (s.notes || '').toLowerCase().includes(q) ||
          (s.date || '').includes(q);
        const inAttendees = (s.attendees || []).some((a) =>
          a.toLowerCase().includes(q)
        );
        const inMatches = (s.matches || []).some((m) =>
          (m.gameName || '').toLowerCase().includes(q)
        );
        return inMeta || inAttendees || inMatches;
      })
      .sort((a, b) => {
        const dateCmp = (a.date || '').localeCompare(b.date || '');
        if (dateCmp !== 0) return timelineSort === 'asc' ? dateCmp : -dateCmp;
        const bonusCmp = (a.isBonus ? 1 : 0) - (b.isBonus ? 1 : 0);
        if (bonusCmp !== 0)
          return timelineSort === 'asc' ? bonusCmp : -bonusCmp;
        const numCmp = (Number(a.number) || 0) - (Number(b.number) || 0);
        return timelineSort === 'asc' ? numCmp : -numCmp;
      });
  }, [sessions, timelineSearch, timelineSort]);

  // A következő normál alkalom sorszáma (a bónusz alkalmak nem számítanak bele)
  const nextSessionNumber = useMemo(() => {
    return (
      sessions
        .filter((s) => !s.isBonus)
        .reduce((max, s) => Math.max(max, Number(s.number) || 0), 0) + 1
    );
  }, [sessions]);

  // Szűrt és rendezett Polc játéklista
  const filteredGames = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return [...games]
      .filter((g) => {
        if (typeFilter === 'competitive' && !isCompetitiveType(g.type))
          return false;
        if (typeFilter === 'cooperative' && !isCooperativeType(g.type))
          return false;
        if (typeFilter === 'role' && g.type !== 'role') return false;
        const gameOwners = Array.isArray(g.owners)
          ? g.owners
          : parseOwners(g.owner);
        if (ownerFilter === '__unknown__') {
          if (gameOwners.length > 0) return false;
        } else if (ownerFilter !== 'all') {
          if (!gameOwners.includes(ownerFilter)) return false;
        }
        if (q) {
          const inName = (g.name || '').toLowerCase().includes(q);
          const inOwner =
            (g.owner || '').toLowerCase().includes(q) ||
            gameOwners.some((o) => o.toLowerCase().includes(q));
          if (!inName && !inOwner) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'abc-asc') {
          return a.name.localeCompare(b.name, 'hu', { sensitivity: 'base' });
        }
        if (sortBy === 'abc-desc') {
          return b.name.localeCompare(a.name, 'hu', { sensitivity: 'base' });
        }
        if (sortBy === 'plays') {
          const diff = (Number(b.plays) || 0) - (Number(a.plays) || 0);
          return diff !== 0
            ? diff
            : a.name.localeCompare(b.name, 'hu', { sensitivity: 'base' });
        }
        if (sortBy === 'players') {
          if (b.maxPlayers !== a.maxPlayers) return b.maxPlayers - a.maxPlayers;
          if (a.minPlayers !== b.minPlayers) return a.minPlayers - b.minPlayers;
          return a.name.localeCompare(b.name, 'hu', { sensitivity: 'base' });
        }
        return 0;
      });
  }, [games, searchQuery, typeFilter, ownerFilter, sortBy]);

  // Betűrendes csoportosítás (ABC A–Z vagy Z–A esetén)
  const isAlphabeticalSort = sortBy === 'abc-asc' || sortBy === 'abc-desc';

  const groupedGames = useMemo(() => {
    if (!isAlphabeticalSort) return [];
    const map = new Map();
    filteredGames.forEach((g) => {
      const letter = getLetterGroup(g.name);
      if (!map.has(letter)) map.set(letter, []);
      map.get(letter).push(g);
    });
    return Array.from(map.entries()).map(([letter, items]) => ({
      letter,
      games: items,
    }));
  }, [filteredGames, isAlphabeticalSort]);

  const scrollToLetter = (letter) => {
    const el = document.getElementById(`letter-group-${letter}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const selectedGame = useMemo(
    () => games.find((g) => g.id === selectedGameId) || null,
    [games, selectedGameId]
  );

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 font-sans selection:bg-amber-500/30 selection:text-amber-200">
      {/* FELSŐ NAVIGÁCIÓS SÁV */}
      <header className="sticky top-0 z-30 bg-slate-950/85 backdrop-blur-xl border-b border-slate-800/80">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          {/* Bal oldal: logó és cím */}
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-amber-400 to-amber-600 flex items-center justify-center shadow-lg shadow-amber-500/20 shrink-0">
              <Dices className="w-5 h-5 text-slate-950" />
            </div>
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-extrabold tracking-tight text-white truncate">
                Nyugdíjas Klub
              </h1>
              <p className="text-[11px] text-slate-400 truncate">
                {summaryStats.totalSessions} alkalom
                {summaryStats.bonusSessions > 0
                  ? ` (+${summaryStats.bonusSessions} bónusz)`
                  : ''}{' '}
                • {summaryStats.totalPlays} parti • {summaryStats.playedGames}/
                {summaryStats.totalGames} játék
              </p>
            </div>
          </div>

          {/* Középső fülváltó (Polc | Idővonal) */}
          <nav className="flex items-center gap-1 bg-slate-900/90 border border-slate-800 rounded-xl p-1 shrink-0">
            <button
              type="button"
              onClick={() => setActiveTab('polc')}
              className={`inline-flex items-center gap-1.5 px-3 sm:px-4 py-1.5 rounded-lg text-xs sm:text-sm font-bold transition-all cursor-pointer ${
                activeTab === 'polc'
                  ? 'bg-amber-500 text-slate-950 shadow-sm'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>Polc</span>
              <span
                className={`text-[10px] px-1.5 py-0.5 rounded-md font-bold ${
                  activeTab === 'polc'
                    ? 'bg-slate-950/20 text-slate-950'
                    : 'bg-slate-800 text-slate-400'
                }`}
              >
                {summaryStats.totalGames}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('idovonal')}
              className={`inline-flex items-center gap-1.5 px-3 sm:px-4 py-1.5 rounded-lg text-xs sm:text-sm font-bold transition-all cursor-pointer ${
                activeTab === 'idovonal'
                  ? 'bg-amber-500 text-slate-950 shadow-sm'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Calendar className="w-3.5 h-3.5" />
              <span>Idővonal</span>
              <span
                className={`text-[10px] px-1.5 py-0.5 rounded-md font-bold ${
                  activeTab === 'idovonal'
                    ? 'bg-slate-950/20 text-slate-950'
                    : 'bg-slate-800 text-slate-400'
                }`}
              >
                {summaryStats.totalSessions}
              </span>
              {totalMismatchCount > 0 && (
                <span
                  title={`${totalMismatchCount} hibás parti szerkesztésre vár`}
                  className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full bg-red-500 text-white text-[10px] font-black shadow-sm"
                >
                  {totalMismatchCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('tagok')}
              className={`inline-flex items-center gap-1.5 px-3 sm:px-4 py-1.5 rounded-lg text-xs sm:text-sm font-bold transition-all cursor-pointer ${
                activeTab === 'tagok'
                  ? 'bg-amber-500 text-slate-950 shadow-sm'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>Tagok</span>
              <span
                className={`text-[10px] px-1.5 py-0.5 rounded-md font-bold ${
                  activeTab === 'tagok'
                    ? 'bg-slate-950/20 text-slate-950'
                    : 'bg-slate-800 text-slate-400'
                }`}
              >
                {CLUB_MEMBERS.length}
              </span>
            </button>
          </nav>

          {/* Jobb oldali műveletek */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => setShowResetConfirm(true)}
              title="Adatok visszaállítása (88 játék + 10 alkalom)"
              className="hidden md:inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-medium text-slate-300 hover:text-white transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5 text-amber-400" />
              <span>Visszaállítás</span>
            </button>

            {activeTab === 'polc' && (
              <button
                onClick={() => setShowNewGameModal(true)}
                className="inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs sm:text-sm font-bold shadow-lg shadow-amber-500/20 transition-all cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span className="hidden sm:inline">Új játék</span>
              </button>
            )}

            {activeTab === 'idovonal' && (
              <button
                onClick={() => setEditingSession('new')}
                className="inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs sm:text-sm font-bold shadow-lg shadow-amber-500/20 transition-all cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span className="hidden sm:inline">Új alkalom</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* FŐ TARTALOM */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8">
        {/* Hibaüzenet banner */}
        {dbError && (
          <div className="mb-6 flex items-center gap-2.5 px-4 py-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-300 text-sm">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{dbError}</span>
          </div>
        )}

        {activeTab === 'polc' ? (
          <>
            {/* ÉLŐ SZINKRON TÁJÉKOZTATÓ SÁV */}
            <div className="mb-5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-4 py-2.5 rounded-xl bg-amber-500/10 border border-amber-500/20 text-xs text-amber-200/90">
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-amber-400 shrink-0" />
                <span>
                  A Polc összes statisztikája (játszmaszámok és helyezések)
                  élőben az <strong className="text-amber-300">Idővonal</strong>{' '}
                  ({summaryStats.totalSessions} alkalom
                  {summaryStats.bonusSessions > 0
                    ? ` + ${summaryStats.bonusSessions} bónusz`
                    : ''}
                  ) partijaiból számolódik.
                </span>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('idovonal')}
                className="text-amber-400 hover:text-amber-300 font-bold underline underline-offset-2 shrink-0 text-left sm:text-right cursor-pointer"
              >
                Ugrás az Idővonalra →
              </button>
            </div>

            {/* SZŰRŐ ÉS KERESŐ SÁV */}
            <section className="mb-6 p-4 rounded-2xl bg-slate-900/60 border border-slate-800/80">
              <div className="flex flex-col lg:flex-row gap-3 items-stretch lg:items-center justify-between">
                {/* Keresőmező */}
                <div className="relative flex-1 min-w-0">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Keresés játék neve vagy tulajdonos szerint..."
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-950/80 border border-slate-800 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-amber-500/60"
                  />
                </div>

                {/* Szűrők és rendezés */}
                <div className="flex flex-wrap items-center gap-2.5">
                  {/* Típus szűrő (csak a 3 fő kategória) */}
                  <select
                    value={typeFilter}
                    onChange={(e) => setTypeFilter(e.target.value)}
                    className="px-3 py-2.5 rounded-xl bg-slate-950/80 border border-slate-800 text-sm text-slate-200 focus:outline-none focus:border-amber-500/60 cursor-pointer"
                  >
                    <option value="all" className="bg-slate-900">
                      Minden típus
                    </option>
                    <option value="competitive" className="bg-slate-900">
                      Kompetitív
                    </option>
                    <option value="cooperative" className="bg-slate-900">
                      Kooperatív
                    </option>
                    <option value="role" className="bg-slate-900">
                      Szerepalapú
                    </option>
                  </select>

                  {/* Tulajdonos szűrő */}
                  <select
                    value={ownerFilter}
                    onChange={(e) => setOwnerFilter(e.target.value)}
                    className="px-3 py-2.5 rounded-xl bg-slate-950/80 border border-slate-800 text-sm text-slate-200 focus:outline-none focus:border-amber-500/60 cursor-pointer max-w-[200px]"
                  >
                    <option value="all" className="bg-slate-900">
                      Minden tulajdonos
                    </option>
                    {owners.map((o) => (
                      <option key={o} value={o} className="bg-slate-900">
                        {o}
                      </option>
                    ))}
                    {hasUnknownOwner && (
                      <option value="__unknown__" className="bg-slate-900">
                        Ismeretlen / Nincs megadva
                      </option>
                    )}
                  </select>

                  {/* Rendezés */}
                  <div className="flex items-center gap-1.5 bg-slate-950/80 border border-slate-800 rounded-xl px-3 py-2">
                    <ArrowUpDown className="w-3.5 h-3.5 text-amber-400" />
                    <select
                      value={sortBy}
                      onChange={(e) => setSortBy(e.target.value)}
                      className="bg-transparent text-sm text-slate-200 focus:outline-none cursor-pointer"
                    >
                      <option value="abc-asc" className="bg-slate-900">
                        ABC sorrend (A–Z)
                      </option>
                      <option value="abc-desc" className="bg-slate-900">
                        ABC sorrend (Z–A)
                      </option>
                      <option value="plays" className="bg-slate-900">
                        Legtöbb játszma
                      </option>
                      <option value="players" className="bg-slate-900">
                        Játékosszám
                      </option>
                    </select>
                  </div>

                  {/* Mobil visszaállítás gomb */}
                  <button
                    onClick={() => setShowResetConfirm(true)}
                    className="md:hidden inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-950/80 border border-slate-800 text-xs font-medium text-slate-300"
                  >
                    <RotateCcw className="w-3.5 h-3.5 text-amber-400" />
                    Visszaállítás
                  </button>
                </div>
              </div>
            </section>

            {/* RAGADÓS A–Z GYORSUGRÓ SÁV (CSAK ABC RENDEZÉSNÉL) */}
            {!loading && isAlphabeticalSort && groupedGames.length > 0 && (
              <div className="sticky top-[65px] z-20 -mx-1 px-1 py-2.5 mb-6 bg-slate-950/90 backdrop-blur-md border-b border-slate-800/70">
                <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mr-1.5 shrink-0">
                    Ugrás:
                  </span>
                  {groupedGames.map(({ letter, games: items }) => (
                    <button
                      key={letter}
                      type="button"
                      onClick={() => scrollToLetter(letter)}
                      title={`${letter} (${items.length} játék)`}
                      className="w-8 h-8 rounded-lg bg-slate-900 hover:bg-amber-500 text-slate-300 hover:text-slate-950 border border-slate-800 hover:border-amber-400 text-xs font-bold shrink-0 flex items-center justify-center transition-all cursor-pointer"
                    >
                      {letter}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* JÁTÉK KÁRTYÁK RÁCSA (POLC) */}
            {loading ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
                {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
                  <div
                    key={n}
                    className="h-80 rounded-2xl bg-slate-900/60 border border-slate-800 animate-pulse"
                  />
                ))}
              </div>
            ) : filteredGames.length === 0 ? (
              <div className="text-center py-20 bg-slate-900/40 border border-slate-800/60 rounded-2xl">
                <Dices className="w-12 h-12 text-slate-600 mx-auto mb-3" />
                <h3 className="text-lg font-semibold text-slate-300">
                  Nincs a szűrésnek megfelelő játék
                </h3>
                <p className="text-sm text-slate-500 mt-1">
                  Próbálj más keresőszót, vagy vegyél fel egy új társasjátékot a
                  polcra!
                </p>
              </div>
            ) : isAlphabeticalSort ? (
              /* BETŰRENDES SZEKCIÓK */
              <div className="space-y-10">
                {groupedGames.map(({ letter, games: letterGames }) => (
                  <section
                    key={letter}
                    id={`letter-group-${letter}`}
                    className="scroll-mt-32"
                  >
                    {/* Betű szekció fejléc */}
                    <div className="flex items-center gap-3.5 mb-4">
                      <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-amber-500/20 to-amber-600/10 border border-amber-500/40 flex items-center justify-center text-lg font-black text-amber-400 shadow-sm shrink-0">
                        {letter}
                      </div>
                      <div className="flex items-baseline gap-2 shrink-0">
                        <span className="text-sm font-bold text-slate-200">
                          {letter === '#'
                            ? 'Számmal kezdődő'
                            : `${letter} betűs játékok`}
                        </span>
                        <span className="text-xs font-medium text-slate-400">
                          — {letterGames.length} játék
                        </span>
                      </div>
                      <div className="h-px flex-1 bg-gradient-to-r from-slate-800 via-slate-800/60 to-transparent" />
                    </div>

                    {/* Kártyák rácsa az adott betűhöz */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
                      {letterGames.map((game) => (
                        <GameCard
                          key={game.id}
                          game={game}
                          onSelect={() => setSelectedGameId(game.id)}
                        />
                      ))}
                    </div>
                  </section>
                ))}
              </div>
            ) : (
              /* EGYSÉGES RÁCS (LEGTÖBB JÁTSZMA / JÁTÉKOSSZÁM) */
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
                {filteredGames.map((game) => (
                  <GameCard
                    key={game.id}
                    game={game}
                    onSelect={() => setSelectedGameId(game.id)}
                  />
                ))}
              </div>
            )}
          </>
        ) : activeTab === 'idovonal' ? (
          /* ================================================================
             IDŐVONAL FÜL TARTALMA
             ================================================================ */
          <TimelineView
            sessions={filteredSessions}
            allSessionsCount={summaryStats.totalSessions}
            bonusSessionsCount={summaryStats.bonusSessions}
            games={games}
            searchQuery={timelineSearch}
            onSearchChange={setTimelineSearch}
            sortOrder={timelineSort}
            onSortChange={setTimelineSort}
            onAddSession={() => setEditingSession('new')}
            onEditSession={(session) => setEditingSession(session)}
            onDeleteSession={handleDeleteSession}
            onAddMatch={(session) =>
              setMatchModalState({ session, match: null })
            }
            onEditMatch={(session, match) =>
              setMatchModalState({ session, match })
            }
            onDeleteMatch={handleDeleteMatch}
            onOpenGame={(gameId) => setSelectedGameId(gameId)}
          />
        ) : (
          /* ================================================================
             TAGOK (JÁTÉKOS STATISZTIKÁK) FÜL TARTALMA
             ================================================================ */
          <PlayersView
            playerStats={playerStats}
            totalSessionsCount={sessions.length}
            totalGamesCount={games.length}
            onOpenGame={(gameId) => setSelectedGameId(gameId)}
          />
        )}
      </main>

      {/* RÉSZLETES STATISZTIKA ÉS SZERKESZTÉS MODAL */}
      {selectedGame && (
        <GameDetailModal
          game={selectedGame}
          sessions={sessions}
          existingOwners={owners}
          onClose={() => setSelectedGameId(null)}
          onSave={(updated) => handleSaveGame(updated, false)}
          onDelete={() => handleDeleteGame(selectedGame.id, selectedGame.name)}
        />
      )}

      {/* ÚJ JÁTÉK HOZZÁADÁSA MODAL */}
      {showNewGameModal && (
        <NewGameModal
          existingOwners={owners}
          onClose={() => setShowNewGameModal(false)}
          onCreate={async (newGame) => {
            const ok = await handleSaveGame(newGame, true);
            if (ok) setShowNewGameModal(false);
          }}
        />
      )}

      {/* ALKALOM LÉTREHOZÁSA / SZERKESZTÉSE MODAL */}
      {editingSession && (
        <SessionModal
          session={editingSession === 'new' ? null : editingSession}
          nextNumber={nextSessionNumber}
          existingLocations={existingLocations}
          onClose={() => setEditingSession(null)}
          onSave={async (sessionData, isNew) => {
            const ok = await handleSaveSession(sessionData, isNew);
            if (ok) setEditingSession(null);
          }}
        />
      )}

      {/* PARTI HOZZÁADÁSA / SZERKESZTÉSE MODAL */}
      {matchModalState && (
        <MatchModal
          session={matchModalState.session}
          match={matchModalState.match}
          games={games}
          onClose={() => setMatchModalState(null)}
          onSave={async (matchData, isNew) => {
            const ok = await handleSaveMatch(
              matchModalState.session,
              matchData,
              isNew
            );
            if (ok) setMatchModalState(null);
          }}
        />
      )}

      {/* TELJES ADATBÁZIS VISSZAÁLLÍTÁSA MEGERŐSÍTŐ MODAL */}
      {showResetConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-md w-full p-6 shadow-2xl">
            <div className="flex items-center gap-3 text-amber-400 mb-3">
              <RotateCcw className="w-6 h-6" />
              <h3 className="text-lg font-bold text-white">
                Polc és Idővonal visszaállítása
              </h3>
            </div>
            <p className="text-sm text-slate-300 leading-relaxed mb-6">
              Biztosan visszaállítod a 88 játékot és az első 10 alkalom adatait?
              A Polc statisztikái ezután automatikusan a 10 alkalom alapján
              frissülnek.
            </p>
            <div className="flex items-center justify-end gap-3">
              <button
                onClick={() => setShowResetConfirm(false)}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-sm font-medium text-slate-200 cursor-pointer"
              >
                Mégse
              </button>
              <button
                onClick={async () => {
                  setShowResetConfirm(false);
                  await seedInitialGames(false);
                  await seedInitialSessions(true);
                }}
                className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-sm font-bold cursor-pointer"
              >
                Visszaállítás
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TOAST ÉRTESÍTÉS */}
      {toastMessage && (
        <div className="fixed bottom-5 right-5 z-50 flex items-center gap-2.5 px-4 py-3 rounded-xl bg-slate-900 border border-amber-500/40 text-amber-200 text-sm font-medium shadow-2xl shadow-black/50">
          <Check className="w-4 h-4 text-amber-400" />
          <span>{toastMessage}</span>
        </div>
      )}
    </div>
  );
}

// ============================================================================
// JÁTÉK KÁRTYA KOMPONENS
// ============================================================================
function GameCard({ game, onSelect }) {
  const typeInfo = TYPE_META[game.type] || TYPE_META.competitive;
  const TypeIcon = typeInfo.icon;
  const { best } = useMemo(() => getGameRanking(game), [game]);
  const isUnplayed = (Number(game.plays) || 0) === 0;
  const playerRangeLabel =
    game.minPlayers === game.maxPlayers
      ? `${game.minPlayers} fő`
      : `${game.minPlayers}–${game.maxPlayers} fő`;

  const coopWins =
    game.type === 'cooperative'
      ? Math.max(
          ...CLUB_MEMBERS.map(
            (m) =>
              Number(
                game.stats?.[m]?.['Győzelem'] ||
                  game.stats?.[m]?.['Teljesített']
              ) || 0
          ),
          0
        )
      : 0;

  return (
    <article
      onClick={onSelect}
      className="group bg-slate-900/80 hover:bg-slate-900 border border-slate-800/90 hover:border-amber-500/40 rounded-2xl overflow-hidden shadow-lg hover:shadow-amber-500/10 transition-all duration-300 cursor-pointer flex flex-col"
    >
      {/* Borítókép */}
      <div className="relative">
        <GameCoverArt game={game} className="w-full h-44" />

        {/* Típus jelvény */}
        <span
          className={`absolute top-3 left-3 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold border backdrop-blur-md ${typeInfo.badgeClass}`}
        >
          <TypeIcon className="w-3 h-3" />
          {typeInfo.label}
        </span>

        {/* Játszmák száma + Játékosszám jelvények */}
        <div className="absolute top-3 right-3 flex flex-col items-end gap-1.5">
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold bg-slate-950/80 text-white border border-slate-700/70 backdrop-blur-md">
            {game.plays} játszma
          </span>
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-slate-950/75 text-slate-200 border border-slate-700/60 backdrop-blur-md">
            <Users className="w-3 h-3 text-slate-400" />
            {playerRangeLabel}
          </span>
        </div>

        {/* Cím és tulajdonos */}
        <div className="absolute bottom-3 left-3.5 right-3.5">
          <h2 className="text-lg font-bold text-white leading-tight group-hover:text-amber-300 transition-colors line-clamp-1">
            {game.name}
          </h2>
          <p className="text-xs text-slate-300/90 mt-0.5 truncate">
            {game.owner || 'Ismeretlen / Nincs megadva'}
          </p>
        </div>
      </div>

      {/* Kártya alsó statisztika sáv */}
      <div className="p-4 flex-1 flex flex-col justify-between bg-slate-900/95">
        {isUnplayed ? (
          <div className="flex items-center justify-between py-1.5 px-3 rounded-xl bg-slate-800/60 border border-slate-700/50">
            <span className="text-xs font-medium text-slate-400 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-slate-400" />
              Még nem játszott
            </span>
            <span className="text-[11px] text-slate-500">0 parti</span>
          </div>
        ) : game.type === 'cooperative' ? (
          <div className="flex items-center justify-between py-1.5 px-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20">
            <span className="text-xs font-medium text-emerald-300 flex items-center gap-1.5">
              <Handshake className="w-3.5 h-3.5" />
              Csapatjáték
            </span>
            <span className="text-xs font-bold text-emerald-200">
              {coopWins > 0 ? `${coopWins} siker` : `${game.plays} parti`}
            </span>
          </div>
        ) : game.type === 'coop_rounds' ? (
          <div className="flex items-center justify-between py-1.5 px-3 rounded-xl bg-teal-500/10 border border-teal-500/20">
            <span className="text-xs font-medium text-teal-300 flex items-center gap-1.5">
              <Handshake className="w-3.5 h-3.5" />
              Körök rekord
            </span>
            <span className="text-xs font-bold text-teal-200">
              {game.bestRound > 0
                ? `${game.bestRound}. kör`
                : `${game.plays} parti`}
            </span>
          </div>
        ) : game.type === 'coop_missions' ? (
          <div className="flex items-center justify-between py-1.5 px-3 rounded-xl bg-lime-500/10 border border-lime-500/20">
            <span className="text-xs font-medium text-lime-300 flex items-center gap-1.5">
              <Handshake className="w-3.5 h-3.5" />
              Küldetések
            </span>
            <span className="text-xs font-bold text-lime-200">
              {game.maxMission > 0
                ? `Max: ${game.maxMission}. küldetés`
                : `${game.completedMissions || 0} teljesített`}
            </span>
          </div>
        ) : best ? (
          <div className="flex items-center justify-between py-2 px-3 rounded-xl bg-slate-800/60 border border-slate-700/60">
            <div className="flex items-center gap-2 min-w-0">
              <Crown className="w-4 h-4 text-amber-400 shrink-0" />
              <div className="min-w-0">
                <p className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold leading-none">
                  Legjobb játékos
                </p>
                <p className="text-sm font-bold text-white truncate mt-0.5">
                  {best.name}
                </p>
              </div>
            </div>
            <div className="text-right shrink-0 pl-2">
              <span className="text-sm font-extrabold text-slate-100">
                {best.score.toFixed(2)}
              </span>
              <span className="block text-[10px] text-slate-400 leading-none">
                pont
              </span>
            </div>
          </div>
        ) : (
          <div className="text-xs text-slate-500 py-1.5 px-3 rounded-xl bg-slate-800/40">
            Nincs rögzített egyéni adat
          </div>
        )}

        <div className="mt-3 pt-2.5 border-t border-slate-800/80 flex items-center justify-between text-xs text-slate-400">
          <span className="flex items-center gap-1 group-hover:text-amber-400 transition-colors">
            <BarChart3 className="w-3.5 h-3.5" />
            Részletes statisztika
          </span>
          <span className="text-slate-600 group-hover:translate-x-0.5 transition-transform">
            →
          </span>
        </div>
      </div>
    </article>
  );
}

// ============================================================================
// RÉSZLETES STATISZTIKA ÉS SZERKESZTŐ MODAL KOMPONENS
// ============================================================================
function GameDetailModal({
  game,
  sessions = [],
  existingOwners = [],
  onClose,
  onSave,
  onDelete,
}) {
  const [isEditing, setIsEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [draft, setDraft] = useState(() => normalizeGame(game));
  const [newTagInput, setNewTagInput] = useState('');
  const [saving, setSaving] = useState(false);

  // Ehhez a játékhoz tartozó partik az Idővonalról
  const gameMatches = useMemo(() => {
    const items = [];
    (sessions || []).forEach((s) => {
      (s.matches || []).forEach((m) => {
        if (m.gameId === game.id) {
          items.push({ session: s, match: m });
        }
      });
    });
    return items.sort((a, b) => {
      const dateCmp = (b.session.date || '').localeCompare(
        a.session.date || ''
      );
      if (dateCmp !== 0) return dateCmp;
      return (b.session.number || 0) - (a.session.number || 0);
    });
  }, [sessions, game.id]);

  useEffect(() => {
    setDraft(normalizeGame(game));
    setIsEditing(false);
    setConfirmDelete(false);
  }, [game]);

  const currentData = isEditing ? draft : game;
  const typeInfo = TYPE_META[currentData.type] || TYPE_META.competitive;
  const TypeIcon = typeInfo.icon;
  const placementCount = getPlacementCount(currentData.maxPlayers);

  const { ranking, best } = useMemo(
    () => getGameRanking(currentData),
    [currentData]
  );

  const chartData = useMemo(() => {
    return [...ranking]
      .filter((item) => item.plays > 0)
      .sort((a, b) => b.score - a.score)
      .map((item) => ({
        name: item.name,
        score: Number(item.score.toFixed(2)),
        plays: item.plays,
        wins: item.wins,
      }));
  }, [ranking]);

  // Képfeltöltés kezelése
  const handleFileUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressImageFile(file);
      setDraft((prev) => ({ ...prev, coverUrl: dataUrl }));
    } catch (err) {
      console.error('Képfeldolgozási hiba:', err);
    }
  };

  // Játéktípus váltása szerkesztés közben
  const handleTypeChange = (newType) => {
    setDraft((prev) => {
      if (prev.type === newType) return prev;
      if (newType === 'competitive') {
        return {
          ...prev,
          type: 'competitive',
          stats: createEmptyCompetitiveStats(prev.maxPlayers),
        };
      }
      if (newType === 'winloss') {
        const { stats, playerPlays } = createEmptyWinLossStats();
        return {
          ...prev,
          type: 'winloss',
          stats,
          playerPlays,
        };
      }
      if (newType === 'cooperative') {
        const outcomes = ['Győzelem', 'Vereség'];
        const { stats, playerPlays } = createEmptyCoopStats(outcomes);
        return {
          ...prev,
          type: 'cooperative',
          outcomes,
          stats,
          playerPlays,
        };
      }
      if (newType === 'coop_rounds') {
        const { stats, playerPlays } = createEmptyCoopRoundsStats();
        return {
          ...prev,
          type: 'coop_rounds',
          bestRound: 0,
          totalRounds: 0,
          stats,
          playerPlays,
        };
      }
      if (newType === 'coop_missions') {
        const { stats, playerPlays } = createEmptyCoopMissionsStats();
        return {
          ...prev,
          type: 'coop_missions',
          completedMissions: 0,
          failedMissions: 0,
          maxMission: 0,
          stats,
          playerPlays,
        };
      }
      const roles = ['Sheriff', 'Deputy', 'Bandita', 'Renegát'];
      const { stats, rolePlays, playerPlays } = createEmptyRoleStats(roles);
      return {
        ...prev,
        type: 'role',
        roles,
        stats,
        rolePlays,
        playerPlays,
      };
    });
    setNewTagInput('');
  };

  // Max. játékosszám módosítása kompetitív játéknál
  const handleMaxPlayersChange = (val) => {
    const num = Math.max(draft.minPlayers, Math.min(20, Number(val) || 2));
    setDraft((prev) => {
      const updated = { ...prev, maxPlayers: num };
      if (prev.type === 'competitive') {
        const count = getPlacementCount(num);
        const nextStats = {};
        CLUB_MEMBERS.forEach((m) => {
          nextStats[m] = {};
          for (let i = 1; i <= count; i++) {
            nextStats[m][`p${i}`] = Number(prev.stats?.[m]?.[`p${i}`]) || 0;
          }
        });
        updated.stats = nextStats;
      }
      return updated;
    });
  };

  // Új végkimenetel vagy szerep hozzáadása
  const handleAddDynamicRow = () => {
    const label = newTagInput.trim();
    if (!label) return;
    if (draft.type === 'competitive') {
      const currentCols = Array.isArray(draft.scoreColumns)
        ? draft.scoreColumns
        : [];
      if (currentCols.length >= 3 || currentCols.includes(label)) return;
      setDraft({ ...draft, scoreColumns: [...currentCols, label] });
    } else if (draft.type === 'cooperative') {
      if (draft.outcomes.includes(label)) return;
      const nextOutcomes = [...draft.outcomes, label];
      const nextStats = { ...draft.stats };
      CLUB_MEMBERS.forEach((m) => {
        nextStats[m] = { ...(nextStats[m] || {}), [label]: 0 };
      });
      setDraft({ ...draft, outcomes: nextOutcomes, stats: nextStats });
    } else if (draft.type === 'role') {
      if (draft.roles.includes(label)) return;
      const nextRoles = [...draft.roles, label];
      const nextStats = { ...draft.stats };
      CLUB_MEMBERS.forEach((m) => {
        nextStats[m] = { ...(nextStats[m] || {}), [label]: 0 };
      });
      setDraft({ ...draft, roles: nextRoles, stats: nextStats });
    }
    setNewTagInput('');
  };

  // Végkimenetel vagy szerep törlése
  const handleRemoveDynamicRow = (label) => {
    if (draft.type === 'competitive') {
      const currentCols = Array.isArray(draft.scoreColumns)
        ? draft.scoreColumns
        : [];
      setDraft({
        ...draft,
        scoreColumns: currentCols.filter((c) => c !== label),
      });
    } else if (draft.type === 'cooperative') {
      if (draft.outcomes.length <= 1) return;
      const nextOutcomes = draft.outcomes.filter((o) => o !== label);
      const nextStats = {};
      CLUB_MEMBERS.forEach((m) => {
        nextStats[m] = { ...(draft.stats[m] || {}) };
        delete nextStats[m][label];
      });
      setDraft({ ...draft, outcomes: nextOutcomes, stats: nextStats });
    } else if (draft.type === 'role') {
      if (draft.roles.length <= 1) return;
      const nextRoles = draft.roles.filter((r) => r !== label);
      const nextStats = {};
      CLUB_MEMBERS.forEach((m) => {
        nextStats[m] = { ...(draft.stats[m] || {}) };
        delete nextStats[m][label];
      });
      setDraft({ ...draft, roles: nextRoles, stats: nextStats });
    }
  };

  // Cella szerkesztése a statisztika táblázatban
  const updateStatCell = (member, key, value) => {
    const num = Math.max(0, Number(value) || 0);
    setDraft((prev) => ({
      ...prev,
      stats: {
        ...prev.stats,
        [member]: {
          ...(prev.stats?.[member] || {}),
          [key]: num,
        },
      },
    }));
  };

  const updatePlayerPlays = (member, value) => {
    const num = Math.max(0, Number(value) || 0);
    setDraft((prev) => ({
      ...prev,
      playerPlays: {
        ...(prev.playerPlays || {}),
        [member]: num,
      },
    }));
  };

  const handleSaveClick = async () => {
    setSaving(true);
    const ok = await onSave(draft);
    setSaving(false);
    if (ok) setIsEditing(false);
  };

  const playerRangeLabel =
    currentData.minPlayers === currentData.maxPlayers
      ? `${currentData.minPlayers} fő`
      : `${currentData.minPlayers}–${currentData.maxPlayers} fő`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-slate-950/85 backdrop-blur-sm overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-4xl max-h-[92vh] overflow-y-auto shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Felső borítósáv */}
        <div className="relative h-44 sm:h-52">
          <GameCoverArt game={currentData} className="w-full h-full" />

          <button
            onClick={onClose}
            className="absolute top-4 right-4 w-9 h-9 rounded-xl bg-slate-950/80 hover:bg-slate-900 text-slate-300 hover:text-white border border-slate-700/70 flex items-center justify-center transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>

          <div className="absolute bottom-4 left-5 right-5 flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2 mb-2">
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold border backdrop-blur-md ${typeInfo.badgeClass}`}
                >
                  <TypeIcon className="w-3.5 h-3.5" />
                  {typeInfo.label}
                </span>
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold bg-slate-950/80 text-slate-200 border border-slate-700/70 backdrop-blur-md">
                  <Users className="w-3.5 h-3.5 text-slate-400" />
                  {playerRangeLabel}
                </span>
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold bg-slate-950/80 text-amber-300 border border-slate-700/70 backdrop-blur-md">
                  {currentData.plays} játszma
                </span>
              </div>
              <h2 className="text-2xl sm:text-3xl font-black text-white leading-tight">
                {currentData.name}
              </h2>
              <p className="text-sm text-slate-300 mt-0.5">
                {currentData.owner || 'Ismeretlen / Nincs megadva'}
              </p>
            </div>

            {!isEditing && (
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setIsEditing(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs sm:text-sm font-bold transition-colors cursor-pointer"
                >
                  <Edit3 className="w-4 h-4" />
                  Szerkesztés / Borítókép
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Tartalom */}
        <div className="p-5 sm:p-6 space-y-6">
          {isEditing ? (
            /* ============================================================
               SZERKESZTŐ MÓD
               ============================================================ */
            <div className="space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-400 uppercase mb-1.5">
                    Játék neve
                  </label>
                  <input
                    type="text"
                    value={draft.name}
                    onChange={(e) =>
                      setDraft({ ...draft, name: e.target.value })
                    }
                    className="w-full px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-amber-500"
                  />
                </div>

                <div className="sm:col-span-2">
                  <OwnerPicker
                    selectedOwners={draft.owners || []}
                    availableOwners={existingOwners}
                    onChange={(nextOwners) =>
                      setDraft({
                        ...draft,
                        owners: nextOwners,
                        owner: formatOwnersLabel(nextOwners),
                      })
                    }
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-400 uppercase mb-1.5">
                    Játék típusa
                  </label>
                  <select
                    value={draft.type}
                    onChange={(e) => handleTypeChange(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-amber-500"
                  >
                    <option value="competitive">Kompetitív (helyezés)</option>
                    <option value="winloss">Kompetitív (nyer/veszt)</option>
                    <option value="cooperative">
                      Kooperatív (végkimenetel)
                    </option>
                    <option value="coop_rounds">
                      Kooperatív (körök / meddig jutunk)
                    </option>
                    <option value="coop_missions">
                      Kooperatív (küldetések)
                    </option>
                    <option value="role">Szerepalapú (szerep + nyert-e)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-400 uppercase mb-1.5">
                    Összes játszma
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={draft.plays}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        plays: Math.max(0, Number(e.target.value) || 0),
                      })
                    }
                    className="w-full px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-amber-500"
                  />
                </div>

                <div className="sm:col-span-2 grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-400 uppercase mb-1.5">
                      Min. fő
                    </label>
                    <input
                      type="number"
                      min="1"
                      max="20"
                      value={draft.minPlayers}
                      onChange={(e) => {
                        const minVal = Math.max(1, Number(e.target.value) || 1);
                        setDraft((prev) => ({
                          ...prev,
                          minPlayers: minVal,
                          maxPlayers: Math.max(minVal, prev.maxPlayers),
                        }));
                      }}
                      className="w-full px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-amber-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-400 uppercase mb-1.5">
                      Max. fő
                    </label>
                    <input
                      type="number"
                      min={draft.minPlayers}
                      max="20"
                      value={draft.maxPlayers}
                      onChange={(e) => handleMaxPlayersChange(e.target.value)}
                      className="w-full px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-amber-500"
                    />
                  </div>
                </div>
              </div>

              {draft.type === 'competitive' && draft.maxPlayers > 6 && (
                <p className="text-xs text-slate-400 bg-slate-950/70 border border-slate-800 rounded-xl px-3.5 py-2.5">
                  A 6 klubtag miatt a statisztikában legfeljebb 6 helyezés (1–6.
                  hely) jelenik meg, de a játék kártyáján a megadott{' '}
                  {draft.minPlayers}–{draft.maxPlayers} fős játékosszám látszik.
                </p>
              )}

              {/* Alapértelmezett táblázat sorok kompetitív játékhoz (opcionális, max 3) */}
              {draft.type === 'competitive' && (
                <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <label className="block text-xs font-semibold text-slate-300 uppercase">
                      Alapértelmezett táblázat sorok az Idővonalhoz (max. 3)
                    </label>
                    <span className="text-[11px] text-slate-500">
                      {(draft.scoreColumns || []).length} / 3
                    </span>
                  </div>
                  {(draft.scoreColumns || []).length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {(draft.scoreColumns || []).map((col) => (
                        <span
                          key={col}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-500/15 border border-amber-500/30 text-xs font-semibold text-amber-200"
                        >
                          {col}
                          <button
                            type="button"
                            onClick={() => handleRemoveDynamicRow(col)}
                            className="text-amber-300/70 hover:text-red-400 cursor-pointer"
                            title="Eltávolítás"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                  {(draft.scoreColumns || []).length < 3 && (
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={newTagInput}
                        onChange={(e) => setNewTagInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleAddDynamicRow();
                          }
                        }}
                        placeholder="pl. Gy.p., Karakter, Arany..."
                        className="flex-1 px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-amber-500"
                      />
                      <button
                        type="button"
                        onClick={handleAddDynamicRow}
                        className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white cursor-pointer"
                      >
                        + Sor
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Borítókép szerkesztése */}
              <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-300 uppercase flex items-center gap-1.5">
                    <ImageIcon className="w-4 h-4 text-amber-400" />
                    Borítókép beállítása
                  </span>
                  {draft.coverUrl && (
                    <button
                      type="button"
                      onClick={() => setDraft({ ...draft, coverUrl: '' })}
                      className="text-xs text-red-400 hover:text-red-300 cursor-pointer"
                    >
                      Egyedi kép eltávolítása
                    </button>
                  )}
                </div>
                <div className="flex flex-col sm:flex-row gap-2.5">
                  <input
                    type="url"
                    value={draft.coverUrl}
                    onChange={(e) =>
                      setDraft({ ...draft, coverUrl: e.target.value })
                    }
                    placeholder="Kép URL beillesztése (https://...)"
                    className="flex-1 px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-800 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-amber-500"
                  />
                  <label className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 cursor-pointer shrink-0">
                    <Upload className="w-3.5 h-3.5" />
                    Fájl feltöltése
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleFileUpload}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>

              {/* Dinamikus végkimenetelek / szerepek szerkesztése */}
              {(draft.type === 'cooperative' || draft.type === 'role') && (
                <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800 space-y-3">
                  <label className="block text-xs font-semibold text-slate-300 uppercase">
                    {draft.type === 'cooperative'
                      ? 'Végkimenetelek kezelése'
                      : 'Szerepek kezelése'}
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {(draft.type === 'cooperative'
                      ? draft.outcomes
                      : draft.roles
                    ).map((item) => (
                      <span
                        key={item}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-800 border border-slate-700 text-xs font-medium text-slate-200"
                      >
                        {item}
                        <button
                          type="button"
                          onClick={() => handleRemoveDynamicRow(item)}
                          className="text-slate-400 hover:text-red-400 cursor-pointer"
                          title="Eltávolítás"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={newTagInput}
                      onChange={(e) => setNewTagInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddDynamicRow();
                        }
                      }}
                      placeholder={
                        draft.type === 'cooperative'
                          ? 'Új végkimenetel (pl. Vízhiány)...'
                          : 'Új szerep (pl. Renegát)...'
                      }
                      className="flex-1 px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-amber-500"
                    />
                    <button
                      type="button"
                      onClick={handleAddDynamicRow}
                      className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white cursor-pointer"
                    >
                      + Hozzáad
                    </button>
                  </div>
                </div>
              )}

              {/* Tájékoztató: statisztikák az idővonalról jönnek */}
              <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/20 text-xs text-amber-200/90">
                <Info className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <span>
                  A játszmák száma és a klubtagok helyezései automatikusan az{' '}
                  <strong>Idővonal</strong> fülön rögzített partikból
                  számolódnak. Új eredmény rögzítéséhez adj hozzá egy partit
                  valamelyik alkalomhoz az Idővonalon!
                </span>
              </div>

              {/* Szerkesztő lábléc gombok */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-800">
                {!confirmDelete ? (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-red-500/10 hover:bg-red-500/20 text-red-400 text-xs font-semibold transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                    Játék törlése
                  </button>
                ) : (
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-red-300 font-medium">
                      Biztosan törlöd?
                    </span>
                    <button
                      type="button"
                      onClick={onDelete}
                      className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-bold cursor-pointer"
                    >
                      Igen, törlés
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(false)}
                      className="px-3 py-1.5 rounded-lg bg-slate-800 text-slate-300 text-xs cursor-pointer"
                    >
                      Mégse
                    </button>
                  </div>
                )}

                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      setDraft(normalizeGame(game));
                      setIsEditing(false);
                      setConfirmDelete(false);
                    }}
                    className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-sm font-medium text-slate-200 cursor-pointer"
                  >
                    Mégse
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={handleSaveClick}
                    className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-sm font-bold disabled:opacity-50 cursor-pointer"
                  >
                    <Check className="w-4 h-4" />
                    {saving ? 'Mentés...' : 'Változtatások mentése'}
                  </button>
                </div>
              </div>
            </div>
          ) : (
            /* ============================================================
               MEGTEKINTŐ (STATISZTIKA) MÓD
               ============================================================ */
            <div className="space-y-6">
              {/* Ranglista grafikon (Kompetitív és Szerepalapú játékoknál) */}
              {!isCooperativeType(currentData.type) && best && (
                <div className="p-4 sm:p-5 rounded-2xl bg-slate-950/70 border border-slate-800/90">
                  <div className="flex items-center justify-between mb-4">
                    <div>
                      <h3 className="text-sm font-bold text-white flex items-center gap-2">
                        <Trophy className="w-4 h-4 text-amber-400" />
                        Klubtagok pontszám-ranglistája
                      </h3>
                      <p className="text-xs text-slate-400 mt-0.5">
                        {currentData.type === 'competitive'
                          ? 'Képlet: (1. hely×3 + 2. hely×2 + 3. hely×1 + 4. hely×0.1 + 5. hely×0.01) / játszmák'
                          : currentData.type === 'winloss'
                          ? 'Képlet: (győzelmek × 3) / egyéni játszmák'
                          : 'Képlet: (szerep-győzelmek × 3) / egyéni játszmák'}
                      </p>
                    </div>
                    <div className="text-right">
                      <span className="text-[10px] uppercase tracking-wider text-amber-400/90 font-semibold block">
                        Listavezető
                      </span>
                      <span className="text-sm font-extrabold text-white">
                        {best.name} ({best.score.toFixed(2)})
                      </span>
                    </div>
                  </div>

                  <div className="h-52 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={chartData}
                        layout="vertical"
                        margin={{ top: 4, right: 24, left: 8, bottom: 4 }}
                      >
                        <XAxis
                          type="number"
                          stroke="#64748b"
                          fontSize={11}
                          tickLine={false}
                          axisLine={false}
                        />
                        <YAxis
                          type="category"
                          dataKey="name"
                          stroke="#cbd5e1"
                          fontSize={12}
                          fontWeight={600}
                          width={72}
                          tickLine={false}
                          axisLine={false}
                        />
                        <Tooltip
                          cursor={{ fill: 'rgba(148, 163, 184, 0.08)' }}
                          contentStyle={{
                            backgroundColor: '#0f172a',
                            border: '1px solid #334155',
                            borderRadius: '12px',
                            fontSize: '12px',
                            color: '#f8fafc',
                          }}
                          formatter={(value, _name, props) => [
                            `${value} pont (${props.payload.plays} játszma, ${props.payload.wins} győzelem)`,
                            'Átlag',
                          ]}
                        />
                        <Bar dataKey="score" radius={[0, 8, 8, 0]} barSize={22}>
                          {chartData.map((entry, idx) => (
                            <Cell
                              key={entry.name}
                              fill={idx === 0 ? '#f59e0b' : '#475569'}
                            />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              )}

              {/* Kooperatív (körök / küldetések) kiemelt összefoglaló */}
              {currentData.type === 'coop_rounds' && currentData.plays > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  <div className="p-3.5 rounded-xl bg-teal-500/10 border border-teal-500/25">
                    <span className="text-[11px] uppercase tracking-wider text-teal-300/80 font-semibold">
                      Csapat rekord
                    </span>
                    <p className="text-xl font-black text-teal-200 mt-0.5">
                      {currentData.bestRound || 0}. kör
                    </p>
                  </div>
                  <div className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800">
                    <span className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">
                      Átlagos kör
                    </span>
                    <p className="text-xl font-black text-white mt-0.5">
                      {(
                        (currentData.totalRounds || 0) / currentData.plays
                      ).toFixed(1)}{' '}
                      kör
                    </p>
                  </div>
                  <div className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800 col-span-2 sm:col-span-1">
                    <span className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">
                      Összes kör
                    </span>
                    <p className="text-xl font-black text-white mt-0.5">
                      {currentData.totalRounds || 0} kör
                    </p>
                  </div>
                </div>
              )}

              {currentData.type === 'coop_missions' &&
                currentData.plays > 0 && (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                    <div className="p-3.5 rounded-xl bg-lime-500/10 border border-lime-500/25">
                      <span className="text-[11px] uppercase tracking-wider text-lime-300/80 font-semibold">
                        Legmagasabb teljesített
                      </span>
                      <p className="text-xl font-black text-lime-200 mt-0.5">
                        {currentData.maxMission > 0
                          ? `${currentData.maxMission}. küldetés`
                          : '–'}
                      </p>
                    </div>
                    <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25">
                      <span className="text-[11px] uppercase tracking-wider text-emerald-300/80 font-semibold">
                        Teljesített
                      </span>
                      <p className="text-xl font-black text-emerald-200 mt-0.5">
                        {currentData.completedMissions || 0}
                      </p>
                    </div>
                    <div className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/25 col-span-2 sm:col-span-1">
                      <span className="text-[11px] uppercase tracking-wider text-red-300/80 font-semibold">
                        Elbukott
                      </span>
                      <p className="text-xl font-black text-red-200 mt-0.5">
                        {currentData.failedMissions || 0}
                      </p>
                    </div>
                  </div>
                )}

              {/* Részletes statisztika táblázat (tiszta, sárga oszlopkiemelés nélkül) */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
                    Részletes táblázat
                  </h3>
                  {currentData.type === 'role' && (
                    <span className="text-[11px] text-slate-400">
                      Formátum:{' '}
                      <strong className="text-slate-200">
                        győzelem / játszma
                      </strong>{' '}
                      az adott szereppel
                    </span>
                  )}
                </div>
                <div className="overflow-x-auto rounded-2xl border border-slate-800">
                  <table className="w-full text-sm text-left">
                    <thead className="bg-slate-950 text-slate-400 text-xs uppercase border-b border-slate-800">
                      <tr>
                        <th className="px-4 py-3 font-semibold">
                          {currentData.type === 'competitive'
                            ? 'Helyezés'
                            : currentData.type === 'winloss'
                            ? 'Eredmény'
                            : currentData.type === 'cooperative'
                            ? 'Végkimenetel'
                            : currentData.type === 'coop_rounds'
                            ? 'Körök'
                            : currentData.type === 'coop_missions'
                            ? 'Küldetések'
                            : 'Szerep'}
                        </th>
                        {CLUB_MEMBERS.map((m) => (
                          <th
                            key={m}
                            className="px-3 py-3 text-center font-semibold text-slate-300"
                          >
                            {m}
                          </th>
                        ))}
                      </tr>
                    </thead>

                    <tbody className="divide-y divide-slate-800/70 bg-slate-900/40">
                      {currentData.type === 'competitive' &&
                        Array.from({ length: placementCount }, (_, idx) => {
                          const key = `p${idx + 1}`;
                          return (
                            <tr
                              key={key}
                              className="hover:bg-slate-800/30 transition-colors"
                            >
                              <td className="px-4 py-2.5 font-medium text-slate-300">
                                {idx + 1}. hely
                              </td>
                              {CLUB_MEMBERS.map((m) => {
                                const val =
                                  Number(currentData.stats?.[m]?.[key]) || 0;
                                return (
                                  <td
                                    key={m}
                                    className={`px-3 py-2.5 text-center ${
                                      val > 0
                                        ? 'text-slate-100 font-semibold'
                                        : 'text-slate-600'
                                    }`}
                                  >
                                    {val > 0 ? val : '–'}
                                  </td>
                                );
                              })}
                            </tr>
                          );
                        })}

                      {currentData.type === 'winloss' &&
                        [
                          { key: 'win', label: 'Győzelem' },
                          { key: 'lose', label: 'Vereség' },
                        ].map((row) => (
                          <tr
                            key={row.key}
                            className="hover:bg-slate-800/30 transition-colors"
                          >
                            <td className="px-4 py-2.5 font-medium text-slate-300">
                              {row.label}
                            </td>
                            {CLUB_MEMBERS.map((m) => {
                              const val =
                                Number(currentData.stats?.[m]?.[row.key]) || 0;
                              return (
                                <td
                                  key={m}
                                  className={`px-3 py-2.5 text-center ${
                                    val > 0
                                      ? 'text-slate-100 font-semibold'
                                      : 'text-slate-600'
                                  }`}
                                >
                                  {val > 0 ? val : '–'}
                                </td>
                              );
                            })}
                          </tr>
                        ))}

                      {currentData.type === 'cooperative' &&
                        (currentData.outcomes || []).map((outcome) => (
                          <tr
                            key={outcome}
                            className="hover:bg-slate-800/30 transition-colors"
                          >
                            <td className="px-4 py-2.5 font-medium text-slate-300">
                              {outcome}
                            </td>
                            {CLUB_MEMBERS.map((m) => {
                              const val =
                                Number(currentData.stats?.[m]?.[outcome]) || 0;
                              return (
                                <td
                                  key={m}
                                  className={`px-3 py-2.5 text-center ${
                                    val > 0
                                      ? 'text-slate-100 font-semibold'
                                      : 'text-slate-600'
                                  }`}
                                >
                                  {val > 0 ? val : '–'}
                                </td>
                              );
                            })}
                          </tr>
                        ))}

                      {currentData.type === 'coop_rounds' && (
                        <>
                          <tr className="hover:bg-slate-800/30 transition-colors">
                            <td className="px-4 py-2.5 font-medium text-slate-300">
                              Legjobb kör
                            </td>
                            {CLUB_MEMBERS.map((m) => {
                              const val =
                                Number(currentData.stats?.[m]?.bestRound) || 0;
                              return (
                                <td
                                  key={m}
                                  className={`px-3 py-2.5 text-center ${
                                    val > 0
                                      ? 'text-teal-300 font-semibold'
                                      : 'text-slate-600'
                                  }`}
                                >
                                  {val > 0 ? `${val}.` : '–'}
                                </td>
                              );
                            })}
                          </tr>
                          <tr className="hover:bg-slate-800/30 transition-colors">
                            <td className="px-4 py-2.5 font-medium text-slate-300">
                              Átlag kör
                            </td>
                            {CLUB_MEMBERS.map((m) => {
                              const total =
                                Number(currentData.stats?.[m]?.totalRounds) ||
                                0;
                              const plays =
                                Number(currentData.playerPlays?.[m]) || 0;
                              return (
                                <td
                                  key={m}
                                  className={`px-3 py-2.5 text-center ${
                                    plays > 0
                                      ? 'text-slate-100 font-semibold'
                                      : 'text-slate-600'
                                  }`}
                                >
                                  {plays > 0 ? (total / plays).toFixed(1) : '–'}
                                </td>
                              );
                            })}
                          </tr>
                          <tr className="hover:bg-slate-800/30 transition-colors">
                            <td className="px-4 py-2.5 font-medium text-slate-300">
                              Összes kör
                            </td>
                            {CLUB_MEMBERS.map((m) => {
                              const val =
                                Number(currentData.stats?.[m]?.totalRounds) ||
                                0;
                              return (
                                <td
                                  key={m}
                                  className={`px-3 py-2.5 text-center ${
                                    val > 0
                                      ? 'text-slate-100 font-semibold'
                                      : 'text-slate-600'
                                  }`}
                                >
                                  {val > 0 ? val : '–'}
                                </td>
                              );
                            })}
                          </tr>
                        </>
                      )}

                      {currentData.type === 'coop_missions' && (
                        <>
                          <tr className="hover:bg-slate-800/30 transition-colors">
                            <td className="px-4 py-2.5 font-medium text-slate-300">
                              Teljesített
                            </td>
                            {CLUB_MEMBERS.map((m) => {
                              const val =
                                Number(currentData.stats?.[m]?.completed) || 0;
                              return (
                                <td
                                  key={m}
                                  className={`px-3 py-2.5 text-center ${
                                    val > 0
                                      ? 'text-emerald-400 font-semibold'
                                      : 'text-slate-600'
                                  }`}
                                >
                                  {val > 0 ? val : '–'}
                                </td>
                              );
                            })}
                          </tr>
                          <tr className="hover:bg-slate-800/30 transition-colors">
                            <td className="px-4 py-2.5 font-medium text-slate-300">
                              Elbukott
                            </td>
                            {CLUB_MEMBERS.map((m) => {
                              const val =
                                Number(currentData.stats?.[m]?.failed) || 0;
                              return (
                                <td
                                  key={m}
                                  className={`px-3 py-2.5 text-center ${
                                    val > 0
                                      ? 'text-red-400 font-semibold'
                                      : 'text-slate-600'
                                  }`}
                                >
                                  {val > 0 ? val : '–'}
                                </td>
                              );
                            })}
                          </tr>
                          <tr className="hover:bg-slate-800/30 transition-colors">
                            <td className="px-4 py-2.5 font-medium text-slate-300">
                              Legmagasabb teljesített
                            </td>
                            {CLUB_MEMBERS.map((m) => {
                              const val =
                                Number(currentData.stats?.[m]?.maxMission) || 0;
                              return (
                                <td
                                  key={m}
                                  className={`px-3 py-2.5 text-center ${
                                    val > 0
                                      ? 'text-lime-300 font-semibold'
                                      : 'text-slate-600'
                                  }`}
                                >
                                  {val > 0 ? `${val}.` : '–'}
                                </td>
                              );
                            })}
                          </tr>
                        </>
                      )}

                      {currentData.type === 'role' &&
                        (currentData.roles || []).map((role) => (
                          <tr
                            key={role}
                            className="hover:bg-slate-800/30 transition-colors"
                          >
                            <td className="px-4 py-2.5 font-medium text-slate-300">
                              {role}
                            </td>
                            {CLUB_MEMBERS.map((m) => {
                              const wins =
                                Number(currentData.stats?.[m]?.[role]) || 0;
                              const plays = Math.max(
                                wins,
                                Number(currentData.rolePlays?.[m]?.[role]) || 0
                              );
                              return (
                                <td
                                  key={m}
                                  className={`px-3 py-2.5 text-center ${
                                    plays > 0
                                      ? 'text-slate-100 font-semibold'
                                      : 'text-slate-600'
                                  }`}
                                >
                                  {plays > 0 ? (
                                    <span>
                                      <span
                                        className={
                                          wins > 0
                                            ? 'text-emerald-400'
                                            : 'text-slate-400'
                                        }
                                      >
                                        {wins}
                                      </span>
                                      <span className="text-slate-500">
                                        {' '}
                                        / {plays}
                                      </span>
                                    </span>
                                  ) : (
                                    '–'
                                  )}
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                    </tbody>

                    {/* Összesítő lábléc sorok */}
                    <tfoot className="bg-slate-950/80 border-t border-slate-800 text-xs">
                      {currentData.type === 'role' && (
                        <tr>
                          <td className="px-4 py-2.5 font-semibold text-slate-300 uppercase">
                            Győzelmek
                          </td>
                          {CLUB_MEMBERS.map((m) => {
                            const r = ranking.find((item) => item.name === m);
                            return (
                              <td
                                key={m}
                                className="px-3 py-2.5 text-center font-semibold text-emerald-400"
                              >
                                {r && r.plays > 0 ? r.wins : '–'}
                              </td>
                            );
                          })}
                        </tr>
                      )}
                      {!isCooperativeType(currentData.type) && (
                        <tr className="border-t border-slate-800/60">
                          <td className="px-4 py-2.5 font-bold text-slate-200 uppercase">
                            Pont
                          </td>
                          {CLUB_MEMBERS.map((m) => {
                            const r = ranking.find((item) => item.name === m);
                            return (
                              <td
                                key={m}
                                className="px-3 py-2.5 text-center font-bold text-slate-100"
                              >
                                {r && r.plays > 0 ? r.score.toFixed(2) : '–'}
                              </td>
                            );
                          })}
                        </tr>
                      )}
                      <tr className="border-t border-slate-800/60">
                        <td className="px-4 py-2.5 font-semibold text-slate-400 uppercase">
                          Játszmák
                        </td>
                        {CLUB_MEMBERS.map((m) => {
                          const pCount = isCooperativeType(currentData.type)
                            ? Number(currentData.playerPlays?.[m]) || 0
                            : ranking.find((item) => item.name === m)?.plays ||
                              0;
                          return (
                            <td
                              key={m}
                              className="px-3 py-2.5 text-center font-semibold text-slate-400"
                            >
                              {pCount > 0 ? pCount : '–'}
                            </td>
                          );
                        })}
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>

              {/* Partik az Idővonalról */}
              {gameMatches.length > 0 && (
                <div className="space-y-2.5">
                  <h3 className="text-xs font-semibold text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-amber-400" />
                    Rögzített partik az Idővonalon ({gameMatches.length})
                  </h3>
                  <div className="space-y-2">
                    {gameMatches.map(({ session, match }) => {
                      const mismatch = getMatchMismatchError(
                        match,
                        currentData
                      );
                      return (
                        <div
                          key={match.id}
                          className={`flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl border text-xs ${
                            mismatch
                              ? 'bg-red-950/30 border-red-500/45'
                              : 'bg-slate-950/70 border-slate-800'
                          }`}
                        >
                          <div className="flex items-center gap-2">
                            <span
                              className={`px-2 py-0.5 rounded-md font-bold ${
                                session.isBonus
                                  ? 'bg-fuchsia-500/15 text-fuchsia-300'
                                  : 'bg-amber-500/15 text-amber-300'
                              }`}
                            >
                              {formatSessionLabel(session)}
                            </span>
                            <span className="text-slate-400">
                              {formatDateHu(session.date)}
                            </span>
                            {session.location && (
                              <span className="text-slate-500">
                                • {session.location}
                              </span>
                            )}
                          </div>
                          <div className="text-slate-200 font-medium">
                            {mismatch ? (
                              <span className="inline-flex items-center gap-1 text-red-300 font-semibold">
                                <AlertCircle className="w-3.5 h-3.5 text-red-400" />
                                Hibás adat – az Idővonalon szerkeszthető
                              </span>
                            ) : (
                              <>
                                {currentData.type === 'competitive' && (
                                  <span>
                                    {Object.entries(match.placements || {})
                                      .sort((a, b) => a[1] - b[1])
                                      .map(([m, p]) => {
                                        const cols = Array.isArray(
                                          match.scoreColumns
                                        )
                                          ? match.scoreColumns
                                          : [];
                                        const sc = match.scores?.[m];
                                        const scoreText =
                                          cols.length > 0 && sc
                                            ? cols
                                                .map((c, idx) =>
                                                  sc[`c${idx}`] !== undefined &&
                                                  sc[`c${idx}`] !== ''
                                                    ? `${sc[`c${idx}`]} ${c}`
                                                    : null
                                                )
                                                .filter(Boolean)
                                                .join(', ')
                                            : '';
                                        return scoreText
                                          ? `${p}. ${m} (${scoreText})`
                                          : `${p}. ${m}`;
                                      })
                                      .join(' · ')}
                                  </span>
                                )}
                                {currentData.type === 'winloss' && (
                                  <span className="text-sky-300 font-semibold">
                                    Győztes:{' '}
                                    {Object.entries(match.results || {})
                                      .filter(([, res]) => res === 'win')
                                      .map(([m]) => m)
                                      .join(', ') || '—'}
                                  </span>
                                )}
                                {currentData.type === 'cooperative' && (
                                  <span className="text-emerald-300 font-semibold">
                                    Eredmény: {match.outcome || '—'}
                                  </span>
                                )}
                                {currentData.type === 'coop_rounds' && (
                                  <span className="text-teal-300 font-semibold">
                                    Elért kör: {match.roundsReached || 0}. kör
                                  </span>
                                )}
                                {currentData.type === 'coop_missions' && (
                                  <span
                                    className={`font-semibold ${
                                      match.missionCompleted !== false
                                        ? 'text-emerald-300'
                                        : 'text-red-300'
                                    }`}
                                  >
                                    {match.missionNumber || 1}. küldetés —{' '}
                                    {match.missionCompleted !== false
                                      ? 'Teljesített'
                                      : 'Elbukott'}
                                  </span>
                                )}
                                {currentData.type === 'role' && (
                                  <div className="flex flex-wrap gap-1.5 justify-end">
                                    {match.roleEntries
                                      ? Object.entries(match.roleEntries).map(
                                          ([m, entry]) => (
                                            <span
                                              key={m}
                                              className={`px-2 py-0.5 rounded-md ${
                                                entry.won
                                                  ? 'bg-emerald-500/20 text-emerald-300 font-semibold'
                                                  : 'bg-slate-900 text-slate-400'
                                              }`}
                                            >
                                              {m} ({entry.role}
                                              {entry.won ? ' ✓' : ''})
                                            </span>
                                          )
                                        )
                                      : Object.entries(match.winners || {}).map(
                                          ([m, r]) => (
                                            <span
                                              key={m}
                                              className="text-violet-300 font-semibold"
                                            >
                                              {m} ({r})
                                            </span>
                                          )
                                        )}
                                  </div>
                                )}
                              </>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// PIPÁLÓS TULAJDONOSVÁLASZTÓ KOMPONENS
// ============================================================================
function OwnerPicker({ selectedOwners = [], availableOwners = [], onChange }) {
  const [customInput, setCustomInput] = useState('');

  const allOptions = useMemo(() => {
    const set = new Set([
      ...DEFAULT_OWNER_NAMES,
      ...availableOwners,
      ...selectedOwners,
    ]);
    const extra = Array.from(set)
      .filter((n) => !DEFAULT_OWNER_NAMES.includes(n))
      .sort((a, b) => a.localeCompare(b, 'hu', { sensitivity: 'base' }));
    return [...DEFAULT_OWNER_NAMES, ...extra];
  }, [availableOwners, selectedOwners]);

  const toggleOwner = (person) => {
    const exists = selectedOwners.includes(person);
    const next = exists
      ? selectedOwners.filter((o) => o !== person)
      : [...selectedOwners, person];
    onChange(next);
  };

  const handleAddCustom = () => {
    const cleaned = normalizeOwnerName(customInput);
    if (!cleaned) return;
    if (!selectedOwners.includes(cleaned)) {
      onChange([...selectedOwners, cleaned]);
    }
    setCustomInput('');
  };

  const previewLabel = formatOwnersLabel(selectedOwners);

  return (
    <div className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <label className="block text-xs font-semibold text-slate-400 uppercase">
          Tulajdonos(ok)
        </label>
        <span className="text-[11px] text-amber-300/90 font-medium truncate">
          {previewLabel || 'Nincs kiválasztva'}
        </span>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
        {allOptions.map((person) => {
          const checked = selectedOwners.includes(person);
          return (
            <button
              key={person}
              type="button"
              onClick={() => toggleOwner(person)}
              className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-xs font-semibold transition-all cursor-pointer ${
                checked
                  ? 'bg-amber-500/15 border-amber-500 text-amber-200'
                  : 'bg-slate-900/80 border-slate-800 text-slate-400 hover:border-slate-700 hover:text-slate-200'
              }`}
            >
              <span
                className={`w-4 h-4 rounded flex items-center justify-center border shrink-0 transition-colors ${
                  checked
                    ? 'bg-amber-500 border-amber-400 text-slate-950'
                    : 'bg-slate-950 border-slate-700'
                }`}
              >
                {checked && <Check className="w-3 h-3 stroke-[3]" />}
              </span>
              <span className="truncate">{person}</span>
            </button>
          );
        })}
      </div>

      <div className="flex gap-2">
        <input
          type="text"
          value={customInput}
          onChange={(e) => setCustomInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              handleAddCustom();
            }
          }}
          placeholder="Más tulajdonos hozzáadása (pl. Klub, Peti)..."
          className="flex-1 px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-800 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-500"
        />
        <button
          type="button"
          onClick={handleAddCustom}
          className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 cursor-pointer shrink-0"
        >
          + Hozzáad
        </button>
      </div>
    </div>
  );
}

// ============================================================================
// ÚJ JÁTÉK HOZZÁADÁSA MODAL (JÁTÉKOSSZÁM + TÍPUSFÜGGŐ BEÁLLÍTÁSOK)
// ============================================================================
function NewGameModal({ existingOwners = [], onClose, onCreate }) {
  const [name, setName] = useState('');
  const [selectedOwners, setSelectedOwners] = useState([]);
  const [type, setType] = useState('competitive');
  const [minPlayers, setMinPlayers] = useState(2);
  const [maxPlayers, setMaxPlayers] = useState(6);
  const [coverUrl, setCoverUrl] = useState('');
  const [scoreColumns, setScoreColumns] = useState([]);
  const [outcomes, setOutcomes] = useState(['Győzelem', 'Vereség']);
  const [roles, setRoles] = useState([
    'Sheriff',
    'Deputy',
    'Bandita',
    'Renegát',
  ]);
  const [newItemText, setNewItemText] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleFileUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressImageFile(file);
      setCoverUrl(dataUrl);
    } catch (err) {
      console.error('Képfeldolgozási hiba:', err);
    }
  };

  const handleAddItem = () => {
    const val = newItemText.trim();
    if (!val) return;
    if (
      type === 'competitive' &&
      scoreColumns.length < 3 &&
      !scoreColumns.includes(val)
    ) {
      setScoreColumns([...scoreColumns, val]);
    } else if (type === 'cooperative' && !outcomes.includes(val)) {
      setOutcomes([...outcomes, val]);
    } else if (type === 'role' && !roles.includes(val)) {
      setRoles([...roles, val]);
    }
    setNewItemText('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSubmitting(true);

    const id = `${slugifyGameId(name)}-${Date.now().toString(36).slice(-4)}`;
    const base = {
      id,
      name: name.trim(),
      owners: selectedOwners,
      owner: formatOwnersLabel(selectedOwners),
      type,
      minPlayers: Math.max(1, Number(minPlayers) || 2),
      maxPlayers: Math.max(Number(minPlayers) || 2, Number(maxPlayers) || 6),
      plays: 0,
      coverTheme: 'default',
      coverUrl: coverUrl.trim(),
    };

    let fullGame;
    if (type === 'competitive') {
      fullGame = {
        ...base,
        scoreColumns,
        stats: createEmptyCompetitiveStats(base.maxPlayers),
      };
    } else if (type === 'winloss') {
      const { stats, playerPlays } = createEmptyWinLossStats();
      fullGame = {
        ...base,
        stats,
        playerPlays,
      };
    } else if (type === 'cooperative') {
      const cleanOutcomes =
        outcomes.length > 0 ? outcomes : ['Győzelem', 'Vereség'];
      const { stats, playerPlays } = createEmptyCoopStats(cleanOutcomes);
      fullGame = {
        ...base,
        outcomes: cleanOutcomes,
        stats,
        playerPlays,
      };
    } else if (type === 'coop_rounds') {
      const { stats, playerPlays } = createEmptyCoopRoundsStats();
      fullGame = {
        ...base,
        bestRound: 0,
        totalRounds: 0,
        stats,
        playerPlays,
      };
    } else if (type === 'coop_missions') {
      const { stats, playerPlays } = createEmptyCoopMissionsStats();
      fullGame = {
        ...base,
        completedMissions: 0,
        failedMissions: 0,
        maxMission: 0,
        stats,
        playerPlays,
      };
    } else {
      const cleanRoles = roles.length > 0 ? roles : ['Sheriff', 'Bandita'];
      const { stats, rolePlays, playerPlays } =
        createEmptyRoleStats(cleanRoles);
      fullGame = {
        ...base,
        roles: cleanRoles,
        stats,
        rolePlays,
        playerPlays,
      };
    }

    await onCreate(fullGame);
    setSubmitting(false);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-sm overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-xl max-h-[92vh] overflow-y-auto p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-5">
          <h2 className="text-xl font-extrabold text-white flex items-center gap-2">
            <Plus className="w-5 h-5 text-amber-400" />
            Új társasjáték felvétele
          </h2>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-400 uppercase mb-1.5">
              Játék neve *
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="pl. Catan, Cascadia..."
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-amber-500"
            />
          </div>

          <OwnerPicker
            selectedOwners={selectedOwners}
            availableOwners={existingOwners}
            onChange={setSelectedOwners}
          />

          {/* Játékosszám */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-400 uppercase mb-1.5">
                Min. fő
              </label>
              <input
                type="number"
                min="1"
                max="20"
                value={minPlayers}
                onChange={(e) => {
                  const v = Math.max(1, Number(e.target.value) || 1);
                  setMinPlayers(v);
                  if (maxPlayers < v) setMaxPlayers(v);
                }}
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-amber-500"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-400 uppercase mb-1.5">
                Max. fő
              </label>
              <input
                type="number"
                min={minPlayers}
                max="20"
                value={maxPlayers}
                onChange={(e) =>
                  setMaxPlayers(
                    Math.max(
                      minPlayers,
                      Math.min(20, Number(e.target.value) || 2)
                    )
                  )
                }
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-amber-500"
              />
            </div>
          </div>

          {/* Játék típusa */}
          <div className="space-y-2.5">
            <label className="block text-xs font-semibold text-slate-400 uppercase">
              Játék típusa
            </label>
            {/* 3 fő kategória */}
            <div className="grid grid-cols-3 gap-2">
              {[
                {
                  id: 'competitive_group',
                  label: 'Kompetitív',
                  icon: Swords,
                  active: isCompetitiveType(type),
                  onClick: () => {
                    if (!isCompetitiveType(type)) setType('competitive');
                  },
                },
                {
                  id: 'cooperative_group',
                  label: 'Kooperatív',
                  icon: Handshake,
                  active: isCooperativeType(type),
                  onClick: () => {
                    if (!isCooperativeType(type)) setType('cooperative');
                  },
                },
                {
                  id: 'role_group',
                  label: 'Szerepalapú',
                  icon: Shield,
                  active: type === 'role',
                  onClick: () => setType('role'),
                },
              ].map((opt) => {
                const Icon = opt.icon;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={opt.onClick}
                    className={`flex flex-col items-center justify-center gap-1.5 p-3 rounded-xl border text-xs font-semibold transition-all cursor-pointer ${
                      opt.active
                        ? 'bg-amber-500/15 border-amber-500 text-amber-300'
                        : 'bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Kompetitív altípus választó */}
            {isCompetitiveType(type) && (
              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setType('competitive')}
                  className={`px-3 py-2 rounded-xl border text-xs font-semibold transition-all cursor-pointer ${
                    type === 'competitive'
                      ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                      : 'bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700'
                  }`}
                >
                  Helyezések (1–6. hely)
                </button>
                <button
                  type="button"
                  onClick={() => setType('winloss')}
                  className={`px-3 py-2 rounded-xl border text-xs font-semibold transition-all cursor-pointer ${
                    type === 'winloss'
                      ? 'bg-sky-500/20 border-sky-400 text-sky-200'
                      : 'bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700'
                  }`}
                >
                  Nyer / Veszt
                </button>
              </div>
            )}

            {/* Kooperatív altípus választó */}
            {isCooperativeType(type) && (
              <div className="grid grid-cols-3 gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setType('cooperative')}
                  className={`px-2.5 py-2 rounded-xl border text-xs font-semibold transition-all cursor-pointer ${
                    type === 'cooperative'
                      ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                      : 'bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700'
                  }`}
                >
                  Végkimenetel
                </button>
                <button
                  type="button"
                  onClick={() => setType('coop_rounds')}
                  className={`px-2.5 py-2 rounded-xl border text-xs font-semibold transition-all cursor-pointer ${
                    type === 'coop_rounds'
                      ? 'bg-teal-500/20 border-teal-400 text-teal-200'
                      : 'bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700'
                  }`}
                >
                  Körök
                </button>
                <button
                  type="button"
                  onClick={() => setType('coop_missions')}
                  className={`px-2.5 py-2 rounded-xl border text-xs font-semibold transition-all cursor-pointer ${
                    type === 'coop_missions'
                      ? 'bg-lime-500/20 border-lime-400 text-lime-200'
                      : 'bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700'
                  }`}
                >
                  Küldetések
                </button>
              </div>
            )}
          </div>

          {/* Típusfüggő beállítások */}
          {type === 'competitive' && (
            <div className="space-y-3">
              <div className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800 text-xs text-slate-300 space-y-1">
                <p>
                  A statisztikában automatikusan{' '}
                  <strong className="text-white">
                    1. – {getPlacementCount(maxPlayers)}. helyezés
                  </strong>{' '}
                  fog szerepelni.
                </p>
                {maxPlayers > 6 && (
                  <p className="text-slate-400">
                    (A 6 klubtag miatt legfeljebb 6 helyezést listázunk, de a
                    kártyán a {minPlayers}–{maxPlayers} fős játékosszám jelenik
                    meg.)
                  </p>
                )}
              </div>

              <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="block text-xs font-semibold text-slate-300 uppercase">
                    Alapértelmezett táblázat sorok (opcionális, max. 3)
                  </label>
                  <span className="text-[11px] text-slate-500">
                    {scoreColumns.length} / 3
                  </span>
                </div>
                {scoreColumns.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {scoreColumns.map((col) => (
                      <span
                        key={col}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-500/15 border border-amber-500/30 text-xs font-semibold text-amber-200"
                      >
                        {col}
                        <button
                          type="button"
                          onClick={() =>
                            setScoreColumns(
                              scoreColumns.filter((c) => c !== col)
                            )
                          }
                          className="text-amber-300/70 hover:text-red-400 cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
                {scoreColumns.length < 3 && (
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={newItemText}
                      onChange={(e) => setNewItemText(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddItem();
                        }
                      }}
                      placeholder="pl. Gy.p., Karakter, Arany..."
                      className="flex-1 px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-amber-500"
                    />
                    <button
                      type="button"
                      onClick={handleAddItem}
                      className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white cursor-pointer"
                    >
                      + Sor
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}

          {type === 'winloss' && (
            <div className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800 text-xs text-slate-300">
              A statisztikában mindenkinél a{' '}
              <strong className="text-white">Győzelem</strong> és{' '}
              <strong className="text-white">Vereség</strong> darabszáma
              szerepel, a pontszám pedig{' '}
              <strong className="text-sky-300">
                (győzelmek × 3) / játszmák
              </strong>
              .
            </div>
          )}

          {type === 'coop_rounds' && (
            <div className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800 text-xs text-slate-300">
              Parti rögzítésekor megadható, hogy{' '}
              <strong className="text-teal-300">
                hányadik körig / milyen messze jutottatok
              </strong>{' '}
              (pl. TOP 10, Csak egy). A statisztika számolja a rekordot, az
              átlagot és az összes kört.
            </div>
          )}

          {type === 'coop_missions' && (
            <div className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800 text-xs text-slate-300">
              Parti rögzítésekor megadható a{' '}
              <strong className="text-lime-300">küldetés sorszáma</strong>, és
              hogy <strong className="text-emerald-300">teljesítettétek</strong>{' '}
              vagy <strong className="text-red-300">elbuktátok</strong> (pl. The
              Crew, Gépregény, Időhurok).
            </div>
          )}

          {(type === 'cooperative' || type === 'role') && (
            <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800 space-y-3">
              <label className="block text-xs font-semibold text-slate-300 uppercase">
                {type === 'cooperative' ? 'Végkimenetelek' : 'Szerepek'}
              </label>
              <div className="flex flex-wrap gap-2">
                {(type === 'cooperative' ? outcomes : roles).map((item) => (
                  <span
                    key={item}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-800 border border-slate-700 text-xs text-slate-200"
                  >
                    {item}
                    <button
                      type="button"
                      onClick={() => {
                        if (type === 'cooperative' && outcomes.length > 1) {
                          setOutcomes(outcomes.filter((o) => o !== item));
                        } else if (type === 'role' && roles.length > 1) {
                          setRoles(roles.filter((r) => r !== item));
                        }
                      }}
                      className="text-slate-400 hover:text-red-400 cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newItemText}
                  onChange={(e) => setNewItemText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddItem();
                    }
                  }}
                  placeholder={
                    type === 'cooperative'
                      ? 'pl. Vízhiány, Homok, Vihar...'
                      : 'pl. Sheriff, Bandita, Renegát...'
                  }
                  className="flex-1 px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-amber-500"
                />
                <button
                  type="button"
                  onClick={handleAddItem}
                  className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white cursor-pointer"
                >
                  + Hozzáad
                </button>
              </div>
            </div>
          )}

          {/* Opcionális borítókép */}
          <div className="space-y-2">
            <label className="block text-xs font-semibold text-slate-400 uppercase">
              Borítókép (opcionális)
            </label>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="url"
                value={coverUrl}
                onChange={(e) => setCoverUrl(e.target.value)}
                placeholder="Kép URL beillesztése..."
                className="flex-1 px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-amber-500"
              />
              <label className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 cursor-pointer shrink-0">
                <Upload className="w-3.5 h-3.5" />
                Feltöltés
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleFileUpload}
                  className="hidden"
                />
              </label>
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-sm font-medium text-slate-200 cursor-pointer"
            >
              Mégse
            </button>
            <button
              type="submit"
              disabled={submitting || !name.trim()}
              className="px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-sm font-bold disabled:opacity-50 cursor-pointer"
            >
              {submitting ? 'Mentés...' : 'Hozzáadás a polchoz'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ============================================================================
// IDŐVONAL FÜL KOMPONENS
// ============================================================================
function TimelineView({
  sessions,
  allSessionsCount,
  bonusSessionsCount = 0,
  games,
  searchQuery,
  onSearchChange,
  sortOrder,
  onSortChange,
  onAddSession,
  onEditSession,
  onDeleteSession,
  onAddMatch,
  onEditMatch,
  onDeleteMatch,
  onOpenGame,
}) {
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);

  const gameMap = useMemo(() => {
    const m = new Map();
    games.forEach((g) => m.set(g.id, g));
    return m;
  }, [games]);

  const timelineStats = useMemo(() => {
    const totalMatches = sessions.reduce(
      (sum, s) => sum + (s.matches?.length || 0),
      0
    );
    const uniqueGameIds = new Set();
    const attendance = {};
    CLUB_MEMBERS.forEach((m) => (attendance[m] = 0));

    sessions.forEach((s) => {
      (s.attendees || []).forEach((m) => {
        if (attendance[m] !== undefined) attendance[m] += 1;
      });
      (s.matches || []).forEach((match) => {
        if (match.gameId) uniqueGameIds.add(match.gameId);
      });
    });

    const topMember = Object.entries(attendance).sort((a, b) => b[1] - a[1])[0];
    const regularCount = sessions.filter((s) => !s.isBonus).length;
    const bonusCount = sessions.filter((s) => s.isBonus).length;
    let mismatchCount = 0;
    sessions.forEach((s) => {
      (s.matches || []).forEach((m) => {
        const g = gameMap.get(m.gameId);
        if (g && getMatchMismatchError(m, g)) mismatchCount += 1;
      });
    });
    return {
      totalMatches,
      uniqueGames: uniqueGameIds.size,
      topMember: topMember && topMember[1] > 0 ? topMember : null,
      regularCount,
      bonusCount,
      mismatchCount,
    };
  }, [sessions, gameMap]);

  return (
    <div className="space-y-6">
      {/* HIBÁS PARTIK FIGYELMEZTETÉS (CSAK AKKOR LÁTHATÓ, HA VAN HIBA!) */}
      {timelineStats.mismatchCount > 0 && (
        <div className="flex items-start gap-3 px-4 py-3.5 rounded-2xl bg-red-500/10 border border-red-500/40 text-xs sm:text-sm text-red-200">
          <AlertCircle className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
          <p>
            <strong className="text-red-300">
              {timelineStats.mismatchCount} hibás parti szerkesztésre szorul!
            </strong>{' '}
            Egy vagy több játék típusa megváltozott a Polcon a rögzítés óta.
            Kattints a pirossal jelölt partiknál a{' '}
            <strong className="text-white">Javítás</strong> gombra, hogy újra
            helyesen beleszámítsanak a statisztikákba.
          </p>
        </div>
      )}

      {/* Mintaadat tájékoztató banner */}
      <div className="flex items-start gap-3 px-4 py-3 rounded-2xl bg-slate-900/80 border border-slate-800 text-xs sm:text-sm text-slate-300">
        <Info className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
        <p>
          Az <strong className="text-white">Idővonal</strong> jelenleg{' '}
          <strong className="text-amber-300">
            {allSessionsCount} alkalmat
          </strong>
          {bonusSessionsCount > 0 && (
            <>
              {' '}
              és{' '}
              <strong className="text-fuchsia-300">
                {bonusSessionsCount} bónusz alkalmat
              </strong>
            </>
          )}{' '}
          tartalmaz. Minden itt rögzített, módosított vagy törölt parti azonnal
          frissíti a <strong className="text-white">Polc</strong> statisztikáit
          és ranglistáit.
        </p>
      </div>

      {/* Összesítő kártyák */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="p-4 rounded-2xl bg-slate-900/70 border border-slate-800/90">
          <p className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">
            Alkalmak száma
          </p>
          <div className="flex items-baseline gap-2 mt-1">
            <p className="text-2xl font-black text-white">
              {timelineStats.regularCount}
            </p>
            {timelineStats.bonusCount > 0 && (
              <span className="text-xs font-bold text-fuchsia-300">
                +{timelineStats.bonusCount} bónusz
              </span>
            )}
          </div>
        </div>
        <div className="p-4 rounded-2xl bg-slate-900/70 border border-slate-800/90">
          <p className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">
            Lejátszott partik
          </p>
          <p className="text-2xl font-black text-amber-400 mt-1">
            {timelineStats.totalMatches}
          </p>
        </div>
        <div className="p-4 rounded-2xl bg-slate-900/70 border border-slate-800/90">
          <p className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">
            Kipróbált játékok
          </p>
          <p className="text-2xl font-black text-emerald-400 mt-1">
            {timelineStats.uniqueGames}
          </p>
        </div>
        <div className="p-4 rounded-2xl bg-slate-900/70 border border-slate-800/90">
          <p className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">
            Legtöbb részvétel
          </p>
          <p className="text-xl font-black text-white mt-1 truncate">
            {timelineStats.topMember
              ? `${timelineStats.topMember[0]} (${timelineStats.topMember[1]})`
              : '–'}
          </p>
        </div>
      </div>

      {/* Kereső és rendező sáv */}
      <section className="p-4 rounded-2xl bg-slate-900/60 border border-slate-800/80 flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Keresés játék, tag, helyszín vagy dátum szerint..."
            className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-950/80 border border-slate-800 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-amber-500/60"
          />
        </div>

        <div className="flex items-center gap-2.5">
          <div className="flex items-center gap-1.5 bg-slate-950/80 border border-slate-800 rounded-xl px-3 py-2">
            <ArrowUpDown className="w-3.5 h-3.5 text-amber-400" />
            <select
              value={sortOrder}
              onChange={(e) => onSortChange(e.target.value)}
              className="bg-transparent text-sm text-slate-200 focus:outline-none cursor-pointer"
            >
              <option value="asc" className="bg-slate-900">
                1. alkalomtól előre
              </option>
              <option value="desc" className="bg-slate-900">
                Legújabb elöl
              </option>
            </select>
          </div>

          <button
            type="button"
            onClick={onAddSession}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs sm:text-sm font-bold cursor-pointer shrink-0"
          >
            <Plus className="w-4 h-4" />
            Új alkalom
          </button>
        </div>
      </section>

      {/* FÜGGŐLEGES IDŐVONAL */}
      {sessions.length === 0 ? (
        <div className="text-center py-20 bg-slate-900/40 border border-slate-800/60 rounded-2xl">
          <Calendar className="w-12 h-12 text-slate-600 mx-auto mb-3" />
          <h3 className="text-lg font-semibold text-slate-300">
            Nincs megjeleníthető alkalom
          </h3>
          <p className="text-sm text-slate-500 mt-1">
            Módosítsd a keresést, vagy rögzíts egy új társasjátékos alkalmat!
          </p>
        </div>
      ) : (
        <div className="relative pl-6 sm:pl-10 space-y-6">
          {/* Függőleges vonal */}
          <div className="absolute left-3 sm:left-5 top-3 bottom-3 w-0.5 bg-gradient-to-b from-amber-500/60 via-slate-800 to-slate-800/20" />

          {sessions.map((session) => (
            <article key={session.id} className="relative">
              {/* Sorszám vagy Bónusz jelvény a vonalon */}
              <div
                className={`absolute -left-6 sm:-left-10 top-5 w-6 h-6 sm:w-10 sm:h-10 rounded-full bg-slate-950 border-2 flex items-center justify-center text-[11px] sm:text-sm font-black shadow-lg ${
                  session.isBonus
                    ? 'border-fuchsia-500 text-fuchsia-300 shadow-fuchsia-500/15'
                    : 'border-amber-500 text-amber-400 shadow-amber-500/10'
                }`}
                title={formatSessionLabel(session)}
              >
                {session.isBonus ? (
                  <Sparkles className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                ) : (
                  session.number
                )}
              </div>

              <div
                className={`bg-slate-900/80 border rounded-2xl overflow-hidden shadow-lg ${
                  session.isBonus
                    ? 'border-fuchsia-500/35'
                    : 'border-slate-800/90'
                }`}
              >
                {/* Alkalom fejléc */}
                <div className="p-4 sm:p-5 border-b border-slate-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-900">
                  <div>
                    <div className="flex flex-wrap items-center gap-2.5">
                      <h2 className="text-lg font-extrabold text-white">
                        {formatSessionLabel(session)}
                      </h2>
                      {session.isBonus && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-fuchsia-300 bg-fuchsia-500/15 border border-fuchsia-500/30 px-2 py-0.5 rounded-lg">
                          <Sparkles className="w-3 h-3" />
                          Bónusz
                        </span>
                      )}
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-300 bg-amber-500/10 border border-amber-500/25 px-2.5 py-0.5 rounded-lg">
                        <Calendar className="w-3 h-3" />
                        {formatDateHu(session.date)}
                      </span>
                      {session.location && (
                        <span className="inline-flex items-center gap-1 text-xs text-slate-300 bg-slate-800/80 px-2.5 py-0.5 rounded-lg">
                          <MapPin className="w-3 h-3 text-slate-400" />
                          {session.location}
                        </span>
                      )}
                    </div>

                    {session.notes && (
                      <p className="text-xs text-slate-400 mt-1.5">
                        {session.notes}
                      </p>
                    )}

                    {/* Résztvevők */}
                    <div className="flex flex-wrap items-center gap-1.5 mt-2.5">
                      <span className="text-[11px] text-slate-500 mr-1">
                        Jelen volt:
                      </span>
                      {(session.attendees || []).map((member) => (
                        <span
                          key={member}
                          className="px-2 py-0.5 rounded-md bg-slate-950 border border-slate-800 text-[11px] font-semibold text-slate-300"
                        >
                          {member}
                        </span>
                      ))}
                    </div>
                  </div>

                  {/* Alkalom műveletek */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onAddMatch(session)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500 text-amber-300 hover:text-slate-950 border border-amber-500/30 text-xs font-bold transition-all cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Parti hozzáadása
                    </button>
                    <button
                      type="button"
                      onClick={() => onEditSession(session)}
                      title="Alkalom szerkesztése"
                      className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    {confirmDeleteId === session.id ? (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmDeleteId(null);
                            onDeleteSession(session);
                          }}
                          className="px-2.5 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-bold cursor-pointer"
                        >
                          Törlés
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2 py-1.5 rounded-lg bg-slate-800 text-slate-300 text-xs cursor-pointer"
                        >
                          Mégse
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(session.id)}
                        title="Alkalom törlése"
                        className="p-2 rounded-xl bg-slate-800 hover:bg-red-500/20 text-slate-400 hover:text-red-400 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Partik listája az alkalmon belül */}
                <div className="p-4 sm:p-5 space-y-2.5 bg-slate-950/35">
                  {!session.matches || session.matches.length === 0 ? (
                    <p className="text-xs text-slate-500 italic py-2">
                      Még nincs rögzített parti ehhez az alkalomhoz.
                    </p>
                  ) : (
                    session.matches.map((match, idx) => {
                      const gameObj = gameMap.get(match.gameId);
                      const mismatch = getMatchMismatchError(match, gameObj);
                      const typeInfo =
                        TYPE_META[gameObj?.type || 'competitive'];
                      const TypeIcon = typeInfo.icon;

                      const sortedPlacements =
                        !mismatch &&
                        (gameObj?.type === 'competitive' ||
                          (!gameObj && match.placements))
                          ? Object.entries(match.placements || {}).sort(
                              (a, b) => a[1] - b[1]
                            )
                          : [];

                      return (
                        <div
                          key={match.id}
                          className={`group flex flex-col md:flex-row md:items-center justify-between gap-3 p-3.5 rounded-xl border transition-colors ${
                            mismatch
                              ? 'bg-red-950/25 border-red-500/50 hover:border-red-400/70'
                              : 'bg-slate-900/90 border-slate-800/80 hover:border-slate-700'
                          }`}
                        >
                          <div className="space-y-1.5 flex-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-[11px] font-bold text-slate-500">
                                #{idx + 1}
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  gameObj && onOpenGame(gameObj.id)
                                }
                                className="text-sm font-bold text-white hover:text-amber-300 transition-colors text-left cursor-pointer"
                              >
                                {gameObj?.name || match.gameName}
                              </button>
                              <span
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold border ${typeInfo.badgeClass}`}
                              >
                                <TypeIcon className="w-2.5 h-2.5" />
                                {typeInfo.label}
                              </span>
                              {mismatch && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-red-500/20 text-red-300 border border-red-500/40">
                                  <AlertCircle className="w-3 h-3" />
                                  Hibás – szerkeszteni kell
                                </span>
                              )}
                            </div>

                            {mismatch ? (
                              <p className="text-xs text-red-200/90 leading-relaxed">
                                {mismatch.message}
                              </p>
                            ) : (
                              <>
                                {/* Eredmény megjelenítése típus szerint */}
                                {sortedPlacements.length > 0 &&
                                  (Array.isArray(match.scoreColumns) &&
                                  match.scoreColumns.length > 0 ? (
                                    <div className="mt-2 overflow-x-auto rounded-xl border border-slate-800/90 bg-slate-950/75 w-full">
                                      <table className="w-full text-xs text-left">
                                        <thead className="bg-slate-900/90 border-b border-slate-800">
                                          <tr>
                                            <th className="px-3 py-1.5 font-semibold text-[10px] uppercase tracking-wider text-slate-400 whitespace-nowrap w-28">
                                              Mező
                                            </th>
                                            {sortedPlacements.map(
                                              ([member, place]) => {
                                                const isWinner =
                                                  Number(place) === 1;
                                                return (
                                                  <th
                                                    key={member}
                                                    className={`px-3 py-1.5 text-center font-bold whitespace-nowrap ${
                                                      isWinner
                                                        ? 'bg-amber-500/10 text-amber-300'
                                                        : 'text-slate-200'
                                                    }`}
                                                  >
                                                    <span className="inline-flex items-center justify-center gap-1">
                                                      {isWinner && (
                                                        <Crown className="w-3 h-3 text-amber-400 shrink-0" />
                                                      )}
                                                      <span>
                                                        {place}. {member}
                                                      </span>
                                                    </span>
                                                  </th>
                                                );
                                              }
                                            )}
                                          </tr>
                                        </thead>
                                        <tbody className="divide-y divide-slate-800/60">
                                          {match.scoreColumns.map(
                                            (rowName, rIdx) => (
                                              <tr
                                                key={rIdx}
                                                className="hover:bg-slate-900/40"
                                              >
                                                <td className="px-3 py-1.5 font-semibold text-amber-300/90 whitespace-nowrap bg-slate-900/40">
                                                  {rowName}
                                                </td>
                                                {sortedPlacements.map(
                                                  ([member, place]) => {
                                                    const isWinner =
                                                      Number(place) === 1;
                                                    const val =
                                                      match.scores?.[member]?.[
                                                        `c${rIdx}`
                                                      ];
                                                    const hasVal =
                                                      val !== undefined &&
                                                      val !== null &&
                                                      String(val).trim() !== '';
                                                    return (
                                                      <td
                                                        key={member}
                                                        className={`px-3 py-1.5 text-center whitespace-nowrap ${
                                                          isWinner
                                                            ? 'bg-amber-500/5'
                                                            : ''
                                                        } ${
                                                          hasVal
                                                            ? isWinner
                                                              ? 'text-amber-200 font-semibold'
                                                              : 'text-slate-100 font-medium'
                                                            : 'text-slate-600'
                                                        }`}
                                                      >
                                                        {hasVal ? val : '–'}
                                                      </td>
                                                    );
                                                  }
                                                )}
                                              </tr>
                                            )
                                          )}
                                        </tbody>
                                      </table>
                                    </div>
                                  ) : (
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      {sortedPlacements.map(
                                        ([member, place]) => (
                                          <span
                                            key={member}
                                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-semibold ${
                                              Number(place) === 1
                                                ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                                                : 'bg-slate-950/80 text-slate-300 border border-slate-800'
                                            }`}
                                          >
                                            {Number(place) === 1 && (
                                              <Crown className="w-3 h-3 text-amber-400" />
                                            )}
                                            <span>
                                              {place}. {member}
                                            </span>
                                          </span>
                                        )
                                      )}
                                    </div>
                                  ))}

                                {gameObj?.type === 'winloss' && (
                                  <div className="flex flex-wrap items-center gap-1.5 text-xs">
                                    {match.results ? (
                                      Object.entries(match.results)
                                        .sort(
                                          (a, b) =>
                                            (a[1] === 'win' ? -1 : 1) -
                                            (b[1] === 'win' ? -1 : 1)
                                        )
                                        .map(([member, res]) => (
                                          <span
                                            key={member}
                                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-semibold ${
                                              res === 'win'
                                                ? 'bg-sky-500/20 text-sky-300 border border-sky-500/30'
                                                : 'bg-slate-950/80 text-slate-400 border border-slate-800'
                                            }`}
                                          >
                                            {res === 'win' && (
                                              <Trophy className="w-3 h-3 text-sky-400" />
                                            )}
                                            <span>{member}</span>
                                          </span>
                                        ))
                                    ) : (
                                      <span className="text-slate-500">
                                        Nincs rögzített eredmény
                                      </span>
                                    )}
                                  </div>
                                )}

                                {gameObj?.type === 'cooperative' && (
                                  <div className="flex flex-wrap items-center gap-2 text-xs">
                                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 font-semibold">
                                      <Handshake className="w-3 h-3" />
                                      {match.outcome || 'Nincs megadva'}
                                    </span>
                                    <span className="text-slate-400">
                                      Résztvevők:{' '}
                                      {(match.players || []).join(', ')}
                                    </span>
                                  </div>
                                )}

                                {gameObj?.type === 'coop_rounds' && (
                                  <div className="flex flex-wrap items-center gap-2 text-xs">
                                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-teal-500/15 text-teal-300 border border-teal-500/30 font-semibold">
                                      <Handshake className="w-3 h-3" />
                                      {match.roundsReached || 0}. körig
                                      jutottunk
                                    </span>
                                    <span className="text-slate-400">
                                      Résztvevők:{' '}
                                      {(match.players || []).join(', ')}
                                    </span>
                                  </div>
                                )}

                                {gameObj?.type === 'coop_missions' && (
                                  <div className="flex flex-wrap items-center gap-2 text-xs">
                                    <span
                                      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md border font-semibold ${
                                        match.missionCompleted !== false
                                          ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                                          : 'bg-red-500/15 text-red-300 border-red-500/30'
                                      }`}
                                    >
                                      <Handshake className="w-3 h-3" />
                                      {match.missionNumber || 1}. küldetés —{' '}
                                      {match.missionCompleted !== false
                                        ? 'Teljesített'
                                        : 'Elbukott'}
                                    </span>
                                    <span className="text-slate-400">
                                      Résztvevők:{' '}
                                      {(match.players || []).join(', ')}
                                    </span>
                                  </div>
                                )}

                                {gameObj?.type === 'role' && (
                                  <div className="flex flex-wrap items-center gap-1.5 text-xs">
                                    {match.roleEntries ? (
                                      Object.entries(match.roleEntries)
                                        .sort(
                                          (a, b) =>
                                            (b[1].won ? 1 : 0) -
                                            (a[1].won ? 1 : 0)
                                        )
                                        .map(([member, entry]) => (
                                          <span
                                            key={member}
                                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-semibold ${
                                              entry.won
                                                ? 'bg-violet-500/20 text-violet-200 border border-violet-500/40'
                                                : 'bg-slate-950/80 text-slate-400 border border-slate-800'
                                            }`}
                                          >
                                            {entry.won && (
                                              <Crown className="w-3 h-3 text-amber-400" />
                                            )}
                                            <span>
                                              {member} · {entry.role}
                                            </span>
                                          </span>
                                        ))
                                    ) : Object.keys(match.winners || {})
                                        .length > 0 ? (
                                      Object.entries(match.winners || {}).map(
                                        ([member, role]) => (
                                          <span
                                            key={member}
                                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-violet-500/15 text-violet-300 border border-violet-500/30 font-semibold"
                                          >
                                            <Shield className="w-3 h-3" />
                                            {member} ({role})
                                          </span>
                                        )
                                      )
                                    ) : (
                                      <span className="text-slate-500">
                                        Nincs rögzített szerep
                                      </span>
                                    )}
                                  </div>
                                )}
                              </>
                            )}
                          </div>

                          {/* Parti szerkesztés / törlés gombok */}
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => onEditMatch(session, match)}
                              className={`px-2.5 py-1.5 rounded-lg text-xs cursor-pointer ${
                                mismatch
                                  ? 'bg-red-500 hover:bg-red-400 text-white font-bold shadow-sm'
                                  : 'bg-slate-800 hover:bg-slate-700 font-medium text-slate-300 hover:text-white'
                              }`}
                            >
                              {mismatch ? 'Javítás' : 'Szerkesztés'}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                onDeleteMatch(
                                  session,
                                  match.id,
                                  gameObj?.name || match.gameName
                                )
                              }
                              title="Parti törlése"
                              className="p-1.5 rounded-lg bg-slate-800 hover:bg-red-500/20 text-slate-400 hover:text-red-400 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

// ============================================================================
// HELYSZÍNVÁLASZTÓ KOMPONENS (VÁLASZTHATÓ + SZABADON ÍRHATÓ)
// ============================================================================
function LocationPicker({ value = '', availableLocations = [], onChange }) {
  const [customInput, setCustomInput] = useState('');

  const allOptions = useMemo(() => {
    const set = new Set([...DEFAULT_LOCATIONS, ...availableLocations]);
    const trimmedVal = String(value || '').trim();
    if (trimmedVal) set.add(trimmedVal);
    const extra = Array.from(set)
      .filter((l) => !DEFAULT_LOCATIONS.includes(l))
      .sort((a, b) => a.localeCompare(b, 'hu', { sensitivity: 'base' }));
    return [...DEFAULT_LOCATIONS, ...extra];
  }, [availableLocations, value]);

  const handleSelect = (loc) => {
    onChange(value === loc ? '' : loc);
  };

  const handleAddCustom = () => {
    const cleaned = customInput.trim();
    if (!cleaned) return;
    onChange(cleaned);
    setCustomInput('');
  };

  return (
    <div className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <label className="block text-xs font-semibold text-slate-400 uppercase">
          Helyszín (opcionális)
        </label>
        <span className="text-[11px] text-amber-300/90 font-medium truncate">
          {value || 'Nincs kiválasztva'}
        </span>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
        {allOptions.map((loc) => {
          const selected = value === loc;
          return (
            <button
              key={loc}
              type="button"
              onClick={() => handleSelect(loc)}
              className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-xs font-semibold transition-all cursor-pointer ${
                selected
                  ? 'bg-amber-500/15 border-amber-500 text-amber-200'
                  : 'bg-slate-900/80 border-slate-800 text-slate-400 hover:border-slate-700 hover:text-slate-200'
              }`}
            >
              <MapPin
                className={`w-3.5 h-3.5 shrink-0 ${
                  selected ? 'text-amber-400' : 'text-slate-500'
                }`}
              />
              <span className="truncate">{loc}</span>
            </button>
          );
        })}
      </div>

      <div className="flex gap-2">
        <input
          type="text"
          value={customInput}
          onChange={(e) => setCustomInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              handleAddCustom();
            }
          }}
          placeholder="Egyedi helyszín beírása (pl. Balaton, Kávézó)..."
          className="flex-1 px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-800 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-500"
        />
        <button
          type="button"
          onClick={handleAddCustom}
          className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 cursor-pointer shrink-0"
        >
          + Kiválaszt
        </button>
      </div>
    </div>
  );
}

// ============================================================================
// ALKALOM LÉTREHOZÁSA / SZERKESZTÉSE MODAL
// ============================================================================
function SessionModal({
  session,
  nextNumber,
  existingLocations = [],
  onClose,
  onSave,
}) {
  const isNew = !session;
  const [isBonus, setIsBonus] = useState(Boolean(session?.isBonus));
  const [number, setNumber] = useState(session?.number ?? nextNumber);
  const [date, setDate] = useState(
    session?.date || new Date().toISOString().slice(0, 10)
  );
  const [location, setLocation] = useState(session?.location || '');
  const [attendees, setAttendees] = useState(
    session?.attendees || [...CLUB_MEMBERS]
  );
  const [notes, setNotes] = useState(session?.notes || '');
  const [saving, setSaving] = useState(false);

  const toggleAttendee = (member) => {
    setAttendees((prev) =>
      prev.includes(member)
        ? prev.filter((m) => m !== member)
        : [...prev, member]
    );
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    const id =
      session?.id ||
      (isBonus
        ? `bonusz-${Date.now().toString(36)}`
        : `alkalom-${String(number).padStart(2, '0')}-${Date.now()
            .toString(36)
            .slice(-4)}`);

    await onSave(
      {
        id,
        isBonus,
        number: isBonus ? null : Math.max(1, Number(number) || 1),
        date,
        location: location.trim(),
        attendees,
        notes: notes.trim(),
        matches: session?.matches || [],
        seedVersion: session?.seedVersion || null,
      },
      isNew
    );
    setSaving(false);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-sm overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-lg max-h-[92vh] overflow-y-auto p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-5">
          <h2 className="text-xl font-extrabold text-white flex items-center gap-2">
            {isBonus ? (
              <Sparkles className="w-5 h-5 text-fuchsia-400" />
            ) : (
              <Calendar className="w-5 h-5 text-amber-400" />
            )}
            {isNew
              ? 'Új alkalom rögzítése'
              : `${formatSessionLabel(session)} szerkesztése`}
          </h2>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Normál vs Bónusz alkalom választó */}
          <div>
            <label className="block text-xs font-semibold text-slate-400 uppercase mb-1.5">
              Alkalom típusa
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setIsBonus(false)}
                className={`flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                  !isBonus
                    ? 'bg-amber-500/15 border-amber-500 text-amber-300'
                    : 'bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700'
                }`}
              >
                <Calendar className="w-3.5 h-3.5" />
                Normál alkalom
              </button>
              <button
                type="button"
                onClick={() => setIsBonus(true)}
                className={`flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                  isBonus
                    ? 'bg-fuchsia-500/15 border-fuchsia-500 text-fuchsia-300'
                    : 'bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                Bónusz alkalom
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            {!isBonus ? (
              <div>
                <label className="block text-xs font-semibold text-slate-400 uppercase mb-1.5">
                  Alkalom sorszáma
                </label>
                <input
                  type="number"
                  min="1"
                  required
                  value={number}
                  onChange={(e) => setNumber(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-amber-500"
                />
              </div>
            ) : (
              <div className="flex items-center px-3.5 py-2 rounded-xl bg-fuchsia-500/10 border border-fuchsia-500/25 text-[11px] text-fuchsia-200 leading-snug">
                Nem növeli a sorszámot — a következő normál alkalom a(z){' '}
                {nextNumber}. marad.
              </div>
            )}
            <div>
              <label className="block text-xs font-semibold text-slate-400 uppercase mb-1.5">
                Dátum
              </label>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-amber-500"
              />
            </div>
          </div>

          <LocationPicker
            value={location}
            availableLocations={existingLocations}
            onChange={setLocation}
          />

          <div>
            <label className="block text-xs font-semibold text-slate-400 uppercase mb-2">
              Résztvevők ({attendees.length} fő)
            </label>
            <div className="grid grid-cols-3 gap-2">
              {CLUB_MEMBERS.map((member) => {
                const active = attendees.includes(member);
                return (
                  <button
                    key={member}
                    type="button"
                    onClick={() => toggleAttendee(member)}
                    className={`px-3 py-2 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                      active
                        ? 'bg-amber-500/15 border-amber-500 text-amber-300'
                        : 'bg-slate-950 border-slate-800 text-slate-500 hover:border-slate-700'
                    }`}
                  >
                    {member}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-400 uppercase mb-1.5">
              Megjegyzés (opcionális)
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Rövid összefoglaló az estéről..."
              className="w-full px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-amber-500 resize-none"
            />
          </div>

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-sm font-medium text-slate-200 cursor-pointer"
            >
              Mégse
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-sm font-bold disabled:opacity-50 cursor-pointer"
            >
              {saving ? 'Mentés...' : isNew ? 'Alkalom létrehozása' : 'Mentés'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ============================================================================
// PARTI HOZZÁADÁSA / SZERKESZTÉSE MODAL (TÍPUSFÜGGŐ EREDMÉNYRÖGZÍTÉS)
// ============================================================================
function MatchModal({ session, match, games, onClose, onSave }) {
  const isNew = !match;
  const sortedGames = useMemo(
    () =>
      [...games].sort((a, b) =>
        a.name.localeCompare(b.name, 'hu', { sensitivity: 'base' })
      ),
    [games]
  );

  const [gameId, setGameId] = useState(
    match?.gameId || sortedGames[0]?.id || ''
  );
  const selectedGame = useMemo(
    () => sortedGames.find((g) => g.id === gameId) || null,
    [sortedGames, gameId]
  );

  // Kompetitív (helyezés): { [member]: 1..6 }
  const [placements, setPlacements] = useState(() => match?.placements || {});
  // Kompetitív egyedi pontszám-oszlopok (max 3) és értékek: { [member]: { c0, c1, c2 } }
  const [scoreColumns, setScoreColumns] = useState(() => {
    if (Array.isArray(match?.scoreColumns))
      return match.scoreColumns.slice(0, 3);
    if (isNew && Array.isArray(selectedGame?.scoreColumns)) {
      return selectedGame.scoreColumns.slice(0, 3);
    }
    return [];
  });
  const [scores, setScores] = useState(() => match?.scores || {});
  // Kompetitív (nyer/veszt): { [member]: 'win' | 'lose' }
  const [results, setResults] = useState(() => {
    if (match?.results) return match.results;
    if (match?.winners) {
      const converted = {};
      (match.players || session.attendees || []).forEach((m) => {
        converted[m] = match.winners[m] ? 'win' : 'lose';
      });
      return converted;
    }
    return {};
  });
  // Kooperatív résztvevők + végkimenetel / körök / küldetések
  const [players, setPlayers] = useState(
    () => match?.players || session.attendees || [...CLUB_MEMBERS]
  );
  const [outcome, setOutcome] = useState(
    () => match?.outcome || selectedGame?.outcomes?.[0] || 'Győzelem'
  );
  const [roundsReached, setRoundsReached] = useState(() =>
    match?.roundsReached !== undefined ? Number(match.roundsReached) : 1
  );
  const [missionNumber, setMissionNumber] = useState(() =>
    match?.missionNumber !== undefined ? Number(match.missionNumber) : 1
  );
  const [missionCompleted, setMissionCompleted] = useState(() =>
    match?.missionCompleted !== undefined
      ? Boolean(match.missionCompleted)
      : true
  );
  // Szerepalapú: { [member]: { role: string, won: boolean } }
  const [roleEntries, setRoleEntries] = useState(() => {
    if (match?.roleEntries) return match.roleEntries;
    // Visszafelé kompatibilis betöltés régi winners formátumból
    if (match?.winners) {
      const converted = {};
      Object.entries(match.winners).forEach(([m, r]) => {
        if (r) converted[m] = { role: r, won: true };
      });
      return converted;
    }
    return {};
  });
  const [saving, setSaving] = useState(false);

  // Ha játékot váltunk, frissítsük az alapértelmezett végkimenetelt
  useEffect(() => {
    if (
      selectedGame?.type === 'cooperative' &&
      selectedGame.outcomes?.length > 0
    ) {
      if (!selectedGame.outcomes.includes(outcome)) {
        setOutcome(selectedGame.outcomes[0]);
      }
    }
  }, [selectedGame]);

  const placementCount = getPlacementCount(selectedGame?.maxPlayers || 6);

  const handlePlacementChange = (member, val) => {
    setPlacements((prev) => {
      const next = { ...prev };
      if (!val) {
        delete next[member];
      } else {
        next[member] = Number(val);
      }
      return next;
    });
  };

  const handleAddScoreColumn = () => {
    if (scoreColumns.length >= 3) return;
    const defaultName =
      scoreColumns.length === 0 ? 'Gy.p.' : `Sor ${scoreColumns.length + 1}`;
    setScoreColumns((prev) => [...prev, defaultName]);
  };

  const handleRenameScoreColumn = (idx, newName) => {
    setScoreColumns((prev) => prev.map((c, i) => (i === idx ? newName : c)));
  };

  const handleRemoveScoreColumn = (removeIdx) => {
    setScoreColumns((prev) => prev.filter((_, i) => i !== removeIdx));
    setScores((prev) => {
      const next = {};
      Object.entries(prev).forEach(([member, memberScores]) => {
        const shifted = {};
        let targetIdx = 0;
        for (let i = 0; i < scoreColumns.length; i++) {
          if (i === removeIdx) continue;
          if (memberScores?.[`c${i}`] !== undefined) {
            shifted[`c${targetIdx}`] = memberScores[`c${i}`];
          }
          targetIdx += 1;
        }
        next[member] = shifted;
      });
      return next;
    });
  };

  const handleScoreChange = (member, colIdx, value) => {
    setScores((prev) => ({
      ...prev,
      [member]: {
        ...(prev[member] || {}),
        [`c${colIdx}`]: value,
      },
    }));
  };

  const handleWinLossChange = (member, status) => {
    setResults((prev) => {
      const next = { ...prev };
      if (!status) {
        delete next[member];
      } else {
        next[member] = status;
      }
      return next;
    });
  };

  const togglePlayer = (member) => {
    setPlayers((prev) =>
      prev.includes(member)
        ? prev.filter((m) => m !== member)
        : [...prev, member]
    );
  };

  const handleRoleChange = (member, role) => {
    setRoleEntries((prev) => {
      const next = { ...prev };
      if (!role) {
        delete next[member];
      } else {
        next[member] = { role, won: prev[member]?.won || false };
      }
      return next;
    });
  };

  const handleRoleWonToggle = (member, won) => {
    setRoleEntries((prev) => {
      if (!prev[member]) return prev;
      return {
        ...prev,
        [member]: { ...prev[member], won },
      };
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!selectedGame) return;
    setSaving(true);

    const baseMatch = {
      id: match?.id || `m-${Date.now().toString(36)}`,
      gameId: selectedGame.id,
      gameName: selectedGame.name,
      recordedType: selectedGame.type,
    };

    let finalMatch = baseMatch;
    if (selectedGame.type === 'competitive') {
      const cleanedCols = scoreColumns
        .slice(0, 3)
        .map((c, i) => String(c || '').trim() || `Pont ${i + 1}`);
      const cleanedScores = {};
      if (cleanedCols.length > 0) {
        Object.keys(placements).forEach((member) => {
          const memberObj = {};
          cleanedCols.forEach((_, idx) => {
            const rawVal = scores?.[member]?.[`c${idx}`];
            if (rawVal !== undefined && String(rawVal).trim() !== '') {
              memberObj[`c${idx}`] = String(rawVal).trim();
            }
          });
          if (Object.keys(memberObj).length > 0) {
            cleanedScores[member] = memberObj;
          }
        });
      }
      finalMatch = {
        ...baseMatch,
        placements,
        scoreColumns: cleanedCols,
        scores: cleanedScores,
      };
    } else if (selectedGame.type === 'winloss') {
      finalMatch = { ...baseMatch, results };
    } else if (selectedGame.type === 'cooperative') {
      finalMatch = { ...baseMatch, players, outcome };
    } else if (selectedGame.type === 'coop_rounds') {
      finalMatch = {
        ...baseMatch,
        players,
        roundsReached: Math.max(0, Number(roundsReached) || 0),
      };
    } else if (selectedGame.type === 'coop_missions') {
      finalMatch = {
        ...baseMatch,
        players,
        missionNumber: Math.max(1, Number(missionNumber) || 1),
        missionCompleted: Boolean(missionCompleted),
      };
    } else {
      finalMatch = { ...baseMatch, roleEntries };
    }

    await onSave(finalMatch, isNew);
    setSaving(false);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-sm overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-xl max-h-[92vh] overflow-y-auto p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-5">
          <div>
            <h2 className="text-xl font-extrabold text-white flex items-center gap-2">
              <Dices className="w-5 h-5 text-amber-400" />
              {isNew ? 'Új parti rögzítése' : 'Parti szerkesztése'}
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              {formatSessionLabel(session)} • {formatDateHu(session.date)}
            </p>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {match &&
          selectedGame &&
          getMatchMismatchError(match, selectedGame) && (
            <div className="mb-4 flex items-start gap-2.5 p-3.5 rounded-xl bg-red-500/10 border border-red-500/40 text-xs text-red-200 leading-relaxed">
              <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
              <span>{getMatchMismatchError(match, selectedGame).message}</span>
            </div>
          )}

        <form onSubmit={handleSubmit} className="space-y-5">
          {/* Játék kiválasztása */}
          <div>
            <label className="block text-xs font-semibold text-slate-400 uppercase mb-1.5">
              Társasjáték
            </label>
            <select
              value={gameId}
              onChange={(e) => {
                const nextId = e.target.value;
                const nextGame = sortedGames.find((g) => g.id === nextId);
                setGameId(nextId);
                setPlacements({});
                setScoreColumns(
                  nextGame?.type === 'competitive' &&
                    Array.isArray(nextGame.scoreColumns)
                    ? nextGame.scoreColumns.slice(0, 3)
                    : []
                );
                setScores({});
                setResults({});
                setRoleEntries({});
              }}
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-amber-500"
            >
              {sortedGames.map((g) => (
                <option key={g.id} value={g.id} className="bg-slate-900">
                  {g.name} ({TYPE_META[g.type]?.label})
                </option>
              ))}
            </select>
          </div>

          {/* KOMPETITÍV (HELYEZÉS) EREDMÉNYEK */}
          {selectedGame?.type === 'competitive' && (
            <div className="space-y-4">
              {/* Egyedi táblázat sorok beállítása (opcionális, max 3) */}
              <div className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 uppercase">
                      Táblázat sorok (opcionális, max. 3)
                    </label>
                    <p className="text-[11px] text-slate-500">
                      Számot és szöveget is írhatsz bele — a játék alatt lapos
                      táblázatban jelenik meg.
                    </p>
                  </div>
                  {scoreColumns.length < 3 && (
                    <button
                      type="button"
                      onClick={handleAddScoreColumn}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 text-amber-300 text-xs font-bold transition-colors cursor-pointer shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Sor ({scoreColumns.length}/3)
                    </button>
                  )}
                </div>

                {scoreColumns.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
                    {scoreColumns.map((colName, idx) => (
                      <div
                        key={idx}
                        className="flex items-center gap-1.5 bg-slate-900 border border-slate-700/80 rounded-lg px-2.5 py-1.5"
                      >
                        <input
                          type="text"
                          value={colName}
                          onChange={(e) =>
                            handleRenameScoreColumn(idx, e.target.value)
                          }
                          placeholder={`Sor ${idx + 1} neve`}
                          className="w-full bg-transparent text-xs font-semibold text-amber-200 placeholder-slate-500 focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => handleRemoveScoreColumn(idx)}
                          title="Sor törlése"
                          className="text-slate-500 hover:text-red-400 cursor-pointer shrink-0"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Helyezések (és opcionális pontszámok / szövegek) megadása */}
              <div className="space-y-2.5">
                <label className="block text-xs font-semibold text-slate-400 uppercase">
                  Helyezések (1–{placementCount}. hely)
                  {scoreColumns.length > 0 ? ' és sorok értékei' : ''}
                </label>

                {scoreColumns.length === 0 ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {CLUB_MEMBERS.map((member) => (
                      <div
                        key={member}
                        className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-950/80 border border-slate-800"
                      >
                        <span className="text-sm font-bold text-slate-200">
                          {member}
                        </span>
                        <select
                          value={placements[member] || ''}
                          onChange={(e) =>
                            handlePlacementChange(member, e.target.value)
                          }
                          className="px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs font-semibold text-white focus:outline-none focus:border-amber-500"
                        >
                          <option value="">Nem játszott</option>
                          {Array.from(
                            { length: placementCount },
                            (_, i) => i + 1
                          ).map((pos) => (
                            <option key={pos} value={pos}>
                              {pos}. hely
                            </option>
                          ))}
                        </select>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-950/80">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-slate-900 text-[10px] uppercase text-slate-400 border-b border-slate-800">
                        <tr>
                          <th className="px-3 py-2 font-semibold">Játékos</th>
                          <th className="px-2.5 py-2 font-semibold">
                            Helyezés
                          </th>
                          {scoreColumns.map((colName, idx) => (
                            <th
                              key={idx}
                              className="px-2.5 py-2 font-semibold text-amber-300/90 whitespace-nowrap"
                            >
                              {colName || `Sor ${idx + 1}`}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/70">
                        {CLUB_MEMBERS.map((member) => {
                          const played = Boolean(placements[member]);
                          return (
                            <tr
                              key={member}
                              className={played ? 'bg-slate-900/30' : ''}
                            >
                              <td className="px-3 py-2 font-bold text-slate-200 whitespace-nowrap">
                                {member}
                              </td>
                              <td className="px-2.5 py-2">
                                <select
                                  value={placements[member] || ''}
                                  onChange={(e) =>
                                    handlePlacementChange(
                                      member,
                                      e.target.value
                                    )
                                  }
                                  className="px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs font-semibold text-white focus:outline-none focus:border-amber-500"
                                >
                                  <option value="">Nem játszott</option>
                                  {Array.from(
                                    { length: placementCount },
                                    (_, i) => i + 1
                                  ).map((pos) => (
                                    <option key={pos} value={pos}>
                                      {pos}. hely
                                    </option>
                                  ))}
                                </select>
                              </td>
                              {scoreColumns.map((colName, idx) => (
                                <td key={idx} className="px-2.5 py-2">
                                  <input
                                    type="text"
                                    disabled={!played}
                                    value={scores?.[member]?.[`c${idx}`] ?? ''}
                                    onChange={(e) =>
                                      handleScoreChange(
                                        member,
                                        idx,
                                        e.target.value
                                      )
                                    }
                                    placeholder={played ? 'Szám / szöveg' : ''}
                                    className={`w-24 sm:w-28 px-2.5 py-1.5 rounded-lg border text-xs font-medium focus:outline-none ${
                                      played
                                        ? 'bg-slate-900 border-slate-700 text-white placeholder-slate-500 focus:border-amber-500'
                                        : 'bg-slate-950/60 border-slate-800/60 text-slate-600 cursor-not-allowed'
                                    }`}
                                  />
                                </td>
                              ))}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* KOMPETITÍV (NYER / VESZT) EREDMÉNYEK */}
          {selectedGame?.type === 'winloss' && (
            <div className="space-y-2.5">
              <label className="block text-xs font-semibold text-slate-400 uppercase">
                Ki játszott, és ki nyert?
              </label>
              <div className="space-y-2">
                {CLUB_MEMBERS.map((member) => {
                  const status = results[member] || '';
                  return (
                    <div
                      key={member}
                      className="flex items-center justify-between gap-2 px-3.5 py-2 rounded-xl bg-slate-950/80 border border-slate-800"
                    >
                      <span className="text-sm font-bold text-slate-200">
                        {member}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleWinLossChange(member, '')}
                          className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                            status === ''
                              ? 'bg-slate-800 border-slate-600 text-white'
                              : 'bg-slate-900 border-slate-800 text-slate-500 hover:text-slate-300'
                          }`}
                        >
                          Nem játszott
                        </button>
                        <button
                          type="button"
                          onClick={() => handleWinLossChange(member, 'lose')}
                          className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                            status === 'lose'
                              ? 'bg-red-500/20 border-red-500/50 text-red-300'
                              : 'bg-slate-900 border-slate-800 text-slate-500 hover:text-slate-300'
                          }`}
                        >
                          Vereség
                        </button>
                        <button
                          type="button"
                          onClick={() => handleWinLossChange(member, 'win')}
                          className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                            status === 'win'
                              ? 'bg-sky-500/25 border-sky-400 text-sky-200'
                              : 'bg-slate-900 border-slate-800 text-slate-500 hover:text-slate-300'
                          }`}
                        >
                          Győzelem
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* KOOPERATÍV EREDMÉNYEK */}
          {selectedGame?.type === 'cooperative' && (
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-400 uppercase mb-1.5">
                  Végkimenetel
                </label>
                <div className="flex flex-wrap gap-2">
                  {(selectedGame.outcomes || ['Győzelem', 'Vereség']).map(
                    (oc) => (
                      <button
                        key={oc}
                        type="button"
                        onClick={() => setOutcome(oc)}
                        className={`px-3.5 py-2 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                          outcome === oc
                            ? 'bg-emerald-500/20 border-emerald-500 text-emerald-300'
                            : 'bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700'
                        }`}
                      >
                        {oc}
                      </button>
                    )
                  )}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-400 uppercase mb-2">
                  Résztvevő játékosok
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {CLUB_MEMBERS.map((member) => {
                    const active = players.includes(member);
                    return (
                      <button
                        key={member}
                        type="button"
                        onClick={() => togglePlayer(member)}
                        className={`px-3 py-2 rounded-xl border text-xs font-bold cursor-pointer ${
                          active
                            ? 'bg-amber-500/15 border-amber-500 text-amber-300'
                            : 'bg-slate-950 border-slate-800 text-slate-500'
                        }`}
                      >
                        {member}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* KOOPERATÍV (KÖRÖK) EREDMÉNYEK */}
          {selectedGame?.type === 'coop_rounds' && (
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-400 uppercase mb-1.5">
                  Hányadik körig / milyen messze jutottatok?
                </label>
                <div className="flex items-center gap-3">
                  <input
                    type="number"
                    min="0"
                    max="999"
                    value={roundsReached}
                    onChange={(e) =>
                      setRoundsReached(Math.max(0, Number(e.target.value) || 0))
                    }
                    className="w-32 px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-base font-bold text-teal-300 focus:outline-none focus:border-teal-500"
                  />
                  <span className="text-sm text-slate-400">kör / pont</span>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-400 uppercase mb-2">
                  Résztvevő játékosok
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {CLUB_MEMBERS.map((member) => {
                    const active = players.includes(member);
                    return (
                      <button
                        key={member}
                        type="button"
                        onClick={() => togglePlayer(member)}
                        className={`px-3 py-2 rounded-xl border text-xs font-bold cursor-pointer ${
                          active
                            ? 'bg-amber-500/15 border-amber-500 text-amber-300'
                            : 'bg-slate-950 border-slate-800 text-slate-500'
                        }`}
                      >
                        {member}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* KOOPERATÍV (KÜLDETÉSEK) EREDMÉNYEK */}
          {selectedGame?.type === 'coop_missions' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-400 uppercase mb-1.5">
                    Hanyadik küldetés?
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min="1"
                      max="999"
                      value={missionNumber}
                      onChange={(e) =>
                        setMissionNumber(
                          Math.max(1, Number(e.target.value) || 1)
                        )
                      }
                      className="w-28 px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-base font-bold text-lime-300 focus:outline-none focus:border-lime-500"
                    />
                    <span className="text-sm text-slate-400">. küldetés</span>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-400 uppercase mb-1.5">
                    Eredmény
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setMissionCompleted(true)}
                      className={`px-3 py-2.5 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                        missionCompleted
                          ? 'bg-emerald-500/20 border-emerald-500 text-emerald-300'
                          : 'bg-slate-950 border-slate-800 text-slate-500 hover:text-slate-300'
                      }`}
                    >
                      Teljesített
                    </button>
                    <button
                      type="button"
                      onClick={() => setMissionCompleted(false)}
                      className={`px-3 py-2.5 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                        !missionCompleted
                          ? 'bg-red-500/20 border-red-500 text-red-300'
                          : 'bg-slate-950 border-slate-800 text-slate-500 hover:text-slate-300'
                      }`}
                    >
                      Elbukott
                    </button>
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-400 uppercase mb-2">
                  Résztvevő játékosok
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {CLUB_MEMBERS.map((member) => {
                    const active = players.includes(member);
                    return (
                      <button
                        key={member}
                        type="button"
                        onClick={() => togglePlayer(member)}
                        className={`px-3 py-2 rounded-xl border text-xs font-bold cursor-pointer ${
                          active
                            ? 'bg-amber-500/15 border-amber-500 text-amber-300'
                            : 'bg-slate-950 border-slate-800 text-slate-500'
                        }`}
                      >
                        {member}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* SZEREPALAPÚ EREDMÉNYEK (KÜLÖN SZEREP + KÜLÖN NYERT-E) */}
          {selectedGame?.type === 'role' && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <label className="block text-xs font-semibold text-slate-400 uppercase">
                  Résztvevők szerepe és eredménye
                </label>
                <span className="text-[11px] text-slate-500">
                  Válassz szerepet, majd jelöld, ki nyert
                </span>
              </div>
              <div className="space-y-2">
                {CLUB_MEMBERS.map((member) => {
                  const entry = roleEntries[member] || null;
                  return (
                    <div
                      key={member}
                      className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-slate-950/80 border border-slate-800"
                    >
                      <span className="text-sm font-bold text-slate-200 w-20 shrink-0">
                        {member}
                      </span>

                      <select
                        value={entry?.role || ''}
                        onChange={(e) =>
                          handleRoleChange(member, e.target.value)
                        }
                        className="flex-1 min-w-[140px] px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs font-semibold text-white focus:outline-none focus:border-violet-500"
                      >
                        <option value="">Nem játszott</option>
                        {(
                          selectedGame.roles || [
                            'Sheriff',
                            'Deputy',
                            'Bandita',
                            'Renegát',
                          ]
                        ).map((r) => (
                          <option key={r} value={r}>
                            {r}
                          </option>
                        ))}
                      </select>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          disabled={!entry}
                          onClick={() => handleRoleWonToggle(member, false)}
                          className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                            !entry
                              ? 'bg-slate-900/40 border-slate-800/50 text-slate-600 cursor-not-allowed'
                              : !entry.won
                              ? 'bg-red-500/20 border-red-500/50 text-red-300 cursor-pointer'
                              : 'bg-slate-900 border-slate-800 text-slate-500 hover:text-slate-300 cursor-pointer'
                          }`}
                        >
                          Vesztett
                        </button>
                        <button
                          type="button"
                          disabled={!entry}
                          onClick={() => handleRoleWonToggle(member, true)}
                          className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                            !entry
                              ? 'bg-slate-900/40 border-slate-800/50 text-slate-600 cursor-not-allowed'
                              : entry.won
                              ? 'bg-emerald-500/20 border-emerald-500/60 text-emerald-300 cursor-pointer'
                              : 'bg-slate-900 border-slate-800 text-slate-500 hover:text-slate-300 cursor-pointer'
                          }`}
                        >
                          Nyert
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-sm font-medium text-slate-200 cursor-pointer"
            >
              Mégse
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-sm font-bold disabled:opacity-50 cursor-pointer"
            >
              {saving ? 'Mentés...' : isNew ? 'Parti rögzítése' : 'Mentés'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ============================================================================
// TAGOK (JÁTÉKOS STATISZTIKÁK) FÜL KOMPONENS
// ============================================================================
const PLAYER_CHART_METRICS = [
  { key: 'wins', label: 'Győzelmek', unit: 'győzelem', color: '#f59e0b' },
  { key: 'winRate', label: 'Győzelmi arány', unit: '%', color: '#38bdf8' },
  { key: 'totalPlays', label: 'Játszmák', unit: 'játszma', color: '#a78bfa' },
  {
    key: 'bestPlayerCount',
    label: 'Legjobb játékos',
    unit: 'játék',
    color: '#34d399',
  },
  {
    key: 'hostedCount',
    label: 'Házigazdaság',
    unit: 'alkalom',
    color: '#fb7185',
  },
  { key: 'ownedGamesCount', label: 'Társasok', unit: 'db', color: '#fbbf24' },
];

const MEMBER_AVATAR_COLORS = {
  ÁRON: 'from-amber-400 to-orange-600',
  ÁKOS: 'from-sky-400 to-blue-600',
  BAKAI: 'from-emerald-400 to-teal-600',
  DANI: 'from-violet-400 to-purple-600',
  DIMDOM: 'from-rose-400 to-pink-600',
  ZÉTI: 'from-yellow-400 to-amber-600',
};

function PlayersView({
  playerStats,
  totalSessionsCount,
  totalGamesCount,
  onOpenGame,
}) {
  const [chartMetric, setChartMetric] = useState('wins');
  const [expandedMember, setExpandedMember] = useState(null);

  const activeMetric =
    PLAYER_CHART_METRICS.find((m) => m.key === chartMetric) ||
    PLAYER_CHART_METRICS[0];

  const chartData = useMemo(() => {
    return [...playerStats]
      .sort((a, b) => b[chartMetric] - a[chartMetric])
      .map((p) => ({
        name: p.name,
        value:
          chartMetric === 'winRate'
            ? Number(p.winRate.toFixed(1))
            : Number(p[chartMetric]) || 0,
      }));
  }, [playerStats, chartMetric]);

  return (
    <div className="space-y-6">
      {/* Tájékoztató sáv */}
      <div className="flex items-start gap-3 px-4 py-3 rounded-2xl bg-slate-900/80 border border-slate-800 text-xs sm:text-sm text-slate-300">
        <Info className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
        <p>
          A <strong className="text-white">Tagok</strong> statisztikái élőben
          számolódnak az <strong className="text-amber-300">Idővonal</strong> (
          {totalSessionsCount} alkalom) és a{' '}
          <strong className="text-amber-300">Polc</strong> ({totalGamesCount}{' '}
          játék) adataiból. A győzelmekbe a kooperatív játékok nem számítanak
          bele.
        </p>
      </div>

      {/* Összehasonlító grafikon metrika-választóval */}
      <section className="p-5 rounded-2xl bg-slate-900/70 border border-slate-800/90 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-extrabold text-white flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-amber-400" />
              Klubtagok összehasonlítása
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Válassz statisztikát a rangsor megtekintéséhez
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {PLAYER_CHART_METRICS.map((metric) => (
              <button
                key={metric.key}
                type="button"
                onClick={() => setChartMetric(metric.key)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                  chartMetric === metric.key
                    ? 'bg-amber-500/20 border-amber-500 text-amber-300'
                    : 'bg-slate-950/80 border-slate-800 text-slate-400 hover:text-slate-200 hover:border-slate-700'
                }`}
              >
                {metric.label}
              </button>
            ))}
          </div>
        </div>

        <div className="h-56 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={chartData}
              layout="vertical"
              margin={{ top: 4, right: 28, left: 8, bottom: 4 }}
            >
              <XAxis
                type="number"
                stroke="#64748b"
                fontSize={11}
                tickLine={false}
                axisLine={false}
              />
              <YAxis
                type="category"
                dataKey="name"
                stroke="#cbd5e1"
                fontSize={12}
                fontWeight={700}
                width={74}
                tickLine={false}
                axisLine={false}
              />
              <Tooltip
                cursor={{ fill: 'rgba(148, 163, 184, 0.08)' }}
                contentStyle={{
                  backgroundColor: '#0f172a',
                  border: '1px solid #334155',
                  borderRadius: '12px',
                  fontSize: '12px',
                  color: '#f8fafc',
                }}
                formatter={(value) => [
                  `${value}${
                    activeMetric.unit === '%' ? '%' : ` ${activeMetric.unit}`
                  }`,
                  activeMetric.label,
                ]}
              />
              <Bar dataKey="value" radius={[0, 8, 8, 0]} barSize={22}>
                {chartData.map((entry, idx) => (
                  <Cell
                    key={entry.name}
                    fill={idx === 0 ? activeMetric.color : '#475569'}
                  />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>

      {/* 6 klubtag kártyája */}
      <section className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
        {playerStats.map((player) => {
          const isExpanded = expandedMember === player.name;
          const attendancePct =
            totalSessionsCount > 0
              ? Math.round((player.attendances / totalSessionsCount) * 100)
              : 0;
          const avatarGradient =
            MEMBER_AVATAR_COLORS[player.name] || 'from-amber-400 to-amber-600';

          return (
            <article
              key={player.name}
              className="bg-slate-900/80 border border-slate-800/90 hover:border-slate-700 rounded-2xl p-5 shadow-lg flex flex-col justify-between gap-4 transition-colors"
            >
              {/* Fejléc: név + győzelmi arány */}
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={`w-12 h-12 rounded-2xl bg-gradient-to-br ${avatarGradient} flex items-center justify-center text-lg font-black text-slate-950 shadow-md shrink-0`}
                  >
                    {player.displayName.slice(0, 2).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-lg font-black text-white tracking-tight truncate">
                      {player.name}
                    </h3>
                    <p className="text-xs text-slate-400">
                      Részvétel: {attendancePct}% ({player.attendances}/
                      {totalSessionsCount})
                    </p>
                  </div>
                </div>

                <div className="text-right px-3 py-1.5 rounded-xl bg-slate-950/90 border border-slate-800 shrink-0">
                  <span className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold block">
                    Win Rate
                  </span>
                  <span className="text-sm font-black text-amber-400">
                    {player.nonCoopPlays > 0
                      ? `${player.winRate.toFixed(1)}%`
                      : '–'}
                  </span>
                </div>
              </div>

              {/* A 6 fő statisztika rácsa */}
              <div className="grid grid-cols-2 gap-2.5">
                <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800/80">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-400">
                    <Calendar className="w-3.5 h-3.5 text-amber-400" />
                    Részvételek
                  </div>
                  <p className="text-lg font-black text-white mt-1">
                    {player.attendances}
                    <span className="text-xs font-medium text-slate-500">
                      {' '}
                      / {totalSessionsCount}
                    </span>
                  </p>
                </div>

                <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800/80">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-400">
                    <Dices className="w-3.5 h-3.5 text-violet-400" />
                    Játszmák
                  </div>
                  <p className="text-lg font-black text-white mt-1">
                    {player.totalPlays}
                    <span className="text-xs font-medium text-slate-500">
                      {' '}
                      parti
                    </span>
                  </p>
                </div>

                <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800/80">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-400">
                    <Trophy className="w-3.5 h-3.5 text-amber-400" />
                    Győzelmek
                  </div>
                  <p className="text-lg font-black text-amber-300 mt-1">
                    {player.wins}
                    <span className="text-[10px] font-medium text-slate-500 ml-1">
                      (nem koop)
                    </span>
                  </p>
                </div>

                <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800/80">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-400">
                    <Crown className="w-3.5 h-3.5 text-emerald-400" />
                    Legjobb játékos
                  </div>
                  <p className="text-lg font-black text-emerald-300 mt-1">
                    {player.bestPlayerCount}
                    <span className="text-xs font-medium text-slate-500">
                      {' '}
                      játék
                    </span>
                  </p>
                </div>

                <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800/80">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-400">
                    <Home className="w-3.5 h-3.5 text-rose-400" />
                    Házigazdaság
                  </div>
                  <p className="text-lg font-black text-white mt-1">
                    {player.hostedCount}
                    <span className="text-xs font-medium text-slate-500">
                      {' '}
                      alkalom
                    </span>
                  </p>
                </div>

                <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800/80">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-400">
                    <LayoutGrid className="w-3.5 h-3.5 text-sky-400" />
                    Társasok
                  </div>
                  <p className="text-lg font-black text-white mt-1">
                    {player.ownedGamesCount}
                    <span className="text-xs font-medium text-slate-500">
                      {' '}
                      db
                    </span>
                  </p>
                </div>
              </div>

              {/* Játékok, amikben ő a legjobb játékos */}
              <div className="pt-2 border-t border-slate-800/80">
                {player.bestGames.length === 0 ? (
                  <p className="text-xs text-slate-500 italic">
                    Jelenleg egyetlen játékban sem listavezető.
                  </p>
                ) : (
                  <div className="space-y-2">
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedMember(isExpanded ? null : player.name)
                      }
                      className="w-full flex items-center justify-between text-xs font-semibold text-slate-300 hover:text-amber-300 transition-colors cursor-pointer"
                    >
                      <span className="flex items-center gap-1.5">
                        <Crown className="w-3.5 h-3.5 text-amber-400" />
                        Listavezető ezekben ({player.bestGames.length})
                      </span>
                      <span className="text-[11px] text-slate-500">
                        {isExpanded ? 'Elrejtés ▲' : 'Mutatás ▼'}
                      </span>
                    </button>

                    {isExpanded && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {player.bestGames.map((bg) => (
                          <button
                            key={bg.id}
                            type="button"
                            onClick={() => onOpenGame(bg.id)}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-950 hover:bg-amber-500/15 border border-slate-800 hover:border-amber-500/40 text-xs font-medium text-slate-200 hover:text-amber-200 transition-colors cursor-pointer"
                          >
                            <span>{bg.name}</span>
                            <span className="text-[10px] text-amber-400 font-bold">
                              {bg.score.toFixed(2)}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </article>
          );
        })}
      </section>

      {/* Összesítő táblázat */}
      <section className="space-y-2.5">
        <h3 className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
          Összesítő táblázat
        </h3>
        <div className="overflow-x-auto rounded-2xl border border-slate-800 bg-slate-900/60">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-950 text-slate-400 text-xs uppercase border-b border-slate-800">
              <tr>
                <th className="px-4 py-3 font-semibold">Tag</th>
                <th className="px-3 py-3 text-center font-semibold">
                  Részvétel
                </th>
                <th className="px-3 py-3 text-center font-semibold">
                  Játszmák
                </th>
                <th className="px-3 py-3 text-center font-semibold">
                  Győzelmek
                </th>
                <th className="px-3 py-3 text-center font-semibold">
                  Win Rate
                </th>
                <th className="px-3 py-3 text-center font-semibold">
                  Legjobb játékos
                </th>
                <th className="px-3 py-3 text-center font-semibold">
                  Házigazda
                </th>
                <th className="px-3 py-3 text-center font-semibold">
                  Társasok
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {playerStats.map((p) => (
                <tr
                  key={p.name}
                  className="hover:bg-slate-800/30 transition-colors"
                >
                  <td className="px-4 py-3 font-bold text-white">{p.name}</td>
                  <td className="px-3 py-3 text-center text-slate-200 font-medium">
                    {p.attendances} / {totalSessionsCount}
                  </td>
                  <td className="px-3 py-3 text-center text-slate-200 font-medium">
                    {p.totalPlays}
                  </td>
                  <td className="px-3 py-3 text-center text-amber-300 font-bold">
                    {p.wins}
                  </td>
                  <td className="px-3 py-3 text-center text-slate-300">
                    {p.nonCoopPlays > 0 ? `${p.winRate.toFixed(1)}%` : '–'}
                  </td>
                  <td className="px-3 py-3 text-center text-emerald-300 font-bold">
                    {p.bestPlayerCount}
                  </td>
                  <td className="px-3 py-3 text-center text-slate-200">
                    {p.hostedCount}
                  </td>
                  <td className="px-3 py-3 text-center text-sky-300 font-bold">
                    {p.ownedGamesCount}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
