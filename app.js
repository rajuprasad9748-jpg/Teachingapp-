// State
let items = []; // { id, type: 'image'|'text'|'pdf', name, dataUrl?, text? }
let savedChapters = JSON.parse(localStorage.getItem('teaching_app_saved') || '[]');
let currentPreviewIndex = null;
let cropState = { active: false, startX: 0, startY: 0, endX: 0, endY: 0, img: null };

// Elements
const homeView = document.getElementById('homeView');
const saveView = document.getElementById('saveView');
const createView = document.getElementById('createView');
const detailView = document.getElementById('detailView');
const backBtn = document.getElementById('backBtn');
const headerTitle = document.getElementById('headerTitle');
const savedCountText = document.getElementById('savedCountText');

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

// Navigation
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

// Plus Menu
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

// Helpers for limits
function getNonPdfCount() {
  return items.filter(i => i.type !== 'pdf').length;
}
function hasPdf() {
  return items.some(i => i.type === 'pdf');
}

// Photo & Camera handlers (Max 10)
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
      items.push({ id: Date.now() + Math.random(), type: 'image', name: file.name, dataUrl: e.target.result });
      renderItems();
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

// PDF handler (Max 1)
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

// Text handler (Max 10)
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

// Render Preview Grid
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

// Preview & Crop Modal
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

// Simple Interactive Canvas Crop
startCropBtn.addEventListener('click', () => {
  const item = items[currentPreviewIndex];
  const img = new Image();
  img.onload = () => {
    cropState.img = img;
    cropCanvas.width = img.width;
    cropCanvas.height = img.height;
    const ctx = cropCanvas.getContext('2d');
    ctx.drawImage(img, 0, 0);
    // Default crop box: center 80%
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

// Settings Modal
document.getElementById('settingsBtn').addEventListener('click', () => {
  document.getElementById('apiKeyInput').value = localStorage.getItem('gemini_api_key') || '';
  document.getElementById('modelSelect').value = localStorage.getItem('vision_model') || 'gemini-2.5-flash';
  document.getElementById('settingsModal').classList.remove('hidden');
});

document.getElementById('closeSettingsBtn').addEventListener('click', () => {
  document.getElementById('settingsModal').classList.add('hidden');
});

document.getElementById('saveSettingsBtn').addEventListener('click', () => {
  localStorage.setItem('gemini_api_key', document.getElementById('apiKeyInput').value.trim());
  localStorage.setItem('vision_model', document.getElementById('modelSelect').value);
  document.getElementById('settingsModal').classList.add('hidden');
  alert('Settings saved!');
});

// Send & AI VISION_MODEL Scan
sendBtn.addEventListener('click', async () => {
  if (items.length === 0) return;
  sendBtn.disabled = true;
  sendBtn.textContent = 'Scanning with AI VISION_MODEL...';
  scanResultSection.classList.remove('hidden');
  scanResultContent.textContent = 'Processing pages...';

  const apiKey = localStorage.getItem('gemini_api_key');
  const model = localStorage.getItem('vision_model') || 'gemini-2.5-flash';

  try {
    if (!apiKey) {
      // Demo mode if no API key is set
      await new Promise(r => setTimeout(r, 1000));
      const summary = items.map((it, i) => `Page ${i + 1} (${it.type.toUpperCase()}): ${it.name}`).join('\n');
      scanResultContent.textContent =
        `[Demo Mode - Settings ⚙️ me Gemini API Key dalne par real AI scan chalega]\n\n` +
        `Model: ${model}\nScanned Items (${items.length}):\n${summary}\n\n` +
        `Chapter Summary:\n• Yeh aapka scanned teaching content hai.\n• Concepts aur formulas yahan clear format me dikhenge.`;
    } else {
      const parts = [{ text: 'Scan all attached pages/PDF/text and explain the chapter clearly in structured points for teaching.' }];
      items.forEach(it => {
        if (it.type === 'text') {
          parts.push({ text: it.text });
        } else if (it.dataUrl) {
          const [meta, base64] = it.dataUrl.split(',');
          const mimeType = meta.match(/:(.*?);/)[1];
          parts.push({ inline_data: { mime_type: mimeType, data: base64 } });
        }
      });

      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contents: [{ parts }] })
      });
      const data = await res.json();
      if (data.error) throw new Error(data.error.message);
      scanResultContent.textContent = data.candidates?.[0]?.content?.parts?.[0]?.text || 'No response from AI.';
    }
  } catch (err) {
    scanResultContent.textContent = 'Error: ' + err.message;
  } finally {
    sendBtn.disabled = false;
    sendBtn.textContent = 'Send & Scan (AI Vision)';
  }
});

// Save Chapter to Save Folder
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

  // Reset Create Chapter
  items = [];
  document.getElementById('chapterTitle').value = '';
  scanResultSection.classList.add('hidden');
  renderItems();
  alert('Chapter Save folder me save ho gaya!');
});

// Render Saved Folder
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
  document.getElementById('detailResult').textContent = ch.result;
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
