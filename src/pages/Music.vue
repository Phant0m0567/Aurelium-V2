<script setup lang="ts">
import { computed, nextTick, onMounted, ref } from 'vue';
import {
  ArrowLeft,
  Clock3,
  Heart,
  ListPlus,
  Play,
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
  isFollowing,
  itunesAlbumTracks,
  itunesArtistAlbums,
  itunesArtistTracks,
  itunesChart,
  itunesNewMusic,
  itunesSearch,
  itunesSearchAlbums,
  itunesSearchArtists,
  music,
  playTracks,
  removeFromPlaylist,
  toggleFollow,
  trackKey,
  type Album,
  type Artist,
  type Track,
} from '@/js/music';

/* ------------------------------- tabs -------------------------------- */

type Tab = 'home' | 'discover' | 'liked' | 'history' | 'playlists';
type ViewId = 'tab' | 'search' | 'album' | 'artist';
type Category = 'tracks' | 'albums' | 'artists';

const TABS: { id: Tab; label: string }[] = [
  { id: 'home', label: 'Home' },
  { id: 'discover', label: 'Discover' },
  { id: 'liked', label: 'Liked' },
  { id: 'history', label: 'History' },
  { id: 'playlists', label: 'Playlists' },
];

const tab = ref<Tab>('home');
const view = ref<ViewId>('tab');
const searchCategory = ref<Category>('tracks');
const viewStack: { view: ViewId; tab: Tab; searchCategory: Category }[] = [];

const tabEls: Record<string, HTMLElement | null> = {};

function setTabRef(id: string, el: unknown) {
  tabEls[id] = (el as HTMLElement | null) ?? null;
}

function pushView() {
  viewStack.push({ view: view.value, tab: tab.value, searchCategory: searchCategory.value });
}

function setTab(t: Tab) {
  if (view.value === 'tab' && tab.value === t) return;
  pushView();
  view.value = 'tab';
  tab.value = t;
}

function onTabKeydown(e: KeyboardEvent) {
  if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
  e.preventDefault();
  const ids = TABS.map((t) => t.id);
  const current = ids.indexOf(tab.value);
  const delta = e.key === 'ArrowRight' ? 1 : -1;
  const targetId = ids[(current + delta + ids.length) % ids.length]!;
  setTab(targetId);
  void nextTick(() => tabEls[targetId]?.focus());
}

function goBack() {
  const prev = viewStack.pop();
  if (!prev) return;
  view.value = prev.view;
  tab.value = prev.tab;
  searchCategory.value = prev.searchCategory;
}

/* ------------------------------ search ------------------------------- */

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

function clearSearch() {
  searchInput.value = '';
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
    const [tracks, albums, artists] = await Promise.all([
      itunesSearch(q),
      itunesSearchAlbums(q),
      itunesSearchArtists(q),
    ]);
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

/* ----------------------------- trending ------------------------------ */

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

/* ----------------------------- new music ----------------------------- */

const newMusic = ref<Track[]>([]);
const newMusicLoading = ref(false);
const newMusicError = ref('');
let newMusicToken = 0;

async function loadNewMusic() {
  if (newMusicLoading.value || newMusic.value.length) return;
  const token = ++newMusicToken;
  newMusicLoading.value = true;
  newMusicError.value = '';
  try {
    const list = await itunesNewMusic(50);
    if (token !== newMusicToken) return;
    newMusic.value = list;
  } catch {
    if (token !== newMusicToken) return;
    newMusicError.value = 'New music failed to load.';
  } finally {
    if (token === newMusicToken) newMusicLoading.value = false;
  }
}

/* --------------------------- album detail ---------------------------- */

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
    const tracks = await itunesAlbumTracks(album.id);
    if (token !== albumToken) return;
    albumDetail.value = { album, tracks, loading: false, error: '' };
  } catch {
    if (token !== albumToken) return;
    albumDetail.value = { album, tracks: [], loading: false, error: 'Failed to load album tracks.' };
  }
}

function retryAlbum() {
  const album = albumDetail.value.album;
  if (album) void openAlbum(album);
}

/* -------------------------- artist detail ---------------------------- */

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
    const [tracks, albums] = await Promise.all([
      itunesArtistTracks(artist.id),
      itunesArtistAlbums(artist.id),
    ]);
    if (token !== artistToken) return;
    artistDetail.value = { artist, tracks, albums, loading: false, error: '' };
  } catch {
    if (token !== artistToken) return;
    artistDetail.value = { artist, tracks: [], albums: [], loading: false, error: 'Failed to load artist.' };
  }
}

function retryArtist() {
  const artist = artistDetail.value.artist;
  if (artist) void openArtist(artist);
}

/* ------------------------------ helpers ------------------------------ */

function albumMeta(album: Album): string {
  const parts: string[] = [];
  if (album.artist) parts.push(album.artist);
  if (album.year) parts.push(album.year);
  parts.push('ALBUM');
  return parts.join(' • ');
}

function albumDetailMeta(album: Album, trackCount: number): string {
  const parts: string[] = [];
  if (album.artist) parts.push(album.artist);
  if (album.year) parts.push(album.year);
  parts.push(`${trackCount} ${trackCount === 1 ? 'track' : 'tracks'}`);
  parts.push('ALBUM');
  return parts.join(' • ');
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

/* ------------------------------ playing ------------------------------ */

const currentKey = computed(() => {
  const t = currentTrack();
  return t ? trackKey(t) : '';
});

function playFrom(list: Track[], index: number, source: string) {
  playTracks(list, index, source);
}

function playAll(list: Track[], source: string) {
  if (!list.length) return;
  playTracks(list, 0, source);
}

const likedTracks = computed(() => music.liked);
const historyTracks = computed(() => music.history.map((h) => h.track));

/* ----------------------------- playlists ----------------------------- */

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

onMounted(() => {
  void loadTrending();
  void loadNewMusic();
});
</script>

<template>
  <div class="musicPage">
    <!-- Sticky header: pill tab bar + pill search -->
    <div class="musicTop">
      <div class="tabsScroll">
        <div class="tabs" role="tablist" aria-label="Music sections" @keydown="onTabKeydown">
          <button
            v-for="t in TABS"
            :key="t.id"
            :id="`music-tab-${t.id}`"
            :ref="(el) => setTabRef(t.id, el)"
            class="tab"
            :class="{ active: tab === t.id && view === 'tab' }"
            type="button"
            role="tab"
            :aria-selected="tab === t.id && view === 'tab'"
            :tabindex="tab === t.id && view === 'tab' ? 0 : -1"
            @click="setTab(t.id)"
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

    <!-- ===================== TAB CONTENT VIEW ===================== -->
    <template v-if="view === 'tab'">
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
        <h1 class="compactHeroTitle">Discover</h1>

        <div class="sectionHead">
          <h2 class="sectionTitle">New music</h2>
          <button
            class="playAllBtn"
            type="button"
            :disabled="!newMusic.length"
            @click="playAll(newMusic, 'New music')"
          >
            <Play aria-hidden="true" />
            <span>Play all</span>
          </button>
        </div>

        <div v-if="newMusicLoading" class="trackGrid" aria-hidden="true">
          <div
            v-for="i in 10"
            :key="i"
            class="skeletonRow"
            :style="{ animationDelay: `${(i % 10) * 90}ms` }"
          ></div>
        </div>

        <div v-else-if="newMusicError" class="pageError" role="alert">
          <TriangleAlert aria-hidden="true" />
          {{ newMusicError }}
          <button class="retryBtn" type="button" @click="loadNewMusic">Retry</button>
        </div>

        <div v-else-if="newMusic.length" class="trackGrid">
          <MusicTrackRow
            v-for="(t, i) in newMusic"
            :key="trackKey(t)"
            :track="t"
            :active="trackKey(t) === currentKey"
            @play="playFrom(newMusic, i, 'New music')"
          />
        </div>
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
    </template>

    <!-- ===================== SEARCH RESULTS VIEW ===================== -->
    <section v-else-if="view === 'search'" class="tabPanel">
      <h2 class="sectionTitle">Search results for “{{ searchQuery }}”</h2>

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
        <!-- Tracks panel -->
        <div v-if="searchCategory === 'tracks'">
          <div v-if="searchResults.tracks.length" class="trackGrid">
            <MusicTrackRow
              v-for="(t, i) in searchResults.tracks"
              :key="trackKey(t)"
              :track="t"
              :active="trackKey(t) === currentKey"
              @play="playFrom(searchResults.tracks, i, `Search: ${searchQuery}`)"
            />
          </div>
          <p v-else class="emptyLine">No tracks found.</p>
        </div>

        <!-- Albums panel -->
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

        <!-- Artists panel -->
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
              <span
                class="artistAvatar"
                :style="{ background: artistGradient(a.name) }"
                aria-hidden="true"
              >
                {{ initials(a.name) }}
              </span>
              <span class="artistBody">
                <span class="artistName">{{ a.name }}</span>
                <span v-if="a.genre" class="artistMeta">{{ a.genre }}</span>
              </span>
            </button>
          </div>
          <p v-else class="emptyLine">No artists found.</p>
        </div>
      </template>
    </section>

    <!-- ===================== ALBUM DETAIL VIEW ===================== -->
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
          @play="playFrom(albumDetail.tracks, i, `Album: ${albumDetail.album?.name ?? ''}`)"
        />
      </div>

      <p v-else class="emptyLine">No tracks available for this album.</p>
    </section>

    <!-- ===================== ARTIST DETAIL VIEW ===================== -->
    <section v-else-if="view === 'artist' && artistDetail.artist" class="tabPanel">
      <button class="detailBack" type="button" @click="goBack">
        <ArrowLeft aria-hidden="true" />
        <span>Back</span>
      </button>

      <div class="artistHero">
        <span
          class="artistHeroAvatar"
          :style="{ background: artistGradient(artistDetail.artist.name) }"
          aria-hidden="true"
        >
          {{ initials(artistDetail.artist.name) }}
        </span>
        <div class="artistHeroCopy">
          <p class="detailKicker">Artist</p>
          <h2 class="detailTitle">{{ artistDetail.artist.name }}</h2>
          <p v-if="artistDetail.artist.genre" class="detailMeta">{{ artistDetail.artist.genre }}</p>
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
            @play="playFrom(artistDetail.tracks, i, `Artist: ${artistDetail.artist?.name ?? ''}`)"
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

.visuallyHidden {
  position: absolute;
  width: 1px;
  height: 1px;
  margin: -1px;
  padding: 0;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}

/* ------------------------------ top bar ----------------------------- */

.musicTop {
  position: sticky;
  top: 0;
  z-index: 10;
  display: flex;
  flex-direction: column;
  gap: 12px;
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
  flex: 0 0 auto;
  gap: 4px;
  box-sizing: border-box;
  margin: 0 auto;
  padding: 4px;
  border: 1px solid var(--sg-border);
  border-radius: 999px;
  background: color-mix(in srgb, var(--sg-surface) 88%, transparent);
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
}

.tab {
  flex: 0 0 auto;
  min-height: 34px;
  padding: 8px 14px;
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
  outline: 2px solid var(--sg-accent);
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
  min-height: 48px;
  padding: 10px 24px;
  border: 1px solid var(--sg-border);
  border-radius: 999px;
  background: var(--sg-surface);
  transition: border-color 0.15s ease-out;
}

.searchForm:focus-within {
  border-color: color-mix(in srgb, var(--sg-accent) 45%, var(--sg-border));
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
  font-size: 15px;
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
  width: 28px;
  height: 28px;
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
  outline: 2px solid var(--sg-accent);
  outline-offset: -2px;
}

.clearBtn :deep(svg) {
  width: 14px;
  height: 14px;
}

/* -------------------------------- hero ------------------------------ */

.hero {
  padding: 30px 0 26px;
}

.kicker {
  margin: 0 0 6px;
  color: var(--sg-text-muted);
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.heroTitle {
  margin: 0 0 8px;
  color: var(--sg-text);
  font-size: 43px;
  font-weight: 700;
  letter-spacing: -0.01em;
  line-height: 1.1;
}

.heroSub {
  margin: 0;
  max-width: 520px;
  color: var(--sg-text-muted);
  font-size: 16px;
  font-weight: 400;
  line-height: 1.5;
}

.compactHeroTitle {
  margin: 18px 0 22px;
  color: var(--sg-text);
  font-size: 40px;
  font-weight: 700;
  letter-spacing: -0.01em;
  line-height: 1.1;
}

/* ------------------------------ sections ---------------------------- */

.tabPanel {
  animation: fadeIn 180ms ease-out both;
}

.sectionHead {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin: 4px 0 14px;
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

.playAllBtn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex: 0 0 auto;
  padding: 8px 24px;
  border: 0;
  border-radius: 12px;
  background: var(--sg-accent);
  color: var(--sg-page-bg);
  font-family: inherit;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  transition: opacity 0.15s ease-out, transform 0.15s ease-out;
}

.playAllBtn:hover:not(:disabled) {
  opacity: 0.9;
  transform: translateY(-1px);
}

.playAllBtn:focus-visible {
  outline: 2px solid var(--sg-accent);
  outline-offset: 2px;
}

.playAllBtn:disabled {
  cursor: default;
  opacity: 0.45;
}

.playAllBtn :deep(svg) {
  width: 14px;
  height: 14px;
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

/* ----------------------- search category tabs ----------------------- */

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

/* ------------------------------- albums ----------------------------- */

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

/* ------------------------------ artists ----------------------------- */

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

/* --------------------------- detail views --------------------------- */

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
  outline: 2px solid var(--sg-accent);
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
  outline: 2px solid var(--sg-accent);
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
  outline: 2px solid var(--sg-accent);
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
  outline: 2px solid var(--sg-accent);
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
  .categoryTab,
  .retryBtn,
  .createBtn,
  .playlistCard,
  .backBtn,
  .dangerBtn,
  .removeBtn,
  .clearBtn,
  .searchForm,
  .playAllBtn,
  .followBtn,
  .albumCard,
  .artistCard,
  .detailBack {
    transition: none;
  }

  .playAllBtn:hover:not(:disabled) {
    transform: none;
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
