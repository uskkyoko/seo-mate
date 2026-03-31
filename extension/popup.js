// --- ELEMENT REFS ---
const loginScreen = document.getElementById('login-screen');
const appSection = document.getElementById('app');
const loginStatus = document.getElementById('login-status');
const googleSignInBtn = document.getElementById('google-sign-in-btn');

const userHeader = document.getElementById('user-header');
const userAvatar = document.getElementById('user-avatar');
const userAvatarPlaceholder = document.getElementById('user-avatar-placeholder');
const userName = document.getElementById('user-name');
const userCreditsBadge = document.getElementById('user-credits-badge');
const signOutBtn = document.getElementById('sign-out-btn');

const tabGenerateBtn = document.getElementById('tab-generate-btn');
const tabHistoryBtn = document.getElementById('tab-history-btn');
const generateTab = document.getElementById('generate-tab');
const historySection = document.getElementById('history-section');
const historyList = document.getElementById('history-list');

const imagePreview = document.getElementById('image-preview');
const contextHint = document.getElementById('context-hint');
const form = document.getElementById('options-form');
const statusEl = document.getElementById('status');
const resultsSection = document.getElementById('results');
const upgradeContainer = document.getElementById('upgrade-container');
const upgradeBtn = document.getElementById('upgrade-btn');
const licenseKeyInput = document.getElementById('license-key-input');
const redeemBtn = document.getElementById('redeem-btn');
const licenseMsg = document.getElementById('license-msg');

const titleBlock = document.getElementById('title-block');
const descriptionBlock = document.getElementById('description-block');
const altTextBlock = document.getElementById('alt-text-block');
const fileNameBlock = document.getElementById('file-name-block');
const tagsBlock = document.getElementById('tags-block');

const titleResult = document.getElementById('title-result');
const descriptionResult = document.getElementById('description-result');
const altTextResult = document.getElementById('alt-text-result');
const fileNameResult = document.getElementById('file-name-result');
const tagsResult = document.getElementById('tags-result');
const copyButton = document.getElementById('copy');

let currentImageUrl = null;
let latestPayload = null;
let currentUser = null;

// --- INIT ---
document.addEventListener('DOMContentLoaded', () => {
  chrome.runtime.sendMessage({ action: 'get-user' }, (response) => {
    if (chrome.runtime.lastError || !response?.userInfo) {
      showLoginScreen();
    } else {
      showApp(response.userInfo);
    }
  });
});

// --- AUTH ---
googleSignInBtn.addEventListener('click', () => {
  googleSignInBtn.disabled = true;
  googleSignInBtn.textContent = 'Signing in...';
  loginStatus.textContent = '';

  chrome.runtime.sendMessage({ action: 'google-sign-in' }, (response) => {
    googleSignInBtn.disabled = false;
    googleSignInBtn.innerHTML = `
      <svg width="18" height="18" viewBox="0 0 18 18" xmlns="http://www.w3.org/2000/svg">
        <path d="M17.64 9.2c0-.637-.057-1.251-.164-1.84H9v3.481h4.844c-.209 1.125-.843 2.078-1.796 2.717v2.258h2.908c1.702-1.567 2.684-3.875 2.684-6.615z" fill="#4285F4"/>
        <path d="M9 18c2.43 0 4.467-.806 5.956-2.18l-2.908-2.259c-.806.54-1.837.86-3.048.86-2.344 0-4.328-1.584-5.036-3.711H.957v2.332A8.997 8.997 0 0 0 9 18z" fill="#34A853"/>
        <path d="M3.964 10.71A5.41 5.41 0 0 1 3.682 9c0-.593.102-1.17.282-1.71V4.958H.957A8.996 8.996 0 0 0 0 9c0 1.452.348 2.827.957 4.042l3.007-2.332z" fill="#FBBC05"/>
        <path d="M9 3.58c1.321 0 2.508.454 3.44 1.345l2.582-2.58C13.463.891 11.426 0 9 0A8.997 8.997 0 0 0 .957 4.958L3.964 7.29C4.672 5.163 6.656 3.58 9 3.58z" fill="#EA4335"/>
      </svg>
      Sign in with Google`;

    if (chrome.runtime.lastError || !response?.success) {
      loginStatus.textContent = response?.error || 'Sign in failed. Please try again.';
      return;
    }
    showApp(response.userInfo);
  });
});

signOutBtn.addEventListener('click', () => {
  chrome.runtime.sendMessage({ action: 'sign-out' }, () => {
    currentUser = null;
    showLoginScreen();
  });
});

function showLoginScreen() {
  loginScreen.style.display = 'flex';
  appSection.style.display = 'none';
}

function showApp(userInfo) {
  currentUser = userInfo;
  loginScreen.style.display = 'none';
  appSection.style.display = 'block';
  updateUserHeader(userInfo);
  requestContext();

  // Fetch fresh credits from DB — cached userInfo can be stale
  chrome.runtime.sendMessage({ action: 'refresh-credits' }, (response) => {
    if (chrome.runtime.lastError) return; // service worker was sleeping, ignore
    if (response?.success && response.credits !== undefined) {
      updateCreditsDisplay(response.credits);
    }
  });
}

function updateUserHeader(userInfo) {
  userHeader.style.display = 'flex';

  if (userInfo.picture) {
    userAvatar.src = userInfo.picture;
    userAvatar.style.display = 'block';
    userAvatarPlaceholder.style.display = 'none';
  } else {
    userAvatar.style.display = 'none';
    userAvatarPlaceholder.style.display = 'flex';
    userAvatarPlaceholder.textContent = (userInfo.name || userInfo.email || '?')[0].toUpperCase();
  }

  userName.textContent = userInfo.name || userInfo.email || 'User';
  updateCreditsDisplay(userInfo.credits);
}

function updateCreditsDisplay(credits) {
  userCreditsBadge.textContent = `${credits} credit${credits !== 1 ? 's' : ''}`;
}

// --- TAB SWITCHING ---
tabGenerateBtn.addEventListener('click', () => switchTab('generate'));
tabHistoryBtn.addEventListener('click', () => {
  switchTab('history');
  loadHistory();
});

function switchTab(tab) {
  if (tab === 'generate') {
    generateTab.style.display = 'block';
    historySection.style.display = 'none';
    tabGenerateBtn.classList.add('active');
    tabHistoryBtn.classList.remove('active');
  } else {
    generateTab.style.display = 'none';
    historySection.style.display = 'flex';
    tabGenerateBtn.classList.remove('active');
    tabHistoryBtn.classList.add('active');
  }
}

// --- HISTORY ---
function loadHistory() {
  historyList.innerHTML = '<p class="history-empty">Loading...</p>';

  chrome.runtime.sendMessage({ action: 'get-history' }, (response) => {
    if (chrome.runtime.lastError || !response?.success) {
      historyList.innerHTML = '<p class="history-empty">Could not load history.</p>';
      return;
    }

    const generations = response.generations || [];
    if (generations.length === 0) {
      historyList.innerHTML = '<p class="history-empty">No generations yet. Generate some SEO assets first!</p>';
      return;
    }

    historyList.innerHTML = '';
    generations.forEach(gen => {
      const item = document.createElement('div');
      item.className = 'history-item';

      const date = new Date(gen.created_at);
      const dateStr = date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });

      const tagsPreview = gen.tags?.slice(0, 3).join(', ') || '';

      item.innerHTML = `
        <div class="history-item-date">${dateStr}</div>
        <div class="history-item-title">${gen.meta_title || '(no title)'}</div>
        ${tagsPreview ? `<div class="history-item-tags">${tagsPreview}${gen.tags?.length > 3 ? '...' : ''}</div>` : ''}
      `;

      item.addEventListener('click', () => {
        switchTab('generate');
        loadHistoryItem(gen);
      });

      historyList.appendChild(item);
    });
  });
}

function loadHistoryItem(gen) {
  latestPayload = {
    metaTitle: gen.meta_title,
    metaDescription: gen.meta_description,
    altText: gen.alt_text,
    fileName: gen.file_name,
    tags: gen.tags || []
  };

  renderResults(latestPayload);
  setStatus('Loaded from history.');

  if (gen.image_url) {
    imagePreview.src = gen.image_url;
    imagePreview.style.display = 'block';
  }
}

// --- CONTEXT ---
function requestContext() {
  chrome.runtime.sendMessage({ action: 'get-context' }, (response) => {
    if (chrome.runtime.lastError) {
      setStatus('Unable to retrieve context. Right-click an image first.');
      return;
    }

    currentImageUrl = response?.imageUrl ?? null;
    if (currentImageUrl) {
      imagePreview.src = currentImageUrl;
      imagePreview.style.display = 'block';
      contextHint.textContent = 'Image captured from the page.';
    } else {
      imagePreview.style.display = 'none';
      contextHint.textContent = 'Right-click an image and choose "Generate SEO assets".';
    }
  });
}

// --- GENERATE ---
form.addEventListener('submit', handleSubmit);
copyButton.addEventListener('click', handleCopy);
upgradeBtn.addEventListener('click', handleUpgrade);
redeemBtn.addEventListener('click', handleRedeem);

function handleSubmit(event) {
  event.preventDefault();

  const includeTitle = document.getElementById('option-title').checked;
  const includeDescription = document.getElementById('option-description').checked;
  const includeAltText = document.getElementById('option-alt-text').checked;
  const includeFileName = document.getElementById('option-file-name').checked;
  const includeTags = document.getElementById('option-tags').checked;

  const tagCountInput = document.getElementById('tag-count');
  let tagCount = parseInt(tagCountInput.value, 10);
  if (isNaN(tagCount) || tagCount < 1) tagCount = 5;
  else if (tagCount > 30) { tagCount = 30; tagCountInput.value = 30; }

  if (!includeTitle && !includeDescription && !includeTags && !includeAltText && !includeFileName) {
    setStatus('Select at least one asset to generate.');
    return;
  }

  setStatus('Generating assets...');
  toggleForm(true);
  resultsSection.style.display = 'none';
  upgradeContainer.style.display = 'none';

  const payload = { imageUrl: currentImageUrl, includeTitle, includeDescription, includeAltText, includeFileName, includeTags, tagCount };

  chrome.runtime.sendMessage({ action: 'generate-seo', payload }, (response) => {
    toggleForm(false);

    if (chrome.runtime.lastError) {
      setStatus('Connection error: ' + chrome.runtime.lastError.message);
      return;
    }

    if (!response?.success) {
      if (response?.code === 403) {
        setStatus('');
        upgradeContainer.style.display = 'block';
      } else {
        setStatus(response?.error || 'Generation failed.');
      }
      return;
    }

    latestPayload = response.data;
    renderResults(response.data);

    resultsSection.scrollIntoView({ behavior: 'smooth', block: 'start' });

    const creditsLeft = response.data.remainingCredits;
    if (creditsLeft !== undefined) {
      updateCreditsDisplay(creditsLeft);
      setStatus(`Assets ready. (${creditsLeft} credit${creditsLeft !== 1 ? 's' : ''} remaining)`);
    } else {
      setStatus('Assets ready.');
    }
  });
}

function handleUpgrade() {
  upgradeBtn.textContent = 'Opening...';
  chrome.runtime.sendMessage({ action: 'create-checkout' }, (response) => {
    upgradeBtn.textContent = 'Buy More Credits';
    if (response?.success && response.url) {
      chrome.tabs.create({ url: response.url });
    } else {
      setStatus(response?.error || 'Could not open checkout link.');
    }
  });
}

// --- REDEEM LICENSE KEY ---
function handleRedeem() {
  const key = licenseKeyInput.value.trim();
  if (!key) {
    licenseMsg.style.color = '#c2410c';
    licenseMsg.textContent = 'Paste your license key first.';
    return;
  }
  if (!currentUser) {
    licenseMsg.style.color = '#c2410c';
    licenseMsg.textContent = 'Sign in first to redeem a key.';
    return;
  }

  redeemBtn.disabled = true;
  redeemBtn.textContent = 'Verifying...';
  licenseMsg.textContent = '';

  chrome.runtime.sendMessage(
    { action: 'redeem-license', licenseKey: key, userId: currentUser.user_id },
    (response) => {
      redeemBtn.disabled = false;
      redeemBtn.textContent = 'Redeem';

      if (chrome.runtime.lastError || !response?.success) {
        licenseMsg.style.color = '#c2410c';
        licenseMsg.textContent = response?.error || 'Redemption failed. Check your key.';
        return;
      }

      licenseMsg.style.color = '#166534';
      licenseMsg.textContent = `✓ ${response.credits_added} credits added!`;
      updateCreditsDisplay(response.new_credits);
      licenseKeyInput.value = '';

      // Hide the paywall after a short delay
      setTimeout(() => {
        upgradeContainer.style.display = 'none';
        licenseMsg.textContent = '';
      }, 2000);
    }
  );
}

// --- RENDER RESULTS ---
function renderResults(data) {
  if (!data) return;

  const { metaTitle, metaDescription, altText, fileName, tags } = data;

  const updateBlock = (block, contentEl, content) => {
    if (!block || !contentEl) return;
    if (content && content.trim()) {
      contentEl.textContent = content;
      block.hidden = false;
    } else {
      block.hidden = true;
    }
  };

  updateBlock(titleBlock, titleResult, metaTitle);
  updateBlock(descriptionBlock, descriptionResult, metaDescription);
  updateBlock(altTextBlock, altTextResult, altText);
  updateBlock(fileNameBlock, fileNameResult, fileName);

  if (Array.isArray(tags) && tags.length > 0) {
    tagsResult.innerHTML = '';
    tags.forEach(tag => {
      const li = document.createElement('li');
      li.textContent = tag;
      tagsResult.appendChild(li);
    });
    tagsBlock.hidden = false;
  } else {
    tagsBlock.hidden = true;
    tagsResult.innerHTML = '';
  }

  const hasContent = Boolean(
    (metaTitle?.trim()) || (metaDescription?.trim()) ||
    (altText?.trim()) || (fileName?.trim()) ||
    (Array.isArray(tags) && tags.length > 0)
  );

  resultsSection.style.display = hasContent ? 'flex' : 'none';
}

// --- COPY ---
function handleCopy() {
  if (!latestPayload) {
    setStatus('Generate content before copying.');
    return;
  }

  const { metaTitle, metaDescription, altText, fileName, tags } = latestPayload;
  const assembled = [
    metaTitle ? `Meta Title: ${metaTitle}` : null,
    metaDescription ? `Meta Description: ${metaDescription}` : null,
    altText ? `Alt Text: ${altText}` : null,
    fileName ? `File Name: ${fileName}` : null,
    tags?.length ? `Tags: ${tags.join(', ')}` : null
  ].filter(Boolean).join('\n\n');

  if (!assembled) { setStatus('Nothing to copy yet.'); return; }

  navigator.clipboard.writeText(assembled)
    .then(() => setStatus('Copied to clipboard.'))
    .catch(() => setStatus('Unable to copy. Check permissions.'));
}

// --- UTILS ---
function toggleForm(disabled) {
  [...form.elements].forEach(el => el.disabled = disabled);
  copyButton.disabled = disabled;
}

function setStatus(text) {
  statusEl.textContent = text ?? '';
}
