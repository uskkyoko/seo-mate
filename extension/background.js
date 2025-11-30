const MENU_ID = 'generateSeoArtifacts';
const API_BASE = 'http://127.0.0.1:8000';
const GUMROAD_LINK = "https://yourseomate.gumroad.com/l/subscription"; 

let latestContext = {
  imageUrl: null,
  pageTitle: null,
  pageUrl: null,
  keywords: []
};

// --- IDENTITY MANAGEMENT ---
let cachedUserId = null;

async function getUserId() {
  if (cachedUserId) {
    console.log("🆔 Using Cached ID:", cachedUserId);
    return cachedUserId;
  }

  // 2. Check Chrome Storage
  try {
    const result = await chrome.storage.local.get(['userId']);
    
    if (result.userId) {
      cachedUserId = result.userId;
      console.log("💾 Found ID in Storage:", cachedUserId);
      return cachedUserId;
    }
  } catch (err) {
    console.error("❌ Error reading storage:", err);
  }
  
  const newId = crypto.randomUUID();
  try {
    await chrome.storage.local.set({ userId: newId });
    cachedUserId = newId;
    console.log("✨ Generated & Saved NEW ID:", newId);
  } catch (err) {
    console.error("❌ Error saving ID:", err);
  }
  
  return newId;
}

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({
    id: MENU_ID,
    title: 'Generate SEO assets',
    contexts: ['image']
  });
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId !== MENU_ID || !info.srcUrl) return;

  latestContext = {
    imageUrl: info.srcUrl,
    pageTitle: tab.title,
    pageUrl: tab.url,
    keywords: []
  };

  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: () => {
        const h1 = document.querySelector('h1')?.innerText;
        const metaKeywords = document.querySelector('meta[name="keywords"]')?.content;
        let keywords = [];
        if (metaKeywords) {
          keywords = metaKeywords.split(',').map(k => k.trim()).filter(k => k);
        }
        return { 
          title: h1 || document.title, 
          url: window.location.href,
          keywords: keywords
        };
      }
    });

    if (results?.[0]?.result) {
      latestContext.pageTitle = results[0].result.title;
      latestContext.pageUrl = results[0].result.url;
      latestContext.keywords = results[0].result.keywords;
    }
  } catch (err) {
    console.warn('Scraping failed:', err);
  }

  try {
    await chrome.action.openPopup();
  } catch (err) {
    console.error('Unable to open popup', err);
  }
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message.action === 'get-context') {
    sendResponse(latestContext);
    return false;
  }

  if (message.action === 'generate-seo') {
    callBackend(message.payload)
      .then((data) => sendResponse({ success: true, data }))
      .catch((error) => {
        sendResponse({ success: false, error: error.message, code: error.code });
      });
    return true; 
  }

  if (message.action === 'create-checkout') {
    getUserId().then(id => {
      const url = `${GUMROAD_LINK}?custom_fields[user_id]=${id}`;
      sendResponse({ success: true, url: url });
    });
    return true; 
  }

  return false;
});

async function callBackend(payload) {
  const userId = await getUserId(); 
  console.log("🚀 Sending request with UserID:", userId);

  const requestBody = {
    user_id: userId,
    image_url: latestContext.imageUrl,
    page_title: latestContext.pageTitle, 
    page_url: latestContext.pageUrl,
    keywords: latestContext.keywords, 
    include_title: payload.includeTitle,
    include_description: payload.includeDescription,
    include_tags: payload.includeTags,
    include_alt_text: payload.includeAltText,
    include_file_name: payload.includeFileName,
    tag_count: payload.tagCount
  };

  const response = await fetch(`${API_BASE}/api/seo/generate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(requestBody)
  });

  const data = await response.json();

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
    tags: data.tags,
    remainingCredits: data.remaining_credits
  };
}