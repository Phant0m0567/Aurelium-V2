<script setup lang="ts">
import { computed, nextTick, onMounted, ref } from 'vue';
import {
  ArrowLeft,
  Clock3,
  Heart,
  ListPlus,
  Plus,
  Search,
  Trash2,
  TriangleAlert,
  X,
} from '@lucide/vue';
import MusicTrackRow from '@/components/MusicTrackRow.vue';
import {
  createPlaylist,
  currentTrack,
  deletePlaylist,
  itunesChart,
  itunesSearch,
  music,
  playTracks,
  removeFromPlaylist,
  trackKey,
  type Track,
} from '@/js/music';

type Tab = 'home' | 'discover' | 'liked' | 'history' | 'playlists';

const TABS: { id: Tab; label: string }[] = [
  { id: 'home', label: 'Home' },
  { id: 'discover', label: 'Discover' },
  { id: 'liked', label: 'Liked' },
  { id: 'history', label: 'History' },
  { id: 'playlists', label: 'Playlists' },
];

const GENRES = [
  'Pop',
  'Hip-Hop',
  'Rock',
  'Country',
  'Electronic',
  'R&B/Soul',
  'Latin',
  'Indie',
  'K-Pop',
  'Holiday',
];

const tab = ref<Tab>('home');
const tabEls: Record<string, HTMLElement | null> = {};

function setTabRef(id: string, el: unknown) {
  tabEls[id] = (el as HTMLElement | null) ?? null;
}

function onTabKeydown(e: KeyboardEvent) {
  if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
  e.preventDefault();
  const ids = TABS.map((t) => t.id);
  const current = ids.indexOf(tab.value);
  const delta = e.key === 'ArrowRight' ? 1 : -1;
  const targetId = ids[(current + delta + ids.length) % ids.length]!;
  tab.value = targetId;
  void nextTick(() => tabEls[targetId]?.focus());
}

/* ------------------------------ search ------------------------------ */

const searchInput = ref('');
const results = ref<Track[]>([]);
const resultsLoading = ref(false);
const resultsError = ref('');
const resultsQuery = ref('');
let searchToken = 0;

function onSearchSubmit() {
  runSearch(searchInput.value);
}

function clearSearch() {
  searchInput.value = '';
}

async function runSearch(query: string) {
  const q = query.trim();
  if (!q || resultsLoading.value) return;
  const token = ++searchToken;
  tab.value = 'discover';
  resultsQuery.value = q;
  resultsLoading.value = true;
  resultsError.value = '';
  results.value = [];
  try {
    const found = await itunesSearch(q);
    if (token !== searchToken) return;
    results.value = found;
  } catch {
    if (token !== searchToken) return;
    resultsError.value = 'Search failed right now.';
  } finally {
    if (token === searchToken) resultsLoading.value = false;
  }
}

/* ----------------------------- trending ----------------------------- */

const trending = ref<Track[]>([]);
const trendingLoading = ref(false);
const trendingError = ref('');
let trendingToken = 0;

async function loadTrending() {
  if (trendingLoading.value || trending.value.length) return;
  const token = ++trendingToken;
  trendingLoading.value = true;
  trendingError.value = '';
  try {
    const chart = await itunesChart();
    if (token !== trendingToken) return;
    trending.value = chart;
  } catch {
    if (token !== trendingToken) return;
    trendingError.value = 'Trending songs failed to load.';
  } finally {
    if (token === trendingToken) trendingLoading.value = false;
  }
}

onMounted(() => {
  void loadTrending();
});

/* ------------------------------ playing ----------------------------- */

const currentKey = computed(() => {
  const t = currentTrack();
  return t ? trackKey(t) : '';
});

function playFrom(list: Track[], index: number, source: string) {
  playTracks(list, index, source);
}

const likedTracks = computed(() => music.liked);
const historyTracks = computed(() => music.history.map((h) => h.track));

/* ----------------------------- playlists ---------------------------- */

const newPlaylistName = ref('');
const openPlaylistId = ref<string | null>(null);

const openPlaylistTracks = computed(() => {
  const id = openPlaylistId.value;
  if (!id) return [];
  return music.playlists.find((p) => p.id === id)?.tracks ?? [];
});

const openPlaylistName = computed(() => {
  const id = openPlaylistId.value;
  if (!id) return '';
  return music.playlists.find((p) => p.id === id)?.name ?? '';
});

const openPlaylistMeta = computed(() => {
  const id = openPlaylistId.value;
  if (!id) return '';
  const playlist = music.playlists.find((p) => p.id === id);
  if (!playlist) return '';
  const count = playlist.tracks.length;
  return `${count} ${count === 1 ? 'track' : 'tracks'} · ${fmtDate(playlist.createdAt)}`;
});

function onCreatePlaylist() {
  const name = newPlaylistName.value.trim();
  if (!name) return;
  const playlist = createPlaylist(name);
  newPlaylistName.value = '';
  openPlaylistId.value = playlist.id;
}

function removeFromOpen(key: string) {
  const id = openPlaylistId.value;
  if (id) removeFromPlaylist(id, key);
}

function playFromOpen(index: number) {
  const id = openPlaylistId.value;
  if (!id) return;
  const playlist = music.playlists.find((p) => p.id === id);
  if (playlist) playTracks(playlist.tracks, index, `Playlist: ${playlist.name}`);
}

function deleteOpenPlaylist() {
  const id = openPlaylistId.value;
  if (!id) return;
  const playlist = music.playlists.find((p) => p.id === id);
  const name = playlist ? `"${playlist.name}"` : 'this playlist';
  if (window.confirm(`Delete ${name}?`)) {
    deletePlaylist(id);
    openPlaylistId.value = null;
  }
}

function fmtDate(ts: number): string {
  return new Date(ts).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}
</script>

<template>
  <div class="musicPage">
    <div class="musicTop">
      <div class="tabsScroll">
        <div class="tabs" role="tablist" aria-label="Music sections" @keydown="onTabKeydown">
          <button
            v-for="t in TABS"
            :key="t.id"
            :id="`music-tab-${t.id}`"
            :ref="(el) => setTabRef(t.id, el)"
            class="tab"
            :class="{ active: tab === t.id }"
            type="button"
            role="tab"
            :aria-selected="tab === t.id"
            :tabindex="tab === t.id ? 0 : -1"
            @click="tab = t.id"
          >
            {{ t.label }}
          </button>
        </div>
      </div>

      <form class="searchForm" role="search" @submit.prevent="onSearchSubmit">
        <Search class="searchIcon" aria-hidden="true" />
        <label class="visuallyHidden" for="musicSearch">Search music</label>
        <input
          id="musicSearch"
          v-model="searchInput"
          type="text"
          placeholder="Search for tracks, artists, albums…"
          autocomplete="off"
        />
        <button
          v-if="searchInput"
          class="clearBtn"
          type="button"
          aria-label="Clear search"
          @click="clearSearch"
        >
          <X aria-hidden="true" />
        </button>
      </form>
    </div>

    <!-- Home -->
    <section v-if="tab === 'home'" class="tabPanel" role="tabpanel" aria-labelledby="music-tab-home">
      <div class="hero">
        <p class="kicker">Listen</p>
        <h1 class="heroTitle">Music</h1>
        <p class="heroSub">Choose a track, keep the queue going, or search for something else.</p>
      </div>

      <h2 class="sectionTitle">Trending Songs</h2>

      <div v-if="trendingLoading" class="trackGrid" aria-hidden="true">
        <div
          v-for="i in 10"
          :key="i"
          class="skeletonRow"
          :style="{ animationDelay: `${(i % 10) * 90}ms` }"
        ></div>
      </div>

      <div v-else-if="trendingError" class="pageError" role="alert">
        <TriangleAlert aria-hidden="true" />
        {{ trendingError }}
        <button class="retryBtn" type="button" @click="loadTrending">Retry</button>
      </div>

      <div v-else-if="trending.length" class="trackGrid">
        <MusicTrackRow
          v-for="(t, i) in trending"
          :key="trackKey(t)"
          :track="t"
          :active="trackKey(t) === currentKey"
          @play="playFrom(trending, i, 'Trending')"
        />
      </div>
    </section>

    <!-- Discover -->
    <section
      v-else-if="tab === 'discover'"
      class="tabPanel"
      role="tabpanel"
      aria-labelledby="music-tab-discover"
    >
      <h2 class="sectionTitle">Discover</h2>

      <div class="chips" role="group" aria-label="Genres">
        <button
          v-for="g in GENRES"
          :key="g"
          class="chip"
          :class="{ active: resultsQuery === g }"
          type="button"
          @click="runSearch(g)"
        >
          {{ g }}
        </button>
      </div>

      <div v-if="resultsLoading" class="trackGrid" aria-hidden="true">
        <div
          v-for="i in 8"
          :key="i"
          class="skeletonRow"
          :style="{ animationDelay: `${(i % 8) * 90}ms` }"
        ></div>
      </div>

      <div v-else-if="resultsError" class="pageError" role="alert">
        <TriangleAlert aria-hidden="true" />
        {{ resultsError }}
        <button class="retryBtn" type="button" @click="runSearch(resultsQuery)">Retry</button>
      </div>

      <template v-else-if="results.length">
        <h3 class="subTitle">Results for “{{ resultsQuery }}”</h3>
        <div class="trackGrid">
          <MusicTrackRow
            v-for="(t, i) in results"
            :key="trackKey(t)"
            :track="t"
            :active="trackKey(t) === currentKey"
            @play="playFrom(results, i, `Search: ${resultsQuery}`)"
          />
        </div>
      </template>

      <p v-else class="emptyLine">Pick a genre above or search for an artist, track or album.</p>
    </section>

    <!-- Liked -->
    <section
      v-else-if="tab === 'liked'"
      class="tabPanel"
      role="tabpanel"
      aria-labelledby="music-tab-liked"
    >
      <h2 class="sectionTitle">Liked</h2>

      <div v-if="likedTracks.length" class="trackGrid">
        <MusicTrackRow
          v-for="(t, i) in likedTracks"
          :key="trackKey(t)"
          :track="t"
          :active="trackKey(t) === currentKey"
          @play="playFrom(likedTracks, i, 'Liked')"
        />
      </div>

      <div v-else class="emptyState">
        <span class="emptyIcon" aria-hidden="true"><Heart /></span>
        <p>Tracks you like will show up here</p>
      </div>
    </section>

    <!-- History -->
    <section
      v-else-if="tab === 'history'"
      class="tabPanel"
      role="tabpanel"
      aria-labelledby="music-tab-history"
    >
      <h2 class="sectionTitle">History</h2>

      <div v-if="historyTracks.length" class="trackGrid">
        <MusicTrackRow
          v-for="(entry, i) in music.history"
          :key="`${entry.at}-${trackKey(entry.track)}`"
          :track="entry.track"
          :active="trackKey(entry.track) === currentKey"
          @play="playFrom(historyTracks, i, 'History')"
        />
      </div>

      <div v-else class="emptyState">
        <span class="emptyIcon" aria-hidden="true"><Clock3 /></span>
        <p>Nothing here yet — play something!</p>
      </div>
    </section>

    <!-- Playlists -->
    <section
      v-else
      class="tabPanel"
      role="tabpanel"
      aria-labelledby="music-tab-playlists"
    >
      <template v-if="!openPlaylistId">
        <h2 class="sectionTitle">Playlists</h2>

        <form class="playlistForm" @submit.prevent="onCreatePlaylist">
          <label class="visuallyHidden" for="newPlaylistName">New playlist name</label>
          <input
            id="newPlaylistName"
            v-model="newPlaylistName"
            type="text"
            placeholder="New playlist name"
            autocomplete="off"
          />
          <button
            class="createBtn"
            type="submit"
            aria-label="Create playlist"
            :disabled="!newPlaylistName.trim()"
          >
            <Plus aria-hidden="true" />
          </button>
        </form>

        <div v-if="music.playlists.length" class="playlistGrid">
          <button
            v-for="p in music.playlists"
            :key="p.id"
            class="playlistCard"
            type="button"
            @click="openPlaylistId = p.id"
          >
            <span class="playlistName">{{ p.name }}</span>
            <span class="playlistMeta">
              {{ p.tracks.length }} {{ p.tracks.length === 1 ? 'track' : 'tracks' }} ·
              {{ fmtDate(p.createdAt) }}
            </span>
          </button>
        </div>

        <div v-else class="emptyState">
          <span class="emptyIcon" aria-hidden="true"><ListPlus /></span>
          <p>No playlists yet — create one above</p>
        </div>
      </template>

      <template v-else>
        <div class="playlistHeader">
          <button
            class="backBtn"
            type="button"
            aria-label="Back to playlists"
            title="Back"
            @click="openPlaylistId = null"
          >
            <ArrowLeft aria-hidden="true" />
          </button>
          <div class="playlistHeading">
            <h2 class="sectionTitle">{{ openPlaylistName }}</h2>
            <span class="playlistMeta">{{ openPlaylistMeta }}</span>
          </div>
          <button
            class="dangerBtn"
            type="button"
            aria-label="Delete playlist"
            title="Delete playlist"
            @click="deleteOpenPlaylist"
          >
            <Trash2 aria-hidden="true" />
          </button>
        </div>

        <div v-if="openPlaylistTracks.length" class="trackGrid">
          <div v-for="(t, i) in openPlaylistTracks" :key="trackKey(t)" class="playlistRow">
            <MusicTrackRow
              class="playlistRowTrack"
              :track="t"
              :active="trackKey(t) === currentKey"
              @play="playFromOpen(i)"
            />
            <button
              class="removeBtn"
              type="button"
              :aria-label="`Remove ${t.title} from playlist`"
              title="Remove from playlist"
              @click="removeFromOpen(trackKey(t))"
            >
              <Trash2 aria-hidden="true" />
            </button>
          </div>
        </div>

        <p v-else class="emptyLine">This playlist is empty — add tracks with the + button on any song.</p>
      </template>
    </section>
  </div>
</template>

<style scoped>
.musicPage {
  position: relative;
  flex: 1;
  min-width: 0;
  min-height: 0;
  overflow-y: auto;
  box-sizing: border-box;
  padding: 0 clamp(12px, 3vw, 32px) 48px;
  scrollbar-width: thin;
  scrollbar-color: var(--sg-surface-raised) transparent;
  animation: fadeIn 200ms ease-out both;
}

.musicPage::-webkit-scrollbar {
  width: 8px;
}

.musicPage::-webkit-scrollbar-thumb {
  border-radius: 999px;
  background: var(--sg-surface-raised);
}

.musicPage::-webkit-scrollbar-track {
  background: transparent;
}

/* ------------------------------ top bar ----------------------------- */

.musicTop {
  position: sticky;
  top: 0;
  z-index: 10;
  display: flex;
  flex-direction: column;
  gap: 10px;
  box-sizing: border-box;
  padding: 16px 0 12px;
  border-bottom: 1px solid color-mix(in srgb, var(--sg-border) 60%, transparent);
  background: color-mix(in srgb, var(--sg-page-bg) 82%, transparent);
  backdrop-filter: blur(14px);
  -webkit-backdrop-filter: blur(14px);
}

.tabsScroll {
  overflow-x: auto;
  scrollbar-width: none;
  -ms-overflow-style: none;
}

.tabsScroll::-webkit-scrollbar {
  display: none;
}

.tabs {
  display: inline-flex;
  gap: 4px;
  box-sizing: border-box;
  margin: 0 auto;
  padding: 4px;
  border: 1px solid var(--sg-border);
  border-radius: 999px;
  background: var(--sg-surface);
}

.tab {
  flex: 0 0 auto;
  min-height: 38px;
  padding: 0 16px;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: var(--sg-text-muted);
  font-family: inherit;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 0.15s ease-out, color 0.15s ease-out;
}

.tab:hover {
  color: var(--sg-text);
}

.tab:focus-visible {
  outline: 2px solid var(--sg-accent-light);
  outline-offset: -2px;
}

.tab.active,
.tab.active:hover {
  background: var(--sg-accent);
  color: var(--sg-page-bg);
}

.searchForm {
  display: flex;
  align-items: center;
  gap: 10px;
  box-sizing: border-box;
  width: 100%;
  height: 48px;
  padding: 0 8px 0 16px;
  border: 1px solid var(--sg-border);
  border-radius: 999px;
  background: var(--sg-surface);
  box-shadow: 0 6px 16px var(--sg-shadow-soft);
  transition: border-color 0.15s ease-out, box-shadow 0.15s ease-out;
}

.searchForm:focus-within {
  border-color: color-mix(in srgb, var(--sg-accent) 45%, var(--sg-border));
  box-shadow: 0 6px 16px var(--sg-shadow-soft);
}

.searchIcon {
  flex: 0 0 auto;
  width: 18px;
  height: 18px;
  color: var(--sg-text-muted);
}

.searchForm input {
  flex: 1;
  min-width: 0;
  border: 0;
  background: transparent;
  color: var(--sg-text);
  font-family: inherit;
  font-size: 14px;
}

.searchForm input:focus {
  outline: none;
}

.searchForm input::placeholder {
  color: var(--sg-text-muted);
}

.clearBtn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: 0 0 auto;
  width: 36px;
  height: 36px;
  padding: 0;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: var(--sg-text-muted);
  cursor: pointer;
  transition: background-color 0.15s ease-out, color 0.15s ease-out;
}

.clearBtn:hover {
  background: var(--sg-surface-hover);
  color: var(--sg-text);
}

.clearBtn:focus-visible {
  outline: 2px solid var(--sg-accent-light);
  outline-offset: -2px;
}

.clearBtn :deep(svg) {
  width: 15px;
  height: 15px;
}

/* -------------------------------- hero ------------------------------ */

.hero {
  padding: 30px 0 26px;
}

.kicker {
  margin: 0 0 6px;
  color: var(--sg-text-muted);
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.22em;
  text-transform: uppercase;
}

.heroTitle {
  margin: 0 0 8px;
  color: var(--sg-text);
  font-size: clamp(32px, 6vw, 38px);
  font-weight: 800;
  letter-spacing: -0.01em;
  line-height: 1.1;
}

.heroSub {
  margin: 0;
  color: var(--sg-text-muted);
  font-size: 14px;
  line-height: 1.5;
}

/* ------------------------------ sections ---------------------------- */

.tabPanel {
  animation: fadeIn 180ms ease-out both;
}

.sectionTitle {
  margin: 4px 0 14px;
  color: var(--sg-text);
  font-size: 18px;
  font-weight: 700;
}

.subTitle {
  margin: 18px 0 10px;
  color: var(--sg-text-muted);
  font-size: 14px;
  font-weight: 600;
}

.trackGrid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 280px), 1fr));
  column-gap: 16px;
  row-gap: 8px;
  width: 100%;
}

.skeletonRow {
  height: 56px;
  border-radius: 10px;
  background: var(--sg-surface);
  animation: pulse 1.4s ease-in-out infinite;
}

.pageError {
  display: flex;
  align-items: center;
  justify-content: center;
  flex-wrap: wrap;
  gap: 8px;
  margin: 40px auto;
  color: var(--sg-accent-light);
  text-align: center;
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
  color: var(--sg-page-bg);
  font-family: inherit;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  transition: opacity 0.15s ease-out;
}

.retryBtn:hover {
  opacity: 0.85;
}

.retryBtn:focus-visible {
  outline: 2px solid var(--sg-accent-light);
  outline-offset: 2px;
}

.emptyLine {
  margin: 36px 0;
  color: var(--sg-text-muted);
  font-size: 13.5px;
  text-align: center;
}

.emptyState {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 14px;
  margin: 56px 0;
  color: var(--sg-text-muted);
  font-size: 13.5px;
  text-align: center;
}

.emptyIcon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 56px;
  height: 56px;
  border: 1px solid var(--sg-border);
  border-radius: 999px;
  background: var(--sg-surface);
  color: var(--sg-text-muted);
}

.emptyIcon :deep(svg) {
  width: 22px;
  height: 22px;
}

/* ------------------------------ discover ---------------------------- */

.chips {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 18px;
}

.chip {
  min-height: 38px;
  padding: 0 16px;
  border: 1px solid var(--sg-border);
  border-radius: 999px;
  background: var(--sg-surface);
  color: var(--sg-text-muted);
  font-family: inherit;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 0.15s ease-out, color 0.15s ease-out, border-color 0.15s ease-out;
}

.chip:hover {
  background: var(--sg-surface-hover);
  color: var(--sg-text);
}

.chip:focus-visible {
  outline: 2px solid var(--sg-accent-light);
  outline-offset: 2px;
}

.chip.active,
.chip.active:hover {
  border-color: var(--sg-accent);
  background: var(--sg-accent);
  color: var(--sg-page-bg);
}

/* ----------------------------- playlists ---------------------------- */

.playlistForm {
  display: flex;
  gap: 8px;
  margin-bottom: 18px;
}

.playlistForm input {
  flex: 1;
  min-width: 0;
  height: 48px;
  box-sizing: border-box;
  padding: 0 16px;
  border: 1px solid var(--sg-border);
  border-radius: 999px;
  background: var(--sg-surface);
  color: var(--sg-text);
  font-family: inherit;
  font-size: 14px;
  transition: border-color 0.15s ease-out;
}

.playlistForm input:focus {
  outline: none;
  border-color: var(--sg-accent);
}

.playlistForm input::placeholder {
  color: var(--sg-text-muted);
}

.createBtn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: 0 0 auto;
  width: 48px;
  height: 48px;
  padding: 0;
  border: 0;
  border-radius: 999px;
  background: var(--sg-accent);
  color: var(--sg-page-bg);
  cursor: pointer;
  transition: opacity 0.15s ease-out;
}

.createBtn:hover:not(:disabled) {
  opacity: 0.85;
}

.createBtn:focus-visible {
  outline: 2px solid var(--sg-accent-light);
  outline-offset: 2px;
}

.createBtn:disabled {
  cursor: default;
  opacity: 0.45;
}

.createBtn :deep(svg) {
  width: 18px;
  height: 18px;
}

.playlistGrid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 240px), 1fr));
  gap: 12px;
}

.playlistCard {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 6px;
  box-sizing: border-box;
  min-height: 76px;
  padding: 14px 16px;
  border: 1px solid var(--sg-border);
  border-radius: 12px;
  background: var(--sg-surface);
  color: var(--sg-text);
  font-family: inherit;
  text-align: left;
  cursor: pointer;
  transition: background-color 0.15s ease-out, border-color 0.15s ease-out;
}

.playlistCard:hover {
  background: var(--sg-surface-hover);
  border-color: color-mix(in srgb, var(--sg-accent) 40%, var(--sg-border));
}

.playlistCard:focus-visible {
  outline: 2px solid var(--sg-accent-light);
  outline-offset: 2px;
}

.playlistName {
  max-width: 100%;
  overflow: hidden;
  font-size: 15px;
  font-weight: 700;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.playlistMeta {
  color: var(--sg-text-muted);
  font-size: 12px;
}

.playlistHeader {
  display: flex;
  align-items: center;
  gap: 12px;
  margin: 4px 0 14px;
}

.playlistHeading {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.playlistHeader .sectionTitle {
  margin: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.backBtn,
.dangerBtn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: 0 0 auto;
  width: 44px;
  height: 44px;
  padding: 0;
  border: 1px solid var(--sg-border);
  border-radius: 10px;
  background: var(--sg-surface);
  color: var(--sg-text-muted);
  cursor: pointer;
  transition: background-color 0.15s ease-out, color 0.15s ease-out;
}

.backBtn:hover,
.dangerBtn:hover {
  background: var(--sg-surface-hover);
  color: var(--sg-text);
}

.backBtn:focus-visible,
.dangerBtn:focus-visible {
  outline: 2px solid var(--sg-accent-light);
  outline-offset: 2px;
}

.backBtn :deep(svg),
.dangerBtn :deep(svg) {
  width: 18px;
  height: 18px;
}

.playlistRow {
  display: flex;
  align-items: stretch;
  gap: 4px;
  min-width: 0;
}

.playlistRowTrack {
  flex: 1;
  min-width: 0;
}

.removeBtn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: 0 0 auto;
  width: 44px;
  border: 0;
  border-radius: 10px;
  background: transparent;
  color: var(--sg-text-muted);
  cursor: pointer;
  opacity: 0;
  transition: background-color 0.15s ease-out, color 0.15s ease-out, opacity 0.15s ease-out;
}

.playlistRow:hover .removeBtn,
.playlistRow:focus-within .removeBtn {
  opacity: 1;
}

.removeBtn:hover {
  background: var(--sg-surface-hover);
  color: var(--sg-text);
}

.removeBtn:focus-visible {
  opacity: 1;
  outline: 2px solid var(--sg-accent-light);
  outline-offset: -2px;
}

.removeBtn :deep(svg) {
  width: 16px;
  height: 16px;
}

@media (hover: none) {
  .removeBtn {
    opacity: 1;
  }
}

/* ------------------------------ motion ------------------------------ */

@keyframes fadeIn {
  from {
    opacity: 0;
  }

  to {
    opacity: 1;
  }
}

@keyframes pulse {
  0%,
  100% {
    opacity: 1;
  }

  50% {
    opacity: 0.45;
  }
}

@media (prefers-reduced-motion: reduce) {
  .musicPage,
  .tabPanel {
    animation: none;
  }

  .skeletonRow {
    animation: none;
    opacity: 0.6;
  }

  .tab,
  .chip,
  .retryBtn,
  .createBtn,
  .playlistCard,
  .backBtn,
  .dangerBtn,
  .removeBtn,
  .clearBtn,
  .searchForm {
    transition: none;
  }
}

/* ----------------------------- responsive --------------------------- */

@media (max-width: 767.98px) {
  .musicTop {
    padding-top: 12px;
  }

  .hero {
    padding: 22px 0 20px;
  }

  .playlistHeader {
    gap: 8px;
  }
}
</style>
