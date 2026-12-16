export const DEFAULT_TMDB_KEY = '73106d119d1e714899c3bdf93f277ccb';
export const TMDB_KEY_STORAGE = '@wt_tmdb_key';

const TMDB_BASE_URL = 'https://api.themoviedb.org/3';
const TMDB_IMAGE_BASE = 'https://image.tmdb.org/t/p/w500';
const TMDB_PROFILE_BASE = 'https://image.tmdb.org/t/p/w185';

export const getTMDBProfileUrl = (path?: string | null): string => {
  if (!path || typeof path !== 'string') return '';
  const clean = path.trim();
  if (!clean) return '';
  if (clean.startsWith('http://') || clean.startsWith('https://')) return clean;
  return `${TMDB_PROFILE_BASE}${clean.startsWith('/') ? clean : `/${clean}`}`;
};

export interface TMDBCreditPerson {
  name: string;
  role?: string;
  profilePath?: string;
  kind: 'director' | 'cast';
}

export type MediaType = 'movie' | 'series';

export interface TMDBSearchSuggestion {
  tmdbId: number;
  mediaType: MediaType;
  title: string;
  englishTitle: string;
  originalTitle: string;
  overview: string;
  coverUrl: string;
  genres: string[];
  releaseDate: string;
  releaseYear: string;
  voteCount: number;
  originalLanguage: string;
}

export interface TMDBMediaDetails {
  tmdbId: number;
  mediaType: MediaType;
  title: string;
  originalTitle: string;
  coverUrl: string;
  overview: string;
  genres: string[];
  releaseDateFormatted: string;
  isUpcoming: boolean;
  durationMinutes: number | null;
  hours: number | null;
  totalSeasons: number | null;
  totalEpisodes: number | null;
  collectionName?: string | null;
  credits: TMDBCreditPerson[];
}

export const TMDB_GENRE_MAP: { [id: number]: string[] } = {
  28: ['Acción'],
  12: ['Aventura'],
  16: ['Animación'],
  35: ['Comedia'],
  80: ['Crimen'],
  99: ['Documental'],
  18: ['Drama'],
  10751: ['Familia'],
  14: ['Fantasía'],
  36: ['Historia'],
  27: ['Terror'],
  10402: ['Música'],
  9648: ['Misterio'],
  10749: ['Romance'],
  878: ['Ciencia Ficción'],
  10770: ['Película de TV'],
  53: ['Suspense'],
  10752: ['Bélica'],
  37: ['Western'],
  // TV genres
  10759: ['Acción', 'Aventura'],
  10762: ['Infantil'],
  10763: ['Noticias'],
  10764: ['Reality'],
  10765: ['Fantasía', 'Ciencia Ficción'],
  10766: ['Telenovela'],
  10767: ['Talk Show'],
  10768: ['Bélica'],
};

const SPANISH_GENRE_NORMALIZE: { [name: string]: string } = {
  'acción': 'Acción',
  'action': 'Acción',
  'action & adventure': 'Acción',
  'aventura': 'Aventura',
  'adventure': 'Aventura',
  'animación': 'Animación',
  'animation': 'Animación',
  'comedia': 'Comedia',
  'comedy': 'Comedia',
  'crimen': 'Crimen',
  'crime': 'Crimen',
  'documental': 'Documental',
  'documentary': 'Documental',
  'drama': 'Drama',
  'familia': 'Familia',
  'family': 'Familia',
  'fantasía': 'Fantasía',
  'fantasy': 'Fantasía',
  'historia': 'Historia',
  'history': 'Historia',
  'terror': 'Terror',
  'horror': 'Terror',
  'música': 'Música',
  'music': 'Música',
  'misterio': 'Misterio',
  'mystery': 'Misterio',
  'romance': 'Romance',
  'ciencia ficción': 'Ciencia Ficción',
  'science fiction': 'Ciencia Ficción',
  'sci-fi & fantasy': 'Ciencia Ficción',
  'suspense': 'Suspense',
  'thriller': 'Suspense',
  'bélica': 'Bélica',
  'war': 'Bélica',
  'war & politics': 'Bélica',
  'western': 'Western',
};

export const hasTMDBKey = (overrideKey?: string): boolean => {
  const key = (overrideKey ?? DEFAULT_TMDB_KEY).trim();
  return key.length > 0;
};

export const getTMDBCredentials = (overrideKey?: string) => {
  const key = (overrideKey ?? DEFAULT_TMDB_KEY).trim();
  if (!key) {
    throw new Error('NO_TMDB_KEY');
  }
  const isV4Bearer = key.startsWith('eyJ') || key.includes('.');
  const headers: Record<string, string> = {
    Accept: 'application/json',
  };
  let queryParam = '';
  if (isV4Bearer) {
    headers.Authorization = `Bearer ${key}`;
  } else {
    queryParam = `api_key=${encodeURIComponent(key)}`;
  }
  return { headers, queryParam };
};

const buildTMDBUrl = (path: string, params: Record<string, string>, queryParam: string): string => {
  const searchParams = new URLSearchParams(params);
  if (queryParam) {
    const eqIdx = queryParam.indexOf('=');
    if (eqIdx > 0) {
      searchParams.set(queryParam.slice(0, eqIdx), decodeURIComponent(queryParam.slice(eqIdx + 1)));
    }
  }
  return `${TMDB_BASE_URL}${path}?${searchParams.toString()}`;
};

const normalizeSearch = (text: string): string => {
  return (text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
};

const scoreTitleMatch = (candidateTitle: string, rawQuery: string): number => {
  const normQuery = normalizeSearch(rawQuery);
  const normName = normalizeSearch(candidateTitle);
  if (!normQuery || !normName) return 0;

  let score = 0;
  if (normName === normQuery) score += 10000;
  else if (normName.startsWith(normQuery)) score += 5000;
  else if (normName.includes(normQuery)) score += 2000;

  const queryWords = normQuery.split(' ').filter(Boolean);
  const nameWords = normName.split(' ').filter(Boolean);
  let matchedWords = 0;
  queryWords.forEach((w) => {
    if (nameWords.includes(w)) matchedWords++;
  });
  if (queryWords.length > 0) {
    score += (matchedWords / queryWords.length) * 1000;
  }

  const lenDiff = Math.abs(normName.length - normQuery.length);
  score -= Math.min(lenDiff * 5, 500);
  return score;
};

export const mapTMDBGenres = (
  genreIds?: number[],
  genreObjects?: Array<{ id?: number; name?: string }>,
  originalLanguage?: string
): string[] => {
  const result = new Set<string>();
  let hasAnimation = false;

  if (Array.isArray(genreIds)) {
    genreIds.forEach((id) => {
      if (id === 16) hasAnimation = true;
      const mapped = TMDB_GENRE_MAP[id];
      if (mapped) mapped.forEach((g) => result.add(g));
    });
  }

  if (Array.isArray(genreObjects)) {
    genreObjects.forEach((g) => {
      if (g?.id === 16) hasAnimation = true;
      if (g?.id && TMDB_GENRE_MAP[g.id]) {
        TMDB_GENRE_MAP[g.id].forEach((m) => result.add(m));
      } else if (g?.name) {
        const key = g.name.trim().toLowerCase();
        if (SPANISH_GENRE_NORMALIZE[key]) {
          result.add(SPANISH_GENRE_NORMALIZE[key]);
        } else {
          result.add(g.name.trim());
        }
      }
    });
  }

  if (hasAnimation && originalLanguage === 'ja') {
    result.add('Anime');
  }

  return Array.from(result);
};

export const formatTMDBDate = (isoDate?: string | null): { formatted: string; isUpcoming: boolean } => {
  if (!isoDate || typeof isoDate !== 'string') return { formatted: '', isUpcoming: false };
  const trimmed = isoDate.trim();
  const match = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return { formatted: '', isUpcoming: false };
  const [, y, m, d] = match;
  const formatted = `${d}/${m}/${y}`;
  const release = new Date(Number(y), Number(m) - 1, Number(d));
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return {
    formatted,
    isUpcoming: !isNaN(release.getTime()) && release.getTime() > today.getTime(),
  };
};

const toMediaType = (tmdbMediaType: string): MediaType => (tmdbMediaType === 'tv' ? 'series' : 'movie');
const toTMDBSegment = (mediaType: MediaType): 'movie' | 'tv' => (mediaType === 'series' ? 'tv' : 'movie');

export const searchTMDBMedia = async (
  query: string,
  mediaTypeFilter?: MediaType,
  apiKey?: string
): Promise<TMDBSearchSuggestion[]> => {
  const cleanQuery = query.trim();
  if (cleanQuery.length < 2) return [];

  const { headers, queryParam } = getTMDBCredentials(apiKey);
  const searchPath =
    mediaTypeFilter === 'movie'
      ? '/search/movie'
      : mediaTypeFilter === 'series'
      ? '/search/tv'
      : '/search/multi';
  const fixedRawType: 'movie' | 'tv' | null =
    mediaTypeFilter === 'movie' ? 'movie' : mediaTypeFilter === 'series' ? 'tv' : null;

  const urlEs = buildTMDBUrl(searchPath, { query: cleanQuery, language: 'es-ES', include_adult: 'false' }, queryParam);
  const urlEn = buildTMDBUrl(searchPath, { query: cleanQuery, language: 'en-US', include_adult: 'false' }, queryParam);

  const [resEs, resEn] = await Promise.all([
    fetch(urlEs, { headers }),
    fetch(urlEn, { headers }),
  ]);

  if (!resEs.ok && !resEn.ok) {
    const errText = await (resEs.ok ? resEn : resEs).text();
    throw new Error(`TMDB Error (${resEs.status}): ${errText}`);
  }

  const dataEs = resEs.ok ? await resEs.json() : { results: [] };
  const dataEn = resEn.ok ? await resEn.json() : { results: [] };

  const merged = new Map<
    string,
    {
      es?: any;
      en?: any;
      rawType: 'movie' | 'tv';
    }
  >();

  const ingest = (items: any[], lang: 'es' | 'en') => {
    if (!Array.isArray(items)) return;
    for (const item of items) {
      if (!item) continue;
      const rawType = fixedRawType || item.media_type;
      if (rawType !== 'movie' && rawType !== 'tv') continue;
      const key = `${rawType}-${item.id}`;
      const existing: { es?: any; en?: any; rawType: 'movie' | 'tv' } =
        merged.get(key) || { rawType };
      existing[lang] = item;
      merged.set(key, existing);
    }
  };

  ingest(dataEs?.results, 'es');
  ingest(dataEn?.results, 'en');

  type ScoredEntry = {
    suggestion: TMDBSearchSuggestion;
    score: number;
    needsEsLookup: boolean;
    rawType: 'movie' | 'tv';
  };

  const entries: ScoredEntry[] = [];

  for (const entry of merged.values()) {
    const es = entry.es;
    const en = entry.en;
    const base = es || en;
    if (!base) continue;

    const esTitle = es ? (es.title || es.name || '') : '';
    const enTitle = en ? (en.title || en.name || '') : '';
    const originalTitle = base.original_title || base.original_name || '';
    const displayTitle = esTitle || enTitle || originalTitle || 'Sin título';
    const mediaType = toMediaType(entry.rawType);
    const releaseDate = base.release_date || base.first_air_date || '';
    const releaseYear = releaseDate ? releaseDate.slice(0, 4) : '';
    const posterPath = es?.poster_path || en?.poster_path || '';
    const coverUrl = posterPath ? `${TMDB_IMAGE_BASE}${posterPath}` : '';
    const voteCount = Number(base.vote_count || 0);

    const bestTitleScore = Math.max(
      scoreTitleMatch(esTitle, cleanQuery),
      scoreTitleMatch(enTitle, cleanQuery),
      scoreTitleMatch(originalTitle, cleanQuery)
    );
    const popBoost = Math.min(Math.log10(voteCount + 1) * 50, 220);
    const typeBoost = mediaTypeFilter && mediaTypeFilter === mediaType ? 150 : 0;

    entries.push({
      suggestion: {
        tmdbId: base.id,
        mediaType,
        title: displayTitle,
        englishTitle: enTitle,
        originalTitle,
        overview: es?.overview || en?.overview || '',
        coverUrl,
        genres: mapTMDBGenres(base.genre_ids, undefined, base.original_language),
        releaseDate,
        releaseYear,
        voteCount,
        originalLanguage: base.original_language || '',
      },
      score: bestTitleScore + popBoost + typeBoost,
      needsEsLookup: !es && Boolean(en),
      rawType: entry.rawType,
    });
  }

  entries.sort((a, b) => b.score - a.score);
  const topEntries = entries.slice(0, 20);

  // Resolve Spanish titles for top results that only appeared in the English query
  const toResolve = topEntries.filter((e) => e.needsEsLookup).slice(0, 8);
  if (toResolve.length > 0) {
    await Promise.all(
      toResolve.map(async (entry) => {
        try {
          const detailUrl = buildTMDBUrl(
            `/${entry.rawType}/${entry.suggestion.tmdbId}`,
            { language: 'es-ES' },
            queryParam
          );
          const detailRes = await fetch(detailUrl, { headers });
          if (!detailRes.ok) return;
          const detail = await detailRes.json();
          const localizedTitle = detail?.title || detail?.name;
          if (localizedTitle) {
            entry.suggestion.title = localizedTitle;
          }
          if (detail?.overview) {
            entry.suggestion.overview = detail.overview;
          }
          if (!entry.suggestion.coverUrl && detail?.poster_path) {
            entry.suggestion.coverUrl = `${TMDB_IMAGE_BASE}${detail.poster_path}`;
          }
          if (Array.isArray(detail?.genres) && detail.genres.length > 0) {
            entry.suggestion.genres = mapTMDBGenres(undefined, detail.genres, detail.original_language);
          }
        } catch {
          // Keep fallback title if Spanish detail lookup fails
        }
      })
    );
  }

  return topEntries.map((e) => e.suggestion);
};

const cleanTMDBCollectionName = (raw?: string | null): string | null => {
  if (!raw || typeof raw !== 'string') return null;
  const cleaned = raw
    .trim()
    .replace(/\s*-\s*(colecci[oó]n|collection)\s*$/i, '')
    .replace(/\s+(colecci[oó]n|collection)\s*$/i, '')
    .trim();
  return cleaned || null;
};

export const extractTMDBCredits = (
  data: any,
  mediaType: MediaType,
  maxCast = 24
): TMDBCreditPerson[] => {
  const result: TMDBCreditPerson[] = [];
  const seen = new Set<string>();

  const pushPerson = (p: TMDBCreditPerson) => {
    const cleanName = (p.name || '').trim();
    if (!cleanName) return;
    const key = `${p.kind}:${normalizeSearch(cleanName)}`;
    if (seen.has(key)) return;
    seen.add(key);
    result.push({
      name: cleanName,
      ...(p.role && p.role.trim() ? { role: p.role.trim() } : {}),
      ...(p.profilePath && p.profilePath.trim() ? { profilePath: p.profilePath.trim() } : {}),
      kind: p.kind,
    });
  };

  if (mediaType === 'movie') {
    const crew: any[] = Array.isArray(data?.credits?.crew) ? data.credits.crew : [];
    const directors = crew.filter((c) => c?.job === 'Director').slice(0, 4);
    directors.forEach((d) =>
      pushPerson({
        name: d?.name || '',
        role: 'Director',
        profilePath: d?.profile_path || undefined,
        kind: 'director',
      })
    );

    const cast: any[] = Array.isArray(data?.credits?.cast) ? data.credits.cast : [];
    cast.slice(0, maxCast).forEach((c) =>
      pushPerson({
        name: c?.name || '',
        role: c?.character || undefined,
        profilePath: c?.profile_path || undefined,
        kind: 'cast',
      })
    );
  } else {
    const creators: any[] = Array.isArray(data?.created_by) ? data.created_by : [];
    if (creators.length > 0) {
      creators.slice(0, 4).forEach((cr) =>
        pushPerson({
          name: cr?.name || '',
          role: 'Creador',
          profilePath: cr?.profile_path || undefined,
          kind: 'director',
        })
      );
    } else {
      const aggCrew: any[] = Array.isArray(data?.aggregate_credits?.crew) ? data.aggregate_credits.crew : [];
      const fallbackDirs = aggCrew
        .filter((c) => Array.isArray(c?.jobs) && c.jobs.some((j: any) => j?.job === 'Director' || j?.job === 'Series Director'))
        .sort((a, b) => (Number(b?.total_episode_count) || 0) - (Number(a?.total_episode_count) || 0))
        .slice(0, 2);
      fallbackDirs.forEach((d) =>
        pushPerson({
          name: d?.name || '',
          role: 'Director',
          profilePath: d?.profile_path || undefined,
          kind: 'director',
        })
      );
    }

    const aggCast: any[] = Array.isArray(data?.aggregate_credits?.cast) ? [...data.aggregate_credits.cast] : [];
    aggCast.sort((a, b) => {
      const epDiff = (Number(b?.total_episode_count) || 0) - (Number(a?.total_episode_count) || 0);
      if (epDiff !== 0) return epDiff;
      return (Number(a?.order) ?? 9999) - (Number(b?.order) ?? 9999);
    });
    aggCast.slice(0, maxCast).forEach((c) =>
      pushPerson({
        name: c?.name || '',
        role: c?.roles?.[0]?.character || undefined,
        profilePath: c?.profile_path || undefined,
        kind: 'cast',
      })
    );
  }

  return result;
};

export const fetchTMDBDetails = async (
  tmdbId: number,
  mediaType: MediaType,
  apiKey?: string
): Promise<TMDBMediaDetails> => {
  const { headers, queryParam } = getTMDBCredentials(apiKey);
  const segment = toTMDBSegment(mediaType);

  const urlEs = buildTMDBUrl(
    `/${segment}/${tmdbId}`,
    {
      language: 'es-ES',
      append_to_response: mediaType === 'series' ? 'aggregate_credits' : 'credits',
    },
    queryParam
  );
  const resEs = await fetch(urlEs, { headers });
  if (!resEs.ok) {
    const errText = await resEs.text();
    throw new Error(`TMDB Detail Error (${resEs.status}): ${errText}`);
  }
  const data = await resEs.json();

  let overview: string = data?.overview || '';
  if (!overview.trim()) {
    try {
      const urlEn = buildTMDBUrl(`/${segment}/${tmdbId}`, { language: 'en-US' }, queryParam);
      const resEn = await fetch(urlEn, { headers });
      if (resEn.ok) {
        const dataEn = await resEn.json();
        overview = dataEn?.overview || '';
      }
    } catch {
      // Ignore fallback error
    }
  }

  const title = data?.title || data?.name || data?.original_title || data?.original_name || '';
  const originalTitle = data?.original_title || data?.original_name || '';
  const coverUrl = data?.poster_path ? `${TMDB_IMAGE_BASE}${data.poster_path}` : '';
  const genres = mapTMDBGenres(undefined, data?.genres, data?.original_language);
  const rawDate = data?.release_date || data?.first_air_date || '';
  const { formatted: releaseDateFormatted, isUpcoming } = formatTMDBDate(rawDate);

  let durationMinutes: number | null = null;
  let totalSeasons: number | null = null;
  let totalEpisodes: number | null = null;

  if (mediaType === 'movie') {
    const runtime = Number(data?.runtime || 0);
    durationMinutes = runtime > 0 ? Math.round(runtime) : null;
  } else {
    totalSeasons = typeof data?.number_of_seasons === 'number' && data.number_of_seasons > 0 ? data.number_of_seasons : null;
    totalEpisodes = typeof data?.number_of_episodes === 'number' && data.number_of_episodes > 0 ? data.number_of_episodes : null;

    const epRunTimes: number[] = Array.isArray(data?.episode_run_time)
      ? data.episode_run_time.filter((n: any) => typeof n === 'number' && n > 0)
      : [];
    const fallbackEpRuntime =
      epRunTimes.length > 0
        ? epRunTimes.reduce((acc, n) => acc + n, 0) / epRunTimes.length
        : Number(data?.last_episode_to_air?.runtime || 0) || Number(data?.next_episode_to_air?.runtime || 0) || 0;

    const regularSeasons: any[] = Array.isArray(data?.seasons)
      ? data.seasons.filter((s: any) => typeof s?.season_number === 'number' && s.season_number > 0)
      : [];

    if (regularSeasons.length > 0 && regularSeasons.length <= 12) {
      try {
        const seasonResults = await Promise.all(
          regularSeasons.map(async (s) => {
            const seasonUrl = buildTMDBUrl(
              `/tv/${tmdbId}/season/${s.season_number}`,
              { language: 'es-ES' },
              queryParam
            );
            const sRes = await fetch(seasonUrl, { headers });
            if (!sRes.ok) return null;
            return sRes.json();
          })
        );

        let sumMinutes = 0;
        let countedEpisodes = 0;
        const knownEpisodeRuntimes: number[] = [];

        for (const seasonData of seasonResults) {
          if (!seasonData || !Array.isArray(seasonData.episodes)) continue;
          for (const ep of seasonData.episodes) {
            if (typeof ep?.runtime === 'number' && ep.runtime > 0) {
              knownEpisodeRuntimes.push(ep.runtime);
            }
          }
        }

        const avgKnownRuntime =
          knownEpisodeRuntimes.length > 0
            ? knownEpisodeRuntimes.reduce((a, b) => a + b, 0) / knownEpisodeRuntimes.length
            : fallbackEpRuntime;

        for (const seasonData of seasonResults) {
          if (!seasonData || !Array.isArray(seasonData.episodes)) continue;
          for (const ep of seasonData.episodes) {
            countedEpisodes++;
            if (typeof ep?.runtime === 'number' && ep.runtime > 0) {
              sumMinutes += ep.runtime;
            } else if (avgKnownRuntime > 0) {
              sumMinutes += avgKnownRuntime;
            }
          }
        }

        if (sumMinutes > 0) {
          durationMinutes = Math.round(sumMinutes);
        } else if (fallbackEpRuntime > 0 && (totalEpisodes || countedEpisodes)) {
          durationMinutes = Math.round(fallbackEpRuntime * (totalEpisodes || countedEpisodes));
        }
      } catch {
        if (fallbackEpRuntime > 0 && totalEpisodes) {
          durationMinutes = Math.round(fallbackEpRuntime * totalEpisodes);
        }
      }
    } else if (fallbackEpRuntime > 0 && totalEpisodes) {
      durationMinutes = Math.round(fallbackEpRuntime * totalEpisodes);
    }
  }

  const hours = durationMinutes && durationMinutes > 0 ? Number((durationMinutes / 60).toFixed(1)) : null;
  const credits = extractTMDBCredits(data, mediaType, 24);
  const collectionName =
    mediaType === 'movie' ? cleanTMDBCollectionName(data?.belongs_to_collection?.name) : null;

  return {
    tmdbId,
    mediaType,
    title,
    originalTitle,
    coverUrl,
    overview,
    genres,
    releaseDateFormatted,
    isUpcoming,
    durationMinutes,
    hours,
    totalSeasons,
    totalEpisodes,
    collectionName,
    credits,
  };
};

export const fetchTMDBCredits = async (
  tmdbId: number,
  mediaType: MediaType,
  maxCast = 24,
  apiKey?: string
): Promise<TMDBCreditPerson[]> => {
  const { headers, queryParam } = getTMDBCredentials(apiKey);
  const segment = toTMDBSegment(mediaType);
  const url = buildTMDBUrl(
    `/${segment}/${tmdbId}`,
    {
      language: 'es-ES',
      append_to_response: mediaType === 'series' ? 'aggregate_credits' : 'credits',
    },
    queryParam
  );
  const res = await fetch(url, { headers });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`TMDB Credits Error (${res.status}): ${errText}`);
  }
  const data = await res.json();
  return extractTMDBCredits(data, mediaType, maxCast);
};

export const fetchTMDBCreditsByTitle = async (
  title: string,
  mediaType: MediaType,
  maxCast = 24,
  apiKey?: string
): Promise<TMDBCreditPerson[]> => {
  const best = await findBestTMDBMatch(title, mediaType, apiKey);
  if (!best) return [];
  return fetchTMDBCredits(best.tmdbId, best.mediaType, maxCast, apiKey);
};

const findBestTMDBMatch = async (
  title: string,
  mediaType: MediaType,
  apiKey?: string
): Promise<TMDBSearchSuggestion | null> => {
  const results = await searchTMDBMedia(title, mediaType, apiKey);
  if (results.length === 0) return null;
  const sameType = results.filter((r) => r.mediaType === mediaType);
  return sameType.length > 0 ? sameType[0] : results[0];
};

export const fetchTMDBCover = async (
  title: string,
  mediaType: MediaType,
  apiKey?: string
): Promise<string | null> => {
  const results = await searchTMDBMedia(title, mediaType, apiKey);
  const withCover = results.filter((r) => Boolean(r.coverUrl));
  if (withCover.length === 0) return null;
  const sameType = withCover.filter((r) => r.mediaType === mediaType);
  return (sameType.length > 0 ? sameType[0] : withCover[0]).coverUrl;
};

export const fetchTMDBGenres = async (
  title: string,
  mediaType: MediaType,
  apiKey?: string
): Promise<{ genres: string[]; matchedTitle: string } | null> => {
  const best = await findBestTMDBMatch(title, mediaType, apiKey);
  if (!best) return null;
  if (best.genres.length > 0) {
    return { genres: best.genres, matchedTitle: best.title };
  }
  const details = await fetchTMDBDetails(best.tmdbId, best.mediaType, apiKey);
  return { genres: details.genres, matchedTitle: details.title || best.title };
};

export const fetchTMDBSummary = async (
  title: string,
  mediaType: MediaType,
  apiKey?: string
): Promise<{ overview: string; matchedTitle: string } | null> => {
  const best = await findBestTMDBMatch(title, mediaType, apiKey);
  if (!best) return null;
  if (best.overview && best.overview.trim().length > 0) {
    return { overview: best.overview, matchedTitle: best.title };
  }
  const details = await fetchTMDBDetails(best.tmdbId, best.mediaType, apiKey);
  return { overview: details.overview, matchedTitle: details.title || best.title };
};

export interface TMDBEpisodeInfo {
  episodeNumber: number;
  name: string;
  runtime: number;
}

export interface TMDBSeasonInfo {
  seasonNumber: number;
  name: string;
  episodeCount: number;
  episodes?: TMDBEpisodeInfo[];
}

export interface TMDBSeriesStructure {
  tmdbId: number;
  title: string;
  totalSeasons: number;
  totalEpisodes: number;
  fallbackEpisodeRuntime: number;
  seasons: TMDBSeasonInfo[];
}

const seriesStructureCache = new Map<number, TMDBSeriesStructure>();
const seasonEpisodesCache = new Map<string, TMDBEpisodeInfo[]>();

export const fetchTMDBSeasonEpisodes = async (
  tmdbId: number,
  seasonNumber: number,
  fallbackRuntime = 45,
  apiKey?: string
): Promise<TMDBEpisodeInfo[]> => {
  const cacheKey = `${tmdbId}-${seasonNumber}`;
  const cached = seasonEpisodesCache.get(cacheKey);
  if (cached) return cached;

  const { headers, queryParam } = getTMDBCredentials(apiKey);
  const url = buildTMDBUrl(`/tv/${tmdbId}/season/${seasonNumber}`, { language: 'es-ES' }, queryParam);
  const res = await fetch(url, { headers });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`TMDB Season Error (${res.status}): ${errText}`);
  }
  const data = await res.json();
  const rawEpisodes: any[] = Array.isArray(data?.episodes) ? data.episodes : [];

  const knownRuntimes = rawEpisodes
    .map((ep) => Number(ep?.runtime || 0))
    .filter((n) => n > 0);
  const seasonAvgRuntime =
    knownRuntimes.length > 0
      ? Math.round(knownRuntimes.reduce((a, b) => a + b, 0) / knownRuntimes.length)
      : fallbackRuntime;

  const parsed: TMDBEpisodeInfo[] = rawEpisodes
    .filter((ep) => typeof ep?.episode_number === 'number')
    .map((ep) => {
      const exactRuntime = Number(ep?.runtime || 0);
      return {
        episodeNumber: ep.episode_number,
        name: (ep?.name && String(ep.name).trim()) || `Episodio ${ep.episode_number}`,
        runtime: exactRuntime > 0 ? Math.round(exactRuntime) : seasonAvgRuntime,
      };
    });

  seasonEpisodesCache.set(cacheKey, parsed);
  const cachedStructure = seriesStructureCache.get(tmdbId);
  if (cachedStructure) {
    const seasonEntry = cachedStructure.seasons.find((s) => s.seasonNumber === seasonNumber);
    if (seasonEntry) seasonEntry.episodes = parsed;
  }
  return parsed;
};

export const fetchTMDBSeriesStructure = async (
  tmdbId: number,
  apiKey?: string
): Promise<TMDBSeriesStructure> => {
  const cached = seriesStructureCache.get(tmdbId);
  if (cached) return cached;

  const { headers, queryParam } = getTMDBCredentials(apiKey);
  const url = buildTMDBUrl(`/tv/${tmdbId}`, { language: 'es-ES' }, queryParam);
  const res = await fetch(url, { headers });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`TMDB Series Structure Error (${res.status}): ${errText}`);
  }
  const data = await res.json();

  const epRunTimes: number[] = Array.isArray(data?.episode_run_time)
    ? data.episode_run_time.filter((n: any) => typeof n === 'number' && n > 0)
    : [];
  const rawFallback =
    epRunTimes.length > 0
      ? Math.round(epRunTimes.reduce((acc, n) => acc + n, 0) / epRunTimes.length)
      : Number(data?.last_episode_to_air?.runtime || 0) ||
        Number(data?.next_episode_to_air?.runtime || 0) ||
        45;
  const fallbackEpisodeRuntime = rawFallback > 0 ? rawFallback : 45;

  const rawSeasons: any[] = Array.isArray(data?.seasons)
    ? data.seasons
        .filter((s: any) => typeof s?.season_number === 'number' && s.season_number > 0)
        .sort((a: any, b: any) => a.season_number - b.season_number)
    : [];

  const seasons: TMDBSeasonInfo[] = rawSeasons.map((s) => ({
    seasonNumber: s.season_number,
    name: (s?.name && String(s.name).trim()) || `Temporada ${s.season_number}`,
    episodeCount: Number(s?.episode_count || 0),
    episodes: seasonEpisodesCache.get(`${tmdbId}-${s.season_number}`),
  }));

  if (seasons.length > 0 && seasons.length <= 6) {
    await Promise.all(
      seasons.map(async (s) => {
        if (!s.episodes) {
          try {
            s.episodes = await fetchTMDBSeasonEpisodes(tmdbId, s.seasonNumber, fallbackEpisodeRuntime, apiKey);
          } catch {
            // Keep season skeleton if an individual season fetch fails
          }
        }
      })
    );
  }

  const computedTotalEpisodes = seasons.reduce((acc, s) => acc + (s.episodes?.length ?? s.episodeCount), 0);
  const structure: TMDBSeriesStructure = {
    tmdbId,
    title: data?.name || data?.original_name || '',
    totalSeasons: Number(data?.number_of_seasons || seasons.length || 0),
    totalEpisodes: Number(data?.number_of_episodes || computedTotalEpisodes || 0),
    fallbackEpisodeRuntime,
    seasons,
  };

  seriesStructureCache.set(tmdbId, structure);
  return structure;
};

export const findTMDBSeriesIdByTitle = async (
  title: string,
  apiKey?: string
): Promise<number | null> => {
  const best = await findBestTMDBMatch(title, 'series', apiKey);
  return best ? best.tmdbId : null;
};
