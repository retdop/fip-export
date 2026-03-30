// =============================================================================
// FIP Export to Spotify - Popup Script
// =============================================================================

(function () {
  "use strict";

  // --- State ---
  let spotifyResults = [];
  let currentMatchIndex = 0;
  let isLoggedIn = false;
  let playlists = [];

  // --- DOM Elements ---
  const $ = (id) => document.getElementById(id);

  const trackLoading = $("track-loading");
  const trackContent = $("track-content");
  const noTrack = $("no-track");

  const spotifyAuthSection = $("spotify-auth-section");
  const spotifyLogin = $("spotify-login");
  const spotifyUser = $("spotify-user");
  const noClientId = $("no-client-id");
  const userName = $("user-name");

  const matchSection = $("match-section");
  const matchLoading = $("match-loading");
  const matchContent = $("match-content");
  const noMatch = $("no-match");

  const actionsSection = $("actions-section");
  const saveBtn = $("save-btn");
  const saveIcon = $("save-icon");
  const playlistSelect = $("playlist-select");
  const addPlaylistBtn = $("add-playlist-btn");
  const actionStatus = $("action-status");

  // --- Helpers ---

  function show(el) { el.classList.remove("hidden"); }
  function hide(el) { el.classList.add("hidden"); }

  function showStatus(message, type = "info") {
    actionStatus.textContent = message;
    actionStatus.className = `status status-${type}`;
    show(actionStatus);
    setTimeout(() => hide(actionStatus), 3000);
  }

  async function sendMessage(msg) {
    return browser.runtime.sendMessage(msg);
  }

  // --- Init ---

  async function init() {
    await checkConfig();
    await loadCurrentTrack();
  }

  async function checkConfig() {
    const { spotifyClientId } = await browser.storage.local.get("spotifyClientId");

    show(spotifyAuthSection);

    if (!spotifyClientId) {
      hide(spotifyLogin);
      hide(spotifyUser);
      show(noClientId);
      return;
    }

    hide(noClientId);

    // Check if logged in
    const response = await sendMessage({ type: "GET_SPOTIFY_USER" });
    if (response.user) {
      isLoggedIn = true;
      userName.textContent = response.user.display_name || response.user.id;
      hide(spotifyLogin);
      show(spotifyUser);
      await loadPlaylists();
    } else {
      isLoggedIn = false;
      show(spotifyLogin);
      hide(spotifyUser);
    }
  }

  async function loadCurrentTrack() {
    show(trackLoading);
    hide(trackContent);
    hide(noTrack);

    const track = await sendMessage({ type: "GET_CURRENT_TRACK" });

    hide(trackLoading);

    if (track && (track.title || track.artist)) {
      renderTrack(track);
      show(trackContent);

      if (isLoggedIn) {
        await searchSpotify(track.artist, track.title);
      }
    } else {
      show(noTrack);
    }
  }

  function renderTrack(track) {
    trackContent.innerHTML = "";

    if (track.cover) {
      const img = document.createElement("img");
      img.className = "track-cover";
      img.src = track.cover;
      img.alt = "";
      trackContent.appendChild(img);
    } else {
      const placeholder = document.createElement("div");
      placeholder.className = "track-cover-placeholder";
      placeholder.textContent = "\u266B";
      trackContent.appendChild(placeholder);
    }

    const details = document.createElement("div");
    details.className = "track-details";

    const title = document.createElement("div");
    title.className = "track-title";
    title.textContent = track.title || "Unknown Title";
    details.appendChild(title);

    const artist = document.createElement("div");
    artist.className = "track-artist";
    artist.textContent = track.artist || "Unknown Artist";
    details.appendChild(artist);

    if (track.album) {
      const album = document.createElement("div");
      album.className = "track-album";
      album.textContent = track.album;
      details.appendChild(album);
    }

    if (track.station) {
      const station = document.createElement("div");
      station.className = "track-station";
      station.textContent = track.station;
      details.appendChild(station);
    }

    trackContent.appendChild(details);
  }

  // --- Spotify Search ---

  async function searchSpotify(artist, title) {
    if (!artist && !title) return;

    show(matchSection);
    show(matchLoading);
    hide(matchContent);
    hide(noMatch);
    hide(actionsSection);

    const response = await sendMessage({ type: "SEARCH_TRACK", artist, title });

    hide(matchLoading);

    if (response.error) {
      showStatus(response.error, "error");
      return;
    }

    spotifyResults = response.results || [];
    currentMatchIndex = 0;

    if (spotifyResults.length > 0) {
      renderMatch();
      show(matchContent);
      show(actionsSection);
      await updateSaveButton();
      saveBtn.disabled = false;
      playlistSelect.disabled = false;
      addPlaylistBtn.disabled = !playlistSelect.value;
    } else {
      show(noMatch);
    }
  }

  function renderMatch() {
    const track = spotifyResults[currentMatchIndex];
    if (!track) return;

    const cover = $("match-cover");
    if (track.album?.images?.[0]) {
      cover.src = track.album.images[track.album.images.length > 1 ? 1 : 0].url;
      show(cover);
    } else {
      hide(cover);
    }

    $("match-title").textContent = track.name;
    $("match-artist").textContent = track.artists?.map(a => a.name).join(", ") || "";
    $("match-album").textContent = track.album?.name || "";

    $("match-counter").textContent = `${currentMatchIndex + 1} / ${spotifyResults.length}`;
    $("match-prev").disabled = currentMatchIndex === 0;
    $("match-next").disabled = currentMatchIndex >= spotifyResults.length - 1;
  }

  async function updateSaveButton() {
    const track = spotifyResults[currentMatchIndex];
    if (!track) return;

    const response = await sendMessage({ type: "CHECK_TRACK_SAVED", trackId: track.id });
    if (response.saved) {
      saveBtn.classList.add("saved");
      saveIcon.textContent = "\u2665";
      saveBtn.querySelector("span:last-child")?.remove();
      saveBtn.innerHTML = '<span id="save-icon">\u2665</span> Saved to Library';
    } else {
      saveBtn.classList.remove("saved");
      saveBtn.innerHTML = '<span id="save-icon">\u2661</span> Save to Library';
    }
  }

  // --- Playlists ---

  async function loadPlaylists() {
    const response = await sendMessage({ type: "GET_PLAYLISTS" });
    if (response.error) return;

    playlists = response.playlists || [];
    playlistSelect.innerHTML = '<option value="">Select a playlist...</option>';
    for (const pl of playlists) {
      const option = document.createElement("option");
      option.value = pl.id;
      option.textContent = pl.name;
      playlistSelect.appendChild(option);
    }
  }

  // --- Event Listeners ---

  $("login-btn").addEventListener("click", async () => {
    $("login-btn").disabled = true;
    $("login-btn").textContent = "Connecting...";
    const response = await sendMessage({ type: "SPOTIFY_LOGIN" });
    if (response.error) {
      showStatus(response.error, "error");
      $("login-btn").disabled = false;
      $("login-btn").textContent = "Connect Spotify";
    } else {
      await checkConfig();
      await loadCurrentTrack();
    }
  });

  $("logout-btn").addEventListener("click", async () => {
    await sendMessage({ type: "SPOTIFY_LOGOUT" });
    isLoggedIn = false;
    hide(spotifyUser);
    show(spotifyLogin);
    hide(matchSection);
    hide(actionsSection);
  });

  saveBtn.addEventListener("click", async () => {
    const track = spotifyResults[currentMatchIndex];
    if (!track) return;

    saveBtn.disabled = true;
    const response = await sendMessage({ type: "SAVE_TRACK", trackId: track.id });
    saveBtn.disabled = false;

    if (response.error) {
      showStatus(response.error, "error");
    } else {
      saveBtn.classList.add("saved");
      saveBtn.innerHTML = '<span id="save-icon">\u2665</span> Saved to Library';
      showStatus("Track saved to your library!", "success");
    }
  });

  addPlaylistBtn.addEventListener("click", async () => {
    const track = spotifyResults[currentMatchIndex];
    const playlistId = playlistSelect.value;
    if (!track || !playlistId) return;

    addPlaylistBtn.disabled = true;
    const response = await sendMessage({
      type: "ADD_TO_PLAYLIST",
      playlistId,
      trackUri: track.uri
    });
    addPlaylistBtn.disabled = false;

    if (response.error) {
      showStatus(response.error, "error");
    } else {
      const playlistName = playlistSelect.options[playlistSelect.selectedIndex].text;
      showStatus(`Added to "${playlistName}"!`, "success");
    }
  });

  playlistSelect.addEventListener("change", () => {
    addPlaylistBtn.disabled = !playlistSelect.value;
  });

  $("match-prev").addEventListener("click", async () => {
    if (currentMatchIndex > 0) {
      currentMatchIndex--;
      renderMatch();
      await updateSaveButton();
    }
  });

  $("match-next").addEventListener("click", async () => {
    if (currentMatchIndex < spotifyResults.length - 1) {
      currentMatchIndex++;
      renderMatch();
      await updateSaveButton();
    }
  });

  $("refresh-btn").addEventListener("click", () => {
    init();
  });

  $("options-btn").addEventListener("click", () => {
    browser.runtime.openOptionsPage();
  });

  $("footer-options").addEventListener("click", (e) => {
    e.preventDefault();
    browser.runtime.openOptionsPage();
  });

  const openOptionsBtn = $("open-options-btn");
  if (openOptionsBtn) {
    openOptionsBtn.addEventListener("click", () => {
      browser.runtime.openOptionsPage();
    });
  }

  // --- Start ---
  init();
})();
