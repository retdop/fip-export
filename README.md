# FIP Export to Spotify

A Firefox extension that detects the currently playing track on Radio France stations (FIP, France Inter, France Musique, etc.) and lets you save it to your Spotify library or add it to a playlist.

## Features

- Detects currently playing tracks on radiofrance.fr and fip.fr
- Supports all Radio France stations: FIP (+ thematic webradios), France Inter, France Musique, France Culture, franceinfo
- Searches Spotify for matching tracks with multiple result navigation
- Save/like tracks to your Spotify library
- Add tracks to any of your Spotify playlists
- Auto-detects the active station from the page URL
- Dual detection: content script DOM scraping + Radio France livemeta API polling

## Supported Stations

| Station | ID |
|---------|-----|
| FIP | 7 |
| FIP Rock | 64 |
| FIP Jazz | 65 |
| FIP Groove | 66 |
| FIP Pop | 67 |
| FIP Electro | 68 |
| FIP Monde | 69 |
| FIP Reggae | 70 |
| FIP Metal | 71 |
| FIP Hip-Hop | 74 |
| France Inter | 1 |
| franceinfo | 2 |
| France Musique | 5 |
| France Culture | 6 |

## Installation

### From source (temporary add-on)

1. Clone or download this repository
2. Open Firefox and go to `about:debugging#/runtime/this-firefox`
3. Click **Load Temporary Add-on...**
4. Select the `manifest.json` file from this directory

### Permanent installation

Package the extension as an `.xpi` file and install via `about:addons`, or submit to [addons.mozilla.org](https://addons.mozilla.org).

## Setup

### 1. Create a Spotify App

1. Go to the [Spotify Developer Dashboard](https://developer.spotify.com/dashboard)
2. Log in with your Spotify account
3. Click **Create App**
4. Fill in:
   - **App name**: FIP Export (or any name you like)
   - **App description**: Export Radio France tracks to Spotify
   - **Redirect URI**: Copy the redirect URI shown in the extension settings page (it looks like `https://<extension-id>.extensions.allizom.org/`)
   - **Which API/SDKs are you planning to use?**: Select **Web API**
5. Save the app
6. Copy the **Client ID**

### 2. Configure the Extension

1. Click the extension icon in the toolbar, then click the gear icon (or right-click the icon → **Extension Options**)
2. Paste your Spotify **Client ID**
3. Click **Save**

### 3. Connect Spotify

1. Navigate to any Radio France station page (e.g., [fip.fr](https://www.radiofrance.fr/fip))
2. Click the FIP Export extension icon
3. Click **Connect Spotify**
4. Authorize the app in the Spotify login window

## Usage

1. Listen to any Radio France station on radiofrance.fr or fip.fr
2. Click the extension icon to see the currently playing track
3. The extension automatically searches Spotify for a matching track
4. Use the arrow buttons to navigate between search results if the first match isn't correct
5. Click **Save to Library** to add the track to your liked songs
6. Select a playlist from the dropdown and click **Add** to add it to a playlist

## How It Works

The extension uses two methods to detect the currently playing track:

1. **Radio France Livemeta API**: Polls `https://api.radiofrance.fr/livemeta/pull/{stationId}` every 15 seconds for real-time track metadata (no API key required)
2. **Content Script**: Scrapes the DOM on radiofrance.fr pages using MutationObserver to detect track changes in the player UI

Spotify integration uses the OAuth 2.0 Authorization Code with PKCE flow, which is secure for browser extensions (no client secret needed).

## Privacy

- Your Spotify tokens are stored locally in the browser extension storage
- No data is sent to any third-party server
- The extension only communicates with Radio France's public API and Spotify's official API

## License

MIT
