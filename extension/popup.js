const imagePreview = document.getElementById('image-preview');
const contextHint = document.getElementById('context-hint');
const form = document.getElementById('options-form');
const statusEl = document.getElementById('status');
const resultsSection = document.getElementById('results');

// Upgrade Elements (The Paywall)
const upgradeContainer = document.getElementById('upgrade-container');
const upgradeBtn = document.getElementById('upgrade-btn');

// Elements for Results
const titleBlock = document.getElementById('title-block');
const descriptionBlock = document.getElementById('description-block');
const altTextBlock = document.getElementById('alt-text-block'); // NEW
const fileNameBlock = document.getElementById('file-name-block'); // NEW
const tagsBlock = document.getElementById('tags-block');

const titleResult = document.getElementById('title-result');
const descriptionResult = document.getElementById('description-result');
const altTextResult = document.getElementById('alt-text-result'); // NEW
const fileNameResult = document.getElementById('file-name-result'); // NEW
const tagsResult = document.getElementById('tags-result');

const copyButton = document.getElementById('copy');

let currentImageUrl = null;
let latestPayload = null;

// --- INITIALIZATION ---
document.addEventListener('DOMContentLoaded', requestContext);
form.addEventListener('submit', handleSubmit);
copyButton.addEventListener('click', handleCopy);
upgradeBtn.addEventListener('click', handleUpgrade); // Listen for upgrade click

// --- 1. GET CONTEXT (Image) ---
function requestContext() {
  chrome.runtime.sendMessage({ action: 'get-context' }, (response) => {
    if (chrome.runtime.lastError) {
      setStatus('Unable to retrieve context. Right click an image first.');
      return;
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
  const tagCount = parseInt(document.getElementById('tag-count').value, 10) || 5;

  if (!includeTitle && !includeDescription && !includeTags && !includeAltText && !includeFileName) {
    setStatus('Select at least one asset to generate.');
    return;
  }

  setStatus('Generating assets...');
  toggleForm(true);
  
  // Reset UI states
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

      if (response?.error) {
        // --- KEY LOGIC: Check for 403 Forbidden (Quota Exceeded) ---
        // The background script passes the backend's status code here
        if (response.code === 403) {
          setStatus(''); // Clear text status
          upgradeContainer.style.display = 'block'; // SHOW THE PAYWALL BANNER
        } else {
          setStatus(response.error || 'Generation failed.');
        }
        return;
      }

      latestPayload = response.data;
      renderResults(response.data);
      
      const creditsLeft = response.data.remainingCredits;
      if (creditsLeft !== undefined) {
        setStatus(`Assets ready. (${creditsLeft} free credits left)`);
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
      upgradeBtn.textContent = '⚡ Upgrade to Unlimited';
    } else {
      setStatus('Could not open checkout link.');
      upgradeBtn.textContent = '⚡ Try Again';
    }
  });
}

// --- 4. RENDER RESULTS ---
function renderResults(data) {
  const { metaTitle, metaDescription, altText, fileName, tags } = data;

  // Helper to toggle visibility
  const updateBlock = (block, contentEl, content) => {
    if (content) {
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
    tags.forEach((tag) => {
      const li = document.createElement('li');
      li.textContent = tag;
      tagsResult.appendChild(li);
    });
    tagsBlock.hidden = false;
  } else {
    tagsBlock.hidden = true;
    tagsResult.innerHTML = '';
  }

  const hasContent = Boolean(metaTitle || metaDescription || altText || fileName || (tags?.length ?? 0) > 0);
  resultsSection.style.display = hasContent ? 'flex' : 'none';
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
