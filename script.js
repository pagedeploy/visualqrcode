(function () {
  // Helper function to shorten document.getElementById calls
  const $ = id => document.getElementById(id);
  
  // Initialize DOM references
  const textEl = $('text'), bgfile = $('bgfile'), versionEl = $('version'), eccEl = $('ecc');
  const styleEl = $('style'), innerStyleEl = $('innerStyle'), scaleFitEl = $('scaleFit');
  const marginOverrideEl = $('marginOverride'), offsetEl = $('offset'), warningEl = $('warning');
  const canvas = $('canvas'), ctx = canvas.getContext('2d');
  const offsetRow = document.querySelector('.offsetRow');
  
  // Holds the user-uploaded background image
  let bgImage = null;

  const MODULE_PIXELS = 16, MARGIN_MODULES = 1, MAX_VERSION = 10;

  // Populate the version dropdown (1 through 10)
  versionEl.innerHTML = Array.from({ length: MAX_VERSION }, (_, i) => `<option value="${i + 1}">${i + 1}</option>`).join('');
  versionEl.value = "3";

  // Automatically fill out form fields if they are passed in the URL
  const params = new URLSearchParams(window.location.search);
  ['text', 'version', 'ecc', 'style', 'innerStyle', 'scaleFit', 'marginOverride', 'offset'].forEach(id => {
    if (params.has(id) && $(id)) $(id).value = params.get(id);
  });

  // Offset control initial state
  const offsetLabel = $('offsetLabel'), marginContainer = $('marginContainer');
  if (offsetRow) offsetRow.style.display = 'none';
  offsetEl.disabled = true;
  if (marginContainer) marginContainer.style.display = 'none';

  // Toggle visibility of the offset and margin controls based on image dimensions and "Scale to Fit" setting
  function updateOffsetControls() {
    const scaleToFitSelected = (scaleFitEl && scaleFitEl.value === 'yes');
    if (scaleToFitSelected) {
      if (offsetRow) offsetRow.style.display = 'none';
      offsetEl.disabled = true;
      if (marginContainer) marginContainer.style.display = 'none';
      return;
    } else {
      if (marginContainer) marginContainer.style.display = '';
    }
    
    // Disable offset if no background image is loaded
    if (!bgImage?.width || !bgImage?.height) {
      if (offsetRow) offsetRow.style.display = 'none';
      offsetEl.disabled = true;
      return;
    }
    
    // Determine which axis can be offset based on the dominant image dimension
    offsetLabel.textContent = bgImage.width > bgImage.height ? 'Offset X (%)' : 'Offset Y (%)';
    if (offsetRow) offsetRow.style.display = '';
    offsetEl.disabled = bgImage.width === bgImage.height;
  }

  // Debounce the generation function to prevent lag when typing or dragging sliders
  const scheduleGenerate = (() => {
    let t = 0;
    return () => { clearTimeout(t); t = setTimeout(() => { try { generate(); } catch (e) { } }, 150); };
  })();

  // Load chosen background image into memory when uploaded
  bgfile.addEventListener('change', e => {
    const f = e.target.files[0];
    if (!f) { bgImage = null; updateOffsetControls(); return; }
    const url = URL.createObjectURL(f), img = new Image();
    img.onload = () => { bgImage = img; URL.revokeObjectURL(url); updateOffsetControls(); };
    img.src = url;
  });
  
  bgfile.addEventListener('change', scheduleGenerate);
  scaleFitEl.addEventListener('change', updateOffsetControls);
  updateOffsetControls();

  // Draw background image scaled to cover the canvas area
  function drawBackgroundCover(img, size) {
    const scale = Math.max(size / img.width, size / img.height);
    const w = img.width * scale, h = img.height * scale;
    try { ctx.drawImage(img, (size - w) / 2, (size - h) / 2, w, h); } 
    catch (e) { ctx.fillStyle = '#eee'; ctx.fillRect(0, 0, size, size); }
  }

  // Helper function to drastically reduce redundant path drawing for rounded rectangles
  const makeRoundRect = (c, x, y, sz, r) => {
    c.moveTo(x + r, y); c.lineTo(x + sz - r, y); c.quadraticCurveTo(x + sz, y, x + sz, y + r);
    c.lineTo(x + sz, y + sz - r); c.quadraticCurveTo(x + sz, y + sz, x + sz - r, y + sz);
    c.lineTo(x + r, y + sz); c.quadraticCurveTo(x, y + sz, x, y + sz - r);
    c.lineTo(x, y + r); c.quadraticCurveTo(x, y, x + r, y);
  };

  // Draw an individual inner module shape (square, rounded, circle, or star)
  function drawInnerModule(x, y, size, isDark, innerStyle) {
    const innerSize = 8, offset = (size - innerSize) / 2, cx = x + offset, cy = y + offset;
    ctx.fillStyle = isDark ? 'rgba(0,0,0,0.7)' : 'rgba(255,255,255,0.7)';

    if (innerStyle === 'square') { ctx.fillRect(cx, cy, innerSize, innerSize); return; }
    
    ctx.beginPath();
    if (innerStyle === 'rounded') makeRoundRect(ctx, cx, cy, innerSize, innerSize / 3);
    else if (innerStyle === 'circle') ctx.arc(cx + innerSize / 2, cy + innerSize / 2, innerSize / 2, 0, Math.PI * 2);
    else if (innerStyle === 'star') {
      const oR = innerSize / 2, iR = oR * 0.6, cxC = cx + oR, cyC = cy + oR;
      for (let i = 0; i < 8; i++) {
        const a = (Math.PI * 2) * (i / 8) - Math.PI / 2, r = (i % 2 === 0) ? oR : iR;
        const px = cxC + Math.cos(a) * r, py = cyC + Math.sin(a) * r;
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.closePath();
    }
    ctx.fill();
  }

  // Locate the centers of the small alignment squares inside larger QR matrices
  function findAlignmentCenters(qr) {
    const count = qr.getModuleCount(), centers = [];
    const isFinder = (r, c) => (r < 8 && c < 8) || (r < 8 && c >= count - 8) || (r >= count - 8 && c < 8);
    for (let r = 2; r < count - 2; r++) {
      for (let c = 2; c < count - 2; c++) {
        if (isFinder(r, c)) continue;
        let ok = true;
        for (let dr = -2; dr <= 2 && ok; dr++) {
          for (let dc = -2; dc <= 2; dc++) {
            const md = Math.max(Math.abs(dr), Math.abs(dc));
            if (qr.isDark(r + dr, c + dc) !== (md === 2 || md === 0)) ok = false;
          }
        }
        if (ok) centers.push([r, c]);
      }
    }
    return centers;
  }

  // Draw the small alignment marks using the selected outer style
  function drawAlignmentMarkAtModule(r, c, moduleSize, style, marginModules) {
    const fullSize = moduleSize * 5, tlx = (c - 2 + marginModules) * moduleSize, tly = (r - 2 + marginModules) * moduleSize;
    if (style === 'square') {
      ctx.fillStyle = 'rgba(255,255,255,0.8)'; ctx.fillRect(tlx, tly, fullSize, fullSize);
      ctx.fillStyle = 'rgba(0,0,0,0.8)';
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          if (Math.max(Math.abs(dr), Math.abs(dc)) % 2 === 0) {
            ctx.fillRect(tlx + (dc + 2) * moduleSize, tly + (dr + 2) * moduleSize, moduleSize, moduleSize);
          }
        }
      }
    } else {
      ctx.fillStyle = 'rgba(255,255,255,0.8)'; ctx.beginPath(); makeRoundRect(ctx, tlx, tly, fullSize, fullSize / 6); ctx.fill();
      ctx.fillStyle = 'rgba(0,0,0,0.8)'; ctx.beginPath();
      makeRoundRect(ctx, tlx, tly, fullSize, fullSize / 6);
      makeRoundRect(ctx, tlx + moduleSize, tly + moduleSize, moduleSize * 3, moduleSize * 3 / 6);
      ctx.fill('evenodd');

      ctx.beginPath(); makeRoundRect(ctx, tlx + moduleSize * 2, tly + moduleSize * 2, moduleSize, Math.min(moduleSize / 3, moduleSize * 3 / 6)); ctx.fill();

      // Clip and draw semi-transparent corner accents
      ctx.save(); ctx.beginPath(); ctx.rect(tlx, tly, fullSize, fullSize); makeRoundRect(ctx, tlx, tly, fullSize, fullSize / 6);
      try {
        ctx.clip('evenodd'); ctx.fillStyle = 'rgba(255,255,255,0.2)';
        const cSz = fullSize / 6;
        [0, fullSize - cSz].forEach(x => [0, fullSize - cSz].forEach(y => ctx.fillRect(tlx + x, tly + y, cSz, cSz)));
      } catch (e) {
        // Fallback for browsers missing evenodd clip support
      }
      ctx.restore();
    }
  }

  // Draw the three large position squares in the corners of the QR code
  function drawFinderPattern(x, y, moduleSize, style, cornerType) {
    const fullSize = moduleSize * 9;
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    
    // Draw the rounded background base if necessary
    if (style === 'rounded') {
      const r = moduleSize * 2; ctx.beginPath();
      if (scaleFitEl?.value === 'no' && bgImage) makeRoundRect(ctx, x, y, fullSize, r);
      else if (cornerType === 'top-left') { ctx.moveTo(x, y); ctx.lineTo(x + fullSize, y); ctx.lineTo(x + fullSize, y + fullSize - r); ctx.quadraticCurveTo(x + fullSize, y + fullSize, x + fullSize - r, y + fullSize); ctx.lineTo(x, y + fullSize); }
      else if (cornerType === 'top-right') { ctx.moveTo(x, y); ctx.lineTo(x + fullSize, y); ctx.lineTo(x + fullSize, y + fullSize); ctx.lineTo(x + r, y + fullSize); ctx.quadraticCurveTo(x, y + fullSize, x, y + fullSize - r); ctx.lineTo(x, y); }
      else if (cornerType === 'bottom-left') { ctx.moveTo(x, y); ctx.lineTo(x + fullSize - r, y); ctx.quadraticCurveTo(x + fullSize, y, x + fullSize, y + r); ctx.lineTo(x + fullSize, y + fullSize); ctx.lineTo(x, y + fullSize); }
      ctx.closePath(); ctx.fill();

      // Clip and draw semi-transparent corner accents
      ctx.save(); ctx.beginPath(); ctx.rect(x, y, fullSize, fullSize); makeRoundRect(ctx, x, y, fullSize, r);
      try {
        ctx.clip('evenodd'); ctx.fillStyle = 'rgba(255,255,255,0.2)';
        if (cornerType === 'top-left') ctx.fillRect(x + fullSize - r, y + fullSize - r, r, r);
        if (cornerType === 'top-right') ctx.fillRect(x, y + fullSize - r, r, r);
        if (cornerType === 'bottom-left') ctx.fillRect(x + fullSize - r, y, r, r);
      } catch (e) { }
      ctx.restore();
    } else ctx.fillRect(x, y, fullSize, fullSize);

    // Render the nested rings of the finder pattern
    [{ size: 7, color: 'rgba(0,0,0,0.8)' }, { size: 5, color: 'rgba(255,255,255,0)' }, { size: 3, color: 'rgba(0,0,0,0.8)' }].forEach((layer, idx, arr) => {
      const sz = (layer.size / 9) * fullSize, offset = (fullSize - sz) / 2, cx = x + offset, cy = y + offset, next = arr[idx + 1];
      ctx.fillStyle = layer.color; ctx.beginPath();
      if (style === 'square') {
        ctx.rect(cx, cy, sz, sz);
        if (next) ctx.rect(cx + (sz - (next.size / 9) * fullSize) / 2, cy + (sz - (next.size / 9) * fullSize) / 2, (next.size / 9) * fullSize, (next.size / 9) * fullSize);
      } else if (style === 'rounded') {
        makeRoundRect(ctx, cx, cy, sz, sz / 4);
        if (next) makeRoundRect(ctx, cx + (sz - (next.size / 9) * fullSize) / 2, cy + (sz - (next.size / 9) * fullSize) / 2, (next.size / 9) * fullSize, ((next.size / 9) * fullSize) / 4);
      }
      ctx.fill('evenodd');
    });
  }

  // Main rendering engine that plots the modules and background
  function generate() {
    const text = textEl.value.trim();
    if (!text) return alert('Enter text');
    
    // Check fallback logic if Scale to Fit is needed without an image
    let effectiveScaleToFit = scaleFitEl?.value === 'yes';
    warningEl.style.display = 'none';
    if (!bgImage) {
      warningEl.textContent = `⚠️ No background image selected — ${effectiveScaleToFit ? "generating on transparent background." : "falling back to scale-to-fit (transparent)."}`;
      warningEl.style.display = 'block';
      effectiveScaleToFit = true;
    }

    // Attempt to generate the QR data matrix
    let qr;
    try {
      qr = qrcode(Math.max(1, Math.min(MAX_VERSION, parseInt(versionEl.value) || 1)), eccEl.value);
      qr.addData(text); qr.make();
    } catch (err) {
      warningEl.textContent = "⚠️ Text too long for this version/error correction. Increase version or lower correction level.";
      warningEl.style.display = 'block'; return;
    }

    // Setup coordinates and margins
    const count = qr.getModuleCount(), s = MODULE_PIXELS;
    const MM = effectiveScaleToFit ? MARGIN_MODULES : Math.max(1, Math.min(5, parseInt(marginOverrideEl.value) || 1)) + 1;
    const totalPx = (count * s) + (2 * MM * s);
    let startX = 0, startY = 0;

    // Handle "Scale to Fit" vs manual margins and offsets
    if (effectiveScaleToFit) {
      canvas.width = canvas.height = totalPx;
      ctx.clearRect(0, 0, totalPx, totalPx);
      if (bgImage) drawBackgroundCover(bgImage, totalPx);
    } else {
      const imgW = bgImage?.width || 1, imgH = bgImage?.height || 1, scale = Math.max(totalPx / imgW, totalPx / imgH);
      canvas.width = Math.round(imgW * scale); canvas.height = Math.round(imgH * scale);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      try { ctx.drawImage(bgImage, 0, 0, canvas.width, canvas.height); } catch (e) { }

      // Nudge the QR position based on the offset slider
      startX = startY = MM * s;
      if (!offsetEl.disabled) {
        if (imgW > imgH) startX += Math.round(Math.max(0, canvas.width - totalPx) * ((parseInt(offsetEl.value) || 0) / 100)) - (MM * s);
        else if (imgH > imgW) startY += Math.round(Math.max(0, canvas.height - totalPx) * ((parseInt(offsetEl.value) || 0) / 100)) - (MM * s);
      }
      startX = Math.max(0, Math.min(startX, canvas.width - totalPx));
      startY = Math.max(0, Math.min(startY, canvas.height - totalPx));
    }

    // Set origin point so rendering logic applies to both scale modes equally
    ctx.save(); ctx.translate(startX, startY);

    const isFinder = (r, c) => (r < 8 && c < 8) || (r < 8 && c >= count - 8) || (r >= count - 8 && c < 8);
    const alignCenters = findAlignmentCenters(qr);
    const isAlign = (r, c) => alignCenters.some(([ar, ac]) => Math.abs(ar - r) <= 2 && Math.abs(ac - c) <= 2);

    // Loop through the matrix and draw standard modules
    for (let r = 0; r < count; r++) {
      for (let c = 0; c < count; c++) {
        if (isFinder(r, c) || isAlign(r, c)) continue;
        const isDark = qr.isDark(r, c), x = (c + MM) * s, y = (r + MM) * s;
        ctx.fillStyle = isDark ? 'rgba(0,0,0,0.2)' : 'rgba(255,255,255,0.2)';
        ctx.fillRect(x, y, s, s);
        drawInnerModule(x, y, s, isDark, innerStyleEl.value);
      }
    }

    // Draw the three finder patterns in the corners
    [[(MM - 1) * s, (MM - 1) * s, 'top-left'], [(count - 8 + MM) * s, (MM - 1) * s, 'top-right'], [(MM - 1) * s, (count - 8 + MM) * s, 'bottom-left']]
      .forEach(([fx, fy, corner]) => drawFinderPattern(fx, fy, s, styleEl.value, corner));

    // Draw alignment marks
    alignCenters.forEach(([ar, ac]) => drawAlignmentMarkAtModule(ar, ac, s, styleEl.value, MM));

    // Fill in transparent buffer zones to make it visually cohesive
    if (effectiveScaleToFit) {
      ctx.fillStyle = 'rgba(255,255,255,0.2)';
      for (let r = 0; r < count; r++) {
        for (let c = 0; c < count; c++) {
          if (isFinder(r, c)) continue;
          if (r < 1) ctx.fillRect((c + MM) * s, 0, s, s);
          if (r >= count - 1) ctx.fillRect((c + MM) * s, (r + MM + 1) * s, s, s);
          if (c < 1) ctx.fillRect(0, (r + MM) * s, s, s);
          if (c >= count - 1) ctx.fillRect((c + MM + 1) * s, (r + MM) * s, s, s);
        }
      }
      ctx.fillRect((count + MM) * s, (count + MM) * s, s, s);
    }
    ctx.restore();
  }

  // Handle PNG download button functionality
  $('download').onclick = () => {
    const a = document.createElement('a'); a.href = canvas.toDataURL('image/png'); a.download = 'visualqrcode.png'; a.click();
  };

  // Handle "Copy Link" button functionality
  $('copyLink').onclick = async (e) => {
    const p = new URLSearchParams();
    ['text', 'version', 'ecc', 'style', 'innerStyle', 'scaleFit', 'marginOverride', 'offset'].forEach(id => { if ($(id)) p.set(id, $(id).value); });
    await navigator.clipboard.writeText(`${location.origin}${location.pathname}?${p}`);
    
    e.target.textContent = 'Link Copied!';
    setTimeout(() => e.target.textContent = 'Copy Link', 2000);
  };

  // Setup the "Show/Hide Examples" button
  try {
    const toggleBtn = $('toggleExamples'), examplesEl = document.querySelector('.examples');
    if (toggleBtn && examplesEl) {
      toggleBtn.textContent = 'Hide Examples';
      toggleBtn.addEventListener('click', () => toggleBtn.textContent = examplesEl.classList.toggle('hidden') ? 'Show Examples' : 'Hide Examples');
    }
  } catch (e) { }

  // Bind input events so the QR updates live as settings change
  ['input', 'change'].forEach(evt => {
    [textEl, versionEl, eccEl, styleEl, innerStyleEl, marginOverrideEl, offsetEl].forEach(el => el.addEventListener(evt, scheduleGenerate));
  });
  
  scaleFitEl.addEventListener('change', () => { updateOffsetControls(); scheduleGenerate(); });
  
  // Render the initial state
  scheduleGenerate();
})();