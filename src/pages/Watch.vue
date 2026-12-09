<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import {
  Search as SearchIcon,
  ArrowLeft,
  TriangleAlert,
  Maximize,
  Play,
  RefreshCw,
} from '@lucide/vue';

// Videos play through YouTube's official embed player. Piped (an open
// YouTube front-end whose API answers with permissive CORS) covers the rest
// client-side: trending, search, pagination, and the title/thumbnail shown in
// the bottom tab. Requests are hedged: the instance that worked last gets a
// small head start, then every other instance races in parallel and the first
// useful answer wins. Losers get aborted, so a dead instance never stalls the
// page.

const INSTANCES = [
  'https://api.piped.private.coffee',
  'https://pipedapi.kavin.rocks',
  'https://pipedapi.adminforge.de',
  'https://pipedapi.drgns.space',
  'https://api.piped.yt',
  'https://pipedapi.hostux.net',
  'https://pipedapi.ducks.party',
  'https://pipedapi.reallyaweso.me',
  'https://api.piped.privacydev.net',
  'https://pipedapi.frontendfriendly.xyz',
  'https://pipedapi.phoenixthrush.com',
  'https://piped-api.codespace.cz',
];

const INSTANCE_KEY = 'aurelium-watch-instance';
const REQUEST_TIMEOUT_MS = 6000;
const HEDGE_DELAY_MS = 400;
const PAGE_SIZE = 30;

type Video = {
  videoId: string;
  title: string;
  author: string;
  thumbnail: string;
  duration: number;
  uploadedDate?: string;
  uploaded?: number;
  shortDescription?: string;
};

// only the cosmetics of /streams are used — playback itself is the embed
type Streams = {
  title: string;
  thumbnailUrl?: string;
};

let workingInstance: string | null =
  typeof localStorage !== 'undefined' ? localStorage.getItem(INSTANCE_KEY) : null;

const videos = ref<Video[]>([]);
const loading = ref(false);
const loadError = ref('');
const searchInput = ref('');
const searchQuery = ref('');
const visibleCount = ref(PAGE_SIZE);
const nextpage = ref<string | null>(null);
const moreLoading = ref(false);
const watching = ref<Streams | null>(null);
const watchingId = ref('');
const watchLoading = ref(false);
const pending = ref<{ title?: string; thumbnail?: string } | null>(null);
const iframeKey = ref(0);

const windowEl = ref<HTMLElement | null>(null);

const playerTitle = computed(
  () => watching.value?.title || pending.value?.title || 'Video',
);
const playerThumb = computed(
  () => watching.value?.thumbnailUrl || pending.value?.thumbnail || '',
);
const embedUrl = computed(
  () => `https://www.youtube-nocookie.com/embed/${watchingId.value}?autoplay=1&rel=0`,
);

const shownVideos = computed(() => videos.value.slice(0, visibleCount.value));
const hasMore = computed(
  () => visibleCount.value < videos.value.length || nextpage.value !== null,
);

async function piped<T>(path: string): Promise<T> {
  const controllers: AbortController[] = [];

  const attempt = (base: string) => {
    const controller = new AbortController();
    controllers.push(controller);
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    return fetch(base + path, { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error(`${base} answered ${res.status}`);
        const data = (await res.json()) as T & { error?: string; message?: string };
        if (data && typeof data === 'object' && data.error) {
          throw new Error(data.message || data.error);
        }
        return { base, data };
      })
      .finally(() => clearTimeout(timer));
  };

  const preferred = workingInstance ?? INSTANCES[0]!;
  let fanOut: (() => void) | undefined;
  const hedge = new Promise<{ base: string; data: T }>((resolve, reject) => {
    fanOut = () => {
      Promise.any(
        INSTANCES.filter((base) => base !== preferred).map(attempt),
      ).then(resolve, reject);
    };
  });

  const hedgeTimer = setTimeout(() => fanOut?.(), HEDGE_DELAY_MS);
  try {
    const winner = await Promise.any([attempt(preferred), hedge]);
    workingInstance = winner.base;
    try {
      localStorage.setItem(INSTANCE_KEY, winner.base);
    } catch {
      /* private mode */
    }
    return winner.data;
  } catch {
    throw new Error('unreachable');
  } finally {
    clearTimeout(hedgeTimer);
    for (const controller of controllers) controller.abort();
  }
}

type SearchItem = {
  url?: string;
  id?: string;
  title: string;
  thumbnail: string;
  uploaderName?: string;
  uploader?: string;
  duration?: number;
  views?: number;
  uploaded?: number;
  uploadedDate?: string;
  shortDescription?: string;
};

function apiVideoToCard(v: SearchItem): Video {
  return {
    videoId: v.id ?? (v.url ? (v.url.split('v=')[1]?.split('&')[0] ?? '') : ''),
    title: v.title,
    author: v.uploaderName ?? v.uploader ?? '',
    thumbnail: v.thumbnail,
    duration: v.duration ?? 0,
    uploaded: v.uploaded,
    uploadedDate: v.uploadedDate,
    shortDescription: v.shortDescription,
  };
}

async function loadTrending() {
  if (watching.value) return;
  loading.value = true;
  loadError.value = '';
  visibleCount.value = PAGE_SIZE;
  nextpage.value = null;
  try {
    const data = await piped<SearchItem[]>('/trending?region=US');
    videos.value = data.map(apiVideoToCard);
    searchQuery.value = '';
  } catch {
    loadError.value = "Couldn't load videos right now.";
    videos.value = [];
  } finally {
    loading.value = false;
  }
}

async function runSearch() {
  const q = searchInput.value.trim();
  if (!q) return;

  // a pasted YouTube link jumps straight to the player
  const direct = parseYouTubeUrl(q);
  if (direct) {
    void openWatch(direct);
    return;
  }

  watching.value = null;
  watchingId.value = '';
  loading.value = true;
  loadError.value = '';
  visibleCount.value = PAGE_SIZE;
  nextpage.value = null;
  try {
    const data = await piped<{ items?: SearchItem[]; nextpage?: string }>(
      `/search?q=${encodeURIComponent(q)}&filter=videos`,
    );
    videos.value = (data.items ?? []).map(apiVideoToCard);
    nextpage.value = data.nextpage ?? null;
    searchQuery.value = q;
  } catch {
    loadError.value = 'Search failed right now.';
    videos.value = [];
  } finally {
    loading.value = false;
  }
}

/** Reveal the next 30; if the buffer is used up but the search has more
 * pages, fetch the next one before revealing. */
async function loadMore() {
  if (visibleCount.value < videos.value.length) {
    visibleCount.value += PAGE_SIZE;
    return;
  }
  const token = nextpage.value;
  const q = searchQuery.value;
  if (!token || !q || moreLoading.value) return;
  moreLoading.value = true;
  try {
    const data = await piped<{ items?: SearchItem[]; nextpage?: string }>(
      `/search?q=${encodeURIComponent(q)}&nextpage=${encodeURIComponent(token)}&filter=videos`,
    );
    const seen = new Set(videos.value.map((v) => v.videoId));
    for (const item of data.items ?? []) {
      const card = apiVideoToCard(item);
      if (card.videoId && !seen.has(card.videoId)) {
        seen.add(card.videoId);
        videos.value.push(card);
      }
    }
    nextpage.value = data.nextpage ?? null;
    visibleCount.value += PAGE_SIZE;
  } catch {
    // a dead instance hiccuped — clicking again retries
  } finally {
    moreLoading.value = false;
  }
}

function parseYouTubeUrl(raw: string): string | null {
  const t = raw.trim();
  if (/^[\w-]{11}$/.test(t)) return t;
  const patterns = [
    /(?:youtube\.com\/watch\?[^#]*\bv=)([\w-]{11})/,
    /(?:youtu\.be\/)([\w-]{11})/,
    /(?:youtube\.com\/shorts\/)([\w-]{11})/,
    /(?:youtube\.com\/embed\/)([\w-]{11})/,
    /(?:youtube\.com\/live\/)([\w-]{11})/,
  ];
  for (const re of patterns) {
    const m = t.match(re);
    if (m?.[1]) return m[1];
  }
  return null;
}

async function openWatch(id: string, hint?: { title?: string; thumbnail?: string }) {
  watchingId.value = id;
  watching.value = null;
  pending.value = hint ?? null;
  watchLoading.value = true;
  iframeKey.value++;
  armWatchdog();
  // best effort: pretty title + thumbnail for the tab once metadata lands.
  // the player itself is the official embed, so this never blocks playback
  try {
    const data = await piped<Streams>(`/streams/${id}`);
    if (watchingId.value === id) watching.value = data;
  } catch {
    // cosmetic only — the tab keeps the hint title instead
  }
}

// safety net so the load bar never spins forever if the embed never fires
// its load event (blocked network, hung connection)
let loadWatchdog: number | undefined;

function armWatchdog() {
  window.clearTimeout(loadWatchdog);
  loadWatchdog = window.setTimeout(() => {
    watchLoading.value = false;
  }, 12000);
}

function onEmbedLoad() {
  window.clearTimeout(loadWatchdog);
  watchLoading.value = false;
}

function reloadWatch() {
  if (!watchingId.value) return;
  watchLoading.value = true;
  iframeKey.value++;
  armWatchdog();
}

async function enterFullscreen() {
  const frame = windowEl.value;
  if (!frame) return;
  try {
    await frame.requestFullscreen();
  } catch {
    /* fullscreen refused — the pill buttons still work inline */
  }
}

function closeWatch() {
  window.clearTimeout(loadWatchdog);
  watching.value = null;
  watchingId.value = '';
  pending.value = null;
  watchLoading.value = false;
}

function formatDuration(total: number): string {
  if (!Number.isFinite(total) || total <= 0) return '';
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = Math.floor(total % 60);
  return h > 0
    ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
    : `${m}:${String(s).padStart(2, '0')}`;
}

function timeAgo(uploaded?: number, uploadedDate?: string): string {
  if (uploadedDate) return uploadedDate;
  // Piped reports 0 (or a stale epoch) when the date is unknown — show nothing
  // rather than a nonsense "56 years ago"
  if (!uploaded || uploaded < 60) return '';
  const seconds = Math.max(0, Date.now() / 1000 - uploaded);
  const steps: [number, string][] = [
    [31536000, 'year'],
    [2592000, 'month'],
    [604800, 'week'],
    [86400, 'day'],
    [3600, 'hour'],
    [60, 'minute'],
  ];
  for (const [secs, label] of steps) {
    if (seconds >= secs) {
      const n = Math.floor(seconds / secs);
      return `${n} ${label}${n > 1 ? 's' : ''} ago`;
    }
  }
  return 'just now';
}

function metaLine(v: Video): string {
  const parts: string[] = [];
  if (v.author) parts.push(v.author);
  const ago = timeAgo(v.uploaded, v.uploadedDate);
  if (ago) parts.push(ago);
  return parts.join(' · ');
}

let reloadTimer: number | undefined;
onMounted(() => {
  void loadTrending();
  window.addEventListener(
    'online',
    () => {
      window.clearTimeout(reloadTimer);
      reloadTimer = window.setTimeout(() => void loadTrending(), 800);
    },
    { once: true },
  );
});

onBeforeUnmount(() => {
  window.clearTimeout(reloadTimer);
  window.clearTimeout(loadWatchdog);
});
</script>

<template>
  <div class="watchPage">
    <!-- ============ player ============ -->
    <div v-if="watchingId" class="playerStage" role="dialog" aria-label="Video player">
      <div ref="windowEl" class="playerWindow">
        <div v-if="watchLoading" class="loadBar" aria-hidden="true"></div>

        <iframe
          :key="iframeKey"
          class="playerFrame"
          :src="embedUrl"
          :title="playerTitle"
          allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
          referrerpolicy="strict-origin-when-cross-origin"
          allowfullscreen
          @load="onEmbedLoad"
        ></iframe>

        <div class="playerTab">
          <div class="playerInfo">
            <button
              class="playerAction"
              type="button"
              aria-label="Back to videos"
              title="Back"
              @click="closeWatch"
            >
              <ArrowLeft aria-hidden="true" />
            </button>
            <img v-if="playerThumb" class="playerIcon" :src="playerThumb" alt="" />
            <span v-else class="playerIcon placeholder" aria-hidden="true">
              <Play />
            </span>
            <span class="playerName">{{ playerTitle }}</span>
          </div>

          <div class="playerActions">
            <button
              class="playerAction"
              type="button"
              aria-label="Fullscreen"
              title="Fullscreen"
              @click="enterFullscreen"
            >
              <Maximize aria-hidden="true" />
            </button>
            <button
              class="playerAction"
              type="button"
              aria-label="Reload video"
              title="Reload"
              @click="reloadWatch"
            >
              <RefreshCw aria-hidden="true" :class="{ spinning: watchLoading }" />
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- ============ browse ============ -->
    <div v-else class="browseView">
      <form class="searchWrap" role="search" @submit.prevent="runSearch">
        <SearchIcon class="searchIcon" aria-hidden="true" />
        <label class="visuallyHidden" for="watchSearch">Search videos</label>
        <input
          id="watchSearch"
          v-model="searchInput"
          type="search"
          placeholder="Search for videos..."
          autocomplete="off"
        />
      </form>

      <p v-if="loading" class="statusLine" role="status">Loading…</p>
      <p v-else-if="loadError" class="pageError" role="alert">
        <TriangleAlert aria-hidden="true" />
        {{ loadError }}
        <button class="retryBtn" type="button" @click="loadTrending">Retry</button>
      </p>

      <div v-if="!loading" class="videoGrid" aria-label="Videos">
        <button
          v-for="v in shownVideos"
          :key="v.videoId"
          class="videoCard"
          type="button"
          @click="openWatch(v.videoId, { title: v.title, thumbnail: v.thumbnail })"
        >
          <span class="thumb">
            <img :src="v.thumbnail" alt="" loading="lazy" draggable="false" />
            <span v-if="v.duration" class="duration">{{ formatDuration(v.duration) }}</span>
          </span>
          <span class="cardText">
            <span class="cardName">{{ v.title }}</span>
            <span class="cardMeta">{{ metaLine(v) }}</span>
          </span>
        </button>
      </div>

      <button
        v-if="!loading && !loadError && videos.length > 0 && hasMore"
        class="loadMore"
        type="button"
        :disabled="moreLoading"
        @click="loadMore"
      >
        {{ moreLoading ? 'loading…' : 'load more...' }}
      </button>

      <p v-if="!loading && !loadError && videos.length === 0" class="statusLine">
        Nothing here yet — try a search.
      </p>
    </div>
  </div>
</template>

<style scoped>
.watchPage {
  position: relative;
  flex: 1;
  min-width: 0;
  min-height: 0;
  overflow-y: auto;
  scrollbar-width: thin;
  scrollbar-color: var(--sg-surface-hover) transparent;
  box-sizing: border-box;
  padding: 22px clamp(12px, 3vw, 32px) 36px;
  animation: fadeIn 200ms ease-out both;
}

.watchPage::-webkit-scrollbar {
  width: 8px;
}

.watchPage::-webkit-scrollbar-thumb {
  background: var(--sg-surface-hover);
  border-radius: 4px;
}

/* ---------- player: same window + bottom tab as the cloud apps ---------- */

.playerStage {
  position: absolute;
  inset: 0;
  z-index: 1;
  box-sizing: border-box;
  padding: 5rem;
  overflow: hidden;
  background: transparent;
}

.playerWindow {
  position: relative;
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  min-width: 0;
  min-height: 0;
  box-sizing: border-box;
  overflow: hidden;
  border: 2px solid var(--sg-border);
  border-radius: 12px;
  background: var(--sg-surface);
}

.playerFrame {
  display: block;
  flex: 1;
  min-width: 0;
  min-height: 0;
  width: 100%;
  border: 0;
  background: #000;
}

.playerTab {
  display: flex;
  flex: 0 0 48px;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  box-sizing: border-box;
  padding: 0 8px 0 12px;
  border-top: 2px solid var(--sg-border);
  background: var(--sg-surface);
  color: var(--sg-text);
}

.playerInfo {
  display: flex;
  align-items: center;
  min-width: 0;
  gap: 10px;
}

.playerIcon {
  width: 28px;
  height: 28px;
  flex: 0 0 auto;
  border-radius: 6px;
  object-fit: cover;
}

.playerIcon.placeholder {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: var(--sg-surface-raised);
  color: var(--sg-text-muted);
}

.playerIcon.placeholder :deep(svg) {
  width: 13px;
  height: 13px;
}

.playerName {
  overflow: hidden;
  font-size: 14px;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.playerActions {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  gap: 4px;
}

.playerAction {
  display: inline-flex;
  width: 36px;
  height: 36px;
  align-items: center;
  justify-content: center;
  padding: 0;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: var(--sg-text-soft);
  cursor: pointer;
}

.playerAction:hover {
  background: var(--sg-surface-hover);
  color: var(--sg-text);
}

.playerAction:focus-visible {
  outline: 2px solid var(--sg-accent-light);
  outline-offset: 2px;
}

.playerAction :deep(svg) {
  width: 18px;
  height: 18px;
}

.loadBar {
  position: absolute;
  top: 0;
  left: 0;
  z-index: 2;
  width: 100%;
  height: 3px;
  overflow: hidden;
  border-radius: 999px;
}

.loadBar::after {
  content: '';
  position: absolute;
  top: 0;
  left: -40%;
  width: 40%;
  height: 100%;
  border-radius: 999px;
  background: var(--sg-accent);
  animation: slide 1s ease-in-out infinite;
}

.spinning {
  animation: spin 0.9s linear infinite;
}

/* ---------- browse ---------- */

.browseView {
  width: 100%;
  max-width: 1400px;
  margin: 0 auto;
}

.searchWrap {
  display: flex;
  align-items: center;
  gap: 10px;
  box-sizing: border-box;
  height: 48px;
  padding: 0 16px;
  margin-bottom: 26px;
  border: 2px solid var(--sg-border);
  border-radius: 14px;
  background: var(--sg-surface-raised);
  box-shadow: 0 6px 16px rgba(0, 0, 0, 0.22);
  transition: border-color 0.15s, box-shadow 0.15s;
}

.searchWrap:focus-within {
  border-color: var(--sg-accent);
  box-shadow:
    0 0 0 3px color-mix(in srgb, var(--sg-accent) 28%, transparent),
    0 6px 16px rgba(0, 0, 0, 0.22);
}

.searchIcon {
  flex: 0 0 auto;
  width: 18px;
  height: 18px;
  color: var(--sg-text-muted);
}

.searchWrap input {
  flex: 1;
  min-width: 0;
  border: 0;
  background: transparent;
  color: var(--sg-text);
  font-family: inherit;
  font-size: 15px;
}

.searchWrap input:focus {
  outline: none;
}

.searchWrap input::placeholder {
  color: var(--sg-text-muted);
}

.videoGrid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
  gap: 18px;
  width: 100%;
}

.loadMore {
  display: block;
  margin: 28px auto 0;
  padding: 8px 20px;
  border: 0;
  background: transparent;
  color: var(--sg-text-muted);
  font-family: inherit;
  font-size: 14px;
  cursor: pointer;
  transition: color 0.15s;
}

.loadMore:hover:not(:disabled),
.loadMore:focus-visible {
  color: var(--sg-text);
  outline: none;
}

.loadMore:disabled {
  cursor: default;
  opacity: 0.6;
}

.videoCard {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--sg-text);
  font-family: inherit;
  text-align: left;
  cursor: pointer;
}

.thumb {
  position: relative;
  display: block;
  aspect-ratio: 16 / 9;
  overflow: hidden;
  border: 2px solid var(--sg-border);
  border-radius: 12px;
  background: var(--sg-surface-raised);
  transition: border-color 0.16s ease-out, box-shadow 0.16s ease-out, transform 0.16s ease-out;
}

.thumb img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.duration {
  position: absolute;
  right: 8px;
  bottom: 8px;
  padding: 2px 6px;
  border-radius: 6px;
  background: rgb(8 6 22 / 85%);
  color: var(--sg-text);
  font-size: 11.5px;
  font-weight: 600;
  letter-spacing: 0.02em;
}

.videoCard:hover .thumb,
.videoCard:focus-visible .thumb {
  border-color: var(--sg-accent);
  box-shadow: 0 10px 22px var(--sg-shadow-strong);
  transform: translateY(-2px);
}

.videoCard:focus-visible {
  outline: none;
}

.cardText {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.cardName {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  overflow: hidden;
  color: var(--sg-text);
  font-size: 14px;
  font-weight: 600;
  line-height: 1.35;
}

.cardMeta {
  overflow: hidden;
  color: var(--sg-text-muted);
  font-size: 12.5px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.statusLine,
.pageError {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  margin: 40px auto;
  color: var(--sg-text-muted);
  text-align: center;
}

.pageError {
  color: var(--sg-accent-light);
  flex-wrap: wrap;
}

.pageError svg {
  flex: 0 0 auto;
  width: 18px;
  height: 18px;
}

.retryBtn {
  padding: 6px 14px;
  border: 2px solid var(--sg-accent);
  border-radius: 9px;
  background: var(--sg-accent);
  color: var(--sg-text);
  font-family: inherit;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
}

.visuallyHidden {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}

@keyframes fadeIn {
  from {
    opacity: 0;
  }

  to {
    opacity: 1;
  }
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}

@keyframes slide {
  to {
    left: 100%;
  }
}

@media (prefers-reduced-motion: reduce) {
  .watchPage {
    animation: none;
  }

  .thumb {
    transition: none;
  }

  .thumb:hover,
  .thumb:focus-visible {
    transform: none;
  }

  .spinning,
  .loadBar::after {
    animation: none;
  }

  .loadBar::after {
    left: 0;
    width: 100%;
    opacity: 0.6;
  }
}

@media (max-width: 768px) {
  .playerStage {
    padding: 10px;
  }
}
</style>
