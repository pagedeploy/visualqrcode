(function () {
  // Helper function to shorten document.getElementById calls
  const $ = id => document.getElementById(id);
  
  // Initialize DOM references
  const textEl = $('text'), bgfile = $('bgfile'), versionEl = $('version'), eccEl = $('ecc');
  const styleEl = $('style'), innerStyleEl = $('innerStyle'), scaleFitEl = $('scaleFit');
  const marginOverrideEl = $('marginOverride'), offsetEl = $('offset'), warningEl = $('warning');
  const solidEl = $('solid'), centerFile = $('centerfile'), centerSizeEl = $('centerSize');
  const eyeBallEl = $('eyeBall'), fgModeEl = $('fgMode'), gradTypeEl = $('gradType');
  const fgColorEl = $('fgColor'), fgColor2El = $('fgColor2'), bgColorEl = $('bgColor');
  const customEyeEl = $('customEye'), eyeFrameColorEl = $('eyeFrameColor'), eyeBallColorEl = $('eyeBallColor');
  const canvas = $('canvas'), ctx = canvas.getContext('2d');
  const offsetRow = document.querySelector('.offsetRow');

  // Holds the user-uploaded background and center images
  let bgImage = null, centerImage = null;

  // Turning transparency off drops every alpha to full and ignores the background image
  const isSolid = () => solidEl?.value === 'no';
  const activeBg = () => (isSolid() ? null : bgImage);

  // Split a hex color into its three channels
  function hexRgb(hex) {
    let h = (hex || '#000000').replace('#', '');
    if (h.length === 3) h = h.split('').map(ch => ch + ch).join('');
    const n = parseInt(h, 16) || 0;
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  // Expand a hex color into an rgba string at the requested alpha
  const hexRgba = (hex, a) => `rgba(${hexRgb(hex).join(',')},${a})`;

  // WCAG relative luminance, used to catch color pairs a scanner cannot separate
  function luminance(hex) {
    const [r, g, b] = hexRgb(hex).map(v => {
      const c = v / 255;
      return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }

  function contrastRatio(a, b) {
    const la = luminance(a), lb = luminance(b);
    return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
  }

  // Gradients span the whole code, so they are rebuilt and cached per render
  let gradSpan = 0;
  const gradCache = new Map();

  function gradientAt(a) {
    if (!gradCache.has(a)) {
      const g = gradTypeEl.value === 'radial'
        ? ctx.createRadialGradient(gradSpan / 2, gradSpan / 2, 0, gradSpan / 2, gradSpan / 2, gradSpan / 2)
        : ctx.createLinearGradient(0, gradSpan, 0, 0);
      g.addColorStop(0, hexRgba(fgColorEl.value, a));
      g.addColorStop(1, hexRgba(fgColor2El.value, a));
      gradCache.set(a, g);
    }
    return gradCache.get(a);
  }

  // Resolve the fill for a module, where role 'frame' or 'ball' lets the custom alignment colors take over
  function col(dark, alpha, role) {
    const a = alpha <= 0 ? 0 : (isSolid() ? 1 : alpha);
    if (!dark) return hexRgba(bgColorEl.value, a);
    if (role && customEyeEl.value === 'yes') return hexRgba((role === 'ball' ? eyeBallColorEl : eyeFrameColorEl).value, a);
    if (fgModeEl.value === 'gradient') return gradientAt(a);
    return hexRgba(fgColorEl.value, a);
  }

  const MODULE_PIXELS = 16, MARGIN_MODULES = 1, MAX_VERSION = 10;

  // Populate the version dropdown (1 through 10)
  versionEl.innerHTML = Array.from({ length: MAX_VERSION }, (_, i) => `<option value="${i + 1}">${i + 1}</option>`).join('');
  versionEl.value = "3";

  // Automatically fill out form fields if they are passed in the URL
  const params = new URLSearchParams(window.location.search);
  const PARAM_IDS = ['text', 'version', 'ecc', 'style', 'eyeBall', 'innerStyle', 'scaleFit', 'marginOverride', 'offset',
    'solid', 'centerSize', 'fgMode', 'gradType', 'fgColor', 'fgColor2', 'bgColor', 'customEye', 'eyeFrameColor', 'eyeBallColor'];
  PARAM_IDS.forEach(id => {
    if (params.has(id) && $(id)) $(id).value = params.get(id);
  });

  // Offset control initial state
  const offsetLabel = $('offsetLabel'), marginContainer = $('marginContainer');
  const bgContainer = $('bgContainer'), centerSizeContainer = $('centerSizeContainer');
  if (offsetRow) offsetRow.style.display = 'none';
  offsetEl.disabled = true;
  if (marginContainer) marginContainer.style.display = 'none';

  // Toggle visibility of the offset and margin controls based on image dimensions and "Scale to Fit" setting
  function updateOffsetControls() {
    // Solid mode has no background image so there is nothing to position against
    if (bgContainer) bgContainer.style.display = isSolid() ? 'none' : '';
    if (centerSizeContainer) centerSizeContainer.style.display = centerImage ? '' : 'none';
    $('clearBg').style.display = bgImage ? '' : 'none';
    $('clearCenter').style.display = centerImage ? '' : 'none';

    // Gradient and alignment color inputs only matter when their mode is turned on
    const gradient = fgModeEl.value === 'gradient', eyes = customEyeEl.value === 'yes';
    $('gradTypeContainer').style.display = gradient ? '' : 'none';
    $('fgColor2Container').style.display = gradient ? '' : 'none';
    $('fgColorLabel').textContent = gradient ? 'Gradient Start Color:' : 'Foreground Color:';
    $('eyeFrameColorContainer').style.display = eyes ? '' : 'none';
    $('eyeBallColorContainer').style.display = eyes ? '' : 'none';

    const scaleToFitSelected = (scaleFitEl && scaleFitEl.value === 'yes') || isSolid();
    if (scaleToFitSelected) {
      if (offsetRow) offsetRow.style.display = 'none';
      offsetEl.disabled = true;
      if (marginContainer) marginContainer.style.display = 'none';
      return;
    } else {
      if (marginContainer) marginContainer.style.display = '';
    }
    
    // Disable offset if no background image is loaded
    const bg = activeBg();
    if (!bg?.width || !bg?.height) {
      if (offsetRow) offsetRow.style.display = 'none';
      offsetEl.disabled = true;
      return;
    }

    // Determine which axis can be offset based on the dominant image dimension
    offsetLabel.textContent = bg.width > bg.height ? 'Offset X (%)' : 'Offset Y (%)';
    if (offsetRow) offsetRow.style.display = '';
    offsetEl.disabled = bg.width === bg.height;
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
  
  // A center image covers data modules so only the stronger correction levels stay valid
  let eccBeforeCenter = eccEl.value, eccLocked = false;
  function syncEccLock() {
    const opts = [...eccEl.options];
    if (!centerImage) {
      opts.forEach(o => o.disabled = false);
      if (eccLocked) { eccEl.value = eccBeforeCenter; eccLocked = false; }
      return;
    }
    if (!eccLocked) { eccBeforeCenter = eccEl.value; eccLocked = true; }

    // Anything larger than 20% eats too many modules for Q to recover
    const allowed = (parseInt(centerSizeEl.value) || 20) <= 20 ? ['Q', 'H'] : ['H'];
    opts.forEach(o => o.disabled = !allowed.includes(o.value));
    if (!allowed.includes(eccEl.value)) eccEl.value = allowed[0];
  }

  // Load chosen center image into memory when uploaded
  centerFile.addEventListener('change', e => {
    const f = e.target.files[0];
    if (!f) { centerImage = null; syncEccLock(); updateOffsetControls(); scheduleGenerate(); return; }
    const url = URL.createObjectURL(f), img = new Image();
    img.onload = () => { centerImage = img; URL.revokeObjectURL(url); syncEccLock(); updateOffsetControls(); scheduleGenerate(); };
    img.src = url;
  });

  // Drop an upload and fall back to whatever the generator does without it
  $('clearBg').addEventListener('click', () => {
    bgfile.value = ''; bgImage = null; updateOffsetControls(); scheduleGenerate();
  });

  $('clearCenter').addEventListener('click', () => {
    centerFile.value = ''; centerImage = null; syncEccLock(); updateOffsetControls(); scheduleGenerate();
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

  // Trace a rectangle with independent corner radii, ordered top-left, top-right, bottom-right, bottom-left
  function roundRectWH(x, y, w, h, [tl, tr, br, bl]) {
    ctx.moveTo(x + tl, y);
    ctx.lineTo(x + w - tr, y); if (tr) ctx.quadraticCurveTo(x + w, y, x + w, y + tr);
    ctx.lineTo(x + w, y + h - br); if (br) ctx.quadraticCurveTo(x + w, y + h, x + w - br, y + h);
    ctx.lineTo(x + bl, y + h); if (bl) ctx.quadraticCurveTo(x, y + h, x, y + h - bl);
    ctx.lineTo(x, y + tl); if (tl) ctx.quadraticCurveTo(x, y, x + tl, y);
    ctx.closePath();
  }

  const cornerRect = (c, x, y, sz, radii) => roundRectWH(x, y, sz, sz, radii);

  // Helper function to drastically reduce redundant path drawing for rounded rectangles
  const makeRoundRect = (c, x, y, sz, r) => roundRectWH(x, y, sz, sz, [r, r, r, r]);

  const diamondPath = (x, y, sz) => {
    const h = sz / 2;
    ctx.moveTo(x + h, y); ctx.lineTo(x + sz, y + h);
    ctx.lineTo(x + h, y + sz); ctx.lineTo(x, y + h); ctx.closePath();
  };

  // Trace one nested ring of an eye, sized relative to the box so the rings stay proportional
  function ringPath(shape, x, y, sz, cornerType) {
    if (shape === 'circle') { ctx.arc(x + sz / 2, y + sz / 2, sz / 2, 0, Math.PI * 2); ctx.closePath(); return; }
    if (shape === 'diamond') return diamondPath(x, y, sz);
    if (shape === 'rounded') return makeRoundRect(ctx, x, y, sz, sz / 4);
    // Leaves keep their sharp corners on the diagonal that points out of the code
    if (shape === 'leaf') {
      const r = sz / 2.2;
      return cornerRect(ctx, x, y, sz, cornerType === 'top-left' ? [0, r, 0, r] : [r, 0, r, 0]);
    }
    ctx.rect(x, y, sz, sz);
  }

  // The backdrop behind an eye, where the classic rounded style only softens the inward facing corner
  function padPath(shape, x, y, sz, cornerType) {
    if (shape !== 'rounded') return ringPath(shape, x, y, sz, cornerType);
    const r = sz * 2 / 9;
    if (scaleFitEl?.value === 'no' && activeBg()) return cornerRect(ctx, x, y, sz, [r, r, r, r]);
    const byCorner = { 'top-left': [0, 0, r, 0], 'top-right': [0, 0, 0, r], 'bottom-left': [0, r, 0, 0] };
    return cornerRect(ctx, x, y, sz, byCorner[cornerType] || [r, r, r, r]);
  }

  // Chamfer the reflex corner where two perpendicular arms of the other colour meet, so bends read as facets
  function filletCorner(x, y, sz, dr, dc, rad) {
    const px = dc > 0 ? x + sz : x, py = dr > 0 ? y + sz : y;
    ctx.beginPath();
    ctx.moveTo(px - dc * rad, py); ctx.lineTo(px, py); ctx.lineTo(px, py - dr * rad);
    ctx.closePath(); ctx.fill();
  }

  // Hash a cell into a stable 0..1 value so scattered styles do not reshuffle on every render
  function noise(r, c, salt) {
    const n = Math.sin((r + 1) * 127.1 + (c + 1) * 311.7 + salt * 74.7) * 43758.5453;
    return n - Math.floor(n);
  }

  // Trace a full cell whose corners are cut only where it does not meet a matching neighbour
  function joinedCell(x, y, sz, cuts, bevel) {
    const [tl, tr, br, bl] = cuts.map(v => (v ? sz / 2 : 0));
    if (!bevel) return roundRectWH(x, y, sz, sz, [tl, tr, br, bl]);
    ctx.moveTo(x + tl, y);
    ctx.lineTo(x + sz - tr, y); if (tr) ctx.lineTo(x + sz, y + tr);
    ctx.lineTo(x + sz, y + sz - br); if (br) ctx.lineTo(x + sz - br, y + sz);
    ctx.lineTo(x + bl, y + sz); if (bl) ctx.lineTo(x, y + sz - bl);
    ctx.lineTo(x, y + tl); if (tl) ctx.lineTo(x + tl, y);
    ctx.closePath();
  }

  // Draw an individual inner module shape, where cellAt() gives a neighbour's darkness or null if undrawn
  function drawInnerModule(x, y, size, isDark, innerStyle, r, c, cellAt) {
    const innerSize = 8, offset = (size - innerSize) / 2, cx = x + offset, cy = y + offset;
    const mid = innerSize / 2;
    const same = (rr, cc) => cellAt(rr, cc) === isDark, other = (rr, cc) => cellAt(rr, cc) === !isDark;
    ctx.fillStyle = col(isDark, 0.7);

    // The joining styles fill the whole cell and only break where they meet a different neighbour
    if (innerStyle === 'connected' || innerStyle === 'pointed' || innerStyle === 'smooth') {
      const up = same(r - 1, c), down = same(r + 1, c), left = same(r, c - 1), right = same(r, c + 1);
      ctx.beginPath();
      joinedCell(x, y, size, [!up && !left, !up && !right, !down && !right, !down && !left], innerStyle === 'pointed');
      ctx.fill();
      if (innerStyle !== 'smooth') return;

      // Hand cut corners back to the other colour, diagonal included or a checkerboard pinches into a star
      ctx.fillStyle = col(!isDark, 0.7);
      [[-1, -1], [-1, 1], [1, 1], [1, -1]].forEach(([dr, dc]) => {
        if (other(r + dr, c) && other(r, c + dc) && other(r + dr, c + dc)) filletCorner(x, y, size, dr, dc, size / 2);
      });
      return;
    }

    // Bars only reach the cell edge where they meet a neighbour, so a lone module stays a circle
    if (innerStyle === 'bars-h' || innerStyle === 'bars-v') {
      const thick = size * 0.75, gap = (size - thick) / 2, cap = thick / 2;
      const before = same(...(innerStyle === 'bars-h' ? [r, c - 1] : [r - 1, c]));
      const after = same(...(innerStyle === 'bars-h' ? [r, c + 1] : [r + 1, c]));
      const head = before ? 0 : gap, len = size - head - (after ? 0 : gap);
      const a = before ? 0 : cap, b = after ? 0 : cap;

      ctx.beginPath();
      if (innerStyle === 'bars-h') roundRectWH(x + head, y + gap, len, thick, [a, b, b, a]);
      else roundRectWH(x + gap, y + head, thick, len, [a, a, b, b]);
      ctx.fill();
      return;
    }

    // Scattered cubes are nudged and tilted off the grid by an amount fixed to their position
    if (innerStyle === 'offset-cube') {
      const box = size * 0.72, slack = (size - box) / 2, half = box / 2;
      const px = x + size / 2 + (noise(r, c, 1) - 0.5) * slack * 2;
      const py = y + size / 2 + (noise(r, c, 2) - 0.5) * slack * 2;
      const ang = (noise(r, c, 3) - 0.5) * 0.35, cosA = Math.cos(ang), sinA = Math.sin(ang);

      // Corners are rotated by hand rather than with a transform so gradients stay in page space
      ctx.beginPath();
      [[-half, -half], [half, -half], [half, half], [-half, half]].forEach(([ox, oy], i) => {
        const ax = px + ox * cosA - oy * sinA, ay = py + ox * sinA + oy * cosA;
        if (i) ctx.lineTo(ax, ay); else ctx.moveTo(ax, ay);
      });
      ctx.closePath(); ctx.fill();
      return;
    }

    if (innerStyle === 'square') { ctx.fillRect(cx, cy, innerSize, innerSize); return; }

    ctx.beginPath();
    if (innerStyle === 'rounded') makeRoundRect(ctx, cx, cy, innerSize, innerSize / 3);
    else if (innerStyle === 'circle') ctx.arc(cx + mid, cy + mid, mid, 0, Math.PI * 2);
    else if (innerStyle === 'diamond') diamondPath(cx, cy, innerSize);
    else if (innerStyle === 'star') {
      const oR = mid, iR = oR * 0.6, cxC = cx + oR, cyC = cy + oR;
      for (let i = 0; i < 8; i++) {
        const a = (Math.PI * 2) * (i / 8) - Math.PI / 2, r = (i % 2 === 0) ? oR : iR;
        const px = cxC + Math.cos(a) * r, py = cyC + Math.sin(a) * r;
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.closePath();
    }
    ctx.fill();
  }

  // Draw the three large position squares in the corners of the QR code
  function drawFinderPattern(x, y, moduleSize, frameShape, ballShape, cornerType) {
    const fullSize = moduleSize * 9;
    const inset = n => (9 - n) / 2 * moduleSize;

    // Lay down the quiet backdrop in the frame shape
    ctx.fillStyle = col(false, 0.8);
    ctx.beginPath(); padPath(frameShape, x, y, fullSize, cornerType); ctx.fill();

    // Soften whatever the shape leaves uncovered inside its bounding box
    if (frameShape !== 'square') {
      ctx.save(); ctx.beginPath(); ctx.rect(x, y, fullSize, fullSize); padPath(frameShape, x, y, fullSize, cornerType);
      try { ctx.clip('evenodd'); ctx.fillStyle = col(false, 0.2); ctx.fillRect(x, y, fullSize, fullSize); }
      catch (e) {
        // Fallback for browsers missing evenodd clip support
      }
      ctx.restore();
    }

    // The frame is the 7 module outline with the 5 module hole punched out of it
    const o7 = inset(7), o5 = inset(5), o3 = inset(3);
    ctx.fillStyle = col(true, 0.8, 'frame'); ctx.beginPath();
    ringPath(frameShape, x + o7, y + o7, moduleSize * 7, cornerType);
    ringPath(frameShape, x + o5, y + o5, moduleSize * 5, cornerType);
    ctx.fill('evenodd');

    // The ball sits in the middle and carries its own shape
    ctx.fillStyle = col(true, 0.8, 'ball'); ctx.beginPath();
    ringPath(ballShape, x + o3, y + o3, moduleSize * 3, cornerType);
    ctx.fill();
  }

  // Main rendering engine that plots the modules and background
  function generate() {
    const text = textEl.value.trim();
    if (!text) return alert('Enter text');
    
    // Check fallback logic if Scale to Fit is needed without an image
    const solid = isSolid(), bg = activeBg(), warnings = [];
    let effectiveScaleToFit = scaleFitEl?.value === 'yes';
    warningEl.style.display = 'none';
    if (solid) {
      effectiveScaleToFit = true;
    } else if (!bg) {
      warnings.push(`⚠️ No background image selected — ${effectiveScaleToFit ? "generating on transparent background." : "falling back to scale-to-fit (transparent)."}`);
      effectiveScaleToFit = true;
    }

    // Every foreground color has to stay readable against the background, reported as one line
    const fgColors = [['foreground', fgColorEl.value]];
    if (fgModeEl.value === 'gradient') fgColors.push(['gradient end', fgColor2El.value]);
    if (customEyeEl.value === 'yes') {
      fgColors.push(['alignment frame', eyeFrameColorEl.value], ['alignment shape', eyeBallColorEl.value]);
    }

    const tooClose = fgColors.filter(([, hex]) => contrastRatio(hex, bgColorEl.value) < 3).map(([name]) => name);
    if (tooClose.length === 1) {
      warnings.push(`⚠️ The ${tooClose[0]} color is too close to the background — the code may not scan.`);
    } else if (tooClose.length === 2) {
      warnings.push(`⚠️ The ${tooClose.join(' and ')} colors are too close — may not scan.`);
    } else if (tooClose.length) {
      warnings.push(`⚠️ Low contrast on ${tooClose.join(', ')} — may not scan.`);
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

    warningEl.innerHTML = warnings.join('<br>');
    warningEl.style.display = warnings.length ? 'block' : 'none';

    // Setup coordinates and margins
    const count = qr.getModuleCount(), s = MODULE_PIXELS;
    const MM = effectiveScaleToFit ? MARGIN_MODULES : Math.max(1, Math.min(5, parseInt(marginOverrideEl.value) || 1)) + 1;
    const totalPx = (count * s) + (2 * MM * s);
    let startX = 0, startY = 0;

    // Gradients are keyed to this render's dimensions so the cache cannot go stale
    gradSpan = totalPx;
    gradCache.clear();

    // Handle "Scale to Fit" vs manual margins and offsets
    if (effectiveScaleToFit) {
      canvas.width = canvas.height = totalPx;
      ctx.clearRect(0, 0, totalPx, totalPx);
      if (bg) drawBackgroundCover(bg, totalPx);
    } else {
      const imgW = bg?.width || 1, imgH = bg?.height || 1, scale = Math.max(totalPx / imgW, totalPx / imgH);
      canvas.width = Math.round(imgW * scale); canvas.height = Math.round(imgH * scale);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      try { ctx.drawImage(bg, 0, 0, canvas.width, canvas.height); } catch (e) { }

      // Nudge the QR position based on the offset slider
      startX = startY = MM * s;
      if (!offsetEl.disabled) {
        if (imgW > imgH) startX += Math.round(Math.max(0, canvas.width - totalPx) * ((parseInt(offsetEl.value) || 0) / 100)) - (MM * s);
        else if (imgH > imgW) startY += Math.round(Math.max(0, canvas.height - totalPx) * ((parseInt(offsetEl.value) || 0) / 100)) - (MM * s);
      }
      startX = Math.max(0, Math.min(startX, canvas.width - totalPx));
      startY = Math.max(0, Math.min(startY, canvas.height - totalPx));
    }

    // Lay down an opaque backdrop so nothing behind the code shows through
    if (solid) { ctx.fillStyle = col(false, 1); ctx.fillRect(0, 0, canvas.width, canvas.height); }

    // Set origin point so rendering logic applies to both scale modes equally
    ctx.save(); ctx.translate(startX, startY);

    const isFinder = (r, c) => (r < 8 && c < 8) || (r < 8 && c >= count - 8) || (r >= count - 8 && c < 8);

    // Modules under the center image are skipped outright rather than painted over
    const reserve = centerReserve(count);
    const isReserved = (r, c) => reserve && r >= reserve.from && r <= reserve.to && c >= reserve.from && c <= reserve.to;

    // The joining styles need to know a neighbour's colour, and whether it is drawn at all
    const cellAt = (r, c) => (r >= 0 && c >= 0 && r < count && c < count && !isFinder(r, c) && !isReserved(r, c))
      ? qr.isDark(r, c) : null;

    // Loop through the matrix and draw standard modules
    for (let r = 0; r < count; r++) {
      for (let c = 0; c < count; c++) {
        if (isFinder(r, c) || isReserved(r, c)) continue;
        const isDark = qr.isDark(r, c), x = (c + MM) * s, y = (r + MM) * s;
        // Solid mode skips the faint cell wash so the module shape stays readable
        if (!solid) { ctx.fillStyle = col(isDark, 0.2); ctx.fillRect(x, y, s, s); }
        drawInnerModule(x, y, s, isDark, innerStyleEl.value, r, c, cellAt);
      }
    }

    // Draw the three finder patterns in the corners
    [[(MM - 1) * s, (MM - 1) * s, 'top-left'], [(count - 8 + MM) * s, (MM - 1) * s, 'top-right'], [(MM - 1) * s, (count - 8 + MM) * s, 'bottom-left']]
      .forEach(([fx, fy, corner]) => drawFinderPattern(fx, fy, s, styleEl.value, eyeBallEl.value, corner));

    // Fill in transparent buffer zones to make it visually cohesive
    if (effectiveScaleToFit && !solid) {
      ctx.fillStyle = col(false, 0.2);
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

    drawCenterImage(reserve, s, MM);
    ctx.restore();
  }

  // Whole modules claimed by the center image, plus the one module quiet ring around it
  function centerReserve(count) {
    if (!centerImage?.width) return null;
    const pct = Math.max(5, Math.min(40, parseInt(centerSizeEl.value) || 20)) / 100;

    // Match the grid parity so the block lands on exact module boundaries when centered
    let n = Math.max(1, Math.round(count * pct));
    if ((count - n) % 2 !== 0) n++;
    const start = (count - n) / 2;
    return { start, n, from: start - 1, to: start + n };
  }

  // Overlay the center image on the modules the code left empty for it
  function drawCenterImage(reserve, s, MM) {
    if (!reserve) return;
    const x = (reserve.start + MM) * s, box = reserve.n * s;
    const padX = x - s, padSize = box + s * 2;

    // Lay the backdrop down in the same shape family as the finder patterns
    ctx.fillStyle = col(false, 0.9);
    if (styleEl.value === 'square') ctx.fillRect(padX, padX, padSize, padSize);
    else { ctx.beginPath(); makeRoundRect(ctx, padX, padX, padSize, s); ctx.fill(); }

    // Fit the image inside the block without distorting it
    const scale = Math.min(box / centerImage.width, box / centerImage.height);
    const w = centerImage.width * scale, h = centerImage.height * scale;
    try { ctx.drawImage(centerImage, x + (box - w) / 2, x + (box - h) / 2, w, h); } catch (e) { }
  }

  // Handle PNG download button functionality
  $('download').onclick = () => {
    const a = document.createElement('a'); a.href = canvas.toDataURL('image/png'); a.download = 'visualqrcode.png'; a.click();
  };

  // Handle "Copy Link" button functionality
  $('copyLink').onclick = async (e) => {
    const p = new URLSearchParams();
    PARAM_IDS.forEach(id => { if ($(id)) p.set(id, $(id).value); });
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
    [textEl, versionEl, eccEl, styleEl, eyeBallEl, innerStyleEl, marginOverrideEl, offsetEl, centerSizeEl,
      gradTypeEl, fgColorEl, fgColor2El, bgColorEl, eyeFrameColorEl, eyeBallColorEl].forEach(el => el.addEventListener(evt, scheduleGenerate));
  });

  scaleFitEl.addEventListener('change', () => { updateOffsetControls(); scheduleGenerate(); });
  solidEl.addEventListener('change', () => { updateOffsetControls(); scheduleGenerate(); });
  fgModeEl.addEventListener('change', () => { updateOffsetControls(); scheduleGenerate(); });
  customEyeEl.addEventListener('change', () => { updateOffsetControls(); scheduleGenerate(); });
  centerSizeEl.addEventListener('change', syncEccLock);
  
  // Render the initial state
  scheduleGenerate();
})();