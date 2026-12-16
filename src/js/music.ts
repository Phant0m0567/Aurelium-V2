import { reactive } from 'vue'

/* ------------------------------ types ------------------------------ */

export type Track = {
  id: string
  title: string
  artist: string
  album?: string
  artwork: string
  /** length in seconds */
  duration?: number
  /** 30 second iTunes preview (m4a) — unused for playback, kept as metadata only */
  previewUrl?: string
  /** cached YouTube video id used for full length playback */
  videoId?: string
  explicit?: boolean
}

export type Album = {
  id: string
  name: string
  artist: string
  artwork: string
  trackCount?: number
  year?: string
  explicit?: boolean
}

export type Artist = {
  id: string
  name: string
  genre?: string
}

export type HistoryEntry = {
  track: Track
  at: number
}

export type Playlist = {
  id: string
  name: string
  createdAt: number
  tracks: Track[]
}

export type RepeatMode = 'off' | 'all' | 'one'

export type PlayerPos = {
  left: number
  top: number
}

/* ---------------------------- persistence --------------------------- */

const LS = {
  volume: 'aurelium:music:volume',
  liked: 'aurelium:music:liked',
  history: 'aurelium:music:history',
  playlists: 'aurelium:music:playlists',
  playerPos: 'aurelium:music:player-pos',
  instance: 'aurelium:music:piped-instance',
  pipedFail: 'aurelium:music:piped-fail',
  follows: 'aurelium:music:follows',
} as const

const HISTORY_CAP = 100
const PIPED_FAIL_TTL_MS = 10 * 60 * 1000

function loadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : fallback
  } catch {
    return fallback
  }
}

function saveJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {}
}

function loadArray<T>(key: string): T[] {
  const value = loadJson<T[]>(key, [])
  return Array.isArray(value) ? value : []
}

function loadVolume(): number {
  const raw = loadJson<unknown>(LS.volume, 0.9)
  const value = typeof raw === 'number' ? raw : Number(raw)
  return Number.isFinite(value) && value >= 0 && value <= 1 ? value : 0.9
}

/* ------------------------------ state ------------------------------- */

export const music = reactive({
  queue: [] as Track[],
  queueSource: '',
  index: -1,
  playing: false,
  loading: false,
  error: '',
  currentTime: 0,
  duration: 0,
  volume: loadVolume(),
  muted: false,
  shuffle: false,
  repeat: 'off' as RepeatMode,
  liked: loadArray<Track>(LS.liked),
  history: loadArray<HistoryEntry>(LS.history),
  playlists: loadArray<Playlist>(LS.playlists),
  follows: loadArray<string>(LS.follows),
  playerOpen: false,
  playerCollapsed: false,
})

/* ----------------------------- helpers ------------------------------ */

export function trackKey(track: Track): string {
  if (track.id) return track.id
  return `${track.title.toLowerCase()}::${track.artist.toLowerCase()}`
}

export function currentTrack(): Track | null {
  return music.queue[music.index] ?? null
}

export function fmtDuration(seconds?: number): string {
  if (seconds === undefined || !Number.isFinite(seconds) || seconds <= 0) return ''
  const total = Math.round(seconds)
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  const mm = h > 0 ? String(m).padStart(2, '0') : String(m)
  const ss = String(s).padStart(2, '0')
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`
}

/* --------------------------- audio element -------------------------- */

let audio: HTMLAudioElement | null = null
let playToken = 0

function getAudio(): HTMLAudioElement {
  if (audio) return audio
  const el = new Audio()
  el.preload = 'metadata'
  el.volume = music.volume
  el.muted = music.muted
  el.addEventListener('timeupdate', () => {
    music.currentTime = el.currentTime
  })
  el.addEventListener('loadedmetadata', () => {
    if (Number.isFinite(el.duration) && el.duration > 0) music.duration = el.duration
  })
  el.addEventListener('durationchange', () => {
    if (Number.isFinite(el.duration) && el.duration > 0) music.duration = el.duration
  })
  el.addEventListener('play', () => {
    music.playing = true
  })
  el.addEventListener('playing', () => {
    music.playing = true
  })
  el.addEventListener('pause', () => {
    music.playing = false
  })
  el.addEventListener('ended', () => {
    next(true)
  })
  el.addEventListener('error', () => {
    if (!el.src || !el.error) return
    void onAudioError()
  })
  audio = el
  return el
}

/* ---------------------------- piped client -------------------------- */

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
]

const REQUEST_TIMEOUT_MS = 6000
const HEDGE_DELAY_MS = 500

let workingInstance: string | null =
  typeof localStorage !== 'undefined' ? localStorage.getItem(LS.instance) : null

function pipedAvailable(): boolean {
  try {
    const raw = localStorage.getItem(LS.pipedFail)
    const ts = raw === null ? 0 : Number(raw)
    return !Number.isFinite(ts) || ts <= 0 || Date.now() - ts >= PIPED_FAIL_TTL_MS
  } catch {
    return true
  }
}

async function piped<T>(path: string): Promise<T> {
  const controllers: AbortController[] = []

  const attempt = (base: string) => {
    const controller = new AbortController()
    controllers.push(controller)
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
    return fetch(base + path, { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error(`${base} answered ${res.status}`)
        const data = (await res.json()) as T & { error?: string; message?: string }
        if (data && typeof data === 'object' && data.error) {
          throw new Error(data.message || data.error)
        }
        return { base, data }
      })
      .finally(() => clearTimeout(timer))
  }

  const preferred = workingInstance ?? INSTANCES[0]!
  let fanOut: (() => void) | undefined
  const hedge = new Promise<{ base: string; data: T }>((resolve, reject) => {
    fanOut = () => {
      Promise.any(
        INSTANCES.filter((base) => base !== preferred).map(attempt),
      ).then(resolve, reject)
    }
  })

  const hedgeTimer = setTimeout(() => fanOut?.(), HEDGE_DELAY_MS)
  try {
    const winner = await Promise.any([attempt(preferred), hedge])
    workingInstance = winner.base
    try {
      localStorage.setItem(LS.instance, winner.base)
    } catch {}
    return winner.data
  } catch {
    // Every instance failed — negative-cache piped for a while so that
    // browsing stays snappy and playback falls back to previews.
    try {
      localStorage.setItem(LS.pipedFail, String(Date.now()))
    } catch {}
    throw new Error('piped unavailable')
  } finally {
    clearTimeout(hedgeTimer)
    for (const controller of controllers) controller.abort()
  }
}

type PipedSearchItem = {
  url?: string
  type?: string
  title?: string
  thumbnail?: string
  uploaderName?: string
  duration?: number
}

type PipedAudioStream = {
  url?: string
  mimeType?: string
  bitrate?: number
}

type PipedStreams = {
  title?: string
  audioStreams?: PipedAudioStream[]
}

const videoIdCache = new Map<string, string>()

function parseVideoId(url: string): string {
  const part = url.split('v=')[1]
  return part ? (part.split('&')[0] ?? '') : ''
}

async function pipedMusicSearch(track: Track): Promise<string | null> {
  const q = `${track.title} ${track.artist}`.trim()
  if (!q) return null
  const data = await piped<{ items?: PipedSearchItem[] }>(
    `/search?q=${encodeURIComponent(q)}&filter=music_songs`,
  )
  for (const item of data.items ?? []) {
    if (item.type && item.type !== 'stream') continue
    const id = parseVideoId(item.url ?? '')
    if (id) return id
  }
  return null
}

async function pipedStreamUrl(videoId: string): Promise<string | null> {
  const data = await piped<PipedStreams>(`/streams/${videoId}`)
  const streams = (data.audioStreams ?? []).filter((s) => !!s.url)
  if (!streams.length) return null
  const byBitrate = (a: PipedAudioStream, b: PipedAudioStream) => (b.bitrate ?? 0) - (a.bitrate ?? 0)
  const mp4 = streams.filter((s) => (s.mimeType ?? '').includes('audio/mp4')).sort(byBitrate)
  const best = mp4[0] ?? streams.sort(byBitrate)[0]
  return best?.url ?? null
}

/* ---------------------------- iTunes client ------------------------- */

type ItunesResult = {
  trackId?: number
  trackName?: string
  artistName?: string
  collectionId?: number
  collectionName?: string
  artworkUrl100?: string
  trackTimeMillis?: number
  previewUrl?: string
  trackExplicitness?: string
  contentAdvisoryRating?: string
  releaseDate?: string
  trackCount?: number
  primaryGenreName?: string
  artistId?: number
  wrapperType?: string
}

export function upscaleArtwork(url: string): string {
  return url.replace(/\/\d+x\d+bb\.(?:jpg|png)/, '/320x320bb.jpg')
}

export function yearFromDate(value?: string): string | undefined {
  if (!value) return undefined
  const m = /^(\d{4})/.exec(value)
  return m ? (m[1] ?? undefined) : undefined
}

function itunesTrack(result: ItunesResult): Track | null {
  if (!result.trackId || !result.trackName) return null
  return {
    id: String(result.trackId),
    title: result.trackName,
    artist: result.artistName ?? '',
    album: result.collectionName || undefined,
    artwork: upscaleArtwork(result.artworkUrl100 ?? ''),
    duration: Number.isFinite(result.trackTimeMillis)
      ? Math.round((result.trackTimeMillis ?? 0) / 1000)
      : undefined,
    previewUrl: result.previewUrl || undefined,
    explicit: result.trackExplicitness === 'explicit',
  }
}

function itunesAlbum(result: ItunesResult): Album | null {
  if (!result.collectionId || !result.collectionName) return null
  return {
    id: `itunes-album:${result.collectionId}`,
    name: result.collectionName,
    artist: result.artistName ?? '',
    artwork: upscaleArtwork(result.artworkUrl100 ?? ''),
    trackCount: Number.isFinite(result.trackCount) ? result.trackCount : undefined,
    year: yearFromDate(result.releaseDate),
    explicit: result.contentAdvisoryRating === 'explicit',
  }
}

function itunesArtist(result: ItunesResult): Artist | null {
  if (!result.artistId || !result.artistName) return null
  return {
    id: `itunes-artist:${result.artistId}`,
    name: result.artistName,
    genre: result.primaryGenreName || undefined,
  }
}

async function itunesFetch<T>(url: string): Promise<T> {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`iTunes answered ${res.status}`)
  return (await res.json()) as T
}

export async function itunesSearch(query: string): Promise<Track[]> {
  const q = query.trim()
  if (!q) return []
  const url = `https://itunes.apple.com/search?term=${encodeURIComponent(q)}&entity=song&limit=30`
  const data = await itunesFetch<{ results?: ItunesResult[] }>(url)
  return (data.results ?? [])
    .map(itunesTrack)
    .filter((t): t is Track => t !== null)
}

export async function itunesSearchAlbums(term: string, limit = 24): Promise<Album[]> {
  const q = term.trim()
  if (!q) return []
  const url = `https://itunes.apple.com/search?term=${encodeURIComponent(q)}&entity=album&limit=${limit}`
  const data = await itunesFetch<{ results?: ItunesResult[] }>(url)
  return (data.results ?? [])
    .map(itunesAlbum)
    .filter((a): a is Album => a !== null)
}

export async function itunesSearchArtists(term: string, limit = 12): Promise<Artist[]> {
  const q = term.trim()
  if (!q) return []
  const url = `https://itunes.apple.com/search?term=${encodeURIComponent(q)}&entity=musicArtist&limit=${limit}`
  const data = await itunesFetch<{ results?: ItunesResult[] }>(url)
  return (data.results ?? [])
    .map(itunesArtist)
    .filter((a): a is Artist => a !== null)
}

/** Extract the bare numeric id from an `itunes-album:` / `itunes-artist:` key. */
function itunesEntityId(id: string): string | null {
  const m = /^itunes-(?:album|artist):(.+)$/.exec(id)
  return m ? (m[1] ?? null) : null
}

export async function itunesAlbumTracks(collectionId: string): Promise<Track[]> {
  const raw = itunesEntityId(collectionId) ?? collectionId
  if (!/^\d+$/.test(raw)) return []
  const url = `https://itunes.apple.com/lookup?id=${raw}&entity=song`
  const data = await itunesFetch<{ results?: ItunesResult[] }>(url)
  const rows = data.results ?? []
  // results[0] is the album wrapper (collection) — skip it.
  return rows
    .slice(1)
    .map(itunesTrack)
    .filter((t): t is Track => t !== null)
}

export async function itunesArtistTracks(artistId: string, limit = 25): Promise<Track[]> {
  const raw = itunesEntityId(artistId) ?? artistId
  if (!/^\d+$/.test(raw)) return []
  const url = `https://itunes.apple.com/lookup?id=${raw}&entity=song&limit=${limit}`
  const data = await itunesFetch<{ results?: ItunesResult[] }>(url)
  const rows = data.results ?? []
  return rows
    .slice(1)
    .map(itunesTrack)
    .filter((t): t is Track => t !== null)
}

export async function itunesArtistAlbums(artistId: string, limit = 24): Promise<Album[]> {
  const raw = itunesEntityId(artistId) ?? artistId
  if (!/^\d+$/.test(raw)) return []
  const url = `https://itunes.apple.com/lookup?id=${raw}&entity=album&limit=${limit}`
  const data = await itunesFetch<{ results?: ItunesResult[] }>(url)
  const rows = data.results ?? []
  return rows
    .slice(1)
    .map(itunesAlbum)
    .filter((a): a is Album => a !== null)
}

type ChartEntry = {
  'im:name'?: { label?: string }
  'im:artist'?: { label?: string }
  'im:collection'?: { 'im:name'?: { label?: string } }
  'im:image'?: { label?: string }[]
  id?: { attributes?: { 'im:id'?: string } }
}

export async function itunesChart(): Promise<Track[]> {
  const url = 'https://itunes.apple.com/us/rss/topsongs/limit=50/explicit=true/json'
  const data = await itunesFetch<{ feed?: { entry?: ChartEntry[] } }>(url)
  const entries = data.feed?.entry ?? []
  const tracks: Track[] = []
  for (const entry of entries) {
    const title = entry['im:name']?.label
    const id = entry.id?.attributes?.['im:id']
    if (!title || !id) continue
    const images = entry['im:image'] ?? []
    const artwork = upscaleArtwork(images[2]?.label ?? images[images.length - 1]?.label ?? '')
    tracks.push({
      id,
      title,
      artist: entry['im:artist']?.label ?? '',
      album: entry['im:collection']?.['im:name']?.label || undefined,
      artwork,
    })
  }
  return tracks
}

export async function itunesNewMusic(limit = 50): Promise<Track[]> {
  // The dedicated "hottracks" / "newreleases" RSS feeds return HTTP 400.
  // topsongs is the only working public RSS feed (CORS `*` verified).
  const capped = Math.min(Math.max(Math.floor(limit), 1), 100)
  const url = `https://itunes.apple.com/us/rss/topsongs/limit=${capped}/explicit=true/json`
  const data = await itunesFetch<{ feed?: { entry?: ChartEntry[] } }>(url)
  const entries = data.feed?.entry ?? []
  const tracks: Track[] = []
  for (const entry of entries) {
    const title = entry['im:name']?.label
    const id = entry.id?.attributes?.['im:id']
    if (!title || !id) continue
    const images = entry['im:image'] ?? []
    const artwork = upscaleArtwork(images[2]?.label ?? images[images.length - 1]?.label ?? '')
    tracks.push({
      id,
      title,
      artist: entry['im:artist']?.label ?? '',
      album: entry['im:collection']?.['im:name']?.label || undefined,
      artwork,
    })
  }
  return tracks
}

/* -------------------------- playback engine ------------------------- */

async function resolveAudio(track: Track): Promise<string> {
  if (!pipedAvailable()) throw new Error('No stream available')
  let videoId = track.videoId ?? videoIdCache.get(trackKey(track)) ?? null
  if (!videoId) {
    videoId = await pipedMusicSearch(track)
    if (videoId) {
      videoIdCache.set(trackKey(track), videoId)
      track.videoId = videoId
    }
  }
  if (!videoId) throw new Error('No stream available')
  const url = await pipedStreamUrl(videoId)
  if (!url) throw new Error('No stream available')
  return url
}

function failCurrent(token: number): void {
  if (token !== playToken) return
  music.loading = false
  music.playing = false
  music.error = "Couldn't play this track."
}

async function loadCurrent(): Promise<void> {
  const track = currentTrack()
  if (!track) return
  const token = ++playToken
  const el = getAudio()
  el.pause()
  music.loading = true
  music.error = ''
  music.currentTime = 0
  music.duration = track.duration ?? 0
  pushHistory(track)
  updateMediaSession(track)

  let url: string
  try {
    url = await resolveAudio(track)
  } catch {
    if (token !== playToken) return
    failCurrent(token)
    return
  }
  if (token !== playToken) return

  el.src = url
  el.currentTime = 0

  try {
    await el.play()
  } catch {
    if (token !== playToken) return
    failCurrent(token)
    return
  }
  if (token === playToken) music.loading = false
}

async function onAudioError(): Promise<void> {
  if (music.loading) return
  const track = currentTrack()
  if (!track) return
  music.playing = false
  music.error = "Couldn't play this track."
}

export function playTracks(tracks: Track[], index = 0, source = ''): void {
  if (!tracks.length) return
  const i = Math.min(Math.max(index, 0), tracks.length - 1)
  music.queue = tracks.slice()
  music.queueSource = source
  music.index = i
  music.playerOpen = true
  music.playerCollapsed = false
  void loadCurrent()
}

export function playIndex(index: number): void {
  if (index < 0 || index >= music.queue.length) return
  music.index = index
  music.playerOpen = true
  void loadCurrent()
}

export function togglePlay(): void {
  if (!music.queue.length || music.index < 0) return
  const el = getAudio()
  if (music.playing) {
    el.pause()
    return
  }
  if (music.loading) return
  if (music.error) {
    void loadCurrent()
    return
  }
  if (el.src) {
    void el.play().catch(() => {})
  } else {
    void loadCurrent()
  }
}

export function next(auto = false): void {
  const len = music.queue.length
  if (!len || music.index < 0) return
  if (auto && music.repeat === 'one') {
    const el = getAudio()
    el.currentTime = 0
    music.currentTime = 0
    void el.play().catch(() => {})
    return
  }
  let target: number
  if (music.shuffle && len > 1) {
    do {
      target = Math.floor(Math.random() * len)
    } while (target === music.index)
  } else {
    target = music.index + 1
    if (target >= len) {
      if (auto && music.repeat !== 'all') {
        // stop at the end of the queue
        const el = getAudio()
        el.pause()
        el.currentTime = 0
        music.currentTime = 0
        return
      }
      target = 0
    }
  }
  playIndex(target)
}

export function prev(): void {
  const len = music.queue.length
  if (!len || music.index < 0) return
  const el = getAudio()
  if (el.currentTime > 3 || music.currentTime > 3) {
    el.currentTime = 0
    music.currentTime = 0
    return
  }
  playIndex((music.index - 1 + len) % len)
}

export function seek(time: number): void {
  if (!Number.isFinite(time)) return
  const el = getAudio()
  const max = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : music.duration
  const t = max > 0 ? Math.min(Math.max(time, 0), max) : Math.max(time, 0)
  el.currentTime = t
  music.currentTime = t
}

export function setVolume(volume: number): void {
  const v = Math.min(Math.max(Number.isFinite(volume) ? volume : music.volume, 0), 1)
  music.volume = v
  const el = getAudio()
  el.volume = v
  if (v > 0 && music.muted) {
    music.muted = false
    el.muted = false
  }
  saveJson(LS.volume, v)
}

export function toggleMute(): void {
  music.muted = !music.muted
  getAudio().muted = music.muted
}

export function toggleShuffle(): void {
  music.shuffle = !music.shuffle
}

export function cycleRepeat(): void {
  music.repeat = music.repeat === 'off' ? 'all' : music.repeat === 'all' ? 'one' : 'off'
}

/* ------------------------------ history ----------------------------- */

function pushHistory(track: Track): void {
  const key = trackKey(track)
  const head = music.history[0]
  if (head && trackKey(head.track) === key) return
  music.history.unshift({ track: { ...track }, at: Date.now() })
  if (music.history.length > HISTORY_CAP) music.history.length = HISTORY_CAP
  saveJson(LS.history, music.history)
}

/* ------------------------------- likes ------------------------------ */

export function isLiked(track: Track): boolean {
  const key = trackKey(track)
  return music.liked.some((t) => trackKey(t) === key)
}

export function toggleLike(track: Track): boolean {
  const key = trackKey(track)
  const idx = music.liked.findIndex((t) => trackKey(t) === key)
  if (idx >= 0) {
    music.liked.splice(idx, 1)
    saveJson(LS.liked, music.liked)
    return false
  }
  music.liked.unshift({ ...track })
  saveJson(LS.liked, music.liked)
  return true
}

/* ------------------------------ follows ----------------------------- */

export function isFollowing(artistId: string): boolean {
  return music.follows.includes(artistId)
}

export function toggleFollow(artistId: string): boolean {
  const idx = music.follows.indexOf(artistId)
  if (idx >= 0) {
    music.follows.splice(idx, 1)
    saveJson(LS.follows, music.follows)
    return false
  }
  music.follows.unshift(artistId)
  saveJson(LS.follows, music.follows)
  return true
}

/* ----------------------------- playlists ---------------------------- */

function uid(): string {
  try {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID()
  } catch {}
  return `pl-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
}

export function createPlaylist(name: string): Playlist {
  const playlist: Playlist = { id: uid(), name: name.trim(), createdAt: Date.now(), tracks: [] }
  music.playlists.unshift(playlist)
  saveJson(LS.playlists, music.playlists)
  return playlist
}

export function addToPlaylist(playlistId: string, track: Track): boolean {
  const playlist = music.playlists.find((p) => p.id === playlistId)
  if (!playlist) return false
  const key = trackKey(track)
  if (playlist.tracks.some((t) => trackKey(t) === key)) return false
  playlist.tracks.push({ ...track })
  saveJson(LS.playlists, music.playlists)
  return true
}

export function removeFromPlaylist(playlistId: string, key: string): void {
  const playlist = music.playlists.find((p) => p.id === playlistId)
  if (!playlist) return
  playlist.tracks = playlist.tracks.filter((t) => trackKey(t) !== key)
  saveJson(LS.playlists, music.playlists)
}

export function deletePlaylist(playlistId: string): void {
  music.playlists = music.playlists.filter((p) => p.id !== playlistId)
  saveJson(LS.playlists, music.playlists)
}

/* --------------------------- player panel --------------------------- */

export function closePlayer(): void {
  playToken++
  const el = audio
  if (el) {
    el.pause()
    el.removeAttribute('src')
    el.load()
  }
  music.queue = []
  music.queueSource = ''
  music.index = -1
  music.playing = false
  music.loading = false
  music.error = ''
  music.currentTime = 0
  music.duration = 0
  music.playerOpen = false
  music.playerCollapsed = false
  clearMediaSession()
}

export function toggleCollapse(): void {
  music.playerCollapsed = !music.playerCollapsed
}

export function playerPos(): PlayerPos | null {
  const pos = loadJson<PlayerPos | null>(LS.playerPos, null)
  if (!pos || !Number.isFinite(pos.left) || !Number.isFinite(pos.top)) return null
  return pos
}

export function savePlayerPos(pos: PlayerPos): void {
  saveJson(LS.playerPos, pos)
}

/* --------------------------- media session -------------------------- */

function updateMediaSession(track: Track): void {
  if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return
  try {
    navigator.mediaSession.metadata = new MediaMetadata({
      title: track.title,
      artist: track.artist,
      album: track.album ?? '',
      artwork: track.artwork ? [{ src: track.artwork, sizes: '320x320', type: 'image/jpeg' }] : [],
    })
    navigator.mediaSession.setActionHandler('play', () => togglePlay())
    navigator.mediaSession.setActionHandler('pause', () => togglePlay())
    navigator.mediaSession.setActionHandler('previoustrack', () => prev())
    navigator.mediaSession.setActionHandler('nexttrack', () => next())
  } catch {}
}

function clearMediaSession(): void {
  if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return
  try {
    navigator.mediaSession.metadata = null
  } catch {}
}
