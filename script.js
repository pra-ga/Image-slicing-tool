const imageInput = document.getElementById('imageInput');
const sliceBtn = document.getElementById('sliceBtn');
const status = document.getElementById('status');
const canvas = document.getElementById('previewCanvas');
const ctx = canvas.getContext('2d');

const modeGrid = document.getElementById('modeGrid');
const modePixels = document.getElementById('modePixels');
const gridModeInputs = document.getElementById('gridModeInputs');
const pixelModeInputs = document.getElementById('pixelModeInputs');
const paramInputs = document.querySelectorAll('.param-input');

let loadedImage = null;
let originalFileName = "sliced_tiles";
let currentZoom = 1.0; // 1.0 = 100%

// Toggle Slicing Mode UI
function updateModeUI() {
  if (modeGrid.checked) {
    gridModeInputs.classList.remove('hidden');
    pixelModeInputs.classList.add('hidden');
  } else {
    gridModeInputs.classList.add('hidden');
    pixelModeInputs.classList.remove('hidden');
  }
  drawPreview();
}

modeGrid.addEventListener('change', updateModeUI);
modePixels.addEventListener('change', updateModeUI);

// Load image
imageInput.addEventListener('change', (e) => {
  const file = e.target.files[0];
  if (!file) return;

  // Extract base filename without extension
  originalFileName = file.name.substring(0, file.name.lastIndexOf('.')) || "sliced_tiles";

  const reader = new FileReader();
  reader.onload = (event) => {
    loadedImage = new Image();
    loadedImage.onload = () => {
      canvas.width = loadedImage.width;
      canvas.height = loadedImage.height;
      sliceBtn.disabled = false;
      resetZoomToFit(); // Auto-fit on new image load
      drawPreview();
    };
    loadedImage.src = event.target.result;
  };
  reader.readAsDataURL(file);
});

// Calculate slice metrics based on mode selection
function getSliceMetrics() {
  if (!loadedImage) return null;

  const margin = parseInt(document.getElementById('margin').value) || 0;
  const padding = parseInt(document.getElementById('padding').value) || 0;
  
  let rows = 1, cols = 1, tileWidth = 0, tileHeight = 0;

  const availW = loadedImage.width - (margin * 2);
  const availH = loadedImage.height - (margin * 2);

  if (modeGrid.checked) {
    rows = parseInt(document.getElementById('rows').value) || 1;
    cols = parseInt(document.getElementById('cols').value) || 1;

    tileWidth = Math.floor((availW - (padding * (cols - 1))) / cols);
    tileHeight = Math.floor((availH - (padding * (rows - 1))) / rows);
  } else {
    // Fixed Pixel Size Mode
    tileWidth = parseInt(document.getElementById('tileWidth').value) || 32;
    tileHeight = parseInt(document.getElementById('tileHeight').value) || 32;

    cols = Math.floor((availW + padding) / (tileWidth + padding));
    rows = Math.floor((availH + padding) / (tileHeight + padding));
  }

  return { rows, cols, tileWidth, tileHeight, margin, padding };
}

// Render Preview Grid
function drawPreview() {
  if (!loadedImage) return;

  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(loadedImage, 0, 0);

  const metrics = getSliceMetrics();
  if (!metrics) return;

  const { rows, cols, tileWidth, tileHeight, margin, padding } = metrics;
  const gridColor = document.getElementById('gridColor').value;

  if (tileWidth <= 0 || tileHeight <= 0 || rows <= 0 || cols <= 0) {
    status.textContent = "Warning: Margins/gaps exceed image dimensions!";
    return;
  }

  status.textContent = `Image: ${loadedImage.width}x${loadedImage.height}px | Grid: ${cols}x${rows} (${cols * rows} tiles) | Tile Size: ${tileWidth}x${tileHeight}px`;

  ctx.strokeStyle = gridColor;
  ctx.lineWidth = 2;
  ctx.setLineDash([4, 4]);

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = margin + c * (tileWidth + padding);
      const y = margin + r * (tileHeight + padding);
      ctx.strokeRect(x, y, tileWidth, tileHeight);
    }
  }

  // Margin shading
  ctx.fillStyle = gridColor + "33";
  if (margin > 0) {
    ctx.fillRect(0, 0, canvas.width, margin);
    ctx.fillRect(0, canvas.height - margin, canvas.width, margin);
    ctx.fillRect(0, margin, margin, canvas.height - (margin * 2));
    ctx.fillRect(canvas.width - margin, margin, margin, canvas.height - (margin * 2));
  }
}

paramInputs.forEach(input => input.addEventListener('input', drawPreview));

function isCanvasTransparent(sliceCtx, width, height) {
  const imgData = sliceCtx.getImageData(0, 0, width, height).data;
  for (let i = 3; i < imgData.length; i += 4) {
    if (imgData[i] > 0) return false;
  }
  return true;
}

// Slice & Download Handler
sliceBtn.addEventListener('click', async () => {
  if (!loadedImage) return;
  const padDigits = parseInt(document.getElementById('padDigits').value) || 2;

  const metrics = getSliceMetrics();
  if (!metrics) return;

  const { rows, cols, tileWidth, tileHeight, margin, padding } = metrics;
  const skipEmpty = document.getElementById('skipEmpty').checked;
  const format = document.querySelector('input[name="exportFormat"]:checked').value;
  
  // Get file extension based on MIME type
  const extMap = { 'image/png': 'png', 'image/webp': 'webp', 'image/jpeg': 'jpg' };
  const ext = extMap[format] || 'png';

  status.textContent = "Processing slices...";
  sliceBtn.disabled = true;

  if (tileWidth <= 0 || tileHeight <= 0 || rows <= 0 || cols <= 0) {
    status.textContent = "Error: Invalid grid calculation.";
    sliceBtn.disabled = false;
    return;
  }

  const zip = new JSZip();
  const sliceCanvas = document.createElement('canvas');
  sliceCanvas.width = tileWidth;
  sliceCanvas.height = tileHeight;
  const sliceCtx = sliceCanvas.getContext('2d');

  let savedCount = 0;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const sx = margin + c * (tileWidth + padding);
      const sy = margin + r * (tileHeight + padding);

      sliceCtx.clearRect(0, 0, tileWidth, tileHeight);
      
      // For JPEG exports, fill white background to avoid black transparent regions
      if (format === 'image/jpeg') {
        sliceCtx.fillStyle = '#FFFFFF';
        sliceCtx.fillRect(0, 0, tileWidth, tileHeight);
      }

      sliceCtx.drawImage(loadedImage, sx, sy, tileWidth, tileHeight, 0, 0, tileWidth, tileHeight);

      if (skipEmpty && isCanvasTransparent(sliceCtx, tileWidth, tileHeight)) {
        continue;
      }

      const blob = await new Promise((resolve) => sliceCanvas.toBlob(resolve, format, 0.92));
    
      // Dynamic Zero-Padding based on user selection
      const rowPad = String(r).padStart(padDigits, '0');
      const colPad = String(c).padStart(padDigits, '0');
      
      // Uses original filename prefix (e.g., hero_sprite_r001_c002.png)
      zip.file(`${originalFileName}_r${rowPad}_c${colPad}.${ext}`, blob);
      savedCount++;
    }
  }

  if (savedCount === 0) {
    status.textContent = "No tiles saved (all tiles were transparent).";
    sliceBtn.disabled = false;
    return;
  }

  status.textContent = "Packaging ZIP...";
  const content = await zip.generateAsync({ type: "blob" });
  saveAs(content, `${originalFileName}_sliced.zip`);

  status.textContent = `Done! Downloaded ${savedCount} tile(s) as .${ext}`;
  sliceBtn.disabled = false;
});

// Zoom Controls Logic
const zoomOutBtn = document.getElementById('zoomOutBtn');
const zoomInBtn = document.getElementById('zoomInBtn');
const zoomFitBtn = document.getElementById('zoomFitBtn');
const zoom100Btn = document.getElementById('zoom100Btn');
const zoomLevelText = document.getElementById('zoomLevel');
const previewViewport = document.getElementById('previewViewport');

function setZoom(scale) {
  currentZoom = Math.min(Math.max(scale, 0.1), 5.0); // Clamp zoom between 10% and 500%
  canvas.style.transform = `scale(${currentZoom})`;
  zoomLevelText.textContent = `${Math.round(currentZoom * 100)}%`;
}

function resetZoomToFit() {
  if (!loadedImage) return;
  const containerWidth = previewViewport.clientWidth - 32; // Include padding
  if (loadedImage.width > containerWidth) {
    setZoom(containerWidth / loadedImage.width);
  } else {
    setZoom(1.0);
  }
}

zoomInBtn.addEventListener('click', () => setZoom(currentZoom + 0.25));
zoomOutBtn.addEventListener('click', () => setZoom(currentZoom - 0.25));
zoom100Btn.addEventListener('click', () => setZoom(1.0));
zoomFitBtn.addEventListener('click', resetZoomToFit);