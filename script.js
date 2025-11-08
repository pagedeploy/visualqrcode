(function () {
  // Initialize DOM references
  const textEl = document.getElementById('text');
  const bgfile = document.getElementById('bgfile');
  const versionEl = document.getElementById('version');
  const eccEl = document.getElementById('ecc');
  const styleEl = document.getElementById('style');
  const innerStyleEl = document.getElementById('innerStyle');
  const scaleFitEl = document.getElementById('scaleFit');
  const marginOverrideEl = document.getElementById('marginOverride');
  const offsetEl = document.getElementById('offset');
  const offsetRow = document.querySelector('.offsetRow');
  const warningEl = document.getElementById('warning');
  const canvas = document.getElementById('canvas');
  const ctx = canvas.getContext('2d');
  let bgImage = null;

  const MODULE_PIXELS = 16;
  const MARGIN_MODULES = 1;
  const MAX_VERSION = 10;

  // Layout constants for module sizing
  versionEl.innerHTML = Array.from({ length: MAX_VERSION }, (_, i) => `<option value="${i + 1}">${i + 1}</option>`).join('');
  versionEl.value = "3";

  // Offset control initial state
  const offsetLabel = document.getElementById('offsetLabel');
  const marginContainer = document.getElementById('marginContainer');
  if (offsetRow) offsetRow.style.display = 'none';
  offsetEl.disabled = true;
  if (marginContainer) marginContainer.style.display = 'none';

  // Update offset controls visibility based on image and scale mode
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
    if (!bgImage || !bgImage.width || !bgImage.height) {
      if (offsetRow) offsetRow.style.display = 'none';
      offsetEl.disabled = true;
      if (marginContainer) marginContainer.style.display = '';
      return;
    }
    if (bgImage.width > bgImage.height) {
      offsetLabel.textContent = 'Offset X (%)';
      if (offsetRow) offsetRow.style.display = '';
      offsetEl.disabled = false;
    } else if (bgImage.height > bgImage.width) {
      offsetLabel.textContent = 'Offset Y (%)';
      if (offsetRow) offsetRow.style.display = '';
      offsetEl.disabled = false;
    } else {
      if (offsetRow) offsetRow.style.display = 'none';
      offsetEl.disabled = true;
    }
  }

  // Debounced generate to avoid frequent redraws
  const scheduleGenerate = (() => {
    let t = 0;
    return () => {
      clearTimeout(t);
      t = setTimeout(() => {
        try { generate(); } catch (e) { }
      }, 150);
    };
  })();

  // Load chosen background image into memory
  bgfile.addEventListener('change', e => {
    const f = e.target.files[0];
    if (!f) { bgImage = null; updateOffsetControls(); return; }
    const url = URL.createObjectURL(f);
    const img = new Image();
    img.onload = () => { bgImage = img; URL.revokeObjectURL(url); updateOffsetControls(); };
    img.src = url;
  });
  bgfile.addEventListener('change', () => scheduleGenerate());

  scaleFitEl.addEventListener('change', () => updateOffsetControls());
  updateOffsetControls();

  // Draw background image covering the canvas area
  function drawBackgroundCover(img, size) {
    const iw = img.width, ih = img.height;
    const scale = Math.max(size / iw, size / ih);
    const w = iw * scale, h = ih * scale;
    const x = (size - w) / 2, y = (size - h) / 2;
    try {
      ctx.drawImage(img, x, y, w, h);
    } catch (e) {
      ctx.fillStyle = '#eee';
      ctx.fillRect(0, 0, size, size);
    }
  }

  // Draw an inner module shape inside a module square
  function drawInnerModule(x, y, size, isDark, innerStyle) {
    const innerSize = 8;
    const offset = (size - innerSize) / 2;
    const cx = x + offset;
    const cy = y + offset;
    ctx.fillStyle = isDark ? 'rgba(0,0,0,0.7)' : 'rgba(255,255,255,0.7)';

    if (innerStyle === 'square') {
      ctx.fillRect(cx, cy, innerSize, innerSize);
      return;
    }

    if (innerStyle === 'rounded') {
      const r = innerSize / 3;
      ctx.beginPath();
      ctx.moveTo(cx + r, cy);
      ctx.lineTo(cx + innerSize - r, cy);
      ctx.quadraticCurveTo(cx + innerSize, cy, cx + innerSize, cy + r);
      ctx.lineTo(cx + innerSize, cy + innerSize - r);
      ctx.quadraticCurveTo(cx + innerSize, cy + innerSize, cx + innerSize - r, cy + innerSize);
      ctx.lineTo(cx + r, cy + innerSize);
      ctx.quadraticCurveTo(cx, cy + innerSize, cx, cy + innerSize - r);
      ctx.lineTo(cx, cy + r);
      ctx.quadraticCurveTo(cx, cy, cx + r, cy);
      ctx.fill();
      return;
    }

    if (innerStyle === 'circle') {
      const r = innerSize / 2;
      ctx.beginPath();
      ctx.arc(cx + r, cy + r, r, 0, Math.PI * 2);
      ctx.fill();
      return;
    }

    if (innerStyle === 'star') {
      const outerR = innerSize / 2;
      const innerR = outerR * 0.6;
      const cxCenter = cx + outerR;
      const cyCenter = cy + outerR;
      const pts = 4;
      ctx.beginPath();
      for (let i = 0; i < pts * 2; i++) {
        const angle = (Math.PI * 2) * (i / (pts * 2)) - Math.PI / 2;
        const r = (i % 2 === 0) ? outerR : innerR;
        const px = cxCenter + Math.cos(angle) * r;
        const py = cyCenter + Math.sin(angle) * r;
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      return;
    }

    ctx.fillRect(cx, cy, innerSize, innerSize);
  }

  // Locate alignment centers inside the QR matrix
  function findAlignmentCenters(qr) {
    const count = qr.getModuleCount();
    const centers = [];
    const finderZone = (r, c) => (
      (r < 8 && c < 8) ||
      (r < 8 && c >= count - 8) ||
      (r >= count - 8 && c < 8)
    );

    for (let r = 2; r < count - 2; r++) {
      for (let c = 2; c < count - 2; c++) {
        if (finderZone(r, c)) continue;
        let ok = true;
        for (let dr = -2; dr <= 2 && ok; dr++) {
          for (let dc = -2; dc <= 2; dc++) {
            const md = Math.max(Math.abs(dr), Math.abs(dc));
            const expected = (md === 2 || md === 0);
            if (qr.isDark(r + dr, c + dc) !== expected) { ok = false; break; }
          }
        }
        if (ok) centers.push([r, c]);
      }
    }
    return centers;
  }

  // Draw small alignment mark used by QR alignment patterns
  function drawAlignmentMarkAtModule(r, c, moduleSize, style, marginModules) {
    const fullSize = moduleSize * 5;
    const topLeftX = (c - 2 + marginModules) * moduleSize;
    const topLeftY = (r - 2 + marginModules) * moduleSize;
    const innerSize = moduleSize * 3;
    const ix = topLeftX + moduleSize;
    const iy = topLeftY + moduleSize;

    if (style === 'square') {
      ctx.fillStyle = 'rgba(255,255,255,0.8)';
      ctx.fillRect(topLeftX, topLeftY, fullSize, fullSize);
      ctx.fillStyle = 'rgba(0,0,0,0.8)';
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          const md = Math.max(Math.abs(dr), Math.abs(dc));
          if (md === 2 || md === 0) {
            const bx = topLeftX + (dc + 2) * moduleSize;
            const by = topLeftY + (dr + 2) * moduleSize;
            ctx.fillRect(bx, by, moduleSize, moduleSize);
          }
        }
      }
    } else {
      const rOuter = fullSize / 6;
      const rInner = innerSize / 6;
      ctx.fillStyle = 'rgba(255,255,255,0.8)';
      ctx.beginPath();
      const cx = topLeftX, cy = topLeftY, sz = fullSize;
      ctx.moveTo(cx + rOuter, cy);
      ctx.lineTo(cx + sz - rOuter, cy);
      ctx.quadraticCurveTo(cx + sz, cy, cx + sz, cy + rOuter);
      ctx.lineTo(cx + sz, cy + sz - rOuter);
      ctx.quadraticCurveTo(cx + sz, cy + sz, cx + sz - rOuter, cy + sz);
      ctx.lineTo(cx + rOuter, cy + sz);
      ctx.quadraticCurveTo(cx, cy + sz, cx, cy + sz - rOuter);
      ctx.lineTo(cx, cy + rOuter);
      ctx.quadraticCurveTo(cx, cy, cx + rOuter, cy);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = 'rgba(0,0,0,0.8)';
      ctx.beginPath();
      ctx.moveTo(cx + rOuter, cy);
      ctx.lineTo(cx + sz - rOuter, cy);
      ctx.quadraticCurveTo(cx + sz, cy, cx + sz, cy + rOuter);
      ctx.lineTo(cx + sz, cy + sz - rOuter);
      ctx.quadraticCurveTo(cx + sz, cy + sz, cx + sz - rOuter, cy + sz);
      ctx.lineTo(cx + rOuter, cy + sz);
      ctx.quadraticCurveTo(cx, cy + sz, cx, cy + sz - rOuter);
      ctx.lineTo(cx, cy + rOuter);
      ctx.quadraticCurveTo(cx, cy, cx + rOuter, cy);

      ctx.moveTo(ix + rInner, iy);
      ctx.lineTo(ix + innerSize - rInner, iy);
      ctx.quadraticCurveTo(ix + innerSize, iy, ix + innerSize, iy + rInner);
      ctx.lineTo(ix + innerSize, iy + innerSize - rInner);
      ctx.quadraticCurveTo(ix + innerSize, iy + innerSize, ix + innerSize - rInner, iy + innerSize);
      ctx.lineTo(ix + rInner, iy + innerSize);
      ctx.quadraticCurveTo(ix, iy + innerSize, ix, iy + innerSize - rInner);
      ctx.lineTo(ix, iy + rInner);
      ctx.quadraticCurveTo(ix, iy, ix + rInner, iy);

      ctx.fill('evenodd');

      ctx.fillStyle = 'rgba(0,0,0,0.8)';
      const centerSize = moduleSize;
      const cTop = topLeftX + moduleSize * 2;
      const cLeft = topLeftY + moduleSize * 2;
      const cR = Math.min(centerSize / 3, rInner);
      ctx.beginPath();
      ctx.moveTo(cTop + cR, cLeft);
      ctx.lineTo(cTop + centerSize - cR, cLeft);
      ctx.quadraticCurveTo(cTop + centerSize, cLeft, cTop + centerSize, cLeft + cR);
      ctx.lineTo(cTop + centerSize, cLeft + centerSize - cR);
      ctx.quadraticCurveTo(cTop + centerSize, cLeft + centerSize, cTop + centerSize - cR, cLeft + centerSize);
      ctx.lineTo(cTop + cR, cLeft + centerSize);
      ctx.quadraticCurveTo(cTop, cLeft + centerSize, cTop, cLeft + centerSize - cR);
      ctx.lineTo(cTop, cLeft + cR);
      ctx.quadraticCurveTo(cTop, cLeft, cTop + cR, cLeft);
      ctx.closePath();
      ctx.fill();

      ctx.save();
      ctx.beginPath();
      ctx.rect(topLeftX, topLeftY, fullSize, fullSize);
      ctx.moveTo(cx + rOuter, cy);
      ctx.lineTo(cx + sz - rOuter, cy);
      ctx.quadraticCurveTo(cx + sz, cy, cx + sz, cy + rOuter);
      ctx.lineTo(cx + sz, cy + sz - rOuter);
      ctx.quadraticCurveTo(cx + sz, cy + sz, cx + sz - rOuter, cy + sz);
      ctx.lineTo(cx + rOuter, cy + sz);
      ctx.quadraticCurveTo(cx, cy + sz, cx, cy + sz - rOuter);
      ctx.lineTo(cx, cy + rOuter);
      ctx.quadraticCurveTo(cx, cy, cx + rOuter, cy);
      ctx.closePath();
      try {
        ctx.clip('evenodd');
        ctx.fillStyle = 'rgba(255,255,255,0.2)';
        const cornerSize = rOuter;
        ctx.fillRect(topLeftX, topLeftY, cornerSize, cornerSize);
        ctx.fillRect(topLeftX + fullSize - cornerSize, topLeftY, cornerSize, cornerSize);
        ctx.fillRect(topLeftX, topLeftY + fullSize - cornerSize, cornerSize, cornerSize);
        ctx.fillRect(topLeftX + fullSize - cornerSize, topLeftY + fullSize - cornerSize, cornerSize, cornerSize);
        ctx.restore();
      } catch (e) {
        const tmp = document.createElement('canvas');
        tmp.width = fullSize;
        tmp.height = fullSize;
        const tctx = tmp.getContext('2d');
        tctx.fillStyle = 'rgba(255,255,255,0.2)';
        const cornerSize = rOuter;
        tctx.fillRect(0, 0, cornerSize, cornerSize);
        tctx.fillRect(fullSize - cornerSize, 0, cornerSize, cornerSize);
        tctx.fillRect(0, fullSize - cornerSize, cornerSize, cornerSize);
        tctx.fillRect(fullSize - cornerSize, fullSize - cornerSize, cornerSize, cornerSize);
        tctx.globalCompositeOperation = 'destination-out';
        tctx.beginPath();
        const ox = 0, oy = 0, osz = fullSize, or = rOuter;
        tctx.moveTo(ox + or, oy);
        tctx.lineTo(ox + osz - or, oy);
        tctx.quadraticCurveTo(ox + osz, oy, ox + osz, oy + or);
        tctx.lineTo(ox + osz, oy + osz - or);
        tctx.quadraticCurveTo(ox + osz, oy + osz, ox + osz - or, oy + osz);
        tctx.lineTo(ox + or, oy + osz);
        tctx.quadraticCurveTo(ox, oy + osz, ox, oy + osz - or);
        tctx.lineTo(ox, oy + or);
        tctx.quadraticCurveTo(ox, oy, ox + or, oy);
        tctx.closePath();
        tctx.fill();
        ctx.drawImage(tmp, topLeftX, topLeftY);
        ctx.restore();
      }
    }
  }

  // Draw finder pattern at a corner with chosen style
  function drawFinderPattern(x, y, moduleSize, style, cornerType) {
    const fullSize = moduleSize * 9;

    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    if (style === 'rounded') {
      const r = moduleSize * 2;
      ctx.beginPath();
      if (typeof scaleFitEl !== 'undefined' && scaleFitEl.value === 'no' && bgImage) {
        const cx = x, cy = y, sz = fullSize;
        ctx.moveTo(cx + r, cy);
        ctx.lineTo(cx + sz - r, cy);
        ctx.quadraticCurveTo(cx + sz, cy, cx + sz, cy + r);
        ctx.lineTo(cx + sz, cy + sz - r);
        ctx.quadraticCurveTo(cx + sz, cy + sz, cx + sz - r, cy + sz);
        ctx.lineTo(cx + r, cy + sz);
        ctx.quadraticCurveTo(cx, cy + sz, cx, cy + sz - r);
        ctx.lineTo(cx, cy + r);
        ctx.quadraticCurveTo(cx, cy, cx + r, cy);
        ctx.closePath();
      } else if (cornerType === 'top-left') {
        ctx.moveTo(x, y);
        ctx.lineTo(x + fullSize, y);
        ctx.lineTo(x + fullSize, y + fullSize - r);
        ctx.quadraticCurveTo(x + fullSize, y + fullSize, x + fullSize - r, y + fullSize);
        ctx.lineTo(x, y + fullSize);
        ctx.closePath();
      } else if (cornerType === 'top-right') {
        ctx.moveTo(x, y);
        ctx.lineTo(x + fullSize, y);
        ctx.lineTo(x + fullSize, y + fullSize);
        ctx.lineTo(x + r, y + fullSize);
        ctx.quadraticCurveTo(x, y + fullSize, x, y + fullSize - r);
        ctx.lineTo(x, y);
        ctx.closePath();
      } else if (cornerType === 'bottom-left') {
        ctx.moveTo(x, y);
        ctx.lineTo(x + fullSize - r, y);
        ctx.quadraticCurveTo(x + fullSize, y, x + fullSize, y + r);
        ctx.lineTo(x + fullSize, y + fullSize);
        ctx.lineTo(x, y + fullSize);
        ctx.closePath();
      }
      ctx.fill();

      ctx.save();
      ctx.beginPath();
      ctx.rect(x, y, fullSize, fullSize);
      const ox = x, oy = y, osz = fullSize, or = r;
      ctx.moveTo(ox + or, oy);
      ctx.lineTo(ox + osz - or, oy);
      ctx.quadraticCurveTo(ox + osz, oy, ox + osz, oy + or);
      ctx.lineTo(ox + osz, oy + osz - or);
      ctx.quadraticCurveTo(ox + osz, oy + osz, ox + osz - or, oy + osz);
      ctx.lineTo(ox + or, oy + osz);
      ctx.quadraticCurveTo(ox, oy + osz, ox, oy + osz - or);
      ctx.lineTo(ox, oy + or);
      ctx.quadraticCurveTo(ox, oy, ox + or, oy);
      ctx.closePath();
      try {
        ctx.clip('evenodd');
        ctx.fillStyle = 'rgba(255,255,255,0.2)';
        if (cornerType === 'top-left') ctx.fillRect(x + fullSize - r, y + fullSize - r, r, r);
        if (cornerType === 'top-right') ctx.fillRect(x, y + fullSize - r, r, r);
        if (cornerType === 'bottom-left') ctx.fillRect(x + fullSize - r, y, r, r);
        ctx.restore();
      } catch (e) {
        const tmp = document.createElement('canvas');
        tmp.width = fullSize;
        tmp.height = fullSize;
        const tctx = tmp.getContext('2d');
        tctx.fillStyle = 'rgba(255,255,255,0.2)';
        if (cornerType === 'top-left') tctx.fillRect(fullSize - r, fullSize - r, r, r);
        if (cornerType === 'top-right') tctx.fillRect(0, fullSize - r, r, r);
        if (cornerType === 'bottom-left') tctx.fillRect(fullSize - r, 0, r, r);
        tctx.globalCompositeOperation = 'destination-out';
        tctx.beginPath();
        const ox2 = 0, oy2 = 0, osz2 = fullSize, or2 = r;
        tctx.moveTo(ox2 + or2, oy2);
        tctx.lineTo(ox2 + osz2 - or2, oy2);
        tctx.quadraticCurveTo(ox2 + osz2, oy2, ox2 + osz2, oy2 + or2);
        tctx.lineTo(ox2 + osz2, oy2 + osz2 - or2);
        tctx.quadraticCurveTo(ox2 + osz2, oy2 + osz2, ox2 + osz2 - or2, oy2 + osz2);
        tctx.lineTo(ox2 + or2, oy2 + osz2);
        tctx.quadraticCurveTo(ox2, oy2 + osz2, ox2, oy2 + osz2 - or2);
        tctx.lineTo(ox2, oy2 + or2);
        tctx.quadraticCurveTo(ox2, oy2, ox2 + or2, oy2);
        tctx.closePath();
        tctx.fill();
        ctx.drawImage(tmp, x, y);
        ctx.restore();
      }
    } else {
      ctx.fillRect(x, y, fullSize, fullSize);
    }

    // Layer definitions for finder pattern rendering
    const layers = [
      { size: 7, color: 'rgba(0,0,0,0.8)' },
      { size: 5, color: 'rgba(255,255,255,0)' },
      { size: 3, color: 'rgba(0,0,0,0.8)' }
    ];

    layers.forEach((layer, idx) => {
      const sz = (layer.size / 9) * fullSize;
      const offset = (fullSize - sz) / 2;
      const cx = x + offset;
      const cy = y + offset;
      const next = layers[idx + 1];
      const hasInner = !!next;
      ctx.fillStyle = layer.color;

      if (style === 'square') {
        ctx.beginPath();
        ctx.rect(cx, cy, sz, sz);
        if (hasInner) {
          const innerSz = (next.size / 9) * fullSize;
          const innerOffset = (sz - innerSz) / 2;
          const ix = cx + innerOffset;
          const iy = cy + innerOffset;
          ctx.rect(ix, iy, innerSz, innerSz);
        }
        ctx.fill('evenodd');
      } else if (style === 'rounded') {
        const r2 = sz / 4;
        ctx.beginPath();
        ctx.moveTo(cx + r2, cy);
        ctx.lineTo(cx + sz - r2, cy);
        ctx.quadraticCurveTo(cx + sz, cy, cx + sz, cy + r2);
        ctx.lineTo(cx + sz, cy + sz - r2);
        ctx.quadraticCurveTo(cx + sz, cy + sz, cx + sz - r2, cy + sz);
        ctx.lineTo(cx + r2, cy + sz);
        ctx.quadraticCurveTo(cx, cy + sz, cx, cy + sz - r2);
        ctx.lineTo(cx, cy + r2);
        ctx.quadraticCurveTo(cx, cy, cx + r2, cy);

        if (hasInner) {
          const innerSz = (next.size / 9) * fullSize;
          const innerOffset = (sz - innerSz) / 2;
          const ix = cx + innerOffset;
          const iy = cy + innerOffset;
          const ir = innerSz / 4;
          ctx.moveTo(ix + ir, iy);
          ctx.lineTo(ix + innerSz - ir, iy);
          ctx.quadraticCurveTo(ix + innerSz, iy, ix + innerSz, iy + ir);
          ctx.lineTo(ix + innerSz, iy + innerSz - ir);
          ctx.quadraticCurveTo(ix + innerSz, iy + innerSz, ix + innerSz - ir, iy + innerSz);
          ctx.lineTo(ix + ir, iy + innerSz);
          ctx.quadraticCurveTo(ix, iy + innerSz, ix, iy + innerSz - ir);
          ctx.lineTo(ix, iy + ir);
          ctx.quadraticCurveTo(ix, iy, ix + ir, iy);
        }

        ctx.fill('evenodd');
      }
    });
  }

  // Main rendering entrypoint that draws the QR onto the canvas
  function generate() {
    const text = textEl.value.trim();
    if (!text) { alert('Enter text'); return; }
    warningEl.style.display = 'none';

    const userScaleToFit = (scaleFitEl && scaleFitEl.value === 'yes');
    const marginOverride = Math.max(1, Math.min(5, parseInt(marginOverrideEl.value) || 1)) + 1;
    const offsetPct = parseInt(offsetEl.value) || 0;

    let effectiveScaleToFit = userScaleToFit;
    if (!bgImage) {
      if (!userScaleToFit) {
        warningEl.textContent = "⚠️ No background image selected — falling back to scale-to-fit (transparent).";
        warningEl.style.display = 'block';
        effectiveScaleToFit = true;
      } else {
        warningEl.textContent = "⚠️ No background image selected — generating on transparent background.";
        warningEl.style.display = 'block';
      }
    } else {
      warningEl.style.display = 'none';
    }

    let ver = Math.max(1, Math.min(MAX_VERSION, parseInt(versionEl.value) || 1));
    const ecc = eccEl.value;
    const outerStyle = styleEl.value;
    const innerStyle = innerStyleEl.value;

    // Create QR object for given version and ECC
    let qr;
    try {
      qr = qrcode(ver, ecc);
      qr.addData(text);
      qr.make();
    } catch (err) {
      warningEl.textContent = "⚠️ Text too long for this version/error correction. Increase version or lower correction level.";
      warningEl.style.display = 'block';
      return;
    }

    const count = qr.getModuleCount();

    // If scaling to fit, compute square canvas sized to modules
    if (effectiveScaleToFit) {
      const totalModules = count + 2 * MARGIN_MODULES;
      const size = totalModules * MODULE_PIXELS;
      canvas.width = size;
      canvas.height = size;

      ctx.clearRect(0, 0, size, size);
      if (bgImage) drawBackgroundCover(bgImage, size);

      const s = MODULE_PIXELS;
      const MM = MARGIN_MODULES;

      const finderZone = (r, c) => (
        (r < 8 && c < 8) ||
        (r < 8 && c >= count - 8) ||
        (r >= count - 8 && c < 8)
      );

      // Find smaller alignment centers to avoid drawing modules there
      const alignmentCenters = findAlignmentCenters(qr);
      function isInAnyAlignmentArea(r, c) {
        for (const [ar, ac] of alignmentCenters) {
          if (Math.abs(ar - r) <= 2 && Math.abs(ac - c) <= 2) return true;
        }
        return false;
      }

      // Draw body modules excluding finder and alignment zones
      for (let r = 0; r < count; r++) {
        for (let c = 0; c < count; c++) {
          if (finderZone(r, c)) continue;
          if (isInAnyAlignmentArea(r, c)) continue;
          const isDark = qr.isDark(r, c);
          const x = (c + MM) * s;
          const y = (r + MM) * s;
          ctx.fillStyle = isDark ? 'rgba(0,0,0,0.2)' : 'rgba(255,255,255,0.2)';
          ctx.fillRect(x, y, s, s);
          drawInnerModule(x, y, s, isDark, innerStyle);
        }
      }

      const finderPositions = [
        [(MM - 1) * s, (MM - 1) * s, 'top-left'],
        [(count - 8 + MM) * s, (MM - 1) * s, 'top-right'],
        [(MM - 1) * s, (count - 8 + MM) * s, 'bottom-left']
      ];

      // Draw the three finder patterns at corners
      finderPositions.forEach(([fx, fy, corner]) => {
        drawFinderPattern(fx, fy, s, outerStyle, corner);
      });

      alignmentCenters.forEach(([ar, ac]) => {
        drawAlignmentMarkAtModule(ar, ac, s, outerStyle, MM);
      });

      ctx.fillStyle = 'rgba(255,255,255,0.2)';
      for (let r = 0; r < count; r++) {
        for (let c = 0; c < count; c++) {
          if (finderZone(r, c)) continue;
          if (r < 1) ctx.fillRect((c + MM) * s, 0, s, s);
          if (r >= count - 1) ctx.fillRect((c + MM) * s, (r + MM + 1) * s, s, s);
          if (c < 1) ctx.fillRect(0, (r + MM) * s, s, s);
          if (c >= count - 1) ctx.fillRect((c + MM + 1) * s, (r + MM) * s, s, s);
        }
      }

      ctx.fillRect((count + MM) * s, (count + MM) * s, s, s);
      // Otherwise position QR over the background image with margins
    } else {
      const imgW = (bgImage && bgImage.width) || 1;
      const imgH = (bgImage && bgImage.height) || 1;

      const MM = marginOverride;
      const qrBodyPx = count * MODULE_PIXELS;
      const marginPx = MM * MODULE_PIXELS;
      const totalPx = qrBodyPx + 2 * marginPx;
      const s = MODULE_PIXELS;

      // Scale background so QR fits with margins
      const scaleFactor = Math.max(totalPx / imgW, totalPx / imgH);
      const drawW = Math.round(imgW * scaleFactor);
      const drawH = Math.round(imgH * scaleFactor);
      canvas.width = drawW;
      canvas.height = drawH;

      ctx.clearRect(0, 0, canvas.width, canvas.height);
      try { ctx.drawImage(bgImage, 0, 0, canvas.width, canvas.height); }
      catch (e) { }

      // Compute start coordinates for QR placement over the image
      let startX = marginPx;
      let startY = marginPx;
      const maxExtraX = Math.max(0, canvas.width - totalPx);
      const maxExtraY = Math.max(0, canvas.height - totalPx);
      if (!offsetEl.disabled) {
        if (bgImage.width > bgImage.height) {
          startX += Math.round(maxExtraX * (offsetPct / 100)) - marginPx;
        } else if (bgImage.height > bgImage.width) {
          startY += Math.round(maxExtraY * (offsetPct / 100)) - marginPx;
        }
      }
      startX = Math.max(0, Math.min(startX, canvas.width - totalPx));
      startY = Math.max(0, Math.min(startY, canvas.height - totalPx));

      const finderZone = (r, c) => (
        (r < 8 && c < 8) ||
        (r < 8 && c >= count - 8) ||
        (r >= count - 8 && c < 8)
      );

      const alignmentCenters = findAlignmentCenters(qr);
      function isInAnyAlignmentArea(r, c) {
        for (const [ar, ac] of alignmentCenters) {
          if (Math.abs(ar - r) <= 2 && Math.abs(ac - c) <= 2) return true;
        }
        return false;
      }

      // Translate context to QR origin then render modules
      ctx.save();
      ctx.translate(startX, startY);

      for (let r = 0; r < count; r++) {
        for (let c = 0; c < count; c++) {
          if (finderZone(r, c)) continue;
          if (isInAnyAlignmentArea(r, c)) continue;
          const isDark = qr.isDark(r, c);
          const x = (c + MM) * s;
          const y = (r + MM) * s;
          ctx.fillStyle = isDark ? 'rgba(0,0,0,0.2)' : 'rgba(255,255,255,0.2)';
          ctx.fillRect(x, y, s, s);
          drawInnerModule(x, y, s, isDark, innerStyle);
        }
      }

      const finderPositions = [
        [(MM - 1) * s, (MM - 1) * s, 'top-left'],
        [(count - 8 + MM) * s, (MM - 1) * s, 'top-right'],
        [(MM - 1) * s, (count - 8 + MM) * s, 'bottom-left']
      ];

      // Draw finder patterns over the translated context
      finderPositions.forEach(([fx, fy, corner]) => {
        drawFinderPattern(fx, fy, s, outerStyle, corner);
      });

      alignmentCenters.forEach(([ar, ac]) => {
        drawAlignmentMarkAtModule(ar, ac, s, outerStyle, MM);
      });

      ctx.restore();
    }
  }

  // Download canvas as PNG when download clicked
  document.getElementById('download').onclick = () => {
    const a = document.createElement('a');
    a.href = canvas.toDataURL('image/png');
    a.download = 'visualqrcode.png';
    a.click();
  };

  // Toggle examples simple handler wiring
  try {
    const toggleBtn = document.getElementById('toggleExamples');
    const examplesEl = document.querySelector('.examples');
    if (toggleBtn && examplesEl) {
      const updateText = (visible) => {
        toggleBtn.textContent = visible ? 'Hide Examples' : 'Show Examples';
      };
      updateText(true);
      toggleBtn.addEventListener('click', () => {
        const isHidden = examplesEl.classList.toggle('hidden');
        examplesEl.style.display = isHidden ? 'none' : '';
        updateText(!isHidden);
      });
    }
  } catch (e) { }

  // Register UI listeners to trigger regenerate
  textEl.addEventListener('input', scheduleGenerate);
  versionEl.addEventListener('change', scheduleGenerate);
  eccEl.addEventListener('change', scheduleGenerate);
  styleEl.addEventListener('change', scheduleGenerate);
  innerStyleEl.addEventListener('change', scheduleGenerate);
  marginOverrideEl.addEventListener('change', scheduleGenerate);
  offsetEl.addEventListener('input', scheduleGenerate);
  scaleFitEl.addEventListener('change', () => { updateOffsetControls(); scheduleGenerate(); });
  scheduleGenerate();
})();