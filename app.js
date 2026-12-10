let items = [];
let savedChapters = JSON.parse(localStorage.getItem('teaching_app_saved') || '[]');
let currentPreviewIndex = null;
let currentDetailChapterId = null;
let cropState = { active: false, startX: 0, startY: 0, endX: 0, endY: 0, img: null };
let latestUploadedSnapshot = [];

const DEFAULT_MODELS = {
  groq: 'llama-3.3-70b-versatile',
  gemini: 'gemini-2.5-flash',
  openrouter: 'qwen/qwen2.5-vl-72b-instruct:free',
  sarvam: 'sarvam-105b'
};

const PROVIDER_LABELS = {
  groq: 'Groq',
  gemini: 'Google Gemini',
  openrouter: 'OpenRouter',
  sarvam: 'Sarvam AI'
};

const MODEL_HINTS = {
  groq: 'Default: llama-3.3-70b-versatile (Render Env: GROQ_API_KEY, VISION_MODEL)',
  gemini: 'Default: gemini-2.5-flash (Render Env: GEMINI_API_KEY, GEMINI_VISION_MODEL)',
  openrouter: 'Default: qwen/qwen2.5-vl-72b-instruct:free (Render Env: OPENROUTER_API_KEY)',
  sarvam: 'Default: sarvam-105b (Valid models: sarvam-105b, sarvam-105b-conversations)'
};

let serverConfig = {
  defaultProvider: 'groq',
  providers: {
    groq: { hasEnvKey: false, defaultModel: DEFAULT_MODELS.groq },
    gemini: { hasEnvKey: false, defaultModel: DEFAULT_MODELS.gemini },
    openrouter: { hasEnvKey: false, defaultModel: DEFAULT_MODELS.openrouter },
    sarvam: { hasEnvKey: false, defaultModel: DEFAULT_MODELS.sarvam }
  }
};

let apiPrefs = JSON.parse(localStorage.getItem('teaching_app_api_prefs') || 'null') || {
  provider: 'groq',
  models: { ...DEFAULT_MODELS },
  keys: { groq: '', gemini: '', openrouter: '', sarvam: '' }
};

const homeView = document.getElementById('homeView');
const saveView = document.getElementById('saveView');
const createView = document.getElementById('createView');
const detailView = document.getElementById('detailView');
const backBtn = document.getElementById('backBtn');
const headerTitle = document.getElementById('headerTitle');
const savedCountText = document.getElementById('savedCountText');

const activeApiLabel = document.getElementById('activeApiLabel');
const activeModelLabel = document.getElementById('activeModelLabel');
const apiSettingsModal = document.getElementById('apiSettingsModal');
const providerSelect = document.getElementById('providerSelect');
const modelInput = document.getElementById('modelInput');
const customApiKeyInput = document.getElementById('customApiKeyInput');
const modelHint = document.getElementById('modelHint');
const envKeyStatus = document.getElementById('envKeyStatus');

const plusBtn = document.getElementById('plusBtn');
const plusMenu = document.getElementById('plusMenu');
const photoInput = document.getElementById('photoInput');
const cameraInput = document.getElementById('cameraInput');
const pdfInput = document.getElementById('pdfInput');

const previewGrid = document.getElementById('previewGrid');
const emptyState = document.getElementById('emptyState');
const itemCount = document.getElementById('itemCount');
const pdfBadge = document.getElementById('pdfBadge');
const sendBtn = document.getElementById('sendBtn');
const scanResultSection = document.getElementById('scanResultSection');
const scanResultContent = document.getElementById('scanResultContent');
const saveChapterBtn = document.getElementById('saveChapterBtn');

function persistSavedChapters() {
  localStorage.setItem('teaching_app_saved', JSON.stringify(savedChapters));
}

function getActiveModel(p = apiPrefs.provider) {
  return (
    (apiPrefs.models && apiPrefs.models[p]) ||
    (serverConfig.providers && serverConfig.providers[p] && serverConfig.providers[p].defaultModel) ||
    DEFAULT_MODELS[p] ||
    ''
  );
}

function updateApiBar() {
  const p = apiPrefs.provider || 'groq';
  activeApiLabel.textContent = PROVIDER_LABELS[p] || p;
  activeModelLabel.textContent = getActiveModel(p);
}

function syncModalForProvider(p) {
  providerSelect.value = p;
  modelInput.value = getActiveModel(p);
  customApiKeyInput.value = (apiPrefs.keys && apiPrefs.keys[p]) || '';
  modelHint.textContent = MODEL_HINTS[p] || '';
  const hasEnv = Boolean(serverConfig.providers && serverConfig.providers[p] && serverConfig.providers[p].hasEnvKey);
  envKeyStatus.textContent = hasEnv
    ? 'Render Environment Variable key set hai. Custom key khali rakhein to Env key chalegi.'
    : 'Render Env key nahi mili—yahan apni API Key dalein ya Render Environment me set karein.';
}

async function loadServerConfig() {
  try {
    const res = await fetch('/api/config');
    if (res.ok) {
      const cfg = await res.json();
      serverConfig = { ...serverConfig, ...cfg };
      ['groq', 'gemini', 'openrouter', 'sarvam'].forEach(p => {
        if (cfg.providers && cfg.providers[p] && cfg.providers[p].defaultModel) {
          DEFAULT_MODELS[p] = cfg.providers[p].defaultModel;
          if (!apiPrefs.models[p]) {
            apiPrefs.models[p] = cfg.providers[p].defaultModel;
          }
        }
      });
      if (!localStorage.getItem('teaching_app_api_prefs') && cfg.defaultProvider) {
        apiPrefs.provider = cfg.defaultProvider;
      }
      updateApiBar();
    }
  } catch (_) {
    updateApiBar();
  }
}

updateApiBar();
loadServerConfig();

document.getElementById('openSettingsBtn').addEventListener('click', () => {
  syncModalForProvider(apiPrefs.provider || 'groq');
  apiSettingsModal.classList.remove('hidden');
});

document.getElementById('quickSwitchBtn').addEventListener('click', () => {
  syncModalForProvider(apiPrefs.provider || 'groq');
  apiSettingsModal.classList.remove('hidden');
});

document.getElementById('closeApiModalBtn').addEventListener('click', () => {
  apiSettingsModal.classList.add('hidden');
});

providerSelect.addEventListener('change', () => {
  syncModalForProvider(providerSelect.value);
});

document.getElementById('saveApiSettingsBtn').addEventListener('click', () => {
  const chosenProvider = providerSelect.value;
  apiPrefs.provider = chosenProvider;
  apiPrefs.models[chosenProvider] = modelInput.value.trim() || DEFAULT_MODELS[chosenProvider];
  apiPrefs.keys[chosenProvider] = customApiKeyInput.value.trim();
  localStorage.setItem('teaching_app_api_prefs', JSON.stringify(apiPrefs));
  updateApiBar();
  apiSettingsModal.classList.add('hidden');
});

function showView(view, title, showBack = true) {
  [homeView, saveView, createView, detailView].forEach(v => v.classList.add('hidden'));
  view.classList.remove('hidden');
  headerTitle.textContent = title;
  backBtn.classList.toggle('hidden', !showBack);
  plusMenu.classList.add('hidden');
}

function updateSavedCount() {
  savedCountText.textContent = `${savedChapters.length} chapters saved`;
}
updateSavedCount();

backBtn.addEventListener('click', () => {
  if (!detailView.classList.contains('hidden')) {
    currentDetailChapterId = null;
    renderSavedList();
    showView(saveView, 'Save Folder', true);
  } else {
    showView(homeView, 'Teaching App', false);
  }
});

document.getElementById('openSaveFolder').addEventListener('click', () => {
  renderSavedList();
  showView(saveView, 'Save Folder', true);
});

document.getElementById('openCreateFolder').addEventListener('click', () => {
  showView(createView, 'Create Chapter', true);
});

plusBtn.addEventListener('click', () => {
  plusMenu.classList.toggle('hidden');
});

document.querySelectorAll('.menu-item').forEach(btn => {
  btn.addEventListener('click', () => {
    const type = btn.dataset.type;
    plusMenu.classList.add('hidden');
    if (type === 'photo') photoInput.click();
    if (type === 'camera') cameraInput.click();
    if (type === 'pdf') pdfInput.click();
    if (type === 'text') document.getElementById('textModal').classList.remove('hidden');
  });
});

function getNonPdfCount() {
  return items.filter(i => i.type !== 'pdf').length;
}
function hasPdf() {
  return items.some(i => i.type === 'pdf');
}

function compressImage(dataUrl, callback) {
  const img = new Image();
  img.onload = () => {
    const maxDim = 2048;
    let { width, height } = img;
    if (width > maxDim || height > maxDim) {
      if (width > height) {
        height = Math.round((height * maxDim) / width);
        width = maxDim;
      } else {
        width = Math.round((width * maxDim) / height);
        height = maxDim;
      }
    }
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    canvas.getContext('2d').drawImage(img, 0, 0, width, height);
    callback(canvas.toDataURL('image/jpeg', 0.92));
  };
  img.src = dataUrl;
}

function handleImageFiles(files) {
  const remaining = 10 - getNonPdfCount();
  if (remaining <= 0) {
    alert('Photo, Camera aur Text milakar maximum 10 page hi select kar sakte hain.');
    return;
  }
  const selected = Array.from(files).slice(0, remaining);
  if (files.length > remaining) {
    alert(`Sirf ${remaining} aur page add ho sakte hain (Max 10 limit).`);
  }
  selected.forEach(file => {
    const reader = new FileReader();
    reader.onload = e => {
      compressImage(e.target.result, compressed => {
        items.push({ id: Date.now() + Math.random(), type: 'image', name: file.name, dataUrl: compressed, answer: '' });
        renderItems();
      });
    };
    reader.readAsDataURL(file);
  });
}

photoInput.addEventListener('change', e => {
  handleImageFiles(e.target.files);
  e.target.value = '';
});

cameraInput.addEventListener('change', e => {
  handleImageFiles(e.target.files);
  e.target.value = '';
});

pdfInput.addEventListener('change', e => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  if (hasPdf()) {
    alert('Ek baar me sirf 1 hi PDF select kar sakte hain.');
    return;
  }
  const reader = new FileReader();
  reader.onload = ev => {
    items.push({ id: Date.now(), type: 'pdf', name: file.name, dataUrl: ev.target.result, answer: '' });
    renderItems();
  };
  reader.readAsDataURL(file);
});

document.getElementById('cancelTextBtn').addEventListener('click', () => {
  document.getElementById('textModal').classList.add('hidden');
});

document.getElementById('addTextBtn').addEventListener('click', () => {
  const textVal = document.getElementById('textPageInput').value.trim();
  if (!textVal) return;
  if (getNonPdfCount() >= 10) {
    alert('Maximum 10 pages hi add kar sakte hain.');
    return;
  }
  items.push({ id: Date.now(), type: 'text', name: `Text Page ${getNonPdfCount() + 1}`, text: textVal, answer: '' });
  document.getElementById('textPageInput').value = '';
  document.getElementById('textModal').classList.add('hidden');
  renderItems();
});

function renderItems() {
  previewGrid.innerHTML = '';
  const nonPdf = getNonPdfCount();
  itemCount.textContent = nonPdf;
  pdfBadge.classList.toggle('hidden', !hasPdf());
  sendBtn.classList.toggle('hidden', items.length === 0);

  if (items.length === 0) {
    previewGrid.appendChild(emptyState);
    emptyState.classList.remove('hidden');
    return;
  }

  items.forEach((item, idx) => {
    const card = document.createElement('div');
    card.className = 'thumb-card';
    if (item.type === 'image') {
      const img = document.createElement('img');
      img.src = item.dataUrl;
      card.appendChild(img);
    } else if (item.type === 'pdf') {
      card.innerHTML = `<div style="font-size:32px;">📄</div>`;
    } else {
      card.innerHTML = `<div style="font-size:28px;">📝</div>`;
    }
    const label = document.createElement('div');
    label.className = 'thumb-label';
    label.textContent = item.name || `Page ${idx + 1}`;
    card.appendChild(label);

    card.addEventListener('click', () => openPreview(idx));
    previewGrid.appendChild(card);
  });
}

const previewModal = document.getElementById('previewModal');
const previewModalImg = document.getElementById('previewModalImg');
const cropCanvas = document.getElementById('cropCanvas');
const previewModalText = document.getElementById('previewModalText');
const startCropBtn = document.getElementById('startCropBtn');
const applyCropBtn = document.getElementById('applyCropBtn');

function openPreview(idx) {
  currentPreviewIndex = idx;
  const item = items[idx];
  document.getElementById('previewModalTitle').textContent = item.name || `Page ${idx + 1}`;
  [previewModalImg, cropCanvas, previewModalText, startCropBtn, applyCropBtn].forEach(el => el.classList.add('hidden'));

  if (item.type === 'image') {
    previewModalImg.src = item.dataUrl;
    previewModalImg.classList.remove('hidden');
    startCropBtn.classList.remove('hidden');
  } else if (item.type === 'pdf') {
    previewModalText.textContent = `PDF File: ${item.name}`;
    previewModalText.classList.remove('hidden');
  } else {
    previewModalText.textContent = item.text;
    previewModalText.classList.remove('hidden');
  }
  previewModal.classList.remove('hidden');
}

document.getElementById('closePreviewBtn').addEventListener('click', () => {
  previewModal.classList.add('hidden');
});

document.getElementById('deleteItemBtn').addEventListener('click', () => {
  if (currentPreviewIndex !== null) {
    items.splice(currentPreviewIndex, 1);
    renderItems();
    previewModal.classList.add('hidden');
  }
});

startCropBtn.addEventListener('click', () => {
  const item = items[currentPreviewIndex];
  const img = new Image();
  img.onload = () => {
    cropState.img = img;
    cropCanvas.width = img.width;
    cropCanvas.height = img.height;
    cropState.startX = img.width * 0.1;
    cropState.startY = img.height * 0.1;
    cropState.endX = img.width * 0.9;
    cropState.endY = img.height * 0.9;
    drawCropOverlay();
    previewModalImg.classList.add('hidden');
    cropCanvas.classList.remove('hidden');
    startCropBtn.classList.add('hidden');
    applyCropBtn.classList.remove('hidden');
  };
  img.src = item.dataUrl;
});

function drawCropOverlay() {
  const ctx = cropCanvas.getContext('2d');
  ctx.clearRect(0, 0, cropCanvas.width, cropCanvas.height);
  ctx.drawImage(cropState.img, 0, 0);
  ctx.strokeStyle = '#1a73e8';
  ctx.lineWidth = Math.max(4, cropCanvas.width * 0.01);
  const w = cropState.endX - cropState.startX;
  const h = cropState.endY - cropState.startY;
  ctx.strokeRect(cropState.startX, cropState.startY, w, h);
}

let isDragging = false;
cropCanvas.addEventListener('pointerdown', e => {
  const rect = cropCanvas.getBoundingClientRect();
  const scaleX = cropCanvas.width / rect.width;
  const scaleY = cropCanvas.height / rect.height;
  cropState.startX = (e.clientX - rect.left) * scaleX;
  cropState.startY = (e.clientY - rect.top) * scaleY;
  isDragging = true;
});

cropCanvas.addEventListener('pointermove', e => {
  if (!isDragging) return;
  const rect = cropCanvas.getBoundingClientRect();
  const scaleX = cropCanvas.width / rect.width;
  const scaleY = cropCanvas.height / rect.height;
  cropState.endX = (e.clientX - rect.left) * scaleX;
  cropState.endY = (e.clientY - rect.top) * scaleY;
  drawCropOverlay();
});

cropCanvas.addEventListener('pointerup', () => {
  isDragging = false;
});

applyCropBtn.addEventListener('click', () => {
  const x = Math.min(cropState.startX, cropState.endX);
  const y = Math.min(cropState.startY, cropState.endY);
  const w = Math.abs(cropState.endX - cropState.startX);
  const h = Math.abs(cropState.endY - cropState.startY);
  if (w < 10 || h < 10) return alert('Crop area bahut chhota hai.');

  const outCanvas = document.createElement('canvas');
  outCanvas.width = w;
  outCanvas.height = h;
  outCanvas.getContext('2d').drawImage(cropState.img, x, y, w, h, 0, 0, w, h);
  items[currentPreviewIndex].dataUrl = outCanvas.toDataURL('image/jpeg', 0.9);
  renderItems();
  previewModal.classList.add('hidden');
});

async function generateAnswerForSavedPage(chapter, pageIdx, btnEl, errorEl) {
  const item = chapter.items && chapter.items[pageIdx];
  if (!item) return;

  const provider = apiPrefs.provider || 'groq';
  const model = getActiveModel(provider);
  const customApiKey = (apiPrefs.keys && apiPrefs.keys[provider]) || '';

  btnEl.disabled = true;
  const oldBtnText = btnEl.textContent;
  btnEl.textContent = 'Generating Answer...';
  if (errorEl) {
    errorEl.textContent = '';
    errorEl.classList.add('hidden');
  }

  try {
    const res = await fetch('/api/answer', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        item,
        chapterTitle: chapter.title || '',
        provider,
        model,
        customApiKey
      })
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || `Request failed (${res.status})`);
    }

    item.answer = data.answer || '';
    item.answerMeta = {
      provider: data.provider || provider,
      model: data.model || model,
      generatedAt: data.generatedAt || new Date().toLocaleString()
    };

    persistSavedChapters();
    renderSavedDetailView(chapter);
  } catch (err) {
    btnEl.disabled = false;
    btnEl.textContent = oldBtnText;
    if (errorEl) {
      errorEl.textContent = `Error: ${err.message}`;
      errorEl.classList.remove('hidden');
    } else {
      alert(`Error: ${err.message}`);
    }
  }
}

function renderSavedDetailView(chapter) {
  const container = document.getElementById('detailResult');
  container.innerHTML = '';
  const pageItems = chapter.items || [];

  if (!Array.isArray(pageItems) || pageItems.length === 0) {
    container.innerHTML = '<div class="empty-state">Koi saved page nahi hai.</div>';
    return;
  }

  pageItems.forEach((it, idx) => {
    if (!it) return;
    const box = document.createElement('div');
    box.className = 'original-page-box';

    const header = document.createElement('div');
    header.className = 'original-page-header';
    header.textContent = `Saved Page ${idx + 1} (${it.name || 'Page'})`;
    box.appendChild(header);

    if (it.type === 'image' && it.dataUrl) {
      const img = document.createElement('img');
      img.className = 'original-page-img';
      img.src = it.dataUrl;
      img.alt = `Saved Page ${idx + 1}`;
      box.appendChild(img);
    } else if (it.type === 'text' && typeof it.text === 'string') {
      const textDiv = document.createElement('div');
      textDiv.className = 'uploaded-text-page';
      textDiv.textContent = it.text;
      box.appendChild(textDiv);
    } else if (it.type === 'pdf') {
      const pdfDiv = document.createElement('div');
      pdfDiv.className = 'uploaded-text-page';
      pdfDiv.textContent = `PDF File: ${it.name || 'document.pdf'}`;
      box.appendChild(pdfDiv);
    }

    const ansBtn = document.createElement('button');
    ansBtn.type = 'button';
    ansBtn.className = 'answer-btn';
    ansBtn.textContent = it.answer ? '🔄 Regenerate Answer' : '✨ Generate Answer';

    const errDiv = document.createElement('div');
    errDiv.className = 'answer-error-text hidden';

    ansBtn.addEventListener('click', () => {
      generateAnswerForSavedPage(chapter, idx, ansBtn, errDiv);
    });

    box.appendChild(ansBtn);
    box.appendChild(errDiv);

    if (it.answer) {
      const ansBox = document.createElement('div');
      ansBox.className = 'saved-answer-box';

      const ansHeader = document.createElement('div');
      ansHeader.className = 'saved-answer-header';
      const metaText = it.answerMeta
        ? ` • ${it.answerMeta.provider || ''} (${it.answerMeta.model || ''})`
        : '';
      ansHeader.textContent = `Generated Answer${metaText}`;

      const ansBody = document.createElement('div');
      ansBody.className = 'saved-answer-body';
      ansBody.textContent = it.answer;

      ansBox.appendChild(ansHeader);
      ansBox.appendChild(ansBody);
      box.appendChild(ansBox);
    }

    container.appendChild(box);
  });
}

function renderOnlyUploadedPages(container, pageItems) {
  container.innerHTML = '';
  if (!Array.isArray(pageItems) || pageItems.length === 0) {
    container.innerHTML = '<div class="empty-state">Koi uploaded page nahi hai.</div>';
    return;
  }

  pageItems.forEach((it, idx) => {
    if (!it) return;
    const box = document.createElement('div');
    box.className = 'original-page-box';

    const header = document.createElement('div');
    header.className = 'original-page-header';
    header.textContent = `Uploaded Page ${idx + 1} (${it.name || 'Page'})`;
    box.appendChild(header);

    if (it.type === 'image' && it.dataUrl) {
      const img = document.createElement('img');
      img.className = 'original-page-img';
      img.src = it.dataUrl;
      img.alt = `Uploaded Page ${idx + 1}`;
      box.appendChild(img);
    } else if (it.type === 'text' && typeof it.text === 'string') {
      const textDiv = document.createElement('div');
      textDiv.className = 'uploaded-text-page';
      textDiv.textContent = it.text;
      box.appendChild(textDiv);
    } else if (it.type === 'pdf') {
      const pdfDiv = document.createElement('div');
      pdfDiv.className = 'uploaded-text-page';
      pdfDiv.textContent = `PDF File: ${it.name || 'document.pdf'}`;
      box.appendChild(pdfDiv);
    }

    container.appendChild(box);
  });
}

sendBtn.addEventListener('click', () => {
  if (items.length === 0) return;
  const snapshot = items.map(it => ({ ...it }));
  latestUploadedSnapshot = snapshot;
  scanResultSection.classList.remove('hidden');
  renderOnlyUploadedPages(scanResultContent, snapshot);
});

saveChapterBtn.addEventListener('click', () => {
  const title = document.getElementById('chapterTitle').value.trim() || `Chapter ${savedChapters.length + 1}`;
  const pagesToSave = (latestUploadedSnapshot.length > 0 ? latestUploadedSnapshot : items).map(it => ({
    ...it,
    answer: it.answer || ''
  }));
  const chapter = {
    id: Date.now(),
    title,
    date: new Date().toLocaleString(),
    items: pagesToSave
  };
  savedChapters.unshift(chapter);
  persistSavedChapters();
  updateSavedCount();

  items = [];
  latestUploadedSnapshot = [];
  document.getElementById('chapterTitle').value = '';
  scanResultSection.classList.add('hidden');
  scanResultContent.innerHTML = '';
  renderItems();
  alert('Chapter Save folder me save ho gaya!');
});

function renderSavedList() {
  const list = document.getElementById('savedList');
  list.innerHTML = '';
  if (savedChapters.length === 0) {
    list.innerHTML = '<div class="empty-state">Abhi koi chapter save nahi hai.</div>';
    return;
  }
  savedChapters.forEach(ch => {
    const answeredCount = (ch.items || []).filter(p => Boolean(p && p.answer)).length;
    const totalCount = (ch.items || []).length;
    const div = document.createElement('div');
    div.className = 'saved-item';
    div.innerHTML = `<h3>${ch.title}</h3><p class="meta-text">${ch.date} • ${totalCount} items • ${answeredCount} answered</p>`;
    div.addEventListener('click', () => openSavedDetail(ch.id));
    list.appendChild(div);
  });
}

function openSavedDetail(chapterId) {
  const ch = savedChapters.find(c => c.id === chapterId);
  if (!ch) return;
  currentDetailChapterId = ch.id;
  document.getElementById('detailTitle').textContent = ch.title;
  document.getElementById('detailDate').textContent = ch.date;

  const pagesDiv = document.getElementById('detailPages');
  pagesDiv.innerHTML = '';
  (ch.items || []).forEach((it, idx) => {
    const card = document.createElement('div');
    card.className = 'thumb-card';
    if (it.type === 'image') {
      card.innerHTML = `<img src="${it.dataUrl}" alt="Page ${idx + 1}" />`;
    } else if (it.type === 'pdf') {
      card.innerHTML = `<div style="font-size:28px;">📄</div><div class="thumb-label">${it.name}</div>`;
    } else {
      card.innerHTML = `<div style="font-size:28px;">📝</div><div class="thumb-label">${it.name}</div>`;
    }
    pagesDiv.appendChild(card);
  });

  renderSavedDetailView(ch);
  showView(detailView, ch.title, true);
}
