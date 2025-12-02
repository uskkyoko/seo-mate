const imagePreview = document.getElementById('image-preview');
const contextHint = document.getElementById('context-hint');
const form = document.getElementById('options-form');
const statusEl = document.getElementById('status');
const resultsSection = document.getElementById('results');

// Upgrade Elements (The Paywall)
const upgradeContainer = document.getElementById('upgrade-container');
const upgradeBtn = document.getElementById('upgrade-btn');
const userIdDisplay = document.getElementById('user-id-display');
const copyIdBtn = document.getElementById('copy-id-btn');

// License Key Elements
const licenseInput = document.getElementById('license-input');
const verifyBtn = document.getElementById('verify-btn');
const verifyMsg = document.getElementById('verify-msg');

// Elements for Results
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

// --- INITIALIZATION ---
document.addEventListener('DOMContentLoaded', () => {
  requestContext();
});

if (form) {
  form.addEventListener('submit', handleSubmit);
} else {
  console.error('Form element not found!');
}

if (copyButton) {
  copyButton.addEventListener('click', handleCopy);
} else {
  console.error('Copy button not found!');
}

if (upgradeBtn) {
  upgradeBtn.addEventListener('click', handleUpgrade);
} else {
  console.warn('Upgrade button not found (may not be needed)');
}

// Handle Copy ID
if (copyIdBtn) {
  copyIdBtn.addEventListener('click', () => {
    if (userIdDisplay && userIdDisplay.value) {
      navigator.clipboard.writeText(userIdDisplay.value).catch((err) => {
        console.error('Failed to copy user ID:', err);
        setStatus('Failed to copy user ID.');
      });
      const originalText = copyIdBtn.textContent;
      copyIdBtn.textContent = 'Copied!';
      setTimeout(() => copyIdBtn.textContent = originalText, 1500);
    }
  });
}


// --- 1. GET CONTEXT (Image) ---
function requestContext() {
  chrome.runtime.sendMessage({ action: 'get-context' }, (response) => {
    if (chrome.runtime.lastError) {
      setStatus('Unable to retrieve context. Right click an image first.');
      return;
    }

    if (response.userId && userIdDisplay) {
      userIdDisplay.value = response.userId;
    }

    currentImageUrl = response?.imageUrl ?? null;
    if (currentImageUrl) {
      imagePreview.src = currentImageUrl;
      imagePreview.style.display = 'block';
      contextHint.textContent = 'Image captured from the page.';
    } else {
      imagePreview.style.display = 'none';
      contextHint.textContent = 'Right click an image and choose “Generate SEO assets”.';
    }
  });
}

// --- 2. HANDLE SUBMIT (Generate) ---
function handleSubmit(event) {
  event.preventDefault();

  const includeTitle = document.getElementById('option-title').checked;
  const includeDescription = document.getElementById('option-description').checked;
  const includeAltText = document.getElementById('option-alt-text').checked;
  const includeFileName = document.getElementById('option-file-name').checked;
  const includeTags = document.getElementById('option-tags').checked;

  const tagCountInput = document.getElementById('tag-count');
  let tagCount = parseInt(tagCountInput.value, 10);
  if (isNaN(tagCount) || tagCount < 1) {
    tagCount = 5;
  } else if (tagCount > 30) {
    tagCount = 30;
    tagCountInput.value = 30;
  }

  if (!includeTitle && !includeDescription && !includeTags && !includeAltText && !includeFileName) {
    setStatus('Select at least one asset to generate.');
    return;
  }

  setStatus('Generating assets...');
  toggleForm(true);
  
  resultsSection.style.display = 'none';
  upgradeContainer.style.display = 'none';

  const payload = {
    imageUrl: currentImageUrl,
    includeTitle,
    includeDescription,
    includeAltText,
    includeFileName,
    includeTags,
    tagCount
  };

  chrome.runtime.sendMessage(
    { action: 'generate-seo', payload },
    (response) => {
      toggleForm(false);

      if (chrome.runtime.lastError) {
        console.error('Runtime error:', chrome.runtime.lastError);
        setStatus('Connection error: ' + chrome.runtime.lastError.message);
        return;
      }

      if (!response || !response.success) {
        console.error('Response error:', response);
        if (response?.code === 403) {
          setStatus(''); 
          upgradeContainer.style.display = 'block'; 
        } else {
          setStatus(response?.error || 'Generation failed.');
        }
        return;
      }

      if (!response.data) {
        console.error('No data in response:', response);
        setStatus('No data received from server.');
        return;
      }

      latestPayload = response.data;
      renderResults(response.data);

      if (resultsSection) {
        resultsSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
      
      const creditsLeft = response.data.remainingCredits;
      if (creditsLeft !== undefined) {
        setStatus(`Assets ready. (${creditsLeft} credits remaining)`);
        chrome.storage.local.set({ credits: creditsLeft });
      } else {
        setStatus('Assets ready.');
      }
    }
  );
}

// --- 3. HANDLE UPGRADE (Gumroad) ---
function handleUpgrade() {
  upgradeBtn.textContent = 'Opening Gumroad...';
  
  // Ask background.js to generate the Gumroad link with our User ID
  chrome.runtime.sendMessage({ action: 'create-checkout' }, (response) => {
    if (response?.success && response.url) {
      chrome.tabs.create({ url: response.url });
      upgradeBtn.textContent = 'Upgrade to Pro';
    } else {
      setStatus('Could not open checkout link.');
      upgradeBtn.textContent = 'Try Again';
    }
  });
}

// --- 4. RENDER RESULTS ---
function renderResults(data) {
  if (!data) {
    console.error('renderResults called with no data');
    return;
  }

  const { metaTitle, metaDescription, altText, fileName, tags } = data;

  // Helper to toggle visibility
  const updateBlock = (block, contentEl, content) => {
    if (!block || !contentEl) {
      console.warn('Missing block or contentEl element');
      return;
    }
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
    if (tagsResult) {
      tagsResult.innerHTML = '';
      tags.forEach((tag) => {
        const li = document.createElement('li');
        li.textContent = tag;
        tagsResult.appendChild(li);
      });
      tagsBlock.hidden = false;
    }
  } else {
    if (tagsBlock) tagsBlock.hidden = true;
    if (tagsResult) tagsResult.innerHTML = '';
  }

  const hasContent = Boolean(
    (metaTitle && metaTitle.trim()) || 
    (metaDescription && metaDescription.trim()) || 
    (altText && altText.trim()) || 
    (fileName && fileName.trim()) || 
    (Array.isArray(tags) && tags.length > 0)
  );
  
  if (resultsSection) {
    resultsSection.style.display = hasContent ? 'flex' : 'none';
  }
}

// --- 5. COPY TO CLIPBOARD ---
function handleCopy() {
  if (!latestPayload) {
    setStatus('Generate content before copying.');
    return;
  }

  const { metaTitle, metaDescription, altText, fileName, tags } = latestPayload;
  
  // Format the output nicely
  const assembled = [
    metaTitle ? `Meta Title: ${metaTitle}` : null,
    metaDescription ? `Meta Description: ${metaDescription}` : null,
    altText ? `Alt Text: ${altText}` : null,
    fileName ? `File Name: ${fileName}` : null,
    tags?.length ? `Tags: ${tags.join(', ')}` : null
  ]
    .filter(Boolean)
    .join('\n\n');

  if (!assembled) {
    setStatus('Nothing to copy yet.');
    return;
  }

  navigator.clipboard
    .writeText(assembled)
    .then(() => setStatus('Copied to clipboard.'))
    .catch(() => setStatus('Unable to copy. Check permissions.'));
}

// --- UTILS ---
function toggleForm(disabled) {
  [...form.elements].forEach((element) => {
    element.disabled = disabled;
  });
  copyButton.disabled = disabled;
}

function setStatus(text) {
  statusEl.textContent = text ?? '';
}
