(() => {
  const appShell = document.getElementById("appShell");
  const plusBtn = document.getElementById("plusBtn");
  const menuBackdrop = document.getElementById("menuBackdrop");
  const actionSheet = document.getElementById("actionSheet");
  const closeSheetBtn = document.getElementById("closeSheetBtn");

  const photoInput = document.getElementById("photoInput");
  const cameraModal = document.getElementById("cameraModal");
  const closeCameraBtn = document.getElementById("closeCameraBtn");
  const cameraVideo = document.getElementById("cameraVideo");
  const cameraCanvas = document.getElementById("cameraCanvas");
  const cameraFallback = document.getElementById("cameraFallback");
  const switchCameraBtn = document.getElementById("switchCameraBtn");
  const capturePhotoBtn = document.getElementById("capturePhotoBtn");

  const textModal = document.getElementById("textModal");
  const closeTextBtn = document.getElementById("closeTextBtn");
  const cancelTextBtn = document.getElementById("cancelTextBtn");
  const textInputArea = document.getElementById("textInputArea");
  const themePills = document.getElementById("themePills");
  const createTextImageBtn = document.getElementById("createTextImageBtn");

  const stageStatus = document.getElementById("stageStatus");
  const fullscreenBtn = document.getElementById("fullscreenBtn");
  const fullscreenLabel = document.getElementById("fullscreenLabel");
  const resetCropBtn = document.getElementById("resetCropBtn");

  const emptyState = document.getElementById("emptyState");
  const quickStartBtn = document.getElementById("quickStartBtn");
  const cropContainer = document.getElementById("cropContainer");
  const cropStage = document.getElementById("cropStage");
  const targetImage = document.getElementById("targetImage");
  const cropBox = document.getElementById("cropBox");

  const sourceTag = document.getElementById("sourceTag");
  const cropDims = document.getElementById("cropDims");
  const saveCroppedBtn = document.getElementById("saveCroppedBtn");

  const savedSection = document.getElementById("savedSection");
  const savedList = document.getElementById("savedList");
  const savedEmpty = document.getElementById("savedEmpty");
  const savedCount = document.getElementById("savedCount");
  const toast = document.getElementById("toast");

  let currentSource = null;
  let cameraStream = null;
  let facingMode = "environment";
  let selectedTheme = "indigo";
  let savedItems = [];

  // Crop state in stage coordinates
  const MIN_CROP_SIZE = 36;
  let crop = { x: 40, y: 40, w: 180, h: 180 };
  let dragState = null;

  function showToast(msg) {
    toast.textContent = msg;
    toast.hidden = false;
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(() => {
      toast.hidden = true;
    }, 2400);
  }

  // Action Sheet Menu Toggle
  function openMenu() {
    menuBackdrop.hidden = false;
    actionSheet.hidden = false;
    plusBtn.setAttribute("aria-expanded", "true");
  }

  function closeMenu() {
    menuBackdrop.hidden = true;
    actionSheet.hidden = true;
    plusBtn.setAttribute("aria-expanded", "false");
  }

  plusBtn.addEventListener("click", () => {
    const isOpen = !actionSheet.hidden;
    if (isOpen) closeMenu();
    else openMenu();
  });

  quickStartBtn.addEventListener("click", openMenu);
  menuBackdrop.addEventListener("click", closeMenu);
  closeSheetBtn.addEventListener("click", closeMenu);

  // Handle Option Selection (1. Photo, 2. Camera, 3. Text, 4. Sample)
  document.querySelectorAll(".sheet-item").forEach((btn) => {
    btn.addEventListener("click", () => {
      const action = btn.dataset.action;
      closeMenu();
      if (action === "photo") {
        photoInput.value = "";
        photoInput.click();
      } else if (action === "camera") {
        openCameraModal();
      } else if (action === "text") {
        openTextModal();
      } else if (action === "sample") {
        loadSampleCard();
      }
    });
  });

  // 1. Photo Selection
  photoInput.addEventListener("change", (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      loadImageToStage(reader.result, "Photo");
    };
    reader.readAsDataURL(file);
  });

  // 2. Camera Capture
  async function startCamera() {
    cameraFallback.hidden = true;
    cameraVideo.hidden = false;
    capturePhotoBtn.disabled = false;

    if (cameraStream) {
      cameraStream.getTracks().forEach((t) => t.stop());
      cameraStream = null;
    }

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      cameraVideo.hidden = true;
      cameraFallback.hidden = false;
      capturePhotoBtn.disabled = true;
      return;
    }

    try {
      cameraStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode },
        audio: false,
      });
      cameraVideo.srcObject = cameraStream;
    } catch (_) {
      cameraVideo.hidden = true;
      cameraFallback.hidden = false;
      capturePhotoBtn.disabled = true;
    }
  }

  function stopCamera() {
    if (cameraStream) {
      cameraStream.getTracks().forEach((t) => t.stop());
      cameraStream = null;
    }
  }

  function openCameraModal() {
    cameraModal.hidden = false;
    startCamera();
  }

  function closeCameraModal() {
    stopCamera();
    cameraModal.hidden = true;
  }

  closeCameraBtn.addEventListener("click", closeCameraModal);

  switchCameraBtn.addEventListener("click", () => {
    facingMode = facingMode === "environment" ? "user" : "environment";
    startCamera();
  });

  capturePhotoBtn.addEventListener("click", () => {
    if (!cameraVideo.videoWidth || !cameraVideo.videoHeight) return;
    cameraCanvas.width = cameraVideo.videoWidth;
    cameraCanvas.height = cameraVideo.videoHeight;
    const ctx = cameraCanvas.getContext("2d");
    ctx.drawImage(cameraVideo, 0, 0);
    const dataUrl = cameraCanvas.toDataURL("image/png");
    closeCameraModal();
    loadImageToStage(dataUrl, "Camera");
  });

  // 3. Text to Image Composer
  function openTextModal() {
    textModal.hidden = false;
    textInputArea.focus();
  }

  function closeTextModal() {
    textModal.hidden = true;
  }

  closeTextBtn.addEventListener("click", closeTextModal);
  cancelTextBtn.addEventListener("click", closeTextModal);

  themePills.addEventListener("click", (e) => {
    const pill = e.target.closest(".theme-pill");
    if (!pill) return;
    themePills.querySelectorAll(".theme-pill").forEach((p) => p.classList.remove("active"));
    pill.classList.add("active");
    selectedTheme = pill.dataset.theme;
  });

  createTextImageBtn.addEventListener("click", () => {
    const rawText = textInputArea.value.trim() || "Text Note";
    const dataUrl = renderTextToDataUrl(rawText, selectedTheme);
    closeTextModal();
    loadImageToStage(dataUrl, "Text");
  });

  function renderTextToDataUrl(text, theme) {
    const canvas = document.createElement("canvas");
    canvas.width = 900;
    canvas.height = 600;
    const ctx = canvas.getContext("2d");

    const palettes = {
      indigo: ["#312e81", "#4f46e5", "#f8fafc", "#c7d2fe"],
      emerald: ["#064e3b", "#059669", "#f8fafc", "#a7f3d0"],
      amber: ["#78350f", "#d97706", "#fffbeb", "#fde68a"],
      dark: ["#090d16", "#1e293b", "#f8fafc", "#94a3b8"],
    };
    const [c1, c2, fg, sub] = palettes[theme] || palettes.indigo;

    const grad = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
    grad.addColorStop(0, c1);
    grad.addColorStop(1, c2);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.fillStyle = sub;
    ctx.font = "600 22px Inter, sans-serif";
    ctx.fillText("TEXT CARD", 64, 84);

    ctx.fillStyle = fg;
    ctx.font = "700 40px Inter, sans-serif";
    const words = text.split(/\s+/);
    const lines = [];
    let line = "";
    const maxWidth = canvas.width - 128;

    for (const w of words) {
      const test = line ? `${line} ${w}` : w;
      if (ctx.measureText(test).width > maxWidth && line) {
        lines.push(line);
        line = w;
      } else {
        line = test;
      }
    }
    if (line) lines.push(line);

    let y = 175;
    for (const l of lines.slice(0, 7)) {
      ctx.fillText(l, 64, y);
      y += 56;
    }

    return canvas.toDataURL("image/png");
  }

  // 4. Sample Card
  function loadSampleCard() {
    const dataUrl = renderTextToDataUrl(
      "Sample Image — Drag any side or corner handle to crop freely!",
      "emerald"
    );
    loadImageToStage(dataUrl, "Sample");
  }

  // Load Image & Initialize All-Side Cropper
  function loadImageToStage(dataUrl, sourceLabel) {
    currentSource = sourceLabel;
    sourceTag.textContent = `Source: ${sourceLabel}`;
    stageStatus.textContent = `${sourceLabel} uploaded — Adjust crop from any side`;

    emptyState.hidden = true;
    cropContainer.hidden = false;

    targetImage.onload = () => {
      resetCropBox();
      fullscreenBtn.disabled = false;
      resetCropBtn.disabled = false;
      saveCroppedBtn.disabled = false;
    };
    targetImage.src = dataUrl;
  }

  function resetCropBox() {
    const rect = targetImage.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const padX = Math.max(12, rect.width * 0.12);
    const padY = Math.max(12, rect.height * 0.12);
    crop = {
      x: padX,
      y: padY,
      w: Math.max(MIN_CROP_SIZE, rect.width - padX * 2),
      h: Math.max(MIN_CROP_SIZE, rect.height - padY * 2),
    };
    applyCropBox();
  }

  function applyCropBox() {
    cropBox.style.left = `${crop.x}px`;
    cropBox.style.top = `${crop.y}px`;
    cropBox.style.width = `${crop.w}px`;
    cropBox.style.height = `${crop.h}px`;

    const natW = targetImage.naturalWidth || 1;
    const natH = targetImage.naturalHeight || 1;
    const dispW = targetImage.clientWidth || 1;
    const dispH = targetImage.clientHeight || 1;

    const outW = Math.round((crop.w / dispW) * natW);
    const outH = Math.round((crop.h / dispH) * natH);
    cropDims.textContent = `Crop: ${outW} × ${outH} px`;
  }

  resetCropBtn.addEventListener("click", () => {
    resetCropBox();
    showToast("Crop reset to full area");
  });

  // Pointer Dragging for Moving & All-Side Resizing (n, s, e, w, nw, ne, sw, se)
  function startPointerInteraction(e) {
    const handleEl = e.target.closest(".resize-handle");
    const mode = handleEl ? handleEl.dataset.handle : "move";
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;

    dragState = {
      mode,
      startX: clientX,
      startY: clientY,
      startCrop: { ...crop },
      boundsW: targetImage.clientWidth,
      boundsH: targetImage.clientHeight,
    };
    e.preventDefault();
  }

  function movePointerInteraction(e) {
    if (!dragState) return;
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    const dx = clientX - dragState.startX;
    const dy = clientY - dragState.startY;

    const { mode, startCrop, boundsW, boundsH } = dragState;
    let next = { ...startCrop };

    if (mode === "move") {
      next.x = Math.min(Math.max(0, startCrop.x + dx), boundsW - startCrop.w);
      next.y = Math.min(Math.max(0, startCrop.y + dy), boundsH - startCrop.h);
    } else {
      // West (left)
      if (mode.includes("w")) {
        const maxLeft = startCrop.x + startCrop.w - MIN_CROP_SIZE;
        const clampedX = Math.min(Math.max(0, startCrop.x + dx), maxLeft);
        next.w = startCrop.w + (startCrop.x - clampedX);
        next.x = clampedX;
      }
      // East (right)
      if (mode.includes("e")) {
        const maxW = boundsW - startCrop.x;
        next.w = Math.min(Math.max(MIN_CROP_SIZE, startCrop.w + dx), maxW);
      }
      // North (top)
      if (mode.includes("n")) {
        const maxTop = startCrop.y + startCrop.h - MIN_CROP_SIZE;
        const clampedY = Math.min(Math.max(0, startCrop.y + dy), maxTop);
        next.h = startCrop.h + (startCrop.y - clampedY);
        next.y = clampedY;
      }
      // South (bottom)
      if (mode.includes("s")) {
        const maxH = boundsH - startCrop.y;
        next.h = Math.min(Math.max(MIN_CROP_SIZE, startCrop.h + dy), maxH);
      }
    }

    crop = next;
    applyCropBox();
  }

  function endPointerInteraction() {
    dragState = null;
  }

  cropBox.addEventListener("mousedown", startPointerInteraction);
  cropBox.addEventListener("touchstart", startPointerInteraction, { passive: false });
  window.addEventListener("mousemove", movePointerInteraction);
  window.addEventListener("touchmove", movePointerInteraction, { passive: false });
  window.addEventListener("mouseup", endPointerInteraction);
  window.addEventListener("touchend", endPointerInteraction);

  // Full Screen Toggle for Upload/Crop Page
  async function toggleFullScreen() {
    const entering = !appShell.classList.contains("is-fullscreen");
    appShell.classList.toggle("is-fullscreen", entering);
    fullscreenLabel.textContent = entering ? "Exit Full Screen" : "Full Screen";

    try {
      if (entering && document.documentElement.requestFullscreen && !document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else if (!entering && document.exitFullscreen && document.fullscreenElement) {
        await document.exitFullscreen();
      }
    } catch (_) {
      // Fallback CSS fullscreen already active
    }

    requestAnimationFrame(() => {
      if (!cropContainer.hidden) {
        resetCropBox();
      }
    });
  }

  fullscreenBtn.addEventListener("click", toggleFullScreen);
  window.addEventListener("resize", () => {
    if (!cropContainer.hidden) {
      resetCropBox();
    }
  });

  // Save Cropped Image to Bottom Saved Section
  saveCroppedBtn.addEventListener("click", () => {
    if (!targetImage.src || cropContainer.hidden) return;

    const dispW = targetImage.clientWidth || 1;
    const dispH = targetImage.clientHeight || 1;
    const scaleX = targetImage.naturalWidth / dispW;
    const scaleY = targetImage.naturalHeight / dispH;

    const sx = Math.max(0, Math.round(crop.x * scaleX));
    const sy = Math.max(0, Math.round(crop.y * scaleY));
    const sw = Math.max(1, Math.round(crop.w * scaleX));
    const sh = Math.max(1, Math.round(crop.h * scaleY));

    const outCanvas = document.createElement("canvas");
    outCanvas.width = sw;
    outCanvas.height = sh;
    const ctx = outCanvas.getContext("2d");
    ctx.drawImage(targetImage, sx, sy, sw, sh, 0, 0, sw, sh);

    const croppedDataUrl = outCanvas.toDataURL("image/png");
    const item = {
      id: Date.now(),
      source: currentSource || "Image",
      width: sw,
      height: sh,
      time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      dataUrl: croppedDataUrl,
    };

    savedItems.push(item);
    renderSavedItems();

    if (appShell.classList.contains("is-fullscreen")) {
      toggleFullScreen();
    }

    savedSection.scrollIntoView({ behavior: "smooth", block: "end" });
    showToast("Saved at the bottom!");
  });

  function renderSavedItems() {
    savedCount.textContent = `${savedItems.length} saved`;
    savedList.innerHTML = "";

    if (!savedItems.length) {
      savedList.appendChild(savedEmpty);
      return;
    }

    savedItems.forEach((item, idx) => {
      const card = document.createElement("div");
      card.className = "saved-card";

      const img = document.createElement("img");
      img.className = "saved-thumb";
      img.src = item.dataUrl;
      img.alt = `Saved item ${idx + 1}`;

      const info = document.createElement("div");
      info.className = "saved-info";
      info.innerHTML = `
        <div class="saved-title">#${idx + 1} · ${item.source}</div>
        <div class="saved-meta">${item.width} × ${item.height} px · ${item.time}</div>
      `;

      const actions = document.createElement("div");
      actions.className = "saved-actions";

      const dl = document.createElement("a");
      dl.className = "btn-mini";
      dl.href = item.dataUrl;
      dl.download = `cropped-${idx + 1}.png`;
      dl.textContent = "Download";

      const del = document.createElement("button");
      del.type = "button";
      del.className = "btn-mini delete";
      del.textContent = "Delete";
      del.addEventListener("click", () => {
        savedItems = savedItems.filter((x) => x.id !== item.id);
        renderSavedItems();
        showToast("Removed saved item");
      });

      actions.appendChild(dl);
      actions.appendChild(del);

      card.appendChild(img);
      card.appendChild(info);
      card.appendChild(actions);
      savedList.appendChild(card);
    });
  }
})();
