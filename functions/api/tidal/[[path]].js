const TIDAL_CLIENT_ID = 'mFsqxcnJ9cJv5Jif';
const TIDAL_CLIENT_SECRET = 'Ko5ukOy4Ty7eF2YNm9wyVi7sKf4vyosBjYaQNNGbjF4=';
const CC = 'US';

const TIDAL_AUTH = 'https://auth.tidal.com/v1/oauth2';
const TIDAL_V2 = 'https://openapi.tidal.com/v2';

const basicAuth = () =>
  'Basic ' + btoa(`${TIDAL_CLIENT_ID}:${TIDAL_CLIENT_SECRET}`);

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

const json = (status, body) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

export async function onRequest(context) {
  const { request, params } = context;
  if (request.method !== 'GET') return json(404, { error: 'Not found' });
  const segments = params.path ?? [];
  const url = new URL(request.url);
  try {
    if (segments.length === 1 && segments[0] === 'search') {
      const q = url.searchParams.get('q') || '';
      const limit = Math.min(Number(url.searchParams.get('limit')) || 25, 50);
      if (!q) return json(400, { error: 'Missing q' });
      return json(200, await tidalSearch(q, limit));
    }

    if (segments.length === 1 && segments[0] === 'chart') {
      return json(200, { tracks: await playlistTracks('top hits', 'chart') });
    }

    if (segments.length === 2 && segments[0] === 'album') {
      return json(200, await tidalAlbum(segments[1]));
    }

    if (segments.length === 2 && segments[0] === 'artist') {
      return json(200, await tidalArtist(segments[1]));
    }

    if (segments.length === 2 && segments[0] === 'playback') {
      return json(401, { error: 'Tidal account not linked' });
    }

    return json(404, { error: 'Not found' });
  } catch (err) {
    return json(502, { error: String(err?.message || err) });
  }
}
