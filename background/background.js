// =============================================================================
// FIP Export to Spotify - Background Script
// Handles: Spotify OAuth (PKCE), Spotify API, Radio France livemeta polling
// =============================================================================

// --- Station Map ---
const STATIONS = {
  7: { name: "FIP", slug: "fip" },
  1: { name: "France Inter", slug: "franceinter" },
  2: { name: "franceinfo", slug: "franceinfo" },
  5: { name: "France Musique", slug: "francemusique" },
  6: { name: "France Culture", slug: "franceculture" },
  64: { name: "FIP Rock", slug: "fip-rock" },
  65: { name: "FIP Jazz", slug: "fip-jazz" },
  66: { name: "FIP Groove", slug: "fip-groove" },
  67: { name: "FIP Pop", slug: "fip-pop" },
  68: { name: "FIP Electro", slug: "fip-electro" },
  69: { name: "FIP Monde", slug: "fip-monde" },
  70: { name: "FIP Reggae", slug: "fip-reggae" },
  71: { name: "FIP Metal", slug: "fip-metal" },
  74: { name: "FIP Hip-Hop", slug: "fip-hiphop" },
  78: { name: "FIP Sacre francais", slug: "fip-sacre-francais" }
};

const DEFAULT_STATION_ID = 7; // FIP

// Current track state
let currentTrack = null;
let pollingInterval = null;
let activeStationId = DEFAULT_STATION_ID;

// --- PKCE Helpers ---

function generateCodeVerifier() {
  const array = new Uint8Array(64);
  crypto.getRandomValues(array);
  return base64UrlEncode(array);
}

async function generateCodeChallenge(verifier) {
  const encoder = new TextEncoder();
  const data = encoder.encode(verifier);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return base64UrlEncode(new Uint8Array(digest));
}

function base64UrlEncode(bytes) {
  let str = "";
  for (const byte of bytes) {
    str += String.fromCharCode(byte);
  }
  return btoa(str).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

// --- Spotify OAuth ---

async function getSpotifyConfig() {
  const result = await browser.storage.local.get("spotifyClientId");
  return { clientId: result.spotifyClientId || null };
}

function getRedirectUri() {
  return browser.identity.getRedirectURL();
}

async function startSpotifyAuth() {
  const config = await getSpotifyConfig();
  if (!config.clientId) {
    throw new Error("Spotify Client ID not configured. Please set it in the extension options.");
  }

  const codeVerifier = generateCodeVerifier();
  const codeChallenge = await generateCodeChallenge(codeVerifier);
  const redirectUri = getRedirectUri();

  const scopes = [
    "user-library-modify",
    "user-library-read",
    "playlist-modify-public",
    "playlist-modify-private",
    "playlist-read-private",
    "playlist-read-collaborative"
  ].join(" ");

  const state = generateCodeVerifier().substring(0, 16);

  const authUrl = new URL("https://accounts.spotify.com/authorize");
  authUrl.searchParams.set("client_id", config.clientId);
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set("redirect_uri", redirectUri);
  authUrl.searchParams.set("code_challenge_method", "S256");
  authUrl.searchParams.set("code_challenge", codeChallenge);
  authUrl.searchParams.set("scope", scopes);
  authUrl.searchParams.set("state", state);

  const responseUrl = await browser.identity.launchWebAuthFlow({
    url: authUrl.toString(),
    interactive: true
  });

  const url = new URL(responseUrl);
  const code = url.searchParams.get("code");
  const returnedState = url.searchParams.get("state");
  const error = url.searchParams.get("error");

  if (error) {
    throw new Error(`Spotify auth error: ${error}`);
  }

  if (returnedState !== state) {
    throw new Error("State mismatch in OAuth response");
  }

  if (!code) {
    throw new Error("No authorization code received");
  }

  // Exchange code for tokens
  const tokens = await exchangeCodeForTokens(code, codeVerifier, redirectUri, config.clientId);
  return tokens;
}

async function exchangeCodeForTokens(code, codeVerifier, redirectUri, clientId) {
  const response = await fetch("https://accounts.spotify.com/api/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: redirectUri,
      client_id: clientId,
      code_verifier: codeVerifier
    })
  });

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    throw new Error(`Token exchange failed: ${errorData.error_description || response.statusText}`);
  }

  const data = await response.json();
  const tokenData = {
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
    expiresAt: Date.now() + data.expires_in * 1000
  };

  await browser.storage.local.set({ spotifyTokens: tokenData });
  return tokenData;
}

async function refreshAccessToken() {
  const config = await getSpotifyConfig();
  const result = await browser.storage.local.get("spotifyTokens");
  const tokens = result.spotifyTokens;

  if (!tokens || !tokens.refreshToken || !config.clientId) {
    throw new Error("No refresh token available. Please log in again.");
  }

  const response = await fetch("https://accounts.spotify.com/api/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "refresh_token",
      refresh_token: tokens.refreshToken,
      client_id: config.clientId
    })
  });

  if (!response.ok) {
    await browser.storage.local.remove("spotifyTokens");
    throw new Error("Token refresh failed. Please log in again.");
  }

  const data = await response.json();
  const tokenData = {
    accessToken: data.access_token,
    refreshToken: data.refresh_token || tokens.refreshToken,
    expiresAt: Date.now() + data.expires_in * 1000
  };

  await browser.storage.local.set({ spotifyTokens: tokenData });
  return tokenData;
}

async function getValidAccessToken() {
  const result = await browser.storage.local.get("spotifyTokens");
  let tokens = result.spotifyTokens;

  if (!tokens) {
    throw new Error("Not logged in to Spotify");
  }

  // Refresh if expired or expiring in next 60 seconds
  if (Date.now() >= tokens.expiresAt - 60000) {
    tokens = await refreshAccessToken();
  }

  return tokens.accessToken;
}

// --- Spotify API ---

async function spotifyFetch(endpoint, options = {}) {
  const accessToken = await getValidAccessToken();
  const headers = { Authorization: `Bearer ${accessToken}` };
  // Only set Content-Type for requests with a body
  if (options.body) {
    headers["Content-Type"] = "application/json";
  }
  Object.assign(headers, options.headers || {});

  const fetchOpts = { ...options, headers };
  const response = await fetch(`https://api.spotify.com/v1${endpoint}`, fetchOpts);

  if (response.status === 401) {
    // Token expired mid-request, try refresh once
    const newToken = (await refreshAccessToken()).accessToken;
    headers.Authorization = `Bearer ${newToken}`;
    const retryResponse = await fetch(`https://api.spotify.com/v1${endpoint}`, { ...options, headers });
    if (!retryResponse.ok) {
      const errData = await retryResponse.json().catch(() => ({}));
      throw new Error(`Spotify API error: ${errData.error?.message || retryResponse.statusText}`);
    }
    if (retryResponse.status === 204) return null;
    return retryResponse.json();
  }

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    throw new Error(`Spotify API error: ${errorData.error?.message || response.statusText}`);
  }

  if (response.status === 200) return response.json();
  return null;
}

async function searchTrack(artist, title) {
  const query = `artist:${artist} track:${title}`;
  const data = await spotifyFetch(`/search?type=track&q=${encodeURIComponent(query)}&limit=5`);
  return data.tracks?.items || [];
}

async function saveTrack(trackId) {
  await spotifyFetch(`/me/tracks?ids=${encodeURIComponent(trackId)}`, {
    method: "PUT"
  });
}

async function checkTrackSaved(trackId) {
  const data = await spotifyFetch(`/me/tracks/contains?ids=${trackId}`);
  return data?.[0] || false;
}

async function getUserPlaylists() {
  const playlists = [];
  let url = "/me/playlists?limit=50";
  while (url) {
    const data = await spotifyFetch(url);
    playlists.push(...(data.items || []));
    url = data.next ? data.next.replace("https://api.spotify.com/v1", "") : null;
  }
  return playlists;
}

async function addToPlaylist(playlistId, trackUri) {
  await spotifyFetch(`/playlists/${playlistId}/tracks`, {
    method: "POST",
    body: JSON.stringify({ uris: [trackUri] })
  });
}

async function getSpotifyUser() {
  return spotifyFetch("/me");
}

// --- Radio France Livemeta API ---

function detectStationFromUrl(url) {
  if (!url) return DEFAULT_STATION_ID;
  const lower = url.toLowerCase();

  for (const [id, info] of Object.entries(STATIONS)) {
    if (lower.includes(info.slug)) {
      return parseInt(id);
    }
  }

  if (lower.includes("fip.fr") || lower.includes("/fip")) return 7;
  if (lower.includes("franceinter")) return 1;
  if (lower.includes("franceinfo")) return 2;
  if (lower.includes("francemusique")) return 5;
  if (lower.includes("franceculture")) return 6;
  if (lower.includes("mouv")) return 75;

  return DEFAULT_STATION_ID;
}

async function fetchNowPlaying(stationId) {
  try {
    const response = await fetch(`https://api.radiofrance.fr/livemeta/pull/${stationId}`);
    if (!response.ok) return null;

    const data = await response.json();
    return parseRadioFranceResponse(data);
  } catch (e) {
    console.error("FIP Export: Error fetching livemeta:", e);
    return null;
  }
}

function parseRadioFranceResponse(data) {
  try {
    // The API returns a "now" object with current broadcast info
    // and "steps" or nested level data with song information
    // Try multiple known response formats

    // Format 1: data.now contains direct track info
    if (data.now) {
      const now = data.now;
      // Check for firstLine/secondLine/thirdLine pattern (common in newer API)
      if (now.firstLine && now.secondLine) {
        return {
          title: now.firstLine.title || now.firstLine,
          artist: now.secondLine.title || now.secondLine,
          album: now.thirdLine?.title || now.thirdLine || "",
          cover: now.visuals?.webThumbnail || now.cover || "",
          startTime: now.startTime,
          endTime: now.endTime
        };
      }
      // Check for song/performer pattern
      if (now.song || now.title) {
        return {
          title: now.song || now.title || "",
          artist: now.performer || now.artist || now.interpreters || "",
          album: now.album || "",
          cover: now.visual || now.cover || "",
          startTime: now.startTime,
          endTime: now.endTime
        };
      }
    }

    // Format 2: levels array with items
    if (data.levels) {
      for (const level of data.levels) {
        if (!level.items) continue;
        // Get the most recent item (usually the currently playing one)
        const items = Object.values(level.items);
        if (items.length === 0) continue;

        // Sort by start time descending
        items.sort((a, b) => (b.start || 0) - (a.start || 0));
        const current = items[0];

        if (current.title || current.song) {
          return {
            title: current.title || current.song || "",
            artist: current.performers || current.artist || current.authors || "",
            album: current.titreAlbum || current.album || "",
            cover: current.visual || current.cover || "",
            startTime: current.start,
            endTime: current.end
          };
        }
      }
    }

    // Format 3: steps array
    if (data.steps) {
      const steps = Array.isArray(data.steps) ? data.steps : Object.values(data.steps);
      const now = Date.now() / 1000;
      // Find current step
      const currentStep = steps.find(s => s.start <= now && s.end >= now) || steps[steps.length - 1];
      if (currentStep) {
        return {
          title: currentStep.title || currentStep.song || "",
          artist: currentStep.performers || currentStep.authors || currentStep.artist || "",
          album: currentStep.titreAlbum || currentStep.album || "",
          cover: currentStep.visual || "",
          startTime: currentStep.start,
          endTime: currentStep.end
        };
      }
    }

    return null;
  } catch (e) {
    console.error("FIP Export: Error parsing livemeta response:", e);
    return null;
  }
}

// --- Polling ---

function startPolling(stationId) {
  stopPolling();
  activeStationId = stationId || DEFAULT_STATION_ID;

  async function poll() {
    const track = await fetchNowPlaying(activeStationId);
    if (track && track.title && track.artist) {
      const trackKey = `${track.artist}-${track.title}`;
      const prevKey = currentTrack ? `${currentTrack.artist}-${currentTrack.title}` : null;
      if (trackKey !== prevKey) {
        currentTrack = {
          ...track,
          station: STATIONS[activeStationId]?.name || "Radio France",
          stationId: activeStationId,
          source: "api"
        };
      }
    }
  }

  poll(); // Immediate first poll
  pollingInterval = setInterval(poll, 15000); // Every 15 seconds
}

function stopPolling() {
  if (pollingInterval) {
    clearInterval(pollingInterval);
    pollingInterval = null;
  }
}

// --- Message Handling ---

browser.runtime.onMessage.addListener((message, sender) => {
  switch (message.type) {
    case "GET_CURRENT_TRACK":
      return Promise.resolve(currentTrack);

    case "TRACK_DETECTED":
      // Track info from content script
      if (message.artist && message.title) {
        currentTrack = {
          title: message.title,
          artist: message.artist,
          album: message.album || "",
          cover: message.cover || "",
          station: message.station || "Radio France",
          stationId: message.stationId || activeStationId,
          source: "content_script"
        };
      }
      return Promise.resolve({ ok: true });

    case "SET_STATION":
      activeStationId = message.stationId || DEFAULT_STATION_ID;
      startPolling(activeStationId);
      return Promise.resolve({ ok: true });

    case "SPOTIFY_LOGIN":
      return startSpotifyAuth()
        .then(() => ({ ok: true }))
        .catch(err => ({ error: err.message }));

    case "SPOTIFY_LOGOUT":
      return browser.storage.local.remove("spotifyTokens")
        .then(() => {
          currentTrack = null;
          return { ok: true };
        });

    case "GET_SPOTIFY_USER":
      return getSpotifyUser()
        .then(user => ({ user }))
        .catch(err => ({ error: err.message }));

    case "SEARCH_TRACK":
      return searchTrack(message.artist, message.title)
        .then(results => ({ results }))
        .catch(err => ({ error: err.message }));

    case "SAVE_TRACK":
      return saveTrack(message.trackId)
        .then(() => ({ ok: true }))
        .catch(err => ({ error: err.message }));

    case "CHECK_TRACK_SAVED":
      return checkTrackSaved(message.trackId)
        .then(saved => ({ saved }))
        .catch(err => ({ error: err.message }));

    case "GET_PLAYLISTS":
      return getUserPlaylists()
        .then(playlists => ({ playlists }))
        .catch(err => ({ error: err.message }));

    case "ADD_TO_PLAYLIST":
      return addToPlaylist(message.playlistId, message.trackUri)
        .then(() => ({ ok: true }))
        .catch(err => ({ error: err.message }));

    case "GET_STATIONS":
      return Promise.resolve({ stations: STATIONS, activeStationId });

    default:
      return Promise.resolve({ error: "Unknown message type" });
  }
});

// Start polling on extension load
startPolling(DEFAULT_STATION_ID);

// Listen for tab updates to auto-detect station
browser.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.url) {
    const detectedStation = detectStationFromUrl(changeInfo.url);
    if (detectedStation !== activeStationId) {
      activeStationId = detectedStation;
      startPolling(activeStationId);
    }
  }
});

browser.tabs.onActivated.addListener(async (activeInfo) => {
  try {
    const tab = await browser.tabs.get(activeInfo.tabId);
    if (tab.url) {
      const detectedStation = detectStationFromUrl(tab.url);
      if (detectedStation !== activeStationId) {
        activeStationId = detectedStation;
        startPolling(activeStationId);
      }
    }
  } catch (e) {
    // Tab may not be accessible
  }
});
