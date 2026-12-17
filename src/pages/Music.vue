<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { ArrowLeft, TriangleAlert } from '@lucide/vue';
import MusicPlayer from '@/components/MusicPlayer.vue';
import MusicTrackRow from '@/components/MusicTrackRow.vue';
import SearchBar from '@/components/SearchBar.vue';
import {
  closePlayer,
  currentTrack,
  isFollowing,
  playTracks,
  tidalAlbum,
  tidalArtist,
  tidalChart,
  tidalSearch,
  toggleFollow,
  trackKey,
  type Album,
  type Artist,
  type Track,
} from '@/js/music';

type ViewId = 'home' | 'search' | 'album' | 'artist';
type Category = 'tracks' | 'albums' | 'artists';

const view = ref<ViewId>('home');
const searchCategory = ref<Category>('tracks');
const viewStack: { view: ViewId; searchCategory: Category }[] = [];

function pushView() {
  viewStack.push({ view: view.value, searchCategory: searchCategory.value });
}

function goBack() {
  const prev = viewStack.pop();
  if (!prev) return;
  view.value = prev.view;
  searchCategory.value = prev.searchCategory;
}

const searchInput = ref('');
const searchQuery = ref('');
const searchResults = ref<{ tracks: Track[]; albums: Album[]; artists: Artist[] }>({
  tracks: [],
  albums: [],
  artists: [],
});
const searchLoading = ref(false);
const searchError = ref('');
let searchToken = 0;

function onSearchSubmit() {
  const q = searchInput.value.trim();
  if (!q) return;
  pushView();
  view.value = 'search';
  searchCategory.value = 'tracks';
  void runSearch(q);
}

async function runSearch(query: string) {
  const q = query.trim();
  if (!q) return;
  const token = ++searchToken;
  searchQuery.value = q;
  searchLoading.value = true;
  searchError.value = '';
  searchResults.value = { tracks: [], albums: [], artists: [] };
  try {
    const { tracks, albums, artists } = await tidalSearch(q);
    if (token !== searchToken) return;
    searchResults.value = { tracks, albums, artists };
  } catch {
    if (token !== searchToken) return;
    searchError.value = 'Search failed right now.';
  } finally {
    if (token === searchToken) searchLoading.value = false;
  }
}

function retrySearch() {
  void runSearch(searchQuery.value);
}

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
    const chart = await tidalChart();
    if (token !== trendingToken) return;
    trending.value = chart;
  } catch {
    if (token !== trendingToken) return;
    trendingError.value = 'Trending songs failed to load.';
  } finally {
    if (token === trendingToken) trendingLoading.value = false;
  }
}

const albumDetail = ref<{
  album: Album | null
  tracks: Track[]
  loading: boolean
  error: string
}>({ album: null, tracks: [], loading: false, error: '' });
let albumToken = 0;

async function openAlbum(album: Album) {
  pushView();
  view.value = 'album';
  const token = ++albumToken;
  albumDetail.value = { album, tracks: [], loading: true, error: '' };
  try {
    const { tracks, ...albumData } = await tidalAlbum(album.id);
    if (token !== albumToken) return;
    albumDetail.value = { album: albumData, tracks, loading: false, error: '' };
  } catch {
    if (token !== albumToken) return;
    albumDetail.value = { album, tracks: [], loading: false, error: 'Failed to load album tracks.' };
  }
}

function retryAlbum() {
  const album = albumDetail.value.album;
  if (album) void openAlbum(album);
}

const artistDetail = ref<{
  artist: Artist | null
  tracks: Track[]
  albums: Album[]
  loading: boolean
  error: string
}>({ artist: null, tracks: [], albums: [], loading: false, error: '' });
let artistToken = 0;

async function openArtist(artist: Artist) {
  pushView();
  view.value = 'artist';
  const token = ++artistToken;
  artistDetail.value = { artist, tracks: [], albums: [], loading: true, error: '' };
  try {
    const { tracks, albums, ...artistData } = await tidalArtist(artist.id);
    if (token !== artistToken) return;
    artistDetail.value = { artist: artistData, tracks, albums, loading: false, error: '' };
  } catch {
    if (token !== artistToken) return;
    artistDetail.value = { artist, tracks: [], albums: [], loading: false, error: 'Failed to load artist.' };
  }
}

function retryArtist() {
  const artist = artistDetail.value.artist;
  if (artist) void openArtist(artist);
}

function albumMeta(album: Album): string {
  const parts: string[] = [];
  if (album.artist) parts.push(album.artist);
  if (album.year) parts.push(album.year);
  parts.push(album.type);
  return parts.join(' • ');
}

function albumDetailMeta(album: Album, trackCount: number): string {
  const parts: string[] = [];
  if (album.artist) parts.push(album.artist);
  if (album.year) parts.push(album.year);
  parts.push(`${trackCount} ${trackCount === 1 ? 'track' : 'tracks'}`);
  parts.push(album.type);
  return parts.join(' • ');
}

function followersText(followers: number | null): string {
  return typeof followers === 'number' && followers > 0
    ? `${followers.toLocaleString()} followers`
    : '';
}

function hashName(name: string): number {
  let h = 0;
  for (let i = 0; i < name.length; i++) {
    h = (Math.imul(h, 31) + name.charCodeAt(i)) | 0;
  }
  return Math.abs(h);
}

function artistGradient(name: string): string {
  const h = hashName(name);
  return `linear-gradient(135deg, hsl(${h % 360}, 40%, 30%), hsl(${(h + 40) % 360}, 40%, 20%))`;
}

function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return '?';
  const first = words[0]![0] ?? '';
  const last = words.length > 1 ? words[words.length - 1]![0] ?? '' : '';
  return (first + last).toUpperCase() || '?';
}

function isArtistFollowed(artistId: string): boolean {
  return isFollowing(artistId);
}

function onFollow(artist: Artist) {
  toggleFollow(artist.id);
}

const currentKey = computed(() => {
  const t = currentTrack();
  return t ? trackKey(t) : '';
});

onMounted(() => {
  void loadTrending();
});

onBeforeUnmount(() => {
  closePlayer();
});
</script>

<template>
  <div class="musicRoot">
    <div class="musicPage">
    <SearchBar
      class="musicSearch"
      id="musicSearch"
      v-model="searchInput"
      label="Search music"
      placeholder="Search for music..."
      @submit="onSearchSubmit"
    />

    <section v-if="view === 'home'" class="tabPanel">
      <div class="hero">
        <h1 class="heroTitle">Music</h1>
      </div>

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
          @play="playTracks(trending, i)"
        />
      </div>
    </section>

    <section v-else-if="view === 'search'" class="tabPanel">
      <button class="detailBack" type="button" @click="goBack">
        <ArrowLeft aria-hidden="true" />
        <span>Back</span>
      </button>

      <h2 class="sectionTitle">Results for “{{ searchQuery }}”</h2>

      <div class="categoryTabs" role="tablist" aria-label="Search result categories">
        <button
          class="categoryTab"
          :class="{ active: searchCategory === 'tracks' }"
          type="button"
          role="tab"
          :aria-selected="searchCategory === 'tracks'"
          @click="searchCategory = 'tracks'"
        >
          Tracks
        </button>
        <button
          class="categoryTab"
          :class="{ active: searchCategory === 'albums' }"
          type="button"
          role="tab"
          :aria-selected="searchCategory === 'albums'"
          @click="searchCategory = 'albums'"
        >
          Albums
        </button>
        <button
          class="categoryTab"
          :class="{ active: searchCategory === 'artists' }"
          type="button"
          role="tab"
          :aria-selected="searchCategory === 'artists'"
          @click="searchCategory = 'artists'"
        >
          Artists
        </button>
      </div>

      <div v-if="searchLoading" class="trackGrid" aria-hidden="true">
        <div
          v-for="i in 8"
          :key="i"
          class="skeletonRow"
          :style="{ animationDelay: `${(i % 8) * 90}ms` }"
        ></div>
      </div>

      <div v-else-if="searchError" class="pageError" role="alert">
        <TriangleAlert aria-hidden="true" />
        {{ searchError }}
        <button class="retryBtn" type="button" @click="retrySearch">Retry</button>
      </div>

      <template v-else>
        <div v-if="searchCategory === 'tracks'">
          <div v-if="searchResults.tracks.length" class="trackGrid">
            <MusicTrackRow
              v-for="(t, i) in searchResults.tracks"
              :key="trackKey(t)"
              :track="t"
              :active="trackKey(t) === currentKey"
              @play="playTracks(searchResults.tracks, i)"
            />
          </div>
          <p v-else class="emptyLine">No tracks found.</p>
        </div>

        <div v-else-if="searchCategory === 'albums'">
          <div v-if="searchResults.albums.length" class="albumGrid">
            <button
              v-for="a in searchResults.albums"
              :key="a.id"
              class="albumCard"
              type="button"
              :aria-label="`Open album ${a.name} by ${a.artist}`"
              @click="openAlbum(a)"
            >
              <div
                class="albumCover"
                :style="{ backgroundImage: `url(${a.artwork})` }"
                aria-hidden="true"
              ></div>
              <span class="albumTitle">{{ a.name }}</span>
              <span class="albumMeta">{{ albumMeta(a) }}</span>
            </button>
          </div>
          <p v-else class="emptyLine">No albums found.</p>
        </div>

        <div v-else>
          <div v-if="searchResults.artists.length" class="artistGrid">
            <button
              v-for="a in searchResults.artists"
              :key="a.id"
              class="artistCard"
              type="button"
              :aria-label="`Open artist ${a.name}`"
              @click="openArtist(a)"
            >
              <img
                v-if="a.image"
                class="artistAvatarImg"
                :src="a.image"
                alt=""
                loading="lazy"
                draggable="false"
              />
              <span
                v-else
                class="artistAvatar"
                :style="{ background: artistGradient(a.name) }"
                aria-hidden="true"
              >
                {{ initials(a.name) }}
              </span>
              <span class="artistBody">
                <span class="artistName">{{ a.name }}</span>
                <span v-if="followersText(a.followers)" class="artistMeta">{{ followersText(a.followers) }}</span>
              </span>
            </button>
          </div>
          <p v-else class="emptyLine">No artists found.</p>
        </div>
      </template>
    </section>

    <section v-else-if="view === 'album' && albumDetail.album" class="tabPanel">
      <button class="detailBack" type="button" @click="goBack">
        <ArrowLeft aria-hidden="true" />
        <span>Back</span>
      </button>

      <div class="albumHero">
        <img
          :src="albumDetail.album.artwork"
          class="albumHeroCover"
          alt=""
          draggable="false"
        />
        <div class="albumHeroCopy">
          <p class="detailKicker">Album</p>
          <h2 class="detailTitle">{{ albumDetail.album.name }}</h2>
          <p class="detailMeta">
            {{ albumDetailMeta(albumDetail.album, albumDetail.tracks.length || albumDetail.album.trackCount || 0) }}
          </p>
        </div>
      </div>

      <h3 class="sectionLabel">Top songs</h3>

      <div v-if="albumDetail.loading" class="trackStack" aria-hidden="true">
        <div
          v-for="i in 6"
          :key="i"
          class="skeletonRow"
          :style="{ animationDelay: `${(i % 6) * 90}ms` }"
        ></div>
      </div>

      <div v-else-if="albumDetail.error" class="pageError" role="alert">
        <TriangleAlert aria-hidden="true" />
        {{ albumDetail.error }}
        <button class="retryBtn" type="button" @click="retryAlbum">Retry</button>
      </div>

      <div v-else-if="albumDetail.tracks.length" class="trackStack">
        <MusicTrackRow
          v-for="(t, i) in albumDetail.tracks"
          :key="trackKey(t)"
          :track="t"
          :active="trackKey(t) === currentKey"
          @play="playTracks(albumDetail.tracks, i)"
        />
      </div>

      <p v-else class="emptyLine">No tracks available for this album.</p>
    </section>

    <section v-else-if="view === 'artist' && artistDetail.artist" class="tabPanel">
      <button class="detailBack" type="button" @click="goBack">
        <ArrowLeft aria-hidden="true" />
        <span>Back</span>
      </button>

      <div class="artistHero">
        <img
          v-if="artistDetail.artist.image"
          class="artistHeroAvatarImg"
          :src="artistDetail.artist.image"
          alt=""
          draggable="false"
        />
        <span
          v-else
          class="artistHeroAvatar"
          :style="{ background: artistGradient(artistDetail.artist.name) }"
          aria-hidden="true"
        >
          {{ initials(artistDetail.artist.name) }}
        </span>
        <div class="artistHeroCopy">
          <p class="detailKicker">Artist</p>
          <h2 class="detailTitle">{{ artistDetail.artist.name }}</h2>
          <p v-if="followersText(artistDetail.artist.followers)" class="detailMeta">
            {{ followersText(artistDetail.artist.followers) }}
          </p>
          <button
            class="followBtn"
            type="button"
            :aria-pressed="isArtistFollowed(artistDetail.artist.id)"
            @click="onFollow(artistDetail.artist)"
          >
            {{ isArtistFollowed(artistDetail.artist.id) ? 'Following' : 'Follow' }}
          </button>
        </div>
      </div>

      <h3 class="sectionLabel">Top songs</h3>

      <div v-if="artistDetail.loading" class="trackGrid" aria-hidden="true">
        <div
          v-for="i in 8"
          :key="i"
          class="skeletonRow"
          :style="{ animationDelay: `${(i % 8) * 90}ms` }"
        ></div>
      </div>

      <div v-else-if="artistDetail.error" class="pageError" role="alert">
        <TriangleAlert aria-hidden="true" />
        {{ artistDetail.error }}
        <button class="retryBtn" type="button" @click="retryArtist">Retry</button>
      </div>

      <template v-else>
        <div v-if="artistDetail.tracks.length" class="trackGrid">
          <MusicTrackRow
            v-for="(t, i) in artistDetail.tracks"
            :key="trackKey(t)"
            :track="t"
            :active="trackKey(t) === currentKey"
            @play="playTracks(artistDetail.tracks, i)"
          />
        </div>
        <p v-else class="emptyLine">No tracks available for this artist.</p>

        <template v-if="artistDetail.albums.length">
          <h3 class="sectionLabel">Albums</h3>
          <div class="albumGrid">
            <button
              v-for="a in artistDetail.albums"
              :key="a.id"
              class="albumCard"
              type="button"
              :aria-label="`Open album ${a.name} by ${a.artist}`"
              @click="openAlbum(a)"
            >
              <div
                class="albumCover"
                :style="{ backgroundImage: `url(${a.artwork})` }"
                aria-hidden="true"
              ></div>
              <span class="albumTitle">{{ a.name }}</span>
              <span class="albumMeta">{{ albumMeta(a) }}</span>
            </button>
          </div>
        </template>
      </template>
    </section>
    </div>

    <MusicPlayer />
  </div>
</template>

<style scoped>
.musicRoot {
  position: relative;
  display: flex;
  flex-direction: column;
  flex: 1;
  min-width: 0;
  min-height: 0;
}

.musicPage {
  position: relative;
  flex: 1;
  min-width: 0;
  min-height: 0;
  overflow-y: auto;
  box-sizing: border-box;
  padding: 16px clamp(12px, 3vw, 32px) 128px;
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

.musicSearch {
  margin-bottom: 26px;
}

.hero {
  padding: 30px 0 26px;
}

.heroTitle {
  margin: 0;
  color: var(--sg-text);
  font-size: 43px;
  font-weight: 700;
  letter-spacing: -0.01em;
  line-height: 1.1;
}

.tabPanel {
  animation: fadeIn 180ms ease-out both;
}

.sectionTitle {
  margin: 4px 0 14px;
  color: var(--sg-text);
  font-size: 22px;
  font-weight: 700;
  line-height: 1.2;
}

.sectionLabel {
  margin: 22px 0 12px;
  color: var(--sg-text-muted);
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.trackGrid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 280px), 1fr));
  column-gap: 16px;
  row-gap: 8px;
  width: 100%;
}

.trackStack {
  display: flex;
  flex-direction: column;
  gap: 8px;
  width: 100%;
}

.skeletonRow {
  height: 84px;
  border-radius: 12px;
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
  color: var(--sg-accent);
  text-align: center;
}

.pageError svg {
  flex: 0 0 auto;
  width: 18px;
  height: 18px;
}

.retryBtn {
  padding: 6px 14px;
  border: 0;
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
  outline: 2px solid var(--sg-accent);
  outline-offset: 2px;
}

.emptyLine {
  margin: 36px 0;
  color: var(--sg-text-muted);
  font-size: 13.5px;
  text-align: center;
}

.categoryTabs {
  display: flex;
  gap: 21px;
  padding: 0 0 10px;
  margin-bottom: 14px;
  border-bottom: 1px solid var(--sg-border);
}

.categoryTab {
  position: relative;
  padding: 5.6px 0;
  border: 0;
  border-radius: 0;
  background: transparent;
  color: var(--sg-text-muted);
  font-family: inherit;
  font-size: 14.7px;
  font-weight: 500;
  cursor: pointer;
  transition: color 0.15s ease-out;
}

.categoryTab:hover {
  color: var(--sg-text);
}

.categoryTab:focus-visible {
  outline: 2px solid var(--sg-accent);
  outline-offset: 2px;
}

.categoryTab.active {
  color: var(--sg-text);
  font-weight: 600;
}

.categoryTab.active::after {
  content: '';
  position: absolute;
  left: 0;
  right: 0;
  bottom: -11px;
  height: 2px;
  background: var(--sg-accent);
  border-radius: 2px;
}

.albumGrid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 156px), 1fr));
  gap: 24px;
  width: 100%;
}

.albumCard {
  display: flex;
  flex-direction: column;
  gap: 8px;
  box-sizing: border-box;
  padding: 16px;
  border: 1px solid transparent;
  border-radius: 12px;
  background: var(--sg-surface);
  color: var(--sg-text);
  font-family: inherit;
  text-align: left;
  cursor: pointer;
  transition: background-color 0.15s ease-out, border-color 0.15s ease-out;
}

.albumCard:hover {
  background: var(--sg-surface-hover);
  border-color: var(--sg-border);
}

.albumCard:focus-visible {
  outline: 2px solid var(--sg-accent);
  outline-offset: 2px;
}

.albumCover {
  width: 100%;
  aspect-ratio: 1 / 1;
  border-radius: 12px;
  background-color: var(--sg-surface-raised);
  background-size: cover;
  background-position: center;
}

.albumTitle {
  overflow: hidden;
  color: var(--sg-text);
  font-size: 13.4px;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.albumMeta {
  overflow: hidden;
  color: var(--sg-text-muted);
  font-size: 11.5px;
  font-weight: 400;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.artistGrid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 240px), 1fr));
  gap: 24px;
  width: 100%;
}

.artistCard {
  display: flex;
  flex-direction: row;
  align-items: center;
  gap: 16px;
  box-sizing: border-box;
  padding: 16px 24px;
  border: 0;
  border-radius: 12px;
  background: var(--sg-surface);
  color: var(--sg-text);
  font-family: inherit;
  text-align: left;
  cursor: pointer;
  transition: background-color 0.15s ease-out;
}

.artistCard:hover {
  background: var(--sg-surface-hover);
}

.artistCard:focus-visible {
  outline: 2px solid var(--sg-accent);
  outline-offset: 2px;
}

.artistAvatar {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: 0 0 auto;
  width: 64px;
  height: 64px;
  border-radius: 999px;
  color: #ffffff;
  font-size: 20px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.02em;
  user-select: none;
}

.artistAvatarImg {
  display: block;
  flex: 0 0 auto;
  width: 64px;
  height: 64px;
  border-radius: 999px;
  background: var(--sg-surface-raised);
  object-fit: cover;
}

.artistBody {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.artistName {
  overflow: hidden;
  color: var(--sg-text);
  font-size: 14px;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.artistMeta {
  overflow: hidden;
  color: var(--sg-text-muted);
  font-size: 12px;
  font-weight: 400;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.detailBack {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  margin: 18px 0 14px;
  padding: 6px 10px;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: var(--sg-text-muted);
  font-family: inherit;
  font-size: 13.6px;
  font-weight: 500;
  cursor: pointer;
  transition: background-color 0.15s ease-out, color 0.15s ease-out;
}

.detailBack:hover {
  background: var(--sg-surface-hover);
  color: var(--sg-text);
}

.detailBack:focus-visible {
  outline: 2px solid var(--sg-accent);
  outline-offset: 2px;
}

.detailBack :deep(svg) {
  width: 16px;
  height: 16px;
}

.albumHero {
  display: grid;
  grid-template-columns: 104px 1fr;
  gap: 16px;
  align-items: center;
  padding: 18px;
}

.albumHeroCover {
  display: block;
  width: 104px;
  height: 104px;
  border-radius: 12px;
  background: var(--sg-surface-raised);
  object-fit: cover;
}

.albumHeroCopy,
.artistHeroCopy {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}

.detailKicker {
  margin: 0;
  color: var(--sg-text-muted);
  font-size: 11.8px;
  font-weight: 600;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.detailTitle {
  margin: 0;
  color: var(--sg-text);
  font-size: 43px;
  font-weight: 700;
  letter-spacing: -0.01em;
  line-height: 1.1;
  word-break: break-word;
}

.detailMeta {
  margin: 0;
  color: var(--sg-text-muted);
  font-size: 16px;
  font-weight: 400;
}

.artistHero {
  display: grid;
  grid-template-columns: 168px 1fr;
  gap: 32px;
  align-items: center;
  padding: 32px;
}

.artistHeroAvatar {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 168px;
  height: 168px;
  border-radius: 999px;
  color: #ffffff;
  font-size: 48px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.02em;
  user-select: none;
}

.artistHeroAvatarImg {
  display: block;
  width: 168px;
  height: 168px;
  border-radius: 999px;
  background: var(--sg-surface-raised);
  object-fit: cover;
}

.followBtn {
  align-self: flex-start;
  margin-top: 6px;
  padding: 8px 12px;
  border: 1px solid var(--sg-border);
  border-radius: 8px;
  background: var(--sg-surface);
  color: var(--sg-text);
  font-family: inherit;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 0.15s ease-out, border-color 0.15s ease-out;
}

.followBtn:hover {
  background: var(--sg-surface-hover);
  border-color: var(--sg-accent);
}

.followBtn:focus-visible {
  outline: 2px solid var(--sg-accent);
  outline-offset: 2px;
}

@media (max-width: 600px) {
  .detailTitle {
    font-size: 32px;
  }

  .albumHero {
    grid-template-columns: 88px 1fr;
    gap: 12px;
    padding: 12px 0;
  }

  .albumHeroCover {
    width: 88px;
    height: 88px;
  }

  .artistHero {
    grid-template-columns: 120px 1fr;
    gap: 20px;
    padding: 18px 0;
  }

  .artistHeroAvatar {
    width: 120px;
    height: 120px;
    font-size: 36px;
  }

  .artistHeroAvatarImg {
    width: 120px;
    height: 120px;
  }
}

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

  .categoryTab,
  .retryBtn,
  .followBtn,
  .albumCard,
  .artistCard,
  .detailBack {
    transition: none;
  }
}

@media (max-width: 767.98px) {
  .hero {
    padding: 22px 0 20px;
  }

  .musicPage {
    padding-top: 12px;
    padding-bottom: 208px;
  }
}
</style>
