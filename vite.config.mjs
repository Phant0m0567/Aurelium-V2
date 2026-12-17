import { fileURLToPath, URL } from 'node:url';
import { readFileSync, writeFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import VueDevTools from 'vite-plugin-vue-devtools';

const TIDAL_CLIENT_ID = 'mFsqxcnJ9cJv5Jif';
const TIDAL_CLIENT_SECRET = 'Ko5ukOy4Ty7eF2YNm9wyVi7sKf4vyosBjYaQNNGbjF4=';
const SESSION_FILE = fileURLToPath(new URL('./.tidal-session.json', import.meta.url));
const CC = 'US';

const TIDAL_AUTH = 'https://auth.tidal.com/v1/oauth2';
const TIDAL_V2 = 'https://openapi.tidal.com/v2';
const TIDAL_V1 = 'https://api.tidal.com/v1';

const basicAuth = () =>
  'Basic ' + Buffer.from(`${TIDAL_CLIENT_ID}:${TIDAL_CLIENT_SECRET}`).toString('base64');

let clientToken = '';
let clientTokenExp = 0;

async function getClientToken() {
  if (clientToken && Date.now() < clientTokenExp - 120_000) return clientToken;
  const res = await fetch(`${TIDAL_AUTH}/token`, {
    method: 'POST',
    headers: {
      Authorization: basicAuth(),
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: 'grant_type=client_credentials',
  });
  if (!res.ok) throw new Error(`client token failed (${res.status})`);
  const data = await res.json();
  clientToken = data.access_token;
  clientTokenExp = Date.now() + data.expires_in * 1000;
  return clientToken;
}

function loadSession() {
  try {
    return JSON.parse(readFileSync(SESSION_FILE, 'utf8'));
  } catch {
    return null;
  }
}

function saveSession(session) {
  try {
    writeFileSync(SESSION_FILE, JSON.stringify(session, null, 2));
  } catch {}
}

let session = loadSession();

async function getUserToken() {
  if (!session?.refreshToken) return null;
  if (session.accessToken && Date.now() < session.expiresAt - 120_000) {
    return session.accessToken;
  }
  const res = await fetch(`${TIDAL_AUTH}/token`, {
    method: 'POST',
    headers: {
      Authorization: basicAuth(),
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({
      grant_type: 'refresh_token',
      refresh_token: session.refreshToken,
    }),
  });
  if (!res.ok) {
    session = null;
    saveSession(null);
    return null;
  }
  const data = await res.json();
  session = {
    accessToken: data.access_token,
    refreshToken: data.refresh_token ?? session.refreshToken,
    expiresAt: Date.now() + data.expires_in * 1000,
  };
  saveSession(session);
  return session.accessToken;
}

async function tidalV2(path) {
  const token = await getClientToken();
  const res = await fetch(`${TIDAL_V2}${path}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.errors?.[0]?.detail || `tidal ${path} failed (${res.status})`);
  }
  return data;
}

function parseIsoDuration(iso) {
  const m = /PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/.exec(iso || '');
  if (!m) return 0;
  return (Number(m[1] || 0) * 3600) + (Number(m[2] || 0) * 60) + Number(m[3] || 0);
}

function pickArtwork(artworks, preferred = 640) {
  for (const art of artworks) {
    const files = art?.attributes?.files ?? [];
    const exact = files.find((f) => f.meta?.width === preferred);
    if (exact) return exact.href;
    const under = files
      .filter((f) => f.meta?.width <= preferred)
      .sort((a, b) => b.meta.width - a.meta.width)[0];
    if (under) return under.href;
    if (files[0]) return files[0].href;
  }
  return '';
}

function includedMap(body) {
  const map = new Map();
  for (const item of body.included ?? []) map.set(`${item.type}:${item.id}`, item);
  return map;
}

function refId(rel) {
  return rel?.data?.[0]?.id ?? null;
}

function mapTrack(track, map) {
  const attrs = track.attributes ?? {};
  const albumId = refId(track.relationships?.albums);
  const album = albumId ? map.get(`albums:${albumId}`) : null;
  const artistId = refId(track.relationships?.artists);
  const artist = artistId ? map.get(`artists:${artistId}`) : null;
  let artwork = '';
  if (album) {
    const coverId = refId(album.relationships?.coverArt);
    const cover = coverId ? map.get(`artworks:${coverId}`) : null;
    artwork = cover ? pickArtwork([cover], 320) : '';
  }
  return {
    id: String(track.id),
    title: attrs.title ?? '',
    artist: artist?.attributes?.name ?? 'Unknown artist',
    artistId: artistId ? String(artistId) : null,
    album: album?.attributes?.title ?? '',
    albumId: albumId ? String(albumId) : null,
    artwork,
    duration: parseIsoDuration(attrs.duration),
    explicit: Boolean(attrs.explicit),
  };
}

function mapAlbum(album, map) {
  const attrs = album.attributes ?? {};
  const artistId = refId(album.relationships?.artists);
  const artist = artistId ? map.get(`artists:${artistId}`) : null;
  const coverId = refId(album.relationships?.coverArt);
  const cover = coverId ? map.get(`artworks:${coverId}`) : null;
  return {
    id: String(album.id),
    name: attrs.title ?? '',
    artist: artist?.attributes?.name ?? '',
    artistId: artistId ? String(artistId) : null,
    artwork: cover ? pickArtwork([cover], 640) : '',
    year: (attrs.releaseDate ?? '').slice(0, 4),
    type: attrs.albumType ?? 'ALBUM',
    trackCount: attrs.numberOfTrackItems ?? attrs.numberOfItems ?? null,
  };
}

function mapArtist(artist, map) {
  const attrs = artist.attributes ?? {};
  const artId = refId(artist.relationships?.profileArt);
  const art = artId ? map.get(`artworks:${artId}`) : null;
  return {
    id: String(artist.id),
    name: attrs.name ?? '',
    image: art ? pickArtwork([art], 480) : '',
    followers: attrs.numberOfFollowers ?? null,
  };
}

async function tidalSearch(query, limit = 25) {
  const include = [
    'tracks.albums.coverArt',
    'tracks.artists',
    'albums.coverArt',
    'albums.artists',
    'artists.profileArt',
  ].join(',');
  const body = await tidalV2(
    `/searchResults?countryCode=${CC}&filter%5Bquery%5D=${encodeURIComponent(query)}` +
      `&include=${encodeURIComponent(include)}&limit=${limit}`,
  );
  const result = { tracks: [], albums: [], artists: [] };
  const rel = body.data?.[0]?.relationships ?? {};
  const map = includedMap(body);
  for (const ref of rel.tracks?.data ?? []) {
    const t = map.get(`tracks:${ref.id}`);
    if (t) result.tracks.push(mapTrack(t, map));
  }
  for (const ref of rel.albums?.data ?? []) {
    const a = map.get(`albums:${ref.id}`);
    if (a) result.albums.push(mapAlbum(a, map));
  }
  for (const ref of rel.artists?.data ?? []) {
    const a = map.get(`artists:${ref.id}`);
    if (a) result.artists.push(mapArtist(a, map));
  }
  return result;
}

const playlistCache = new Map();

async function playlistTracks(query, cacheKey) {
  const cached = playlistCache.get(cacheKey);
  if (cached && Date.now() < cached.exp) return cached.tracks;

  const found = await tidalV2(
    `/searchResults?countryCode=${CC}&include=playlists&filter%5Bquery%5D=${encodeURIComponent(query)}&limit=1`,
  );
  const playlistRefs = (found.data?.[0]?.relationships?.playlists?.data ?? []).slice(0, 3);

  const seen = new Set();
  const tracks = [];
  for (const ref of playlistRefs) {
    const body = await tidalV2(
      `/playlists/${ref.id}?countryCode=${CC}` +
        `&include=${encodeURIComponent('items.artists,items.albums.coverArt')}`,
    );
    const map = includedMap(body);
    const refs = body.data?.relationships?.items?.data ?? [];
    for (const itemRef of refs) {
      const t = map.get(`tracks:${itemRef.id}`);
      if (!t || seen.has(String(t.id))) continue;
      seen.add(String(t.id));
      tracks.push(mapTrack(t, map));
    }
  }
  playlistCache.set(cacheKey, { tracks, exp: Date.now() + 10 * 60 * 1000 });
  return tracks;
}

async function tidalAlbum(id) {
  const body = await tidalV2(
    `/albums/${id}?countryCode=${CC}` +
      `&include=${encodeURIComponent('coverArt,artists,items.artists')}&limit=100`,
  );
  const map = includedMap(body);
  const album = mapAlbum(body.data, map);
  const refs = body.data?.relationships?.items?.data ?? [];
  const tracks = [];
  for (const ref of refs) {
    const t = map.get(`tracks:${ref.id}`);
    if (t) {
      const track = mapTrack(t, map);
      track.artwork = album.artwork || track.artwork;
      track.album = album.name || track.album;
      track.albumId = album.id;
      tracks.push(track);
    }
  }
  return { ...album, tracks };
}

async function tidalArtist(id) {
  const body = await tidalV2(
    `/artists/${id}?countryCode=${CC}` +
      `&include=${encodeURIComponent('profileArt,tracks.albums.coverArt,tracks.artists')}` +
      `&collapseBy=NONE&limit=100`,
  );
  const map = includedMap(body);
  const artist = mapArtist(body.data, map);
  const trackRefs = body.data?.relationships?.tracks?.data ?? [];
  const tracks = [];
  for (const ref of trackRefs) {
    const t = map.get(`tracks:${ref.id}`);
    if (t) tracks.push(mapTrack(t, map));
  }

  const albums = [];
  try {
    const found = await tidalV2(
      `/searchResults?countryCode=${CC}` +
        `&include=${encodeURIComponent('albums.coverArt,albums.artists')}` +
        `&filter%5Bquery%5D=${encodeURIComponent(artist.name)}&limit=1`,
    );
    const foundMap = includedMap(found);
    const albumRefs = found.data?.[0]?.relationships?.albums?.data ?? [];
    const albumSeen = new Set();
    for (const ref of albumRefs) {
      const a = foundMap.get(`albums:${ref.id}`);
      if (!a) continue;
      const mapped = mapAlbum(a, foundMap);
      if (mapped.artistId !== String(id)) continue;
      const dedupeKey = mapped.name.toLowerCase();
      if (albumSeen.has(dedupeKey)) continue;
      albumSeen.add(dedupeKey);
      albums.push(mapped);
    }
  } catch {}

  return { ...artist, tracks, albums };
}

async function tidalPlaybackinfo(trackId) {
  const userToken = await getUserToken();
  if (!userToken) {
    return { status: 401, body: { error: 'Tidal account not linked' } };
  }
  const res = await fetch(
    `${TIDAL_V1}/tracks/${trackId}/playbackinfo?audioquality=HIGH&playbackmode=STREAM&assetpresentation=FULL`,
    { headers: { Authorization: `Bearer ${userToken}` } },
  );
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    return {
      status: res.status === 401 ? 401 : 502,
      body: { error: data.userMessage || `playback failed (${res.status})` },
    };
  }
  if (data.manifestMimeType !== 'application/vnd.tidal.bts' || !data.manifest) {
    return { status: 502, body: { error: 'Unsupported stream format' } };
  }
  let manifest;
  try {
    manifest = JSON.parse(Buffer.from(data.manifest, 'base64').toString('utf8'));
  } catch {
    return { status: 502, body: { error: 'Bad stream manifest' } };
  }
  const url = manifest.urls?.[0];
  if (!url) return { status: 502, body: { error: 'No stream URL' } };
  return {
    status: 200,
    body: {
      url,
      mimeType: manifest.mimeType ?? 'audio/mp4',
      codecs: manifest.codecs ?? null,
      duration: manifest.duration ?? null,
    },
  };
}

function sendJson(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(body));
}

function tidalApiPlugin() {
  return {
    name: 'tidal-api',
    configureServer(server) {
      server.middlewares.use('/api/tidal', async (req, res) => {
        const url = new URL(req.url, 'http://local');
        const path = url.pathname;
        try {
          if (req.method === 'GET' && path === '/search') {
            const q = url.searchParams.get('q') || '';
            const limit = Math.min(Number(url.searchParams.get('limit')) || 25, 50);
            if (!q) return sendJson(res, 400, { error: 'Missing q' });
            return sendJson(res, 200, await tidalSearch(q, limit));
          }

          if (req.method === 'GET' && path === '/chart') {
            return sendJson(res, 200, { tracks: await playlistTracks('top hits', 'chart') });
          }

          const albumMatch = /^\/album\/([^/]+)$/.exec(path);
          if (req.method === 'GET' && albumMatch) {
            return sendJson(res, 200, await tidalAlbum(albumMatch[1]));
          }

          const artistMatch = /^\/artist\/([^/]+)$/.exec(path);
          if (req.method === 'GET' && artistMatch) {
            return sendJson(res, 200, await tidalArtist(artistMatch[1]));
          }

          const playbackMatch = /^\/playback\/([^/]+)$/.exec(path);
          if (req.method === 'GET' && playbackMatch) {
            const out = await tidalPlaybackinfo(playbackMatch[1]);
            return sendJson(res, out.status, out.body);
          }

          return sendJson(res, 404, { error: 'Not found' });
        } catch (err) {
          return sendJson(res, 502, { error: String(err.message || err) });
        }
      });
    },
  };
}

export default defineConfig({
  root: 'src',
  publicDir: '../public',
  plugins: [VueDevTools(), vue(), tidalApiPlugin()],
  server: {
    host: true,
    port: 3000,
    strictPort: true,
    allowedHosts: true
  },
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url))
    }
  },
  build: {
    outDir: '../dist',
    emptyOutDir: true
  }
});
