import { Ionicons } from '@expo/vector-icons';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  BackHandler,
  Dimensions,
  Easing,
  Image,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StatusBar,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { BarChart } from 'react-native-gifted-charts';
import ReorderableList, { useReorderableDrag } from '../../components/reorderable-list';
import { SafeAreaView } from 'react-native-safe-area-context';
import { supabase } from '../../supabase';
import {
  fetchTMDBCover,
  fetchTMDBCredits,
  fetchTMDBCreditsByTitle,
  fetchTMDBDetails,
  fetchTMDBGenres,
  fetchTMDBSeasonEpisodes,
  fetchTMDBSeriesStructure,
  fetchTMDBSummary,
  getTMDBProfileUrl,
  MediaType,
  searchTMDBMedia,
  TMDBCreditPerson,
  TMDBSearchSuggestion,
  TMDBSeriesStructure,
} from '../../services/tmdb';

import { PressStart2P_400Regular, useFonts } from '@expo-google-fonts/press-start-2p';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Image as ExpoImage } from 'expo-image';
import * as MediaLibrary from 'expo-media-library';
import * as SplashScreen from 'expo-splash-screen';
import * as Updates from 'expo-updates';
import ViewShot, { captureRef } from 'react-native-view-shot';

SplashScreen.preventAutoHideAsync();

const { width } = Dimensions.get('window');
const ITEM_HEIGHT = 110;
const getListThumbnailUrl = (url?: string | null): string => {
  if (!url) return '';
  return url.replace('/t/p/w500/', '/t/p/w154/');
};

// 🎨 TEMA SALA CLÁSICA (BURDEOS TERCIOPELO & DORADO PROYECTOR)
const THEME = {
  colors: {
    bg: '#451827',
    card: '#5e2337',
    cardDark: '#36131f',
    modal: '#36131f',
    input: '#260c15',
    border: '#7a2e47',
    text: '#fdf2f4',
    textMuted: '#efb6c6',
    placeholder: '#a86c7d',
    accent: '#ffb703',
    accentSoft: 'rgba(255, 183, 3, 0.16)',
    danger: '#ff4d6d',
    success: '#69f0ae',
    // TIERS
    god: '#ffdb15',
    s: '#ff595e',
    a: '#ff9f43',
    b: '#ffe066',
    c: '#88e788',
    d: '#74c0fc',
    none: '#efb6c6',
  },
  fonts: {
    retro: 'PressStart2P_400Regular',
    body: 'System',
  },
  radius: 20,
};

const getTierColor = (tier: string | null) => {
  switch (tier) {
    case 'GOD': return THEME.colors.god;
    case 'S': return THEME.colors.s;
    case 'A': return THEME.colors.a;
    case 'B': return THEME.colors.b;
    case 'C': return THEME.colors.c;
    case 'D': return THEME.colors.d;
    case 'Viendo':
    case 'Esenciales':
    case 'Pendientes':
    case 'Interesantes':
    default:
      return THEME.colors.none;
  }
};

const hoursToMinutes = (val: number | string | null | undefined): number => {
  const num = typeof val === 'string' ? parseFloat(val.replace(',', '.')) : Number(val || 0);
  if (!num || isNaN(num) || num <= 0) return 0;
  return Math.round(num * 60);
};

const minutesToDecimalHours = (totalMinutes: number): number => {
  if (!totalMinutes || totalMinutes <= 0) return 0;
  return Math.round((totalMinutes / 60) * 10000) / 10000;
};

const formatDurationHM = (totalMinutes: number | null | undefined, emptyFallback = '0m'): string => {
  if (!totalMinutes || isNaN(totalMinutes) || totalMinutes <= 0) return emptyFallback;
  const rounded = Math.round(totalMinutes);
  const h = Math.floor(rounded / 60);
  const m = rounded % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
};

const parseHMToMinutes = (hStr: string, mStr: string): number => {
  const h = Math.max(0, parseInt(hStr.trim() || '0', 10) || 0);
  const m = Math.max(0, parseInt(mStr.trim() || '0', 10) || 0);
  return h * 60 + m;
};

const splitMinutesToHM = (totalMinutes: number | null | undefined): { h: string; m: string } => {
  if (!totalMinutes || isNaN(totalMinutes) || totalMinutes <= 0) return { h: '', m: '' };
  const rounded = Math.round(totalMinutes);
  const h = Math.floor(rounded / 60);
  const m = rounded % 60;
  return {
    h: h > 0 ? String(h) : '',
    m: m > 0 ? String(m) : '',
  };
};

const formatReleaseDateDisplay = (dateStr: string | null | undefined): string => {
  if (!dateStr) return '';
  const trimmed = dateStr.trim();
  const parts = trimmed.split('/');
  if (parts.length === 3) {
    const [d, m, y] = parts;
    if (d === 'X' && m === 'X') return y;
    if (d === 'X') return `${m}/${y}`;
    return `${d}/${m}/${y}`;
  }
  if (parts.length === 2) {
    const [m, y] = parts;
    if (m === 'X') return y;
    return `${m}/${y}`;
  }
  return trimmed;
};

const parseReleaseDateComponents = (dateStr: string | null | undefined) => {
  if (!dateStr) return null;
  const trimmed = dateStr.trim();
  const parts = trimmed.split('/');
  if (parts.length === 3) return { day: parts[0], month: parts[1], year: parts[2] };
  if (parts.length === 2) return { day: 'X', month: parts[0], year: parts[1] };
  if (parts.length === 1 && /^\d{4}$/.test(parts[0])) return { day: 'X', month: 'X', year: parts[0] };
  const dashParts = trimmed.split('-');
  if (dashParts.length === 3) return { day: dashParts[2], month: dashParts[1], year: dashParts[0] };
  return null;
};

const getTodayDateString = (): string => {
  const now = new Date();
  const d = String(now.getDate()).padStart(2, '0');
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const y = String(now.getFullYear());
  return `${d}/${m}/${y}`;
};

const extractYearFromDate = (dateStr: string | null | undefined): string => {
  if (!dateStr) return '';
  const comp = parseReleaseDateComponents(dateStr);
  if (comp && /^\d{4}$/.test(comp.year)) return comp.year;
  const match = dateStr.match(/\b(19\d{2}|20\d{2})\b/);
  return match ? match[1] : '';
};

const summarizeWatchedEpisodes = (
  selectedMap: { [season: string]: number[] },
  structure: TMDBSeriesStructure | null
): { summary: string; totalEpisodes: number; totalMinutes: number } => {
  if (!structure) {
    let totalEp = 0;
    const parts: string[] = [];
    Object.keys(selectedMap)
      .sort((a, b) => Number(a) - Number(b))
      .forEach((sKey) => {
        const eps = selectedMap[sKey] || [];
        if (eps.length > 0) {
          totalEp += eps.length;
          parts.push(`T${sKey}: ${eps.length} ep.`);
        }
      });
    return { summary: parts.slice(0, 2).join(', '), totalEpisodes: totalEp, totalMinutes: 0 };
  }

  let totalEpisodes = 0;
  let totalMinutes = 0;
  let allSeasonsComplete = structure.seasons.length > 0;
  const descriptors: string[] = [];

  for (const season of structure.seasons) {
    const key = String(season.seasonNumber);
    const selected = selectedMap[key] || [];
    const seasonEpCount = season.episodes?.length ?? season.episodeCount;

    if (selected.length === 0) {
      if (seasonEpCount > 0) allSeasonsComplete = false;
      continue;
    }

    totalEpisodes += selected.length;

    if (season.episodes && season.episodes.length > 0) {
      const selectedSet = new Set(selected);
      for (const ep of season.episodes) {
        if (selectedSet.has(ep.episodeNumber)) {
          totalMinutes += ep.runtime || structure.fallbackEpisodeRuntime;
        }
      }
    } else {
      totalMinutes += selected.length * structure.fallbackEpisodeRuntime;
    }

    if (seasonEpCount > 0 && selected.length >= seasonEpCount) {
      descriptors.push(`T${season.seasonNumber} completa`);
    } else {
      allSeasonsComplete = false;
      descriptors.push(`T${season.seasonNumber}: ${selected.length}/${seasonEpCount || selected.length} ep.`);
    }
  }

  if (totalEpisodes === 0) {
    return { summary: '', totalEpisodes: 0, totalMinutes: 0 };
  }

  if (allSeasonsComplete) {
    const targetTotal = structure.totalEpisodes || totalEpisodes;
    return {
      summary: `Completa (${totalEpisodes}/${targetTotal} ep.)`,
      totalEpisodes,
      totalMinutes: Math.round(totalMinutes),
    };
  }

  const summary =
    descriptors.length <= 2
      ? descriptors.join(', ')
      : `${descriptors.slice(0, 2).join(', ')} (+${descriptors.length - 2} temp.)`;

  return { summary, totalEpisodes, totalMinutes: Math.round(totalMinutes) };
};

const COMMON_ARTICLES = new Set([
  'the', 'el', 'la', 'los', 'las', 'un', 'una', 'a', 'an',
  'of', 'in', 'on', 'at', 'de', 'del', 'y', 'and', 'with', 'con', 'para',
]);

const normalizeTitle = (title: string): string => {
  if (!title) return '';
  let normalized = title
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  normalized = normalized.replace(/^(the|el|la|los|las|un|una|a|an)\s+/, '');
  return normalized.replace(/[^a-z0-9]/g, '');
};

const getTitleWords = (title: string): string[] => {
  if (!title) return [];
  return title
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, '')
    .split(/\s+/)
    .filter((w) => w.length > 0 && !COMMON_ARTICLES.has(w));
};

const checkTitleConflicts = (inputTitle: string, existingItems: WatchItem[], editingId: number | null) => {
  if (!inputTitle || !inputTitle.trim()) return null;
  const normalizedInput = normalizeTitle(inputTitle);
  const inputWords = getTitleWords(inputTitle);
  if (inputWords.length === 0) return null;

  const exactMatches: WatchItem[] = [];
  const similarMatches: WatchItem[] = [];

  for (const item of existingItems) {
    if (editingId !== null && editingId !== undefined && String(item.id) === String(editingId)) continue;
    const normalizedItem = normalizeTitle(item.title);
    if (normalizedItem === normalizedInput) {
      exactMatches.push(item);
      continue;
    }
    const itemWords = getTitleWords(item.title);
    if (itemWords.length === 0) continue;

    let matchingWordsCount = 0;
    for (const w of inputWords) {
      if (itemWords.includes(w)) matchingWordsCount++;
    }
    const minLen = Math.min(inputWords.length, itemWords.length);
    const maxLen = Math.max(inputWords.length, itemWords.length);
    if (
      (minLen === 1 && matchingWordsCount === 1 && maxLen <= 2) ||
      (minLen > 1 && matchingWordsCount >= Math.ceil(minLen * 0.7))
    ) {
      similarMatches.push(item);
    }
  }

  if (exactMatches.length > 0) return { type: 'exact' as const, items: exactMatches };
  if (similarMatches.length > 0) return { type: 'similar' as const, items: similarMatches };
  return null;
};

// --- ASSETS ---
const podiumPixelImg = require('../../assets/images/podium_pixel.png');
const rouletteIconImg = require('../../assets/images/roulette_iconP.png');
const rouletteArrowImg = require('../../assets/images/roulette_arrow.png');
const splashImg = require('../../assets/images/app_transparent.png');
const tierListIconImg = require('../../assets/images/tierlist_iconP.png');
const closeIconImg = require('../../assets/images/close_icon.png');
const settingsIconImg = require('../../assets/images/settings_icon.png');
const saveIconImg = require('../../assets/images/save_icon.png');
const statsIconImg = require('../../assets/images/stats_iconP.png');
const rouletteWheelImg = require('../../assets/images/roulette_wheel.png');
const rouletteShiniesImg = require('../../assets/images/roulette_shinies.png');

// --- CONSTANTES ---
const INITIAL_GENRES = [
  'Acción', 'Aventura', 'Animación', 'Anime', 'Ciencia Ficción', 'Comedia',
  'Crimen', 'Documental', 'Drama', 'Fantasía', 'Historia', 'Misterio',
  'Musical', 'Romance', 'Suspense', 'Terror',
];
const TIER_ORDER = ['GOD', 'S', 'A', 'B', 'C', 'D', 'Abandonadas', 'Sin Tier'];
const INITIAL_PRIORITIES = ['Viendo', 'Esenciales', 'Pendientes', 'Interesantes', 'No disponibles', 'Sin Prioridad'];
const PROTECTED_PRIORITIES = ['Viendo', 'Pendientes', 'Sin Prioridad'];

const AUTH_STORAGE_KEY = '@wt_auth_current_user';
const LIST_COVERS_STORAGE_KEY = '@wt_list_covers';
const YEAR_ORDERS_STORAGE_KEY = '@wt_year_orders_map';
const NOTIFICATIONS_STORAGE_KEY = '@wt_app_notifications';
const NOTIFIED_EVENTS_STORAGE_KEY = '@wt_notified_release_events';
const ROULETTE_EXCLUDED_KEY = '@wt_roulette_excluded_categories';
const SETTING_AUTO_GENRE_KEY = '@wt_setting_auto_genre';
const SETTING_AUTO_SUMMARY_KEY = '@wt_setting_auto_summary';
const SETTING_AUTO_DURATION_KEY = '@wt_setting_auto_duration';
const SETTING_SHOW_DESC_TIER_KEY = '@wt_setting_show_desc_tier';
const SETTING_SHOW_DESC_PENDIENTE_KEY = '@wt_setting_show_desc_pendiente';

const TIER_POINTS: { [key: string]: number } = {
  GOD: 10, S: 7, A: 4, B: 2, C: 1, D: 0, Abandonadas: 0, 'Sin Tier': 0,
};

// --- TIPOS ---
type TabKey = 'movie_watched' | 'movie_pending' | 'series_watched' | 'series_pending' | 'stats';
type WatchStatus = 'visto' | 'pendiente';

interface AppNotification {
  id: string;
  title: string;
  message: string;
  date: string;
  itemId?: number;
  releaseDate?: string;
}

const UNKNOWN_DATE_LABEL = 'Desconocido';
const isValidYearString = (y?: string | null): boolean => !!y && /^\d{4}$/.test(y.trim());
const normalizePersonSearch = (str: string): string =>
  (str || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();

interface YearBreakMarker {
  season: number;
  episode: number;
}

interface AppDialogButton {
  text: string;
  style?: 'default' | 'cancel' | 'destructive' | 'primary';
  icon?: keyof typeof Ionicons.glyphMap;
  onPress?: () => void;
}

interface AppDialogState {
  visible: boolean;
  title: string;
  message?: string;
  tone?: 'accent' | 'danger';
  person?: {
    name: string;
    role?: string;
    profilePath?: string;
    isDirector?: boolean;
    badgeLabel?: string;
  };
  buttons: AppDialogButton[];
}

const compareSeasonEp = (a: YearBreakMarker, b: YearBreakMarker): number =>
  a.season !== b.season ? a.season - b.season : a.episode - b.episode;

interface CustomSeasonDef {
  seasonNumber: number;
  episodeCount: number;
}

interface Viewing {
  year: string;
  date?: string;
  unknown_date?: boolean;
  hours: string;
  minutes?: number;
  start_date: string;
  finish_date: string;
  seasons_watched?: string;
  watched_episodes?: { [seasonNumber: string]: number[] };
  custom_seasons?: CustomSeasonDef[];
  year_breaks?: { [toYear: string]: YearBreakMarker };
  is_advanced?: boolean;
  hours_by_year?: { [year: string]: string };
}

const viewingToMinutes = (v: Viewing): number => {
  if (typeof v.minutes === 'number' && !isNaN(v.minutes) && v.minutes >= 0) {
    return Math.round(v.minutes);
  }
  return hoursToMinutes(v.hours);
};

const isUnknownViewing = (v: Viewing): boolean =>
  !!v.unknown_date || v.year === UNKNOWN_DATE_LABEL || v.date === UNKNOWN_DATE_LABEL || !isValidYearString(v.year);

interface WatchItem {
  id: number;
  created_at: string | null;
  title: string;
  media_type: MediaType;
  status: WatchStatus;
  genres: string[] | null;
  lists: string[] | null;
  tier: string | null;
  tier_rank: number | null;
  duration_minutes: number | null;
  total_seasons: number | null;
  total_episodes: number | null;
  hours: number | null;
  finish_year: number | null;
  play_priority: string | null;
  play_priority_rank: number | null;
  cover_url: string | null;
  comment: string | null;
  review?: string | null;
  viewings: Viewing[] | null;
  release_date?: string | null;
  tmdb_id?: number | null;
  saga?: string | null;
  credits?: TMDBCreditPerson[] | null;
  user_id?: string;
}

type FlatListItem =
  | { type: 'header'; id: string; key: string; title: string; sectionKey: string; isCollapsed: boolean }
  | { type: 'item'; id: string; key: string; data: WatchItem; sectionKey?: string }
  | { type: 'footer_btn'; id: string; key: string; sectionKey: string; remainingCount: number; isExpanded: boolean };

type FilterState = { type: 'name' | 'year' | 'genre' | 'list' | 'cast' | 'saga'; value: string | string[] } | null;

const expandViewingsForLogic = (viewings: Viewing[] | null | undefined): Viewing[] => {
  if (!viewings || !Array.isArray(viewings) || viewings.length === 0) return [];
  const result: Viewing[] = [];
  for (const v of viewings) {
    if (v.is_advanced && v.hours_by_year && Object.keys(v.hours_by_year).length > 0) {
      const years = Object.keys(v.hours_by_year).sort((a, b) => (parseInt(a, 10) || 0) - (parseInt(b, 10) || 0));
      const lastIdx = years.length - 1;
      years.forEach((y, idx) => {
        const yHoursStr = v.hours_by_year![y] || '0';
        result.push({
          year: y,
          hours: yHoursStr,
          minutes: hoursToMinutes(yHoursStr),
          start_date: idx === 0 ? (v.start_date || '') : '',
          finish_date: idx === lastIdx ? (v.finish_date || '') : '',
          seasons_watched: idx === 0 ? v.seasons_watched : undefined,
        });
      });
    } else {
      result.push(v);
    }
  }
  return result;
};

const getTabMediaAndStatus = (tab: TabKey): { mediaType: MediaType; status: WatchStatus } => {
  switch (tab) {
    case 'movie_watched': return { mediaType: 'movie', status: 'visto' };
    case 'movie_pending': return { mediaType: 'movie', status: 'pendiente' };
    case 'series_watched': return { mediaType: 'series', status: 'visto' };
    case 'series_pending': return { mediaType: 'series', status: 'pendiente' };
    default: return { mediaType: 'movie', status: 'visto' };
  }
};

const getTabForItem = (item: WatchItem): TabKey => {
  if (item.media_type === 'series') {
    return item.status === 'pendiente' ? 'series_pending' : 'series_watched';
  }
  return item.status === 'pendiente' ? 'movie_pending' : 'movie_watched';
};

const isWatchedTab = (tab: TabKey) => tab === 'movie_watched' || tab === 'series_watched';
const isPendingTab = (tab: TabKey) => tab === 'movie_pending' || tab === 'series_pending';

// --- COMPONENTES UI ---
const MyInput = ({ placeholder, val, onChange, onClear, keyboard = 'default', multiline = false, style = {}, onFocus, onBlur }: any) => (
  <View style={[styles.input, style, { padding: 0, flexDirection: 'row', alignItems: multiline ? 'flex-start' : 'center', paddingRight: 10 }]}>
    <TextInput
      style={[{ flex: 1, color: THEME.colors.text, padding: 14 }, multiline ? { height: 100, textAlignVertical: 'top' } : {}]}
      placeholder={placeholder}
      placeholderTextColor={THEME.colors.placeholder}
      value={val}
      onChangeText={onChange}
      onFocus={onFocus}
      onBlur={onBlur}
      keyboardType={keyboard}
      multiline={multiline}
    />
    {val && val.length > 0 && (
      <TouchableOpacity onPress={onClear} style={{ marginLeft: 5, marginTop: multiline ? 14 : 0 }}>
        <Ionicons name="close-circle" size={20} color={THEME.colors.textMuted} />
      </TouchableOpacity>
    )}
  </View>
);

const Selector = ({ options, selected, onSelect }: any) => (
  <View style={styles.selectorContainer}>
    {options.map((opt: string) => {
      const isTier = TIER_ORDER.includes(opt);
      const activeColor = isTier ? getTierColor(opt) : THEME.colors.accent;
      const isActive = selected === opt;
      return (
        <TouchableOpacity
          key={opt}
          style={[styles.selectorBtn, isActive && { backgroundColor: activeColor, borderColor: activeColor }]}
          onPress={() => onSelect(opt)}
        >
          <Text
            style={[
              styles.selectorText,
              { fontFamily: THEME.fonts.retro, fontWeight: 'normal', fontSize: 10 },
              isActive ? { color: THEME.colors.input } : {},
            ]}
          >
            {opt}
          </Text>
        </TouchableOpacity>
      );
    })}
  </View>
);

const MultiSelect = ({ label, options, selectedValues, onToggle, onAddOption, onRemoveOption, onConfirmRemove, onAutoAssign, loadingAuto, nonRemovableOptions = [] }: any) => {
  const [newOption, setNewOption] = useState('');
  const handleAdd = () => {
    if (newOption.trim().length > 0) {
      onAddOption(newOption.trim());
      setNewOption('');
    }
  };
  return (
    <View style={{ marginBottom: 15 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 8 }}>
        <Text style={[styles.label, { marginBottom: 0, marginRight: 10 }]}>{label}</Text>
        {onAutoAssign && (
          <TouchableOpacity
            style={{ backgroundColor: THEME.colors.accent, borderRadius: 12, width: 30, height: 30, justifyContent: 'center', alignItems: 'center' }}
            onPress={onAutoAssign}
            disabled={loadingAuto}
          >
            {loadingAuto ? <ActivityIndicator size="small" color={THEME.colors.input} /> : <Text style={{ fontSize: 14 }}>🪄</Text>}
          </TouchableOpacity>
        )}
      </View>

      <View style={styles.selectorContainer}>
        {options.map((opt: string) => {
          const isSelected = selectedValues.includes(opt);
          const isProtected = nonRemovableOptions && nonRemovableOptions.includes(opt);
          return (
            <TouchableOpacity
              key={opt}
              style={[styles.chipBtn, isSelected && styles.chipBtnActive]}
              onPress={() => onToggle(opt)}
              onLongPress={() => {
                if (isProtected) return;
                if (onConfirmRemove) {
                  onConfirmRemove(opt, () => onRemoveOption(opt));
                } else {
                  onRemoveOption(opt);
                }
              }}
            >
              <Text style={[styles.chipText, isSelected && styles.chipTextActive]}>{opt}</Text>
            </TouchableOpacity>
          );
        })}
        <View style={styles.addChipContainer}>
          <TextInput
            style={styles.addChipInput}
            placeholder="Otro..."
            placeholderTextColor={THEME.colors.placeholder}
            value={newOption}
            onChangeText={setNewOption}
            onSubmitEditing={handleAdd}
          />
          <TouchableOpacity onPress={handleAdd} style={styles.addChipBtn}>
            <Ionicons name="add" size={16} color={THEME.colors.accent} />
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );
};

// --- COMPONENTE PODIO (TOP 6) ---
const Podium = ({ items, mode = 'views' }: { items: any[]; mode?: 'views' | 'tier' }) => {
  const first = items[0];
  const second = items[1];
  const third = items[2];
  const nextThree = [items[3], items[4], items[5]].filter(Boolean);

  const renderBadgeContent = (item: any, fontSize = 11) => {
    if (mode === 'tier') {
      const tierLabel = item.tier || 'Sin Tier';
      const tierColor = getTierColor(item.tier);
      return (
        <Text style={{ fontSize: Math.max(8, fontSize - 2), fontWeight: '900', color: tierColor }} numberOfLines={1}>
          {tierLabel}
        </Text>
      );
    }
    return <Text style={[styles.newPodiumHours, fontSize !== 11 && { fontSize }]}>{item.relevantViews || 1}x</Text>;
  };

  const renderItemOnStep = (item: any, positionStyle: any) => {
    if (!item) return null;
    return (
      <View style={[styles.gameOverlayContainer, positionStyle]}>
        <View style={styles.hoursBadge}>{renderBadgeContent(item, 11)}</View>
        {item.cover_url ? (
          <Image source={{ uri: item.cover_url }} style={styles.newPodiumCover} />
        ) : (
          <View style={[styles.newPodiumCover, { backgroundColor: THEME.colors.cardDark, justifyContent: 'center', alignItems: 'center' }]}>
            <Text style={{ fontSize: 8, color: THEME.colors.textMuted }}>SIN FOTO</Text>
          </View>
        )}
      </View>
    );
  };

  return (
    <View style={{ width: '100%', alignItems: 'center' }}>
      <View style={styles.newPodiumContainer}>
        <Image source={podiumPixelImg} style={styles.podiumBackgroundImage} resizeMode="contain" />
        {renderItemOnStep(second, styles.posRank2)}
        {renderItemOnStep(first, styles.posRank1)}
        {renderItemOnStep(third, styles.posRank3)}
      </View>
      {nextThree.length > 0 && (
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', width: '100%', marginTop: 18, paddingHorizontal: 2, gap: 6 }}>
          {[items[3], items[4], items[5]].map((item, idx) => {
            const rank = idx + 4;
            if (!item) return <View key={rank} style={{ flex: 1 }} />;
            return (
              <View
                key={item.id || rank}
                style={{
                  flex: 1,
                  backgroundColor: THEME.colors.cardDark,
                  borderRadius: 10,
                  paddingVertical: 8,
                  paddingHorizontal: 5,
                  borderWidth: 1,
                  borderColor: THEME.colors.border,
                  alignItems: 'center',
                }}
              >
                <View
                  style={{
                    backgroundColor: THEME.colors.accentSoft,
                    borderRadius: 6,
                    paddingHorizontal: 6,
                    paddingVertical: 2,
                    marginBottom: 6,
                    borderWidth: 1,
                    borderColor: THEME.colors.accent,
                  }}
                >
                  <Text style={{ fontSize: 10, color: THEME.colors.accent, fontFamily: THEME.fonts.retro, fontWeight: 'normal' }}>
                    #{rank}
                  </Text>
                </View>

                <View style={{ width: 44, height: 60, borderRadius: 6, overflow: 'hidden', marginBottom: 6, position: 'relative', backgroundColor: THEME.colors.input }}>
                  {item.cover_url ? (
                    <Image source={{ uri: item.cover_url }} style={{ width: '100%', height: '100%', resizeMode: 'cover' }} />
                  ) : (
                    <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: THEME.colors.card }}>
                      <Text style={{ fontSize: 7, color: THEME.colors.textMuted }}>SIN FOTO</Text>
                    </View>
                  )}
                  <View style={{ position: 'absolute', top: 2, right: 2, backgroundColor: 'rgba(0,0,0,0.75)', paddingHorizontal: 4, paddingVertical: 1, borderRadius: 4 }}>
                    {renderBadgeContent(item, 9)}
                  </View>
                </View>

                <Text style={{ color: THEME.colors.text, fontSize: 10, fontWeight: 'bold', textAlign: 'center', width: '100%' }} numberOfLines={1}>
                  {item.title}
                </Text>
              </View>
            );
          })}
        </View>
      )}
    </View>
  );
};

const getItemHeight = (item: FlatListItem | null | undefined, tab: TabKey, showDescPendiente = false, showDescTier = false): number => {
  if (!item) return 0;
  if (item.type === 'header' || item.type === 'footer_btn') return 45;
  if (item.type === 'item') {
    const isDescEnabled = (isPendingTab(tab) && showDescPendiente) || (isWatchedTab(tab) && showDescTier);
    if (isDescEnabled && item.data?.comment) {
      const hasLines = item.data.comment.split('\n').map((l) => l.trim()).filter((l) => l.length > 0).length > 0;
      if (hasLines) return 135;
    }
  }
  return ITEM_HEIGHT;
};

const calculateItemOffset = (data: FlatListItem[] | null | undefined, targetIndex: number, tab: TabKey, showDescPendiente = false, showDescTier = false): number => {
  if (!data) return 0;
  let offset = 0;
  const maxIdx = Math.min(targetIndex, data.length);
  for (let i = 0; i < maxIdx; i++) {
    offset += getItemHeight(data[i], tab, showDescPendiente, showDescTier);
  }
  return offset;
};

interface WatchListItemProps {
  item: FlatListItem;
  isDragDisabled: boolean;
  activeFilter: FilterState;
  currentTab: TabKey;
  sortMode: string;
  listCovers: { [key: string]: number };
  showDescTier: boolean;
  showDescPendiente: boolean;
  toggleSection: (s: string) => void;
  toggleExpandedList: (s: string) => void;
  handleSetListCover: (l: string, id: number) => void;
  handleLocateItem: (id: string) => void;
  handleEditItem: (w: WatchItem) => void;
  handleDeleteItem: (id: number) => void;
}

const WatchListItem = React.memo(
  ({
    item,
    isDragDisabled,
    activeFilter,
    currentTab,
    sortMode,
    listCovers,
    showDescTier,
    showDescPendiente,
    toggleSection,
    toggleExpandedList,
    handleSetListCover,
    handleLocateItem,
    handleEditItem,
    handleDeleteItem,
  }: WatchListItemProps) => {
    const drag = useReorderableDrag();

    if (item.type === 'header') {
      const headerColor = getTierColor(item.sectionKey!);
      return (
        <View style={{ width, height: 45, justifyContent: 'center', backgroundColor: 'transparent' }}>
          <TouchableOpacity
            style={[styles.sectionHeaderContainer, { height: '100%', alignItems: 'center', justifyContent: 'center', marginTop: 0, paddingVertical: 0 }]}
            onPress={() => toggleSection(item.sectionKey!)}
          >
            <Text style={{ fontSize: 18, color: THEME.colors.accent, marginRight: 8 }}>{item.isCollapsed ? '▶' : '▼'}</Text>
            <Text style={[styles.sectionHeaderTitle, { color: headerColor, fontSize: 16 }]}>{item.title}</Text>
          </TouchableOpacity>
        </View>
      );
    }

    if (item.type === 'footer_btn') {
      return (
        <View style={{ width, height: 45, justifyContent: 'center' }}>
          <TouchableOpacity
            style={{ width: width - 40, alignSelf: 'center', paddingVertical: 8, backgroundColor: 'rgba(255,255,255,0.08)', borderRadius: 12, alignItems: 'center' }}
            onPress={() => toggleExpandedList(item.sectionKey!)}
          >
            <Text style={{ color: THEME.colors.textMuted, fontSize: 12, fontWeight: 'bold' }}>
              {item.isExpanded ? '▲ Mostrar menos' : `▼ Mostrar más (${item.remainingCount})`}
            </Text>
          </TouchableOpacity>
        </View>
      );
    }

    const media = item.data!;
    const expandedViewings = expandViewingsForLogic(media.viewings);
    const viewingCount = Array.isArray(media.viewings) ? media.viewings.length : 0;

    let displayYear: string | number | null = null;
    if (expandedViewings.length > 0) {
      const knownYears = expandedViewings.filter((v) => isValidYearString(v.year));
      if (knownYears.length > 0) displayYear = knownYears[knownYears.length - 1].year;
      else if (expandedViewings.some((v) => isUnknownViewing(v))) displayYear = 'Desc.';
    } else if (media.finish_year) {
      displayYear = media.finish_year;
    }

    const borderColor = isWatchedTab(currentTab) ? getTierColor(media.tier || 'Sin Tier') : THEME.colors.none;

    const cleanComment = media.comment
      ? media.comment
          .split('\n')
          .map((line) => line.trim())
          .filter((line) => line.length > 0)
          .join('\n')
      : '';

    const isDescEnabled = (isPendingTab(currentTab) && showDescPendiente) || (isWatchedTab(currentTab) && showDescTier);
    const showDescription = isDescEnabled && cleanComment.length > 0;
    const cardHeight = showDescription ? 135 : ITEM_HEIGHT;

    return (
      <View style={{ width, height: cardHeight }}>
        <View
          style={[
            styles.card,
            {
              borderColor,
              borderWidth: 4,
              height: cardHeight - 12,
              justifyContent: 'center',
            },
          ]}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            {activeFilter && activeFilter.type === 'list' ? (
              <TouchableOpacity style={styles.reorderHandle} onPress={() => handleSetListCover(activeFilter.value as string, media.id)}>
                <Ionicons
                  name="image-outline"
                  size={20}
                  color={listCovers[activeFilter.value as string] === media.id ? THEME.colors.accent : THEME.colors.placeholder}
                />
              </TouchableOpacity>
            ) : (
              <TouchableOpacity
                style={styles.reorderHandle}
                onLongPress={isDragDisabled ? undefined : drag}
                delayLongPress={100}
                activeOpacity={isDragDisabled ? 1 : 0.7}
              >
                <Ionicons name="grid" size={20} color={isDragDisabled ? THEME.colors.border : THEME.colors.accent} />
              </TouchableOpacity>
            )}

            {media.cover_url ? (
              <ExpoImage
                source={{ uri: getListThumbnailUrl(media.cover_url) }}
                style={styles.coverImage}
                contentFit="cover"
                cachePolicy="memory-disk"
                recyclingKey={String(media.id)}
                transition={0}
              />
            ) : (
              <View style={styles.placeholderImage}>
                <Text style={{ fontSize: 10, color: THEME.colors.textMuted }}>FOTO</Text>
              </View>
            )}

            <View style={{ flex: 1, marginLeft: 10 }}>
              <Text style={styles.cardTitle} numberOfLines={1}>
                {media.title}
              </Text>
              {showDescription && (
                <Text style={[styles.cardSub, { color: THEME.colors.textMuted, fontSize: 11, fontStyle: 'italic', marginVertical: 2 }]} numberOfLines={3}>
                  {cleanComment}
                </Text>
              )}
              <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 2 }}>
                {media.genres && media.genres.length > 0 ? (
                  <Text style={[styles.cardDetail, { flex: 1 }]} numberOfLines={1}>
                    🏷️ {media.genres.join(', ')}
                  </Text>
                ) : (
                  <View style={{ flex: 1 }} />
                )}
              </View>

              {activeFilter &&
                activeFilter.type === 'cast' &&
                !Array.isArray(activeFilter.value) &&
                (() => {
                  const normTarget = normalizePersonSearch(activeFilter.value);
                  const matchedPerson = Array.isArray(media.credits)
                    ? media.credits.find((c) => normalizePersonSearch(c.name).includes(normTarget))
                    : null;
                  if (!matchedPerson) return null;
                  return (
                    <Text style={[styles.cardDetail, { color: THEME.colors.accent, fontSize: 10.5, marginTop: 2 }]} numberOfLines={1}>
                      👥 {matchedPerson.name}
                      {matchedPerson.role ? ` (${matchedPerson.role})` : ''}
                    </Text>
                  );
                })()}

              {activeFilter &&
                activeFilter.type === 'saga' &&
                !Array.isArray(activeFilter.value) &&
                !!media.saga && (
                  <Text style={[styles.cardDetail, { color: THEME.colors.accent, fontSize: 10.5, marginTop: 2 }]} numberOfLines={1}>
                    📚 {media.saga}
                  </Text>
                )}

              {media.status === 'pendiente' && !!media.release_date && (
                <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 3 }}>
                  <Text style={[styles.cardDetail, { color: THEME.colors.accent, fontWeight: 'bold' }]} numberOfLines={1}>
                    🚀 Estreno: {formatReleaseDateDisplay(media.release_date)}
                  </Text>
                </View>
              )}

              {media.status === 'visto' &&
                (() => {
                  let hoursText = '';
                  let isSplitHours = false;
                  if (activeFilter && activeFilter.type === 'year' && !Array.isArray(activeFilter.value)) {
                    let yearMins = 0;
                    if (expandedViewings.length > 0) {
                      expandedViewings.forEach((v) => {
                        if (v.year === activeFilter.value) yearMins += viewingToMinutes(v);
                      });
                    } else if (media.finish_year === parseInt(activeFilter.value, 10)) {
                      yearMins = hoursToMinutes(media.hours);
                    }
                    const totalMins = hoursToMinutes(media.hours) || yearMins || 0;
                    if (yearMins === totalMins) hoursText = formatDurationHM(totalMins);
                    else {
                      hoursText = `${formatDurationHM(yearMins)}/${formatDurationHM(totalMins)}`;
                      isSplitHours = true;
                    }
                  } else if (sortMode === 'year' && item.type === 'item' && item.sectionKey) {
                    let yearMins = 0;
                    if (item.sectionKey === 'Sin Año') {
                      yearMins = hoursToMinutes(media.hours);
                    } else if (expandedViewings.length > 0) {
                      expandedViewings.forEach((v) => {
                        if (v.year === item.sectionKey) yearMins += viewingToMinutes(v);
                      });
                    } else if (media.finish_year === parseInt(item.sectionKey, 10)) {
                      yearMins = hoursToMinutes(media.hours);
                    }
                    const totalMins = hoursToMinutes(media.hours) || yearMins || 0;
                    if (yearMins === totalMins) hoursText = formatDurationHM(totalMins);
                    else {
                      hoursText = `${formatDurationHM(yearMins)}/${formatDurationHM(totalMins)}`;
                      isSplitHours = true;
                    }
                  } else {
                    const totalMins = hoursToMinutes(media.hours);
                    hoursText = formatDurationHM(totalMins, '- ');
                  }

                  const yearBadge =
                    sortMode === 'year' && item.type === 'item' && item.sectionKey
                      ? `| 📅 ${item.sectionKey}`
                      : displayYear
                      ? `| 📅 ${displayYear}`
                      : '';
                  const rewatchBadge = viewingCount > 1 ? ` · ${viewingCount}x` : '';

                  return (
                    <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'nowrap', marginTop: 2 }}>
                      <Text style={[styles.cardHighlight, isSplitHours && { fontSize: 10.5 }, { flexShrink: 1 }]} numberOfLines={1}>
                        🕒 {hoursText} {yearBadge}
                        {rewatchBadge}
                      </Text>
                    </View>
                  );
                })()}
            </View>

            <View style={styles.actionsColumn}>
              <TouchableOpacity style={[styles.actionBtn, styles.editBtn]} onPress={() => handleEditItem(media)}>
                <Ionicons name="pencil" size={16} color={THEME.colors.input} />
              </TouchableOpacity>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                {activeFilter && (
                  <TouchableOpacity style={[styles.actionBtn, { backgroundColor: THEME.colors.d }]} onPress={() => handleLocateItem(media.id.toString())}>
                    <Ionicons name="locate-outline" size={16} color={THEME.colors.input} />
                  </TouchableOpacity>
                )}
                <TouchableOpacity style={[styles.actionBtn, styles.deleteBtn]} onPress={() => handleDeleteItem(media.id)}>
                  <Ionicons name="close" size={16} color="#9b1c31" />
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </View>
      </View>
    );
  },
  (prev, next) => {
    if (prev.item.type !== next.item.type) return false;
    if (prev.item.type === 'header' && next.item.type === 'header') {
      return prev.item.isCollapsed === next.item.isCollapsed && prev.item.title === next.item.title;
    }
    if (prev.item.type === 'footer_btn' && next.item.type === 'footer_btn') {
      return prev.item.isExpanded === next.item.isExpanded && prev.item.remainingCount === next.item.remainingCount;
    }
    if (prev.item.type === 'item' && next.item.type === 'item') {
      if (prev.item.data !== next.item.data) return false;
    }
    if (prev.isDragDisabled !== next.isDragDisabled) return false;
    if (prev.currentTab !== next.currentTab) return false;
    if (prev.sortMode !== next.sortMode) return false;
    if (prev.showDescTier !== next.showDescTier) return false;
    if (prev.showDescPendiente !== next.showDescPendiente) return false;
    if (prev.activeFilter !== next.activeFilter) return false;
    if (prev.listCovers !== next.listCovers && next.activeFilter && next.activeFilter.type === 'list') return false;
    return true;
  }
);

const TierListExport = React.memo(
  ({
    items,
    mediaType,
    viewShotRef,
  }: {
    items: WatchItem[];
    mediaType: MediaType;
    viewShotRef: any;
  }) => {
    const tiersToRender = TIER_ORDER.filter((t) => t !== 'Abandonadas' && t !== 'Sin Tier');
    const titleLabel = mediaType === 'series' ? 'MY SERIES TIER LIST' : 'MY MOVIES TIER LIST';

    return (
      <ViewShot ref={viewShotRef} options={{ format: 'png', quality: 1 }}>
        <View style={{ width: 900, backgroundColor: '#1a0a10', padding: 10 }}>
          <View style={{ marginBottom: 10, alignItems: 'center' }}>
            <Text style={{ color: '#fff', fontSize: 24, fontFamily: THEME.fonts.retro, fontWeight: 'normal', marginBottom: 5 }}>
              {titleLabel}
            </Text>
            <Text style={{ color: THEME.colors.textMuted, fontSize: 12 }}>Generated by WatchTracker</Text>
          </View>
          {tiersToRender.map((tier) => {
            const tierItems = items
              .filter((w) => w.tier === tier && w.status === 'visto' && w.media_type === mediaType)
              .sort((a, b) => (a.tier_rank || 0) - (b.tier_rank || 0));
            const color = getTierColor(tier);

            return (
              <View key={tier} style={{ flexDirection: 'row', marginBottom: 2, minHeight: 80 }}>
                <View style={{ width: 80, backgroundColor: color, justifyContent: 'center', alignItems: 'center', marginRight: 2 }}>
                  <Text style={{ fontSize: 32, fontWeight: '900', color: '#000' }}>{tier}</Text>
                </View>
                <View style={{ flex: 1, backgroundColor: '#281018', padding: 5, flexDirection: 'row', flexWrap: 'wrap', gap: 5 }}>
                  {tierItems.map((w) => (
                    <View key={w.id} style={{ width: 60, height: 85 }}>
                      {w.cover_url ? (
                        <Image source={{ uri: w.cover_url }} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
                      ) : (
                        <View style={{ flex: 1, backgroundColor: '#36131f', justifyContent: 'center', alignItems: 'center' }}>
                          <Text style={{ fontSize: 8, color: THEME.colors.textMuted, textAlign: 'center' }}>{w.title.substring(0, 10)}</Text>
                        </View>
                      )}
                    </View>
                  ))}
                  {tierItems.length === 0 && <View style={{ width: '100%', height: '100%' }} />}
                </View>
              </View>
            );
          })}
        </View>
      </ViewShot>
    );
  }
);

export default function App() {
  const [fontsLoaded] = useFonts({
    PressStart2P_400Regular,
  });

  const [items, setItems] = useState<WatchItem[]>([]);

  // 🔐 AUTH
  const [currentUser, setCurrentUser] = useState<string | null>(null);
  const [isAuthChecking, setIsAuthChecking] = useState(true);
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [authUsername, setAuthUsername] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [showAuthPassword, setShowAuthPassword] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [changePassModalVisible, setChangePassModalVisible] = useState(false);
  const [currentPassInput, setCurrentPassInput] = useState('');
  const [newPassInput, setNewPassInput] = useState('');
  const [showChangePass, setShowChangePass] = useState(false);
  const [changePassLoading, setChangePassLoading] = useState(false);
  const [changePassError, setChangePassError] = useState<string | null>(null);

  // 🧭 NAVIGATION & UI MODALS
  const [currentTab, setCurrentTab] = useState<TabKey>('movie_watched');
  const [lastWatchedMedia, setLastWatchedMedia] = useState<MediaType>('movie');
  const [modalVisible, setModalVisible] = useState(false);
  const [searchModalVisible, setSearchModalVisible] = useState(false);
  const [deleteConfirmVisible, setDeleteConfirmVisible] = useState(false);
  const [itemIdToDelete, setItemIdToDelete] = useState<number | null>(null);
  const [activeFilter, setActiveFilter] = useState<FilterState>(null);
  const [searchType, setSearchType] = useState<'name' | 'year' | 'genre' | 'cast' | 'saga'>('name');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedSearchYear, setSelectedSearchYear] = useState<string>(new Date().getFullYear().toString());
  const [selectedSearchGenres, setSelectedSearchGenres] = useState<string[]>([]);

  // 🔄 OTA & CHANGELOG
  const [isCheckingOTA, setIsCheckingOTA] = useState(false);
  const [otaDownloaded, setOtaDownloaded] = useState(false);
  const [changelogModalVisible, setChangelogModalVisible] = useState(false);

  // 📊 STATS FILTERS
  const [statYear, setStatYear] = useState('Histórico');
  const [statsMediaFilter, setStatsMediaFilter] = useState<'all' | 'movie' | 'series'>('all');
  const [podiumSortMode, setPodiumSortMode] = useState<'views' | 'tier'>('views');

  // 🔃 SORT & CATEGORY ORDER
  const [sortMode, setSortMode] = useState<'tier' | 'year' | 'hours'>('tier');
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('desc');
  const [sortModalVisible, setSortModalVisible] = useState(false);
  const [categoryOrderModalVisible, setCategoryOrderModalVisible] = useState(false);
  const [settingsModalVisible, setSettingsModalVisible] = useState(false);

  // 🤖 AUTOMATIZACIONES TMDB & VISUALIZACIÓN
  const [autoGenreEnabled, setAutoGenreEnabled] = useState(true);
  const [autoSummaryEnabled, setAutoSummaryEnabled] = useState(true);
  const [autoDurationEnabled, setAutoDurationEnabled] = useState(true);
  const [showDescTier, setShowDescTier] = useState(false);
  const [showDescPendiente, setShowDescPendiente] = useState(false);

  // 📅 ORDEN POR AÑO & NOTIFICACIONES
  const [yearOrders, setYearOrders] = useState<{ [key: string]: number[] }>({});
  const newlyAddedViewingYears = useRef<Set<string>>(new Set());
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [notificationsModalVisible, setNotificationsModalVisible] = useState(false);

  // 📅 SELECTOR FECHA DE ESTRENO (PENDIENTES)
  const [datePickerVisible, setDatePickerVisible] = useState(false);
  const [pickerDay, setPickerDay] = useState('01');
  const [pickerMonth, setPickerMonth] = useState('01');
  const [pickerYear, setPickerYear] = useState(new Date().getFullYear().toString());
  const dayScrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const monthScrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const yearScrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);

  const daysList = useMemo(() => ['X', ...Array.from({ length: 31 }, (_, i) => String(i + 1).padStart(2, '0'))], []);
  const monthsList = useMemo(
    () => [
      { num: 'X', label: 'Desc.' },
      { num: '01', label: '01 - Ene' },
      { num: '02', label: '02 - Feb' },
      { num: '03', label: '03 - Mar' },
      { num: '04', label: '04 - Abr' },
      { num: '05', label: '05 - May' },
      { num: '06', label: '06 - Jun' },
      { num: '07', label: '07 - Jul' },
      { num: '08', label: '08 - Ago' },
      { num: '09', label: '09 - Sep' },
      { num: '10', label: '10 - Oct' },
      { num: '11', label: '11 - Nov' },
      { num: '12', label: '12 - Dic' },
    ],
    []
  );
  const yearsList = useMemo(() => {
    const list: string[] = [];
    for (let y = 2035; y >= 1950; y--) list.push(y.toString());
    return list;
  }, []);

  // LISTAS Y CATEGORÍAS
  const [editingId, setEditingId] = useState<number | null>(null);
  const [collapsedSections, setCollapsedSections] = useState<{ [key: string]: boolean }>({});
  const [expandedLists, setExpandedLists] = useState<{ [key: string]: boolean }>({});
  const [loading, setLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [genreOptions, setGenreOptions] = useState(INITIAL_GENRES);
  const [listOptions, setListOptions] = useState<string[]>([]);
  const [listsModalVisible, setListsModalVisible] = useState(false);
  const [listCovers, setListCovers] = useState<{ [key: string]: number }>({});
  const [priorityOptions, setPriorityOptions] = useState(INITIAL_PRIORITIES);

  // TMDB SUGERENCIAS
  const [suggestions, setSuggestions] = useState<TMDBSearchSuggestion[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [loadingSuggestions, setLoadingSuggestions] = useState(false);
  const [loadingDetails, setLoadingDetails] = useState(false);
  const searchTimeout = useRef<any>(null);
  const isDragUpdate = useRef(false);

  // VECES VISTA (FORM)
  const [viewYear, setViewYear] = useState('');
  const [viewHoursH, setViewHoursH] = useState('');
  const [viewHoursM, setViewHoursM] = useState('');
  const [viewStart, setViewStart] = useState('');
  const [viewEnd, setViewEnd] = useState('');
  const [movieViewDate, setMovieViewDate] = useState<string>(getTodayDateString());
  const [viewDateUnknown, setViewDateUnknown] = useState(false);
  const [viewSeasonsWatched, setViewSeasonsWatched] = useState('');
  const [viewWatchedEpisodes, setViewWatchedEpisodes] = useState<{ [season: string]: number[] }>({});
  const [viewCustomSeasons, setViewCustomSeasons] = useState<CustomSeasonDef[]>([]);
  const [viewYearBreaks, setViewYearBreaks] = useState<{ [toYear: string]: YearBreakMarker }>({});
  const [editingViewingIdx, setEditingViewingIdx] = useState<number | null>(null);
  const [viewAdvanced, setViewAdvanced] = useState(false);
  const [advHMByYear, setAdvHMByYear] = useState<{ [year: string]: { h: string; m: string } }>({});

  // SELECTOR DE EPISODIOS (SERIES)
  const [episodeModalVisible, setEpisodeModalVisible] = useState(false);
  const [seriesStructure, setSeriesStructure] = useState<TMDBSeriesStructure | null>(null);
  const [loadingSeriesStructure, setLoadingSeriesStructure] = useState(false);
  const [loadingSeasonNum, setLoadingSeasonNum] = useState<number | null>(null);
  const [expandedEpisodeSeasons, setExpandedEpisodeSeasons] = useState<{ [season: number]: boolean }>({ 1: true });
  const [draftWatchedEpisodes, setDraftWatchedEpisodes] = useState<{ [season: string]: number[] }>({});
  const [episodeCustomMode, setEpisodeCustomMode] = useState(false);
  const [customSeasons, setCustomSeasons] = useState<CustomSeasonDef[]>([]);
  const [draftCustomHoursH, setDraftCustomHoursH] = useState('');
  const [draftCustomHoursM, setDraftCustomHoursM] = useState('');
  const [draftYearBreaks, setDraftYearBreaks] = useState<{ [toYear: string]: YearBreakMarker }>({});
  const [activeBreakYear, setActiveBreakYear] = useState<string>('');

  // FECHA VECES VISTA (PELÍCULA / AVANZADO SERIES)
  const [viewDatePickerVisible, setViewDatePickerVisible] = useState(false);
  const [viewDateTarget, setViewDateTarget] = useState<'start' | 'end' | 'movie'>('start');
  const [viewPickerDay, setViewPickerDay] = useState('01');
  const [viewPickerMonth, setViewPickerMonth] = useState('01');
  const [viewPickerYear, setViewPickerYear] = useState(new Date().getFullYear().toString());
  const viewDayScrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const viewMonthScrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const viewYearScrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const formScrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const notesFocusedRef = useRef(false);
  const mediaTypeRef = useRef<MediaType>('movie');
  const [keyboardHeight, setKeyboardHeight] = useState(0);

  // RULETA Y TIER EXPORT
  const [rouletteVisible, setRouletteVisible] = useState(false);
  const [rouletteSpinning, setRouletteSpinning] = useState(false);
  const [rouletteSettingsOpen, setRouletteSettingsOpen] = useState(false);
  const [rouletteExcludedCategories, setRouletteExcludedCategories] = useState<string[]>([]);
  const rouletteSelectableCategories = useMemo(() => priorityOptions.filter((cat) => cat !== 'Viendo'), [priorityOptions]);
  const [winnerModalVisible, setWinnerModalVisible] = useState(false);
  const [winnerItem, setWinnerItem] = useState<WatchItem | null>(null);
  const [previewVisible, setPreviewVisible] = useState(false);
  const [previewUri, setPreviewUri] = useState<string | null>(null);
  const [previewAspect, setPreviewAspect] = useState<number>(1);
  const [isExportingTierList, setIsExportingTierList] = useState(false);

  const viewShotRef = useRef(null);
  const flatListRef = useRef<any>(null);
  const positionScrollViewRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const [pendingLocateId, setPendingLocateId] = useState<string | null>(null);
  const pendingLocateIdRef = useRef<string | null>(null);
  const locatingTargetSectionRef = useRef<string>('');
  const listLayoutHeightRef = useRef<number>(0);

  const spinValue = useRef(new Animated.Value(0)).current;
  const [fetchingCover, setFetchingCover] = useState(false);
  const [fetchingGenres, setFetchingGenres] = useState(false);
  const [fetchingSummary, setFetchingSummary] = useState(false);
  const [showReviewInput, setShowReviewInput] = useState(false);
  const [showCreditsSection, setShowCreditsSection] = useState(false);
  const [fetchingCredits, setFetchingCredits] = useState(false);
  const [repartoModalVisible, setRepartoModalVisible] = useState(false);
  const [repartoModalSearch, setRepartoModalSearch] = useState('');
  const [fullTmdbCredits, setFullTmdbCredits] = useState<TMDBCreditPerson[] | null>(null);
  const [loadingFullTmdbCredits, setLoadingFullTmdbCredits] = useState(false);
  const [newCreditName, setNewCreditName] = useState('');
  const [newCreditKind, setNewCreditKind] = useState<'director' | 'cast'>('cast');
  const [showAddCreditForm, setShowAddCreditForm] = useState(false);
  const [sagaModalVisible, setSagaModalVisible] = useState(false);
  const [sagaModalSearch, setSagaModalSearch] = useState('');
  const [tmdbSuggestedSaga, setTmdbSuggestedSaga] = useState<string | null>(null);
  const [listPickerModalVisible, setListPickerModalVisible] = useState(false);
  const [listPickerSearch, setListPickerSearch] = useState('');

  const [appDialog, setAppDialog] = useState<AppDialogState>({
    visible: false,
    title: '',
    buttons: [],
  });
  const closeAppDialog = () => setAppDialog((prev) => ({ ...prev, visible: false }));
  const showAppDialog = (
    title: string,
    message?: string,
    buttons?: AppDialogButton[],
    options?: { tone?: 'accent' | 'danger'; person?: AppDialogState['person'] }
  ) => {
    const resolvedButtons: AppDialogButton[] =
      buttons && buttons.length > 0 ? buttons : [{ text: 'Entendido', style: 'primary' }];
    const inferredTone: 'accent' | 'danger' =
      options?.tone ||
      (resolvedButtons.some((b) => b.style === 'destructive') ? 'danger' : 'accent');
    setAppDialog({
      visible: true,
      title,
      message,
      tone: inferredTone,
      person: options?.person,
      buttons: resolvedButtons,
    });
  };

  const [formData, setFormData] = useState<any>({
    title: '',
    media_type: 'movie',
    status: 'visto',
    cover_url: '',
    genres: '',
    lists: '',
    tier: '',
    hours: '',
    duration_minutes: null,
    total_seasons: null,
    total_episodes: null,
    tmdb_id: null,
    saga: '',
    credits: [] as TMDBCreditPerson[],
    finish_year: '',
    play_priority: '',
    comment: '',
    review: '',
    viewings: [],
    release_date: '',
  });

  const [conflictModalVisible, setConflictModalVisible] = useState(false);
  const titleConflict = useMemo(() => checkTitleConflicts(formData.title, items, editingId), [formData.title, items, editingId]);

  const [insertMode, setInsertMode] = useState<'end' | 'start' | 'manual' | 'keep'>('end');
  const [insertAfterId, setInsertAfterId] = useState<number | null>(null);
  const [positionSelectorVisible, setPositionSelectorVisible] = useState(false);

  const availableYearsList = useMemo(() => {
    const yearsSet = new Set<string>();
    items.forEach((w) => {
      if (w.finish_year) yearsSet.add(w.finish_year.toString());
      expandViewingsForLogic(w.viewings).forEach((v) => {
        if (v.year) yearsSet.add(v.year.toString());
      });
    });
    const sorted = Array.from(yearsSet)
      .map((y) => parseInt(y, 10))
      .filter((y) => !isNaN(y))
      .sort((a, b) => b - a)
      .map((y) => y.toString());
    return sorted.length > 0 ? sorted : [new Date().getFullYear().toString()];
  }, [items]);

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const showSub = Keyboard.addListener(showEvent, (e) => {
      setKeyboardHeight(e.endCoordinates?.height || 0);
      if (notesFocusedRef.current) {
        setTimeout(() => formScrollRef.current?.scrollToEnd({ animated: true }), 120);
      }
    });
    const hideSub = Keyboard.addListener(hideEvent, () => setKeyboardHeight(0));
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  const viewYearsList = useMemo(() => {
    const currY = new Date().getFullYear();
    const arr: string[] = [];
    for (let y = 1970; y <= currY + 1; y++) arr.push(String(y));
    return arr;
  }, []);

  const parseViewingYearFromDate = (dateStr: string): number | null => {
    if (!dateStr) return null;
    const parts = dateStr.trim().split('/');
    if (parts.length === 3 && /^\d{4}$/.test(parts[2])) return parseInt(parts[2], 10);
    if (parts.length === 1 && /^\d{4}$/.test(parts[0])) return parseInt(parts[0], 10);
    return null;
  };

  const advancedYearsRange = useMemo(() => {
    if (!viewAdvanced) return [];
    const startY = parseViewingYearFromDate(viewStart);
    const endY = parseViewingYearFromDate(viewEnd);
    if (startY && endY) {
      const minY = Math.min(startY, endY);
      const maxY = Math.max(startY, endY);
      const span = Math.min(maxY - minY, 20);
      return Array.from({ length: span + 1 }, (_, i) => String(minY + i));
    }
    if (startY) return [String(startY)];
    if (endY) return [String(endY)];
    if (/^\d{4}$/.test(viewYear.trim())) return [viewYear.trim()];
    return [];
  }, [viewAdvanced, viewStart, viewEnd, viewYear]);

  const openDatePicker = () => {
    let d = '01';
    let m = '01';
    let y = new Date().getFullYear().toString();
    if (formData.release_date) {
      const comp = parseReleaseDateComponents(formData.release_date);
      if (comp) {
        d = comp.day === 'X' ? 'X' : comp.day.padStart(2, '0');
        m = comp.month === 'X' ? 'X' : comp.month.padStart(2, '0');
        y = comp.year;
      }
    } else {
      const now = new Date();
      d = String(now.getDate()).padStart(2, '0');
      m = String(now.getMonth() + 1).padStart(2, '0');
      y = now.getFullYear().toString();
    }
    if (m === 'X') d = 'X';
    setPickerDay(d);
    setPickerMonth(m);
    setPickerYear(y);
    setDatePickerVisible(true);
    setTimeout(() => {
      dayScrollRef.current?.scrollTo({ y: Math.max(0, daysList.indexOf(d)) * 50, animated: false });
      monthScrollRef.current?.scrollTo({ y: Math.max(0, monthsList.findIndex((item) => item.num === m)) * 50, animated: false });
      yearScrollRef.current?.scrollTo({ y: Math.max(0, yearsList.indexOf(y)) * 50, animated: false });
    }, 100);
  };

  const handleApplyDatePicker = () => {
    let d = pickerDay;
    const m = pickerMonth;
    if (m === 'X') d = 'X';
    updateField('release_date', `${d}/${m}/${pickerYear}`);
    setDatePickerVisible(false);
  };

  const handleClearDatePicker = () => {
    updateField('release_date', '');
    setDatePickerVisible(false);
  };

  const openViewDatePicker = (target: 'start' | 'end' | 'movie') => {
    setViewDateTarget(target);
    const existing = target === 'movie' ? movieViewDate : target === 'start' ? viewStart : viewEnd;
    const now = new Date();
    let d = String(now.getDate()).padStart(2, '0');
    let m = String(now.getMonth() + 1).padStart(2, '0');
    let y = String(now.getFullYear());

    if (existing) {
      const comp = parseReleaseDateComponents(existing);
      if (comp) {
        const candD = comp.day === 'X' ? 'X' : comp.day.padStart(2, '0');
        const candM = comp.month === 'X' ? 'X' : comp.month.padStart(2, '0');
        if (daysList.includes(candD)) d = candD;
        if (monthsList.some((item) => item.num === candM)) m = candM;
        if (viewYearsList.includes(comp.year)) y = comp.year;
      }
    }
    if (m === 'X') d = 'X';
    setViewPickerDay(d);
    setViewPickerMonth(m);
    setViewPickerYear(y);
    setViewDatePickerVisible(true);
    setTimeout(() => {
      viewDayScrollRef.current?.scrollTo({ y: Math.max(0, daysList.indexOf(d)) * 50, animated: false });
      viewMonthScrollRef.current?.scrollTo({ y: Math.max(0, monthsList.findIndex((item) => item.num === m)) * 50, animated: false });
      viewYearScrollRef.current?.scrollTo({ y: Math.max(0, viewYearsList.indexOf(y)) * 50, animated: false });
    }, 100);
  };

  const handleApplyViewDatePicker = () => {
    let d = viewPickerDay;
    const m = viewPickerMonth;
    if (m === 'X') d = 'X';
    const formatted = `${d}/${m}/${viewPickerYear}`;
    setViewDateUnknown(false);
    if (viewDateTarget === 'movie') {
      setMovieViewDate(formatted);
    } else if (viewDateTarget === 'start') {
      setViewStart(formatted);
      if (!viewYear) setViewYear(viewPickerYear);
    } else {
      setViewEnd(formatted);
      if (!viewYear) setViewYear(viewPickerYear);
    }
    setViewDatePickerVisible(false);
  };

  const handleClearViewDatePicker = () => {
    if (viewDateTarget === 'movie') setMovieViewDate(getTodayDateString());
    else if (viewDateTarget === 'start') setViewStart('');
    else setViewEnd('');
    setViewDatePickerVisible(false);
  };

  const onLayoutRootView = useCallback(async () => {
    if (fontsLoaded) {
      await SplashScreen.hideAsync();
    }
  }, [fontsLoaded]);

  useEffect(() => {
    const restoreSession = async () => {
      try {
        const stored = await AsyncStorage.getItem(AUTH_STORAGE_KEY);
        if (stored && stored.trim().length > 0) {
          setCurrentUser(stored.trim().toLowerCase());
        }
      } catch (e) {
        console.error('Error restoring session:', e);
      } finally {
        setIsAuthChecking(false);
      }
    };
    const loadSettings = async () => {
      try {
        const gVal = await AsyncStorage.getItem(SETTING_AUTO_GENRE_KEY);
        if (gVal !== null) setAutoGenreEnabled(JSON.parse(gVal));
        const sVal = await AsyncStorage.getItem(SETTING_AUTO_SUMMARY_KEY);
        if (sVal !== null) setAutoSummaryEnabled(JSON.parse(sVal));
        const dVal = await AsyncStorage.getItem(SETTING_AUTO_DURATION_KEY);
        if (dVal !== null) setAutoDurationEnabled(JSON.parse(dVal));
        const dtVal = await AsyncStorage.getItem(SETTING_SHOW_DESC_TIER_KEY);
        if (dtVal !== null) setShowDescTier(JSON.parse(dtVal));
        const dpVal = await AsyncStorage.getItem(SETTING_SHOW_DESC_PENDIENTE_KEY);
        if (dpVal !== null) setShowDescPendiente(JSON.parse(dpVal));
        const rExclVal = await AsyncStorage.getItem(ROULETTE_EXCLUDED_KEY);
        if (rExclVal !== null) setRouletteExcludedCategories(JSON.parse(rExclVal));
        const yoVal = await AsyncStorage.getItem(YEAR_ORDERS_STORAGE_KEY);
        if (yoVal !== null) setYearOrders(JSON.parse(yoVal));
        const notifVal = await AsyncStorage.getItem(NOTIFICATIONS_STORAGE_KEY);
        if (notifVal !== null) setNotifications(JSON.parse(notifVal));
        const lcVal = await AsyncStorage.getItem(LIST_COVERS_STORAGE_KEY);
        if (lcVal !== null) setListCovers(JSON.parse(lcVal));
      } catch (e) {
        console.error('Error loading settings:', e);
      }
    };
    restoreSession();
    loadSettings();
    checkOTAUpdates();
  }, []);

  useEffect(() => {
    if (currentUser) {
      fetchItems(currentUser);
    } else {
      setItems([]);
    }
  }, [currentUser]);

  useEffect(() => {
    if (currentTab === 'movie_watched') setLastWatchedMedia('movie');
    else if (currentTab === 'series_watched') setLastWatchedMedia('series');
  }, [currentTab]);

  // AUTO-SCROLL IN POSITION SELECTOR
  useEffect(() => {
    if (positionSelectorVisible && editingId) {
      const sectionItems = items
        .filter((w) => {
          if (w.media_type !== formData.media_type) return false;
          if (formData.status === 'visto') return w.status === 'visto' && (w.tier || 'Sin Tier') === (formData.tier || 'Sin Tier');
          if (formData.status === 'pendiente') return w.status === 'pendiente' && (w.play_priority || 'Sin Prioridad') === (formData.play_priority || 'Sin Prioridad');
          return false;
        })
        .sort((a, b) => {
          if (formData.status === 'visto') return (a.tier_rank || 0) - (b.tier_rank || 0);
          return (a.play_priority_rank || 0) - (b.play_priority_rank || 0);
        });

      const idx = sectionItems.findIndex((w) => w.id === editingId);
      if (idx !== -1 && positionScrollViewRef.current) {
        const screenHeight = Dimensions.get('window').height;
        const visibleViewHeight = screenHeight - 115;
        const itemHeight = 101;
        const topHeadersHeight = 150;
        const itemCenterPosition = topHeadersHeight + idx * itemHeight + itemHeight / 2;
        const centerOffset = Math.max(0, itemCenterPosition - visibleViewHeight / 2);
        const timer = setTimeout(() => {
          positionScrollViewRef.current?.scrollTo({ y: centerOffset, animated: true });
        }, 220);
        return () => clearTimeout(timer);
      }
    }
  }, [positionSelectorVisible, editingId, formData.tier, formData.play_priority, formData.status, formData.media_type, items]);

  const checkOTAUpdates = async (isManual = false) => {
    if (__DEV__) {
      if (isManual) showAppDialog('Modo Desarrollo', 'Las actualizaciones OTA se prueban en compilaciones nativas.');
      return;
    }
    try {
      setIsCheckingOTA(true);
      const update = await Updates.checkForUpdateAsync();
      if (update.isAvailable) {
        await Updates.fetchUpdateAsync();
        setOtaDownloaded(true);
        if (isManual) showAppDialog('¡Actualización Lista!', 'Se ha descargado la nueva versión. Toca el botón de reiniciar.');
      } else if (isManual) {
        showAppDialog('Sin Novedades', 'Ya tienes la última versión disponible.');
      }
    } catch {
      if (isManual) showAppDialog('Comprobación', 'No hay nuevas actualizaciones disponibles en este momento.');
    } finally {
      setIsCheckingOTA(false);
    }
  };

  useEffect(() => {
    if (pendingLocateIdRef.current) {
      if (locatingTargetSectionRef.current) {
        setExpandedLists((prev) => ({ ...prev, [locatingTargetSectionRef.current]: true }));
      }
      return;
    }
    setExpandedLists({});
  }, [currentTab]);

  const handleSetListCover = useCallback(async (listName: string, itemId: number) => {
    setListCovers((prev) => {
      const updated = { ...prev, [listName]: itemId };
      AsyncStorage.setItem(LIST_COVERS_STORAGE_KEY, JSON.stringify(updated)).catch((e) => console.error(e));
      return updated;
    });
  }, []);

  useEffect(() => {
    if (items.length > 0) {
      const existingGenres = new Set(genreOptions);
      let currentPrioList = [...priorityOptions];
      if (!currentPrioList.includes('Viendo')) currentPrioList = ['Viendo', ...currentPrioList];
      if (!currentPrioList.includes('Pendientes')) currentPrioList.push('Pendientes');
      const existingPriorities = new Set(currentPrioList);
      const existingLists = new Set(listOptions);
      let hasChanges = currentPrioList.length !== priorityOptions.length;

      items.forEach((w) => {
        w.genres?.forEach((gen) => {
          if (!existingGenres.has(gen)) {
            existingGenres.add(gen);
            hasChanges = true;
          }
        });
        if (w.play_priority && !existingPriorities.has(w.play_priority)) {
          existingPriorities.add(w.play_priority);
          hasChanges = true;
        }
        w.lists?.forEach((l) => {
          if (!existingLists.has(l)) {
            existingLists.add(l);
            hasChanges = true;
          }
        });
      });

      if (hasChanges) {
        setGenreOptions(Array.from(existingGenres));
        setPriorityOptions(Array.from(existingPriorities));
        setListOptions(Array.from(existingLists));
      }
    }
  }, [items]);

  const toggleAutoGenre = async () => {
    const nextVal = !autoGenreEnabled;
    setAutoGenreEnabled(nextVal);
    await AsyncStorage.setItem(SETTING_AUTO_GENRE_KEY, JSON.stringify(nextVal)).catch(() => {});
  };

  const toggleAutoSummary = async () => {
    const nextVal = !autoSummaryEnabled;
    setAutoSummaryEnabled(nextVal);
    await AsyncStorage.setItem(SETTING_AUTO_SUMMARY_KEY, JSON.stringify(nextVal)).catch(() => {});
  };

  const toggleAutoDuration = async () => {
    const nextVal = !autoDurationEnabled;
    setAutoDurationEnabled(nextVal);
    await AsyncStorage.setItem(SETTING_AUTO_DURATION_KEY, JSON.stringify(nextVal)).catch(() => {});
  };

  const toggleShowDescTier = async () => {
    const nextVal = !showDescTier;
    setShowDescTier(nextVal);
    await AsyncStorage.setItem(SETTING_SHOW_DESC_TIER_KEY, JSON.stringify(nextVal)).catch(() => {});
  };

  const toggleShowDescPendiente = async () => {
    const nextVal = !showDescPendiente;
    setShowDescPendiente(nextVal);
    await AsyncStorage.setItem(SETTING_SHOW_DESC_PENDIENTE_KEY, JSON.stringify(nextVal)).catch(() => {});
  };

  const toggleRouletteCategory = async (category: string) => {
    const next = rouletteExcludedCategories.includes(category)
      ? rouletteExcludedCategories.filter((c) => c !== category)
      : [...rouletteExcludedCategories, category];
    setRouletteExcludedCategories(next);
    await AsyncStorage.setItem(ROULETTE_EXCLUDED_KEY, JSON.stringify(next)).catch(() => {});
  };

  const handleDeleteNotification = (notifId: string) => {
    setNotifications((prev) => {
      const updated = prev.filter((n) => n.id !== notifId);
      AsyncStorage.setItem(NOTIFICATIONS_STORAGE_KEY, JSON.stringify(updated)).catch(() => {});
      return updated;
    });
  };

  const handleClearAllNotifications = () => {
    setNotifications([]);
    AsyncStorage.setItem(NOTIFICATIONS_STORAGE_KEY, JSON.stringify([])).catch(() => {});
  };

  const checkReleaseDates = async (watchList: WatchItem[]) => {
    const today = new Date();
    const currentYear = today.getFullYear();
    const currentMonth = today.getMonth() + 1;
    today.setHours(0, 0, 0, 0);

    let notifiedEvents: string[] = [];
    try {
      const stored = await AsyncStorage.getItem(NOTIFIED_EVENTS_STORAGE_KEY);
      if (stored) notifiedEvents = JSON.parse(stored);
    } catch {}
    const notifiedSet = new Set(notifiedEvents);

    const newNotifs: AppNotification[] = [];
    const idsToClear: number[] = [];
    let hasNotifChanges = false;

    watchList.forEach((w) => {
      if (w.status === 'pendiente' && w.release_date) {
        const comp = parseReleaseDateComponents(w.release_date);
        if (!comp) return;
        const isMonthX = comp.month === 'X';
        const isDayX = comp.day === 'X' || isMonthX;
        const numYear = parseInt(comp.year, 10);
        if (isNaN(numYear)) return;

        if (isMonthX) {
          const eventKey = `release-window-year-${w.id}-${numYear}`;
          if (currentYear >= numYear && !notifiedSet.has(eventKey)) {
            newNotifs.push({
              id: `release-${w.id}-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
              title: '🎬 ¡Ventana de estreno!',
              message: `"${w.title}" ha llegado a su ventana de estreno (${comp.year}).`,
              date: new Date().toISOString(),
              itemId: w.id,
              releaseDate: w.release_date || undefined,
            });
            notifiedSet.add(eventKey);
            hasNotifChanges = true;
          }
        } else if (isDayX) {
          const numMonth = parseInt(comp.month, 10);
          if (isNaN(numMonth)) return;
          const eventKey = `release-window-month-${w.id}-${numYear}-${comp.month}`;
          const monthArrived = currentYear > numYear || (currentYear === numYear && currentMonth >= numMonth);
          if (monthArrived && !notifiedSet.has(eventKey)) {
            newNotifs.push({
              id: `release-${w.id}-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
              title: '🎬 ¡Ventana de estreno!',
              message: `"${w.title}" ha llegado a su ventana de estreno (${comp.month}/${comp.year}).`,
              date: new Date().toISOString(),
              itemId: w.id,
              releaseDate: w.release_date || undefined,
            });
            notifiedSet.add(eventKey);
            hasNotifChanges = true;
          }
        } else {
          const numDay = parseInt(comp.day, 10);
          const numMonth = parseInt(comp.month, 10);
          if (isNaN(numDay) || isNaN(numMonth)) return;
          const rDate = new Date(numYear, numMonth - 1, numDay);
          rDate.setHours(0, 0, 0, 0);
          const eventKey = `release-exact-${w.id}-${numYear}-${comp.month}-${comp.day}`;
          if (rDate.getTime() <= today.getTime() && !notifiedSet.has(eventKey)) {
            newNotifs.push({
              id: `release-${w.id}-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
              title: '🍿 ¡Estreno disponible!',
              message: `"${w.title}" ya se ha estrenado.`,
              date: new Date().toISOString(),
              itemId: w.id,
              releaseDate: w.release_date || undefined,
            });
            notifiedSet.add(eventKey);
            hasNotifChanges = true;
            idsToClear.push(w.id);
            w.release_date = null;
          }
        }
      }
    });

    setNotifications((prev) => {
      const validPrev = prev.filter((n) => {
        if (n.itemId && (n.id.startsWith('release-') || !!n.releaseDate)) {
          const w = watchList.find((item) => item.id === n.itemId);
          if (!w || w.status !== 'pendiente') return false;
          if (!w.release_date && (n.title.includes('Ventana') || n.message.includes('ventana de estreno'))) return false;
          if (n.releaseDate && w.release_date && n.releaseDate !== w.release_date) return false;
        }
        return true;
      });
      if (newNotifs.length > 0 || validPrev.length !== prev.length) {
        const updated = [...newNotifs, ...validPrev];
        AsyncStorage.setItem(NOTIFICATIONS_STORAGE_KEY, JSON.stringify(updated)).catch(() => {});
        return updated;
      }
      return prev;
    });

    if (hasNotifChanges) {
      AsyncStorage.setItem(NOTIFIED_EVENTS_STORAGE_KEY, JSON.stringify(Array.from(notifiedSet))).catch(() => {});
    }

    if (idsToClear.length > 0) {
      await supabase.from('watches').update({ release_date: null }).in('id', idsToClear);
    }
  };

  const fetchItems = async (userOverride?: string) => {
    const targetUser = userOverride ?? currentUser;
    if (!targetUser) {
      setItems([]);
      return;
    }
    setLoading(true);
    const { data, error } = await supabase.from('watches').select('*').eq('user_id', targetUser).not('status', 'is', null);
    if (!error && data) {
      const fetched = data as WatchItem[];
      checkReleaseDates(fetched);
      setItems(fetched);
    }
    setLoading(false);
  };

  const handleAuthSubmit = async () => {
    setAuthError(null);
    const cleanUser = authUsername.trim().toLowerCase();
    if (cleanUser.length < 2) return setAuthError('El usuario debe tener al menos 2 caracteres.');
    if (authPassword.length < 4) return setAuthError('La contraseña debe tener al menos 4 caracteres.');

    setAuthLoading(true);
    try {
      const rpcName = authMode === 'register' ? 'register_app_user' : 'login_app_user';
      const { data, error } = await supabase.rpc(rpcName, {
        p_username: cleanUser,
        p_password: authPassword,
      });

      if (error) return setAuthError('Error de conexión. Comprueba tu internet e inténtalo de nuevo.');
      if (!data?.ok || !data?.username) return setAuthError(data?.error || 'No se pudo completar la operación.');

      await AsyncStorage.setItem(AUTH_STORAGE_KEY, data.username);
      setAuthUsername('');
      setAuthPassword('');
      setAuthError(null);
      setShowAuthPassword(false);
      setCurrentUser(data.username);
    } catch {
      setAuthError('Error inesperado al iniciar sesión.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogout = async () => {
    await AsyncStorage.removeItem(AUTH_STORAGE_KEY).catch(() => {});
    setSettingsModalVisible(false);
    setCurrentUser(null);
    setItems([]);
    setActiveFilter(null);
    setSearchQuery('');
    setCollapsedSections({});
    setExpandedLists({});
    setCurrentTab('movie_watched');
    setStatYear('Histórico');
    setAuthMode('login');
    setAuthError(null);
  };

  const confirmLogout = () => {
    showAppDialog(
      'Cerrar sesión',
      `¿Quieres cerrar sesión en la cuenta "@${currentUser}"?`,
      [
        { text: 'Cancelar', style: 'cancel' },
        { text: 'Cerrar sesión', style: 'destructive', onPress: handleLogout },
      ],
      { tone: 'danger' }
    );
  };

  const openChangePassModal = () => {
    setCurrentPassInput('');
    setNewPassInput('');
    setChangePassError(null);
    setShowChangePass(false);
    setChangePassModalVisible(true);
  };

  const handleChangePassword = async () => {
    setChangePassError(null);
    if (!currentUser) return;
    if (!currentPassInput) return setChangePassError('Introduce tu contraseña actual.');
    if (newPassInput.length < 4) return setChangePassError('La nueva contraseña debe tener al menos 4 caracteres.');
    if (newPassInput === currentPassInput) return setChangePassError('La nueva contraseña debe ser diferente a la actual.');

    setChangePassLoading(true);
    try {
      const { data, error } = await supabase.rpc('change_app_user_password', {
        p_username: currentUser,
        p_current_password: currentPassInput,
        p_new_password: newPassInput,
      });
      if (error) return setChangePassError('Error de conexión. Inténtalo de nuevo.');
      if (!data?.ok) return setChangePassError(data?.error || 'No se pudo cambiar la contraseña.');

      setChangePassModalVisible(false);
      setCurrentPassInput('');
      setNewPassInput('');
      setChangePassError(null);
      showAppDialog('Contraseña actualizada', 'Tu contraseña se ha cambiado correctamente.');
    } catch {
      setChangePassError('Error inesperado al cambiar la contraseña.');
    } finally {
      setChangePassLoading(false);
    }
  };

  const countSeriesEpisodesForViewing = (w: WatchItem, v: Viewing, targetYear: string): number => {
    const sumMap = (m?: { [s: string]: number[] }) =>
      Object.values(m || {}).reduce((acc, arr) => acc + (Array.isArray(arr) ? arr.length : 0), 0);
    const selectedTotal = sumMap(v.watched_episodes);

    if (targetYear === 'Histórico') {
      return selectedTotal > 0 ? selectedTotal : (w.total_episodes || 0);
    }

    if (v.is_advanced && v.hours_by_year) {
      if (v.hours_by_year[targetYear] === undefined) return 0;
      const yearsSorted = Object.keys(v.hours_by_year).sort(
        (a, b) => (parseInt(a, 10) || 0) - (parseInt(b, 10) || 0)
      );
      if (yearsSorted.length === 1) {
        return selectedTotal > 0 ? selectedTotal : (w.total_episodes || 0);
      }
      if (v.watched_episodes && selectedTotal > 0 && v.year_breaks && Object.keys(v.year_breaks).length > 0) {
        const placedBreaks = yearsSorted
          .slice(1)
          .filter((toY) => !!v.year_breaks![toY])
          .map((toY) => ({ toYear: toY, marker: v.year_breaks![toY] }));
        if (placedBreaks.length > 0) {
          let count = 0;
          Object.keys(v.watched_episodes).forEach((sKey) => {
            const sNum = parseInt(sKey, 10);
            if (isNaN(sNum)) return;
            const eps = v.watched_episodes![sKey] || [];
            eps.forEach((epNum) => {
              let assignedYear = yearsSorted[0];
              for (const pb of placedBreaks) {
                if (compareSeasonEp({ season: sNum, episode: epNum }, pb.marker) > 0) {
                  assignedYear = pb.toYear;
                }
              }
              if (assignedYear === targetYear) count++;
            });
          });
          return count;
        }
      }
      const baseTotal = selectedTotal > 0 ? selectedTotal : (w.total_episodes || 0);
      if (baseTotal <= 0) return 0;
      const totalAdvMins = yearsSorted.reduce((acc, y) => acc + hoursToMinutes(v.hours_by_year![y]), 0);
      if (totalAdvMins <= 0) return 0;
      return Math.round((baseTotal * hoursToMinutes(v.hours_by_year[targetYear])) / totalAdvMins);
    }

    if (v.year !== targetYear) return 0;
    return selectedTotal > 0 ? selectedTotal : (w.total_episodes || 0);
  };

  // 📊 ESTADÍSTICAS
  const calculatedStats = useMemo(() => {
    if (currentTab !== 'stats') return null;
    let totalMinutes = 0;
    const genreCounts: { [key: string]: number } = {};
    const genreScores: { [key: string]: number } = {};
    const directorMap = new Map<string, { name: string; profilePath?: string; count: number; score: number }>();
    const actorMap = new Map<string, { name: string; profilePath?: string; count: number; score: number }>();
    const sagaMap = new Map<string, { name: string; movieCount: number; totalViewings: number; totalScore: number }>();
    const tierCounts: { [key: string]: number } = {};
    let moviesWatchedCount = 0;
    let seriesWatchedCount = 0;
    let totalWatchedCount = 0;
    let totalViewingsCount = 0;
    let totalEpisodesWatched = 0;
    const itemsForPodium: any[] = [];
    const yearsGraphData: { [key: string]: { total: Set<number>; minutes: number } } = {};

    const MONTH_SHORT = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
    const monthlyBuckets = MONTH_SHORT.map(() => ({ count: 0, minutes: 0 }));
    let hasUndatedInYear = false;
    const getMonthIdxForYear = (dateStr: string | null | undefined, targetY: string): number | null => {
      const comp = parseReleaseDateComponents(dateStr);
      if (!comp || comp.year !== targetY || comp.month === 'X') return null;
      const mNum = parseInt(comp.month, 10);
      if (isNaN(mNum) || mNum < 1 || mNum > 12) return null;
      return mNum - 1;
    };

    items.forEach((w) => {
      if (w.status !== 'visto') return;
      if (statsMediaFilter !== 'all' && w.media_type !== statsMediaFilter) return;

      let minsToAdd = 0;
      let viewsToAdd = 0;
      let watchedInTargetYear = false;
      const wViewings = expandViewingsForLogic(w.viewings);

      const yearsToCheck = new Set<string>();
      if (wViewings.length > 0) {
        wViewings.forEach((v) => {
          if (isValidYearString(v.year)) yearsToCheck.add(v.year.trim());
        });
      } else if (w.finish_year) {
        yearsToCheck.add(w.finish_year.toString());
      }

      yearsToCheck.forEach((y) => {
        if (!yearsGraphData[y]) yearsGraphData[y] = { total: new Set(), minutes: 0 };
        yearsGraphData[y].total.add(w.id);
      });

      if (wViewings.length > 0) {
        wViewings.forEach((v) => {
          if (isValidYearString(v.year)) {
            const yKey = v.year.trim();
            if (!yearsGraphData[yKey]) yearsGraphData[yKey] = { total: new Set(), minutes: 0 };
            yearsGraphData[yKey].minutes += viewingToMinutes(v);
          }
        });
      } else if (w.finish_year) {
        const yStr = w.finish_year.toString();
        if (!yearsGraphData[yStr]) yearsGraphData[yStr] = { total: new Set(), minutes: 0 };
        yearsGraphData[yStr].minutes += hoursToMinutes(w.hours);
      }

      if (statYear === 'Histórico') {
        minsToAdd = hoursToMinutes(w.hours);
        viewsToAdd = Array.isArray(w.viewings) && w.viewings.length > 0 ? w.viewings.length : 1;
        watchedInTargetYear = true;
      } else {
        if (wViewings.length > 0) {
          const inYear = wViewings.filter((v) => v.year === statYear);
          if (inYear.length > 0) {
            watchedInTargetYear = true;
            viewsToAdd = inYear.length;
            inYear.forEach((v) => (minsToAdd += viewingToMinutes(v)));
          }
        } else if (w.finish_year === parseInt(statYear, 10)) {
          watchedInTargetYear = true;
          viewsToAdd = 1;
          minsToAdd = hoursToMinutes(w.hours);
        }

        // Acumular datos mensuales del año seleccionado
        if (Array.isArray(w.viewings) && w.viewings.length > 0) {
          w.viewings.forEach((v) => {
            if (w.media_type === 'movie') {
              const mIdx = getMonthIdxForYear(v.date, statYear);
              if (mIdx !== null) {
                monthlyBuckets[mIdx].count += 1;
                monthlyBuckets[mIdx].minutes += viewingToMinutes(v);
              } else if (v.year === statYear) {
                hasUndatedInYear = true;
              }
            } else if (v.is_advanced && v.hours_by_year) {
              if (v.hours_by_year[statYear] !== undefined) {
                const mIdx =
                  getMonthIdxForYear(v.finish_date, statYear) ??
                  getMonthIdxForYear(v.start_date, statYear);
                if (mIdx !== null) {
                  monthlyBuckets[mIdx].count += 1;
                  monthlyBuckets[mIdx].minutes += hoursToMinutes(v.hours_by_year[statYear]);
                } else {
                  hasUndatedInYear = true;
                }
              }
            } else if (v.year === statYear) {
              const mIdx =
                getMonthIdxForYear(v.finish_date, statYear) ??
                getMonthIdxForYear(v.start_date, statYear);
              if (mIdx !== null) {
                monthlyBuckets[mIdx].count += 1;
                monthlyBuckets[mIdx].minutes += viewingToMinutes(v);
              } else {
                hasUndatedInYear = true;
              }
            }
          });
        } else if (w.finish_year === parseInt(statYear, 10)) {
          hasUndatedInYear = true;
        }
      }

      if (watchedInTargetYear) {
        totalWatchedCount++;
        totalViewingsCount += viewsToAdd;
        if (w.media_type === 'movie') moviesWatchedCount++;
        else seriesWatchedCount++;

        if (w.media_type === 'series') {
          if (Array.isArray(w.viewings) && w.viewings.length > 0) {
            w.viewings.forEach((rawV) => {
              totalEpisodesWatched += countSeriesEpisodesForViewing(w, rawV, statYear);
            });
          } else if (w.total_episodes && w.total_episodes > 0) {
            totalEpisodesWatched += w.total_episodes;
          }
        }

        const tKey = w.tier || 'Sin Tier';
        tierCounts[tKey] = (tierCounts[tKey] || 0) + 1;

        totalMinutes += minsToAdd;
        itemsForPodium.push({
          ...w,
          relevantHours: minutesToDecimalHours(minsToAdd),
          relevantViews: viewsToAdd,
        });

        const score = TIER_POINTS[tKey] || 0;
        if (w.genres) {
          w.genres.forEach((gen) => {
            genreCounts[gen] = (genreCounts[gen] || 0) + 1;
            genreScores[gen] = (genreScores[gen] || 0) + score;
          });
        }

        if (Array.isArray(w.credits) && w.credits.length > 0) {
          const seenDir = new Set<string>();
          const seenActor = new Set<string>();
          w.credits.forEach((c) => {
            const pKey = normalizePersonSearch(c.name);
            if (!pKey) return;
            if (c.kind === 'director') {
              if (seenDir.has(pKey)) return;
              seenDir.add(pKey);
              const curr = directorMap.get(pKey);
              if (curr) {
                curr.count += 1;
                curr.score += score;
                if (!curr.profilePath && c.profilePath) curr.profilePath = c.profilePath;
              } else {
                directorMap.set(pKey, { name: c.name, profilePath: c.profilePath, count: 1, score });
              }
            } else {
              if (seenActor.has(pKey)) return;
              seenActor.add(pKey);
              const curr = actorMap.get(pKey);
              if (curr) {
                curr.count += 1;
                curr.score += score;
                if (!curr.profilePath && c.profilePath) curr.profilePath = c.profilePath;
              } else {
                actorMap.set(pKey, { name: c.name, profilePath: c.profilePath, count: 1, score });
              }
            }
          });
        }

        if (statYear === 'Histórico' && statsMediaFilter !== 'series' && w.media_type === 'movie' && w.saga && w.saga.trim()) {
          const cleanSaga = w.saga.trim();
          const sKey = normalizePersonSearch(cleanSaga);
          if (sKey) {
            const movieViews = Array.isArray(w.viewings) && w.viewings.length > 0 ? w.viewings.length : 1;
            const curr = sagaMap.get(sKey);
            if (curr) {
              curr.movieCount += 1;
              curr.totalViewings += movieViews;
              curr.totalScore += score;
            } else {
              sagaMap.set(sKey, {
                name: cleanSaga,
                movieCount: 1,
                totalViewings: movieViews,
                totalScore: score,
              });
            }
          }
        }
      }
    });

    let mostWatchedGenre = '-';
    let mostWatchedGenreCount = 0;
    Object.entries(genreCounts).forEach(([gen, count]) => {
      if (count > mostWatchedGenreCount) {
        mostWatchedGenreCount = count;
        mostWatchedGenre = gen;
      }
    });

    let favGenre = '-';
    let maxScore = -1;
    Object.entries(genreScores).forEach(([gen, score]) => {
      if (score > maxScore) {
        maxScore = score;
        favGenre = gen;
      }
    });

    const pickTopPeople = (pMap: Map<string, { name: string; profilePath?: string; count: number; score: number }>) => {
      const all = Array.from(pMap.values());
      let mostWatched: { name: string; profilePath?: string; count: number; score: number } | null = null;
      let fav: { name: string; profilePath?: string; count: number; score: number } | null = null;
      all.forEach((p) => {
        if (!mostWatched || p.count > mostWatched.count || (p.count === mostWatched.count && p.score > mostWatched.score)) {
          mostWatched = p;
        }
        if (p.score > 0 && (!fav || p.score > fav.score || (p.score === fav.score && p.count > fav.count))) {
          fav = p;
        }
      });
      return { mostWatched, fav };
    };

    const { mostWatched: mostWatchedDirector, fav: favDirector } = pickTopPeople(directorMap);
    const { mostWatched: mostWatchedActor, fav: favActor } = pickTopPeople(actorMap);

    let mostWatchedSaga: { name: string; avgViews: number; totalViewings: number; movieCount: number } | null = null;
    let favSaga: { name: string; avgScore: number; totalScore: number; movieCount: number } | null = null;
    if (statYear === 'Histórico' && statsMediaFilter !== 'series' && sagaMap.size > 0) {
      const allSagas = Array.from(sagaMap.values()).map((s) => ({
        ...s,
        avgViews: s.totalViewings / s.movieCount,
        avgScore: s.totalScore / s.movieCount,
      }));
      const multiMovieSagas = allSagas.filter((s) => s.movieCount >= 2);
      const sagaPool = multiMovieSagas.length > 0 ? multiMovieSagas : allSagas;

      sagaPool.forEach((s) => {
        if (
          !mostWatchedSaga ||
          s.avgViews > mostWatchedSaga.avgViews ||
          (s.avgViews === mostWatchedSaga.avgViews && s.totalViewings > mostWatchedSaga.totalViewings) ||
          (s.avgViews === mostWatchedSaga.avgViews && s.totalViewings === mostWatchedSaga.totalViewings && s.movieCount > mostWatchedSaga.movieCount)
        ) {
          mostWatchedSaga = {
            name: s.name,
            avgViews: s.avgViews,
            totalViewings: s.totalViewings,
            movieCount: s.movieCount,
          };
        }
        if (
          s.totalScore > 0 &&
          (!favSaga ||
            s.avgScore > favSaga.avgScore ||
            (s.avgScore === favSaga.avgScore && s.totalScore > favSaga.totalScore) ||
            (s.avgScore === favSaga.avgScore && s.totalScore === favSaga.totalScore && s.movieCount > favSaga.movieCount))
        ) {
          favSaga = {
            name: s.name,
            avgScore: s.avgScore,
            totalScore: s.totalScore,
            movieCount: s.movieCount,
          };
        }
      });
    }

    if (podiumSortMode === 'tier') {
      itemsForPodium.sort((a, b) => {
        const tierIdxA = TIER_ORDER.indexOf(a.tier || 'Sin Tier');
        const tierIdxB = TIER_ORDER.indexOf(b.tier || 'Sin Tier');
        const normA = tierIdxA === -1 ? 999 : tierIdxA;
        const normB = tierIdxB === -1 ? 999 : tierIdxB;
        if (normA !== normB) return normA - normB;
        const rankDiff = (a.tier_rank ?? 999999) - (b.tier_rank ?? 999999);
        if (rankDiff !== 0) return rankDiff;
        const viewsDiff = (b.relevantViews || 0) - (a.relevantViews || 0);
        if (viewsDiff !== 0) return viewsDiff;
        return (b.relevantHours || 0) - (a.relevantHours || 0);
      });
    } else {
      itemsForPodium.sort((a, b) => {
        const viewsDiff = (b.relevantViews || 0) - (a.relevantViews || 0);
        if (viewsDiff !== 0) return viewsDiff;
        const hrsDiff = (b.relevantHours || 0) - (a.relevantHours || 0);
        if (hrsDiff !== 0) return hrsDiff;
        const tierIdxA = TIER_ORDER.indexOf(a.tier || 'Sin Tier');
        const tierIdxB = TIER_ORDER.indexOf(b.tier || 'Sin Tier');
        return (tierIdxA === -1 ? 999 : tierIdxA) - (tierIdxB === -1 ? 999 : tierIdxB);
      });
    }

    const sortedYears = Object.keys(yearsGraphData).sort((a, b) => parseInt(b, 10) - parseInt(a, 10));
    let maxCount = 1;
    let maxMinutesCount = 1;
    sortedYears.forEach((y) => {
      const data = yearsGraphData[y];
      if (data.total.size > maxCount) maxCount = data.total.size;
      if (data.minutes > maxMinutesCount) maxMinutesCount = data.minutes;
    });

    const availableChartWidth = Math.round(width - 95);
    const barW = 16;
    const groupW = 40;
    const dynamicGroupSpacing = Math.max(16, Math.floor((availableChartWidth - 10 - 4 * groupW - 4) / 3));

    const barData = sortedYears.flatMap((y) => {
      const data = yearsGraphData[y];
      const scaledHours = maxMinutesCount > 0 ? (data.minutes / maxMinutesCount) * maxCount : 0;
      const yearLabelComp = () => (
        <View style={{ width: 52, marginLeft: -6, alignItems: 'center' }}>
          <Text
            numberOfLines={1}
            style={{
              color: THEME.colors.textMuted,
              fontSize: 8.5,
              fontFamily: THEME.fonts.retro,
              fontWeight: 'normal',
              textAlign: 'center',
              includeFontPadding: false,
            }}
          >
            {y}
          </Text>
        </View>
      );

      return [
        {
          value: data.total.size,
          label: y,
          labelWidth: 48,
          labelComponent: yearLabelComp,
          frontColor: '#ff8fab',
          gradientColor: '#e63973',
          showGradient: true,
          spacing: 4,
          topLabelContainerStyle: {
            height: 20,
            marginTop: -9,
            width: 28,
            marginLeft: -6,
            justifyContent: 'flex-end' as const,
            alignItems: 'center' as const,
            overflow: 'visible' as const,
          },
          topLabelComponent: () => (
            <Text style={{ color: '#ffb3c6', fontSize: 9, fontWeight: 'bold', lineHeight: 13, includeFontPadding: false, textAlign: 'center', marginBottom: 2 }}>
              {data.total.size}
            </Text>
          ),
        },
        {
          value: scaledHours,
          frontColor: THEME.colors.accent,
          gradientColor: '#d99300',
          showGradient: true,
          spacing: dynamicGroupSpacing,
          topLabelContainerStyle: {
            height: 20,
            marginTop: -9,
            width: 58,
            left: -12,
            justifyContent: 'flex-end' as const,
            alignItems: 'center' as const,
            overflow: 'visible' as const,
            zIndex: 9999,
          },
          topLabelComponent: () => (
            <Text numberOfLines={1} style={{ color: THEME.colors.accent, fontSize: 9, fontWeight: 'bold', lineHeight: 13, includeFontPadding: false, textAlign: 'center', marginBottom: 2 }}>
              {formatDurationHM(data.minutes)}
            </Text>
          ),
        },
      ];
    });

    const hasMonthlyData = monthlyBuckets.some((b) => b.count > 0 || b.minutes > 0);
    let maxMonthCount = 1;
    let maxMonthMinutes = 1;
    monthlyBuckets.forEach((b) => {
      if (b.count > maxMonthCount) maxMonthCount = b.count;
      if (b.minutes > maxMonthMinutes) maxMonthMinutes = b.minutes;
    });

    const mBarW = 12;
    const monthlyBarData = monthlyBuckets.flatMap((b, idx) => {
      const scaledMin = maxMonthMinutes > 0 ? (b.minutes / maxMonthMinutes) * maxMonthCount : 0;
      const monthLabelComp = () => (
        <View style={{ width: 36, marginLeft: -3, alignItems: 'center' }}>
          <Text
            numberOfLines={1}
            style={{
              color: THEME.colors.textMuted,
              fontSize: 9,
              fontWeight: 'bold',
              textAlign: 'center',
              includeFontPadding: false,
            }}
          >
            {MONTH_SHORT[idx]}
          </Text>
        </View>
      );

      return [
        {
          value: b.count,
          label: MONTH_SHORT[idx],
          labelWidth: 33,
          labelComponent: monthLabelComp,
          frontColor: '#ff8fab',
          gradientColor: '#e63973',
          showGradient: true,
          spacing: 3,
          topLabelContainerStyle: {
            height: 18,
            marginTop: -8,
            width: 24,
            marginLeft: -6,
            justifyContent: 'flex-end' as const,
            alignItems: 'center' as const,
            overflow: 'visible' as const,
          },
          topLabelComponent: () => (
            <Text style={{ color: '#ffb3c6', fontSize: 8.5, fontWeight: 'bold', lineHeight: 12, includeFontPadding: false, textAlign: 'center', marginBottom: 2 }}>
              {b.count > 0 ? b.count : ''}
            </Text>
          ),
        },
        {
          value: scaledMin,
          frontColor: THEME.colors.accent,
          gradientColor: '#d99300',
          showGradient: true,
          spacing: 16,
          topLabelContainerStyle: {
            height: 18,
            marginTop: -8,
            width: 48,
            left: -14,
            justifyContent: 'flex-end' as const,
            alignItems: 'center' as const,
            overflow: 'visible' as const,
            zIndex: 9999,
          },
          topLabelComponent: () => (
            <Text numberOfLines={1} style={{ color: THEME.colors.accent, fontSize: 8, fontWeight: 'bold', lineHeight: 12, includeFontPadding: false, textAlign: 'center', marginBottom: 2 }}>
              {b.minutes > 0 ? formatDurationHM(b.minutes) : ''}
            </Text>
          ),
        },
      ];
    });

    const filteredTiers = TIER_ORDER.filter((t) => {
      const c = tierCounts[t] || 0;
      if ((t === 'Abandonadas' || t === 'Sin Tier') && c === 0) return false;
      return true;
    });
    const maxTierCount = filteredTiers.reduce((mx, t) => Math.max(mx, tierCounts[t] || 0), 1);
    const tierDistribution = filteredTiers.map((t) => {
      const count = tierCounts[t] || 0;
      return {
        tier: t,
        label: t === 'Abandonadas' ? 'Aband.' : t,
        count,
        pct: totalWatchedCount > 0 ? Math.round((count / totalWatchedCount) * 100) : 0,
        fillPct: count > 0 ? Math.max(6, Math.round((count / maxTierCount) * 100)) : 0,
        color: getTierColor(t),
      };
    });

    const avgMinutes = totalWatchedCount > 0 ? Math.round(totalMinutes / totalWatchedCount) : 0;

    return {
      totalMinutes,
      totalDays: (totalMinutes / (60 * 24)).toFixed(1),
      avgMinutes,
      mostWatchedGenre,
      mostWatchedGenreCount,
      favGenre,
      favGenreScore: maxScore,
      mostWatchedDirector: mostWatchedDirector as { name: string; profilePath?: string; count: number; score: number } | null,
      favDirector: favDirector as { name: string; profilePath?: string; count: number; score: number } | null,
      mostWatchedActor: mostWatchedActor as { name: string; profilePath?: string; count: number; score: number } | null,
      favActor: favActor as { name: string; profilePath?: string; count: number; score: number } | null,
      mostWatchedSaga: mostWatchedSaga as { name: string; avgViews: number; totalViewings: number; movieCount: number } | null,
      favSaga: favSaga as { name: string; avgScore: number; totalScore: number; movieCount: number } | null,
      moviesWatchedCount,
      seriesWatchedCount,
      totalWatchedCount,
      totalViewingsCount,
      totalEpisodesWatched,
      podiumItems: itemsForPodium.slice(0, 6),
      barData,
      barWidth: barW,
      monthlyBarData,
      monthBarWidth: mBarW,
      hasMonthlyData,
      hasUndatedInYear,
      tierDistribution,
    };
  }, [items, statYear, currentTab, statsMediaFilter, podiumSortMode]);

  const availableYears = useMemo(() => {
    const years = new Set<string>();
    items.forEach((w) => {
      if (statsMediaFilter !== 'all' && w.media_type !== statsMediaFilter) return;
      expandViewingsForLogic(w.viewings).forEach((v) => {
        if (isValidYearString(v.year)) years.add(v.year.trim());
      });
      if (w.finish_year) years.add(w.finish_year.toString());
    });
    return ['Histórico', ...Array.from(years).sort().reverse()];
  }, [items, statsMediaFilter]);

  const pendingCollapseSection = useRef<string | null>(null);
  const toggleSection = useCallback((s: string) => setCollapsedSections((p) => ({ ...p, [s]: !p[s] })), []);
  const toggleExpandedList = useCallback((s: string) => {
    setExpandedLists((p) => {
      if (p[s]) pendingCollapseSection.current = s;
      return { ...p, [s]: !p[s] };
    });
  }, []);

  const updateField = (f: string, v: any) => setFormData((p: any) => ({ ...p, [f]: v }));

  const toggleSelection = (f: 'genres' | 'lists', v: string) => {
    const curr = formData[f] || '';
    let arr = curr ? curr.split(', ') : [];
    if (arr.includes(v)) arr = arr.filter((i: string) => i !== v);
    else arr.push(v);
    updateField(f, arr.join(', '));
  };

  const addNewOption = (type: 'genres' | 'priority' | 'lists', val: string) => {
    if (type === 'genres' && !genreOptions.includes(val)) {
      setGenreOptions([...genreOptions, val]);
      toggleSelection('genres', val);
    }
    if (type === 'lists' && !listOptions.includes(val)) {
      setListOptions([...listOptions, val]);
      toggleSelection('lists', val);
    }
    if (type === 'priority' && !priorityOptions.includes(val)) {
      setPriorityOptions([...priorityOptions, val]);
      updateField('play_priority', val);
    }
  };

  const removeOption = async (type: 'genres' | 'priority' | 'lists', val: string) => {
    if (type === 'priority' && PROTECTED_PRIORITIES.includes(val)) return;

    if (type === 'genres') {
      setGenreOptions(genreOptions.filter((o) => o !== val));
      if (formData.genres?.includes(val)) {
        updateField('genres', formData.genres.split(', ').filter((g: string) => g !== val).join(', '));
      }
    } else if (type === 'lists') {
      setListOptions(listOptions.filter((o) => o !== val));
      if (formData.lists?.includes(val)) {
        updateField('lists', formData.lists.split(', ').filter((l: string) => l !== val).join(', '));
      }
    } else if (type === 'priority') {
      setPriorityOptions(priorityOptions.filter((o) => o !== val));
      if (formData.play_priority === val) updateField('play_priority', 'Sin Prioridad');
    }

    const updates = items.map(async (w) => {
      if (type === 'genres' && w.genres && w.genres.includes(val)) {
        await supabase.from('watches').update({ genres: w.genres.filter((x) => x !== val) }).eq('id', w.id);
      }
      if (type === 'lists' && w.lists && w.lists.includes(val)) {
        await supabase.from('watches').update({ lists: w.lists.filter((x) => x !== val) }).eq('id', w.id);
      }
      if (type === 'priority' && w.play_priority === val) {
        await supabase.from('watches').update({ play_priority: 'Sin Prioridad' }).eq('id', w.id);
      }
    });
    await Promise.all(updates);
    fetchItems();
  };

  // --- VECES VISTA & EPISODIOS HANDLERS ---
  const resetViewingForm = (movieDurationMins?: number | null) => {
    setViewYear('');
    const prefillMins = movieDurationMins && movieDurationMins > 0 ? movieDurationMins : 0;
    const { h, m } = splitMinutesToHM(prefillMins);
    setViewHoursH(h);
    setViewHoursM(m);
    setViewStart('');
    setViewEnd('');
    setMovieViewDate(getTodayDateString());
    setViewDateUnknown(false);
    setViewSeasonsWatched('');
    setViewWatchedEpisodes({});
    setViewCustomSeasons([]);
    setViewYearBreaks({});
    setViewAdvanced(false);
    setAdvHMByYear({});
    setEditingViewingIdx(null);
  };

  const handleViewingSubmit = () => {
    const updated = [...(formData.viewings || [])];
    const fallbackYear = new Date().getFullYear().toString();
    let newViewing: Viewing;

    if (formData.media_type === 'movie') {
      const existingEditing = editingViewingIdx !== null ? updated[editingViewingIdx] : null;
      const hasTypedTime = viewHoursH.trim().length > 0 || viewHoursM.trim().length > 0;
      const totalMins = hasTypedTime
        ? parseHMToMinutes(viewHoursH, viewHoursM)
        : formData.duration_minutes && formData.duration_minutes > 0
        ? Math.round(formData.duration_minutes)
        : existingEditing
        ? viewingToMinutes(existingEditing)
        : hoursToMinutes(formData.hours);

      if (viewDateUnknown) {
        newViewing = {
          year: UNKNOWN_DATE_LABEL,
          date: UNKNOWN_DATE_LABEL,
          unknown_date: true,
          minutes: totalMins,
          hours: String(minutesToDecimalHours(totalMins)),
          start_date: '',
          finish_date: '',
        };
      } else {
        const selectedDate = movieViewDate || getTodayDateString();
        const extractedYear = extractYearFromDate(selectedDate) || fallbackYear;
        newViewing = {
          year: extractedYear,
          date: selectedDate,
          minutes: totalMins,
          hours: String(minutesToDecimalHours(totalMins)),
          start_date: '',
          finish_date: '',
        };
        if (extractedYear) newlyAddedViewingYears.current.add(extractedYear);
      }
    } else {
      const seasonsClean = viewSeasonsWatched.trim();
      const hasEpisodesMap = Object.values(viewWatchedEpisodes).some((arr) => arr && arr.length > 0);
      const hasCustomSeasons = viewCustomSeasons.length > 0;
      if (viewDateUnknown) {
        const totalMins = parseHMToMinutes(viewHoursH, viewHoursM);
        newViewing = {
          year: UNKNOWN_DATE_LABEL,
          unknown_date: true,
          minutes: totalMins,
          hours: String(minutesToDecimalHours(totalMins)),
          start_date: '',
          finish_date: '',
          ...(seasonsClean ? { seasons_watched: seasonsClean } : {}),
          ...(hasEpisodesMap ? { watched_episodes: viewWatchedEpisodes } : {}),
          ...(hasCustomSeasons ? { custom_seasons: viewCustomSeasons } : {}),
        };
      } else if (viewAdvanced && advancedYearsRange.length > 0) {
        const hoursMap: { [year: string]: string } = {};
        let totalAdvMins = 0;
        advancedYearsRange.forEach((yStr) => {
          const hm = advHMByYear[yStr] || { h: '', m: '' };
          const yMins = parseHMToMinutes(hm.h, hm.m);
          hoursMap[yStr] = String(minutesToDecimalHours(yMins));
          totalAdvMins += yMins;
          newlyAddedViewingYears.current.add(yStr);
        });
        const validYearBreaks: { [toYear: string]: YearBreakMarker } = {};
        advancedYearsRange.slice(1).forEach((toY) => {
          if (viewYearBreaks[toY]) validYearBreaks[toY] = viewYearBreaks[toY];
        });
        newViewing = {
          year: advancedYearsRange[advancedYearsRange.length - 1],
          minutes: totalAdvMins,
          hours: String(minutesToDecimalHours(totalAdvMins)),
          start_date: viewStart,
          finish_date: viewEnd,
          ...(seasonsClean ? { seasons_watched: seasonsClean } : {}),
          ...(hasEpisodesMap ? { watched_episodes: viewWatchedEpisodes } : {}),
          ...(hasCustomSeasons ? { custom_seasons: viewCustomSeasons } : {}),
          ...(Object.keys(validYearBreaks).length > 0 ? { year_breaks: validYearBreaks } : {}),
          is_advanced: true,
          hours_by_year: hoursMap,
        };
      } else {
        const effectiveYear = (viewYear || fallbackYear).trim();
        const totalMins = parseHMToMinutes(viewHoursH, viewHoursM);
        newViewing = {
          year: effectiveYear,
          minutes: totalMins,
          hours: String(minutesToDecimalHours(totalMins)),
          start_date: viewAdvanced ? viewStart : '',
          finish_date: viewAdvanced ? viewEnd : '',
          ...(seasonsClean ? { seasons_watched: seasonsClean } : {}),
          ...(hasEpisodesMap ? { watched_episodes: viewWatchedEpisodes } : {}),
          ...(hasCustomSeasons ? { custom_seasons: viewCustomSeasons } : {}),
        };
        if (effectiveYear) newlyAddedViewingYears.current.add(effectiveYear);
      }
    }

    if (editingViewingIdx !== null) {
      updated[editingViewingIdx] = newViewing;
      setEditingViewingIdx(null);
    } else {
      updated.push(newViewing);
    }

    updated.sort((a, b) => (parseInt(a.year, 10) || 0) - (parseInt(b.year, 10) || 0));
    setFormData({ ...formData, viewings: updated });
    resetViewingForm(formData.media_type === 'movie' ? formData.duration_minutes : null);
  };

  const editViewing = (idx: number) => {
    const v = formData.viewings[idx];
    const mins = viewingToMinutes(v);
    const { h, m } = splitMinutesToHM(mins);
    setViewHoursH(h);
    setViewHoursM(m);
    setViewSeasonsWatched(v.seasons_watched || '');
    setViewWatchedEpisodes(v.watched_episodes ? JSON.parse(JSON.stringify(v.watched_episodes)) : {});
    setViewCustomSeasons(v.custom_seasons ? JSON.parse(JSON.stringify(v.custom_seasons)) : []);

    const isUnk = isUnknownViewing(v);
    setViewDateUnknown(isUnk);
    if (isUnk) {
      setViewYear('');
      setViewStart('');
      setViewEnd('');
      setMovieViewDate(getTodayDateString());
      setViewAdvanced(false);
      setAdvHMByYear({});
      setViewYearBreaks({});
    } else {
      setViewYear(v.year || '');
      setViewStart(v.start_date || '');
      setViewEnd(v.finish_date || '');
      setMovieViewDate(v.date || (v.year ? `X/X/${v.year}` : getTodayDateString()));
      const hasDatesOrAdv = !!(v.is_advanced || v.hours_by_year || v.start_date || v.finish_date);
      setViewAdvanced(hasDatesOrAdv);
      if (v.hours_by_year) {
        const mapped: { [year: string]: { h: string; m: string } } = {};
        Object.keys(v.hours_by_year).forEach((yr) => {
          mapped[yr] = splitMinutesToHM(hoursToMinutes(v.hours_by_year![yr]));
        });
        setAdvHMByYear(mapped);
      } else {
        setAdvHMByYear(v.year ? { [v.year]: { h, m } } : {});
      }
      setViewYearBreaks(v.year_breaks ? JSON.parse(JSON.stringify(v.year_breaks)) : {});
    }
    setEditingViewingIdx(idx);
  };

  const removeViewing = (idx: number) => {
    const updated = [...formData.viewings];
    updated.splice(idx, 1);
    setFormData({ ...formData, viewings: updated });
    if (editingViewingIdx === idx) {
      resetViewingForm(formData.media_type === 'movie' ? formData.duration_minutes : null);
    }
  };

  const buildAllEpisodesMap = (struct: TMDBSeriesStructure): { [season: string]: number[] } => {
    const fullMap: { [season: string]: number[] } = {};
    struct.seasons.forEach((s) => {
      const nums = s.episodes
        ? s.episodes.map((e) => e.episodeNumber)
        : Array.from({ length: s.episodeCount }, (_, i) => i + 1);
      if (nums.length > 0) fullMap[String(s.seasonNumber)] = nums;
    });
    return fullMap;
  };

  const buildCustomStructure = (seasonsList: CustomSeasonDef[]): TMDBSeriesStructure => ({
    tmdbId: 0,
    title: formData.title || '',
    totalSeasons: seasonsList.length,
    totalEpisodes: seasonsList.reduce((acc, s) => acc + s.episodeCount, 0),
    fallbackEpisodeRuntime: 0,
    seasons: seasonsList.map((s) => ({
      seasonNumber: s.seasonNumber,
      name: `Temporada ${s.seasonNumber}`,
      episodeCount: s.episodeCount,
    })),
  });

  const openEpisodeSelector = async () => {
    const clone: { [season: string]: number[] } = {};
    Object.keys(viewWatchedEpisodes).forEach((k) => {
      if (Array.isArray(viewWatchedEpisodes[k]) && viewWatchedEpisodes[k].length > 0) {
        clone[k] = [...viewWatchedEpisodes[k]];
      }
    });
    setDraftWatchedEpisodes(clone);
    setDraftCustomHoursH(viewHoursH);
    setDraftCustomHoursM(viewHoursM);

    const allowedBreaks: { [toYear: string]: YearBreakMarker } = {};
    if (viewAdvanced && advancedYearsRange.length > 1) {
      advancedYearsRange.slice(1).forEach((toY) => {
        if (viewYearBreaks[toY]) allowedBreaks[toY] = { ...viewYearBreaks[toY] };
      });
    }
    setDraftYearBreaks(allowedBreaks);
    setActiveBreakYear(advancedYearsRange.length > 1 ? advancedYearsRange[1] : '');

    const existingCustom: CustomSeasonDef[] =
      viewCustomSeasons.length > 0
        ? JSON.parse(JSON.stringify(viewCustomSeasons))
        : (formData.viewings || []).find((v: Viewing) => v.custom_seasons && v.custom_seasons.length > 0)?.custom_seasons || [];
    if (existingCustom.length > 0) {
      setCustomSeasons(JSON.parse(JSON.stringify(existingCustom)));
    }

    setExpandedEpisodeSeasons({ 1: true });
    setEpisodeModalVisible(true);

    const targetTmdbId = (formData.tmdb_id as number | null) ?? null;
    if (!targetTmdbId) {
      setSeriesStructure(null);
      setLoadingSeriesStructure(false);
      setEpisodeCustomMode(true);
      if (existingCustom.length === 0) {
        setCustomSeasons([{ seasonNumber: 1, episodeCount: 10 }]);
      }
      return;
    }

    let loadedStruct = seriesStructure && seriesStructure.tmdbId === targetTmdbId ? seriesStructure : null;
    if (!loadedStruct) {
      setLoadingSeriesStructure(true);
      try {
        loadedStruct = await fetchTMDBSeriesStructure(targetTmdbId);
        setSeriesStructure(loadedStruct);
      } catch (e) {
        console.error('TMDB series structure error:', e);
      } finally {
        setLoadingSeriesStructure(false);
      }
    } else {
      setLoadingSeriesStructure(false);
    }

    if (!loadedStruct || loadedStruct.seasons.length === 0) {
      setEpisodeCustomMode(true);
      if (existingCustom.length === 0) {
        setCustomSeasons([{ seasonNumber: 1, episodeCount: 10 }]);
      }
      return;
    }

    setEpisodeCustomMode(existingCustom.length > 0);
    if (Object.keys(clone).length === 0 && editingViewingIdx === null) {
      setDraftWatchedEpisodes(buildAllEpisodesMap(loadedStruct));
    }
  };

  const ensureSeasonEpisodesLoaded = async (seasonNumber: number): Promise<TMDBSeriesStructure | null> => {
    if (!seriesStructure) return null;
    const existingSeason = seriesStructure.seasons.find((s) => s.seasonNumber === seasonNumber);
    if (existingSeason?.episodes) return seriesStructure;

    setLoadingSeasonNum(seasonNumber);
    try {
      const eps = await fetchTMDBSeasonEpisodes(
        seriesStructure.tmdbId,
        seasonNumber,
        seriesStructure.fallbackEpisodeRuntime
      );
      const updatedStruct: TMDBSeriesStructure = {
        ...seriesStructure,
        seasons: seriesStructure.seasons.map((s) =>
          s.seasonNumber === seasonNumber ? { ...s, episodes: eps } : s
        ),
      };
      setSeriesStructure(updatedStruct);
      return updatedStruct;
    } catch (e) {
      console.error('TMDB season episodes error:', e);
      return seriesStructure;
    } finally {
      setLoadingSeasonNum(null);
    }
  };

  const toggleEpisodeSeasonExpand = async (seasonNumber: number) => {
    const willExpand = !expandedEpisodeSeasons[seasonNumber];
    setExpandedEpisodeSeasons((prev) => ({ ...prev, [seasonNumber]: willExpand }));
    if (willExpand && !episodeCustomMode) {
      await ensureSeasonEpisodesLoaded(seasonNumber);
    }
  };

  const toggleSeasonAllEpisodes = async (seasonNumber: number) => {
    let epNums: number[] = [];
    if (episodeCustomMode) {
      const customSeason = customSeasons.find((s) => s.seasonNumber === seasonNumber);
      if (!customSeason) return;
      epNums = Array.from({ length: customSeason.episodeCount }, (_, i) => i + 1);
    } else {
      const struct = await ensureSeasonEpisodesLoaded(seasonNumber);
      if (!struct) return;
      const season = struct.seasons.find((s) => s.seasonNumber === seasonNumber);
      if (!season) return;
      epNums = season.episodes
        ? season.episodes.map((e) => e.episodeNumber)
        : Array.from({ length: season.episodeCount }, (_, i) => i + 1);
    }

    const key = String(seasonNumber);
    setDraftWatchedEpisodes((prev) => {
      const curr = prev[key] || [];
      const isAllSelected = epNums.length > 0 && curr.length >= epNums.length;
      const next = { ...prev };
      if (isAllSelected) delete next[key];
      else next[key] = epNums;
      return next;
    });
  };

  const toggleSingleEpisode = (seasonNumber: number, episodeNumber: number) => {
    const key = String(seasonNumber);
    setDraftWatchedEpisodes((prev) => {
      const curr = prev[key] || [];
      const exists = curr.includes(episodeNumber);
      const updated = exists
        ? curr.filter((n) => n !== episodeNumber)
        : [...curr, episodeNumber].sort((a, b) => a - b);
      const next = { ...prev };
      if (updated.length === 0) delete next[key];
      else next[key] = updated;
      return next;
    });
  };

  const selectUpToEpisode = (seasonNumber: number, episodeNumber: number) => {
    const key = String(seasonNumber);
    const range = Array.from({ length: episodeNumber }, (_, i) => i + 1);
    setDraftWatchedEpisodes((prev) => ({ ...prev, [key]: range }));
  };

  const selectCompleteSeries = async () => {
    if (episodeCustomMode) {
      const fullMap: { [season: string]: number[] } = {};
      customSeasons.forEach((s) => {
        if (s.episodeCount > 0) {
          fullMap[String(s.seasonNumber)] = Array.from({ length: s.episodeCount }, (_, i) => i + 1);
        }
      });
      setDraftWatchedEpisodes(fullMap);
      return;
    }

    if (!seriesStructure) return;
    let currentStruct = seriesStructure;
    if (seriesStructure.seasons.length <= 12) {
      const missing = seriesStructure.seasons.filter((s) => !s.episodes);
      if (missing.length > 0) {
        setLoadingSeriesStructure(true);
        try {
          const loaded = await Promise.all(
            missing.map(async (s) => ({
              seasonNumber: s.seasonNumber,
              episodes: await fetchTMDBSeasonEpisodes(
                seriesStructure.tmdbId,
                s.seasonNumber,
                seriesStructure.fallbackEpisodeRuntime
              ),
            }))
          );
          currentStruct = {
            ...seriesStructure,
            seasons: seriesStructure.seasons.map((s) => {
              const found = loaded.find((l) => l.seasonNumber === s.seasonNumber);
              return found ? { ...s, episodes: found.episodes } : s;
            }),
          };
          setSeriesStructure(currentStruct);
        } finally {
          setLoadingSeriesStructure(false);
        }
      }
    }

    setDraftWatchedEpisodes(buildAllEpisodesMap(currentStruct));
  };

  const handleAddCustomSeason = () => {
    const nextNum = customSeasons.length > 0 ? Math.max(...customSeasons.map((s) => s.seasonNumber)) + 1 : 1;
    setCustomSeasons((prev) => [...prev, { seasonNumber: nextNum, episodeCount: 10 }]);
    setExpandedEpisodeSeasons((prev) => ({ ...prev, [nextNum]: true }));
  };

  const handleUpdateCustomSeasonEpisodes = (seasonNumber: number, newCount: number) => {
    const clamped = Math.max(1, Math.min(200, newCount || 1));
    setCustomSeasons((prev) =>
      prev.map((s) => (s.seasonNumber === seasonNumber ? { ...s, episodeCount: clamped } : s))
    );
    const key = String(seasonNumber);
    setDraftWatchedEpisodes((prev) => {
      if (!prev[key]) return prev;
      const trimmed = prev[key].filter((n) => n <= clamped);
      const next = { ...prev };
      if (trimmed.length === 0) delete next[key];
      else next[key] = trimmed;
      return next;
    });
    setDraftYearBreaks((prev) => {
      const next = { ...prev };
      let changed = false;
      Object.keys(next).forEach((toY) => {
        if (next[toY].season === seasonNumber && next[toY].episode > clamped) {
          delete next[toY];
          changed = true;
        }
      });
      return changed ? next : prev;
    });
  };

  const handleRemoveCustomSeason = (seasonNumber: number) => {
    if (customSeasons.length <= 1) return;
    setCustomSeasons((prev) => prev.filter((s) => s.seasonNumber !== seasonNumber));
    const key = String(seasonNumber);
    setDraftWatchedEpisodes((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
    setDraftYearBreaks((prev) => {
      const next = { ...prev };
      let changed = false;
      Object.keys(next).forEach((toY) => {
        if (next[toY].season === seasonNumber) {
          delete next[toY];
          changed = true;
        }
      });
      return changed ? next : prev;
    });
  };

  const switchEpisodeMode = (toCustom: boolean) => {
    if (toCustom) {
      if (customSeasons.length === 0) {
        if (seriesStructure && seriesStructure.seasons.length > 0) {
          setCustomSeasons(
            seriesStructure.seasons.map((s) => ({
              seasonNumber: s.seasonNumber,
              episodeCount: s.episodes?.length ?? s.episodeCount ?? 10,
            }))
          );
        } else {
          setCustomSeasons([{ seasonNumber: 1, episodeCount: 10 }]);
        }
      }
      if (!draftCustomHoursH.trim() && !draftCustomHoursM.trim() && draftEpisodeStats.totalMinutes > 0) {
        const { h, m } = splitMinutesToHM(draftEpisodeStats.totalMinutes);
        setDraftCustomHoursH(h);
        setDraftCustomHoursM(m);
      }
      setEpisodeCustomMode(true);
    } else if (seriesStructure && seriesStructure.seasons.length > 0) {
      setEpisodeCustomMode(false);
    }
  };

  const effectiveEpisodeStructure = useMemo(
    () => (episodeCustomMode ? buildCustomStructure(customSeasons) : seriesStructure),
    [episodeCustomMode, customSeasons, seriesStructure]
  );

  const draftEpisodeStats = useMemo(
    () => summarizeWatchedEpisodes(draftWatchedEpisodes, effectiveEpisodeStructure),
    [draftWatchedEpisodes, effectiveEpisodeStructure]
  );

  const draftActiveMinutes = useMemo(() => {
    if (episodeCustomMode) return parseHMToMinutes(draftCustomHoursH, draftCustomHoursM);
    return draftEpisodeStats.totalMinutes;
  }, [episodeCustomMode, draftCustomHoursH, draftCustomHoursM, draftEpisodeStats.totalMinutes]);

  const transitionYears = useMemo(
    () => (viewAdvanced && advancedYearsRange.length > 1 ? advancedYearsRange.slice(1) : []),
    [viewAdvanced, advancedYearsRange]
  );
  const hasMultiYearBreaksFeature = transitionYears.length > 0;

  useEffect(() => {
    if (transitionYears.length > 0 && (!activeBreakYear || !transitionYears.includes(activeBreakYear))) {
      setActiveBreakYear(transitionYears[0]);
    } else if (transitionYears.length === 0 && activeBreakYear) {
      setActiveBreakYear('');
    }
  }, [transitionYears, activeBreakYear]);

  const computePerYearEpisodeBreakdown = (
    watchedMap: { [season: string]: number[] },
    struct: TMDBSeriesStructure | null,
    yearsRange: string[],
    breaksMap: { [toYear: string]: YearBreakMarker },
    customMode: boolean,
    customTotalMins: number
  ): { [year: string]: { episodes: number; minutes: number } } => {
    const result: { [year: string]: { episodes: number; minutes: number } } = {};
    yearsRange.forEach((y) => {
      result[y] = { episodes: 0, minutes: 0 };
    });
    if (yearsRange.length === 0) return result;

    const placedBreaks = yearsRange
      .slice(1)
      .filter((toY) => !!breaksMap[toY])
      .map((toY) => ({ toYear: toY, marker: breaksMap[toY] }));

    const seasonLookup = new Map<number, TMDBSeriesStructure['seasons'][number]>();
    (struct?.seasons || []).forEach((s) => seasonLookup.set(s.seasonNumber, s));
    const fallbackEpMin = struct?.fallbackEpisodeRuntime || 45;

    let totalSelectedEps = 0;
    Object.keys(watchedMap).forEach((sKey) => {
      const sNum = parseInt(sKey, 10);
      if (isNaN(sNum)) return;
      const eps = watchedMap[sKey] || [];
      const sInfo = seasonLookup.get(sNum);
      const epRuntimeMap = new Map((sInfo?.episodes || []).map((e) => [e.episodeNumber, e.runtime]));

      eps.forEach((epNum) => {
        let assignedYear = yearsRange[0];
        for (const pb of placedBreaks) {
          if (compareSeasonEp({ season: sNum, episode: epNum }, pb.marker) > 0) {
            assignedYear = pb.toYear;
          }
        }
        if (!result[assignedYear]) result[assignedYear] = { episodes: 0, minutes: 0 };
        result[assignedYear].episodes += 1;
        totalSelectedEps += 1;
        if (!customMode) {
          const epMin = epRuntimeMap.get(epNum) ?? fallbackEpMin;
          result[assignedYear].minutes += epMin;
        }
      });
    });

    if (customMode && customTotalMins > 0 && totalSelectedEps > 0) {
      let distributed = 0;
      let lastYearWithEps: string | null = null;
      yearsRange.forEach((y) => {
        if (result[y].episodes > 0) {
          const mins = Math.round((customTotalMins * result[y].episodes) / totalSelectedEps);
          result[y].minutes = mins;
          distributed += mins;
          lastYearWithEps = y;
        }
      });
      if (lastYearWithEps && distributed !== customTotalMins) {
        result[lastYearWithEps].minutes = Math.max(
          0,
          result[lastYearWithEps].minutes + (customTotalMins - distributed)
        );
      }
    }

    return result;
  };

  const draftPerYearBreakdown = useMemo(() => {
    if (!hasMultiYearBreaksFeature) return null;
    const hasAnyPlaced = transitionYears.some((toY) => !!draftYearBreaks[toY]);
    if (!hasAnyPlaced) return null;
    return computePerYearEpisodeBreakdown(
      draftWatchedEpisodes,
      effectiveEpisodeStructure,
      advancedYearsRange,
      draftYearBreaks,
      episodeCustomMode,
      parseHMToMinutes(draftCustomHoursH, draftCustomHoursM)
    );
  }, [
    hasMultiYearBreaksFeature,
    transitionYears,
    draftYearBreaks,
    draftWatchedEpisodes,
    effectiveEpisodeStructure,
    advancedYearsRange,
    episodeCustomMode,
    draftCustomHoursH,
    draftCustomHoursM,
  ]);

  const toggleYearBreakAtEpisode = (seasonNumber: number, episodeNumber: number) => {
    const targetYear =
      activeBreakYear && transitionYears.includes(activeBreakYear) ? activeBreakYear : transitionYears[0];
    if (!targetYear) return;

    const currentMarker = draftYearBreaks[targetYear];
    if (currentMarker && currentMarker.season === seasonNumber && currentMarker.episode === episodeNumber) {
      setDraftYearBreaks((prev) => {
        const next = { ...prev };
        delete next[targetYear];
        return next;
      });
      return;
    }

    const candidate: YearBreakMarker = { season: seasonNumber, episode: episodeNumber };
    const targetIdx = transitionYears.indexOf(targetYear);
    for (let i = 0; i < transitionYears.length; i++) {
      const otherYear = transitionYears[i];
      const otherMarker = draftYearBreaks[otherYear];
      if (!otherMarker) continue;
      if (i < targetIdx && compareSeasonEp(candidate, otherMarker) <= 0) {
        showAppDialog(
          'Orden de cambio de año',
          `El cambio a ${targetYear} debe situarse después del cambio a ${otherYear} (S${otherMarker.season} E${otherMarker.episode}).`
        );
        return;
      }
      if (i > targetIdx && compareSeasonEp(candidate, otherMarker) >= 0) {
        showAppDialog(
          'Orden de cambio de año',
          `El cambio a ${targetYear} debe situarse antes del cambio a ${otherYear} (S${otherMarker.season} E${otherMarker.episode}).`
        );
        return;
      }
    }

    setDraftYearBreaks((prev) => ({ ...prev, [targetYear]: candidate }));
  };

  const removeYearBreak = (toYear: string) => {
    setDraftYearBreaks((prev) => {
      const next = { ...prev };
      delete next[toYear];
      return next;
    });
  };

  const applyEpisodeSelection = () => {
    setViewWatchedEpisodes(draftWatchedEpisodes);
    setViewSeasonsWatched(draftEpisodeStats.summary);
    setViewCustomSeasons(episodeCustomMode ? customSeasons : []);

    const cleanedBreaks: { [toYear: string]: YearBreakMarker } = {};
    if (hasMultiYearBreaksFeature) {
      transitionYears.forEach((toY) => {
        if (draftYearBreaks[toY]) cleanedBreaks[toY] = draftYearBreaks[toY];
      });
    }
    setViewYearBreaks(cleanedBreaks);

    const { h, m } = splitMinutesToHM(draftActiveMinutes);
    if (hasMultiYearBreaksFeature && Object.keys(cleanedBreaks).length > 0 && draftPerYearBreakdown) {
      if (!episodeCustomMode || draftActiveMinutes > 0) {
        setAdvHMByYear((prev) => {
          const next = { ...prev };
          advancedYearsRange.forEach((yr) => {
            next[yr] = splitMinutesToHM(draftPerYearBreakdown[yr]?.minutes || 0);
          });
          return next;
        });
      }
      if (draftActiveMinutes > 0) {
        setViewHoursH(h);
        setViewHoursM(m);
      }
    } else if (episodeCustomMode || draftActiveMinutes > 0) {
      setViewHoursH(h);
      setViewHoursM(m);
      if (viewAdvanced && advancedYearsRange.length === 1) {
        setAdvHMByYear((prev) => ({ ...prev, [advancedYearsRange[0]]: { h, m } }));
      }
    }
    setEpisodeModalVisible(false);
  };

  // --- TMDB HANDLERS ---
  const handleFetchCover = async () => {
    if (!formData.title || formData.title.trim().length < 2) {
      return showAppDialog('Escribe un título', 'Pon el nombre de la película o serie antes de buscar la carátula.');
    }
    setFetchingCover(true);
    try {
      const cover = await fetchTMDBCover(formData.title, formData.media_type);
      if (cover) updateField('cover_url', cover);
      else showAppDialog('No encontrado', 'No se encontró carátula en TMDB para este título.');
    } catch {
      showAppDialog('Error', 'Error de conexión con TMDB.', undefined, { tone: 'danger' });
    } finally {
      setFetchingCover(false);
    }
  };

  const handleAutoAssignGenres = async () => {
    if (!formData.title || formData.title.trim().length < 2) {
      return showAppDialog('Escribe un título', 'Pon el título antes de buscar géneros.');
    }
    setFetchingGenres(true);
    try {
      const res = await fetchTMDBGenres(formData.title, formData.media_type);
      if (res && res.genres.length > 0) {
        const missing = res.genres.filter((g) => !genreOptions.includes(g));
        if (missing.length > 0) setGenreOptions((prev) => [...prev, ...missing]);
        updateField('genres', res.genres.join(', '));
      } else {
        showAppDialog('Info', 'No se encontraron géneros en TMDB para este título.');
      }
    } catch {
      showAppDialog('Error', 'Error al conectar con TMDB.', undefined, { tone: 'danger' });
    } finally {
      setFetchingGenres(false);
    }
  };

  const handleAutoAssignSummary = async () => {
    if (!formData.title || formData.title.trim().length < 2) {
      return showAppDialog('Escribe un título', 'Pon el título primero.');
    }
    setFetchingSummary(true);
    try {
      const res = await fetchTMDBSummary(formData.title, formData.media_type);
      if (res && res.overview) updateField('comment', res.overview);
      else showAppDialog('Info', 'Sin sinopsis disponible en TMDB.');
    } catch {
      showAppDialog('Error', 'Fallo de conexión con TMDB.', undefined, { tone: 'danger' });
    } finally {
      setFetchingSummary(false);
    }
  };

  const libraryPeopleIndex = useMemo(() => {
    if (!searchModalVisible || searchType !== 'cast') return [];
    const map = new Map<
      string,
      { name: string; normName: string; profilePath?: string; kind: 'director' | 'cast'; itemIds: Set<number> }
    >();
    items.forEach((w) => {
      if (!Array.isArray(w.credits)) return;
      w.credits.forEach((c) => {
        const key = normalizePersonSearch(c.name);
        if (!key) return;
        const existing = map.get(key);
        if (existing) {
          existing.itemIds.add(w.id);
          if (!existing.profilePath && c.profilePath) existing.profilePath = c.profilePath;
          if (c.kind === 'director') existing.kind = 'director';
        } else {
          map.set(key, {
            name: c.name,
            normName: key,
            profilePath: c.profilePath,
            kind: c.kind || 'cast',
            itemIds: new Set([w.id]),
          });
        }
      });
    });
    return Array.from(map.values())
      .map((entry) => ({
        name: entry.name,
        normName: entry.normName,
        profilePath: entry.profilePath,
        kind: entry.kind,
        count: entry.itemIds.size,
      }))
      .sort((a, b) => (b.count !== a.count ? b.count - a.count : a.normName < b.normName ? -1 : a.normName > b.normName ? 1 : 0));
  }, [items, searchModalVisible, searchType]);

  const handleAutoAssignCredits = async () => {
    const targetId = formData.tmdb_id as number | null;
    if (!targetId && (!formData.title || formData.title.trim().length < 2)) {
      return showAppDialog('Escribe un título', 'Pon el título primero.');
    }
    setFetchingCredits(true);
    try {
      const res = targetId
        ? await fetchTMDBCredits(targetId, formData.media_type, 24)
        : await fetchTMDBCreditsByTitle(formData.title, formData.media_type, 24);
      if (res && res.length > 0) {
        updateField('credits', res);
        setFullTmdbCredits(null);
      } else {
        showAppDialog('Info', 'No se encontró reparto en TMDB.');
      }
    } catch {
      showAppDialog('Error', 'Fallo de conexión con TMDB.', undefined, { tone: 'danger' });
    } finally {
      setFetchingCredits(false);
    }
  };

  const handleLoadFullTmdbCredits = async () => {
    const targetId = formData.tmdb_id as number | null;
    if (!targetId) return;
    setLoadingFullTmdbCredits(true);
    try {
      const res = await fetchTMDBCredits(targetId, formData.media_type, 150);
      if (res && res.length > 0) {
        setFullTmdbCredits(res);
      } else {
        showAppDialog('Info', 'No se encontraron más créditos en TMDB.');
      }
    } catch {
      showAppDialog('Error', 'Error al cargar el reparto completo de TMDB.', undefined, { tone: 'danger' });
    } finally {
      setLoadingFullTmdbCredits(false);
    }
  };

  const handleAddManualCredit = () => {
    const clean = newCreditName.trim();
    if (!clean) return;
    const current: TMDBCreditPerson[] = Array.isArray(formData.credits) ? [...formData.credits] : [];
    const normNew = normalizePersonSearch(clean);
    if (current.some((c) => normalizePersonSearch(c.name) === normNew)) {
      showAppDialog('Duplicado', 'Esa persona ya está en el reparto.');
      return;
    }
    const roleLabel =
      newCreditKind === 'director'
        ? formData.media_type === 'series'
          ? 'Creador'
          : 'Director'
        : undefined;
    const entry: TMDBCreditPerson = {
      name: clean,
      ...(roleLabel ? { role: roleLabel } : {}),
      kind: newCreditKind,
    };
    const next = newCreditKind === 'director' ? [entry, ...current] : [...current, entry];
    updateField('credits', next);
    setNewCreditName('');
    setShowAddCreditForm(false);
  };

  const librarySagasIndex = useMemo(() => {
    if (!sagaModalVisible && !(searchModalVisible && searchType === 'saga')) return [];
    const map = new Map<string, { name: string; normName: string; itemIds: Set<number> }>();
    items.forEach((w) => {
      const clean = (w.saga || '').trim();
      if (!clean) return;
      const key = normalizePersonSearch(clean);
      if (!key) return;
      const existing = map.get(key);
      if (existing) {
        existing.itemIds.add(w.id);
      } else {
        map.set(key, { name: clean, normName: key, itemIds: new Set([w.id]) });
      }
    });
    return Array.from(map.values())
      .map((entry) => ({ name: entry.name, normName: entry.normName, count: entry.itemIds.size }))
      .sort((a, b) => (b.count !== a.count ? b.count - a.count : a.normName < b.normName ? -1 : a.normName > b.normName ? 1 : 0));
  }, [items, sagaModalVisible, searchModalVisible, searchType]);

  const listCountsMap = useMemo(() => {
    if (!listPickerModalVisible) return new Map<string, number>();
    const map = new Map<string, number>();
    items.forEach((w) => {
      if (Array.isArray(w.lists)) {
        w.lists.forEach((l) => {
          const clean = (l || '').trim();
          if (clean) map.set(clean, (map.get(clean) || 0) + 1);
        });
      }
    });
    return map;
  }, [items, listPickerModalVisible]);

  const handleRemoveSagaFromAll = async (sagaName: string) => {
    const normTarget = normalizePersonSearch(sagaName);
    const affectedIds = items
      .filter((w) => w.saga && normalizePersonSearch(w.saga) === normTarget)
      .map((w) => w.id);
    if (affectedIds.length > 0) {
      await Promise.all(
        affectedIds.map((id) => supabase.from('watches').update({ saga: null }).eq('id', id))
      );
      fetchItems();
    }
    if (formData.saga && normalizePersonSearch(formData.saga) === normTarget) {
      updateField('saga', '');
    }
  };

  const handleFilterBySaga = (sagaName: string) => {
    setSagaModalVisible(false);
    setListPickerModalVisible(false);
    setModalVisible(false);
    setActiveFilter({ type: 'saga', value: sagaName });
    if (currentTab === 'stats') {
      setCurrentTab('movie_watched');
    }
  };

  const handleRemoveCredit = (personName: string) => {
    const current: TMDBCreditPerson[] = Array.isArray(formData.credits) ? formData.credits : [];
    const normTarget = normalizePersonSearch(personName);
    updateField(
      'credits',
      current.filter((c) => normalizePersonSearch(c.name) !== normTarget)
    );
  };

  const confirmClearAllCredits = () => {
    const count = Array.isArray(formData.credits) ? formData.credits.length : 0;
    if (count === 0) return;
    showAppDialog(
      'Borrar reparto',
      `¿Seguro que quieres borrar las ${count} personas del reparto de esta ficha?`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Borrar todo',
          style: 'destructive',
          onPress: () => {
            updateField('credits', []);
            setFullTmdbCredits(null);
            setShowAddCreditForm(false);
            setRepartoModalVisible(false);
          },
        },
      ],
      { tone: 'danger' }
    );
  };

  const handleFilterByPerson = (personName: string) => {
    setRepartoModalVisible(false);
    setModalVisible(false);
    setActiveFilter({ type: 'cast', value: personName });
    if (currentTab === 'stats') {
      const targetTab =
        statsMediaFilter === 'series'
          ? 'series_watched'
          : statsMediaFilter === 'movie'
          ? 'movie_watched'
          : lastWatchedMedia === 'series'
          ? 'series_watched'
          : 'movie_watched';
      setCurrentTab(targetTab);
    }
  };

  const handleCreditPersonPress = (person: TMDBCreditPerson, allowRemove: boolean) => {
    const isDir = person.kind === 'director';
    const dirLabel = formData.media_type === 'series' ? 'Creador' : 'Director';
    const subtitle = person.role || (isDir ? dirLabel : 'Reparto');
    const buttons: AppDialogButton[] = [
      {
        text: 'Buscar en mi lista',
        style: 'primary',
        icon: 'search-outline',
        onPress: () => handleFilterByPerson(person.name),
      },
    ];
    if (allowRemove) {
      buttons.push({
        text: 'Quitar del reparto',
        style: 'destructive',
        icon: 'trash-outline',
        onPress: () => handleRemoveCredit(person.name),
      });
    }
    buttons.push({ text: 'Cancelar', style: 'cancel' });

    showAppDialog(person.name, undefined, buttons, {
      tone: 'accent',
      person: {
        name: person.name,
        role: subtitle,
        profilePath: person.profilePath,
        isDirector: isDir,
        badgeLabel: isDir ? (formData.media_type === 'series' ? 'CRE' : 'DIR') : undefined,
      },
    });
  };

  const runTMDBSearch = async (query: string, targetType: MediaType) => {
    if (query.trim().length < 2) {
      setSuggestions([]);
      setShowSuggestions(false);
      return;
    }
    setLoadingSuggestions(true);
    try {
      const results = await searchTMDBMedia(query, targetType);
      if (mediaTypeRef.current !== targetType) return;
      setSuggestions(results);
      setShowSuggestions(results.length > 0);
    } catch (e) {
      console.error('TMDB search error:', e);
    } finally {
      setLoadingSuggestions(false);
    }
  };

  const handleTitleChange = (text: string) => {
    updateField('title', text);
    if (searchTimeout.current) clearTimeout(searchTimeout.current);
    searchTimeout.current = setTimeout(() => {
      runTMDBSearch(text, mediaTypeRef.current);
    }, 450);
  };

  const handleMediaTypeChange = (newType: MediaType) => {
    mediaTypeRef.current = newType;
    setFormData((p: any) => ({
      ...p,
      media_type: newType,
      ...(newType === 'movie' && p.play_priority === 'Viendo' ? { play_priority: '' } : {}),
    }));
    setSuggestions([]);
    if (showSuggestions && formData.title && formData.title.trim().length >= 2) {
      runTMDBSearch(formData.title, newType);
    }
  };

  const selectSuggestion = async (suggestion: TMDBSearchSuggestion) => {
    setShowSuggestions(false);
    setSuggestions([]);

    const currentGenreList = formData.genres ? formData.genres.split(', ').filter(Boolean) : [];
    const nextPatch: any = {
      title: suggestion.title || formData.title,
      media_type: suggestion.mediaType,
      tmdb_id: suggestion.tmdbId,
    };
    if (suggestion.coverUrl) nextPatch.cover_url = suggestion.coverUrl;
    if (autoSummaryEnabled && suggestion.overview) nextPatch.comment = suggestion.overview;
    if (autoGenreEnabled && suggestion.genres.length > 0) {
      const missing = suggestion.genres.filter((g) => !genreOptions.includes(g));
      if (missing.length > 0) setGenreOptions((prev) => [...prev, ...missing]);
      nextPatch.genres = suggestion.genres.join(', ');
    } else if (currentGenreList.length > 0) {
      nextPatch.genres = currentGenreList.join(', ');
    }

    setFormData((prev: any) => ({ ...prev, ...nextPatch }));

    setLoadingDetails(true);
    try {
      const [detailsRes, structRes] = await Promise.allSettled([
        fetchTMDBDetails(suggestion.tmdbId, suggestion.mediaType),
        suggestion.mediaType === 'series'
          ? fetchTMDBSeriesStructure(suggestion.tmdbId)
          : Promise.resolve(null),
      ]);

      const details = detailsRes.status === 'fulfilled' ? detailsRes.value : null;
      const struct = structRes.status === 'fulfilled' ? structRes.value : null;

      if (details) {
        setFormData((prev: any) => {
          const updated = {
            ...prev,
            title: details.title || prev.title,
            cover_url: details.coverUrl || prev.cover_url,
            tmdb_id: details.tmdbId,
            duration_minutes: details.durationMinutes,
            total_seasons: details.totalSeasons,
            total_episodes: details.totalEpisodes,
          };
          if (autoSummaryEnabled && details.overview) updated.comment = details.overview;
          if (autoGenreEnabled && details.genres.length > 0) {
            const missing = details.genres.filter((g) => !genreOptions.includes(g));
            if (missing.length > 0) setGenreOptions((gPrev) => [...gPrev, ...missing]);
            updated.genres = details.genres.join(', ');
          }
          if (autoDurationEnabled && details.durationMinutes && (!prev.hours || Number(prev.hours) === 0)) {
            updated.hours = String(minutesToDecimalHours(details.durationMinutes));
          }
          if (details.credits && details.credits.length > 0) {
            updated.credits = details.credits;
          }
          if (prev.status === 'pendiente' && details.isUpcoming && details.releaseDateFormatted && !prev.release_date) {
            updated.release_date = details.releaseDateFormatted;
          }
          return updated;
        });
        setFullTmdbCredits(null);
        setTmdbSuggestedSaga(details.collectionName || null);
      }

      if (suggestion.mediaType === 'series' && struct) {
        setSeriesStructure(struct);
        setEpisodeCustomMode(false);
        if (editingViewingIdx === null && struct.seasons.length > 0) {
          const fullMap = buildAllEpisodesMap(struct);
          const stats = summarizeWatchedEpisodes(fullMap, struct);
          const bestMinutes =
            (struct.seasons.length <= 6 && stats.totalMinutes > 0)
              ? stats.totalMinutes
              : details?.durationMinutes || stats.totalMinutes;
          setViewWatchedEpisodes(fullMap);
          setViewCustomSeasons([]);
          setViewYearBreaks({});
          setViewSeasonsWatched(stats.summary);
          if (autoDurationEnabled && bestMinutes > 0) {
            const { h, m } = splitMinutesToHM(bestMinutes);
            setViewHoursH(h);
            setViewHoursM(m);
          }
        }
      } else if (suggestion.mediaType === 'movie' && autoDurationEnabled && details?.durationMinutes) {
        if (!viewHoursH.trim() && !viewHoursM.trim()) {
          const { h, m } = splitMinutesToHM(details.durationMinutes);
          setViewHoursH(h);
          setViewHoursM(m);
        }
      }
    } catch (e) {
      console.error('TMDB details error:', e);
    } finally {
      setLoadingDetails(false);
    }
  };

  // --- TIER LIST EXPORT ---
  const handleExportTierList = () => {
    if (isExportingTierList) return;
    setIsExportingTierList(true);
  };

  useEffect(() => {
    if (!isExportingTierList) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        if (viewShotRef.current) {
          const uri = await captureRef(viewShotRef.current, { format: 'png', quality: 1 });
          if (cancelled) return;
          Image.getSize(
            uri,
            (w, h) => {
              setPreviewAspect(w / h);
              setPreviewUri(uri);
              setPreviewVisible(true);
            },
            () => {
              setPreviewUri(uri);
              setPreviewVisible(true);
            }
          );
        }
      } catch {
        if (!cancelled) {
          showAppDialog('Error', 'No se pudo generar la captura.', undefined, { tone: 'danger' });
        }
      } finally {
        if (!cancelled) {
          setIsExportingTierList(false);
        }
      }
    }, 450);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [isExportingTierList]);

  const saveImageToGallery = async () => {
    if (!previewUri) return;
    try {
      const { status } = await MediaLibrary.requestPermissionsAsync();
      if (status !== 'granted') return showAppDialog('Permiso denegado', 'Necesitamos acceso a la galería.', undefined, { tone: 'danger' });
      await MediaLibrary.saveToLibraryAsync(previewUri);
      showAppDialog('¡Guardado!', 'La imagen se ha guardado en tu galería.');
      setPreviewVisible(false);
    } catch {
      showAppDialog('Error', 'No se pudo guardar la imagen.', undefined, { tone: 'danger' });
    }
  };

  // --- RULETA ---
  const openRouletteModal = () => {
    spinValue.stopAnimation();
    spinValue.setValue(0);
    setRouletteSpinning(false);
    setRouletteSettingsOpen(false);
    setRouletteVisible(true);
  };

  const closeRouletteModal = () => {
    spinValue.stopAnimation();
    setRouletteSpinning(false);
    setRouletteSettingsOpen(false);
    setRouletteVisible(false);
  };

  const handleRouletteSpin = () => {
    if (rouletteSpinning) return;
    setRouletteSettingsOpen(false);
    const { mediaType } = getTabMediaAndStatus(currentTab);

    const eligible = items.filter((w) => {
      if (w.status !== 'pendiente' || w.media_type !== mediaType) return false;
      const cat = w.play_priority || 'Sin Prioridad';
      if (cat === 'Viendo') return false;
      if (rouletteExcludedCategories.includes(cat)) return false;
      return true;
    });

    if (eligible.length === 0) {
      return showAppDialog(
        '¡Vaya!',
        `No hay ${mediaType === 'series' ? 'series' : 'películas'} pendientes en las categorías activadas para la ruleta.`
      );
    }

    setRouletteSpinning(true);
    spinValue.setValue(0);
    Animated.timing(spinValue, { toValue: 1, duration: 4000, easing: Easing.out(Easing.ease), useNativeDriver: true }).start(({ finished }) => {
      if (finished) {
        const picked = eligible[Math.floor(Math.random() * eligible.length)];
        setTimeout(() => {
          setRouletteSpinning(false);
          setRouletteVisible(false);
          setWinnerItem(picked);
          setWinnerModalVisible(true);
        }, 500);
      } else {
        setRouletteSpinning(false);
      }
    });
  };
  const spin = spinValue.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '1800deg'] });

  // --- REORDER ---
  const handleReorder = ({ from, to }: { from: number; to: number }) => {
    const data = getFlatData();
    if (from < 0 || from >= data.length) return;
    const { mediaType } = getTabMediaAndStatus(currentTab);

    if (isWatchedTab(currentTab) && sortMode === 'year') {
      const movedItem = data[from];
      if (movedItem.type !== 'item' || !movedItem.data) return;
      const yearKey = movedItem.sectionKey;
      if (!yearKey) return;

      const yearIndices: number[] = [];
      data.forEach((it, idx) => {
        if (it.type === 'item' && it.sectionKey === yearKey) yearIndices.push(idx);
      });
      if (yearIndices.length <= 1) return;

      const clampedTo = Math.max(yearIndices[0], Math.min(to, yearIndices[yearIndices.length - 1]));
      if (clampedTo === from) return;

      const newData = [...data];
      const [moved] = newData.splice(from, 1);
      newData.splice(clampedTo, 0, moved);

      const newOrderForYear: number[] = [];
      newData.forEach((it) => {
        if (it.type === 'item' && it.sectionKey === yearKey && it.data) newOrderForYear.push(it.data.id);
      });

      const orderStorageKey = `${mediaType}_${yearKey}`;
      setYearOrders((prev) => {
        const updated = { ...prev, [orderStorageKey]: newOrderForYear };
        AsyncStorage.setItem(YEAR_ORDERS_STORAGE_KEY, JSON.stringify(updated)).catch(() => {});
        return updated;
      });
      return;
    }

    const newData = [...data];
    const [movedItem] = newData.splice(from, 1);
    newData.splice(to, 0, movedItem);
    onDataChange(newData);
  };

  const onDataChange = async (data: FlatListItem[]) => {
    if (activeFilter) return;
    if (isWatchedTab(currentTab) && sortMode !== 'tier') return;
    const { mediaType, status } = getTabMediaAndStatus(currentTab);

    const newTabItems: WatchItem[] = [];
    let currentSectionKey = '';
    let currentRankCounter = 0;
    const rankUpdates: any[] = [];

    data.forEach((item) => {
      if (item.type === 'header') {
        currentSectionKey = item.sectionKey!;
        currentRankCounter = 0;
      } else if (item.type === 'item' && item.data) {
        const w = { ...item.data };
        let needsUpdate = false;
        const updatePayload: any = { id: w.id };

        if (isWatchedTab(currentTab) && w.tier !== currentSectionKey) {
          w.tier = currentSectionKey;
          updatePayload.tier = currentSectionKey;
          needsUpdate = true;
        } else if (isPendingTab(currentTab) && w.play_priority !== currentSectionKey) {
          w.play_priority = currentSectionKey;
          updatePayload.play_priority = currentSectionKey;
          needsUpdate = true;
        }

        const rankField = isPendingTab(currentTab) ? 'play_priority_rank' : 'tier_rank';
        if ((w as any)[rankField] !== currentRankCounter) {
          (w as any)[rankField] = currentRankCounter;
          updatePayload[rankField] = currentRankCounter;
          needsUpdate = true;
        }

        newTabItems.push(w);
        if (needsUpdate) {
          rankUpdates.push(updatePayload);
        }
        currentRankCounter++;
      }
    });

    const otherItems = items.filter((w) => w.media_type !== mediaType || w.status !== status);
    const visibleIds = new Set(newTabItems.map((w) => w.id));
    const hiddenItems = items.filter((w) => !visibleIds.has(w.id) && w.media_type === mediaType && w.status === status);

    isDragUpdate.current = true;
    setItems([...otherItems, ...newTabItems, ...hiddenItems]);
    if (rankUpdates.length > 0) {
      supabase
        .rpc('batch_update_watch_order', { p_updates: rankUpdates })
        .then(({ error }) => {
          if (error) console.error('Error al guardar reordenación:', error.message);
        });
    }
  };

  // --- FILTRADO ---
  const checkFilter = useCallback(
    (w: WatchItem) => {
      if (!activeFilter) return true;
      const expanded = expandViewingsForLogic(w.viewings);

      if (Array.isArray(activeFilter.value)) {
        if (activeFilter.type === 'genre') {
          return activeFilter.value.every((f) => w.genres?.includes(f));
        }
        return true;
      }
      if (activeFilter.type === 'list') {
        return w.lists ? w.lists.includes(activeFilter.value) : false;
      }

      const val = activeFilter.value.toLowerCase();
      switch (activeFilter.type) {
        case 'name':
          return w.title.toLowerCase().includes(val);
        case 'cast': {
          const normVal = normalizePersonSearch(activeFilter.value);
          return (
            Array.isArray(w.credits) &&
            w.credits.some((c) => normalizePersonSearch(c.name).includes(normVal))
          );
        }
        case 'saga': {
          const normVal = normalizePersonSearch(activeFilter.value);
          return !!w.saga && normalizePersonSearch(w.saga).includes(normVal);
        }
        case 'genre':
          return w.genres ? w.genres.some((g) => g.toLowerCase().includes(val)) : false;
        case 'year':
          if (expanded.length > 0) return expanded.some((v) => v.year === val);
          return w.finish_year === parseInt(val, 10);
        default:
          return true;
      }
    },
    [activeFilter]
  );

  const movePriority = (prioName: string, direction: 'up' | 'down', visibleList: string[]) => {
    const visibleIdx = visibleList.indexOf(prioName);
    const targetVisibleIdx = direction === 'up' ? visibleIdx - 1 : visibleIdx + 1;
    if (visibleIdx === -1 || targetVisibleIdx < 0 || targetVisibleIdx >= visibleList.length) return;
    const neighborName = visibleList[targetVisibleIdx];
    const next = [...priorityOptions];
    const idxA = next.indexOf(prioName);
    const idxB = next.indexOf(neighborName);
    if (idxA === -1 || idxB === -1) return;
    [next[idxA], next[idxB]] = [next[idxB], next[idxA]];
    setPriorityOptions(next);
  };

  const activeWatchedMedia: MediaType = currentTab === 'series_watched' ? 'series' : 'movie';
  const tierListItems = useMemo(() => {
    return items.filter(checkFilter).filter((w) => w.media_type === activeWatchedMedia && w.status === 'visto');
  }, [items, checkFilter, activeWatchedMedia]);

  const getFlatData = useCallback((): FlatListItem[] => {
    if (currentTab === 'stats') return [];
    const flatList: FlatListItem[] = [];
    const { mediaType, status } = getTabMediaAndStatus(currentTab);

    const statusFilter = (w: WatchItem, key: string) => {
      if (w.media_type !== mediaType || w.status !== status) return false;
      if (status === 'visto') {
        if (sortMode === 'hours') return true;
        if (sortMode === 'year') {
          const expanded = expandViewingsForLogic(w.viewings);
          if (key === 'Sin Año') {
            const hasKnownYear = !!w.finish_year || expanded.some((v) => isValidYearString(v.year));
            return !hasKnownYear;
          }
          const targetYear = parseInt(key, 10);
          return expanded.some((v) => parseInt(v.year, 10) === targetYear) || w.finish_year === targetYear;
        }
        const isFallback = key === 'Sin Tier';
        return isFallback ? !w.tier || w.tier === 'Sin Tier' : w.tier === key;
      }
      const effectivePrio = mediaType === 'movie' && w.play_priority === 'Viendo' ? 'Sin Prioridad' : w.play_priority;
      const isFallback = key === 'Sin Prioridad';
      return isFallback ? !effectivePrio || effectivePrio === 'Sin Prioridad' : effectivePrio === key;
    };

    const addSection = (key: string, title: string, sortField: string) => {
      const sectionItems = items.filter((w) => statusFilter(w, key)).filter(checkFilter);

      if (sortMode === 'year' && status === 'visto') {
        const orderKey = `${mediaType}_${key}`;
        const customOrder = yearOrders[orderKey];
        if (customOrder && customOrder.length > 0) {
          sectionItems.sort((a, b) => {
            const idxA = customOrder.indexOf(a.id);
            const idxB = customOrder.indexOf(b.id);
            if (idxA !== -1 && idxB !== -1) return idxA - idxB;
            if (idxA !== -1) return -1;
            if (idxB !== -1) return 1;
            const timeA = a.created_at ? new Date(a.created_at).getTime() : 0;
            const timeB = b.created_at ? new Date(b.created_at).getTime() : 0;
            if (timeA !== timeB) return timeB - timeA;
            return (b.id || 0) - (a.id || 0);
          });
        } else {
          sectionItems.sort((a, b) => {
            const timeA = a.created_at ? new Date(a.created_at).getTime() : 0;
            const timeB = b.created_at ? new Date(b.created_at).getTime() : 0;
            if (timeA !== timeB) return timeB - timeA;
            return (b.id || 0) - (a.id || 0);
          });
        }
      } else if (sortMode === 'hours' && status === 'visto' && sortField === 'hours') {
        sectionItems.sort((a, b) => {
          let hA = Number(a.hours || 0);
          let hB = Number(b.hours || 0);
          if (activeFilter && activeFilter.type === 'year' && !Array.isArray(activeFilter.value)) {
            hA = 0;
            hB = 0;
            const year = activeFilter.value;
            const expA = expandViewingsForLogic(a.viewings);
            const expB = expandViewingsForLogic(b.viewings);
            if (expA.length > 0) expA.forEach((v) => { if (v.year === year) hA += parseFloat(v.hours) || 0; });
            else if (a.finish_year === parseInt(year, 10)) hA = Number(a.hours || 0);

            if (expB.length > 0) expB.forEach((v) => { if (v.year === year) hB += parseFloat(v.hours) || 0; });
            else if (b.finish_year === parseInt(year, 10)) hB = Number(b.hours || 0);
          }
          return sortDirection === 'desc' ? hB - hA : hA - hB;
        });
      } else {
        sectionItems.sort((a: any, b: any) => (a[sortField] || 0) - (b[sortField] || 0));
      }

      if (sectionItems.length > 0) {
        flatList.push({ type: 'header', id: `hdr-${key}`, key: `hdr-${key}`, title, sectionKey: key, isCollapsed: !!collapsedSections[key] });
        if (!collapsedSections[key]) {
          let itemsToShow = sectionItems;
          let hasHidden = false;
          let remaining = 0;

          if (status === 'pendiente' && !expandedLists[key] && sectionItems.length > 3) {
            itemsToShow = sectionItems.slice(0, 3);
            hasHidden = true;
            remaining = sectionItems.length - 3;
          }

          itemsToShow.forEach((w) => {
            const itemId = sortMode === 'year' && status === 'visto' ? `${w.id}-${key}` : w.id.toString();
            flatList.push({ type: 'item', id: itemId, key: itemId, data: w, sectionKey: key });
          });

          if ((hasHidden || expandedLists[key]) && status === 'pendiente' && sectionItems.length > 3) {
            flatList.push({
              type: 'footer_btn',
              id: `ftr-${key}`,
              key: `ftr-${key}`,
              sectionKey: key,
              remainingCount: remaining,
              isExpanded: !!expandedLists[key],
            });
          }
        }
      }
    };

    if (status === 'visto') {
      if (sortMode === 'tier') {
        const tiersToRender = sortDirection === 'desc' ? TIER_ORDER : [...TIER_ORDER].reverse();
        tiersToRender.forEach((tier) => {
          let displayTitle = tier;
          if (tier === 'GOD') displayTitle = '👑 GOD TIER';
          else if (['S', 'A', 'B', 'C', 'D'].includes(tier)) displayTitle = `${tier} Tier`;
          addSection(tier, displayTitle, 'tier_rank');
        });
      } else if (sortMode === 'year') {
        const years = new Set<number>();
        items.forEach((w) => {
          if (w.media_type === mediaType && w.status === 'visto') {
            if (w.finish_year) years.add(w.finish_year);
            expandViewingsForLogic(w.viewings).forEach((v) => {
              const py = parseInt(v.year, 10);
              if (!isNaN(py) && py > 0) years.add(py);
            });
          }
        });
        const sortedYears = Array.from(years).sort((a, b) => (sortDirection === 'desc' ? b - a : a - b));
        sortedYears.forEach((y) => addSection(y.toString(), y.toString(), 'created_at'));
        addSection('Sin Año', 'Sin Año', 'created_at');
      } else if (sortMode === 'hours') {
        addSection('ranking', 'Ranking por Horas', 'hours');
      }
    } else {
      const tabPriorities = mediaType === 'movie' ? priorityOptions.filter((prio) => prio !== 'Viendo') : priorityOptions;
      tabPriorities.forEach((prio) => {
        addSection(prio, prio, 'play_priority_rank');
      });
    }

    return flatList;
  }, [items, currentTab, collapsedSections, activeFilter, checkFilter, priorityOptions, sortMode, sortDirection, expandedLists, yearOrders]);

  const flatData = useMemo(() => getFlatData(), [getFlatData]);
  const flatDataLayouts = useMemo(() => {
    const lengths = new Array<number>(flatData.length);
    const offsets = new Array<number>(flatData.length);
    let acc = 0;
    for (let i = 0; i < flatData.length; i++) {
      const len = getItemHeight(flatData[i], currentTab, showDescPendiente, showDescTier);
      lengths[i] = len;
      offsets[i] = acc;
      acc += len;
    }
    return { lengths, offsets };
  }, [flatData, currentTab, showDescPendiente, showDescTier]);

  useEffect(() => {
    if (pendingCollapseSection.current) {
      const secKey = pendingCollapseSection.current;
      pendingCollapseSection.current = null;
      setTimeout(() => {
        const flatData = getFlatData();
        const index = flatData.findIndex((item) => item.type === 'header' && item.sectionKey === secKey);
        if (index !== -1 && flatListRef.current) {
          const offset = calculateItemOffset(flatData, index, currentTab, showDescPendiente, showDescTier);
          if (flatListRef.current.scrollToOffset) flatListRef.current.scrollToOffset({ offset, animated: true });
          else if (flatListRef.current.scrollToIndex) flatListRef.current.scrollToIndex({ index, animated: true, viewPosition: 0 });
        }
      }, 60);
    }
  }, [expandedLists, getFlatData, currentTab, showDescPendiente, showDescTier]);

  const viewabilityConfig = useRef({ itemVisiblePercentThreshold: 10 });
  const [activeStickyKey, setActiveStickyKey] = useState<string | null>(null);
  const currentTabRef = useRef<TabKey>(currentTab);
  currentTabRef.current = currentTab;
  const expandedListsRef = useRef<{ [key: string]: boolean }>(expandedLists);
  expandedListsRef.current = expandedLists;

  useEffect(() => {
    if (!isPendingTab(currentTab) || (activeStickyKey && !expandedLists[activeStickyKey])) {
      setActiveStickyKey(null);
    }
  }, [currentTab, expandedLists, activeStickyKey]);

  const onViewableItemsChanged = useCallback(({ viewableItems }: { viewableItems: Array<any> }) => {
    if (!isPendingTab(currentTabRef.current)) {
      setActiveStickyKey((prev) => (prev === null ? prev : null));
      return;
    }
    const expandedKeys = Object.keys(expandedListsRef.current).filter((k) => expandedListsRef.current[k]);
    if (expandedKeys.length === 0) {
      setActiveStickyKey((prev) => (prev === null ? prev : null));
      return;
    }

    const headers = new Set<string>();
    const footers = new Set<string>();
    const itemSections = new Set<string>();

    for (let i = 0; i < viewableItems.length; i++) {
      const item = viewableItems[i].item as FlatListItem;
      if (!item) continue;
      if (item.type === 'header' && item.sectionKey) headers.add(item.sectionKey);
      else if (item.type === 'footer_btn' && item.sectionKey) footers.add(item.sectionKey);
      else if (item.type === 'item' && item.data) itemSections.add(item.data.play_priority || 'Sin Prioridad');
    }

    let nextStickyKey: string | null = null;
    for (const key of expandedKeys) {
      if (!headers.has(key) && !footers.has(key) && itemSections.has(key)) {
        nextStickyKey = key;
        break;
      }
    }
    setActiveStickyKey((prev) => (prev === nextStickyKey ? prev : nextStickyKey));
  }, []);

  const handleLocateItem = useCallback(
    (itemId: string) => {
      setConflictModalVisible(false);
      setModalVisible(false);
      setSearchModalVisible(false);
      setSortModalVisible(false);
      setListsModalVisible(false);
      setCategoryOrderModalVisible(false);
      setPreviewVisible(false);
      setNotificationsModalVisible(false);
      setSettingsModalVisible(false);

      const target = items.find((w) => w.id.toString() === itemId.toString());
      let targetTab: TabKey = 'movie_watched';
      let sectionToExpand = '';

      if (target) {
        targetTab = getTabForItem(target);
        if (target.status === 'visto') {
          sectionToExpand = target.tier || 'Sin Tier';
          setSortMode('tier');
        } else {
          sectionToExpand = target.play_priority || 'Sin Prioridad';
        }
        if (sectionToExpand) {
          setCollapsedSections((prev) => ({ ...prev, [sectionToExpand]: false }));
          if (target.status === 'pendiente') {
            setExpandedLists((prev) => ({ ...prev, [sectionToExpand]: true }));
          }
        }
        if (targetTab !== currentTab) setCurrentTab(targetTab);
      }

      pendingLocateIdRef.current = itemId.toString();
      locatingTargetSectionRef.current = sectionToExpand;
      setPendingLocateId(itemId.toString());
      setActiveFilter(null);
      setSearchQuery('');
    },
    [items, currentTab]
  );

  const handleEditItem = useCallback((w: WatchItem) => {
    newlyAddedViewingYears.current.clear();
    setEditingId(w.id);
    let viewList: Viewing[] = [...(w.viewings || [])];
    if (viewList.length === 0 && (w.hours || w.finish_year)) {
      viewList = [
        {
          year: w.finish_year ? String(w.finish_year) : '',
          hours: w.hours ? String(w.hours) : '',
          start_date: '',
          finish_date: '',
        },
      ];
    }
    viewList.sort((a, b) => (parseInt(a.year, 10) || 0) - (parseInt(b.year, 10) || 0));

    mediaTypeRef.current = w.media_type === 'series' ? 'series' : 'movie';
    setFormData({
      ...w,
      genres: w.genres ? w.genres.join(', ') : '',
      lists: w.lists ? w.lists.join(', ') : '',
      hours: w.hours ? String(w.hours) : '',
      comment: w.comment || '',
      review: w.review || '',
      saga: w.saga || '',
      credits: Array.isArray(w.credits) ? w.credits : [],
      viewings: viewList,
      release_date: w.release_date || '',
    });
    setShowReviewInput(Boolean(w.review && w.review.trim().length > 0));
    setShowCreditsSection(false);
    setFullTmdbCredits(null);
    setShowAddCreditForm(false);
    setNewCreditName('');
    setNewCreditKind('cast');
    setTmdbSuggestedSaga(null);
    setSeriesStructure(null);
    resetViewingForm(w.media_type === 'movie' ? w.duration_minutes : null);
    setSuggestions([]);
    setShowSuggestions(false);
    setInsertMode('keep');
    setInsertAfterId(null);
    setModalVisible(true);
  }, []);

  const handleDeleteItem = useCallback((id: number) => {
    setItemIdToDelete(id);
    setDeleteConfirmVisible(true);
  }, []);

  const renderDragSortItem = useCallback(
    ({ item }: { item: FlatListItem }) => {
      const isDragDisabled = !!activeFilter || (isWatchedTab(currentTab) && sortMode !== 'tier' && sortMode !== 'year');
      return (
        <WatchListItem
          item={item}
          isDragDisabled={isDragDisabled}
          activeFilter={activeFilter}
          currentTab={currentTab}
          sortMode={sortMode}
          listCovers={listCovers}
          showDescTier={showDescTier}
          showDescPendiente={showDescPendiente}
          toggleSection={toggleSection}
          toggleExpandedList={toggleExpandedList}
          handleSetListCover={handleSetListCover}
          handleLocateItem={handleLocateItem}
          handleEditItem={handleEditItem}
          handleDeleteItem={handleDeleteItem}
        />
      );
    },
    [
      collapsedSections,
      activeFilter,
      currentTab,
      sortMode,
      listCovers,
      showDescTier,
      showDescPendiente,
      toggleSection,
      toggleExpandedList,
      handleSetListCover,
      handleLocateItem,
      handleEditItem,
      handleDeleteItem,
    ]
  );

  const saveItem = async () => {
    if (isSaving) return;
    if (!currentUser) return showAppDialog('Error', 'Debes iniciar sesión.', undefined, { tone: 'danger' });
    if (!formData.title || !formData.title.trim()) return showAppDialog('Error', 'Título obligatorio', undefined, { tone: 'danger' });

    setIsSaving(true);
    try {
      const mediaType: MediaType = formData.media_type === 'series' ? 'series' : 'movie';
      const status: WatchStatus = formData.status === 'pendiente' ? 'pendiente' : 'visto';
      const tier = status === 'visto' ? formData.tier || 'Sin Tier' : null;
      const effectiveFormPrio = formData.media_type === 'movie' && formData.play_priority === 'Viendo' ? '' : formData.play_priority;
      const prio = status === 'pendiente' ? effectiveFormPrio || 'Sin Prioridad' : null;

      let totalMins = 0;
      let dispY = 0;
      const expandedFormViewings = expandViewingsForLogic(formData.viewings);
      if (expandedFormViewings.length > 0) {
        expandedFormViewings.forEach((v) => {
          totalMins += viewingToMinutes(v);
        });
        const yearsNums = expandedFormViewings.map((v) => parseInt(v.year, 10)).filter((y) => !isNaN(y) && y > 0);
        dispY = yearsNums.length > 0 ? yearsNums[yearsNums.length - 1] : 0;
      } else {
        totalMins = hoursToMinutes(formData.hours);
        dispY = parseInt(formData.finish_year, 10) || 0;
      }
      const exactTotalH = totalMins > 0 ? minutesToDecimalHours(totalMins) : null;

      const payload: any = {
        title: formData.title.trim(),
        media_type: mediaType,
        status,
        tier,
        play_priority: prio,
        genres: formData.genres ? formData.genres.split(', ').filter(Boolean) : null,
        lists: formData.lists ? formData.lists.split(', ').filter(Boolean) : null,
        finish_year: dispY || null,
        hours: exactTotalH,
        duration_minutes: formData.duration_minutes || null,
        total_seasons: formData.total_seasons || null,
        total_episodes: formData.total_episodes || null,
        tmdb_id: formData.tmdb_id || null,
        saga: formData.saga && formData.saga.trim() ? formData.saga.trim() : null,
        credits: Array.isArray(formData.credits) && formData.credits.length > 0 ? formData.credits : null,
        cover_url: formData.cover_url ? formData.cover_url.trim() : null,
        comment: formData.comment || null,
        review: formData.review && formData.review.trim() ? formData.review : null,
        viewings: formData.viewings && formData.viewings.length > 0 ? formData.viewings : null,
        release_date: status === 'pendiente' && formData.release_date ? formData.release_date.trim() : null,
        user_id: currentUser,
      };

      if (editingId) {
        payload.tier_rank = formData.tier_rank ?? 0;
        payload.play_priority_rank = formData.play_priority_rank ?? 0;
      }

      let shiftRankingField: 'tier_rank' | 'play_priority_rank' | null = null;
      const shiftedIds = new Set<number>();

      if (!editingId || insertMode !== 'keep') {
        const rankingField = status === 'visto' ? 'tier_rank' : 'play_priority_rank';
        shiftRankingField = rankingField;
        const sectionValue = status === 'visto' ? tier : prio;

        if (insertMode !== 'end') {
          let targetRank = 0;
          if (insertMode === 'manual' && insertAfterId) {
            const relative = items.find((w) => w.id === insertAfterId);
            targetRank = relative ? ((relative as any)[rankingField] || 0) + 1 : 0;
          }

          const toShift = items.filter((w) => {
            if (editingId && w.id === editingId) return false;
            if (w.media_type !== mediaType || w.status !== status) return false;
            if (status === 'visto') return (w.tier || 'Sin Tier') === sectionValue && (w.tier_rank || 0) >= targetRank;
            return (w.play_priority || 'Sin Prioridad') === sectionValue && (w.play_priority_rank || 0) >= targetRank;
          });

          if (toShift.length > 0) {
            const shiftUpdates = toShift.map((w) => ({
              id: w.id,
              [rankingField]: ((w as any)[rankingField] || 0) + 1,
            }));
            const { error: shiftError } = await supabase.rpc('batch_update_watch_order', { p_updates: shiftUpdates });
            if (shiftError) throw new Error('No se pudo reordenar: ' + shiftError.message);
            toShift.forEach((w) => shiftedIds.add(w.id));
          }
          payload[rankingField] = targetRank;
        } else {
          const maxRankItem = items
            .filter((w) => {
              if (w.media_type !== mediaType || w.status !== status) return false;
              if (status === 'visto') return (w.tier || 'Sin Tier') === sectionValue;
              return (w.play_priority || 'Sin Prioridad') === sectionValue;
            })
            .sort((a, b) => ((b as any)[rankingField] || 0) - ((a as any)[rankingField] || 0))[0];
          payload[rankingField] = maxRankItem ? ((maxRankItem as any)[rankingField] || 0) + 1 : 0;
        }
      }

      const existingItem = editingId ? items.find((w) => w.id === editingId) : null;
      const oldReleaseDate = existingItem ? existingItem.release_date || null : null;
      const releaseDateChangedOrRemoved = Boolean(editingId && (oldReleaseDate !== payload.release_date || status !== 'pendiente'));

      let savedId = editingId;
      let savedRow: WatchItem | null = null;
      if (!editingId) {
        const { data: insertedData, error: insertError } = await supabase.from('watches').insert([payload]).select().single();
        if (insertError) return showAppDialog('Error', insertError.message, undefined, { tone: 'danger' });
        if (insertedData) {
          savedRow = insertedData as WatchItem;
          savedId = savedRow.id;
        }
      } else {
        const { data: updatedData, error: updateError } = await supabase.from('watches').update(payload).eq('id', editingId).select().single();
        if (updateError) return showAppDialog('Error', updateError.message, undefined, { tone: 'danger' });
        if (updatedData) savedRow = updatedData as WatchItem;

        if (releaseDateChangedOrRemoved) {
          setNotifications((prev) => {
            const filtered = prev.filter((n) => n.itemId !== editingId);
            if (filtered.length !== prev.length) {
              AsyncStorage.setItem(NOTIFICATIONS_STORAGE_KEY, JSON.stringify(filtered)).catch(() => {});
            }
            return filtered;
          });
          AsyncStorage.getItem(NOTIFIED_EVENTS_STORAGE_KEY)
            .then((stored) => {
              if (stored) {
                const list: string[] = JSON.parse(stored);
                const filtered = list.filter((k) => !k.includes(`-${editingId}-`));
                AsyncStorage.setItem(NOTIFIED_EVENTS_STORAGE_KEY, JSON.stringify(filtered)).catch(() => {});
              }
            })
            .catch(() => {});
        }
      }

      if (savedId && status === 'visto' && newlyAddedViewingYears.current.size > 0) {
        const yearsToPromote = Array.from(newlyAddedViewingYears.current);
        setYearOrders((prev) => {
          const updated = { ...prev };
          yearsToPromote.forEach((y) => {
            const key = `${mediaType}_${y}`;
            const curr = updated[key] || [];
            updated[key] = [savedId!, ...curr.filter((id) => id !== savedId)];
          });
          AsyncStorage.setItem(YEAR_ORDERS_STORAGE_KEY, JSON.stringify(updated)).catch(() => {});
          return updated;
        });
      }

      newlyAddedViewingYears.current.clear();
      setModalVisible(false);
      if (savedRow) {
        setItems((prev) => {
          const next = prev.map((w) => {
            if (editingId && w.id === editingId) return savedRow!;
            if (shiftRankingField && shiftedIds.has(w.id)) {
              return { ...w, [shiftRankingField]: ((w as any)[shiftRankingField] || 0) + 1 };
            }
            return w;
          });
          return editingId ? next : [savedRow!, ...next];
        });
        if (savedRow.status === 'pendiente' && savedRow.release_date) {
          checkReleaseDates([savedRow]);
        }
      } else {
        fetchItems();
      }
    } catch (err: any) {
      showAppDialog('Error', err.message || 'Ha ocurrido un error inesperado al guardar.', undefined, { tone: 'danger' });
    } finally {
      setIsSaving(false);
    }
  };

  const openNewModal = () => {
    newlyAddedViewingYears.current.clear();
    setEditingId(null);
    let initialMedia: MediaType = 'movie';
    let initialStatus: WatchStatus = 'visto';
    if (currentTab === 'stats') {
      initialMedia = statsMediaFilter === 'series' ? 'series' : lastWatchedMedia;
      initialStatus = 'visto';
    } else {
      const parsed = getTabMediaAndStatus(currentTab);
      initialMedia = parsed.mediaType;
      initialStatus = parsed.status;
    }

    mediaTypeRef.current = initialMedia;
    setFormData({
      title: '',
      media_type: initialMedia,
      status: initialStatus,
      tier: '',
      play_priority: '',
      genres: '',
      lists: '',
      cover_url: '',
      comment: '',
      review: '',
      viewings: [],
      release_date: '',
      hours: '',
      duration_minutes: null,
      total_seasons: null,
      total_episodes: null,
      tmdb_id: null,
      saga: '',
      credits: [],
    });
    setShowReviewInput(false);
    setShowCreditsSection(false);
    setFullTmdbCredits(null);
    setShowAddCreditForm(false);
    setNewCreditName('');
    setNewCreditKind('cast');
    setTmdbSuggestedSaga(null);
    setSeriesStructure(null);
    setSuggestions([]);
    setShowSuggestions(false);
    setInsertMode('start');
    setInsertAfterId(null);
    resetViewingForm();
    setModalVisible(true);
  };

  const openSearchModal = () => {
    setSearchType('name');
    setSearchQuery('');
    setSelectedSearchGenres([]);
    setSelectedSearchYear(availableYearsList[0] || new Date().getFullYear().toString());
    setSearchModalVisible(true);
  };

  const applySearch = () => {
    if (searchQuery.trim()) {
      setActiveFilter({ type: searchType, value: searchQuery });
      setSearchModalVisible(false);
      setSearchQuery('');
    }
  };

  const toggleSearchGenre = (g: string) =>
    setSelectedSearchGenres((p) => (p.includes(g) ? p.filter((i) => i !== g) : [...p, g]));

  const applyMultiGenreSearch = () => {
    if (selectedSearchGenres.length > 0) {
      setActiveFilter({ type: 'genre', value: selectedSearchGenres });
      setSearchModalVisible(false);
    }
  };

  const searchLabels: { [key: string]: string } = { name: 'NOMBRE', year: 'AÑO', genre: 'GÉNERO', cast: 'REPARTO', saga: 'SAGA' };

  // SCROLL TO LOCATED ITEM
  useEffect(() => {
    if (!pendingLocateId || activeFilter) return;
    let isCancelled = false;
    let attempts = 0;
    const maxAttempts = 15;

    const attemptScroll = () => {
      if (isCancelled) return;
      attempts++;
      const fullData = getFlatData();
      const index = fullData.findIndex((item) => item.type === 'item' && (item.id === pendingLocateId || item.data?.id?.toString() === pendingLocateId));
      const list = flatListRef.current;

      if (index !== -1 && list) {
        const offset = calculateItemOffset(fullData, index, currentTab, showDescPendiente, showDescTier);
        const itemH = getItemHeight(fullData[index], currentTab, showDescPendiente, showDescTier);
        const viewportH = listLayoutHeightRef.current || Dimensions.get('window').height - 160;
        const centerOffset = Math.max(0, offset - viewportH / 2 + itemH / 2);

        if (list.scrollToOffset) list.scrollToOffset({ offset: centerOffset, animated: true });
        else if (list.scrollToIndex) list.scrollToIndex({ index, animated: true, viewPosition: 0.5 });

        setTimeout(() => {
          if (isCancelled) return;
          const currentData = getFlatData();
          const newIdx = currentData.findIndex((item) => item.type === 'item' && (item.id === pendingLocateId || item.data?.id?.toString() === pendingLocateId));
          if (newIdx !== -1 && flatListRef.current?.scrollToOffset) {
            const finalOffset = calculateItemOffset(currentData, newIdx, currentTab, showDescPendiente, showDescTier);
            const finalItemH = getItemHeight(currentData[newIdx], currentTab, showDescPendiente, showDescTier);
            const finalViewH = listLayoutHeightRef.current || Dimensions.get('window').height - 160;
            flatListRef.current.scrollToOffset({ offset: Math.max(0, finalOffset - finalViewH / 2 + finalItemH / 2), animated: false });
          }
          pendingLocateIdRef.current = null;
          locatingTargetSectionRef.current = '';
          setPendingLocateId(null);
        }, 350);
        return;
      }

      if (attempts < maxAttempts) setTimeout(attemptScroll, 100);
      else {
        pendingLocateIdRef.current = null;
        locatingTargetSectionRef.current = '';
        setPendingLocateId(null);
      }
    };

    const initialTimer = setTimeout(attemptScroll, 150);
    return () => {
      isCancelled = true;
      clearTimeout(initialTimer);
    };
  }, [activeFilter, pendingLocateId, getFlatData, currentTab, showDescPendiente, showDescTier]);

  // HARDWARE BACK
  useEffect(() => {
    const onBackPress = () => {
      if (appDialog.visible) { closeAppDialog(); return true; }
      if (changePassModalVisible) { setChangePassModalVisible(false); return true; }
      if (changelogModalVisible) { setChangelogModalVisible(false); return true; }
      if (datePickerVisible) { setDatePickerVisible(false); return true; }
      if (episodeModalVisible) { setEpisodeModalVisible(false); return true; }
      if (repartoModalVisible) { setRepartoModalVisible(false); return true; }
      if (sagaModalVisible) { setSagaModalVisible(false); return true; }
      if (listPickerModalVisible) { setListPickerModalVisible(false); return true; }
      if (viewDatePickerVisible) { setViewDatePickerVisible(false); return true; }
      if (previewVisible) { setPreviewVisible(false); return true; }
      if (conflictModalVisible) { setConflictModalVisible(false); return true; }
      if (deleteConfirmVisible) { setDeleteConfirmVisible(false); setItemIdToDelete(null); return true; }
      if (rouletteVisible) {
        if (rouletteSettingsOpen) { setRouletteSettingsOpen(false); return true; }
        closeRouletteModal();
        return true;
      }
      if (winnerModalVisible) { setWinnerModalVisible(false); return true; }
      if (positionSelectorVisible) { setPositionSelectorVisible(false); return true; }
      if (listsModalVisible) { setListsModalVisible(false); return true; }
      if (searchModalVisible) { setSearchModalVisible(false); return true; }
      if (sortModalVisible) { setSortModalVisible(false); return true; }
      if (categoryOrderModalVisible) { setCategoryOrderModalVisible(false); return true; }
      if (modalVisible) { setModalVisible(false); return true; }
      if (activeFilter) { setActiveFilter(null); return true; }
      if (searchQuery) { setSearchQuery(''); return true; }
      if (notificationsModalVisible) { setNotificationsModalVisible(false); return true; }
      if (settingsModalVisible) { setSettingsModalVisible(false); return true; }
      if (currentTab !== 'movie_watched') { setCurrentTab('movie_watched'); return true; }
      return false;
    };
    const backHandler = BackHandler.addEventListener('hardwareBackPress', onBackPress);
    return () => backHandler.remove();
  }, [
    notificationsModalVisible, settingsModalVisible, previewVisible, conflictModalVisible, deleteConfirmVisible,
    rouletteVisible, rouletteSettingsOpen, winnerModalVisible, positionSelectorVisible, listsModalVisible,
    searchModalVisible, sortModalVisible, categoryOrderModalVisible, modalVisible, activeFilter, searchQuery,
    currentTab, changePassModalVisible, changelogModalVisible, datePickerVisible, viewDatePickerVisible, episodeModalVisible, repartoModalVisible, sagaModalVisible, listPickerModalVisible, appDialog.visible,
  ]);

  const renderSummaryAndReviewFields = () => (
    <>
      <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 8, marginTop: 4 }}>
        <Text style={[styles.label, { marginBottom: 0, marginRight: 10 }]}>Sinopsis:</Text>
        <TouchableOpacity style={{ backgroundColor: THEME.colors.accent, borderRadius: 12, width: 30, height: 30, justifyContent: 'center', alignItems: 'center' }} onPress={handleAutoAssignSummary} disabled={fetchingSummary}>
          {fetchingSummary ? <ActivityIndicator size="small" color={THEME.colors.input} /> : <Text style={{ fontSize: 14 }}>🪄</Text>}
        </TouchableOpacity>
      </View>
      <MyInput
        val={formData.comment}
        onChange={(t: string) => updateField('comment', t)}
        onClear={() => updateField('comment', '')}
        placeholder="Escribe la sinopsis..."
        multiline={true}
        onFocus={() => {
          notesFocusedRef.current = true;
          setTimeout(() => formScrollRef.current?.scrollToEnd({ animated: true }), 220);
        }}
        onBlur={() => { notesFocusedRef.current = false; }}
      />
      {!showReviewInput ? (
        <TouchableOpacity
          onPress={() => setShowReviewInput(true)}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            alignSelf: 'flex-start',
            backgroundColor: THEME.colors.cardDark,
            borderWidth: 1,
            borderColor: THEME.colors.border,
            borderRadius: 12,
            paddingHorizontal: 12,
            paddingVertical: 8,
            marginTop: 2,
            marginBottom: 14,
            gap: 6,
          }}
        >
          <Ionicons name="create-outline" size={16} color={THEME.colors.accent} />
          <Text style={{ color: THEME.colors.accent, fontSize: 12, fontWeight: 'bold' }}>
            {formData.review && formData.review.trim() ? 'Ver / editar nota / review' : '+ Añadir nota / review'}
          </Text>
        </TouchableOpacity>
      ) : (
        <>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8, marginTop: 2 }}>
            <Text style={[styles.label, { marginBottom: 0 }]}>Nota / Review:</Text>
            <TouchableOpacity
              onPress={() => setShowReviewInput(false)}
              style={{ paddingHorizontal: 10, paddingVertical: 4, borderRadius: 10, backgroundColor: THEME.colors.cardDark, borderWidth: 1, borderColor: THEME.colors.border }}
            >
              <Text style={{ color: THEME.colors.textMuted, fontSize: 11, fontWeight: 'bold' }}>Ocultar</Text>
            </TouchableOpacity>
          </View>
          <MyInput
            val={formData.review}
            onChange={(t: string) => updateField('review', t)}
            onClear={() => updateField('review', '')}
            placeholder="Escribe tu nota o review personal..."
            multiline={true}
            onFocus={() => {
              notesFocusedRef.current = true;
              setTimeout(() => formScrollRef.current?.scrollToEnd({ animated: true }), 220);
            }}
            onBlur={() => { notesFocusedRef.current = false; }}
          />
        </>
      )}
    </>
  );

  const renderPersonAvatar = (profilePath?: string, size = 50, isDirector = false) => {
    const uri = getTMDBProfileUrl(profilePath);
    if (uri) {
      return (
        <Image
          source={{ uri }}
          style={{
            width: size,
            height: size,
            borderRadius: size / 2,
            borderWidth: 1.5,
            borderColor: isDirector ? THEME.colors.accent : THEME.colors.border,
            backgroundColor: THEME.colors.cardDark,
          }}
        />
      );
    }
    return (
      <View
        style={{
          width: size,
          height: size,
          borderRadius: size / 2,
          borderWidth: 1.5,
          borderColor: isDirector ? THEME.colors.accent : THEME.colors.border,
          backgroundColor: THEME.colors.cardDark,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Ionicons
          name="person"
          size={Math.round(size * 0.45)}
          color={isDirector ? THEME.colors.accent : THEME.colors.placeholder}
        />
      </View>
    );
  };

  const renderCreditsSection = () => {
    const creditsList: TMDBCreditPerson[] = Array.isArray(formData.credits) ? formData.credits : [];
    const previewCredits = creditsList.slice(0, 8);
    const dirBadgeLabel = formData.media_type === 'series' ? 'CRE' : 'DIR';
    const dirTypeLabel = formData.media_type === 'series' ? 'Creador' : 'Director';

    if (!showCreditsSection) {
      return (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 2, marginBottom: 14 }}>
          <TouchableOpacity
            onPress={() => setShowCreditsSection(true)}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              backgroundColor: THEME.colors.cardDark,
              borderWidth: 1,
              borderColor: THEME.colors.border,
              borderRadius: 12,
              paddingHorizontal: 12,
              paddingVertical: 8,
              gap: 6,
            }}
          >
            <Ionicons name="people-outline" size={16} color={THEME.colors.accent} />
            <Text style={{ color: THEME.colors.accent, fontSize: 12, fontWeight: 'bold' }}>
              {creditsList.length > 0 ? `Reparto (${creditsList.length})` : '+ Añadir reparto'}
            </Text>
            <Ionicons name="chevron-down" size={14} color={THEME.colors.textMuted} />
          </TouchableOpacity>
          {creditsList.length > 0 && (
            <TouchableOpacity
              onPress={confirmClearAllCredits}
              activeOpacity={0.75}
              style={{
                width: 34,
                height: 34,
                borderRadius: 10,
                backgroundColor: 'rgba(255, 77, 109, 0.14)',
                borderWidth: 1,
                borderColor: THEME.colors.danger,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Ionicons name="close" size={16} color={THEME.colors.danger} />
            </TouchableOpacity>
          )}
        </View>
      );
    }

    return (
      <View
        style={{
          backgroundColor: THEME.colors.cardDark,
          borderRadius: 14,
          borderWidth: 1,
          borderColor: THEME.colors.border,
          padding: 12,
          marginTop: 2,
          marginBottom: 14,
        }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Text style={[styles.label, { marginBottom: 0 }]}>
              Reparto{creditsList.length > 0 ? ` (${creditsList.length})` : ''}
            </Text>
            <TouchableOpacity
              style={{
                backgroundColor: THEME.colors.accent,
                borderRadius: 12,
                width: 28,
                height: 28,
                justifyContent: 'center',
                alignItems: 'center',
              }}
              onPress={handleAutoAssignCredits}
              disabled={fetchingCredits}
            >
              {fetchingCredits ? (
                <ActivityIndicator size="small" color={THEME.colors.input} />
              ) : (
                <Text style={{ fontSize: 13 }}>🪄</Text>
              )}
            </TouchableOpacity>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            {creditsList.length > 0 && (
              <TouchableOpacity
                onPress={confirmClearAllCredits}
                activeOpacity={0.75}
                style={{
                  width: 28,
                  height: 28,
                  borderRadius: 9,
                  backgroundColor: 'rgba(255, 77, 109, 0.14)',
                  borderWidth: 1,
                  borderColor: THEME.colors.danger,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Ionicons name="close" size={15} color={THEME.colors.danger} />
              </TouchableOpacity>
            )}
            <TouchableOpacity
              onPress={() => setShowCreditsSection(false)}
              style={{
                paddingHorizontal: 10,
                paddingVertical: 4,
                borderRadius: 10,
                backgroundColor: THEME.colors.card,
                borderWidth: 1,
                borderColor: THEME.colors.border,
              }}
            >
              <Text style={{ color: THEME.colors.textMuted, fontSize: 11, fontWeight: 'bold' }}>Ocultar</Text>
            </TouchableOpacity>
          </View>
        </View>

        {previewCredits.length > 0 ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10, paddingVertical: 4 }}>
            {previewCredits.map((person, idx) => {
              const isDir = person.kind === 'director';
              return (
                <TouchableOpacity
                  key={`${person.name}-${idx}`}
                  onPress={() => handleCreditPersonPress(person, true)}
                  activeOpacity={0.75}
                  style={{ width: 72, alignItems: 'center' }}
                >
                  <View style={{ position: 'relative' }}>
                    {renderPersonAvatar(person.profilePath, 52, isDir)}
                    {isDir && (
                      <View
                        style={{
                          position: 'absolute',
                          bottom: -2,
                          right: -4,
                          backgroundColor: THEME.colors.accent,
                          borderRadius: 6,
                          paddingHorizontal: 4,
                          paddingVertical: 1,
                        }}
                      >
                        <Text style={{ color: THEME.colors.input, fontSize: 8, fontWeight: 'bold' }}>
                          {dirBadgeLabel}
                        </Text>
                      </View>
                    )}
                  </View>
                  <Text
                    style={{ color: THEME.colors.text, fontSize: 10.5, fontWeight: '600', textAlign: 'center', marginTop: 5 }}
                    numberOfLines={2}
                  >
                    {person.name}
                  </Text>
                  {!!person.role && (
                    <Text
                      style={{ color: THEME.colors.textMuted, fontSize: 9, textAlign: 'center', marginTop: 1 }}
                      numberOfLines={1}
                    >
                      {person.role}
                    </Text>
                  )}
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        ) : (
          <Text style={{ color: THEME.colors.placeholder, fontSize: 11, textAlign: 'center', paddingVertical: 8 }}>
            Sin reparto guardado. Usa 🪄 o añádelo manualmente.
          </Text>
        )}

        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
          {(creditsList.length > 8 || !!formData.tmdb_id) && (
            <TouchableOpacity
              onPress={() => {
                setRepartoModalSearch('');
                setRepartoModalVisible(true);
              }}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 5,
                paddingHorizontal: 10,
                paddingVertical: 6,
                borderRadius: 10,
                backgroundColor: THEME.colors.accentSoft,
                borderWidth: 1,
                borderColor: THEME.colors.accent,
              }}
            >
              <Ionicons name="expand-outline" size={13} color={THEME.colors.accent} />
              <Text style={{ color: THEME.colors.accent, fontSize: 11, fontWeight: 'bold' }}>
                Ver todos ({creditsList.length})
              </Text>
            </TouchableOpacity>
          )}
          <TouchableOpacity
            onPress={() => setShowAddCreditForm((prev) => !prev)}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 4,
              paddingHorizontal: 10,
              paddingVertical: 6,
              borderRadius: 10,
              backgroundColor: THEME.colors.card,
              borderWidth: 1,
              borderColor: THEME.colors.border,
            }}
          >
            <Ionicons name={showAddCreditForm ? 'close' : 'add'} size={14} color={THEME.colors.text} />
            <Text style={{ color: THEME.colors.text, fontSize: 11, fontWeight: 'bold' }}>
              {showAddCreditForm ? 'Cerrar' : '+ Añadir'}
            </Text>
          </TouchableOpacity>
        </View>

        {showAddCreditForm && (
          <View style={{ marginTop: 10, paddingTop: 10, borderTopWidth: 1, borderTopColor: THEME.colors.border, gap: 8 }}>
            <TextInput
              style={[styles.input, { marginBottom: 0, paddingVertical: 8, fontSize: 13 }]}
              placeholder="Nombre completo..."
              placeholderTextColor={THEME.colors.placeholder}
              value={newCreditName}
              onChangeText={setNewCreditName}
              onSubmitEditing={handleAddManualCredit}
            />
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <TouchableOpacity
                onPress={() => setNewCreditKind('cast')}
                style={{
                  flex: 1,
                  paddingVertical: 7,
                  borderRadius: 9,
                  alignItems: 'center',
                  borderWidth: 1,
                  borderColor: newCreditKind === 'cast' ? THEME.colors.accent : THEME.colors.border,
                  backgroundColor: newCreditKind === 'cast' ? THEME.colors.accentSoft : THEME.colors.card,
                }}
              >
                <Text style={{ color: newCreditKind === 'cast' ? THEME.colors.accent : THEME.colors.textMuted, fontSize: 11, fontWeight: 'bold' }}>
                  Reparto
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => setNewCreditKind('director')}
                style={{
                  flex: 1,
                  paddingVertical: 7,
                  borderRadius: 9,
                  alignItems: 'center',
                  borderWidth: 1,
                  borderColor: newCreditKind === 'director' ? THEME.colors.accent : THEME.colors.border,
                  backgroundColor: newCreditKind === 'director' ? THEME.colors.accentSoft : THEME.colors.card,
                }}
              >
                <Text style={{ color: newCreditKind === 'director' ? THEME.colors.accent : THEME.colors.textMuted, fontSize: 11, fontWeight: 'bold' }}>
                  {dirTypeLabel}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={handleAddManualCredit}
                style={{
                  paddingHorizontal: 14,
                  paddingVertical: 7,
                  borderRadius: 9,
                  backgroundColor: THEME.colors.accent,
                  alignItems: 'center',
                }}
              >
                <Text style={{ color: THEME.colors.input, fontSize: 11, fontWeight: 'bold' }}>Añadir</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}
      </View>
    );
  };

  const renderSagaSection = () => {
    const cleanSaga = (formData.saga || '').trim();
    if (!cleanSaga) {
      return (
        <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: -4, marginBottom: 14 }}>
          <TouchableOpacity
            onPress={() => {
              setSagaModalSearch('');
              setSagaModalVisible(true);
            }}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              backgroundColor: THEME.colors.cardDark,
              borderWidth: 1,
              borderColor: THEME.colors.border,
              borderRadius: 12,
              paddingHorizontal: 12,
              paddingVertical: 8,
              gap: 6,
            }}
          >
            <Ionicons name="library-outline" size={16} color={THEME.colors.accent} />
            <Text style={{ color: THEME.colors.accent, fontSize: 12, fontWeight: 'bold' }}>
              {tmdbSuggestedSaga ? '+ Añadir saga · ✨' : '+ Añadir saga'}
            </Text>
            <Ionicons name="chevron-forward" size={14} color={THEME.colors.textMuted} />
          </TouchableOpacity>
        </View>
      );
    }

    return (
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: -4, marginBottom: 14 }}>
        <TouchableOpacity
          onPress={() => {
            setSagaModalSearch('');
            setSagaModalVisible(true);
          }}
          activeOpacity={0.75}
          style={{
            flex: 1,
            flexDirection: 'row',
            alignItems: 'center',
            backgroundColor: THEME.colors.cardDark,
            borderWidth: 1,
            borderColor: THEME.colors.accent,
            borderRadius: 12,
            paddingHorizontal: 12,
            paddingVertical: 8,
            gap: 6,
          }}
        >
          <Ionicons name="library-outline" size={15} color={THEME.colors.accent} />
          <Text style={{ color: THEME.colors.text, fontSize: 12, fontWeight: 'bold', flex: 1 }} numberOfLines={1}>
            Saga: {cleanSaga}
          </Text>
          <Ionicons name="pencil" size={13} color={THEME.colors.textMuted} />
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => handleFilterBySaga(cleanSaga)}
          activeOpacity={0.75}
          style={{
            width: 34,
            height: 34,
            borderRadius: 10,
            backgroundColor: THEME.colors.accentSoft,
            borderWidth: 1,
            borderColor: THEME.colors.accent,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Ionicons name="search-outline" size={16} color={THEME.colors.accent} />
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => updateField('saga', '')}
          activeOpacity={0.75}
          style={{
            width: 34,
            height: 34,
            borderRadius: 10,
            backgroundColor: 'rgba(255, 77, 109, 0.14)',
            borderWidth: 1,
            borderColor: THEME.colors.danger,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Ionicons name="close" size={16} color={THEME.colors.danger} />
        </TouchableOpacity>
      </View>
    );
  };

  const renderListsSection = () => {
    const selectedLists = formData.lists ? formData.lists.split(', ').filter(Boolean) : [];
    if (selectedLists.length === 0) {
      return (
        <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 4, marginBottom: 14 }}>
          <TouchableOpacity
            onPress={() => {
              setListPickerSearch('');
              setListPickerModalVisible(true);
            }}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              backgroundColor: THEME.colors.cardDark,
              borderWidth: 1,
              borderColor: THEME.colors.border,
              borderRadius: 12,
              paddingHorizontal: 12,
              paddingVertical: 8,
              gap: 6,
            }}
          >
            <Ionicons name="albums-outline" size={16} color={THEME.colors.accent} />
            <Text style={{ color: THEME.colors.accent, fontSize: 12, fontWeight: 'bold' }}>+ Añadir a lista</Text>
            <Ionicons name="chevron-forward" size={14} color={THEME.colors.textMuted} />
          </TouchableOpacity>
        </View>
      );
    }

    return (
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center', marginTop: 4, marginBottom: 14 }}>
        {selectedLists.map((l: string) => (
          <View
            key={l}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              backgroundColor: THEME.colors.cardDark,
              borderWidth: 1,
              borderColor: THEME.colors.accent,
              borderRadius: 10,
              paddingLeft: 10,
              paddingRight: 6,
              paddingVertical: 6,
              gap: 6,
            }}
          >
            <Ionicons name="albums-outline" size={13} color={THEME.colors.accent} />
            <Text style={{ color: THEME.colors.text, fontSize: 12, fontWeight: 'bold' }} numberOfLines={1}>
              {l}
            </Text>
            <TouchableOpacity onPress={() => toggleSelection('lists', l)} hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}>
              <Ionicons name="close-circle" size={15} color={THEME.colors.textMuted} />
            </TouchableOpacity>
          </View>
        ))}
        <TouchableOpacity
          onPress={() => {
            setListPickerSearch('');
            setListPickerModalVisible(true);
          }}
          activeOpacity={0.75}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            backgroundColor: THEME.colors.cardDark,
            borderWidth: 1,
            borderColor: THEME.colors.border,
            borderRadius: 10,
            paddingHorizontal: 10,
            paddingVertical: 6,
            gap: 4,
          }}
        >
          <Ionicons name="add" size={14} color={THEME.colors.accent} />
          <Text style={{ color: THEME.colors.accent, fontSize: 11.5, fontWeight: 'bold' }}>Listas</Text>
        </TouchableOpacity>
      </View>
    );
  };

  if (!fontsLoaded) return null;

  if (isAuthChecking) {
    return (
      <SafeAreaView style={[styles.container, { justifyContent: 'center', alignItems: 'center' }]} onLayout={onLayoutRootView}>
        <StatusBar barStyle="light-content" />
        <Image source={splashImg} style={{ width: 96, height: 96, resizeMode: 'contain', marginBottom: 16 }} />
        <ActivityIndicator size="large" color={THEME.colors.accent} />
      </SafeAreaView>
    );
  }

  if (!currentUser) {
    return (
      <SafeAreaView style={styles.container} onLayout={onLayoutRootView}>
        <StatusBar barStyle="light-content" />
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView
            contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', paddingHorizontal: 24, paddingVertical: 32 }}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <View style={{ alignItems: 'center', marginBottom: 26 }}>
              <View
                style={{
                  width: 112,
                  height: 112,
                  borderRadius: 28,
                  backgroundColor: THEME.colors.cardDark,
                  borderWidth: 2,
                  borderColor: THEME.colors.accent,
                  justifyContent: 'center',
                  alignItems: 'center',
                  marginBottom: 16,
                  shadowColor: THEME.colors.accent,
                  shadowOffset: { width: 0, height: 0 },
                  shadowOpacity: 0.45,
                  shadowRadius: 14,
                  elevation: 10,
                }}
              >
                <Image source={splashImg} style={{ width: 88, height: 88, resizeMode: 'contain' }} />
              </View>
              <Text
                style={{
                  fontFamily: THEME.fonts.retro,
                  fontWeight: 'normal',
                  fontSize: 20,
                  color: THEME.colors.text,
                  textShadowColor: 'rgba(255, 183, 3, 0.45)',
                  textShadowOffset: { width: 0, height: 0 },
                  textShadowRadius: 8,
                  marginBottom: 8,
                }}
              >
                WatchTracker
              </Text>
              <Text style={{ color: THEME.colors.textMuted, fontSize: 11, letterSpacing: 1, fontWeight: '600' }}>
                {authMode === 'login' ? 'ACCEDE A TU FILMOTECA' : 'CREA TU PERFIL DE ESPECTADOR'}
              </Text>
            </View>

            <View
              style={{
                backgroundColor: THEME.colors.card,
                borderRadius: 22,
                padding: 22,
                borderWidth: 2,
                borderColor: THEME.colors.accent,
                shadowColor: THEME.colors.accent,
                shadowOffset: { width: 0, height: 0 },
                shadowOpacity: 0.25,
                shadowRadius: 12,
                elevation: 8,
              }}
            >
              <View
                style={{
                  flexDirection: 'row',
                  backgroundColor: THEME.colors.input,
                  borderRadius: 14,
                  padding: 4,
                  borderWidth: 1,
                  borderColor: THEME.colors.border,
                  marginBottom: 20,
                }}
              >
                <TouchableOpacity
                  onPress={() => { setAuthMode('login'); setAuthError(null); }}
                  style={{
                    flex: 1,
                    paddingVertical: 11,
                    borderRadius: 10,
                    alignItems: 'center',
                    backgroundColor: authMode === 'login' ? THEME.colors.accent : 'transparent',
                  }}
                >
                  <Text style={{ fontFamily: THEME.fonts.retro, fontWeight: 'normal', fontSize: 8.5, color: authMode === 'login' ? THEME.colors.input : THEME.colors.textMuted }}>
                    INICIAR SESIÓN
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => { setAuthMode('register'); setAuthError(null); }}
                  style={{
                    flex: 1,
                    paddingVertical: 11,
                    borderRadius: 10,
                    alignItems: 'center',
                    backgroundColor: authMode === 'register' ? THEME.colors.accent : 'transparent',
                  }}
                >
                  <Text style={{ fontFamily: THEME.fonts.retro, fontWeight: 'normal', fontSize: 8.5, color: authMode === 'register' ? THEME.colors.input : THEME.colors.textMuted }}>
                    CREAR USUARIO
                  </Text>
                </TouchableOpacity>
              </View>

              <Text style={{ color: THEME.colors.textMuted, fontSize: 11, fontWeight: 'bold', marginBottom: 6, marginLeft: 2 }}>Usuario</Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: THEME.colors.input, borderRadius: 12, borderWidth: 1, borderColor: THEME.colors.border, paddingHorizontal: 12, marginBottom: 14 }}>
                <Ionicons name="person-outline" size={18} color={THEME.colors.accent} style={{ marginRight: 10 }} />
                <TextInput
                  style={{ flex: 1, color: THEME.colors.text, paddingVertical: 13, fontSize: 15 }}
                  placeholder="Nombre de usuario"
                  placeholderTextColor={THEME.colors.placeholder}
                  autoCapitalize="none"
                  autoCorrect={false}
                  value={authUsername}
                  onChangeText={(t) => { setAuthUsername(t); if (authError) setAuthError(null); }}
                />
              </View>

              <Text style={{ color: THEME.colors.textMuted, fontSize: 11, fontWeight: 'bold', marginBottom: 6, marginLeft: 2 }}>Contraseña</Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: THEME.colors.input, borderRadius: 12, borderWidth: 1, borderColor: THEME.colors.border, paddingHorizontal: 12, marginBottom: 18 }}>
                <Ionicons name="lock-closed-outline" size={18} color={THEME.colors.accent} style={{ marginRight: 10 }} />
                <TextInput
                  style={{ flex: 1, color: THEME.colors.text, paddingVertical: 13, fontSize: 15 }}
                  placeholder="Contraseña"
                  placeholderTextColor={THEME.colors.placeholder}
                  secureTextEntry={!showAuthPassword}
                  autoCapitalize="none"
                  autoCorrect={false}
                  value={authPassword}
                  onChangeText={(t) => { setAuthPassword(t); if (authError) setAuthError(null); }}
                />
                <TouchableOpacity onPress={() => setShowAuthPassword(!showAuthPassword)} style={{ padding: 4 }}>
                  <Ionicons name={showAuthPassword ? 'eye-off-outline' : 'eye-outline'} size={20} color={THEME.colors.textMuted} />
                </TouchableOpacity>
              </View>

              {authError && (
                <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(255, 77, 109, 0.14)', borderWidth: 1, borderColor: THEME.colors.danger, borderRadius: 10, padding: 10, marginBottom: 16, gap: 8 }}>
                  <Ionicons name="alert-circle-outline" size={18} color={THEME.colors.danger} />
                  <Text style={{ color: '#ffcdd2', fontSize: 12, flex: 1 }}>{authError}</Text>
                </View>
              )}

              <TouchableOpacity
                onPress={handleAuthSubmit}
                disabled={authLoading}
                activeOpacity={0.85}
                style={{
                  backgroundColor: THEME.colors.accent,
                  borderRadius: 14,
                  paddingVertical: 15,
                  alignItems: 'center',
                  justifyContent: 'center',
                  shadowColor: THEME.colors.accent,
                  shadowOffset: { width: 0, height: 0 },
                  shadowOpacity: 0.45,
                  shadowRadius: 10,
                  elevation: 6,
                }}
              >
                {authLoading ? (
                  <ActivityIndicator size="small" color={THEME.colors.input} />
                ) : (
                  <Text style={{ fontFamily: THEME.fonts.retro, fontWeight: 'normal', fontSize: 12, color: THEME.colors.input }}>
                    {authMode === 'login' ? '▶ ENTRAR' : '✨ CREAR CUENTA'}
                  </Text>
                )}
              </TouchableOpacity>

              {authMode === 'register' && (
                <Text style={{ color: THEME.colors.textMuted, fontSize: 11, textAlign: 'center', marginTop: 12, lineHeight: 16 }}>
                  Usuario (mín. 2) y contraseña (mín. 4). Tu sesión quedará guardada en este móvil.
                </Text>
              )}

              <TouchableOpacity
                onPress={() => { setAuthMode(authMode === 'login' ? 'register' : 'login'); setAuthError(null); }}
                style={{ marginTop: 16, alignItems: 'center', paddingVertical: 4 }}
              >
                <Text style={{ color: THEME.colors.textMuted, fontSize: 12, fontWeight: '600' }}>
                  {authMode === 'login' ? '¿No tienes cuenta? Crear usuario' : '¿Ya tienes cuenta? Inicia sesión'}
                </Text>
              </TouchableOpacity>
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container} onLayout={onLayoutRootView}>
      <StatusBar barStyle="light-content" />
      <View style={styles.headerContainer}>
        <TouchableOpacity onPress={() => setSettingsModalVisible(true)} activeOpacity={0.8} style={{ flexDirection: 'row', alignItems: 'center' }}>
          <View style={{ position: 'relative' }}>
            <Image source={splashImg} style={{ width: 46, height: 46, resizeMode: 'contain', marginRight: 10 }} />
            {notifications.length > 0 && (
              <View
                style={{
                  position: 'absolute',
                  top: 2,
                  right: 10,
                  width: 12,
                  height: 12,
                  borderRadius: 6,
                  backgroundColor: THEME.colors.success,
                  borderWidth: 2,
                  borderColor: THEME.colors.bg,
                }}
              />
            )}
          </View>
          <Text style={styles.header}>WatchTracker</Text>
        </TouchableOpacity>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          {currentTab !== 'stats' && (
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <TouchableOpacity
                onPress={() => (isPendingTab(currentTab) ? setCategoryOrderModalVisible(true) : setSortModalVisible(true))}
                style={{ marginRight: 10, padding: 5 }}
              >
                <Ionicons name="filter" size={24} color={THEME.colors.text} />
              </TouchableOpacity>
              {activeFilter ? (
                <TouchableOpacity onPress={() => setActiveFilter(null)} style={{ padding: 5 }}>
                  <Ionicons name="close" size={24} color={THEME.colors.danger} />
                </TouchableOpacity>
              ) : (
                <TouchableOpacity onPress={openSearchModal} style={{ padding: 5 }}>
                  <Ionicons name="search" size={24} color={THEME.colors.text} />
                </TouchableOpacity>
              )}
            </View>
          )}
        </View>
      </View>

      {activeFilter && (
        <View style={styles.filterBanner}>
          <Text style={styles.filterBannerText} numberOfLines={1}>
            {activeFilter.type === 'cast' ? 'REPARTO' : activeFilter.type === 'saga' ? 'SAGA' : 'FILTRO'}:{' '}
            {Array.isArray(activeFilter.value) ? activeFilter.value.join(', ') : activeFilter.value}
          </Text>
        </View>
      )}
      {loading && <ActivityIndicator size="large" color={THEME.colors.accent} />}

      {currentTab !== 'stats' && (
        <ReorderableList
          key={currentTab}
          ref={flatListRef}
          data={flatData}
          onReorder={handleReorder}
          keyExtractor={(item: FlatListItem) => item.key}
          renderItem={renderDragSortItem as any}
          getItemLayout={(_data: any, index: number) => ({
            length: flatDataLayouts.lengths[index] ?? ITEM_HEIGHT,
            offset: flatDataLayouts.offsets[index] ?? 0,
            index,
          })}
          contentContainerStyle={{ paddingBottom: 200 }}
          onLayout={(e) => {
            const h = e.nativeEvent.layout.height;
            if (h > 0) listLayoutHeightRef.current = h;
          }}
          onViewableItemsChanged={onViewableItemsChanged}
          viewabilityConfig={viewabilityConfig.current}
          autoscrollSpeedScale={2.2}
          autoscrollThreshold={0.18}
          autoscrollActivationDelta={15}
          initialNumToRender={10}
          maxToRenderPerBatch={8}
          updateCellsBatchingPeriod={40}
          windowSize={5}
        />
      )}

      {currentTab === 'stats' && calculatedStats && (
        <ScrollView style={styles.statsContainer} contentContainerStyle={{ paddingBottom: 200 }}>
          {/* FILTRO TIPO: TODO / PELÍCULAS / SERIES */}
          <View style={{ flexDirection: 'row', backgroundColor: THEME.colors.cardDark, borderRadius: 14, padding: 4, borderWidth: 1, borderColor: THEME.colors.border, marginBottom: 14 }}>
            {[
              { key: 'all', label: 'Todo' },
              { key: 'movie', label: 'Películas' },
              { key: 'series', label: 'Series' },
            ].map((opt) => (
              <TouchableOpacity
                key={opt.key}
                onPress={() => setStatsMediaFilter(opt.key as any)}
                style={{
                  flex: 1,
                  paddingVertical: 8,
                  borderRadius: 10,
                  alignItems: 'center',
                  backgroundColor: statsMediaFilter === opt.key ? THEME.colors.accent : 'transparent',
                }}
              >
                <Text style={{ fontSize: 11, fontWeight: 'bold', color: statsMediaFilter === opt.key ? THEME.colors.input : THEME.colors.textMuted }}>
                  {opt.label}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          <View style={{ height: 50, marginBottom: 10 }}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 4, alignItems: 'center' }}>
              {availableYears.map((year) => (
                <TouchableOpacity key={year} style={[styles.yearChip, statYear === year && styles.yearChipActive]} onPress={() => setStatYear(year)}>
                  <Text style={[styles.yearChipText, statYear === year && styles.yearChipTextActive]}>{year}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>

          <View style={styles.statsCard}>
            <Text style={styles.statsTitle}>⏳ Tiempo Viendo</Text>
            <View style={styles.statsRow}>
              <View style={styles.statItem}>
                <Text style={styles.statValue}>
                  {formatDurationHM(calculatedStats.totalMinutes)}{' '}
                  <Text style={{ fontSize: 13, color: THEME.colors.textMuted, fontWeight: 'normal' }}>({calculatedStats.totalDays}d)</Text>
                </Text>
                <Text style={styles.statLabel}>Horas totales</Text>
              </View>
              {statsMediaFilter !== 'all' && (
                <View style={styles.statItem}>
                  <Text style={styles.statValue}>{formatDurationHM(calculatedStats.avgMinutes)}</Text>
                  <Text style={styles.statLabel}>Duración media</Text>
                </View>
              )}
            </View>
          </View>

          <View style={styles.statsCard}>
            <Text style={styles.statsTitle}>🎬 Resumen</Text>
            {statsMediaFilter === 'all' ? (
              <View style={{ gap: 12 }}>
                <View style={styles.statsRow}>
                  <View style={styles.statItem}>
                    <Text style={[styles.statValue, { fontSize: 15, color: '#ff8fab' }]}>{calculatedStats.moviesWatchedCount}</Text>
                    <Text style={styles.statLabel} numberOfLines={1}>Películas</Text>
                  </View>
                  <View style={styles.statItem}>
                    <Text style={[styles.statValue, { fontSize: 15, color: THEME.colors.d }]}>{calculatedStats.seriesWatchedCount}</Text>
                    <Text style={styles.statLabel} numberOfLines={1}>Series</Text>
                  </View>
                </View>
                <View style={styles.statsRow}>
                  <View style={styles.statItem}>
                    <Text style={[styles.statValue, { fontSize: 15, color: THEME.colors.accent }]}>{calculatedStats.totalViewingsCount}</Text>
                    <Text style={styles.statLabel} numberOfLines={1}>Visualizaciones</Text>
                  </View>
                  <View style={styles.statItem}>
                    <Text style={[styles.statValue, { fontSize: 15, color: THEME.colors.s }]}>{calculatedStats.totalEpisodesWatched}</Text>
                    <Text style={styles.statLabel} numberOfLines={1}>Episodios vistos</Text>
                  </View>
                </View>
              </View>
            ) : (
              <View style={styles.statsRow}>
                {statsMediaFilter === 'movie' ? (
                  <View style={styles.statItem}>
                    <Text style={[styles.statValue, { fontSize: 15, color: '#ff8fab' }]}>{calculatedStats.moviesWatchedCount}</Text>
                    <Text style={styles.statLabel} numberOfLines={1}>Películas</Text>
                  </View>
                ) : (
                  <View style={styles.statItem}>
                    <Text style={[styles.statValue, { fontSize: 15, color: THEME.colors.d }]}>{calculatedStats.seriesWatchedCount}</Text>
                    <Text style={styles.statLabel} numberOfLines={1}>Series</Text>
                  </View>
                )}
                <View style={styles.statItem}>
                  <Text style={[styles.statValue, { fontSize: 15, color: THEME.colors.accent }]}>{calculatedStats.totalViewingsCount}</Text>
                  <Text style={styles.statLabel} numberOfLines={1}>Visualizaciones</Text>
                </View>
                {statsMediaFilter === 'series' && (
                  <View style={styles.statItem}>
                    <Text style={[styles.statValue, { fontSize: 15, color: THEME.colors.s }]}>{calculatedStats.totalEpisodesWatched}</Text>
                    <Text style={styles.statLabel} numberOfLines={1}>Episodios vistos</Text>
                  </View>
                )}
              </View>
            )}
          </View>

          {statYear === 'Histórico' && calculatedStats.barData.length > 0 && (
            <View style={styles.statsCard}>
              <Text style={styles.statsTitle}>📅 Cronología</Text>
              <View style={{ marginTop: 4, marginBottom: 6, flexDirection: 'row', justifyContent: 'center', gap: 14, flexWrap: 'wrap' }}>
                <Text style={[styles.statValue, { fontSize: 10, color: '#ffb3c6' }]}>🎬 Vistos</Text>
                <Text style={[styles.statValue, { fontSize: 10, color: THEME.colors.accent }]}>⏳ Horas</Text>
              </View>
              <View style={{ paddingVertical: 10, paddingBottom: 20, overflow: 'hidden', width: '100%' }}>
                <View style={{ marginLeft: -10 }}>
                  <BarChart
                    data={calculatedStats.barData}
                    barWidth={calculatedStats.barWidth}
                    spacing={4}
                    initialSpacing={10}
                    endSpacing={26}
                    width={Math.round(width - 95)}
                    hideYAxisText
                    yAxisThickness={0}
                    xAxisThickness={1}
                    xAxisColor={THEME.colors.textMuted}
                    xAxisLabelTextStyle={{ color: THEME.colors.textMuted, fontSize: 10 }}
                    showValuesAsTopLabel={false}
                    hideRules
                    showYAxisIndices={false}
                    isAnimated
                  />
                </View>
              </View>
            </View>
          )}

          {statYear !== 'Histórico' && (calculatedStats.hasMonthlyData || calculatedStats.hasUndatedInYear) && (
            <View style={styles.statsCard}>
              <Text style={styles.statsTitle}>📅 Actividad {statYear}</Text>
              {calculatedStats.hasMonthlyData ? (
                <>
                  <View style={{ marginTop: 4, marginBottom: 6, flexDirection: 'row', justifyContent: 'center', gap: 14, flexWrap: 'wrap' }}>
                    <Text style={[styles.statValue, { fontSize: 10, color: '#ffb3c6' }]}>🎬 Visualizaciones</Text>
                    <Text style={[styles.statValue, { fontSize: 10, color: THEME.colors.accent }]}>⏳ Tiempo</Text>
                  </View>
                  <View style={{ paddingVertical: 10, paddingBottom: 16, overflow: 'hidden', width: '100%' }}>
                    <View style={{ marginLeft: -10 }}>
                      <BarChart
                        data={calculatedStats.monthlyBarData}
                        barWidth={calculatedStats.monthBarWidth}
                        spacing={3}
                        initialSpacing={10}
                        endSpacing={24}
                        width={Math.round(width - 95)}
                        hideYAxisText
                        yAxisThickness={0}
                        xAxisThickness={1}
                        xAxisColor={THEME.colors.textMuted}
                        xAxisLabelTextStyle={{ color: THEME.colors.textMuted, fontSize: 9 }}
                        showValuesAsTopLabel={false}
                        hideRules
                        showYAxisIndices={false}
                        isAnimated
                      />
                    </View>
                  </View>
                  {calculatedStats.hasUndatedInYear && (
                    <Text style={{ color: THEME.colors.textMuted, fontSize: 10, textAlign: 'center', marginTop: 2 }}>
                      * Algunos títulos de {statYear} no tienen mes exacto registrado.
                    </Text>
                  )}
                </>
              ) : (
                <Text style={{ color: THEME.colors.textMuted, fontSize: 12, textAlign: 'center', paddingVertical: 10 }}>
                  Sin fechas con mes exacto registradas en {statYear}.
                </Text>
              )}
            </View>
          )}

          <View style={styles.statsCard}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
              <Text style={[styles.statsTitle, { marginBottom: 0 }]}>🏆 Podio</Text>
              <View style={{ flexDirection: 'row', backgroundColor: THEME.colors.input, borderRadius: 12, padding: 3, borderWidth: 1, borderColor: THEME.colors.border }}>
                <TouchableOpacity
                  onPress={() => setPodiumSortMode('views')}
                  style={{ paddingHorizontal: 10, paddingVertical: 5, borderRadius: 9, backgroundColor: podiumSortMode === 'views' ? THEME.colors.accent : 'transparent' }}
                >
                  <Text style={{ fontSize: 10, fontWeight: 'bold', color: podiumSortMode === 'views' ? THEME.colors.input : THEME.colors.textMuted }}>
                    Veces vista
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => setPodiumSortMode('tier')}
                  style={{ paddingHorizontal: 10, paddingVertical: 5, borderRadius: 9, backgroundColor: podiumSortMode === 'tier' ? THEME.colors.accent : 'transparent' }}
                >
                  <Text style={{ fontSize: 10, fontWeight: 'bold', color: podiumSortMode === 'tier' ? THEME.colors.input : THEME.colors.textMuted }}>
                    Tier List
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
            <Podium items={calculatedStats.podiumItems} mode={podiumSortMode} />
          </View>

          {calculatedStats.totalWatchedCount > 0 && (
            <View style={styles.statsCard}>
              <Text style={styles.statsTitle}>🎨 Distribución de Tiers</Text>
              <View style={{ gap: 8, marginTop: 4 }}>
                {calculatedStats.tierDistribution.map((item) => (
                  <View key={item.tier} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <Text style={{ width: 52, fontSize: 11, fontWeight: 'bold', color: item.color }} numberOfLines={1}>
                      {item.label}
                    </Text>
                    <View style={{ flex: 1, height: 12, backgroundColor: THEME.colors.cardDark, borderRadius: 6, overflow: 'hidden', borderWidth: 1, borderColor: THEME.colors.border }}>
                      {item.count > 0 && (
                        <View style={{ width: `${item.fillPct}%`, height: '100%', backgroundColor: item.color, borderRadius: 6 }} />
                      )}
                    </View>
                    <Text style={{ width: 58, fontSize: 11, color: THEME.colors.textMuted, textAlign: 'right', fontWeight: '600' }} numberOfLines={1}>
                      {item.count} ({item.pct}%)
                    </Text>
                  </View>
                ))}
              </View>
            </View>
          )}

          <View style={styles.statsCard}>
            <Text style={styles.statsTitle}>💖 Gustos</Text>
            <View style={styles.statsRow}>
              <View style={styles.statItem}>
                <Text style={styles.statValue}>{calculatedStats.mostWatchedGenre}</Text>
                <Text style={styles.statLabel}>Más visto ({calculatedStats.mostWatchedGenreCount})</Text>
              </View>
              <View style={styles.statItem}>
                <Text style={styles.statValue}>{calculatedStats.favGenre}</Text>
                <Text style={styles.statLabel}>Género favorito</Text>
              </View>
            </View>
          </View>

          {(calculatedStats.mostWatchedDirector || calculatedStats.favDirector) && (
            <View style={styles.statsCard}>
              <Text style={styles.statsTitle}>{statsMediaFilter === 'series' ? '🎥 Creadores' : '🎥 Dirección'}</Text>
              <View style={styles.statsRow}>
                <TouchableOpacity
                  style={styles.statItem}
                  disabled={!calculatedStats.mostWatchedDirector}
                  activeOpacity={0.75}
                  onPress={() => calculatedStats.mostWatchedDirector && handleFilterByPerson(calculatedStats.mostWatchedDirector.name)}
                >
                  {calculatedStats.mostWatchedDirector && (
                    <View style={{ marginBottom: 6 }}>
                      {renderPersonAvatar(calculatedStats.mostWatchedDirector.profilePath, 42, true)}
                    </View>
                  )}
                  <Text style={[styles.statValue, { fontSize: 10, lineHeight: 15, textAlign: 'center' }]} numberOfLines={2}>
                    {calculatedStats.mostWatchedDirector ? calculatedStats.mostWatchedDirector.name : '-'}
                  </Text>
                  <Text style={styles.statLabel}>
                    Más visto{calculatedStats.mostWatchedDirector ? ` (${calculatedStats.mostWatchedDirector.count})` : ''}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.statItem}
                  disabled={!calculatedStats.favDirector}
                  activeOpacity={0.75}
                  onPress={() => calculatedStats.favDirector && handleFilterByPerson(calculatedStats.favDirector.name)}
                >
                  {calculatedStats.favDirector && (
                    <View style={{ marginBottom: 6 }}>
                      {renderPersonAvatar(calculatedStats.favDirector.profilePath, 42, true)}
                    </View>
                  )}
                  <Text style={[styles.statValue, { fontSize: 10, lineHeight: 15, textAlign: 'center' }]} numberOfLines={2}>
                    {calculatedStats.favDirector ? calculatedStats.favDirector.name : '-'}
                  </Text>
                  <Text style={styles.statLabel}>Favorito</Text>
                </TouchableOpacity>
              </View>
            </View>
          )}

          {(calculatedStats.mostWatchedActor || calculatedStats.favActor) && (
            <View style={styles.statsCard}>
              <Text style={styles.statsTitle}>🎭 Reparto</Text>
              <View style={styles.statsRow}>
                <TouchableOpacity
                  style={styles.statItem}
                  disabled={!calculatedStats.mostWatchedActor}
                  activeOpacity={0.75}
                  onPress={() => calculatedStats.mostWatchedActor && handleFilterByPerson(calculatedStats.mostWatchedActor.name)}
                >
                  {calculatedStats.mostWatchedActor && (
                    <View style={{ marginBottom: 6 }}>
                      {renderPersonAvatar(calculatedStats.mostWatchedActor.profilePath, 42, false)}
                    </View>
                  )}
                  <Text style={[styles.statValue, { fontSize: 10, lineHeight: 15, textAlign: 'center' }]} numberOfLines={2}>
                    {calculatedStats.mostWatchedActor ? calculatedStats.mostWatchedActor.name : '-'}
                  </Text>
                  <Text style={styles.statLabel}>
                    Más visto{calculatedStats.mostWatchedActor ? ` (${calculatedStats.mostWatchedActor.count})` : ''}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.statItem}
                  disabled={!calculatedStats.favActor}
                  activeOpacity={0.75}
                  onPress={() => calculatedStats.favActor && handleFilterByPerson(calculatedStats.favActor.name)}
                >
                  {calculatedStats.favActor && (
                    <View style={{ marginBottom: 6 }}>
                      {renderPersonAvatar(calculatedStats.favActor.profilePath, 42, false)}
                    </View>
                  )}
                  <Text style={[styles.statValue, { fontSize: 10, lineHeight: 15, textAlign: 'center' }]} numberOfLines={2}>
                    {calculatedStats.favActor ? calculatedStats.favActor.name : '-'}
                  </Text>
                  <Text style={styles.statLabel}>Favorito</Text>
                </TouchableOpacity>
              </View>
            </View>
          )}

          {statYear === 'Histórico' && statsMediaFilter !== 'series' && (calculatedStats.mostWatchedSaga || calculatedStats.favSaga) && (
            <View style={styles.statsCard}>
              <Text style={styles.statsTitle}>📚 Sagas</Text>
              <View style={styles.statsRow}>
                <TouchableOpacity
                  style={styles.statItem}
                  disabled={!calculatedStats.mostWatchedSaga}
                  activeOpacity={0.75}
                  onPress={() => calculatedStats.mostWatchedSaga && handleFilterBySaga(calculatedStats.mostWatchedSaga.name)}
                >
                  <Text style={[styles.statValue, { fontSize: 11, lineHeight: 16, textAlign: 'center' }]} numberOfLines={2}>
                    {calculatedStats.mostWatchedSaga ? calculatedStats.mostWatchedSaga.name : '-'}
                  </Text>
                  <Text style={styles.statLabel}>
                    {calculatedStats.mostWatchedSaga
                      ? `Más vista (${Number(calculatedStats.mostWatchedSaga.avgViews.toFixed(1))}x · ${calculatedStats.mostWatchedSaga.movieCount}p)`
                      : 'Más vista'}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.statItem}
                  disabled={!calculatedStats.favSaga}
                  activeOpacity={0.75}
                  onPress={() => calculatedStats.favSaga && handleFilterBySaga(calculatedStats.favSaga.name)}
                >
                  <Text style={[styles.statValue, { fontSize: 11, lineHeight: 16, textAlign: 'center' }]} numberOfLines={2}>
                    {calculatedStats.favSaga ? calculatedStats.favSaga.name : '-'}
                  </Text>
                  <Text style={styles.statLabel}>Saga favorita</Text>
                </TouchableOpacity>
              </View>
            </View>
          )}
        </ScrollView>
      )}

      {isPendingTab(currentTab) && (
        <TouchableOpacity style={styles.rouletteBtn} onPress={openRouletteModal} activeOpacity={0.8}>
          <Image source={rouletteIconImg} style={styles.rouletteIcon} />
        </TouchableOpacity>
      )}

      {activeStickyKey && (
        <View style={{ position: 'absolute', bottom: 85, left: 0, right: 0, alignItems: 'center', zIndex: 100 }}>
          <View style={{ width: width - 40, backgroundColor: THEME.colors.bg, borderRadius: 12, elevation: 8, shadowColor: '#000', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.5, shadowRadius: 5 }}>
            <TouchableOpacity
              style={{ width: '100%', padding: 10, backgroundColor: 'rgba(255,255,255,0.08)', borderRadius: 12, alignItems: 'center' }}
              onPress={() => toggleExpandedList(activeStickyKey)}
            >
              <Text style={{ color: THEME.colors.textMuted, fontSize: 12, fontWeight: 'bold' }}>▲ Mostrar menos</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}

      {isWatchedTab(currentTab) && (
        <TouchableOpacity style={styles.rouletteBtn} onPress={() => setCurrentTab('stats')} activeOpacity={0.8}>
          <Image source={statsIconImg} style={styles.rouletteIcon} />
        </TouchableOpacity>
      )}

      {isWatchedTab(currentTab) && (
        <TouchableOpacity style={styles.tierListFloatingBtn} onPress={handleExportTierList} activeOpacity={0.8} disabled={isExportingTierList}>
          {isExportingTierList ? (
            <ActivityIndicator size="small" color={THEME.colors.accent} />
          ) : (
            <Image source={tierListIconImg} style={styles.rouletteIcon} />
          )}
        </TouchableOpacity>
      )}

      {/* --- BARRA DE NAVEGACIÓN --- */}
      <View style={styles.newTabBar}>
        <TouchableOpacity style={styles.newTabItem} onPress={() => setCurrentTab('movie_watched')}>
          <Ionicons name="film-outline" size={22} color={currentTab === 'movie_watched' ? THEME.colors.accent : THEME.colors.placeholder} />
          <Text style={[styles.newTabText, currentTab === 'movie_watched' && styles.newTabTextActive]}>Pelis</Text>
        </TouchableOpacity>

        <TouchableOpacity style={styles.newTabItem} onPress={() => setCurrentTab('movie_pending')}>
          <Ionicons name="time-outline" size={22} color={currentTab === 'movie_pending' ? THEME.colors.accent : THEME.colors.placeholder} />
          <Text style={[styles.newTabText, currentTab === 'movie_pending' && styles.newTabTextActive]}>Pend. Pelis</Text>
        </TouchableOpacity>

        <TouchableOpacity style={styles.centerAddBtn} onPress={openNewModal} activeOpacity={0.8}>
          <Ionicons name="add" size={32} color={THEME.colors.input} />
        </TouchableOpacity>

        <TouchableOpacity style={styles.newTabItem} onPress={() => setCurrentTab('series_watched')}>
          <Ionicons name="tv-outline" size={22} color={currentTab === 'series_watched' ? THEME.colors.accent : THEME.colors.placeholder} />
          <Text style={[styles.newTabText, currentTab === 'series_watched' && styles.newTabTextActive]}>Series</Text>
        </TouchableOpacity>

        <TouchableOpacity style={styles.newTabItem} onPress={() => setCurrentTab('series_pending')}>
          <Ionicons name="hourglass-outline" size={22} color={currentTab === 'series_pending' ? THEME.colors.accent : THEME.colors.placeholder} />
          <Text style={[styles.newTabText, currentTab === 'series_pending' && styles.newTabTextActive]}>Pend. Series</Text>
        </TouchableOpacity>
      </View>

      {/* 🎰 MODAL RULETA */}
      <Modal visible={rouletteVisible} transparent animationType="fade" onRequestClose={closeRouletteModal}>
        <View style={styles.rouletteModalContainer}>
          <Text style={[styles.rouletteText, { marginTop: 0, marginBottom: 14, paddingHorizontal: 24, fontSize: 12, lineHeight: 20, fontWeight: 'normal' }]}>
            {rouletteSpinning ? 'El destino está eligiendo...' : 'TOCA LA RULETA\nPARA GIRAR'}
          </Text>
          <TouchableOpacity activeOpacity={0.9} disabled={rouletteSpinning} onPress={handleRouletteSpin}>
            <View style={[styles.rouletteWrapper, { marginTop: 0 }]}>
              <Image source={rouletteArrowImg} style={styles.pointerImage} />
              <Animated.View style={{ width: 320, height: 320, justifyContent: 'center', alignItems: 'center', transform: [{ rotate: spin }] }}>
                <Image source={rouletteWheelImg} style={{ width: 320, height: 320, resizeMode: 'contain', transform: [{ translateX: -1 }, { translateY: 3 }] }} />
              </Animated.View>
              <Image source={rouletteShiniesImg} style={{ width: 320, height: 320, resizeMode: 'contain', position: 'absolute', zIndex: 5 }} />
            </View>
          </TouchableOpacity>

          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 44, marginTop: 22 }}>
            <TouchableOpacity onPress={closeRouletteModal} activeOpacity={0.8} style={{ padding: 4 }}>
              <Image source={closeIconImg} style={{ width: 64, height: 64, resizeMode: 'contain' }} />
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => setRouletteSettingsOpen((prev) => !prev)}
              disabled={rouletteSpinning}
              activeOpacity={0.8}
              style={{ padding: 4, opacity: rouletteSpinning ? 0.45 : 1 }}
            >
              <Image source={settingsIconImg} style={{ width: 64, height: 64, resizeMode: 'contain' }} />
            </TouchableOpacity>
          </View>

          {rouletteSettingsOpen && (
            <View style={{ width: width * 0.84, maxHeight: 230, marginTop: 14, backgroundColor: THEME.colors.card, borderRadius: 16, borderWidth: 2, borderColor: THEME.colors.accent, padding: 14 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, borderBottomWidth: 1, borderBottomColor: THEME.colors.border, paddingBottom: 8 }}>
                <Text style={{ fontFamily: THEME.fonts.retro, fontWeight: 'normal', fontSize: 9.5, color: THEME.colors.accent }}>
                  CATEGORÍAS RULETA
                </Text>
                <Text style={{ fontSize: 11, color: THEME.colors.textMuted, fontWeight: 'bold' }}>
                  {rouletteSelectableCategories.filter((c) => !rouletteExcludedCategories.includes(c)).length}/{rouletteSelectableCategories.length}
                </Text>
              </View>
              <ScrollView style={{ maxHeight: 165 }} showsVerticalScrollIndicator={true}>
                {rouletteSelectableCategories.map((cat) => {
                  const isEnabled = !rouletteExcludedCategories.includes(cat);
                  const { mediaType } = getTabMediaAndStatus(currentTab);
                  const count = items.filter((w) => w.status === 'pendiente' && w.media_type === mediaType && (w.play_priority || 'Sin Prioridad') === cat).length;
                  return (
                    <TouchableOpacity
                      key={cat}
                      onPress={() => toggleRouletteCategory(cat)}
                      activeOpacity={0.75}
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        paddingVertical: 9,
                        paddingHorizontal: 10,
                        borderRadius: 10,
                        marginBottom: 6,
                        backgroundColor: isEnabled ? THEME.colors.accentSoft : THEME.colors.cardDark,
                        borderWidth: 1,
                        borderColor: isEnabled ? THEME.colors.accent : THEME.colors.border,
                      }}
                    >
                      <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1, marginRight: 8 }}>
                        <Ionicons name={isEnabled ? 'checkbox' : 'square-outline'} size={18} color={isEnabled ? THEME.colors.accent : THEME.colors.placeholder} style={{ marginRight: 10 }} />
                        <Text style={{ color: isEnabled ? THEME.colors.text : THEME.colors.textMuted, fontSize: 13, fontWeight: '600' }} numberOfLines={1}>
                          {cat}
                        </Text>
                      </View>
                      <Text style={{ color: isEnabled ? THEME.colors.textMuted : THEME.colors.placeholder, fontSize: 11, fontWeight: 'bold' }}>
                        {count}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </View>
          )}
        </View>
      </Modal>

      {/* ✨ GANADOR RULETA */}
      <Modal visible={winnerModalVisible} transparent animationType="slide" onRequestClose={() => setWinnerModalVisible(false)}>
        <View style={styles.winnerModalOverlay}>
          <View style={styles.winnerCard}>
            <Text style={styles.winnerText} numberOfLines={1} adjustsFontSizeToFit>
              ✨ ¡EL ELEGIDO! ✨
            </Text>
            {winnerItem && (
              <>
                <Image source={winnerItem.cover_url ? { uri: winnerItem.cover_url } : { uri: 'https://via.placeholder.com/150' }} style={styles.winnerCover} />
                <Text style={styles.winnerTitle}>{winnerItem.title}</Text>
                <Text style={styles.winnerSub}>
                  {winnerItem.media_type === 'series' ? '📺 Serie' : '🎬 Película'}
                  {winnerItem.genres && winnerItem.genres.length > 0 ? ` · ${winnerItem.genres.slice(0, 2).join(', ')}` : ''}
                </Text>
              </>
            )}
            <TouchableOpacity style={styles.winnerBtn} onPress={() => setWinnerModalVisible(false)}>
              <Text style={styles.winnerBtnText}>¡A VERLA!</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* --- CONFIRMACIÓN ELIMINAR --- */}
      <Modal visible={deleteConfirmVisible} transparent animationType="fade" onRequestClose={() => setDeleteConfirmVisible(false)}>
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.8)', justifyContent: 'center', alignItems: 'center' }}>
          <View style={{ width: 320, backgroundColor: THEME.colors.card, borderRadius: 20, padding: 25, borderWidth: 2, borderColor: THEME.colors.danger, alignItems: 'center' }}>
            <Text style={{ fontSize: 12, color: THEME.colors.danger, fontWeight: 'normal', marginBottom: 15, fontFamily: THEME.fonts.retro, textAlign: 'center' }}>
              ELIMINAR TÍTULO
            </Text>
            <Text style={{ fontSize: 13, color: THEME.colors.text, textAlign: 'center', marginBottom: 25, lineHeight: 18 }}>
              ¿Estás seguro de que quieres eliminar este título? Esta acción no se puede deshacer.
            </Text>
            <View style={{ flexDirection: 'row', gap: 15, width: '100%' }}>
              <TouchableOpacity
                style={{ flex: 1, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: THEME.colors.border, alignItems: 'center', justifyContent: 'center' }}
                onPress={() => { setDeleteConfirmVisible(false); setItemIdToDelete(null); }}
              >
                <Text style={{ color: THEME.colors.textMuted, fontWeight: 'normal', fontSize: 10, fontFamily: THEME.fonts.retro }}>NO</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={{ flex: 1, padding: 12, borderRadius: 12, backgroundColor: THEME.colors.danger, alignItems: 'center', justifyContent: 'center' }}
                onPress={async () => {
                  if (itemIdToDelete !== null) {
                    const deletedId = itemIdToDelete;
                    const deletedObj = items.find((w) => w.id === deletedId);
                    setDeleteConfirmVisible(false);
                    setItemIdToDelete(null);
                    setItems((prev) => prev.filter((w) => w.id !== deletedId));
                    setYearOrders((prev) => {
                      const updated = { ...prev };
                      let changed = false;
                      Object.keys(updated).forEach((k) => {
                        if (updated[k].includes(deletedId)) {
                          updated[k] = updated[k].filter((id) => id !== deletedId);
                          changed = true;
                        }
                      });
                      if (changed) AsyncStorage.setItem(YEAR_ORDERS_STORAGE_KEY, JSON.stringify(updated)).catch(() => {});
                      return updated;
                    });
                    setNotifications((prev) => {
                      const updated = prev.filter((n) => n.itemId !== deletedId);
                      AsyncStorage.setItem(NOTIFICATIONS_STORAGE_KEY, JSON.stringify(updated)).catch(() => {});
                      return updated;
                    });
                    if (deletedObj) {
                      AsyncStorage.getItem(NOTIFIED_EVENTS_STORAGE_KEY)
                        .then((stored) => {
                          if (stored) {
                            const list: string[] = JSON.parse(stored);
                            const filtered = list.filter((k) => !k.includes(`-${deletedId}-`));
                            AsyncStorage.setItem(NOTIFIED_EVENTS_STORAGE_KEY, JSON.stringify(filtered)).catch(() => {});
                          }
                        })
                        .catch(() => {});
                    }
                    const { error: deleteError } = await supabase.from('watches').delete().eq('id', deletedId);
                    if (deleteError) {
                      showAppDialog('Error', 'No se pudo eliminar: ' + deleteError.message, undefined, { tone: 'danger' });
                      fetchItems();
                    }
                  }
                }}
              >
                <Text style={{ color: '#fff', fontWeight: 'normal', fontSize: 10, fontFamily: THEME.fonts.retro }}>SÍ</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* --- COINCIDENCIAS DE TÍTULO --- */}
      <Modal visible={conflictModalVisible} transparent animationType="fade" onRequestClose={() => setConflictModalVisible(false)}>
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.8)', justifyContent: 'center', alignItems: 'center' }}>
          <View style={{ width: 300, backgroundColor: THEME.colors.card, borderRadius: 20, padding: 20, borderWidth: 1, borderColor: THEME.colors.a, alignItems: 'center' }}>
            <Text style={{ fontSize: 11, color: THEME.colors.a, fontWeight: 'normal', marginBottom: 15, fontFamily: THEME.fonts.retro, textAlign: 'center' }}>
              COINCIDENCIAS
            </Text>
            <ScrollView style={{ maxHeight: 200, width: '100%', marginBottom: 20 }}>
              {titleConflict?.items.map((w, index) => (
                <View key={w.id || index} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 8, borderBottomWidth: index === titleConflict.items.length - 1 ? 0 : 1, borderBottomColor: THEME.colors.border }}>
                  <View style={{ flex: 1, marginRight: 8 }}>
                    <Text style={{ color: THEME.colors.text, fontSize: 13, fontWeight: 'bold' }}>{w.title}</Text>
                    <Text style={{ color: THEME.colors.textMuted, fontSize: 10, marginTop: 2 }}>
                      {w.media_type === 'series' ? 'Serie' : 'Película'} | {w.status.toUpperCase()}
                    </Text>
                  </View>
                  <TouchableOpacity
                    style={{ backgroundColor: THEME.colors.accent, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 6, flexDirection: 'row', alignItems: 'center' }}
                    onPress={() => {
                      setConflictModalVisible(false);
                      setModalVisible(false);
                      handleLocateItem(w.id.toString());
                    }}
                  >
                    <Ionicons name="locate-outline" size={13} color={THEME.colors.input} style={{ marginRight: 3 }} />
                    <Text style={{ color: THEME.colors.input, fontSize: 10, fontWeight: 'normal', fontFamily: THEME.fonts.retro }}>IR</Text>
                  </TouchableOpacity>
                </View>
              ))}
            </ScrollView>
            <TouchableOpacity
              style={{ width: '100%', padding: 12, borderRadius: 12, backgroundColor: THEME.colors.cardDark, borderWidth: 1, borderColor: THEME.colors.a, alignItems: 'center', justifyContent: 'center' }}
              onPress={() => setConflictModalVisible(false)}
            >
              <Text style={{ color: THEME.colors.a, fontWeight: 'normal', fontSize: 10, fontFamily: THEME.fonts.retro }}>CERRAR</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* --- MODAL ORDENACIÓN --- */}
      <Modal visible={sortModalVisible} transparent animationType="fade" onRequestClose={() => setSortModalVisible(false)}>
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.75)', justifyContent: 'center', alignItems: 'center' }}>
          <View style={{ width: 300, backgroundColor: THEME.colors.card, borderRadius: 20, padding: 20, alignItems: 'center', borderWidth: 1, borderColor: THEME.colors.border }}>
            <Text style={{ fontSize: 16, color: THEME.colors.text, fontWeight: 'normal', marginBottom: 20, fontFamily: THEME.fonts.retro }}>
              ORDENAR POR
            </Text>
            <View style={{ flexDirection: 'row', gap: 10, marginBottom: 20 }}>
              {['tier', 'year', 'hours']
                .filter((m) => !(activeFilter && activeFilter.type === 'year' && m === 'year'))
                .map((mode) => (
                  <TouchableOpacity
                    key={mode}
                    style={{
                      padding: 10,
                      borderRadius: 10,
                      borderWidth: 1,
                      borderColor: sortMode === mode ? THEME.colors.accent : THEME.colors.border,
                      backgroundColor: sortMode === mode ? THEME.colors.accentSoft : 'transparent',
                    }}
                    onPress={() => setSortMode(mode as any)}
                  >
                    <Text style={{ color: sortMode === mode ? THEME.colors.accent : THEME.colors.textMuted, fontWeight: 'bold' }}>
                      {mode === 'tier' ? 'TIER' : mode === 'year' ? 'AÑO' : 'HORAS'}
                    </Text>
                  </TouchableOpacity>
                ))}
            </View>

            <View style={{ flexDirection: 'row', gap: 10, marginBottom: 20 }}>
              <TouchableOpacity
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  padding: 10,
                  borderRadius: 10,
                  borderWidth: 1,
                  borderColor: sortDirection === 'asc' ? THEME.colors.accent : THEME.colors.border,
                  backgroundColor: sortDirection === 'asc' ? THEME.colors.accentSoft : 'transparent',
                }}
                onPress={() => setSortDirection('asc')}
              >
                <Ionicons name="arrow-up" size={16} color={sortDirection === 'asc' ? THEME.colors.accent : THEME.colors.textMuted} />
                <Text style={{ marginLeft: 5, color: sortDirection === 'asc' ? THEME.colors.accent : THEME.colors.textMuted }}>ASC</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  padding: 10,
                  borderRadius: 10,
                  borderWidth: 1,
                  borderColor: sortDirection === 'desc' ? THEME.colors.accent : THEME.colors.border,
                  backgroundColor: sortDirection === 'desc' ? THEME.colors.accentSoft : 'transparent',
                }}
                onPress={() => setSortDirection('desc')}
              >
                <Ionicons name="arrow-down" size={16} color={sortDirection === 'desc' ? THEME.colors.accent : THEME.colors.textMuted} />
                <Text style={{ marginLeft: 5, color: sortDirection === 'desc' ? THEME.colors.accent : THEME.colors.textMuted }}>DESC</Text>
              </TouchableOpacity>
            </View>

            <TouchableOpacity style={{ backgroundColor: THEME.colors.accent, paddingVertical: 10, paddingHorizontal: 30, borderRadius: 20 }} onPress={() => setSortModalVisible(false)}>
              <Text style={{ color: THEME.colors.input, fontWeight: 'bold' }}>LISTO</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* --- MODAL SELECCIÓN POSICIÓN --- */}
      <Modal visible={positionSelectorVisible} transparent animationType="slide" onRequestClose={() => setPositionSelectorVisible(false)}>
        <View style={{ flex: 1, backgroundColor: 'rgba(20, 6, 12, 0.96)', paddingTop: 50 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 20, borderBottomWidth: 1, borderColor: THEME.colors.border }}>
            <TouchableOpacity onPress={() => setPositionSelectorVisible(false)} style={{ padding: 5, backgroundColor: THEME.colors.card, borderRadius: 20, marginRight: 15 }}>
              <Ionicons name="close" size={24} color={THEME.colors.text} />
            </TouchableOpacity>
            <View style={{ flex: 1 }}>
              <Text style={{ color: THEME.colors.text, fontSize: 18, fontFamily: THEME.fonts.retro, fontWeight: 'normal' }}>
                INSERTAR POSICIÓN
              </Text>
            </View>
          </View>
          <ScrollView ref={positionScrollViewRef} contentContainerStyle={{ padding: 20, paddingTop: 10 }}>
            <View style={{ flexDirection: 'row', gap: 10, marginBottom: 20 }}>
              {editingId && (
                <TouchableOpacity
                  style={{ flex: 1, backgroundColor: insertMode === 'keep' ? THEME.colors.accent : THEME.colors.cardDark, padding: 15, borderRadius: 16, alignItems: 'center', borderWidth: 1, borderColor: insertMode === 'keep' ? THEME.colors.accent : THEME.colors.border }}
                  onPress={() => { setInsertMode('keep'); setPositionSelectorVisible(false); }}
                >
                  <Ionicons name="lock-closed" size={28} color={insertMode === 'keep' ? THEME.colors.input : THEME.colors.accent} />
                  <Text style={{ color: insertMode === 'keep' ? THEME.colors.input : THEME.colors.text, fontWeight: 'bold', marginTop: 5, textAlign: 'center', fontSize: 10 }}>
                    MANTENER POSICIÓN
                  </Text>
                </TouchableOpacity>
              )}
              <TouchableOpacity
                style={{ flex: 1, backgroundColor: insertMode === 'start' ? THEME.colors.accent : THEME.colors.cardDark, padding: 15, borderRadius: 16, alignItems: 'center', borderWidth: 1, borderColor: insertMode === 'start' ? THEME.colors.accent : THEME.colors.border }}
                onPress={() => { setInsertMode('start'); setPositionSelectorVisible(false); }}
              >
                <Ionicons name="arrow-up-circle" size={28} color={insertMode === 'start' ? THEME.colors.input : THEME.colors.accent} />
                <Text style={{ color: insertMode === 'start' ? THEME.colors.input : THEME.colors.text, fontWeight: 'bold', marginTop: 5 }}>AL PRINCIPIO</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={{ flex: 1, backgroundColor: insertMode === 'end' ? THEME.colors.accent : THEME.colors.cardDark, padding: 15, borderRadius: 16, alignItems: 'center', borderWidth: 1, borderColor: insertMode === 'end' ? THEME.colors.accent : THEME.colors.border }}
                onPress={() => { setInsertMode('end'); setPositionSelectorVisible(false); }}
              >
                <Ionicons name="arrow-down-circle" size={28} color={insertMode === 'end' ? THEME.colors.input : THEME.colors.accent} />
                <Text style={{ color: insertMode === 'end' ? THEME.colors.input : THEME.colors.text, fontWeight: 'bold', marginTop: 5 }}>AL FINAL</Text>
              </TouchableOpacity>
            </View>

            <Text style={{ color: THEME.colors.textMuted, fontSize: 13, fontWeight: 'bold', marginBottom: 15, textTransform: 'uppercase', letterSpacing: 1 }}>
              O insertar después de...
            </Text>

            {items
              .filter((w) => {
                if (w.media_type !== formData.media_type) return false;
                if (formData.status === 'visto') return w.status === 'visto' && (w.tier || 'Sin Tier') === (formData.tier || 'Sin Tier');
                if (formData.status === 'pendiente') return w.status === 'pendiente' && (w.play_priority || 'Sin Prioridad') === (formData.play_priority || 'Sin Prioridad');
                return false;
              })
              .sort((a, b) => {
                if (formData.status === 'visto') return (a.tier_rank || 0) - (b.tier_rank || 0);
                return (a.play_priority_rank || 0) - (b.play_priority_rank || 0);
              })
              .map((w, index) => {
                const isCurrentEditing = w.id === editingId;
                const isSelectedTarget = insertAfterId === w.id;
                return (
                  <TouchableOpacity
                    key={w.id}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      marginBottom: 12,
                      padding: 12,
                      backgroundColor: isSelectedTarget ? THEME.colors.accentSoft : isCurrentEditing ? 'rgba(255, 183, 3, 0.08)' : THEME.colors.cardDark,
                      borderRadius: 16,
                      borderWidth: isCurrentEditing ? 2 : 1,
                      borderColor: isSelectedTarget || isCurrentEditing ? THEME.colors.accent : THEME.colors.border,
                      transform: [{ scale: isSelectedTarget ? 1.02 : 1 }],
                    }}
                    onPress={() => { setInsertAfterId(w.id); setInsertMode('manual'); setPositionSelectorVisible(false); }}
                  >
                    <View style={{ minWidth: 45, paddingHorizontal: 2, alignItems: 'center', marginRight: 10 }}>
                      <Text style={{ color: isSelectedTarget || isCurrentEditing ? THEME.colors.accent : THEME.colors.placeholder, fontWeight: 'bold', fontSize: 15 }} numberOfLines={1}>
                        #{index + 1}
                      </Text>
                    </View>
                    {w.cover_url ? (
                      <Image source={{ uri: w.cover_url }} style={{ width: 45, height: 65, borderRadius: 8, marginRight: 15 }} />
                    ) : (
                      <View style={{ width: 45, height: 65, backgroundColor: THEME.colors.card, marginRight: 15, borderRadius: 8 }} />
                    )}
                    <View style={{ flex: 1 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                        <Text style={{ color: THEME.colors.text, fontWeight: 'bold', fontSize: 15, marginBottom: 2 }}>{w.title}</Text>
                        {isCurrentEditing && (
                          <View style={{ backgroundColor: THEME.colors.accent, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6 }}>
                            <Text style={{ color: THEME.colors.input, fontSize: 8, fontWeight: 'normal', fontFamily: THEME.fonts.retro }}>ESTE</Text>
                          </View>
                        )}
                      </View>
                      <Text style={{ color: THEME.colors.textMuted, fontSize: 11 }}>
                        {w.media_type === 'series' ? 'Serie' : 'Película'} • {w.finish_year || 'N/A'}
                      </Text>
                    </View>
                    {isSelectedTarget ? (
                      <View style={{ backgroundColor: THEME.colors.accent, borderRadius: 12, padding: 4 }}>
                        <Ionicons name="checkmark" size={16} color={THEME.colors.input} />
                      </View>
                    ) : (
                      <Ionicons name="chevron-forward" size={20} color={THEME.colors.border} />
                    )}
                  </TouchableOpacity>
                );
              })}
          </ScrollView>
        </View>
      </Modal>

      {/* --- ORDENAR CATEGORÍAS (PENDIENTES) --- */}
      <Modal visible={categoryOrderModalVisible} transparent animationType="fade" onRequestClose={() => setCategoryOrderModalVisible(false)}>
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.75)', justifyContent: 'center', alignItems: 'center' }}>
          <View style={{ width: 320, backgroundColor: THEME.colors.card, borderRadius: 20, padding: 20, maxHeight: '80%', borderWidth: 1, borderColor: THEME.colors.border }}>
            <Text style={{ fontSize: 14, color: THEME.colors.text, fontWeight: 'normal', marginBottom: 20, fontFamily: THEME.fonts.retro, textAlign: 'center' }}>
              ORDEN DE CATEGORÍAS
            </Text>
            <ScrollView contentContainerStyle={{ gap: 10 }}>
              {(() => {
                const visiblePriorities = currentTab === 'movie_pending' ? priorityOptions.filter((p) => p !== 'Viendo') : priorityOptions;
                return visiblePriorities.map((prio, index) => (
                  <View key={prio} style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: THEME.colors.input, padding: 10, borderRadius: 10, justifyContent: 'space-between' }}>
                    <Text style={{ color: THEME.colors.text, fontWeight: 'bold', flex: 1 }}>{prio}</Text>
                    <View style={{ flexDirection: 'row', gap: 5 }}>
                      <TouchableOpacity onPress={() => movePriority(prio, 'up', visiblePriorities)} disabled={index === 0} style={{ padding: 5, opacity: index === 0 ? 0.3 : 1 }}>
                        <Ionicons name="arrow-up-circle" size={24} color={THEME.colors.accent} />
                      </TouchableOpacity>
                      <TouchableOpacity onPress={() => movePriority(prio, 'down', visiblePriorities)} disabled={index === visiblePriorities.length - 1} style={{ padding: 5, opacity: index === visiblePriorities.length - 1 ? 0.3 : 1 }}>
                        <Ionicons name="arrow-down-circle" size={24} color={THEME.colors.accent} />
                      </TouchableOpacity>
                    </View>
                  </View>
                ));
              })()}
            </ScrollView>
            <TouchableOpacity style={{ backgroundColor: THEME.colors.accent, paddingVertical: 10, marginTop: 20, borderRadius: 20, alignItems: 'center' }} onPress={() => setCategoryOrderModalVisible(false)}>
              <Text style={{ color: THEME.colors.input, fontWeight: 'bold' }}>LISTO</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* --- MODAL EDICIÓN / NUEVO --- */}
      <Modal visible={modalVisible} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setModalVisible(false)}>
        <SafeAreaView style={{ flex: 1, backgroundColor: THEME.colors.bg }}>
          <KeyboardAvoidingView
            style={{ flex: 1 }}
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
            keyboardVerticalOffset={Platform.OS === 'ios' ? 40 : 0}
          >
            <View style={styles.modalHeader}>
              <TouchableOpacity onPress={() => setModalVisible(false)}>
                <Text style={{ color: THEME.colors.accent }}>Cancelar</Text>
              </TouchableOpacity>
              <Text style={styles.modalTitle}>{editingId ? 'EDITAR' : 'NUEVO'}</Text>
              <TouchableOpacity onPress={saveItem} disabled={isSaving}>
                {isSaving ? (
                  <ActivityIndicator size="small" color={THEME.colors.accent} style={{ paddingHorizontal: 10 }} />
                ) : (
                  <Text style={{ color: THEME.colors.accent, fontWeight: 'bold' }}>Guardar</Text>
                )}
              </TouchableOpacity>
            </View>

            <ScrollView
              ref={formScrollRef}
              contentContainerStyle={[
                styles.formScroll,
                { paddingBottom: Platform.OS === 'android' && keyboardHeight > 0 ? keyboardHeight + 24 : 32 },
              ]}
              keyboardShouldPersistTaps="handled"
              automaticallyAdjustKeyboardInsets={true}
            >
              <View style={{ flexDirection: 'row', marginBottom: 20 }}>
                <View style={styles.coverPreviewContainer}>
                  {formData.cover_url ? (
                    <Image source={{ uri: formData.cover_url }} style={styles.coverPreviewImage} />
                  ) : (
                    <View style={styles.coverPlaceholder}>
                      <Text style={styles.coverPlaceholderText}>SIN FOTO</Text>
                    </View>
                  )}
                </View>

                <View style={{ flex: 1, justifyContent: 'space-between' }}>
                  <View style={{ marginBottom: 10 }}>
                    <View style={[styles.input, { marginBottom: titleConflict ? 4 : 0, padding: 0, flexDirection: 'row', alignItems: 'center', paddingRight: 10 }]}>
                      <TextInput
                        style={{ flex: 1, color: THEME.colors.text, padding: 14 }}
                        placeholder="Título (castellano o inglés)"
                        placeholderTextColor={THEME.colors.placeholder}
                        value={formData.title}
                        onChangeText={handleTitleChange}
                      />
                      {formData.title.length > 0 && (
                        <TouchableOpacity onPress={() => handleTitleChange('')}>
                          <Ionicons name="close-circle" size={20} color={THEME.colors.textMuted} />
                        </TouchableOpacity>
                      )}
                    </View>
                    {titleConflict && (
                      <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 6, marginLeft: 4, backgroundColor: 'rgba(255, 77, 109, 0.12)', borderRadius: 4, borderWidth: 1, borderColor: THEME.colors.danger, paddingHorizontal: 8, paddingVertical: 5, alignSelf: 'flex-start' }}>
                        <Text style={{ color: THEME.colors.danger, fontSize: 7, fontFamily: THEME.fonts.retro, fontWeight: 'normal', marginRight: 8 }}>
                          {titleConflict.type === 'exact' ? '[!] DUPLICADO' : '[?] SIMILAR'}
                        </Text>
                        <TouchableOpacity style={{ backgroundColor: THEME.colors.danger, paddingHorizontal: 6, paddingVertical: 3, borderRadius: 2 }} onPress={() => setConflictModalVisible(true)}>
                          <Text style={{ color: '#fff', fontSize: 6, fontFamily: THEME.fonts.retro, fontWeight: 'normal' }}>VER</Text>
                        </TouchableOpacity>
                      </View>
                    )}
                  </View>

                  <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                    <View style={[styles.input, { flex: 1, marginBottom: 0, marginRight: 8, padding: 0, flexDirection: 'row', alignItems: 'center', paddingRight: 10 }]}>
                      <TextInput
                        style={{ flex: 1, color: THEME.colors.text, padding: 14, fontSize: 13 }}
                        placeholder="URL Carátula"
                        placeholderTextColor={THEME.colors.placeholder}
                        value={formData.cover_url}
                        onChangeText={(t) => updateField('cover_url', t)}
                      />
                      {formData.cover_url && formData.cover_url.length > 0 && (
                        <TouchableOpacity onPress={() => updateField('cover_url', '')}>
                          <Ionicons name="close-circle" size={20} color={THEME.colors.textMuted} />
                        </TouchableOpacity>
                      )}
                    </View>
                    <TouchableOpacity
                      style={{ width: 44, height: 44, backgroundColor: THEME.colors.accent, borderRadius: 10, justifyContent: 'center', alignItems: 'center' }}
                      onPress={handleFetchCover}
                      disabled={fetchingCover}
                    >
                      {fetchingCover ? <ActivityIndicator color={THEME.colors.input} size="small" /> : <Text style={{ fontSize: 20 }}>🪄</Text>}
                    </TouchableOpacity>
                  </View>
                </View>
              </View>

              {(loadingSuggestions || loadingDetails) && (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10 }}>
                  <ActivityIndicator size="small" color={THEME.colors.accent} />
                  <Text style={{ color: THEME.colors.textMuted, fontSize: 11 }}>
                    {loadingDetails ? 'Obteniendo detalles y duración de TMDB...' : 'Buscando en TMDB...'}
                  </Text>
                </View>
              )}

              {showSuggestions && Array.isArray(suggestions) && suggestions.length > 0 && (
                <ScrollView style={styles.suggestionsContainer} nestedScrollEnabled={true} keyboardShouldPersistTaps="handled">
                  <Text style={{ fontSize: 12, color: THEME.colors.textMuted, marginBottom: 5, paddingHorizontal: 10, paddingTop: 10 }}>
                    Sugerencias de TMDB ({formData.media_type === 'series' ? 'Series' : 'Películas'}):
                  </Text>
                  {suggestions.map((item, index) => (
                    <TouchableOpacity key={`${item.mediaType}-${item.tmdbId}-${index}`} style={styles.suggestionItem} onPress={() => selectSuggestion(item)}>
                      {item.coverUrl ? (
                        <Image source={{ uri: item.coverUrl }} style={styles.suggestionCover} />
                      ) : (
                        <View style={[styles.suggestionCover, { backgroundColor: THEME.colors.card }]} />
                      )}
                      <View style={{ flex: 1, justifyContent: 'center' }}>
                        <Text style={styles.suggestionTitle}>
                          {item.title} {item.releaseYear ? `(${item.releaseYear})` : ''}
                        </Text>
                        <Text style={styles.suggestionSub} numberOfLines={2}>
                          {item.mediaType === 'series' ? '📺 Serie' : '🎬 Película'}
                          {item.englishTitle && item.englishTitle.toLowerCase() !== item.title.toLowerCase() ? ` • EN: ${item.englishTitle}` : ''}
                          {item.genres.length > 0 ? ` • ${item.genres.slice(0, 2).join(', ')}` : ''}
                        </Text>
                      </View>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              )}

              {/* INFO DURACIÓN TMDB */}
              {(formData.duration_minutes || formData.total_seasons) && (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: THEME.colors.cardDark, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10, borderWidth: 1, borderColor: THEME.colors.border, marginBottom: 12 }}>
                  <Ionicons name="time-outline" size={16} color={THEME.colors.accent} />
                  <Text style={{ color: THEME.colors.textMuted, fontSize: 12, flex: 1 }}>
                    {formData.media_type === 'series'
                      ? `📺 ${formData.total_seasons || '?'} temp. · ${formData.total_episodes || '?'} ep.${formData.duration_minutes ? ` (~${formatDurationHM(formData.duration_minutes)})` : ''}`
                      : `⏱️ ${formatDurationHM(formData.duration_minutes)}`}
                  </Text>
                </View>
              )}

              {/* TIPO Y ESTADO */}
              <View style={{ flexDirection: 'row', gap: 10, marginBottom: 12 }}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.sectionTitle, { marginTop: 4 }]}>Tipo</Text>
                  <View style={{ gap: 8 }}>
                    {[
                      { key: 'movie', label: '🎬 PELÍCULA' },
                      { key: 'series', label: '📺 SERIE' },
                    ].map((opt) => (
                      <TouchableOpacity
                        key={opt.key}
                        style={[styles.statusOption, formData.media_type === opt.key && styles.statusOptionActive]}
                        onPress={() => handleMediaTypeChange(opt.key as MediaType)}
                      >
                        <Text style={[styles.statusText, formData.media_type === opt.key && styles.statusTextActive]}>{opt.label}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </View>

                <View style={{ flex: 1 }}>
                  <Text style={[styles.sectionTitle, { marginTop: 4 }]}>Estado</Text>
                  <View style={{ gap: 8 }}>
                    {[
                      { key: 'visto', label: 'VISTO' },
                      { key: 'pendiente', label: 'PENDIENTE' },
                    ].map((opt) => (
                      <TouchableOpacity
                        key={opt.key}
                        style={[styles.statusOption, formData.status === opt.key && styles.statusOptionActive]}
                        onPress={() => updateField('status', opt.key)}
                      >
                        <Text style={[styles.statusText, formData.status === opt.key && styles.statusTextActive]}>{opt.label}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </View>
              </View>

              {/* SELECTOR DE POSICIÓN */}
              <View style={{ marginBottom: 20, marginTop: 6, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                <Text style={[styles.sectionTitle, { marginBottom: 0, marginTop: 0, marginRight: 10 }]}>Posición:</Text>
                <TouchableOpacity
                  style={{
                    backgroundColor: THEME.colors.cardDark,
                    borderRadius: 8,
                    borderWidth: 1,
                    borderColor: THEME.colors.border,
                    paddingVertical: 8,
                    paddingHorizontal: 12,
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 8,
                    justifyContent: 'flex-end',
                    flex: 1,
                  }}
                  onPress={() => setPositionSelectorVisible(true)}
                >
                  <Ionicons
                    name={insertMode === 'start' ? 'arrow-up-circle' : insertMode === 'end' ? 'arrow-down-circle' : insertMode === 'keep' ? 'lock-closed' : 'list-circle'}
                    size={20}
                    color={THEME.colors.accent}
                  />
                  <Text style={{ color: THEME.colors.text, fontSize: 13, fontWeight: 'bold', fontFamily: THEME.fonts.body, flex: 1, textAlign: 'right' }} numberOfLines={1}>
                    {insertMode === 'start'
                      ? 'AL PRINCIPIO'
                      : insertMode === 'end'
                      ? 'AL FINAL'
                      : insertMode === 'keep'
                      ? 'MANTENER POSICIÓN'
                      : `DESPUÉS DE: ${items.find((w) => w.id === insertAfterId)?.title.substring(0, 15)}...`}
                  </Text>
                  <Ionicons name="pencil" size={12} color={THEME.colors.textMuted} />
                </TouchableOpacity>
              </View>

              {/* BLOQUE VISTO: TIER + VECES VISTA */}
              {formData.status === 'visto' && (
                <View style={styles.conditionalBlock}>
                  <Text style={styles.label}>Tier:</Text>
                  <Selector options={TIER_ORDER} selected={formData.tier} onSelect={(val: string) => updateField('tier', val)} />

                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                    <Text style={[styles.label, { marginBottom: 0 }]}>Veces vista:</Text>
                    <View
                      style={{
                        backgroundColor: THEME.colors.accentSoft,
                        borderWidth: 1,
                        borderColor: THEME.colors.accent,
                        borderRadius: 12,
                        paddingHorizontal: 10,
                        paddingVertical: 4,
                      }}
                    >
                      <Text style={{ color: THEME.colors.accent, fontSize: 12, fontWeight: 'bold' }}>
                        🍿 {(formData.viewings || []).length} {(formData.viewings || []).length === 1 ? 'vez' : 'veces'}
                      </Text>
                    </View>
                  </View>
                  <View style={styles.sessionsContainer}>
                    {(!formData.viewings || formData.viewings.length === 0) && (
                      <Text style={{ color: THEME.colors.placeholder, fontSize: 12, textAlign: 'center', paddingVertical: 6 }}>
                        Sin visualizaciones añadidas todavía
                      </Text>
                    )}
                    {formData.viewings &&
                      formData.viewings.map((viewing: Viewing, index: number) => {
                        const advYears =
                          viewing.is_advanced && viewing.hours_by_year
                            ? Object.keys(viewing.hours_by_year).sort((a, b) => (parseInt(a, 10) || 0) - (parseInt(b, 10) || 0))
                            : [];
                        const yearDisplay = isUnknownViewing(viewing)
                          ? UNKNOWN_DATE_LABEL
                          : formData.media_type === 'movie' && viewing.date
                          ? formatReleaseDateDisplay(viewing.date)
                          : advYears.length > 1
                          ? `${advYears[0]}–${advYears[advYears.length - 1]}`
                          : advYears[0] || viewing.year || UNKNOWN_DATE_LABEL;
                        const vMins = viewingToMinutes(viewing);
                        const hasHours = vMins > 0;
                        return (
                          <View key={index} style={styles.sessionRow}>
                            <View style={{ flex: 1 }}>
                              <Text style={styles.sessionText}>
                                🍿 {yearDisplay}
                                {hasHours ? ` (${formatDurationHM(vMins)})` : ''}
                              </Text>
                              {(viewing.start_date || viewing.finish_date) && (
                                <Text style={styles.sessionSubText}>
                                  {formatReleaseDateDisplay(viewing.start_date) || '?'} → {formatReleaseDateDisplay(viewing.finish_date) || '?'}
                                </Text>
                              )}
                              {formData.media_type === 'series' && !!viewing.seasons_watched && (
                                <Text style={[styles.sessionSubText, { color: THEME.colors.accent }]}>
                                  📺 {viewing.seasons_watched}
                                </Text>
                              )}
                              {advYears.length > 1 && viewing.hours_by_year && (
                                <Text style={[styles.sessionSubText, { fontSize: 10 }]}>
                                  {advYears.map((y) => `${y}: ${formatDurationHM(hoursToMinutes(viewing.hours_by_year![y]))}`).join(' · ')}
                                </Text>
                              )}
                              {viewing.year_breaks && Object.keys(viewing.year_breaks).length > 0 && (
                                <Text style={[styles.sessionSubText, { fontSize: 10, color: THEME.colors.accent }]}>
                                  📅 Cambio de año:{' '}
                                  {Object.entries(viewing.year_breaks)
                                    .sort(([a], [b]) => (parseInt(a, 10) || 0) - (parseInt(b, 10) || 0))
                                    .map(([toY, mk]) => `S${mk.season} E${mk.episode} → ${toY}`)
                                    .join(' · ')}
                                </Text>
                              )}
                            </View>
                            <View style={{ flexDirection: 'row', gap: 15 }}>
                              <TouchableOpacity onPress={() => editViewing(index)}>
                                <Ionicons name="pencil" size={18} color={THEME.colors.accent} />
                              </TouchableOpacity>
                              <TouchableOpacity onPress={() => removeViewing(index)}>
                                <Ionicons name="trash-outline" size={18} color={THEME.colors.danger} />
                              </TouchableOpacity>
                            </View>
                          </View>
                        );
                      })}
                  </View>

                  <View style={styles.sessionFormContainer}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                      <Text style={[styles.miniHeader, { marginBottom: 0 }]}>
                        {editingViewingIdx !== null ? 'Editar vez vista' : 'Nueva vez vista'}
                      </Text>
                      {formData.media_type === 'movie' ? (
                        formData.duration_minutes > 0 ? (
                          <Text style={{ color: THEME.colors.accent, fontSize: 11, fontWeight: 'bold' }}>
                            ⏱️ +{formatDurationHM(formData.duration_minutes)}
                          </Text>
                        ) : null
                      ) : (
                        <TouchableOpacity
                          onPress={() => {
                            const nextAdv = !viewAdvanced;
                            if (nextAdv) setViewDateUnknown(false);
                            setViewAdvanced(nextAdv);
                            if (nextAdv && viewYear && /^\d{4}$/.test(viewYear.trim()) && advHMByYear[viewYear.trim()] === undefined) {
                              setAdvHMByYear((prev) => ({ ...prev, [viewYear.trim()]: { h: viewHoursH, m: viewHoursM } }));
                            }
                          }}
                          style={{
                            flexDirection: 'row',
                            alignItems: 'center',
                            paddingHorizontal: 10,
                            paddingVertical: 5,
                            borderRadius: 12,
                            borderWidth: 1,
                            borderColor: viewAdvanced ? THEME.colors.accent : THEME.colors.border,
                            backgroundColor: viewAdvanced ? THEME.colors.accentSoft : THEME.colors.cardDark,
                            gap: 5,
                          }}
                        >
                          <Ionicons name="options-outline" size={13} color={viewAdvanced ? THEME.colors.accent : THEME.colors.textMuted} />
                          <Text style={{ color: viewAdvanced ? THEME.colors.accent : THEME.colors.textMuted, fontSize: 11, fontWeight: 'bold' }}>
                            Avanzado
                          </Text>
                        </TouchableOpacity>
                      )}
                    </View>

                    {formData.media_type === 'movie' ? (
                      <>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                          <TouchableOpacity
                            style={[
                              styles.input,
                              {
                                flex: 1,
                                flexDirection: 'row',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                paddingHorizontal: 14,
                                paddingVertical: 11,
                                marginBottom: 0,
                                borderColor: viewDateUnknown ? THEME.colors.accent : THEME.colors.border,
                              },
                            ]}
                            onPress={() => openViewDatePicker('movie')}
                            activeOpacity={0.75}
                          >
                            <Text style={{ color: viewDateUnknown ? THEME.colors.accent : THEME.colors.text, fontSize: 14, fontWeight: '600' }}>
                              {viewDateUnknown ? '❓ Fecha desconocida' : `📅 ${formatReleaseDateDisplay(movieViewDate) || getTodayDateString()}`}
                            </Text>
                            <Ionicons name="calendar-outline" size={18} color={THEME.colors.accent} />
                          </TouchableOpacity>
                          <TouchableOpacity
                            onPress={() => setViewDateUnknown((prev) => !prev)}
                            activeOpacity={0.75}
                            style={{
                              width: 44,
                              height: 44,
                              borderRadius: 10,
                              borderWidth: 1,
                              borderColor: viewDateUnknown ? THEME.colors.accent : THEME.colors.border,
                              backgroundColor: viewDateUnknown ? THEME.colors.accentSoft : THEME.colors.cardDark,
                              alignItems: 'center',
                              justifyContent: 'center',
                            }}
                          >
                            <Ionicons
                              name={viewDateUnknown ? 'help-circle' : 'help-circle-outline'}
                              size={22}
                              color={viewDateUnknown ? THEME.colors.accent : THEME.colors.textMuted}
                            />
                          </TouchableOpacity>
                        </View>
                        <View style={styles.row}>
                          <View style={[styles.halfInput, { flexDirection: 'row', alignItems: 'center', gap: 6 }]}>
                            <TextInput
                              style={[styles.input, { flex: 1, marginBottom: 0 }]}
                              placeholder="Horas (ej. 2)"
                              placeholderTextColor={THEME.colors.placeholder}
                              keyboardType="number-pad"
                              value={viewHoursH}
                              onChangeText={setViewHoursH}
                            />
                            <Text style={{ color: THEME.colors.textMuted, fontSize: 12, fontWeight: 'bold' }}>h</Text>
                          </View>
                          <View style={[styles.halfInput, { flexDirection: 'row', alignItems: 'center', gap: 6 }]}>
                            <TextInput
                              style={[styles.input, { flex: 1, marginBottom: 0 }]}
                              placeholder="Min (ej. 15)"
                              placeholderTextColor={THEME.colors.placeholder}
                              keyboardType="number-pad"
                              value={viewHoursM}
                              onChangeText={setViewHoursM}
                            />
                            <Text style={{ color: THEME.colors.textMuted, fontSize: 12, fontWeight: 'bold' }}>m</Text>
                          </View>
                        </View>
                      </>
                    ) : (
                      <>
                        {!viewAdvanced ? (
                          <View style={{ gap: 8, marginBottom: 8 }}>
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                              <TextInput
                                style={[
                                  styles.input,
                                  {
                                    flex: 1,
                                    marginBottom: 0,
                                    borderColor: viewDateUnknown ? THEME.colors.accent : THEME.colors.border,
                                    color: viewDateUnknown ? THEME.colors.accent : THEME.colors.text,
                                    fontWeight: viewDateUnknown ? 'bold' : 'normal',
                                  },
                                ]}
                                placeholder={`Año (${new Date().getFullYear()})`}
                                placeholderTextColor={THEME.colors.placeholder}
                                keyboardType="numeric"
                                editable={!viewDateUnknown}
                                value={viewDateUnknown ? UNKNOWN_DATE_LABEL : viewYear}
                                onChangeText={setViewYear}
                              />
                              <TouchableOpacity
                                onPress={() => setViewDateUnknown((prev) => !prev)}
                                activeOpacity={0.75}
                                style={{
                                  width: 44,
                                  height: 44,
                                  borderRadius: 10,
                                  borderWidth: 1,
                                  borderColor: viewDateUnknown ? THEME.colors.accent : THEME.colors.border,
                                  backgroundColor: viewDateUnknown ? THEME.colors.accentSoft : THEME.colors.cardDark,
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                }}
                              >
                                <Ionicons
                                  name={viewDateUnknown ? 'help-circle' : 'help-circle-outline'}
                                  size={22}
                                  color={viewDateUnknown ? THEME.colors.accent : THEME.colors.textMuted}
                                />
                              </TouchableOpacity>
                            </View>
                            <View style={styles.row}>
                              <View style={[styles.halfInput, { flexDirection: 'row', alignItems: 'center', gap: 6 }]}>
                                <TextInput
                                  style={[styles.input, { flex: 1, marginBottom: 0 }]}
                                  placeholder="Horas (ej. 12)"
                                  placeholderTextColor={THEME.colors.placeholder}
                                  keyboardType="number-pad"
                                  value={viewHoursH}
                                  onChangeText={setViewHoursH}
                                />
                                <Text style={{ color: THEME.colors.textMuted, fontSize: 12, fontWeight: 'bold' }}>h</Text>
                              </View>
                              <View style={[styles.halfInput, { flexDirection: 'row', alignItems: 'center', gap: 6 }]}>
                                <TextInput
                                  style={[styles.input, { flex: 1, marginBottom: 0 }]}
                                  placeholder="Min (ej. 30)"
                                  placeholderTextColor={THEME.colors.placeholder}
                                  keyboardType="number-pad"
                                  value={viewHoursM}
                                  onChangeText={setViewHoursM}
                                />
                                <Text style={{ color: THEME.colors.textMuted, fontSize: 12, fontWeight: 'bold' }}>m</Text>
                              </View>
                            </View>
                          </View>
                        ) : (
                          <View>
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10 }}>
                              <TouchableOpacity
                                style={[styles.input, { flex: 1, marginBottom: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 10 }]}
                                onPress={() => openViewDatePicker('start')}
                              >
                                <Text style={{ color: viewStart ? THEME.colors.text : THEME.colors.placeholder, fontSize: 12 }} numberOfLines={1}>
                                  {formatReleaseDateDisplay(viewStart) || 'Inicio'}
                                </Text>
                                <Ionicons name="calendar-outline" size={15} color={THEME.colors.accent} />
                              </TouchableOpacity>
                              <TouchableOpacity
                                style={[styles.input, { flex: 1, marginBottom: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 10 }]}
                                onPress={() => openViewDatePicker('end')}
                              >
                                <Text style={{ color: viewEnd ? THEME.colors.text : THEME.colors.placeholder, fontSize: 12 }} numberOfLines={1}>
                                  {formatReleaseDateDisplay(viewEnd) || 'Fin'}
                                </Text>
                                <Ionicons name="calendar-outline" size={15} color={THEME.colors.accent} />
                              </TouchableOpacity>
                              <TouchableOpacity
                                onPress={() => {
                                  setViewDateUnknown(true);
                                  setViewAdvanced(false);
                                }}
                                activeOpacity={0.75}
                                style={{
                                  width: 44,
                                  height: 44,
                                  borderRadius: 10,
                                  borderWidth: 1,
                                  borderColor: THEME.colors.border,
                                  backgroundColor: THEME.colors.cardDark,
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                }}
                              >
                                <Ionicons name="help-circle-outline" size={22} color={THEME.colors.textMuted} />
                              </TouchableOpacity>
                            </View>

                            {advancedYearsRange.length > 0 ? (
                              <View style={{ marginBottom: 4 }}>
                                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                                  {advancedYearsRange.map((yr) => (
                                    <View key={yr} style={{ width: advancedYearsRange.length === 1 ? '100%' : '48%' }}>
                                      <Text style={{ color: THEME.colors.textMuted, fontSize: 10, fontWeight: 'bold', marginBottom: 4 }}>Tiempo {yr}</Text>
                                      <View style={{ flexDirection: 'row', gap: 6, marginBottom: 6 }}>
                                        <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                                          <TextInput
                                            style={[styles.input, { flex: 1, marginBottom: 0, paddingVertical: 8, fontSize: 14 }]}
                                            placeholder="H"
                                            placeholderTextColor={THEME.colors.placeholder}
                                            keyboardType="number-pad"
                                            value={advHMByYear[yr]?.h ?? ''}
                                            onChangeText={(txt) => setAdvHMByYear((prev) => ({ ...prev, [yr]: { h: txt, m: prev[yr]?.m ?? '' } }))}
                                          />
                                          <Text style={{ color: THEME.colors.textMuted, fontSize: 11, fontWeight: 'bold' }}>h</Text>
                                        </View>
                                        <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                                          <TextInput
                                            style={[styles.input, { flex: 1, marginBottom: 0, paddingVertical: 8, fontSize: 14 }]}
                                            placeholder="Min"
                                            placeholderTextColor={THEME.colors.placeholder}
                                            keyboardType="number-pad"
                                            value={advHMByYear[yr]?.m ?? ''}
                                            onChangeText={(txt) => setAdvHMByYear((prev) => ({ ...prev, [yr]: { h: prev[yr]?.h ?? '', m: txt } }))}
                                          />
                                          <Text style={{ color: THEME.colors.textMuted, fontSize: 11, fontWeight: 'bold' }}>m</Text>
                                        </View>
                                      </View>
                                    </View>
                                  ))}
                                </View>
                              </View>
                            ) : (
                              <View style={{ gap: 8, marginBottom: 8 }}>
                                <TextInput
                                  style={[styles.input, { marginBottom: 0 }]}
                                  placeholder={`Año (${new Date().getFullYear()})`}
                                  placeholderTextColor={THEME.colors.placeholder}
                                  keyboardType="numeric"
                                  value={viewYear}
                                  onChangeText={setViewYear}
                                />
                                <View style={styles.row}>
                                  <View style={[styles.halfInput, { flexDirection: 'row', alignItems: 'center', gap: 6 }]}>
                                    <TextInput
                                      style={[styles.input, { flex: 1, marginBottom: 0 }]}
                                      placeholder="Horas"
                                      placeholderTextColor={THEME.colors.placeholder}
                                      keyboardType="number-pad"
                                      value={viewHoursH}
                                      onChangeText={setViewHoursH}
                                    />
                                    <Text style={{ color: THEME.colors.textMuted, fontSize: 12, fontWeight: 'bold' }}>h</Text>
                                  </View>
                                  <View style={[styles.halfInput, { flexDirection: 'row', alignItems: 'center', gap: 6 }]}>
                                    <TextInput
                                      style={[styles.input, { flex: 1, marginBottom: 0 }]}
                                      placeholder="Min"
                                      placeholderTextColor={THEME.colors.placeholder}
                                      keyboardType="number-pad"
                                      value={viewHoursM}
                                      onChangeText={setViewHoursM}
                                    />
                                    <Text style={{ color: THEME.colors.textMuted, fontSize: 12, fontWeight: 'bold' }}>m</Text>
                                  </View>
                                </View>
                              </View>
                            )}
                          </View>
                        )}

                        {/* SELECTOR DE EPISODIOS VISTOS (SOLO SERIES) */}
                        <TouchableOpacity
                          onPress={openEpisodeSelector}
                          activeOpacity={0.75}
                          style={{
                            flexDirection: 'row',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            backgroundColor: THEME.colors.input,
                            borderWidth: 1,
                            borderColor: viewSeasonsWatched ? THEME.colors.accent : THEME.colors.border,
                            borderRadius: 10,
                            paddingHorizontal: 12,
                            paddingVertical: 10,
                            marginBottom: 8,
                          }}
                        >
                          <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1, marginRight: 8 }}>
                            <Ionicons name="list-circle-outline" size={18} color={THEME.colors.accent} style={{ marginRight: 8 }} />
                            <View style={{ flex: 1 }}>
                              <Text style={{ color: viewSeasonsWatched ? THEME.colors.text : THEME.colors.textMuted, fontSize: 13, fontWeight: viewSeasonsWatched ? 'bold' : 'normal' }} numberOfLines={1}>
                                {viewSeasonsWatched ? `📺 ${viewSeasonsWatched}` : 'Seleccionar episodios vistos...'}
                              </Text>
                              {viewAdvanced && advancedYearsRange.length > 1 && Object.keys(viewYearBreaks).length > 0 && (
                                <Text style={{ color: THEME.colors.accent, fontSize: 10, marginTop: 2 }} numberOfLines={1}>
                                  📅{' '}
                                  {Object.entries(viewYearBreaks)
                                    .sort(([a], [b]) => (parseInt(a, 10) || 0) - (parseInt(b, 10) || 0))
                                    .map(([toY, mk]) => `S${mk.season} E${mk.episode} → ${toY}`)
                                    .join(' · ')}
                                </Text>
                              )}
                            </View>
                          </View>
                          <Ionicons name="chevron-forward" size={16} color={THEME.colors.accent} />
                        </TouchableOpacity>
                      </>
                    )}

                    <TouchableOpacity
                      style={[styles.addSessionBtn, editingViewingIdx !== null && { backgroundColor: THEME.colors.accent }]}
                      onPress={handleViewingSubmit}
                    >
                      <Text style={{ color: THEME.colors.input, fontWeight: 'bold' }}>
                        {editingViewingIdx !== null ? 'ACTUALIZAR' : 'AÑADIR'}
                      </Text>
                    </TouchableOpacity>
                  </View>
                </View>
              )}

              {/* BLOQUE PENDIENTE */}
              {formData.status === 'pendiente' && (
                <View style={styles.conditionalBlock}>
                  <MultiSelect
                    label="Categoría"
                    options={formData.media_type === 'movie' ? priorityOptions.filter((o) => o !== 'Viendo') : priorityOptions}
                    selectedValues={formData.play_priority && !(formData.media_type === 'movie' && formData.play_priority === 'Viendo') ? [formData.play_priority] : []}
                    onToggle={(val: string) => updateField('play_priority', val)}
                    onAddOption={(val: string) => addNewOption('priority', val)}
                    onRemoveOption={(val: string) => removeOption('priority', val)}
                    onConfirmRemove={(opt: string, doRemove: () => void) =>
                      showAppDialog(
                        'Eliminar opción',
                        `¿Borrar "${opt}" de la lista y de TODOS los títulos?`,
                        [
                          { text: 'Cancelar', style: 'cancel' },
                          { text: 'Borrar', style: 'destructive', onPress: doRemove },
                        ],
                        { tone: 'danger' }
                      )
                    }
                    nonRemovableOptions={PROTECTED_PRIORITIES}
                  />
                </View>
              )}

              {formData.status === 'pendiente' && renderSummaryAndReviewFields()}

              <MultiSelect
                label="Géneros"
                options={genreOptions}
                selectedValues={formData.genres ? formData.genres.split(', ').filter(Boolean) : []}
                onToggle={(val: string) => toggleSelection('genres', val)}
                onAddOption={(val: string) => addNewOption('genres', val)}
                onRemoveOption={(val: string) => removeOption('genres', val)}
                onConfirmRemove={(opt: string, doRemove: () => void) =>
                  showAppDialog(
                    'Eliminar opción',
                    `¿Borrar "${opt}" de la lista y de TODOS los títulos?`,
                    [
                      { text: 'Cancelar', style: 'cancel' },
                      { text: 'Borrar', style: 'destructive', onPress: doRemove },
                    ],
                    { tone: 'danger' }
                  )
                }
                onAutoAssign={handleAutoAssignGenres}
                loadingAuto={fetchingGenres}
              />

              {renderListsSection()}

              {formData.status !== 'pendiente' && renderSummaryAndReviewFields()}
              {renderCreditsSection()}
              {renderSagaSection()}

              {formData.status === 'pendiente' && (
                <View style={{ marginTop: 14 }}>
                  <Text style={styles.label}>Fecha de estreno:</Text>
                  <TouchableOpacity
                    style={[styles.input, { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14, paddingVertical: 13, marginBottom: 0 }]}
                    onPress={openDatePicker}
                    activeOpacity={0.7}
                  >
                    <Text style={{ color: formData.release_date ? THEME.colors.text : THEME.colors.placeholder, fontSize: 13 }}>
                      {formatReleaseDateDisplay(formData.release_date) || 'Seleccionar fecha (Día / Mes / Año)...'}
                    </Text>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                      {formData.release_date ? (
                        <TouchableOpacity onPress={() => updateField('release_date', '')} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
                          <Ionicons name="close-circle" size={18} color={THEME.colors.textMuted} />
                        </TouchableOpacity>
                      ) : null}
                      <Ionicons name="calendar-outline" size={18} color={THEME.colors.accent} />
                    </View>
                  </TouchableOpacity>
                </View>
              )}

              <View style={{ height: 16 }} />
            </ScrollView>
          </KeyboardAvoidingView>
        </SafeAreaView>
      </Modal>

      {/* 📅 SELECTOR FECHA DE ESTRENO */}
      <Modal visible={datePickerVisible} transparent animationType="fade" onRequestClose={() => setDatePickerVisible(false)}>
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.85)', justifyContent: 'center', alignItems: 'center', padding: 20 }}>
          <View style={{ width: width * 0.9, backgroundColor: THEME.colors.card, borderRadius: 20, padding: 20, borderWidth: 2, borderColor: THEME.colors.accent }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 15, borderBottomWidth: 1, borderBottomColor: THEME.colors.border, paddingBottom: 10 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <Ionicons name="calendar" size={18} color={THEME.colors.accent} style={{ marginRight: 8 }} />
                <Text style={{ fontSize: 13, color: THEME.colors.accent, fontFamily: THEME.fonts.retro, fontWeight: 'normal' }}>FECHA DE ESTRENO</Text>
              </View>
              <Text style={{ fontSize: 12, color: THEME.colors.text, fontFamily: THEME.fonts.retro, fontWeight: 'normal' }}>
                {formatReleaseDateDisplay(`${pickerDay}/${pickerMonth}/${pickerYear}`)}
              </Text>
            </View>

            <View style={{ flexDirection: 'row', gap: 8, height: 160, marginBottom: 20 }}>
              <View style={{ flex: 1, alignItems: 'center' }}>
                <Text style={{ color: THEME.colors.textMuted, fontSize: 9, fontFamily: THEME.fonts.retro, fontWeight: 'normal', marginBottom: 6 }}>DÍA</Text>
                <View style={{ height: 130, width: '100%', backgroundColor: THEME.colors.input, borderRadius: 10, borderWidth: 1, borderColor: THEME.colors.border, overflow: 'hidden', position: 'relative' }}>
                  <View pointerEvents="none" style={{ position: 'absolute', top: 40, left: 0, right: 0, height: 50, backgroundColor: THEME.colors.accentSoft, borderWidth: 1.5, borderColor: THEME.colors.accent, borderRadius: 8, zIndex: 10 }} />
                  <ScrollView
                    ref={dayScrollRef}
                    nestedScrollEnabled
                    showsVerticalScrollIndicator={false}
                    snapToInterval={50}
                    decelerationRate="fast"
                    scrollEventThrottle={16}
                    contentContainerStyle={{ paddingTop: 40, paddingBottom: 40 }}
                    onScroll={(e) => {
                      const idx = Math.max(0, Math.min(daysList.length - 1, Math.round(e.nativeEvent.contentOffset.y / 50)));
                      if (pickerMonth === 'X') {
                        if (pickerDay !== 'X') { setPickerDay('X'); dayScrollRef.current?.scrollTo({ y: 0, animated: true }); }
                        return;
                      }
                      if (daysList[idx] && daysList[idx] !== pickerDay) setPickerDay(daysList[idx]);
                    }}
                    onMomentumScrollEnd={(e) => {
                      const idx = Math.max(0, Math.min(daysList.length - 1, Math.round(e.nativeEvent.contentOffset.y / 50)));
                      if (pickerMonth === 'X') {
                        if (pickerDay !== 'X') { setPickerDay('X'); dayScrollRef.current?.scrollTo({ y: 0, animated: true }); }
                        return;
                      }
                      if (daysList[idx]) setPickerDay(daysList[idx]);
                    }}
                  >
                    {daysList.map((d) => (
                      <View key={d} style={{ height: 50, justifyContent: 'center', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: THEME.colors.border }}>
                        <Text style={{ color: pickerDay === d ? THEME.colors.accent : THEME.colors.placeholder, fontSize: d === 'X' ? 9.5 : 12, fontFamily: THEME.fonts.retro, fontWeight: 'normal' }}>
                          {d === 'X' ? 'Desc.' : d}
                        </Text>
                      </View>
                    ))}
                  </ScrollView>
                </View>
              </View>

              <View style={{ flex: 1.4, alignItems: 'center' }}>
                <Text style={{ color: THEME.colors.textMuted, fontSize: 9, fontFamily: THEME.fonts.retro, fontWeight: 'normal', marginBottom: 6 }}>MES</Text>
                <View style={{ height: 130, width: '100%', backgroundColor: THEME.colors.input, borderRadius: 10, borderWidth: 1, borderColor: THEME.colors.border, overflow: 'hidden', position: 'relative' }}>
                  <View pointerEvents="none" style={{ position: 'absolute', top: 40, left: 0, right: 0, height: 50, backgroundColor: THEME.colors.accentSoft, borderWidth: 1.5, borderColor: THEME.colors.accent, borderRadius: 8, zIndex: 10 }} />
                  <ScrollView
                    ref={monthScrollRef}
                    nestedScrollEnabled
                    showsVerticalScrollIndicator={false}
                    snapToInterval={50}
                    decelerationRate="fast"
                    scrollEventThrottle={16}
                    contentContainerStyle={{ paddingTop: 40, paddingBottom: 40 }}
                    onScroll={(e) => {
                      const idx = Math.max(0, Math.min(monthsList.length - 1, Math.round(e.nativeEvent.contentOffset.y / 50)));
                      if (monthsList[idx] && monthsList[idx].num !== pickerMonth) {
                        const newM = monthsList[idx].num;
                        setPickerMonth(newM);
                        if (newM === 'X' && pickerDay !== 'X') { setPickerDay('X'); dayScrollRef.current?.scrollTo({ y: 0, animated: true }); }
                      }
                    }}
                    onMomentumScrollEnd={(e) => {
                      const idx = Math.max(0, Math.min(monthsList.length - 1, Math.round(e.nativeEvent.contentOffset.y / 50)));
                      if (monthsList[idx]) {
                        const newM = monthsList[idx].num;
                        setPickerMonth(newM);
                        if (newM === 'X' && pickerDay !== 'X') { setPickerDay('X'); dayScrollRef.current?.scrollTo({ y: 0, animated: true }); }
                      }
                    }}
                  >
                    {monthsList.map((m) => (
                      <View key={m.num} style={{ height: 50, justifyContent: 'center', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: THEME.colors.border }}>
                        <Text style={{ color: pickerMonth === m.num ? THEME.colors.accent : THEME.colors.placeholder, fontSize: 11, fontFamily: THEME.fonts.retro, fontWeight: 'normal' }}>{m.label}</Text>
                      </View>
                    ))}
                  </ScrollView>
                </View>
              </View>

              <View style={{ flex: 1.1, alignItems: 'center' }}>
                <Text style={{ color: THEME.colors.textMuted, fontSize: 9, fontFamily: THEME.fonts.retro, fontWeight: 'normal', marginBottom: 6 }}>AÑO</Text>
                <View style={{ height: 130, width: '100%', backgroundColor: THEME.colors.input, borderRadius: 10, borderWidth: 1, borderColor: THEME.colors.border, overflow: 'hidden', position: 'relative' }}>
                  <View pointerEvents="none" style={{ position: 'absolute', top: 40, left: 0, right: 0, height: 50, backgroundColor: THEME.colors.accentSoft, borderWidth: 1.5, borderColor: THEME.colors.accent, borderRadius: 8, zIndex: 10 }} />
                  <ScrollView
                    ref={yearScrollRef}
                    nestedScrollEnabled
                    showsVerticalScrollIndicator={false}
                    snapToInterval={50}
                    decelerationRate="fast"
                    scrollEventThrottle={16}
                    contentContainerStyle={{ paddingTop: 40, paddingBottom: 40 }}
                    onScroll={(e) => {
                      const idx = Math.max(0, Math.min(yearsList.length - 1, Math.round(e.nativeEvent.contentOffset.y / 50)));
                      if (yearsList[idx] && yearsList[idx] !== pickerYear) setPickerYear(yearsList[idx]);
                    }}
                    onMomentumScrollEnd={(e) => {
                      const idx = Math.max(0, Math.min(yearsList.length - 1, Math.round(e.nativeEvent.contentOffset.y / 50)));
                      if (yearsList[idx]) setPickerYear(yearsList[idx]);
                    }}
                  >
                    {yearsList.map((y) => (
                      <View key={y} style={{ height: 50, justifyContent: 'center', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: THEME.colors.border }}>
                        <Text style={{ color: pickerYear === y ? THEME.colors.accent : THEME.colors.placeholder, fontSize: 12, fontFamily: THEME.fonts.retro, fontWeight: 'normal' }}>{y}</Text>
                      </View>
                    ))}
                  </ScrollView>
                </View>
              </View>
            </View>

            <View style={{ flexDirection: 'row', gap: 10, justifyContent: 'space-between' }}>
              <TouchableOpacity onPress={handleClearDatePicker} style={{ flex: 1, backgroundColor: 'rgba(255, 77, 109, 0.15)', paddingVertical: 10, borderRadius: 12, alignItems: 'center', borderWidth: 1, borderColor: THEME.colors.danger }}>
                <Text style={{ color: THEME.colors.danger, fontWeight: 'normal', fontFamily: THEME.fonts.retro, fontSize: 10 }}>BORRAR</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => setDatePickerVisible(false)} style={{ flex: 1, backgroundColor: 'rgba(255, 255, 255, 0.08)', paddingVertical: 10, borderRadius: 12, alignItems: 'center', borderWidth: 1, borderColor: THEME.colors.border }}>
                <Text style={{ color: THEME.colors.textMuted, fontWeight: 'normal', fontFamily: THEME.fonts.retro, fontSize: 10 }}>CANCELAR</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={handleApplyDatePicker} style={{ flex: 1.2, backgroundColor: THEME.colors.accent, paddingVertical: 10, borderRadius: 12, alignItems: 'center' }}>
                <Text style={{ color: THEME.colors.input, fontWeight: 'normal', fontFamily: THEME.fonts.retro, fontSize: 10 }}>ACEPTAR</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* 📅 SELECTOR FECHA VECES VISTA (PELÍCULA / AVANZADO SERIES) */}
      <Modal visible={viewDatePickerVisible} transparent animationType="fade" onRequestClose={() => setViewDatePickerVisible(false)}>
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.85)', justifyContent: 'center', alignItems: 'center', padding: 20 }}>
          <View style={{ width: width * 0.9, backgroundColor: THEME.colors.card, borderRadius: 20, padding: 20, borderWidth: 2, borderColor: THEME.colors.accent }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 15, borderBottomWidth: 1, borderBottomColor: THEME.colors.border, paddingBottom: 10 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <Ionicons name="calendar" size={18} color={THEME.colors.accent} style={{ marginRight: 8 }} />
                <Text style={{ fontSize: 12, color: THEME.colors.accent, fontFamily: THEME.fonts.retro, fontWeight: 'normal' }}>
                  {viewDateTarget === 'movie' ? 'FECHA VISTA' : viewDateTarget === 'start' ? 'FECHA INICIO' : 'FECHA FIN'}
                </Text>
              </View>
              <Text style={{ fontSize: 12, color: THEME.colors.text, fontFamily: THEME.fonts.retro, fontWeight: 'normal' }}>
                {formatReleaseDateDisplay(`${viewPickerDay}/${viewPickerMonth}/${viewPickerYear}`)}
              </Text>
            </View>

            <View style={{ flexDirection: 'row', gap: 8, height: 160, marginBottom: 20 }}>
              <View style={{ flex: 1, alignItems: 'center' }}>
                <Text style={{ color: THEME.colors.textMuted, fontSize: 9, fontFamily: THEME.fonts.retro, fontWeight: 'normal', marginBottom: 6 }}>DÍA</Text>
                <View style={{ height: 130, width: '100%', backgroundColor: THEME.colors.input, borderRadius: 10, borderWidth: 1, borderColor: THEME.colors.border, overflow: 'hidden', position: 'relative' }}>
                  <View pointerEvents="none" style={{ position: 'absolute', top: 40, left: 0, right: 0, height: 50, backgroundColor: THEME.colors.accentSoft, borderWidth: 1.5, borderColor: THEME.colors.accent, borderRadius: 8, zIndex: 10 }} />
                  <ScrollView
                    ref={viewDayScrollRef}
                    nestedScrollEnabled
                    showsVerticalScrollIndicator={false}
                    snapToInterval={50}
                    decelerationRate="fast"
                    scrollEventThrottle={16}
                    contentContainerStyle={{ paddingTop: 40, paddingBottom: 40 }}
                    onScroll={(e) => {
                      const idx = Math.max(0, Math.min(daysList.length - 1, Math.round(e.nativeEvent.contentOffset.y / 50)));
                      if (viewPickerMonth === 'X') {
                        if (viewPickerDay !== 'X') {
                          setViewPickerDay('X');
                          viewDayScrollRef.current?.scrollTo({ y: 0, animated: true });
                        }
                        return;
                      }
                      if (daysList[idx] && daysList[idx] !== viewPickerDay) setViewPickerDay(daysList[idx]);
                    }}
                    onMomentumScrollEnd={(e) => {
                      const idx = Math.max(0, Math.min(daysList.length - 1, Math.round(e.nativeEvent.contentOffset.y / 50)));
                      if (viewPickerMonth === 'X') {
                        if (viewPickerDay !== 'X') {
                          setViewPickerDay('X');
                          viewDayScrollRef.current?.scrollTo({ y: 0, animated: true });
                        }
                        return;
                      }
                      if (daysList[idx]) setViewPickerDay(daysList[idx]);
                    }}
                  >
                    {daysList.map((d) => (
                      <View key={d} style={{ height: 50, justifyContent: 'center', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: THEME.colors.border }}>
                        <Text style={{ color: viewPickerDay === d ? THEME.colors.accent : THEME.colors.placeholder, fontSize: d === 'X' ? 9.5 : 12, fontFamily: THEME.fonts.retro, fontWeight: 'normal' }}>
                          {d === 'X' ? 'Desc.' : d}
                        </Text>
                      </View>
                    ))}
                  </ScrollView>
                </View>
              </View>

              <View style={{ flex: 1.4, alignItems: 'center' }}>
                <Text style={{ color: THEME.colors.textMuted, fontSize: 9, fontFamily: THEME.fonts.retro, fontWeight: 'normal', marginBottom: 6 }}>MES</Text>
                <View style={{ height: 130, width: '100%', backgroundColor: THEME.colors.input, borderRadius: 10, borderWidth: 1, borderColor: THEME.colors.border, overflow: 'hidden', position: 'relative' }}>
                  <View pointerEvents="none" style={{ position: 'absolute', top: 40, left: 0, right: 0, height: 50, backgroundColor: THEME.colors.accentSoft, borderWidth: 1.5, borderColor: THEME.colors.accent, borderRadius: 8, zIndex: 10 }} />
                  <ScrollView
                    ref={viewMonthScrollRef}
                    nestedScrollEnabled
                    showsVerticalScrollIndicator={false}
                    snapToInterval={50}
                    decelerationRate="fast"
                    scrollEventThrottle={16}
                    contentContainerStyle={{ paddingTop: 40, paddingBottom: 40 }}
                    onScroll={(e) => {
                      const idx = Math.max(0, Math.min(monthsList.length - 1, Math.round(e.nativeEvent.contentOffset.y / 50)));
                      if (monthsList[idx] && monthsList[idx].num !== viewPickerMonth) {
                        const newM = monthsList[idx].num;
                        setViewPickerMonth(newM);
                        if (newM === 'X' && viewPickerDay !== 'X') {
                          setViewPickerDay('X');
                          viewDayScrollRef.current?.scrollTo({ y: 0, animated: true });
                        }
                      }
                    }}
                    onMomentumScrollEnd={(e) => {
                      const idx = Math.max(0, Math.min(monthsList.length - 1, Math.round(e.nativeEvent.contentOffset.y / 50)));
                      if (monthsList[idx]) {
                        const newM = monthsList[idx].num;
                        setViewPickerMonth(newM);
                        if (newM === 'X' && viewPickerDay !== 'X') {
                          setViewPickerDay('X');
                          viewDayScrollRef.current?.scrollTo({ y: 0, animated: true });
                        }
                      }
                    }}
                  >
                    {monthsList.map((m) => (
                      <View key={m.num} style={{ height: 50, justifyContent: 'center', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: THEME.colors.border }}>
                        <Text style={{ color: viewPickerMonth === m.num ? THEME.colors.accent : THEME.colors.placeholder, fontSize: 10, fontFamily: THEME.fonts.retro, fontWeight: 'normal' }}>{m.label}</Text>
                      </View>
                    ))}
                  </ScrollView>
                </View>
              </View>

              <View style={{ flex: 1.2, alignItems: 'center' }}>
                <Text style={{ color: THEME.colors.textMuted, fontSize: 9, fontFamily: THEME.fonts.retro, fontWeight: 'normal', marginBottom: 6 }}>AÑO</Text>
                <View style={{ height: 130, width: '100%', backgroundColor: THEME.colors.input, borderRadius: 10, borderWidth: 1, borderColor: THEME.colors.border, overflow: 'hidden', position: 'relative' }}>
                  <View pointerEvents="none" style={{ position: 'absolute', top: 40, left: 0, right: 0, height: 50, backgroundColor: THEME.colors.accentSoft, borderWidth: 1.5, borderColor: THEME.colors.accent, borderRadius: 8, zIndex: 10 }} />
                  <ScrollView
                    ref={viewYearScrollRef}
                    nestedScrollEnabled
                    showsVerticalScrollIndicator={false}
                    snapToInterval={50}
                    decelerationRate="fast"
                    scrollEventThrottle={16}
                    contentContainerStyle={{ paddingTop: 40, paddingBottom: 40 }}
                    onScroll={(e) => {
                      const idx = Math.max(0, Math.min(viewYearsList.length - 1, Math.round(e.nativeEvent.contentOffset.y / 50)));
                      if (viewYearsList[idx] && viewYearsList[idx] !== viewPickerYear) setViewPickerYear(viewYearsList[idx]);
                    }}
                    onMomentumScrollEnd={(e) => {
                      const idx = Math.max(0, Math.min(viewYearsList.length - 1, Math.round(e.nativeEvent.contentOffset.y / 50)));
                      if (viewYearsList[idx]) setViewPickerYear(viewYearsList[idx]);
                    }}
                  >
                    {viewYearsList.map((y) => (
                      <View key={y} style={{ height: 50, justifyContent: 'center', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: THEME.colors.border }}>
                        <Text style={{ color: viewPickerYear === y ? THEME.colors.accent : THEME.colors.placeholder, fontSize: 11, fontFamily: THEME.fonts.retro, fontWeight: 'normal' }}>{y}</Text>
                      </View>
                    ))}
                  </ScrollView>
                </View>
              </View>
            </View>

            <View style={{ flexDirection: 'row', gap: 10, justifyContent: 'space-between' }}>
              <TouchableOpacity onPress={handleClearViewDatePicker} style={{ flex: 1, backgroundColor: 'rgba(255, 77, 109, 0.15)', paddingVertical: 10, borderRadius: 12, alignItems: 'center', borderWidth: 1, borderColor: THEME.colors.danger }}>
                <Text style={{ color: THEME.colors.danger, fontWeight: 'normal', fontFamily: THEME.fonts.retro, fontSize: 10 }}>
                  {viewDateTarget === 'movie' ? 'HOY' : 'BORRAR'}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => setViewDatePickerVisible(false)} style={{ flex: 1, backgroundColor: 'rgba(255, 255, 255, 0.08)', paddingVertical: 10, borderRadius: 12, alignItems: 'center', borderWidth: 1, borderColor: THEME.colors.border }}>
                <Text style={{ color: THEME.colors.textMuted, fontWeight: 'normal', fontFamily: THEME.fonts.retro, fontSize: 10 }}>CANCELAR</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={handleApplyViewDatePicker} style={{ flex: 1.2, backgroundColor: THEME.colors.accent, paddingVertical: 10, borderRadius: 12, alignItems: 'center' }}>
                <Text style={{ color: THEME.colors.input, fontWeight: 'normal', fontFamily: THEME.fonts.retro, fontSize: 10 }}>ACEPTAR</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* 📺 SELECTOR DE EPISODIOS VISTOS (SERIES) */}
      <Modal visible={episodeModalVisible} transparent animationType="slide" onRequestClose={() => setEpisodeModalVisible(false)}>
        <View style={{ flex: 1, backgroundColor: 'rgba(20, 6, 12, 0.96)', paddingTop: 50 }}>
          <View style={{ paddingHorizontal: 20, paddingBottom: 14, borderBottomWidth: 1, borderColor: THEME.colors.border }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <View style={{ flex: 1, marginRight: 10 }}>
                <Text style={{ color: THEME.colors.text, fontSize: 16, fontFamily: THEME.fonts.retro, fontWeight: 'normal' }}>
                  EPISODIOS VISTOS
                </Text>
                <Text style={{ color: THEME.colors.accent, fontSize: 12, fontWeight: 'bold', marginTop: 6 }}>
                  {draftEpisodeStats.totalEpisodes}
                  {effectiveEpisodeStructure?.totalEpisodes ? ` / ${effectiveEpisodeStructure.totalEpisodes}` : ''} ep.
                  {draftActiveMinutes > 0 ? ` · ${formatDurationHM(draftActiveMinutes)}` : ''}
                </Text>
              </View>
              <TouchableOpacity onPress={() => setEpisodeModalVisible(false)} style={{ padding: 6, backgroundColor: THEME.colors.card, borderRadius: 20 }}>
                <Ionicons name="close" size={24} color={THEME.colors.text} />
              </TouchableOpacity>
            </View>

            {seriesStructure && seriesStructure.seasons.length > 0 && (
              <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
                <TouchableOpacity
                  onPress={() => switchEpisodeMode(false)}
                  style={{
                    flex: 1,
                    paddingVertical: 7,
                    borderRadius: 10,
                    alignItems: 'center',
                    borderWidth: 1,
                    borderColor: !episodeCustomMode ? THEME.colors.accent : THEME.colors.border,
                    backgroundColor: !episodeCustomMode ? THEME.colors.accentSoft : THEME.colors.cardDark,
                  }}
                >
                  <Text style={{ color: !episodeCustomMode ? THEME.colors.accent : THEME.colors.textMuted, fontSize: 11, fontWeight: 'bold' }}>
                    📺 TMDB
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => switchEpisodeMode(true)}
                  style={{
                    flex: 1,
                    paddingVertical: 7,
                    borderRadius: 10,
                    alignItems: 'center',
                    borderWidth: 1,
                    borderColor: episodeCustomMode ? THEME.colors.accent : THEME.colors.border,
                    backgroundColor: episodeCustomMode ? THEME.colors.accentSoft : THEME.colors.cardDark,
                  }}
                >
                  <Text style={{ color: episodeCustomMode ? THEME.colors.accent : THEME.colors.textMuted, fontSize: 11, fontWeight: 'bold' }}>
                    ⚙️ Personalizar
                  </Text>
                </TouchableOpacity>
              </View>
            )}
          </View>

          {!loadingSeriesStructure && hasMultiYearBreaksFeature && (
            <View
              style={{
                marginHorizontal: 20,
                marginTop: 10,
                padding: 10,
                backgroundColor: THEME.colors.card,
                borderRadius: 12,
                borderWidth: 1,
                borderColor: THEME.colors.accent,
              }}
            >
              <Text style={{ color: THEME.colors.text, fontSize: 11, fontWeight: 'bold' }}>
                📅 Cambio de año entre episodios
              </Text>
              <Text style={{ color: THEME.colors.textMuted, fontSize: 10, marginTop: 2, marginBottom: 8 }}>
                Pulsa 📅 en el último episodio antes del cambio de año
              </Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {transitionYears.map((toYear, idx) => {
                  const fromYear = advancedYearsRange[idx];
                  const marker = draftYearBreaks[toYear];
                  const isActive = activeBreakYear === toYear;
                  return (
                    <View
                      key={toYear}
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        borderRadius: 10,
                        borderWidth: 1,
                        borderColor: isActive ? THEME.colors.accent : THEME.colors.border,
                        backgroundColor: isActive ? THEME.colors.accentSoft : THEME.colors.cardDark,
                        paddingHorizontal: 9,
                        paddingVertical: 5,
                        gap: 6,
                      }}
                    >
                      <TouchableOpacity onPress={() => setActiveBreakYear(toYear)}>
                        <Text style={{ color: isActive ? THEME.colors.accent : THEME.colors.text, fontSize: 11, fontWeight: 'bold' }}>
                          {fromYear} → {toYear}: {marker ? `S${marker.season} E${marker.episode}` : 'Sin marcar'}
                        </Text>
                      </TouchableOpacity>
                      {marker && (
                        <TouchableOpacity onPress={() => removeYearBreak(toYear)} hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}>
                          <Ionicons name="close-circle" size={14} color={THEME.colors.danger} />
                        </TouchableOpacity>
                      )}
                    </View>
                  );
                })}
              </View>
              {draftPerYearBreakdown && (
                <Text style={{ color: THEME.colors.accent, fontSize: 10, fontWeight: 'bold', marginTop: 7 }}>
                  {advancedYearsRange
                    .map((yr) => {
                      const d = draftPerYearBreakdown[yr] || { episodes: 0, minutes: 0 };
                      return `${yr}: ${d.episodes} ep.${d.minutes > 0 ? ` (${formatDurationHM(d.minutes)})` : ''}`;
                    })
                    .join(' · ')}
                </Text>
              )}
            </View>
          )}

          {loadingSeriesStructure ? (
            <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24 }}>
              <ActivityIndicator size="large" color={THEME.colors.accent} />
              <Text style={{ color: THEME.colors.textMuted, fontSize: 13, marginTop: 12 }}>Cargando temporadas y capítulos de TMDB...</Text>
            </View>
          ) : episodeCustomMode ? (
            <>
              <View
                style={{
                  marginHorizontal: 20,
                  marginTop: 12,
                  padding: 12,
                  backgroundColor: THEME.colors.card,
                  borderRadius: 14,
                  borderWidth: 1,
                  borderColor: THEME.colors.border,
                }}
              >
                <Text style={{ color: THEME.colors.text, fontSize: 12, fontWeight: 'bold', marginBottom: 4 }}>
                  ⏱️ Tiempo total visto (esta sesión)
                </Text>
                <Text style={{ color: THEME.colors.textMuted, fontSize: 11, marginBottom: 8 }}>
                  Pon las horas y minutos totales directamente sin tener que introducir la duración de cada capítulo.
                </Text>
                <View style={{ flexDirection: 'row', gap: 10 }}>
                  <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <TextInput
                      style={[styles.input, { flex: 1, marginBottom: 0, paddingVertical: 8 }]}
                      placeholder="Horas"
                      placeholderTextColor={THEME.colors.placeholder}
                      keyboardType="number-pad"
                      value={draftCustomHoursH}
                      onChangeText={setDraftCustomHoursH}
                    />
                    <Text style={{ color: THEME.colors.textMuted, fontSize: 12, fontWeight: 'bold' }}>h</Text>
                  </View>
                  <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <TextInput
                      style={[styles.input, { flex: 1, marginBottom: 0, paddingVertical: 8 }]}
                      placeholder="Min"
                      placeholderTextColor={THEME.colors.placeholder}
                      keyboardType="number-pad"
                      value={draftCustomHoursM}
                      onChangeText={setDraftCustomHoursM}
                    />
                    <Text style={{ color: THEME.colors.textMuted, fontSize: 12, fontWeight: 'bold' }}>m</Text>
                  </View>
                </View>
              </View>

              <View style={{ flexDirection: 'row', gap: 8, paddingHorizontal: 20, paddingVertical: 12 }}>
                <TouchableOpacity
                  onPress={selectCompleteSeries}
                  style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', backgroundColor: THEME.colors.accentSoft, borderWidth: 1, borderColor: THEME.colors.accent, borderRadius: 12, paddingVertical: 9, gap: 4 }}
                >
                  <Text style={{ color: THEME.colors.accent, fontSize: 11, fontWeight: 'bold' }}>✅ Todo</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={handleAddCustomSeason}
                  style={{ flex: 1.2, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', backgroundColor: THEME.colors.card, borderWidth: 1, borderColor: THEME.colors.border, borderRadius: 12, paddingVertical: 9, gap: 4 }}
                >
                  <Ionicons name="add-circle-outline" size={15} color={THEME.colors.text} />
                  <Text style={{ color: THEME.colors.text, fontSize: 11, fontWeight: 'bold' }}>+ Temporada</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => {
                    setDraftWatchedEpisodes({});
                    setDraftYearBreaks({});
                  }}
                  style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255, 77, 109, 0.14)', borderWidth: 1, borderColor: THEME.colors.danger, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9, gap: 4 }}
                >
                  <Ionicons name="trash-outline" size={14} color={THEME.colors.danger} />
                  <Text style={{ color: THEME.colors.danger, fontSize: 11, fontWeight: 'bold' }}>Limpiar</Text>
                </TouchableOpacity>
              </View>

              <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 24 }}>
                {customSeasons.map((season) => {
                  const sKey = String(season.seasonNumber);
                  const selectedEps = draftWatchedEpisodes[sKey] || [];
                  const totalInSeason = season.episodeCount;
                  const isAllSeason = totalInSeason > 0 && selectedEps.length >= totalInSeason;
                  const isPartialSeason = selectedEps.length > 0 && !isAllSeason;
                  const isExpanded = !!expandedEpisodeSeasons[season.seasonNumber];
                  const seasonBreaks = transitionYears
                    .filter((toY) => draftYearBreaks[toY]?.season === season.seasonNumber)
                    .map((toY) => ({ toYear: toY, mk: draftYearBreaks[toY] }));

                  return (
                    <View
                      key={season.seasonNumber}
                      style={{
                        backgroundColor: THEME.colors.card,
                        borderRadius: 14,
                        marginBottom: 12,
                        borderWidth: 1,
                        borderColor: isAllSeason || isPartialSeason ? THEME.colors.accent : THEME.colors.border,
                        overflow: 'hidden',
                      }}
                    >
                      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 12, backgroundColor: THEME.colors.cardDark, gap: 6 }}>
                        <TouchableOpacity
                          onPress={() => toggleEpisodeSeasonExpand(season.seasonNumber)}
                          style={{ flexDirection: 'row', alignItems: 'center', flex: 1 }}
                        >
                          <Ionicons name={isExpanded ? 'chevron-down' : 'chevron-forward'} size={18} color={THEME.colors.accent} style={{ marginRight: 6 }} />
                          <View style={{ flex: 1 }}>
                            <Text style={{ color: THEME.colors.text, fontSize: 13, fontWeight: 'bold' }} numberOfLines={1}>
                              Temporada {season.seasonNumber}
                            </Text>
                            <Text style={{ color: THEME.colors.textMuted, fontSize: 11, marginTop: 2 }}>
                              {selectedEps.length}/{totalInSeason} ep.
                            </Text>
                            {seasonBreaks.map(({ toYear, mk }) => (
                              <Text key={toYear} style={{ color: THEME.colors.accent, fontSize: 10, fontWeight: 'bold', marginTop: 2 }} numberOfLines={1}>
                                📅 Cambio a {toYear} tras E{String(mk.episode).padStart(2, '0')}
                              </Text>
                            ))}
                          </View>
                        </TouchableOpacity>

                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                          <TouchableOpacity
                            onPress={() => handleUpdateCustomSeasonEpisodes(season.seasonNumber, totalInSeason - 1)}
                            style={{ backgroundColor: THEME.colors.input, width: 26, height: 28, borderRadius: 7, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: THEME.colors.border }}
                          >
                            <Text style={{ color: THEME.colors.text, fontWeight: 'bold', fontSize: 14 }}>-</Text>
                          </TouchableOpacity>
                          <TextInput
                            style={{
                              backgroundColor: THEME.colors.input,
                              color: THEME.colors.text,
                              borderWidth: 1,
                              borderColor: THEME.colors.border,
                              borderRadius: 7,
                              width: 40,
                              height: 28,
                              textAlign: 'center',
                              fontSize: 12,
                              fontWeight: 'bold',
                              paddingVertical: 0,
                            }}
                            keyboardType="number-pad"
                            value={String(totalInSeason)}
                            onChangeText={(txt) => {
                              const parsed = parseInt(txt, 10);
                              if (!isNaN(parsed)) handleUpdateCustomSeasonEpisodes(season.seasonNumber, parsed);
                            }}
                          />
                          <TouchableOpacity
                            onPress={() => handleUpdateCustomSeasonEpisodes(season.seasonNumber, totalInSeason + 1)}
                            style={{ backgroundColor: THEME.colors.input, width: 26, height: 28, borderRadius: 7, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: THEME.colors.border }}
                          >
                            <Text style={{ color: THEME.colors.text, fontWeight: 'bold', fontSize: 14 }}>+</Text>
                          </TouchableOpacity>
                        </View>

                        <TouchableOpacity onPress={() => toggleSeasonAllEpisodes(season.seasonNumber)} style={{ padding: 2 }}>
                          <Ionicons
                            name={isAllSeason ? 'checkbox' : isPartialSeason ? 'remove-circle-outline' : 'square-outline'}
                            size={24}
                            color={isAllSeason || isPartialSeason ? THEME.colors.accent : THEME.colors.placeholder}
                          />
                        </TouchableOpacity>

                        {customSeasons.length > 1 && (
                          <TouchableOpacity onPress={() => handleRemoveCustomSeason(season.seasonNumber)} style={{ padding: 4 }}>
                            <Ionicons name="trash-outline" size={18} color={THEME.colors.danger} />
                          </TouchableOpacity>
                        )}
                      </View>

                      {isExpanded && (
                        <View style={{ paddingHorizontal: 12, paddingVertical: 8 }}>
                          {Array.from({ length: totalInSeason }, (_, idx) => {
                            const epNum = idx + 1;
                            const checked = selectedEps.includes(epNum);
                            const breaksAtEp = hasMultiYearBreaksFeature
                              ? transitionYears.filter(
                                  (toY) =>
                                    draftYearBreaks[toY]?.season === season.seasonNumber &&
                                    draftYearBreaks[toY]?.episode === epNum
                                )
                              : [];
                            const hasBreakAtEp = breaksAtEp.length > 0;
                            return (
                              <View key={epNum}>
                                <View
                                  style={{
                                    flexDirection: 'row',
                                    alignItems: 'center',
                                    paddingVertical: 8,
                                    borderBottomWidth: idx === totalInSeason - 1 && !hasBreakAtEp ? 0 : 1,
                                    borderBottomColor: THEME.colors.border,
                                  }}
                                >
                                  <TouchableOpacity
                                    onPress={() => toggleSingleEpisode(season.seasonNumber, epNum)}
                                    style={{ flexDirection: 'row', alignItems: 'center', flex: 1, marginRight: 8 }}
                                  >
                                    <Ionicons
                                      name={checked ? 'checkbox' : 'square-outline'}
                                      size={20}
                                      color={checked ? THEME.colors.accent : THEME.colors.placeholder}
                                      style={{ marginRight: 10 }}
                                    />
                                    <Text style={{ color: checked ? THEME.colors.text : THEME.colors.textMuted, fontSize: 13 }}>
                                      E{String(epNum).padStart(2, '0')} · Episodio {epNum}
                                    </Text>
                                  </TouchableOpacity>

                                  <TouchableOpacity
                                    onPress={() => selectUpToEpisode(season.seasonNumber, epNum)}
                                    style={{
                                      backgroundColor: THEME.colors.input,
                                      borderRadius: 8,
                                      paddingHorizontal: 8,
                                      paddingVertical: 4,
                                      borderWidth: 1,
                                      borderColor: THEME.colors.border,
                                      flexDirection: 'row',
                                      alignItems: 'center',
                                      gap: 3,
                                    }}
                                  >
                                    <Ionicons name="checkmark-done-outline" size={13} color={THEME.colors.accent} />
                                    <Text style={{ color: THEME.colors.accent, fontSize: 10, fontWeight: 'bold' }}>Hasta aquí</Text>
                                  </TouchableOpacity>

                                  {hasMultiYearBreaksFeature && (
                                    <TouchableOpacity
                                      onPress={() => toggleYearBreakAtEpisode(season.seasonNumber, epNum)}
                                      style={{
                                        marginLeft: 6,
                                        backgroundColor: hasBreakAtEp ? THEME.colors.accentSoft : THEME.colors.input,
                                        borderRadius: 8,
                                        paddingHorizontal: 7,
                                        paddingVertical: 4,
                                        borderWidth: 1,
                                        borderColor: hasBreakAtEp ? THEME.colors.accent : THEME.colors.border,
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                      }}
                                    >
                                      <Ionicons
                                        name="calendar"
                                        size={14}
                                        color={hasBreakAtEp ? THEME.colors.accent : THEME.colors.textMuted}
                                      />
                                    </TouchableOpacity>
                                  )}
                                </View>

                                {breaksAtEp.map((toY) => {
                                  const fromY = advancedYearsRange[advancedYearsRange.indexOf(toY) - 1] || '';
                                  return (
                                    <View key={toY} style={{ flexDirection: 'row', alignItems: 'center', marginVertical: 6 }}>
                                      <View style={{ flex: 1, height: 1, backgroundColor: THEME.colors.accent }} />
                                      <View
                                        style={{
                                          flexDirection: 'row',
                                          alignItems: 'center',
                                          backgroundColor: THEME.colors.accentSoft,
                                          borderColor: THEME.colors.accent,
                                          borderWidth: 1,
                                          borderRadius: 12,
                                          paddingHorizontal: 10,
                                          paddingVertical: 3,
                                          marginHorizontal: 6,
                                          gap: 6,
                                        }}
                                      >
                                        <Text style={{ color: THEME.colors.accent, fontSize: 10, fontWeight: 'bold' }}>
                                          📅 {fromY} → {toY}
                                        </Text>
                                        <TouchableOpacity onPress={() => removeYearBreak(toY)} hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}>
                                          <Ionicons name="close-circle" size={13} color={THEME.colors.danger} />
                                        </TouchableOpacity>
                                      </View>
                                      <View style={{ flex: 1, height: 1, backgroundColor: THEME.colors.accent }} />
                                    </View>
                                  );
                                })}
                              </View>
                            );
                          })}
                        </View>
                      )}
                    </View>
                  );
                })}
              </ScrollView>
            </>
          ) : !seriesStructure || seriesStructure.seasons.length === 0 ? (
            <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', padding: 28 }}>
              <Ionicons name="tv-outline" size={48} color={THEME.colors.placeholder} />
              <Text style={{ color: THEME.colors.text, fontSize: 15, fontWeight: 'bold', marginTop: 14, textAlign: 'center' }}>
                No se encontraron capítulos en TMDB
              </Text>
              <Text style={{ color: THEME.colors.textMuted, fontSize: 12, marginTop: 8, textAlign: 'center', lineHeight: 18 }}>
                Puedes personalizar las temporadas, episodios y tiempo visto manualmente.
              </Text>
              <TouchableOpacity
                onPress={() => switchEpisodeMode(true)}
                style={{ marginTop: 16, backgroundColor: THEME.colors.accentSoft, borderWidth: 1, borderColor: THEME.colors.accent, borderRadius: 12, paddingHorizontal: 18, paddingVertical: 10 }}
              >
                <Text style={{ color: THEME.colors.accent, fontSize: 12, fontWeight: 'bold' }}>⚙️ Configurar manualmente</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <>
              <View style={{ flexDirection: 'row', gap: 10, paddingHorizontal: 20, paddingVertical: 12 }}>
                <TouchableOpacity
                  onPress={selectCompleteSeries}
                  style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', backgroundColor: THEME.colors.accentSoft, borderWidth: 1, borderColor: THEME.colors.accent, borderRadius: 12, paddingVertical: 10, gap: 6 }}
                >
                  <Ionicons name="checkmark-done-circle-outline" size={18} color={THEME.colors.accent} />
                  <Text style={{ color: THEME.colors.accent, fontSize: 12, fontWeight: 'bold' }}>Serie completa</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => {
                    setDraftWatchedEpisodes({});
                    setDraftYearBreaks({});
                  }}
                  style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255, 77, 109, 0.14)', borderWidth: 1, borderColor: THEME.colors.danger, borderRadius: 12, paddingHorizontal: 16, paddingVertical: 10, gap: 6 }}
                >
                  <Ionicons name="trash-outline" size={16} color={THEME.colors.danger} />
                  <Text style={{ color: THEME.colors.danger, fontSize: 12, fontWeight: 'bold' }}>Limpiar</Text>
                </TouchableOpacity>
              </View>

              <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 24 }}>
                {seriesStructure.seasons.map((season) => {
                  const sKey = String(season.seasonNumber);
                  const selectedEps = draftWatchedEpisodes[sKey] || [];
                  const totalInSeason = season.episodes?.length ?? season.episodeCount;
                  const isAllSeason = totalInSeason > 0 && selectedEps.length >= totalInSeason;
                  const isPartialSeason = selectedEps.length > 0 && !isAllSeason;
                  const isExpanded = !!expandedEpisodeSeasons[season.seasonNumber];
                  const epRuntimeMap = new Map((season.episodes || []).map((e) => [e.episodeNumber, e.runtime]));
                  const fallbackEpMin = seriesStructure.fallbackEpisodeRuntime || 45;
                  const seasonSelectedMins = selectedEps.reduce(
                    (acc, epNum) => acc + (epRuntimeMap.get(epNum) ?? fallbackEpMin),
                    0
                  );
                  const seasonBreaks = transitionYears
                    .filter((toY) => draftYearBreaks[toY]?.season === season.seasonNumber)
                    .map((toY) => ({ toYear: toY, mk: draftYearBreaks[toY] }));

                  return (
                    <View
                      key={season.seasonNumber}
                      style={{
                        backgroundColor: THEME.colors.card,
                        borderRadius: 14,
                        marginBottom: 12,
                        borderWidth: 1,
                        borderColor: isAllSeason || isPartialSeason ? THEME.colors.accent : THEME.colors.border,
                        overflow: 'hidden',
                      }}
                    >
                      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 14, backgroundColor: THEME.colors.cardDark }}>
                        <TouchableOpacity
                          onPress={() => toggleEpisodeSeasonExpand(season.seasonNumber)}
                          style={{ flexDirection: 'row', alignItems: 'center', flex: 1, marginRight: 10 }}
                        >
                          <Ionicons name={isExpanded ? 'chevron-down' : 'chevron-forward'} size={18} color={THEME.colors.accent} style={{ marginRight: 8 }} />
                          <View style={{ flex: 1 }}>
                            <Text style={{ color: THEME.colors.text, fontSize: 14, fontWeight: 'bold' }} numberOfLines={1}>
                              {season.name || `Temporada ${season.seasonNumber}`}
                            </Text>
                            <Text style={{ color: THEME.colors.textMuted, fontSize: 11, marginTop: 2 }}>
                              {selectedEps.length}/{totalInSeason} ep.
                              {seasonSelectedMins > 0 ? ` · ${formatDurationHM(seasonSelectedMins)}` : ''}
                            </Text>
                            {seasonBreaks.map(({ toYear, mk }) => (
                              <Text key={toYear} style={{ color: THEME.colors.accent, fontSize: 10, fontWeight: 'bold', marginTop: 2 }} numberOfLines={1}>
                                📅 Cambio a {toYear} tras E{String(mk.episode).padStart(2, '0')}
                              </Text>
                            ))}
                          </View>
                        </TouchableOpacity>

                        <TouchableOpacity onPress={() => toggleSeasonAllEpisodes(season.seasonNumber)} style={{ padding: 4 }}>
                          <Ionicons
                            name={isAllSeason ? 'checkbox' : isPartialSeason ? 'remove-circle-outline' : 'square-outline'}
                            size={24}
                            color={isAllSeason || isPartialSeason ? THEME.colors.accent : THEME.colors.placeholder}
                          />
                        </TouchableOpacity>
                      </View>

                      {isExpanded && (
                        <View style={{ paddingHorizontal: 12, paddingVertical: 8 }}>
                          {loadingSeasonNum === season.seasonNumber ? (
                            <View style={{ paddingVertical: 14, alignItems: 'center', flexDirection: 'row', justifyContent: 'center', gap: 8 }}>
                              <ActivityIndicator size="small" color={THEME.colors.accent} />
                              <Text style={{ color: THEME.colors.textMuted, fontSize: 12 }}>Cargando episodios...</Text>
                            </View>
                          ) : season.episodes && season.episodes.length > 0 ? (
                            season.episodes.map((ep, idx) => {
                              const checked = selectedEps.includes(ep.episodeNumber);
                              const breaksAtEp = hasMultiYearBreaksFeature
                                ? transitionYears.filter(
                                    (toY) =>
                                      draftYearBreaks[toY]?.season === season.seasonNumber &&
                                      draftYearBreaks[toY]?.episode === ep.episodeNumber
                                  )
                                : [];
                              const hasBreakAtEp = breaksAtEp.length > 0;
                              return (
                                <View key={ep.episodeNumber}>
                                  <View
                                    style={{
                                      flexDirection: 'row',
                                      alignItems: 'center',
                                      paddingVertical: 9,
                                      borderBottomWidth: idx === season.episodes!.length - 1 && !hasBreakAtEp ? 0 : 1,
                                      borderBottomColor: THEME.colors.border,
                                    }}
                                  >
                                    <TouchableOpacity
                                      onPress={() => toggleSingleEpisode(season.seasonNumber, ep.episodeNumber)}
                                      style={{ flexDirection: 'row', alignItems: 'center', flex: 1, marginRight: 8 }}
                                    >
                                      <Ionicons
                                        name={checked ? 'checkbox' : 'square-outline'}
                                        size={20}
                                        color={checked ? THEME.colors.accent : THEME.colors.placeholder}
                                        style={{ marginRight: 10 }}
                                      />
                                      <Text style={{ color: checked ? THEME.colors.text : THEME.colors.textMuted, fontSize: 13, flex: 1 }} numberOfLines={1}>
                                        E{String(ep.episodeNumber).padStart(2, '0')} · {ep.name}
                                      </Text>
                                    </TouchableOpacity>

                                    <Text style={{ color: THEME.colors.placeholder, fontSize: 11, marginRight: 8 }}>
                                      {ep.runtime}m
                                    </Text>

                                    <TouchableOpacity
                                      onPress={() => selectUpToEpisode(season.seasonNumber, ep.episodeNumber)}
                                      style={{
                                        backgroundColor: THEME.colors.input,
                                        borderRadius: 8,
                                        paddingHorizontal: 8,
                                        paddingVertical: 4,
                                        borderWidth: 1,
                                        borderColor: THEME.colors.border,
                                        flexDirection: 'row',
                                        alignItems: 'center',
                                        gap: 3,
                                      }}
                                    >
                                      <Ionicons name="checkmark-done-outline" size={13} color={THEME.colors.accent} />
                                      <Text style={{ color: THEME.colors.accent, fontSize: 10, fontWeight: 'bold' }}>Hasta aquí</Text>
                                    </TouchableOpacity>

                                    {hasMultiYearBreaksFeature && (
                                      <TouchableOpacity
                                        onPress={() => toggleYearBreakAtEpisode(season.seasonNumber, ep.episodeNumber)}
                                        style={{
                                          marginLeft: 6,
                                          backgroundColor: hasBreakAtEp ? THEME.colors.accentSoft : THEME.colors.input,
                                          borderRadius: 8,
                                          paddingHorizontal: 7,
                                          paddingVertical: 4,
                                          borderWidth: 1,
                                          borderColor: hasBreakAtEp ? THEME.colors.accent : THEME.colors.border,
                                          alignItems: 'center',
                                          justifyContent: 'center',
                                        }}
                                      >
                                        <Ionicons
                                          name="calendar"
                                          size={14}
                                          color={hasBreakAtEp ? THEME.colors.accent : THEME.colors.textMuted}
                                        />
                                      </TouchableOpacity>
                                    )}
                                  </View>

                                  {breaksAtEp.map((toY) => {
                                    const fromY = advancedYearsRange[advancedYearsRange.indexOf(toY) - 1] || '';
                                    return (
                                      <View key={toY} style={{ flexDirection: 'row', alignItems: 'center', marginVertical: 6 }}>
                                        <View style={{ flex: 1, height: 1, backgroundColor: THEME.colors.accent }} />
                                        <View
                                          style={{
                                            flexDirection: 'row',
                                            alignItems: 'center',
                                            backgroundColor: THEME.colors.accentSoft,
                                            borderColor: THEME.colors.accent,
                                            borderWidth: 1,
                                            borderRadius: 12,
                                            paddingHorizontal: 10,
                                            paddingVertical: 3,
                                            marginHorizontal: 6,
                                            gap: 6,
                                          }}
                                        >
                                          <Text style={{ color: THEME.colors.accent, fontSize: 10, fontWeight: 'bold' }}>
                                            📅 {fromY} → {toY}
                                          </Text>
                                          <TouchableOpacity onPress={() => removeYearBreak(toY)} hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}>
                                            <Ionicons name="close-circle" size={13} color={THEME.colors.danger} />
                                          </TouchableOpacity>
                                        </View>
                                        <View style={{ flex: 1, height: 1, backgroundColor: THEME.colors.accent }} />
                                      </View>
                                    );
                                  })}
                                </View>
                              );
                            })
                          ) : (
                            <Text style={{ color: THEME.colors.placeholder, fontSize: 12, paddingVertical: 10, textAlign: 'center' }}>
                              No hay episodios disponibles para esta temporada.
                            </Text>
                          )}
                        </View>
                      )}
                    </View>
                  );
                })}
              </ScrollView>
            </>
          )}

          <View style={{ flexDirection: 'row', gap: 12, paddingHorizontal: 20, paddingTop: 12, paddingBottom: 24, borderTopWidth: 1, borderColor: THEME.colors.border, backgroundColor: THEME.colors.cardDark }}>
            <TouchableOpacity
              onPress={() => setEpisodeModalVisible(false)}
              style={{ flex: 1, backgroundColor: 'rgba(255,255,255,0.08)', paddingVertical: 13, borderRadius: 14, alignItems: 'center', borderWidth: 1, borderColor: THEME.colors.border }}
            >
              <Text style={{ color: THEME.colors.textMuted, fontFamily: THEME.fonts.retro, fontWeight: 'normal', fontSize: 10 }}>CANCELAR</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={applyEpisodeSelection}
              style={{ flex: 1.5, backgroundColor: THEME.colors.accent, paddingVertical: 13, borderRadius: 14, alignItems: 'center' }}
            >
              <Text style={{ color: THEME.colors.input, fontFamily: THEME.fonts.retro, fontWeight: 'normal', fontSize: 10 }}>
                APLICAR{draftActiveMinutes > 0 ? ` (${formatDurationHM(draftActiveMinutes)})` : ''}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* 👥 MODAL REPARTO COMPLETO */}
      <Modal visible={repartoModalVisible} transparent animationType="slide" onRequestClose={() => setRepartoModalVisible(false)}>
        <View style={{ flex: 1, backgroundColor: 'rgba(20, 6, 12, 0.96)', paddingTop: 50 }}>
          <View style={{ paddingHorizontal: 20, paddingBottom: 14, borderBottomWidth: 1, borderColor: THEME.colors.border }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <View style={{ flex: 1, marginRight: 10 }}>
                <Text style={{ color: THEME.colors.text, fontSize: 16, fontFamily: THEME.fonts.retro, fontWeight: 'normal' }}>
                  REPARTO
                </Text>
                <Text style={{ color: THEME.colors.accent, fontSize: 11, fontWeight: 'bold', marginTop: 4 }}>
                  {(fullTmdbCredits ?? (Array.isArray(formData.credits) ? formData.credits : [])).length} personas
                  {fullTmdbCredits ? ' (TMDB completo)' : ' guardadas'}
                </Text>
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                {!fullTmdbCredits && Array.isArray(formData.credits) && formData.credits.length > 0 && (
                  <TouchableOpacity
                    onPress={confirmClearAllCredits}
                    style={{
                      padding: 6,
                      backgroundColor: 'rgba(255, 77, 109, 0.14)',
                      borderRadius: 20,
                      borderWidth: 1,
                      borderColor: THEME.colors.danger,
                    }}
                  >
                    <Ionicons name="trash-outline" size={20} color={THEME.colors.danger} />
                  </TouchableOpacity>
                )}
                <TouchableOpacity onPress={() => setRepartoModalVisible(false)} style={{ padding: 6, backgroundColor: THEME.colors.card, borderRadius: 20 }}>
                  <Ionicons name="close" size={24} color={THEME.colors.text} />
                </TouchableOpacity>
              </View>
            </View>

            <TextInput
              style={[styles.input, { marginTop: 10, marginBottom: 0, paddingVertical: 8, fontSize: 13 }]}
              placeholder="Filtrar nombre o personaje..."
              placeholderTextColor={THEME.colors.placeholder}
              value={repartoModalSearch}
              onChangeText={setRepartoModalSearch}
            />
          </View>

          <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: 20, paddingVertical: 14, paddingBottom: 28 }}>
            {(() => {
              const baseList: TMDBCreditPerson[] =
                fullTmdbCredits ?? (Array.isArray(formData.credits) ? formData.credits : []);
              const normQ = normalizePersonSearch(repartoModalSearch);
              const filteredList = normQ
                ? baseList.filter(
                    (c) =>
                      normalizePersonSearch(c.name).includes(normQ) ||
                      normalizePersonSearch(c.role || '').includes(normQ)
                  )
                : baseList;

              if (filteredList.length === 0) {
                return (
                  <Text style={{ color: THEME.colors.placeholder, fontSize: 12, textAlign: 'center', paddingVertical: 30 }}>
                    No se encontraron coincidencias.
                  </Text>
                );
              }

              return filteredList.map((person, idx) => {
                const isDir = person.kind === 'director';
                return (
                  <TouchableOpacity
                    key={`${person.name}-${idx}`}
                    onPress={() => handleCreditPersonPress(person, !fullTmdbCredits)}
                    activeOpacity={0.75}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      backgroundColor: THEME.colors.card,
                      borderRadius: 12,
                      padding: 10,
                      marginBottom: 8,
                      borderWidth: 1,
                      borderColor: isDir ? THEME.colors.accent : THEME.colors.border,
                      gap: 12,
                    }}
                  >
                    {renderPersonAvatar(person.profilePath, 44, isDir)}
                    <View style={{ flex: 1 }}>
                      <Text style={{ color: THEME.colors.text, fontSize: 13.5, fontWeight: 'bold' }} numberOfLines={1}>
                        {person.name}
                      </Text>
                      <Text
                        style={{ color: isDir ? THEME.colors.accent : THEME.colors.textMuted, fontSize: 11, marginTop: 2 }}
                        numberOfLines={1}
                      >
                        {person.role || (isDir ? (formData.media_type === 'series' ? 'Creador' : 'Director') : 'Reparto')}
                      </Text>
                    </View>
                    <Ionicons name="search-outline" size={16} color={THEME.colors.textMuted} />
                  </TouchableOpacity>
                );
              });
            })()}
          </ScrollView>

          {!!formData.tmdb_id && !fullTmdbCredits && (
            <View style={{ paddingHorizontal: 20, paddingTop: 10, paddingBottom: 22, borderTopWidth: 1, borderColor: THEME.colors.border, backgroundColor: THEME.colors.cardDark }}>
              <TouchableOpacity
                onPress={handleLoadFullTmdbCredits}
                disabled={loadingFullTmdbCredits}
                style={{
                  backgroundColor: THEME.colors.accentSoft,
                  borderWidth: 1,
                  borderColor: THEME.colors.accent,
                  borderRadius: 12,
                  paddingVertical: 11,
                  alignItems: 'center',
                  flexDirection: 'row',
                  justifyContent: 'center',
                  gap: 8,
                }}
              >
                {loadingFullTmdbCredits ? (
                  <ActivityIndicator size="small" color={THEME.colors.accent} />
                ) : (
                  <Ionicons name="cloud-download-outline" size={16} color={THEME.colors.accent} />
                )}
                <Text style={{ color: THEME.colors.accent, fontSize: 12, fontWeight: 'bold' }}>
                  Cargar reparto completo (TMDB)
                </Text>
              </TouchableOpacity>
            </View>
          )}
        </View>
      </Modal>

      {/* 📚 MODAL SELECTOR DE SAGA */}
      <Modal visible={sagaModalVisible} transparent animationType="slide" onRequestClose={() => setSagaModalVisible(false)}>
        <View style={{ flex: 1, backgroundColor: 'rgba(20, 6, 12, 0.96)', paddingTop: 50 }}>
          <View style={{ paddingHorizontal: 20, paddingBottom: 14, borderBottomWidth: 1, borderColor: THEME.colors.border }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <View style={{ flex: 1, marginRight: 10 }}>
                <Text style={{ color: THEME.colors.text, fontSize: 15, fontFamily: THEME.fonts.retro, fontWeight: 'normal' }}>
                  SELECCIONAR SAGA
                </Text>
                <Text style={{ color: THEME.colors.accent, fontSize: 11, fontWeight: 'bold', marginTop: 4 }}>
                  {librarySagasIndex.length} {librarySagasIndex.length === 1 ? 'saga guardada' : 'sagas guardadas'}
                </Text>
              </View>
              <TouchableOpacity onPress={() => setSagaModalVisible(false)} style={{ padding: 6, backgroundColor: THEME.colors.card, borderRadius: 20 }}>
                <Ionicons name="close" size={24} color={THEME.colors.text} />
              </TouchableOpacity>
            </View>

            <TextInput
              style={[styles.input, { marginTop: 10, marginBottom: 0, paddingVertical: 8, fontSize: 13 }]}
              placeholder="Buscar o crear saga..."
              placeholderTextColor={THEME.colors.placeholder}
              value={sagaModalSearch}
              onChangeText={setSagaModalSearch}
              autoFocus
              onSubmitEditing={() => {
                const cleanInput = sagaModalSearch.trim();
                if (!cleanInput) return;
                const normInput = normalizePersonSearch(cleanInput);
                const exact = librarySagasIndex.find((s) => s.normName === normInput);
                updateField('saga', exact ? exact.name : cleanInput);
                setSagaModalVisible(false);
              }}
            />
          </View>

          <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: 20, paddingVertical: 14, paddingBottom: 28 }} keyboardShouldPersistTaps="handled">
            {(() => {
              const cleanQ = sagaModalSearch.trim();
              const normQ = normalizePersonSearch(cleanQ);
              const filteredSagas = normQ
                ? librarySagasIndex.filter((s) => s.normName.includes(normQ))
                : librarySagasIndex;
              const hasExactMatch = !!normQ && librarySagasIndex.some((s) => s.normName === normQ);
              const showTmdbHint =
                !!tmdbSuggestedSaga &&
                normalizePersonSearch(tmdbSuggestedSaga) !== normalizePersonSearch(formData.saga || '') &&
                (!normQ || normalizePersonSearch(tmdbSuggestedSaga).includes(normQ));

              return (
                <>
                  {showTmdbHint && (
                    <TouchableOpacity
                      onPress={() => {
                        updateField('saga', tmdbSuggestedSaga!);
                        setSagaModalVisible(false);
                      }}
                      activeOpacity={0.8}
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        backgroundColor: THEME.colors.accentSoft,
                        borderRadius: 12,
                        paddingHorizontal: 12,
                        paddingVertical: 11,
                        marginBottom: 10,
                        borderWidth: 1,
                        borderColor: THEME.colors.accent,
                        gap: 8,
                      }}
                    >
                      <Text style={{ fontSize: 14 }}>✨</Text>
                      <View style={{ flex: 1 }}>
                        <Text style={{ color: THEME.colors.accent, fontSize: 10, fontWeight: 'bold' }}>SUGERENCIA TMDB</Text>
                        <Text style={{ color: THEME.colors.text, fontSize: 13.5, fontWeight: 'bold', marginTop: 1 }} numberOfLines={1}>
                          {tmdbSuggestedSaga}
                        </Text>
                      </View>
                      <Ionicons name="checkmark-circle-outline" size={20} color={THEME.colors.accent} />
                    </TouchableOpacity>
                  )}

                  {!!cleanQ && !hasExactMatch && (
                    <TouchableOpacity
                      onPress={() => {
                        updateField('saga', cleanQ);
                        setSagaModalVisible(false);
                      }}
                      activeOpacity={0.8}
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        justifyContent: 'center',
                        backgroundColor: THEME.colors.accent,
                        borderRadius: 12,
                        paddingHorizontal: 14,
                        paddingVertical: 11,
                        marginBottom: 12,
                        gap: 6,
                      }}
                    >
                      <Ionicons name="add-circle-outline" size={18} color={THEME.colors.input} />
                      <Text style={{ color: THEME.colors.input, fontSize: 13, fontWeight: 'bold' }} numberOfLines={1}>
                        Crear y asignar "{cleanQ}"
                      </Text>
                    </TouchableOpacity>
                  )}

                  {filteredSagas.length === 0 ? (
                    <Text style={{ color: THEME.colors.placeholder, fontSize: 12, textAlign: 'center', paddingVertical: 24 }}>
                      {librarySagasIndex.length === 0
                        ? 'Aún no has creado ninguna saga. Escribe un nombre arriba para añadir la primera.'
                        : 'No hay sagas que coincidan con tu búsqueda.'}
                    </Text>
                  ) : (
                    filteredSagas.map((s) => {
                      const isSelected = normalizePersonSearch(formData.saga || '') === normalizePersonSearch(s.name);
                      return (
                        <TouchableOpacity
                          key={s.name}
                          onPress={() => {
                            updateField('saga', s.name);
                            setSagaModalVisible(false);
                          }}
                          onLongPress={() =>
                            showAppDialog(
                              'Eliminar saga',
                              `¿Quitar la saga "${s.name}" de TODOS los títulos?`,
                              [
                                { text: 'Cancelar', style: 'cancel' },
                                {
                                  text: 'Borrar',
                                  style: 'destructive',
                                  onPress: () => handleRemoveSagaFromAll(s.name),
                                },
                              ],
                              { tone: 'danger' }
                            )
                          }
                          activeOpacity={0.75}
                          style={{
                            flexDirection: 'row',
                            alignItems: 'center',
                            backgroundColor: isSelected ? THEME.colors.accentSoft : THEME.colors.card,
                            borderRadius: 12,
                            paddingHorizontal: 12,
                            paddingVertical: 11,
                            marginBottom: 8,
                            borderWidth: 1,
                            borderColor: isSelected ? THEME.colors.accent : THEME.colors.border,
                            gap: 10,
                          }}
                        >
                          <Ionicons
                            name={isSelected ? 'checkmark-circle' : 'library-outline'}
                            size={18}
                            color={isSelected ? THEME.colors.accent : THEME.colors.textMuted}
                          />
                          <Text style={{ color: isSelected ? THEME.colors.accent : THEME.colors.text, fontSize: 13.5, fontWeight: '600', flex: 1 }} numberOfLines={1}>
                            {s.name}
                          </Text>
                          <View style={{ backgroundColor: THEME.colors.cardDark, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3, borderWidth: 1, borderColor: THEME.colors.border }}>
                            <Text style={{ color: THEME.colors.textMuted, fontSize: 11, fontWeight: 'bold' }}>{s.count}</Text>
                          </View>
                        </TouchableOpacity>
                      );
                    })
                  )}
                </>
              );
            })()}
          </ScrollView>
        </View>
      </Modal>

      {/* 📂 MODAL SELECTOR DE LISTAS */}
      <Modal visible={listPickerModalVisible} transparent animationType="slide" onRequestClose={() => setListPickerModalVisible(false)}>
        <View style={{ flex: 1, backgroundColor: 'rgba(20, 6, 12, 0.96)', paddingTop: 50 }}>
          {(() => {
            const selectedLists = formData.lists ? formData.lists.split(', ').filter(Boolean) : [];
            const cleanQ = listPickerSearch.trim();
            const normQ = normalizePersonSearch(cleanQ);
            const sortedOptions = [...listOptions].sort((a, b) => {
              const selA = selectedLists.includes(a) ? 1 : 0;
              const selB = selectedLists.includes(b) ? 1 : 0;
              if (selA !== selB) return selB - selA;
              const cntA = listCountsMap.get(a) || 0;
              const cntB = listCountsMap.get(b) || 0;
              if (cntA !== cntB) return cntB - cntA;
              return a < b ? -1 : a > b ? 1 : 0;
            });
            const filteredLists = normQ
              ? sortedOptions.filter((l) => normalizePersonSearch(l).includes(normQ))
              : sortedOptions;
            const exactMatch = normQ ? listOptions.find((l) => normalizePersonSearch(l) === normQ) : undefined;

            return (
              <>
                <View style={{ paddingHorizontal: 20, paddingBottom: 14, borderBottomWidth: 1, borderColor: THEME.colors.border }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                    <View style={{ flex: 1, marginRight: 10 }}>
                      <Text style={{ color: THEME.colors.text, fontSize: 15, fontFamily: THEME.fonts.retro, fontWeight: 'normal' }}>
                        SELECCIONAR LISTAS
                      </Text>
                      <Text style={{ color: THEME.colors.accent, fontSize: 11, fontWeight: 'bold', marginTop: 4 }}>
                        {listOptions.length} {listOptions.length === 1 ? 'lista' : 'listas'} · {selectedLists.length} seleccionada(s)
                      </Text>
                    </View>
                    <TouchableOpacity onPress={() => setListPickerModalVisible(false)} style={{ padding: 6, backgroundColor: THEME.colors.card, borderRadius: 20 }}>
                      <Ionicons name="close" size={24} color={THEME.colors.text} />
                    </TouchableOpacity>
                  </View>

                  <TextInput
                    style={[styles.input, { marginTop: 10, marginBottom: 0, paddingVertical: 8, fontSize: 13 }]}
                    placeholder="Buscar o crear lista..."
                    placeholderTextColor={THEME.colors.placeholder}
                    value={listPickerSearch}
                    onChangeText={setListPickerSearch}
                    onSubmitEditing={() => {
                      if (!cleanQ) return;
                      if (exactMatch) toggleSelection('lists', exactMatch);
                      else addNewOption('lists', cleanQ);
                      setListPickerSearch('');
                    }}
                  />
                </View>

                <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: 20, paddingVertical: 14, paddingBottom: 20 }} keyboardShouldPersistTaps="handled">
                  {!!cleanQ && !exactMatch && (
                    <TouchableOpacity
                      onPress={() => {
                        addNewOption('lists', cleanQ);
                        setListPickerSearch('');
                      }}
                      activeOpacity={0.8}
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        justifyContent: 'center',
                        backgroundColor: THEME.colors.accent,
                        borderRadius: 12,
                        paddingHorizontal: 14,
                        paddingVertical: 11,
                        marginBottom: 12,
                        gap: 6,
                      }}
                    >
                      <Ionicons name="add-circle-outline" size={18} color={THEME.colors.input} />
                      <Text style={{ color: THEME.colors.input, fontSize: 13, fontWeight: 'bold' }} numberOfLines={1}>
                        Crear y añadir "{cleanQ}"
                      </Text>
                    </TouchableOpacity>
                  )}

                  {filteredLists.length === 0 ? (
                    <Text style={{ color: THEME.colors.placeholder, fontSize: 12, textAlign: 'center', paddingVertical: 24 }}>
                      {listOptions.length === 0
                        ? 'Aún no has creado ninguna lista. Escribe un nombre arriba para añadir la primera.'
                        : 'No hay listas que coincidan con tu búsqueda.'}
                    </Text>
                  ) : (
                    filteredLists.map((name) => {
                      const isSelected = selectedLists.includes(name);
                      const count = listCountsMap.get(name) || 0;
                      const confirmDeleteList = () =>
                        showAppDialog(
                          'Eliminar lista',
                          `¿Borrar "${name}" de tus listas y de TODOS los títulos?`,
                          [
                            { text: 'Cancelar', style: 'cancel' },
                            { text: 'Borrar', style: 'destructive', onPress: () => removeOption('lists', name) },
                          ],
                          { tone: 'danger' }
                        );

                      return (
                        <TouchableOpacity
                          key={name}
                          onPress={() => toggleSelection('lists', name)}
                          onLongPress={confirmDeleteList}
                          activeOpacity={0.75}
                          style={{
                            flexDirection: 'row',
                            alignItems: 'center',
                            backgroundColor: isSelected ? THEME.colors.accentSoft : THEME.colors.card,
                            borderRadius: 12,
                            paddingHorizontal: 12,
                            paddingVertical: 11,
                            marginBottom: 8,
                            borderWidth: 1,
                            borderColor: isSelected ? THEME.colors.accent : THEME.colors.border,
                            gap: 10,
                          }}
                        >
                          <Ionicons
                            name={isSelected ? 'checkbox' : 'square-outline'}
                            size={19}
                            color={isSelected ? THEME.colors.accent : THEME.colors.textMuted}
                          />
                          <Text style={{ color: isSelected ? THEME.colors.accent : THEME.colors.text, fontSize: 13.5, fontWeight: '600', flex: 1 }} numberOfLines={1}>
                            {name}
                          </Text>
                          <View style={{ backgroundColor: THEME.colors.cardDark, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3, borderWidth: 1, borderColor: THEME.colors.border }}>
                            <Text style={{ color: THEME.colors.textMuted, fontSize: 11, fontWeight: 'bold' }}>{count}</Text>
                          </View>
                          <TouchableOpacity onPress={confirmDeleteList} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }} style={{ padding: 2 }}>
                            <Ionicons name="trash-outline" size={16} color={THEME.colors.danger} />
                          </TouchableOpacity>
                        </TouchableOpacity>
                      );
                    })
                  )}
                </ScrollView>

                <View style={{ paddingHorizontal: 20, paddingVertical: 14, borderTopWidth: 1, borderColor: THEME.colors.border }}>
                  <TouchableOpacity
                    style={{ backgroundColor: THEME.colors.accent, paddingVertical: 12, borderRadius: 14, alignItems: 'center' }}
                    onPress={() => setListPickerModalVisible(false)}
                  >
                    <Text style={{ color: THEME.colors.input, fontFamily: THEME.fonts.retro, fontWeight: 'normal', fontSize: 11 }}>LISTO</Text>
                  </TouchableOpacity>
                </View>
              </>
            );
          })()}
        </View>
      </Modal>

      {/* 🔍 MODAL BÚSQUEDA */}
      <Modal visible={searchModalVisible} transparent animationType="fade" onRequestClose={() => setSearchModalVisible(false)}>
        <View style={styles.searchModalOverlay}>
          <View style={styles.searchModalContent}>
            <View style={styles.searchHeader}>
              <Text style={styles.searchTitle}>BUSCAR</Text>
              <TouchableOpacity onPress={() => setSearchModalVisible(false)}>
                <Ionicons name="close" size={24} color={THEME.colors.text} />
              </TouchableOpacity>
            </View>

            <View style={styles.searchTypeContainer}>
              {(['name', 'year', 'genre', 'cast', 'saga'] as const).map((type) => (
                <TouchableOpacity key={type} style={[styles.searchTypeBtn, searchType === type && styles.searchTypeBtnActive]} onPress={() => setSearchType(type)}>
                  <Text style={[styles.searchTypeText, searchType === type && styles.searchTypeTextActive]} numberOfLines={1} adjustsFontSizeToFit>
                    {searchLabels[type]}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <View style={styles.searchInputArea}>
              {searchType === 'year' ? (
                <View style={{ alignItems: 'center', width: '100%', paddingVertical: 5 }}>
                  <Text style={{ color: THEME.colors.textMuted, fontSize: 10, fontWeight: 'normal', marginBottom: 8, fontFamily: THEME.fonts.retro, textAlign: 'center' }}>
                    Seleccione un año
                  </Text>
                  <View style={{ height: 150, width: '100%', backgroundColor: THEME.colors.input, borderRadius: 12, borderWidth: 1, borderColor: THEME.colors.border, overflow: 'hidden', position: 'relative' }}>
                    <View
                      pointerEvents="none"
                      style={{
                        position: 'absolute',
                        top: 50,
                        left: 0,
                        right: 0,
                        height: 50,
                        backgroundColor: THEME.colors.accentSoft,
                        borderWidth: 2,
                        borderColor: THEME.colors.accent,
                        borderRadius: 10,
                        zIndex: 10,
                        flexDirection: 'row',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        paddingHorizontal: 15,
                      }}
                    >
                      <Text style={{ color: THEME.colors.accent, fontSize: 12, fontWeight: 'bold' }}>▶</Text>
                      <Text style={{ color: THEME.colors.accent, fontSize: 12, fontWeight: 'bold' }}>◀</Text>
                    </View>

                    <ScrollView
                      style={{ flex: 1 }}
                      nestedScrollEnabled
                      showsVerticalScrollIndicator={false}
                      snapToInterval={50}
                      decelerationRate="fast"
                      scrollEventThrottle={16}
                      contentContainerStyle={{ paddingTop: 50, paddingBottom: 50 }}
                      onScroll={(e) => {
                        const idx = Math.max(0, Math.min(availableYearsList.length - 1, Math.round(e.nativeEvent.contentOffset.y / 50)));
                        if (availableYearsList[idx] && availableYearsList[idx] !== selectedSearchYear) setSelectedSearchYear(availableYearsList[idx]);
                      }}
                      onMomentumScrollEnd={(e) => {
                        const idx = Math.max(0, Math.min(availableYearsList.length - 1, Math.round(e.nativeEvent.contentOffset.y / 50)));
                        if (availableYearsList[idx]) setSelectedSearchYear(availableYearsList[idx]);
                      }}
                    >
                      {availableYearsList.map((y) => (
                        <View key={y} style={{ height: 50, justifyContent: 'center', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: THEME.colors.border }}>
                          <Text style={{ color: selectedSearchYear === y ? THEME.colors.accent : THEME.colors.placeholder, fontSize: 12, fontFamily: THEME.fonts.retro, fontWeight: 'normal' }}>
                            {y}
                          </Text>
                        </View>
                      ))}
                    </ScrollView>
                  </View>

                  <TouchableOpacity
                    style={[styles.applyFilterBtn, { marginTop: 12, width: '100%' }]}
                    onPress={() => {
                      setActiveFilter({ type: 'year', value: selectedSearchYear });
                      setSearchModalVisible(false);
                    }}
                  >
                    <Text style={{ color: THEME.colors.input, fontWeight: 'normal', fontFamily: THEME.fonts.retro, fontSize: 11 }}>APLICAR FILTRO</Text>
                  </TouchableOpacity>
                </View>
              ) : searchType === 'genre' ? (
                <ScrollView style={{ maxHeight: 220 }}>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
                    {genreOptions.map((g) => (
                      <TouchableOpacity key={g} style={[styles.chipBtn, selectedSearchGenres.includes(g) && styles.chipBtnActive]} onPress={() => toggleSearchGenre(g)}>
                        <Text style={[styles.chipText, selectedSearchGenres.includes(g) && styles.chipTextActive]}>{g}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </ScrollView>
              ) : searchType === 'cast' ? (
                <View>
                  <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                    <TextInput
                      style={styles.searchInput}
                      placeholder="Buscar en REPARTO..."
                      placeholderTextColor={THEME.colors.placeholder}
                      value={searchQuery}
                      onChangeText={setSearchQuery}
                      autoFocus
                      onSubmitEditing={applySearch}
                    />
                    <TouchableOpacity style={styles.searchActionBtn} onPress={applySearch}>
                      <Ionicons name="search" size={24} color={THEME.colors.input} />
                    </TouchableOpacity>
                  </View>
                  {libraryPeopleIndex.length === 0 ? (
                    <Text style={{ color: THEME.colors.placeholder, fontSize: 11, textAlign: 'center', marginTop: 12 }}>
                      Aún no hay reparto guardado en tus pelis o series.
                    </Text>
                  ) : (
                    <ScrollView style={{ maxHeight: 190, marginTop: 10 }} keyboardShouldPersistTaps="handled">
                      {(() => {
                        const normQ = normalizePersonSearch(searchQuery);
                        const matches = (normQ
                          ? libraryPeopleIndex.filter((p) => p.normName.includes(normQ))
                          : libraryPeopleIndex
                        ).slice(0, 20);
                        if (matches.length === 0) {
                          return (
                            <Text style={{ color: THEME.colors.placeholder, fontSize: 11, textAlign: 'center', paddingVertical: 10 }}>
                              Sin coincidencias en tu reparto guardado.
                            </Text>
                          );
                        }
                        return matches.map((p, idx) => (
                          <TouchableOpacity
                            key={`${p.name}-${idx}`}
                            onPress={() => {
                              setActiveFilter({ type: 'cast', value: p.name });
                              setSearchModalVisible(false);
                              setSearchQuery('');
                            }}
                            style={{
                              flexDirection: 'row',
                              alignItems: 'center',
                              backgroundColor: THEME.colors.cardDark,
                              borderRadius: 10,
                              paddingHorizontal: 10,
                              paddingVertical: 7,
                              marginBottom: 6,
                              borderWidth: 1,
                              borderColor: THEME.colors.border,
                              gap: 10,
                            }}
                          >
                            {renderPersonAvatar(p.profilePath, 32, p.kind === 'director')}
                            <Text style={{ color: THEME.colors.text, fontSize: 13, fontWeight: '600', flex: 1 }} numberOfLines={1}>
                              {p.name}
                            </Text>
                            <View style={{ backgroundColor: THEME.colors.accentSoft, borderRadius: 8, paddingHorizontal: 7, paddingVertical: 2 }}>
                              <Text style={{ color: THEME.colors.accent, fontSize: 11, fontWeight: 'bold' }}>{p.count}</Text>
                            </View>
                          </TouchableOpacity>
                        ));
                      })()}
                    </ScrollView>
                  )}
                </View>
              ) : searchType === 'saga' ? (
                <View>
                  <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                    <TextInput
                      style={styles.searchInput}
                      placeholder="Buscar SAGA..."
                      placeholderTextColor={THEME.colors.placeholder}
                      value={searchQuery}
                      onChangeText={setSearchQuery}
                      autoFocus
                      onSubmitEditing={applySearch}
                    />
                    <TouchableOpacity style={styles.searchActionBtn} onPress={applySearch}>
                      <Ionicons name="search" size={24} color={THEME.colors.input} />
                    </TouchableOpacity>
                  </View>
                  {librarySagasIndex.length === 0 ? (
                    <Text style={{ color: THEME.colors.placeholder, fontSize: 11, textAlign: 'center', marginTop: 12 }}>
                      Aún no hay sagas guardadas en tus pelis o series.
                    </Text>
                  ) : (
                    <ScrollView style={{ maxHeight: 190, marginTop: 10 }} keyboardShouldPersistTaps="handled">
                      {(() => {
                        const normQ = normalizePersonSearch(searchQuery);
                        const matches = (normQ
                          ? librarySagasIndex.filter((s) => s.normName.includes(normQ))
                          : librarySagasIndex
                        ).slice(0, 30);
                        if (matches.length === 0) {
                          return (
                            <Text style={{ color: THEME.colors.placeholder, fontSize: 11, textAlign: 'center', paddingVertical: 10 }}>
                              Sin coincidencias en tus sagas guardadas.
                            </Text>
                          );
                        }
                        return matches.map((s) => (
                          <TouchableOpacity
                            key={s.name}
                            onPress={() => {
                              setActiveFilter({ type: 'saga', value: s.name });
                              setSearchModalVisible(false);
                              setSearchQuery('');
                            }}
                            style={{
                              flexDirection: 'row',
                              alignItems: 'center',
                              backgroundColor: THEME.colors.cardDark,
                              borderRadius: 10,
                              paddingHorizontal: 10,
                              paddingVertical: 8,
                              marginBottom: 6,
                              borderWidth: 1,
                              borderColor: THEME.colors.border,
                              gap: 10,
                            }}
                          >
                            <Ionicons name="library-outline" size={18} color={THEME.colors.accent} />
                            <Text style={{ color: THEME.colors.text, fontSize: 13, fontWeight: '600', flex: 1 }} numberOfLines={1}>
                              {s.name}
                            </Text>
                            <View style={{ backgroundColor: THEME.colors.accentSoft, borderRadius: 8, paddingHorizontal: 7, paddingVertical: 2 }}>
                              <Text style={{ color: THEME.colors.accent, fontSize: 11, fontWeight: 'bold' }}>{s.count}</Text>
                            </View>
                          </TouchableOpacity>
                        ));
                      })()}
                    </ScrollView>
                  )}
                </View>
              ) : (
                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <TextInput
                    style={styles.searchInput}
                    placeholder="Buscar por NOMBRE..."
                    placeholderTextColor={THEME.colors.placeholder}
                    value={searchQuery}
                    onChangeText={setSearchQuery}
                    autoFocus
                    onSubmitEditing={applySearch}
                  />
                  <TouchableOpacity style={styles.searchActionBtn} onPress={applySearch}>
                    <Ionicons name="search" size={24} color={THEME.colors.input} />
                  </TouchableOpacity>
                </View>
              )}
            </View>

            {searchType === 'genre' && (
              <TouchableOpacity style={styles.applyFilterBtn} onPress={applyMultiGenreSearch}>
                <Text style={{ color: THEME.colors.input, fontWeight: 'bold' }}>APLICAR FILTRO</Text>
              </TouchableOpacity>
            )}

            <TouchableOpacity
              style={{
                marginTop: 20,
                backgroundColor: THEME.colors.cardDark,
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
                paddingVertical: 12,
                paddingHorizontal: 20,
                borderRadius: 25,
                alignSelf: 'center',
                borderWidth: 1,
                borderColor: THEME.colors.border,
                gap: 8,
              }}
              onPress={() => {
                setSearchModalVisible(false);
                setListsModalVisible(true);
              }}
            >
              <Ionicons name="list" size={18} color={THEME.colors.text} />
              <Text style={{ color: THEME.colors.text, fontSize: 13, fontWeight: 'bold' }}>VER MIS LISTAS</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* 📂 MODAL MIS LISTAS */}
      <Modal visible={listsModalVisible} transparent animationType="slide" onRequestClose={() => setListsModalVisible(false)}>
        <View style={{ flex: 1, backgroundColor: THEME.colors.bg }}>
          <View style={{ padding: 20, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: 1, borderColor: THEME.colors.border, paddingTop: 50 }}>
            <Text style={{ color: THEME.colors.text, fontSize: 22, fontFamily: THEME.fonts.retro, fontWeight: 'normal' }}>MIS LISTAS</Text>
            <TouchableOpacity onPress={() => setListsModalVisible(false)}>
              <Ionicons name="close" size={30} color={THEME.colors.text} />
            </TouchableOpacity>
          </View>
          <ScrollView contentContainerStyle={{ padding: 20, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' }}>
            {listOptions.length === 0 && (
              <Text style={{ color: THEME.colors.textMuted, textAlign: 'center', width: '100%', marginTop: 20, fontSize: 16 }}>
                No tienes listas creadas aún.
              </Text>
            )}
            {listOptions.map((list) => {
              const selectedCoverId = listCovers[list];
              let previewItem = selectedCoverId ? items.find((w) => w.id === selectedCoverId) : null;
              if (!previewItem || !previewItem.cover_url) {
                previewItem = items.find((w) => w.lists && w.lists.includes(list) && w.cover_url);
              }
              const count = items.filter((w) => w.lists && w.lists.includes(list)).length;

              return (
                <TouchableOpacity
                  key={list}
                  style={{
                    width: '48%',
                    aspectRatio: 0.75,
                    marginBottom: 20,
                    borderRadius: 16,
                    overflow: 'hidden',
                    backgroundColor: THEME.colors.cardDark,
                    elevation: 5,
                    shadowColor: '#000',
                    shadowOffset: { width: 0, height: 4 },
                    shadowOpacity: 0.3,
                    shadowRadius: 5,
                  }}
                  onPress={() => {
                    setActiveFilter({ type: 'list', value: list });
                    setListsModalVisible(false);
                  }}
                >
                  <View style={{ flex: 1, backgroundColor: '#000' }}>
                    {previewItem && previewItem.cover_url ? (
                      <Image source={{ uri: previewItem.cover_url }} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
                    ) : (
                      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
                        <Ionicons name="images-outline" size={40} color={THEME.colors.placeholder} />
                      </View>
                    )}
                  </View>
                  <View style={{ position: 'absolute', bottom: 0, left: 0, right: 0, height: '100%', justifyContent: 'flex-end', padding: 12 }}>
                    <View style={{ position: 'absolute', bottom: 0, left: 0, right: 0, height: 80, backgroundColor: 'rgba(0,0,0,0.72)' }} />
                    <Text style={{ color: '#fff', fontWeight: '900', fontSize: 16 }} numberOfLines={2}>{list}</Text>
                    <Text style={{ color: THEME.colors.accent, fontSize: 12, fontWeight: 'bold', marginTop: 2 }}>{count} títulos</Text>
                  </View>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>
      </Modal>

      {/* 🖼️ PREVIEW EXPORTAR TIER LIST */}
      <Modal visible={previewVisible} animationType="slide" transparent={true} onRequestClose={() => setPreviewVisible(false)}>
        <View style={{ flex: 1, backgroundColor: 'rgba(26, 8, 14, 0.96)', justifyContent: 'center', alignItems: 'center', padding: 20 }}>
          <View style={{ padding: 10, borderWidth: 2, borderColor: THEME.colors.accent, borderRadius: 12, marginBottom: 30, backgroundColor: '#000' }}>
            {previewUri && <Image source={{ uri: previewUri }} style={{ width: width * 0.85, aspectRatio: previewAspect, maxHeight: 500 }} resizeMode="contain" />}
          </View>
          <View style={{ flexDirection: 'row', justifyContent: 'center', width: '100%', gap: 40 }}>
            <TouchableOpacity onPress={() => setPreviewVisible(false)} style={{ padding: 10 }}>
              <Image source={closeIconImg} style={{ width: 70, height: 70, resizeMode: 'contain' }} />
            </TouchableOpacity>
            <TouchableOpacity onPress={saveImageToGallery} style={{ padding: 10 }}>
              <Image source={saveIconImg} style={{ width: 70, height: 70, resizeMode: 'contain' }} />
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* 📋 CHANGELOG */}
      <Modal visible={changelogModalVisible} transparent animationType="fade" onRequestClose={() => setChangelogModalVisible(false)}>
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.85)', justifyContent: 'center', alignItems: 'center', padding: 20 }}>
          <View style={{ width: width * 0.88, backgroundColor: THEME.colors.card, borderRadius: 20, padding: 22, borderWidth: 2, borderColor: THEME.colors.accent }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 15, borderBottomWidth: 1, borderBottomColor: THEME.colors.border, paddingBottom: 10 }}>
              <Text style={{ fontSize: 13, color: THEME.colors.accent, fontFamily: THEME.fonts.retro, fontWeight: 'normal' }}>
                📋 CHANGELOG v1.0.4
              </Text>
              <TouchableOpacity onPress={() => setChangelogModalVisible(false)} style={{ padding: 4 }}>
                <Ionicons name="close-circle" size={22} color={THEME.colors.textMuted} />
              </TouchableOpacity>
            </View>
            <ScrollView style={{ maxHeight: 300, marginBottom: 15 }}>
              <Text style={{ color: THEME.colors.text, fontSize: 12, lineHeight: 19, fontFamily: THEME.fonts.body }}>
                • v1.0.4: Optimización profunda de scroll en listas largas (miniaturas ligeras en caché con expo-image, menor consumo de memoria/GPU y autoscroll en reposo sin consumo en segundo plano).{'\n\n'}
                • v1.0.3: Autoscroll fluido a 60/120 FPS con velocidad progresiva al arrastrar películas o series hacia los bordes de la pantalla.{'\n\n'}
                • v1.0.2: Nuevo menú compacto con buscador para las Listas en creación/edición y corrección de bloqueos para que mover, editar, crear y borrar sea instantáneo.{'\n\n'}
                • v1.0.1: Eliminada la categoría "Viendo" en Películas pendientes (se mantiene en Series) y mejoras de rendimiento al navegar por listas largas.{'\n\n'}
                • Lanzamiento inicial de WatchTracker para Películas y Series.{'\n\n'}
                • 4 pestañas principales: Pelis (Tier List), Pend. Pelis, Series (Tier List) y Pend. Series.{'\n\n'}
                • Integración bilingüe con TMDB (búsqueda en castellano e inglés con resultados en castellano, carátulas, géneros, sinopsis y cálculo automático de duración).{'\n\n'}
                • Historial de "Veces vista" con progreso sutil para series, estadísticas separables y exportación de Tier List a imagen.
              </Text>
            </ScrollView>
            <TouchableOpacity style={{ backgroundColor: THEME.colors.accent, paddingVertical: 10, borderRadius: 14, alignItems: 'center' }} onPress={() => setChangelogModalVisible(false)}>
              <Text style={{ color: THEME.colors.input, fontWeight: 'normal', fontFamily: THEME.fonts.retro, fontSize: 11 }}>CERRAR</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* 🔑 CAMBIAR CONTRASEÑA */}
      <Modal visible={changePassModalVisible} transparent animationType="fade" onRequestClose={() => setChangePassModalVisible(false)}>
        <KeyboardAvoidingView style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.85)', justifyContent: 'center', alignItems: 'center', padding: 20 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <View style={{ width: width * 0.88, backgroundColor: THEME.colors.card, borderRadius: 20, padding: 22, borderWidth: 2, borderColor: THEME.colors.accent }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, borderBottomWidth: 1, borderBottomColor: THEME.colors.border, paddingBottom: 10 }}>
              <Text style={{ fontSize: 11, color: THEME.colors.accent, fontFamily: THEME.fonts.retro, fontWeight: 'normal', flex: 1 }}>
                🔑 CAMBIAR CONTRASEÑA
              </Text>
              <TouchableOpacity onPress={() => setChangePassModalVisible(false)} style={{ padding: 4 }}>
                <Ionicons name="close-circle" size={22} color={THEME.colors.textMuted} />
              </TouchableOpacity>
            </View>

            <Text style={{ color: THEME.colors.textMuted, fontSize: 11, fontWeight: 'bold', marginBottom: 6 }}>Contraseña actual</Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: THEME.colors.input, borderRadius: 12, borderWidth: 1, borderColor: THEME.colors.border, paddingHorizontal: 12, marginBottom: 14 }}>
              <Ionicons name="lock-closed-outline" size={18} color={THEME.colors.accent} style={{ marginRight: 10 }} />
              <TextInput
                style={{ flex: 1, color: THEME.colors.text, paddingVertical: 12, fontSize: 14 }}
                placeholder="Contraseña actual"
                placeholderTextColor={THEME.colors.placeholder}
                secureTextEntry={!showChangePass}
                autoCapitalize="none"
                autoCorrect={false}
                value={currentPassInput}
                onChangeText={(t) => { setCurrentPassInput(t); if (changePassError) setChangePassError(null); }}
              />
              <TouchableOpacity onPress={() => setShowChangePass(!showChangePass)} style={{ padding: 4 }}>
                <Ionicons name={showChangePass ? 'eye-off-outline' : 'eye-outline'} size={20} color={THEME.colors.textMuted} />
              </TouchableOpacity>
            </View>

            <Text style={{ color: THEME.colors.textMuted, fontSize: 11, fontWeight: 'bold', marginBottom: 6 }}>Nueva contraseña</Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: THEME.colors.input, borderRadius: 12, borderWidth: 1, borderColor: THEME.colors.border, paddingHorizontal: 12, marginBottom: 16 }}>
              <Ionicons name="key-outline" size={18} color={THEME.colors.accent} style={{ marginRight: 10 }} />
              <TextInput
                style={{ flex: 1, color: THEME.colors.text, paddingVertical: 12, fontSize: 14 }}
                placeholder="Nueva contraseña (mín. 4)"
                placeholderTextColor={THEME.colors.placeholder}
                secureTextEntry={!showChangePass}
                autoCapitalize="none"
                autoCorrect={false}
                value={newPassInput}
                onChangeText={(t) => { setNewPassInput(t); if (changePassError) setChangePassError(null); }}
              />
            </View>

            {changePassError && (
              <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(255, 77, 109, 0.14)', borderWidth: 1, borderColor: THEME.colors.danger, borderRadius: 10, padding: 10, marginBottom: 16, gap: 8 }}>
                <Ionicons name="alert-circle-outline" size={18} color={THEME.colors.danger} />
                <Text style={{ color: '#ffcdd2', fontSize: 12, flex: 1 }}>{changePassError}</Text>
              </View>
            )}

            <View style={{ flexDirection: 'row', gap: 10 }}>
              <TouchableOpacity
                onPress={() => setChangePassModalVisible(false)}
                disabled={changePassLoading}
                style={{ flex: 1, backgroundColor: 'rgba(255, 255, 255, 0.08)', paddingVertical: 12, borderRadius: 12, alignItems: 'center', borderWidth: 1, borderColor: THEME.colors.border }}
              >
                <Text style={{ color: THEME.colors.textMuted, fontFamily: THEME.fonts.retro, fontWeight: 'normal', fontSize: 9.5 }}>CANCELAR</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={handleChangePassword}
                disabled={changePassLoading}
                style={{ flex: 1, backgroundColor: THEME.colors.accent, paddingVertical: 12, borderRadius: 12, alignItems: 'center', justifyContent: 'center' }}
              >
                {changePassLoading ? (
                  <ActivityIndicator size="small" color={THEME.colors.input} />
                ) : (
                  <Text style={{ color: THEME.colors.input, fontFamily: THEME.fonts.retro, fontWeight: 'normal', fontSize: 9.5 }}>GUARDAR</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* 🔔 NOTIFICACIONES */}
      <Modal visible={notificationsModalVisible} transparent animationType="slide" onRequestClose={() => setNotificationsModalVisible(false)}>
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.85)', justifyContent: 'center', alignItems: 'center', padding: 20 }}>
          <View style={{ width: width * 0.9, backgroundColor: THEME.colors.card, borderRadius: 20, padding: 20, borderWidth: 2, borderColor: THEME.colors.accent, maxHeight: '80%' }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 15, borderBottomWidth: 1, borderBottomColor: THEME.colors.border, paddingBottom: 10 }}>
              <Ionicons name="notifications" size={20} color={THEME.colors.accent} style={{ marginRight: 8 }} />
              <Text style={{ fontSize: 13, color: THEME.colors.accent, fontFamily: THEME.fonts.retro, fontWeight: 'normal' }}>
                NOTIFICACIONES ({notifications.length})
              </Text>
            </View>

            {notifications.length > 0 && (
              <View style={{ flexDirection: 'row', justifyContent: 'flex-end', marginBottom: 10 }}>
                <TouchableOpacity onPress={handleClearAllNotifications} style={{ backgroundColor: 'rgba(255, 77, 109, 0.15)', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8, borderWidth: 1, borderColor: THEME.colors.danger }}>
                  <Text style={{ color: THEME.colors.danger, fontSize: 11, fontWeight: 'bold' }}>Borrar todas</Text>
                </TouchableOpacity>
              </View>
            )}

            <ScrollView style={{ width: '100%' }} contentContainerStyle={{ paddingBottom: 10 }} showsVerticalScrollIndicator={false}>
              {notifications.length === 0 ? (
                <View style={{ paddingVertical: 40, alignItems: 'center' }}>
                  <Ionicons name="notifications-off-outline" size={44} color={THEME.colors.placeholder} />
                  <Text style={{ color: THEME.colors.placeholder, textAlign: 'center', marginTop: 12, fontSize: 13 }}>
                    No tienes notificaciones pendientes.
                  </Text>
                </View>
              ) : (
                notifications.map((notif) => (
                  <View key={notif.id} style={{ backgroundColor: THEME.colors.cardDark, borderRadius: 12, padding: 14, marginBottom: 10, borderWidth: 1, borderColor: THEME.colors.border, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                    <View style={{ flex: 1, marginRight: 10 }}>
                      <Text style={{ color: THEME.colors.text, fontWeight: 'bold', fontSize: 13 }}>{notif.title}</Text>
                      <Text style={{ color: THEME.colors.textMuted, fontSize: 12, marginTop: 4, lineHeight: 17 }}>{notif.message}</Text>
                      <Text style={{ color: THEME.colors.placeholder, fontSize: 10, marginTop: 6 }}>{new Date(notif.date).toLocaleDateString()}</Text>
                    </View>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                      {notif.itemId && (
                        <TouchableOpacity
                          onPress={() => {
                            setNotificationsModalVisible(false);
                            setSettingsModalVisible(false);
                            handleLocateItem(notif.itemId!.toString());
                          }}
                          style={{ paddingHorizontal: 10, paddingVertical: 8, backgroundColor: THEME.colors.accentSoft, borderRadius: 8, borderWidth: 1, borderColor: THEME.colors.accent, flexDirection: 'row', alignItems: 'center', gap: 5 }}
                        >
                          <Ionicons name="film-outline" size={14} color={THEME.colors.accent} />
                          <Text style={{ color: THEME.colors.accent, fontSize: 9, fontFamily: THEME.fonts.retro, fontWeight: 'normal' }}>VER</Text>
                        </TouchableOpacity>
                      )}
                      <TouchableOpacity onPress={() => handleDeleteNotification(notif.id)} style={{ padding: 8, backgroundColor: 'rgba(255, 77, 109, 0.12)', borderRadius: 8 }}>
                        <Ionicons name="trash-outline" size={18} color={THEME.colors.danger} />
                      </TouchableOpacity>
                    </View>
                  </View>
                ))
              )}
            </ScrollView>

            <TouchableOpacity style={{ backgroundColor: THEME.colors.accent, paddingVertical: 10, borderRadius: 14, alignItems: 'center', marginTop: 10 }} onPress={() => setNotificationsModalVisible(false)}>
              <Text style={{ color: THEME.colors.input, fontWeight: 'normal', fontFamily: THEME.fonts.retro, fontSize: 11 }}>CERRAR</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* ⚙️ MODAL DE AJUSTES */}
      <Modal visible={settingsModalVisible} transparent animationType="slide" onRequestClose={() => setSettingsModalVisible(false)}>
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.85)', justifyContent: 'center', alignItems: 'center', padding: 20 }}>
          <View style={{ width: width * 0.9, backgroundColor: THEME.colors.card, borderRadius: 20, padding: 22, borderWidth: 2, borderColor: THEME.colors.accent, maxHeight: '85%' }}>
            <TouchableOpacity
              onPress={() => setNotificationsModalVisible(true)}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                backgroundColor: THEME.colors.cardDark,
                borderRadius: 12,
                padding: 14,
                marginBottom: 16,
                borderWidth: 1,
                borderColor: notifications.length > 0 ? THEME.colors.success : THEME.colors.border,
              }}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <Ionicons name="notifications" size={20} color={notifications.length > 0 ? THEME.colors.success : THEME.colors.accent} />
                <Text style={{ color: THEME.colors.text, fontWeight: 'normal', fontSize: 13, marginLeft: 10, fontFamily: THEME.fonts.retro }}>
                  NOTIFICACIONES
                </Text>
              </View>
              {notifications.length > 0 ? (
                <View style={{ backgroundColor: THEME.colors.success, borderRadius: 12, paddingHorizontal: 8, paddingVertical: 2 }}>
                  <Text style={{ color: '#000', fontWeight: 'bold', fontSize: 11 }}>{notifications.length}</Text>
                </View>
              ) : (
                <Text style={{ color: THEME.colors.placeholder, fontSize: 11 }}>0</Text>
              )}
            </TouchableOpacity>

            <View style={{ marginBottom: 15, borderBottomWidth: 1, borderBottomColor: THEME.colors.border, paddingBottom: 10 }}>
              <Text style={{ fontSize: 14, color: THEME.colors.accent, fontFamily: THEME.fonts.retro, fontWeight: 'normal' }}>⚙️ AJUSTES</Text>
            </View>

            <ScrollView style={{ width: '100%' }} contentContainerStyle={{ paddingBottom: 15 }} showsVerticalScrollIndicator={false}>
              {/* 🤖 AUTOMATIZACIONES TMDB */}
              <Text style={{ fontSize: 10, color: THEME.colors.accent, fontFamily: THEME.fonts.retro, fontWeight: 'normal', marginBottom: 12 }}>
                🤖 AUTOMATIZACIONES (TMDB)
              </Text>

              <View style={{ backgroundColor: THEME.colors.cardDark, borderRadius: 12, padding: 14, marginBottom: 12, borderWidth: 1, borderColor: THEME.colors.border }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <View style={{ flex: 1, marginRight: 10 }}>
                    <Text style={{ color: THEME.colors.text, fontWeight: 'bold', fontSize: 13 }}>Género automático</Text>
                    <Text style={{ color: THEME.colors.textMuted, fontSize: 11, marginTop: 2 }}>Asignar géneros al seleccionar una sugerencia de TMDB</Text>
                  </View>
                  <Switch value={autoGenreEnabled} onValueChange={toggleAutoGenre} trackColor={{ false: THEME.colors.border, true: THEME.colors.accent }} thumbColor={autoGenreEnabled ? THEME.colors.input : THEME.colors.textMuted} />
                </View>
              </View>

              <View style={{ backgroundColor: THEME.colors.cardDark, borderRadius: 12, padding: 14, marginBottom: 12, borderWidth: 1, borderColor: THEME.colors.border }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <View style={{ flex: 1, marginRight: 10 }}>
                    <Text style={{ color: THEME.colors.text, fontWeight: 'bold', fontSize: 13 }}>Sinopsis automática</Text>
                    <Text style={{ color: THEME.colors.textMuted, fontSize: 11, marginTop: 2 }}>Rellenar sinopsis en castellano al seleccionar un título</Text>
                  </View>
                  <Switch value={autoSummaryEnabled} onValueChange={toggleAutoSummary} trackColor={{ false: THEME.colors.border, true: THEME.colors.accent }} thumbColor={autoSummaryEnabled ? THEME.colors.input : THEME.colors.textMuted} />
                </View>
              </View>

              <View style={{ backgroundColor: THEME.colors.cardDark, borderRadius: 12, padding: 14, marginBottom: 20, borderWidth: 1, borderColor: THEME.colors.border }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <View style={{ flex: 1, marginRight: 10 }}>
                    <Text style={{ color: THEME.colors.text, fontWeight: 'bold', fontSize: 13 }}>Duración automática</Text>
                    <Text style={{ color: THEME.colors.textMuted, fontSize: 11, marginTop: 2 }}>Calcular y pre-rellenar horas totales desde TMDB</Text>
                  </View>
                  <Switch value={autoDurationEnabled} onValueChange={toggleAutoDuration} trackColor={{ false: THEME.colors.border, true: THEME.colors.accent }} thumbColor={autoDurationEnabled ? THEME.colors.input : THEME.colors.textMuted} />
                </View>
              </View>

              {/* 📝 DESCRIPCIONES EN TARJETAS */}
              <Text style={{ fontSize: 10, color: THEME.colors.accent, fontFamily: THEME.fonts.retro, fontWeight: 'normal', marginBottom: 12 }}>
                📝 DESCRIPCIONES EN TARJETAS
              </Text>

              <View style={{ backgroundColor: THEME.colors.cardDark, borderRadius: 12, padding: 14, marginBottom: 12, borderWidth: 1, borderColor: THEME.colors.border }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <View style={{ flex: 1, marginRight: 10 }}>
                    <Text style={{ color: THEME.colors.text, fontWeight: 'bold', fontSize: 13 }}>En Tier List</Text>
                    <Text style={{ color: THEME.colors.textMuted, fontSize: 11, marginTop: 2 }}>Mostrar comentarios en las tarjetas vistas</Text>
                  </View>
                  <Switch value={showDescTier} onValueChange={toggleShowDescTier} trackColor={{ false: THEME.colors.border, true: THEME.colors.accent }} thumbColor={showDescTier ? THEME.colors.input : THEME.colors.textMuted} />
                </View>
              </View>

              <View style={{ backgroundColor: THEME.colors.cardDark, borderRadius: 12, padding: 14, marginBottom: 20, borderWidth: 1, borderColor: THEME.colors.border }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <View style={{ flex: 1, marginRight: 10 }}>
                    <Text style={{ color: THEME.colors.text, fontWeight: 'bold', fontSize: 13 }}>En Pendientes</Text>
                    <Text style={{ color: THEME.colors.textMuted, fontSize: 11, marginTop: 2 }}>Mostrar sinopsis/notas en las tarjetas pendientes</Text>
                  </View>
                  <Switch value={showDescPendiente} onValueChange={toggleShowDescPendiente} trackColor={{ false: THEME.colors.border, true: THEME.colors.accent }} thumbColor={showDescPendiente ? THEME.colors.input : THEME.colors.textMuted} />
                </View>
              </View>

              {/* 👤 CUENTA */}
              <Text style={{ fontSize: 10, color: THEME.colors.accent, fontFamily: THEME.fonts.retro, fontWeight: 'normal', marginBottom: 12 }}>
                👤 CUENTA
              </Text>

              <View style={{ backgroundColor: THEME.colors.cardDark, borderRadius: 12, padding: 14, marginBottom: 20, borderWidth: 1, borderColor: THEME.colors.border, gap: 12 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <Ionicons name="person-circle" size={28} color={THEME.colors.accent} />
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: THEME.colors.textMuted, fontSize: 11 }}>Usuario activo</Text>
                    <Text style={{ color: THEME.colors.text, fontWeight: 'bold', fontSize: 14 }}>@{currentUser}</Text>
                  </View>
                </View>

                <TouchableOpacity onPress={openChangePassModal} style={{ backgroundColor: THEME.colors.accentSoft, borderWidth: 1, borderColor: THEME.colors.accent, borderRadius: 10, paddingVertical: 10, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 8 }}>
                  <Ionicons name="key-outline" size={16} color={THEME.colors.accent} />
                  <Text style={{ fontFamily: THEME.fonts.retro, fontWeight: 'normal', fontSize: 9.5, color: THEME.colors.accent }}>CAMBIAR CONTRASEÑA</Text>
                </TouchableOpacity>

                <TouchableOpacity onPress={confirmLogout} style={{ backgroundColor: 'rgba(255, 77, 109, 0.14)', borderWidth: 1, borderColor: THEME.colors.danger, borderRadius: 10, paddingVertical: 10, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 8 }}>
                  <Ionicons name="log-out-outline" size={16} color={THEME.colors.danger} />
                  <Text style={{ fontFamily: THEME.fonts.retro, fontWeight: 'normal', fontSize: 10, color: THEME.colors.danger }}>CERRAR SESIÓN</Text>
                </TouchableOpacity>
              </View>

              {/* ℹ️ INFO Y OTA */}
              <Text style={{ fontSize: 10, color: THEME.colors.accent, fontFamily: THEME.fonts.retro, fontWeight: 'normal', marginBottom: 12 }}>
                ℹ️ INFORMACIÓN Y ACTUALIZACIONES
              </Text>

              <View style={{ alignItems: 'center', backgroundColor: THEME.colors.cardDark, padding: 16, borderRadius: 12, borderWidth: 1, borderColor: THEME.colors.border, gap: 10 }}>
                <Text style={{ fontSize: 11, color: THEME.colors.textMuted, fontFamily: THEME.fonts.retro, fontWeight: 'normal' }}>v1.0.4</Text>
                <TouchableOpacity onPress={() => setChangelogModalVisible(true)} style={{ backgroundColor: THEME.colors.accentSoft, paddingHorizontal: 16, paddingVertical: 8, borderRadius: 8, borderWidth: 1, borderColor: THEME.colors.accent }}>
                  <Text style={{ fontSize: 9, color: THEME.colors.accent, fontFamily: THEME.fonts.retro, fontWeight: 'normal' }}>📋 CHANGELOG</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={() => checkOTAUpdates(true)} disabled={isCheckingOTA} style={{ backgroundColor: 'rgba(255, 183, 3, 0.08)', paddingHorizontal: 14, paddingVertical: 8, borderRadius: 8, borderWidth: 1, borderColor: THEME.colors.border }}>
                  <Text style={{ fontSize: 9, color: THEME.colors.textMuted, fontFamily: THEME.fonts.retro, fontWeight: 'normal' }}>
                    {isCheckingOTA ? '⚡ COMPROBANDO...' : '🔄 BUSCAR ACTUALIZACIÓN'}
                  </Text>
                </TouchableOpacity>
                {otaDownloaded && (
                  <TouchableOpacity onPress={() => Updates.reloadAsync()} style={{ marginTop: 6, backgroundColor: THEME.colors.accent, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 12 }}>
                    <Text style={{ fontSize: 9, color: THEME.colors.input, fontWeight: 'normal', fontFamily: THEME.fonts.retro }}>
                      ✨ ¡NUEVA VERSIÓN LISTA! TOCA PARA REINICIAR
                    </Text>
                  </TouchableOpacity>
                )}
              </View>
            </ScrollView>

            <TouchableOpacity style={{ backgroundColor: THEME.colors.accent, paddingVertical: 10, borderRadius: 14, alignItems: 'center', marginTop: 10 }} onPress={() => setSettingsModalVisible(false)}>
              <Text style={{ color: THEME.colors.input, fontWeight: 'normal', fontFamily: THEME.fonts.retro, fontSize: 11 }}>CERRAR</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* 💬 DIÁLOGO TEMÁTICO UNIFICADO (REEMPLAZA ALERTAS NATIVAS BLANCAS) */}
      <Modal visible={appDialog.visible} transparent animationType="fade" onRequestClose={closeAppDialog}>
        <View style={{ flex: 1, backgroundColor: 'rgba(12, 4, 8, 0.84)', justifyContent: 'center', alignItems: 'center', paddingHorizontal: 20 }}>
          <View
            style={{
              width: 320,
              maxWidth: '100%',
              backgroundColor: THEME.colors.card,
              borderRadius: 20,
              padding: 22,
              borderWidth: 2,
              borderColor: appDialog.tone === 'danger' ? THEME.colors.danger : THEME.colors.accent,
              alignItems: 'center',
            }}
          >
            {appDialog.person ? (
              <View style={{ alignItems: 'center', marginBottom: 18, width: '100%' }}>
                <View style={{ position: 'relative' }}>
                  {renderPersonAvatar(appDialog.person.profilePath, 68, !!appDialog.person.isDirector)}
                  {!!appDialog.person.badgeLabel && (
                    <View
                      style={{
                        position: 'absolute',
                        bottom: -2,
                        right: -4,
                        backgroundColor: THEME.colors.accent,
                        borderRadius: 7,
                        paddingHorizontal: 5,
                        paddingVertical: 2,
                      }}
                    >
                      <Text style={{ color: THEME.colors.input, fontSize: 9, fontWeight: 'bold' }}>
                        {appDialog.person.badgeLabel}
                      </Text>
                    </View>
                  )}
                </View>
                <Text style={{ color: THEME.colors.text, fontSize: 15, fontWeight: 'bold', textAlign: 'center', marginTop: 12 }}>
                  {appDialog.person.name}
                </Text>
                {!!appDialog.person.role && (
                  <Text
                    style={{
                      color: appDialog.person.isDirector ? THEME.colors.accent : THEME.colors.textMuted,
                      fontSize: 12,
                      textAlign: 'center',
                      marginTop: 4,
                    }}
                  >
                    {appDialog.person.role}
                  </Text>
                )}
              </View>
            ) : (
              <>
                <Text
                  style={{
                    fontSize: 11.5,
                    color: appDialog.tone === 'danger' ? THEME.colors.danger : THEME.colors.accent,
                    fontWeight: 'normal',
                    marginBottom: appDialog.message ? 12 : 20,
                    fontFamily: THEME.fonts.retro,
                    textAlign: 'center',
                    lineHeight: 18,
                  }}
                >
                  {appDialog.title.toUpperCase()}
                </Text>
                {!!appDialog.message && (
                  <Text style={{ fontSize: 13, color: THEME.colors.text, textAlign: 'center', marginBottom: 22, lineHeight: 19 }}>
                    {appDialog.message}
                  </Text>
                )}
              </>
            )}

            {(() => {
              const isRow = !appDialog.person && appDialog.buttons.length === 2;
              return (
                <View
                  style={{
                    flexDirection: isRow ? 'row' : 'column',
                    gap: isRow ? 12 : 9,
                    width: '100%',
                  }}
                >
                  {appDialog.buttons.map((btn, idx) => {
                    const isDestructive = btn.style === 'destructive';
                    const isPrimary = btn.style === 'primary';
                    const isSoftDanger = isDestructive && !!appDialog.person;
                    const bg = isSoftDanger
                      ? 'rgba(255, 77, 109, 0.16)'
                      : isDestructive
                      ? THEME.colors.danger
                      : isPrimary
                      ? THEME.colors.accent
                      : THEME.colors.cardDark;
                    const borderColor = isDestructive
                      ? THEME.colors.danger
                      : isPrimary
                      ? THEME.colors.accent
                      : THEME.colors.border;
                    const txtColor = isSoftDanger
                      ? THEME.colors.danger
                      : isDestructive
                      ? '#fff'
                      : isPrimary
                      ? THEME.colors.input
                      : THEME.colors.textMuted;

                    return (
                      <TouchableOpacity
                        key={`${btn.text}-${idx}`}
                        activeOpacity={0.8}
                        onPress={() => {
                          closeAppDialog();
                          btn.onPress?.();
                        }}
                        style={{
                          flex: isRow ? 1 : undefined,
                          width: isRow ? undefined : '100%',
                          paddingVertical: 12,
                          paddingHorizontal: 14,
                          borderRadius: 12,
                          borderWidth: 1,
                          borderColor,
                          backgroundColor: bg,
                          flexDirection: 'row',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: 8,
                        }}
                      >
                        {!!btn.icon && <Ionicons name={btn.icon} size={16} color={txtColor} />}
                        <Text
                          style={{
                            color: txtColor,
                            fontWeight: appDialog.person ? 'bold' : 'normal',
                            fontSize: appDialog.person ? 13 : 10,
                            fontFamily: appDialog.person ? undefined : THEME.fonts.retro,
                            textAlign: 'center',
                          }}
                        >
                          {appDialog.person ? btn.text : btn.text.toUpperCase()}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              );
            })()}
          </View>
        </View>
      </Modal>

      {/* 📸 TIER LIST RENDER (OFF-SCREEN, LAZY-MOUNTED ONLY DURING EXPORT) */}
      {isExportingTierList && (
        <View pointerEvents="none" style={{ position: 'absolute', left: width * 2, top: 0, opacity: 1 }}>
          <TierListExport items={tierListItems} mediaType={activeWatchedMedia} viewShotRef={viewShotRef} />
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: THEME.colors.bg, paddingTop: 20 },
  headerContainer: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 20, marginBottom: 10, height: 50 },
  header: { fontSize: 18, color: THEME.colors.text, fontFamily: THEME.fonts.retro, fontWeight: 'normal', lineHeight: 28 },
  sectionHeaderContainer: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, marginTop: 15, marginBottom: 5, backgroundColor: THEME.colors.bg, paddingVertical: 5 },
  sectionHeaderTitle: { fontSize: 16, fontFamily: THEME.fonts.retro, fontWeight: 'normal', textShadowColor: '#000', textShadowOffset: { width: 2, height: 2 }, textShadowRadius: 1 },
  card: { backgroundColor: THEME.colors.card, marginHorizontal: 20, marginBottom: 12, padding: 10, borderRadius: THEME.radius },
  coverImage: { width: 50, height: 70, borderRadius: 8, backgroundColor: '#000' },
  placeholderImage: { width: 50, height: 70, borderRadius: 8, backgroundColor: THEME.colors.cardDark, justifyContent: 'center', alignItems: 'center' },
  cardTitle: { fontWeight: 'bold', fontSize: 15, marginBottom: 2, color: THEME.colors.text, fontFamily: THEME.fonts.body },
  cardSub: { color: THEME.colors.textMuted, fontSize: 11, marginBottom: 3 },
  cardDetail: { fontSize: 11, color: THEME.colors.textMuted, marginTop: 1 },
  cardHighlight: { fontSize: 12, color: THEME.colors.accent, fontWeight: '600', marginTop: 3 },
  reorderHandle: { width: 35, height: 70, justifyContent: 'center', alignItems: 'center', marginRight: 2, backgroundColor: 'transparent' },
  actionsColumn: { justifyContent: 'space-between', paddingLeft: 10, height: 75, alignItems: 'flex-end', paddingVertical: 2 },
  actionBtn: { width: 30, height: 30, borderRadius: 15, justifyContent: 'center', alignItems: 'center', backgroundColor: THEME.colors.textMuted },
  editBtn: { backgroundColor: THEME.colors.accent, marginBottom: 6 },
  deleteBtn: { backgroundColor: '#ffcdd2' },
  selectorContainer: { flexDirection: 'row', flexWrap: 'wrap', marginBottom: 10 },
  selectorBtn: { paddingVertical: 8, paddingHorizontal: 14, backgroundColor: THEME.colors.cardDark, borderRadius: 20, marginRight: 8, marginBottom: 8, borderWidth: 1, borderColor: THEME.colors.border },
  selectorText: { fontSize: 12, fontWeight: '600', color: THEME.colors.textMuted },
  label: { fontSize: 14, fontWeight: 'bold', marginBottom: 8, color: THEME.colors.text },
  chipBtn: { paddingVertical: 6, paddingHorizontal: 12, backgroundColor: THEME.colors.cardDark, borderRadius: 16, marginRight: 8, marginBottom: 8, borderWidth: 1, borderColor: THEME.colors.border },
  chipBtnActive: { backgroundColor: THEME.colors.accent, borderColor: THEME.colors.accent },
  chipText: { fontSize: 13, color: THEME.colors.textMuted },
  chipTextActive: { color: THEME.colors.input, fontWeight: 'bold' },
  addChipContainer: { flexDirection: 'row', alignItems: 'center', backgroundColor: THEME.colors.input, borderRadius: 16, borderWidth: 1, borderColor: THEME.colors.border, paddingHorizontal: 10, height: 32, marginBottom: 8 },
  addChipInput: { fontSize: 13, minWidth: 60, color: THEME.colors.text, paddingVertical: 0 },
  addChipBtn: { marginLeft: 5 },
  newTabBar: { position: 'absolute', bottom: 0, left: 0, right: 0, height: 80, backgroundColor: THEME.colors.input, flexDirection: 'row', justifyContent: 'space-around', alignItems: 'center', borderTopWidth: 1, borderColor: THEME.colors.border, paddingBottom: 15 },
  newTabItem: { alignItems: 'center', justifyContent: 'center', width: 64 },
  newTabText: { fontSize: 9, color: THEME.colors.placeholder, marginTop: 4, fontWeight: '600' },
  newTabTextActive: { color: THEME.colors.accent },
  centerAddBtn: { width: 56, height: 56, borderRadius: 28, backgroundColor: THEME.colors.accent, justifyContent: 'center', alignItems: 'center', marginBottom: 20, borderWidth: 3, borderColor: THEME.colors.input, shadowColor: THEME.colors.accent, shadowOffset: { width: 0, height: 0 }, shadowOpacity: 0.5, shadowRadius: 10, elevation: 8 },
  statsContainer: { flex: 1, padding: 20 },
  yearChip: { paddingHorizontal: 16, paddingVertical: 8, backgroundColor: THEME.colors.cardDark, borderRadius: 20, marginRight: 10, borderWidth: 1, borderColor: THEME.colors.border },
  yearChipActive: { backgroundColor: THEME.colors.accent, borderColor: THEME.colors.accent },
  yearChipText: { color: THEME.colors.textMuted, fontWeight: 'bold' },
  yearChipTextActive: { color: THEME.colors.input },
  statsCard: { backgroundColor: THEME.colors.card, borderRadius: 16, padding: 20, marginBottom: 20, shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 5, shadowOffset: { width: 0, height: 2 } },
  statsTitle: { fontSize: 13, color: THEME.colors.text, marginBottom: 15, fontFamily: THEME.fonts.retro, fontWeight: 'normal' },
  statsRow: { flexDirection: 'row', justifyContent: 'space-between' },
  statItem: { alignItems: 'center', flex: 1, paddingHorizontal: 4 },
  statValue: { fontSize: 16, color: THEME.colors.accent, fontFamily: THEME.fonts.retro, fontWeight: 'normal', textAlign: 'center' },
  statLabel: { fontSize: 12, color: THEME.colors.textMuted, marginTop: 4, textAlign: 'center' },
  newPodiumContainer: { width: '100%', height: 220, alignItems: 'center', justifyContent: 'flex-end', position: 'relative', marginTop: 60 },
  podiumBackgroundImage: { width: width - 40, height: '100%' },
  gameOverlayContainer: { position: 'absolute', alignItems: 'center', width: 80 },
  newPodiumCover: { width: 55, height: 75, borderRadius: 4, borderWidth: 2, borderColor: '#fff', marginTop: 4, backgroundColor: '#eee' },
  hoursBadge: { backgroundColor: 'rgba(0,0,0,0.8)', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 10, borderWidth: 1, borderColor: THEME.colors.accent },
  newPodiumHours: { fontSize: 11, fontWeight: '900', color: THEME.colors.accent },
  posRank1: { top: -8, left: '50%', marginLeft: -40 },
  posRank2: { top: 16, left: '14%' },
  posRank3: { top: 38, right: '14%' },
  rouletteBtn: { position: 'absolute', bottom: 90, right: 65, backgroundColor: 'transparent', width: 60, height: 60, justifyContent: 'center', alignItems: 'center', shadowColor: THEME.colors.accent, shadowOffset: { width: 0, height: 0 }, shadowOpacity: 0.5, shadowRadius: 10, elevation: 8 },
  tierListFloatingBtn: { position: 'absolute', bottom: 90, left: 65, backgroundColor: 'transparent', width: 60, height: 60, justifyContent: 'center', alignItems: 'center', shadowColor: THEME.colors.accent, shadowOffset: { width: 0, height: 0 }, shadowOpacity: 0.5, shadowRadius: 10, elevation: 8 },
  rouletteIcon: { width: 60, height: 60, resizeMode: 'contain' },
  rouletteModalContainer: { flex: 1, backgroundColor: 'rgba(26, 8, 14, 0.96)', justifyContent: 'center', alignItems: 'center' },
  rouletteWrapper: { position: 'relative', alignItems: 'center', justifyContent: 'center', marginTop: 20 },
  pointerImage: { width: 45, height: 45, resizeMode: 'contain', position: 'absolute', top: 10, zIndex: 10 },
  rouletteText: { color: THEME.colors.text, fontSize: 14, fontFamily: THEME.fonts.retro, fontWeight: 'normal', marginTop: 10, textAlign: 'center', lineHeight: 20, textShadowColor: THEME.colors.accent, textShadowOffset: { width: 0, height: 0 }, textShadowRadius: 10 },
  winnerModalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.8)', justifyContent: 'center', alignItems: 'center' },
  winnerCard: { width: '85%', backgroundColor: THEME.colors.card, borderRadius: 20, padding: 30, alignItems: 'center', borderWidth: 2, borderColor: THEME.colors.god, shadowColor: THEME.colors.god, shadowOffset: { width: 0, height: 0 }, shadowOpacity: 0.8, shadowRadius: 20 },
  winnerText: { fontSize: 16, color: THEME.colors.god, fontFamily: THEME.fonts.retro, fontWeight: 'normal', marginBottom: 20, textAlign: 'center' },
  winnerCover: { width: 140, height: 200, borderRadius: 10, marginBottom: 15, borderWidth: 2, borderColor: '#fff' },
  winnerTitle: { fontSize: 20, fontWeight: 'bold', color: '#fff', textAlign: 'center', marginBottom: 2 },
  winnerSub: { fontSize: 12, color: THEME.colors.textMuted, marginBottom: 15 },
  winnerBtn: { backgroundColor: THEME.colors.accent, paddingHorizontal: 30, paddingVertical: 12, borderRadius: 25 },
  winnerBtnText: { color: THEME.colors.input, fontWeight: 'bold', fontSize: 16 },
  sessionsContainer: { backgroundColor: THEME.colors.cardDark, borderRadius: 8, padding: 10, marginTop: 5, marginBottom: 10, borderWidth: 1, borderColor: THEME.colors.border },
  sessionRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 8, borderBottomWidth: 1, borderColor: THEME.colors.border },
  sessionText: { fontSize: 14, fontWeight: 'bold', color: THEME.colors.text },
  sessionSubText: { fontSize: 12, color: THEME.colors.textMuted, marginTop: 2 },
  sessionFormContainer: { backgroundColor: THEME.colors.cardDark, padding: 10, borderRadius: 8, borderColor: THEME.colors.border, borderWidth: 1 },
  miniHeader: { fontSize: 13, fontWeight: 'bold', marginBottom: 8, color: THEME.colors.text, textTransform: 'uppercase' },
  row: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 },
  halfInput: { width: '48%', marginBottom: 0, paddingVertical: 8, fontSize: 14 },
  addSessionBtn: { backgroundColor: THEME.colors.success, padding: 10, borderRadius: 8, alignItems: 'center', marginTop: 5 },
  searchModalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.75)', justifyContent: 'center', alignItems: 'center' },
  searchModalContent: { width: '90%', backgroundColor: THEME.colors.card, borderRadius: 16, padding: 20, maxHeight: '80%', borderWidth: 1, borderColor: THEME.colors.border },
  searchHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 },
  searchTitle: { fontSize: 18, fontWeight: 'normal', color: THEME.colors.text, fontFamily: THEME.fonts.retro },
  searchTypeContainer: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 18 },
  searchTypeBtn: { paddingVertical: 8, paddingHorizontal: 8, borderRadius: 8, backgroundColor: THEME.colors.cardDark, flexGrow: 1, minWidth: '30%', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: THEME.colors.border },
  searchTypeBtnActive: { backgroundColor: THEME.colors.accent, borderColor: THEME.colors.accent },
  searchTypeText: { fontSize: 9.5, fontWeight: '600', color: THEME.colors.textMuted, textAlign: 'center' },
  searchTypeTextActive: { color: THEME.colors.input, fontWeight: 'bold' },
  searchInputArea: { marginTop: 10, minHeight: 60 },
  searchInput: { flex: 1, backgroundColor: THEME.colors.input, color: THEME.colors.text, padding: 12, borderRadius: 8, borderWidth: 1, borderColor: THEME.colors.border, fontSize: 16 },
  searchActionBtn: { marginLeft: 10, backgroundColor: THEME.colors.accent, width: 44, height: 44, borderRadius: 8, justifyContent: 'center', alignItems: 'center' },
  applyFilterBtn: { backgroundColor: THEME.colors.accent, padding: 12, borderRadius: 8, alignItems: 'center', marginTop: 15 },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', padding: 20, borderBottomWidth: 1, borderColor: THEME.colors.border, backgroundColor: THEME.colors.bg },
  modalTitle: { fontSize: 18, fontWeight: 'normal', color: THEME.colors.text, fontFamily: THEME.fonts.retro },
  formScroll: { padding: 20, backgroundColor: THEME.colors.bg },
  sectionTitle: { fontSize: 16, fontWeight: 'bold', marginTop: 15, marginBottom: 10, color: THEME.colors.text },
  input: { backgroundColor: THEME.colors.input, borderWidth: 1, borderColor: THEME.colors.border, padding: 14, borderRadius: 12, marginBottom: 12, fontSize: 16, color: THEME.colors.text },
  statusOption: { padding: 10, alignItems: 'center', justifyContent: 'center', borderRadius: 10, backgroundColor: THEME.colors.cardDark, borderWidth: 1, borderColor: THEME.colors.border },
  statusOptionActive: { backgroundColor: THEME.colors.accent, borderColor: THEME.colors.accent, shadowColor: THEME.colors.accent, shadowOpacity: 0.5, shadowRadius: 5 },
  statusText: { fontSize: 10, fontFamily: THEME.fonts.retro, fontWeight: 'normal', color: THEME.colors.textMuted, textAlign: 'center' },
  statusTextActive: { color: THEME.colors.input },
  conditionalBlock: { backgroundColor: THEME.colors.cardDark, padding: 15, borderRadius: 12, marginBottom: 15, borderWidth: 1, borderColor: THEME.colors.border },
  filterBanner: { backgroundColor: THEME.colors.cardDark, paddingVertical: 8, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: 2, borderColor: THEME.colors.accent },
  filterBannerText: { fontSize: 9.5, fontFamily: THEME.fonts.retro, fontWeight: 'normal', color: THEME.colors.accent, flex: 1 },
  coverPreviewContainer: { width: 90, height: 130, borderRadius: 8, backgroundColor: THEME.colors.cardDark, justifyContent: 'center', alignItems: 'center', marginRight: 15, borderWidth: 1, borderColor: THEME.colors.border, overflow: 'hidden' },
  coverPreviewImage: { width: '100%', height: '100%', resizeMode: 'cover' },
  coverPlaceholder: { justifyContent: 'center', alignItems: 'center' },
  coverPlaceholderText: { fontSize: 10, fontWeight: 'bold', color: THEME.colors.placeholder },
  suggestionsContainer: { backgroundColor: THEME.colors.cardDark, borderWidth: 1, borderColor: THEME.colors.border, borderRadius: 8, marginTop: -10, marginBottom: 15, maxHeight: 250, overflow: 'hidden', elevation: 3 },
  suggestionItem: { flexDirection: 'row', padding: 10, borderBottomWidth: 1, borderBottomColor: THEME.colors.border },
  suggestionCover: { width: 40, height: 56, borderRadius: 4, marginRight: 10, backgroundColor: THEME.colors.card },
  suggestionTitle: { fontWeight: 'bold', fontSize: 14, color: THEME.colors.text },
  suggestionSub: { fontSize: 11, color: THEME.colors.textMuted, marginTop: 2 },
});
