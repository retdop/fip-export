// =============================================================================
// FIP Export to Spotify - Options Script
// =============================================================================

(function () {
  "use strict";

  const clientIdInput = document.getElementById("client-id");
  const saveBtn = document.getElementById("save-btn");
  const clearBtn = document.getElementById("clear-btn");
  const statusEl = document.getElementById("status");
  const redirectUriEl = document.getElementById("redirect-uri");

  function showStatus(message, type) {
    statusEl.textContent = message;
    statusEl.className = `status status-${type}`;
    setTimeout(() => {
      statusEl.className = "status";
    }, 3000);
  }

  // Display redirect URI
  const redirectUri = browser.identity.getRedirectURL();
  redirectUriEl.textContent = redirectUri;
  redirectUriEl.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(redirectUri);
      const original = redirectUriEl.textContent;
      redirectUriEl.textContent = "Copied!";
      setTimeout(() => {
        redirectUriEl.textContent = original;
      }, 1500);
    } catch {
      // Fallback: select text
      const range = document.createRange();
      range.selectNodeContents(redirectUriEl);
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
    }
  });

  // Load saved client ID
  browser.storage.local.get("spotifyClientId").then((result) => {
    if (result.spotifyClientId) {
      clientIdInput.value = result.spotifyClientId;
    }
  });

  // Save
  saveBtn.addEventListener("click", async () => {
    const clientId = clientIdInput.value.trim();
    if (!clientId) {
      showStatus("Please enter a Client ID.", "error");
      return;
    }
    if (clientId.length < 10) {
      showStatus("That doesn't look like a valid Client ID.", "error");
      return;
    }

    await browser.storage.local.set({ spotifyClientId: clientId });
    showStatus("Client ID saved!", "success");
  });

  // Clear
  clearBtn.addEventListener("click", async () => {
    clientIdInput.value = "";
    await browser.storage.local.remove(["spotifyClientId", "spotifyTokens"]);
    showStatus("Settings cleared.", "success");
  });
})();
