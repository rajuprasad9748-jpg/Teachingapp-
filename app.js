let items = [];
let savedChapters = JSON.parse(localStorage.getItem('teaching_app_saved') || '[]');
let currentPreviewIndex = null;
let cropState = { active: false, startX: 0, startY: 0, endX: 0, endY: 0, img: null };

const DEFAULT_MODELS = {
  groq: 'qwen/qwen3.8-27b',
  gemini: 'gemini-3.5-flash-lite',
  openrouter: 'qwen/qwen2.5-vl-72b-instruct:free'
};

const PROVIDER_LABELS = {
  groq: 'Groq',
  gemini: 'Google Gemini',
  openrouter: 'OpenRouter'
};

const MODEL_HINTS = {
  groq: 'Default: qwen/qwen3.8-27b (Render Env: GROQ_API_KEY, VISION_MODEL)',
  gemini: 'Default: gemini-3.5-flash-lite (Render Env: GEMINI_API_KEY, GEMINI_VISION_MODEL)',
  openrouter: 'Default: qwen/qwen2.5-vl-72b-instruct:free (Render Env: OPENROUTER_API_KEY)'
};

let serverConfig = {
  defaultProvider: 'groq',
  providers: {
    groq: { hasEnvKey: false, defaultModel: DEFAULT_MODELS.groq },
    gemini: { hasEnvKey: false, defaultModel: DEFAULT_MODELS.gemini },
    openrouter: { hasEnvKey: false, defaultModel: DEFAULT_MODELS.openrouter }
  }
};

let apiPrefs = JSON.parse(localStorage.getItem('teaching_app_api_prefs') || 'null') || {
  provider: 'groq',
  models: { ...DEFAULT_MODELS },
  keys: { groq: '', gemini: '', openrouter: '' }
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
      ['groq', 'gemini', 'openrouter'].forEach(p => {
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
        items.push({ id: Date.now() + Math.random(), type: 'image', name: file.name, dataUrl: compressed });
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
    items.push({ id: Date.now(), type: 'pdf', name: file.name, dataUrl: ev.target.result });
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
  items.push({ id: Date.now(), type: 'text', name: `Text Page ${getNonPdfCount() + 1}`, text: textVal });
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
    previewModalText.textContent = `PDF File: ${item.name}\n(AI Vision model se scan karne ke liye Send dabayein)`;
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

sendBtn.addEventListener('click', async () => {
  if (items.length === 0) return;
  const activeProvider = apiPrefs.provider || 'groq';
  const activeModel = getActiveModel(activeProvider);
  const activeKey = (apiPrefs.keys && apiPrefs.keys[activeProvider]) || '';

  sendBtn.disabled = true;
  sendBtn.textContent = `Scanning with ${PROVIDER_LABELS[activeProvider] || activeProvider}...`;
  scanResultSection.classList.remove('hidden');
  scanResultContent.textContent = 'Pages scan ho rahe hain...';

  const scanCacheKey =
    'teaching_app_scan_cache_' +
    activeProvider +
    '_' +
    activeModel +
    '_' +
    items
      .map(it => `${it.type}:${(it.dataUrl || it.text || it.name || '').length}:${(it.dataUrl || it.text || '').slice(-32)}`)
      .join('|');

  try {
    const cachedResult = sessionStorage.getItem(scanCacheKey);
    if (cachedResult) {
      renderFormattedScanText(scanResultContent, cachedResult);
      return;
    }

    const res = await fetch('/api/scan', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chapterTitle: document.getElementById('chapterTitle').value.trim(),
        provider: activeProvider,
        model: activeModel,
        apiKey: activeKey,
        items
      })
    });
    const data = await res.json();
    if (!res.ok || data.error) throw new Error(data.error || 'Scan failed');
    try {
      sessionStorage.setItem(scanCacheKey, data.result);
    } catch (_) {}
    renderFormattedScanText(scanResultContent, data.result);
  } catch (err) {
    scanResultContent.textContent = 'Error: ' + err.message;
  } finally {
    sendBtn.disabled = false;
    sendBtn.textContent = 'Send & Scan (AI Vision)';
  }
});

saveChapterBtn.addEventListener('click', () => {
  const title = document.getElementById('chapterTitle').value.trim() || `Chapter ${savedChapters.length + 1}`;
  const chapter = {
    id: Date.now(),
    title,
    date: new Date().toLocaleString(),
    items: [...items],
    result: scanResultContent.textContent
  };
  savedChapters.unshift(chapter);
  localStorage.setItem('teaching_app_saved', JSON.stringify(savedChapters));
  updateSavedCount();

  items = [];
  document.getElementById('chapterTitle').value = '';
  scanResultSection.classList.add('hidden');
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
    const div = document.createElement('div');
    div.className = 'saved-item';
    div.innerHTML = `<h3>${ch.title}</h3><p class="meta-text">${ch.date} • ${ch.items.length} items</p>`;
    div.addEventListener('click', () => openSavedDetail(ch));
    list.appendChild(div);
  });
}

function openSavedDetail(ch) {
  document.getElementById('detailTitle').textContent = ch.title;
  document.getElementById('detailDate').textContent = ch.date;
  renderFormattedScanText(document.getElementById('detailResult'), ch.result);
  const pagesDiv = document.getElementById('detailPages');
  pagesDiv.innerHTML = '';
  ch.items.forEach((it, idx) => {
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
  showView(detailView, ch.title, true);
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function cleanRawLatexPlaceholders(text) {
  let s = String(text || '');
  // Convert \boxed{\phantom{...}} or \boxed{...} into a clean box symbol ☐
  s = s.replace(/\\boxed\s*\{\s*\\phantom\s*\{[^{}]*(?:\{[^{}]*\}[^{}]*)*\}\s*\}/g, '☐');
  s = s.replace(/\\boxed\s*\{[^{}]*(?:\{[^{}]*\}[^{}]*)*\}/g, '☐');
  s = s.replace(/\\\\square/g, '☐');
  s = s.replace(/\\square(?![A-Za-z])/g, '☐');
  return s;
}

function normalizeMathMacros(expr) {
  let s = String(expr || '');
  // Convert \overparen{ABC} or \wideparen{ABC} into KaTeX-supported \overset{rown}{ABC}
  s = s.replace(/\\(?:over|wide)paren\{([^{}]+)\}/g, '\\overset{\\frown}{$1}');
  // Also handle malformed unbraced \overparenABC if a model emitted it without braces
  s = s.replace(/\\(?:over|wide)paren([A-Za-z0-9]+)/g, '\\overset{\\frown}{$1}');
  return s;
  s = s.replace(/\\\\square/g, '□');
  s = s.replace(/\\square(?![A-Za-z])/g, '□');

  s = s.replace(/\\boxed\s*\{\s*\\phantom\s*\{[^{}]*(?:\{[^{}]*\}[^{}]*)*\}\s*\}/g, '\\square');
  return s;
}

function renderMathInElement(el) {
  if (!el || typeof window.katex === 'undefined') return;

  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, null);
  const textNodes = [];
  let n;
  while ((n = walker.nextNode())) {
    if (n.parentElement && n.parentElement.closest('.katex, code, pre')) continue;
    if (/(\$\$[\s\S]+?\$\$|\$[^$\n]+?\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|\\(?:over|wide)paren)/.test(n.nodeValue)) {
      textNodes.push(n);
    }
  }

  textNodes.forEach(node => {
    const src = node.nodeValue;
    const tokenRegex = /(\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|\$(?!\$)([^$\n]+?)\$(?!\$))/g;
    let lastIndex = 0;
    let match;
    const frag = document.createDocumentFragment();
    let matchedAny = false;

    while ((match = tokenRegex.exec(src)) !== null) {
      matchedAny = true;
      if (match.index > lastIndex) {
        frag.appendChild(document.createTextNode(src.slice(lastIndex, match.index)));
      }

      const rawToken = match[0];
      let mathExpr = '';
      let displayMode = false;

      if (rawToken.startsWith('$$') && rawToken.endsWith('$$')) {
        mathExpr = rawToken.slice(2, -2).trim();
        displayMode = true;
      } else if (rawToken.startsWith('\\[') && rawToken.endsWith('\\]')) {
        mathExpr = rawToken.slice(2, -2).trim();
        displayMode = true;
      } else if (rawToken.startsWith('\\(') && rawToken.endsWith('\\)')) {
        mathExpr = rawToken.slice(2, -2).trim();
        displayMode = false;
      } else if (rawToken.startsWith('$') && rawToken.endsWith('$')) {
        mathExpr = rawToken.slice(1, -1).trim();
        displayMode = false;
      }

      mathExpr = normalizeMathMacros(mathExpr);

      const holder = document.createElement(displayMode ? 'div' : 'span');
      holder.className = displayMode ? 'math-block-wrap' : 'math-inline-wrap';
      try {
        window.katex.render(mathExpr, holder, {
          displayMode,
          throwOnError: false,
          strict: false
        });
        frag.appendChild(holder);
      } catch (_) {
        frag.appendChild(document.createTextNode(rawToken));
      }

      lastIndex = tokenRegex.lastIndex;
    }

    if (!matchedAny) {
      const cleanedPlain = normalizeMathMacros(src);
      if (cleanedPlain !== src) {
        const span = document.createElement('span');
        try {
          window.katex.render(cleanedPlain, span, {
            displayMode: false,
            throwOnError: false,
            strict: false
          });
          node.parentNode.replaceChild(span, node);
        } catch (_) {}
      }
      return;
    }

    if (lastIndex < src.length) {
      frag.appendChild(document.createTextNode(src.slice(lastIndex)));
    }
    node.parentNode.replaceChild(frag, node);
  });
}

function sanitizeColorValue(val) {
  const v = String(val || '').trim();
  if (/^#[0-9a-fA-F]{3,8}$/.test(v)) return v;
  if (/^rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}(?:\s*,\s*(?:0|1|0?\.\d+))?\s*\)$/i.test(v)) return v;
  if (/^[a-zA-Z]{2,24}$/.test(v)) return v;
  return '';
}

function normalizeSvgGeometryInsideCircle(svgMarkup) {
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(svgMarkup, 'image/svg+xml');
    const svgEl = doc.querySelector('svg');
    if (!svgEl) return svgMarkup;

    const circle = svgEl.querySelector('circle');
    if (circle) {
      const cx = parseFloat(circle.getAttribute('cx') || '120');
      const cy = parseFloat(circle.getAttribute('cy') || '100');
      const r = parseFloat(circle.getAttribute('r') || '65');

      if (!Number.isNaN(cx) && !Number.isNaN(cy) && !Number.isNaN(r) && r > 10) {
        const clampPointToCircle = (x, y) => {
          const dx = x - cx;
          const dy = y - cy;
          const dist = Math.hypot(dx, dy);
          if (dist > r && dist > 0.001) {
            const scale = r / dist;
            return {
              x: +(cx + dx * scale).toFixed(1),
              y: +(cy + dy * scale).toFixed(1)
            };
          }
          return { x: +x.toFixed(1), y: +y.toFixed(1) };
        };

        svgEl.querySelectorAll('line').forEach(line => {
          const x1 = parseFloat(line.getAttribute('x1'));
          const y1 = parseFloat(line.getAttribute('y1'));
          const x2 = parseFloat(line.getAttribute('x2'));
          const y2 = parseFloat(line.getAttribute('y2'));
          if (![x1, y1, x2, y2].some(Number.isNaN)) {
            const p1 = clampPointToCircle(x1, y1);
            const p2 = clampPointToCircle(x2, y2);
            line.setAttribute('x1', p1.x);
            line.setAttribute('y1', p1.y);
            line.setAttribute('x2', p2.x);
            line.setAttribute('y2', p2.y);
          }
        });

        svgEl.querySelectorAll('polygon, polyline').forEach(poly => {
          const ptsAttr = (poly.getAttribute('points') || '').trim();
          if (!ptsAttr) return;
          const coords = ptsAttr.split(/[\s,]+/).map(Number).filter(n => !Number.isNaN(n));
          if (coords.length >= 4 && coords.length % 2 === 0) {
            const clamped = [];
            for (let i = 0; i < coords.length; i += 2) {
              const p = clampPointToCircle(coords[i], coords[i + 1]);
              clamped.push(`${p.x},${p.y}`);
            }
            poly.setAttribute('points', clamped.join(' '));
          }
        });
      }
    }

    return new XMLSerializer().serializeToString(svgEl);
  } catch (_) {
    return svgMarkup;
  }
}

function renderFormattedScanText(container, rawText) {
  let raw = cleanRawLatexPlaceholders(rawText);
  if (!raw.trim()) { container.textContent = ''; return; }

  // Normalize <font color="..."> to <span style="color:...">
  raw = raw.replace(/<font\s+color=["']?([^"'>\s]+)["']?\s*>([\s\S]*?)<\/font>/gi, (_, col, inner) => {
    const safeCol = sanitizeColorValue(col);
    return safeCol ? `<span style="color:${safeCol}">${inner}</span>` : inner;
  });

  // Protect colored <span style="color:...">...</span> across marked parsing so colors stay exact
  const colorSpans = [];
  raw = raw.replace(/<span\b[^>]*style=["'][^"']*color\s*:\s*([^;"']+)[^"']*["'][^>]*>([\s\S]*?)<\/span>/gi, (_, col, inner) => {
    const safeCol = sanitizeColorValue(col);
    if (!safeCol) return inner;
    const idx = colorSpans.length;
    colorSpans.push({ color: safeCol, html: inner });
    return `@@COLOR_SPAN_${idx}@@`;
  });

  const svgBlocks = [];
  let processed = raw.replace(/```svg\s*([\s\S]*?)```/gi, (_, svgContent) => {
    const idx = svgBlocks.length;
    svgBlocks.push(svgContent.trim());
    return `\n@@SVG_DIAGRAM_${idx}@@\n`;
  });
  processed = processed.replace(/<svg\b[^>]*>[\s\S]*?<\/svg>/gi, match => {
    const idx = svgBlocks.length;
    svgBlocks.push(match.trim());
    return `\n@@SVG_DIAGRAM_${idx}@@\n`;
  });

  const normalizedBreaks = processed.replace(/\r\n/g, '\n');
  if (typeof window.marked !== 'undefined') {
    const withHardBreaks = normalizedBreaks.split('\n').map(l => (l.trim() === '' ? '' : `${l}  `)).join('\n');
    container.innerHTML = window.marked.parse(withHardBreaks);
  } else {
    container.style.whiteSpace = 'pre-wrap';
    container.textContent = normalizedBreaks;
  }

  if (colorSpans.length > 0) {
    const cWalker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT, null);
    const cNodes = [];
    let cCur;
    while ((cCur = cWalker.nextNode())) {
      if (/@@COLOR_SPAN_\d+@@/.test(cCur.nodeValue)) cNodes.push(cCur);
    }
    cNodes.forEach(txtNode => {
      const parts = txtNode.nodeValue.split(/(@@COLOR_SPAN_\d+@@)/g);
      const frag = document.createDocumentFragment();
      parts.forEach(part => {
        const m = /^@@COLOR_SPAN_(\d+)@@$/.exec(part);
        if (m) {
          const entry = colorSpans[Number(m[1])];
          if (entry) {
            const sp = document.createElement('span');
            sp.style.color = entry.color;
            sp.innerHTML = entry.html;
            frag.appendChild(sp);
          }
        } else if (part) {
          frag.appendChild(document.createTextNode(part));
        }
      });
      txtNode.parentNode.replaceChild(frag, txtNode);
    });
  }

  if (svgBlocks.length > 0) {
    const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT, null);
    const nodesToReplace = [];
    let cur;
    while ((cur = walker.nextNode())) {
      if (/@@SVG_DIAGRAM_\d+@@/.test(cur.nodeValue)) {
        nodesToReplace.push(cur);
      }
    }
    nodesToReplace.forEach(txtNode => {
      const parts = txtNode.nodeValue.split(/(@@SVG_DIAGRAM_\d+@@)/g);
      const frag = document.createDocumentFragment();
      parts.forEach(part => {
        const m = /^@@SVG_DIAGRAM_(\d+)@@$/.exec(part);
        if (m) {
          const svgRaw = svgBlocks[Number(m[1])] || '';
          const wrap = document.createElement('div');
          wrap.className = 'diagram-svg-box';
          wrap.style.position = 'relative';
          wrap.style.display = 'flex';
          wrap.style.justifyContent = 'center';
          wrap.style.alignItems = 'center';
          let cleanSvg = svgRaw.startsWith('<svg')
            ? svgRaw
            : `<svg viewBox="0 0 240 200" xmlns="http://www.w3.org/2000/svg">${svgRaw}</svg>`;
          if (!/viewBox=/i.test(cleanSvg)) {
            cleanSvg = cleanSvg.replace('<svg', '<svg viewBox="0 0 240 200"');
          }
          cleanSvg = normalizeSvgGeometryInsideCircle(cleanSvg);
          cleanSvg = cleanSvg.replace(/<svg\b([^>]*)>/i, (_, attrs) => {
            const stripped = attrs.replace(/\s*(width|height|style)=["'][^"']*["']/gi, '');
            return `<svg${stripped} style="width:240px;height:200px;max-width:100%;display:block;flex-shrink:0;">`;
          });
          wrap.innerHTML = cleanSvg;
          frag.appendChild(wrap);
        } else if (part) {
          frag.appendChild(document.createTextNode(part));
        }
      });
      txtNode.parentNode.replaceChild(frag, txtNode);
    });
  }

  renderMathInElement(container);
}
