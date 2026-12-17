import { reactive } from 'vue'

export type Track = {
  id: string
  title: string
  artist: string
  artistId: string | null
  album: string
  albumId: string | null
  artwork: string
  duration: number
  explicit: boolean
}

export type Album = {
  id: string
  name: string
  artist: string
  artistId: string | null
  artwork: string
  year: string
  type: 'ALBUM' | 'SINGLE' | 'EP'
  trackCount: number | null
}

export type Artist = {
  id: string
  name: string
  image: string
  followers: number | null
}

const LS = {
  follows: 'aurelium:music:follows',
} as const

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

export const music = reactive({
  queue: [] as Track[],
  index: -1,
  playing: false,
  loading: false,
  volume: 1,
  currentTime: 0,
  duration: 0,
  follows: loadArray<string>(LS.follows),
  playerOpen: false,
})

export function trackKey(track: Track): string {
  return track.id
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

let audio: HTMLAudioElement | null = null
let playToken = 0

function getAudio(): HTMLAudioElement {
  if (audio) return audio
  const el = new Audio()
  el.preload = 'metadata'
  el.volume = music.volume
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
  audio = el
  return el
}

export type TidalSearchResults = {
  tracks: Track[]
  albums: Album[]
  artists: Artist[]
}

async function fetchJson<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, init)
  if (!res.ok) throw new Error(`Tidal API answered ${res.status}`)
  return (await res.json()) as T
}

export async function tidalSearch(q: string, limit = 25): Promise<TidalSearchResults> {
  const query = q.trim()
  if (!query) return { tracks: [], albums: [], artists: [] }
  const data = await fetchJson<TidalSearchResults>(
    `/api/tidal/search?q=${encodeURIComponent(query)}&limit=${limit}`,
  )
  return {
    tracks: data.tracks ?? [],
    albums: data.albums ?? [],
    artists: data.artists ?? [],
  }
}

export async function tidalChart(): Promise<Track[]> {
  const data = await fetchJson<{ tracks?: Track[] }>('/api/tidal/chart')
  return data.tracks ?? []
}

export async function tidalAlbum(id: string): Promise<Album & { tracks: Track[] }> {
  return fetchJson<Album & { tracks: Track[] }>(`/api/tidal/album/${encodeURIComponent(id)}`)
}

export async function tidalArtist(
  id: string,
): Promise<Artist & { tracks: Track[]; albums: Album[] }> {
  return fetchJson<Artist & { tracks: Track[]; albums: Album[] }>(
    `/api/tidal/artist/${encodeURIComponent(id)}`,
  )
}

type PlaybackResolution = {
  url: string
  duration?: number
}

async function resolveAudio(track: Track): Promise<PlaybackResolution> {
  const res = await fetch(`/api/tidal/playback/${encodeURIComponent(track.id)}`)
  if (!res.ok) throw new Error(`playback answered ${res.status}`)

  const body = (await res.json()) as { url?: string; mimeType?: string; duration?: number }
  if (!body.url) throw new Error('No stream available')

  return { url: body.url, duration: body.duration }
}

async function loadCurrent(): Promise<void> {
  const track = currentTrack()
  if (!track) return
  const token = ++playToken
  const el = getAudio()
  el.pause()
  music.loading = true
  music.currentTime = 0
  music.duration = track.duration || 0
  updateMediaSession(track)

  let resolved: PlaybackResolution
  try {
    resolved = await resolveAudio(track)
  } catch {
    if (token !== playToken) return
    music.loading = false
    music.playing = false
    return
  }
  if (token !== playToken) return

  el.src = resolved.url
  el.currentTime = 0
  const duration = resolved.duration ?? track.duration
  if (Number.isFinite(duration) && duration > 0) {
    music.duration = duration
  }

  try {
    await el.play()
  } catch {
    if (token !== playToken) return
    music.loading = false
    music.playing = false
    return
  }
  if (token === playToken) music.loading = false
}

export function playTracks(tracks: Track[], index = 0): void {
  if (!tracks.length) return
  const i = Math.min(Math.max(index, 0), tracks.length - 1)
  music.queue = tracks.slice()
  music.index = i
  music.playerOpen = true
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
  if (el.src) {
    void el.play().catch(() => {})
  } else {
    void loadCurrent()
  }
}

export function next(auto = false): void {
  const len = music.queue.length
  if (!len || music.index < 0) return
  const target = music.index + 1
  if (target >= len) {
    if (auto) {
      const el = getAudio()
      el.pause()
      el.currentTime = 0
      music.currentTime = 0
      return
    }
    playIndex(0)
    return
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
  if (audio) audio.volume = v
}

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

export function closePlayer(): void {
  playToken++
  const el = audio
  if (el) {
    el.pause()
    el.removeAttribute('src')
    el.load()
  }
  music.queue = []
  music.index = -1
  music.playing = false
  music.loading = false
  music.currentTime = 0
  music.duration = 0
  music.playerOpen = false
  clearMediaSession()
}

function updateMediaSession(track: Track): void {
  if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return
  try {
    navigator.mediaSession.metadata = new MediaMetadata({
      title: track.title,
      artist: track.artist,
      album: track.album || '',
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
