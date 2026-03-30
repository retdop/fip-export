// =============================================================================
// FIP Export to Spotify - Content Script
// Runs on radiofrance.fr and fip.fr pages to detect currently playing track
// =============================================================================

(function () {
  "use strict";

  let lastTrackKey = null;

  // Known CSS selectors for track info on Radio France pages
  // These may change as the site updates - the API polling in background.js
  // is the more reliable source, this is a supplementary detection method
  const SELECTORS = {
    // FIP player selectors (multiple patterns for resilience)
    title: [
      '[class*="now-playing"] [class*="title"]',
      '[class*="NowPlaying"] [class*="title"]',
      '[class*="player"] [class*="song-title"]',
      '[class*="Player"] [class*="Title"]',
      '[data-testid="player-title"]',
      ".top-diffusions .song-title",
      ".playing-now .title",
      ".titre-morceau",
      ".now-playing-title"
    ],
    artist: [
      '[class*="now-playing"] [class*="artist"]',
      '[class*="NowPlaying"] [class*="artist"]',
      '[class*="player"] [class*="song-artist"]',
      '[class*="Player"] [class*="Artist"]',
      '[data-testid="player-artist"]',
      ".top-diffusions .song-artist",
      ".playing-now .artist",
      ".artiste-morceau",
      ".now-playing-artist"
    ],
    album: [
      '[class*="now-playing"] [class*="album"]',
      '[class*="NowPlaying"] [class*="album"]',
      '[class*="player"] [class*="song-album"]',
      '[data-testid="player-album"]',
      ".top-diffusions .song-album",
      ".album-morceau"
    ],
    cover: [
      '[class*="now-playing"] img',
      '[class*="NowPlaying"] img',
      '[class*="player"] [class*="cover"] img',
      '[data-testid="player-cover"] img',
      ".top-diffusions img"
    ]
  };

  function detectStation() {
    const url = window.location.href.toLowerCase();
    const hostname = window.location.hostname.toLowerCase();

    if (hostname.includes("fip.fr") || url.includes("/fip")) {
      // Check for sub-stations
      if (url.includes("rock")) return { id: 64, name: "FIP Rock" };
      if (url.includes("jazz")) return { id: 65, name: "FIP Jazz" };
      if (url.includes("groove")) return { id: 66, name: "FIP Groove" };
      if (url.includes("pop")) return { id: 67, name: "FIP Pop" };
      if (url.includes("electro")) return { id: 68, name: "FIP Electro" };
      if (url.includes("monde")) return { id: 69, name: "FIP Monde" };
      if (url.includes("reggae")) return { id: 70, name: "FIP Reggae" };
      if (url.includes("metal")) return { id: 71, name: "FIP Metal" };
      if (url.includes("hip-hop") || url.includes("hiphop")) return { id: 74, name: "FIP Hip-Hop" };
      return { id: 7, name: "FIP" };
    }
    if (url.includes("franceinter")) return { id: 1, name: "France Inter" };
    if (url.includes("franceinfo")) return { id: 2, name: "franceinfo" };
    if (url.includes("francemusique")) return { id: 5, name: "France Musique" };
    if (url.includes("franceculture")) return { id: 6, name: "France Culture" };

    return { id: 7, name: "FIP" };
  }

  function queryFirst(selectorList) {
    for (const selector of selectorList) {
      try {
        const el = document.querySelector(selector);
        if (el) {
          const text = el.textContent?.trim();
          if (text) return text;
          // For images, return src
          if (el.tagName === "IMG" && el.src) return el.src;
        }
      } catch (e) {
        // Invalid selector, skip
      }
    }
    return "";
  }

  function scrapeTrackInfo() {
    const title = queryFirst(SELECTORS.title);
    const artist = queryFirst(SELECTORS.artist);
    const album = queryFirst(SELECTORS.album);
    const cover = queryFirst(SELECTORS.cover);

    if (!title && !artist) return null;

    return { title, artist, album, cover };
  }

  function sendTrackUpdate(track) {
    if (!track || (!track.title && !track.artist)) return;

    const trackKey = `${track.artist}-${track.title}`;
    if (trackKey === lastTrackKey) return;
    lastTrackKey = trackKey;

    const station = detectStation();
    browser.runtime.sendMessage({
      type: "TRACK_DETECTED",
      title: track.title,
      artist: track.artist,
      album: track.album,
      cover: track.cover,
      station: station.name,
      stationId: station.id
    }).catch(() => {
      // Extension context may be invalidated
    });
  }

  // --- Periodic scraping ---
  function checkForTrack() {
    const track = scrapeTrackInfo();
    if (track) {
      sendTrackUpdate(track);
    }
  }

  // --- MutationObserver for dynamic content ---
  function startObserver() {
    const observer = new MutationObserver(() => {
      checkForTrack();
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true
    });

    return observer;
  }

  // --- Init ---
  // Notify background script of the station
  const station = detectStation();
  browser.runtime.sendMessage({
    type: "SET_STATION",
    stationId: station.id
  }).catch(() => {});

  // Initial check
  checkForTrack();

  // Start observer for dynamic updates
  startObserver();

  // Also poll periodically as a fallback (every 10 seconds)
  setInterval(checkForTrack, 10000);
})();
