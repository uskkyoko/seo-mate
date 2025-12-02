const MENU_ID = 'generateSeoArtifacts';

// API Configuration
const API_BASE = 'http://127.0.0.1:8000'; // TODO: UPDATE FOR PRODUCTION

const GUMROAD_LINK = "https://yourseomate.gumroad.com/l/credits"; 

// --- IDENTITY MANAGEMENT ---
async function getUserId() {
  try {
    const result = await chrome.storage.local.get(['userId']);
    if (result.userId) return result.userId;
    
    const newId = crypto.randomUUID();
    await chrome.storage.local.set({ userId: newId });
    return newId;
  } catch (error) {
    console.error('Failed to get/set user ID:', error);
    return crypto.randomUUID();
  }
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
      contextData.pageTitle = results[0].result.title;
      contextData.pageUrl = results[0].result.url;
      contextData.keywords = results[0].result.keywords;
    }
  } catch (err) {
    console.warn('Scraping failed:', err);
  }

  try {
    await chrome.storage.local.set({ latestContext: contextData });
  } catch (error) {
    console.error('Failed to save context to storage:', error);
  }

  try {
    await chrome.action.openPopup();
  } catch (err) {
    console.error('Unable to open popup', err);
  }
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message.action === 'get-context') {
    (async () => {
      try {
        const id = await getUserId();
        const result = await chrome.storage.local.get(['latestContext']);
        const response = { 
          ...(result.latestContext || {}), 
          userId: id 
        };
        sendResponse(response);
      } catch (error) {
        console.error('Failed to get context:', error);
        const id = await getUserId();
        sendResponse({ userId: id, imageUrl: null });
      }
    })();
    return true; 
  }

  if (message.action === 'generate-seo') {
    callBackend(message.payload)
      .then((data) => {
        sendResponse({ success: true, data });
      })
      .catch((error) => {
        console.error('Backend call failed:', error);
        sendResponse({ success: false, error: error.message, code: error.code });
      });
    return true; 
  }

  if (message.action === 'create-checkout') {
    (async () => {
      try {
        const id = await getUserId();
        let finalUrl = `${GUMROAD_LINK}?custom_fields[user_id]=${encodeURIComponent(id)}`;
        sendResponse({ success: true, url: finalUrl });
      } catch (e) {
        sendResponse({ success: false, error: e.message });
      }
    })();
    return true;
  }

  if (message.action === 'check-plan-status') {
    (async () => {
      try {
        const userId = await getUserId();
        const response = await fetch(`${API_BASE}/api/debug/usage/${userId}`, {
          method: 'GET',
          headers: { 'Content-Type': 'application/json' }
        });
        
        if (response.ok) {
          const data = await response.json();
          sendResponse({ 
            success: true, 
            credits: data.credits || 0,
            remaining_credits: data.remaining_credits || data.credits || 0
          });
        } else {
          sendResponse({ success: false, credits: 0 });
        }
      } catch (error) {
        console.error('Failed to check credits:', error);
        sendResponse({ success: false, credits: 0 });
      }
    })();
    return true;
  }

  return false;
});

async function callBackend(payload) {
  let userId;
  try {
    userId = await getUserId();
  } catch (error) {
    console.error('Failed to get user ID:', error);
    throw new Error('Failed to retrieve user ID. Please try again.');
  }
  
  let context = {};
  try {
    const storageResult = await chrome.storage.local.get(['latestContext']);
    context = storageResult.latestContext || {};
  } catch (error) {
    console.warn('Failed to read context from storage:', error);
  }

  const requestBody = {
    user_id: userId,
    image_url: context.imageUrl,  
    page_title: context.pageTitle,  
    page_url: context.pageUrl,     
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
    } catch (parseError) {
      console.error('Failed to parse response:', parseError);
      throw new Error('Invalid response from server. Please try again.');
    }

    if (!response.ok) {
      console.error('Backend error:', data);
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
