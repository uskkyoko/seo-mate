const MENU_ID = 'generateSeoArtifacts';
const API_BASE = 'https://seomate.onrender.com';
const GUMROAD_LINK = "https://yourseomate.gumroad.com/l/credits";

// --- GOOGLE AUTH ---

async function signInWithGoogle() {
  return new Promise((resolve, reject) => {
    chrome.identity.getAuthToken({ interactive: true }, async (token) => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message));
        return;
      }

      try {
        const response = await fetch(`${API_BASE}/api/auth/google`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ access_token: token })
        });

        if (!response.ok) {
          const err = await response.json().catch(() => ({}));
          throw new Error(err.detail || 'Authentication failed');
        }

        const userInfo = await response.json();
        // Store user info; user_id is the Google sub, used everywhere as the stable identifier
        await chrome.storage.local.set({ userInfo });
        resolve(userInfo);
      } catch (error) {
        // Revoke the cached token so the user can try again cleanly
        chrome.identity.removeCachedAuthToken({ token }, () => {});
        reject(error);
      }
    });
  });
}

async function signOut() {
  return new Promise((resolve) => {
    chrome.identity.getAuthToken({ interactive: false }, (token) => {
      const cleanup = async () => {
        await chrome.storage.local.remove(['userInfo', 'latestContext']);
        resolve();
      };
      if (token) {
        chrome.identity.removeCachedAuthToken({ token }, cleanup);
      } else {
        cleanup();
      }
    });
  });
}

async function getCurrentUser() {
  const result = await chrome.storage.local.get(['userInfo']);
  return result.userInfo || null;
}

// --- CONTEXT MENU ---

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({
    id: MENU_ID,
    title: 'Generate SEO assets',
    contexts: ['image']
  });
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId !== MENU_ID || !info.srcUrl) return;

  const contextData = {
    imageUrl: info.srcUrl,
    pageTitle: tab.title,
    pageUrl: tab.url,
    keywords: []
  };

  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: () => {
        const metaKeywords = document.querySelector('meta[name="keywords"]')?.content;
        const keywords = metaKeywords
          ? metaKeywords.split(',').map(k => k.trim()).filter(k => k)
          : [];
        return { title: document.title, url: window.location.href, keywords };
      }
    });

    if (results?.[0]?.result) {
      contextData.pageTitle = results[0].result.title;
      contextData.pageUrl = results[0].result.url;
      contextData.keywords = results[0].result.keywords;
    }
  } catch (err) {
    console.warn('Page scraping failed:', err);
  }

  await chrome.storage.local.set({ latestContext: contextData }).catch(console.error);

  chrome.action.openPopup().catch(console.error);
});

// --- MESSAGE HANDLER ---

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {

  if (message.action === 'google-sign-in') {
    signInWithGoogle()
      .then(userInfo => sendResponse({ success: true, userInfo }))
      .catch(error => sendResponse({ success: false, error: error.message }));
    return true;
  }

  if (message.action === 'sign-out') {
    signOut()
      .then(() => sendResponse({ success: true }))
      .catch(error => sendResponse({ success: false, error: error.message }));
    return true;
  }

  if (message.action === 'get-user') {
    getCurrentUser()
      .then(userInfo => sendResponse({ userInfo }))
      .catch(() => sendResponse({ userInfo: null }));
    return true;
  }

  if (message.action === 'get-context') {
    (async () => {
      try {
        const userInfo = await getCurrentUser();
        const result = await chrome.storage.local.get(['latestContext']);
        sendResponse({
          ...(result.latestContext || {}),
          userInfo
        });
      } catch (error) {
        console.error('Failed to get context:', error);
        sendResponse({ userInfo: null, imageUrl: null });
      }
    })();
    return true;
  }

  if (message.action === 'generate-seo') {
    callBackend(message.payload)
      .then(data => sendResponse({ success: true, data }))
      .catch(error => sendResponse({ success: false, error: error.message, code: error.code }));
    return true;
  }

  if (message.action === 'refresh-credits') {
    (async () => {
      try {
        const userInfo = await getCurrentUser();
        if (!userInfo) { sendResponse({ success: false }); return; }
        const response = await fetch(`${API_BASE}/api/credits/${userInfo.user_id}`);
        const data = await response.json();
        sendResponse({ success: true, credits: data.credits });
      } catch {
        sendResponse({ success: false });
      }
    })();
    return true;
  }

  if (message.action === 'get-history') {
    (async () => {
      try {
        const userInfo = await getCurrentUser();
        if (!userInfo) {
          sendResponse({ success: false, error: 'Not signed in' });
          return;
        }
        const response = await fetch(`${API_BASE}/api/history/${userInfo.user_id}`);
        if (!response.ok) throw new Error('Failed to fetch history');
        const data = await response.json();
        sendResponse({ success: true, generations: data.generations });
      } catch (error) {
        sendResponse({ success: false, error: error.message });
      }
    })();
    return true;
  }

  if (message.action === 'redeem-license') {
    (async () => {
      try {
        const response = await fetch(`${API_BASE}/api/license/verify`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            user_id: message.userId,
            license_key: message.licenseKey
          })
        });
        const data = await response.json();
        if (!response.ok) {
          sendResponse({ success: false, error: data.detail || 'Invalid license key.' });
        } else {
          sendResponse({ success: true, credits_added: data.credits_added, new_credits: data.new_credits });
        }
      } catch (e) {
        sendResponse({ success: false, error: 'Network error. Please try again.' });
      }
    })();
    return true;
  }

  if (message.action === 'create-checkout') {
    (async () => {
      try {
        const userInfo = await getCurrentUser();
        if (!userInfo) {
          sendResponse({ success: false, error: 'Sign in first to purchase credits.' });
          return;
        }
        const url = `${GUMROAD_LINK}?custom_fields[user_id]=${encodeURIComponent(userInfo.user_id)}`;
        sendResponse({ success: true, url });
      } catch (e) {
        sendResponse({ success: false, error: e.message });
      }
    })();
    return true;
  }

  return false;
});

// --- BACKEND CALL ---

async function callBackend(payload) {
  const userInfo = await getCurrentUser();
  if (!userInfo) {
    throw new Error('You must be signed in to generate assets.');
  }

  let context = {};
  try {
    const storageResult = await chrome.storage.local.get(['latestContext']);
    context = storageResult.latestContext || {};
  } catch (error) {
    console.warn('Failed to read context from storage:', error);
  }

  const requestBody = {
    user_id: userInfo.user_id,
    image_url: context.imageUrl || null,
    page_title: null,
    page_url: context.pageUrl || null,
    keywords: context.keywords || [],
    include_title: payload.includeTitle,
    include_description: payload.includeDescription,
    include_tags: payload.includeTags,
    include_alt_text: payload.includeAltText,
    include_file_name: payload.includeFileName,
    tag_count: payload.tagCount
  };

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 30000);

  try {
    const response = await fetch(`${API_BASE}/api/seo/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(requestBody),
      signal: controller.signal
    });

    clearTimeout(timeoutId);

    let data;
    try {
      data = await response.json();
    } catch {
      throw new Error('Invalid response from server. Please try again.');
    }

    if (!response.ok) {
      const error = new Error(data.detail || 'Server error');
      error.code = response.status;
      throw error;
    }

    return {
      metaTitle: data.meta_title,
      metaDescription: data.meta_description,
      altText: data.alt_text,
      fileName: data.file_name,
      tags: data.tags || [],
      remainingCredits: data.remaining_credits
    };
  } catch (error) {
    clearTimeout(timeoutId);
    if (error.name === 'AbortError') {
      throw new Error('Request timed out. Please check your connection and try again.');
    }
    throw error;
  }
}
