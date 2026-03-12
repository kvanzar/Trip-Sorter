// content.js — injected into drive.google.com

(function () {
  if (window.__tripSorterLoaded) return;
  window.__tripSorterLoaded = true;

  // ─── State ───────────────────────────────────────────────────────────────────
  let faceApiLoaded = false;
  let scanResults = [];
  let clusters = [];
  let activeClusterIds = null;
  let driveObserver = null;
  let isApplyingFilter = false;

  // ─── Load models ─────────────────────────────────────────────────────────────
  async function loadFaceApi() {
    if (faceApiLoaded) return;
    if (typeof faceapi === 'undefined') {
      throw new Error('face-api.js not loaded — check lib/face-api.min.js exists and is listed first in manifest.json content_scripts');
    }
    if (faceapi.nets.ssdMobilenetv1.isLoaded) {
      faceApiLoaded = true;
      return;
    }
    const MODEL_URL = chrome.runtime.getURL('lib/weights');
    try {
      await Promise.all([
        faceapi.nets.ssdMobilenetv1.loadFromUri(MODEL_URL),
        faceapi.nets.faceLandmark68Net.loadFromUri(MODEL_URL),
        faceapi.nets.faceRecognitionNet.loadFromUri(MODEL_URL),
      ]);
    } catch (e) {
      throw new Error('Failed to load model weights: ' + e.message);
    }
    faceApiLoaded = true;
  }

  // ─── Get image items from Drive folder ───────────────────────────────────────
  function getDriveImageItems() {
    const items = [];
    document.querySelectorAll('[data-id]').forEach(el => {
      const fileId = el.dataset.id;
      if (!fileId) return;
      const img = el.querySelector('img[src*="googleusercontent"], img[src*="drive"]');
      const nameEl = el.querySelector('[data-tooltip], .KF4T6b, [aria-label]');
      const name = nameEl?.getAttribute('data-tooltip') || nameEl?.getAttribute('aria-label') || nameEl?.textContent || '';
      if (name.match(/\.(jpg|jpeg|png|heic|webp|gif)$/i) || img) {
        items.push({ fileId, name, thumbEl: img, el });
      }
    });
    if (items.length === 0) {
      document.querySelectorAll('[role="row"][data-id], [role="listitem"][data-id]').forEach(el => {
        const fileId = el.dataset.id;
        if (!fileId) return;
        const img = el.querySelector('img');
        const name = el.querySelector('[data-filename]')?.getAttribute('data-filename') || '';
        if (name.match(/\.(jpg|jpeg|png|heic|webp|gif)$/i) || img) {
          items.push({ fileId, name, thumbEl: img, el });
        }
      });
    }
    return items;
  }

  // ─── Helpers ──────────────────────────────────────────────────────────────────
  function loadImage(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Failed to load: ' + src));
      img.src = src;
    });
  }

  function descriptorDistance(a, b) {
    let sum = 0;
    for (let i = 0; i < a.length; i++) sum += (a[i] - b[i]) ** 2;
    return Math.sqrt(sum);
  }

  function cropFace(img, box) {
    const canvas = document.createElement('canvas');
    const pad = 20;
    const x = Math.max(0, box.x - pad);
    const y = Math.max(0, box.y - pad);
    const w = Math.min(img.width - x, box.width + pad * 2);
    const h = Math.min(img.height - y, box.height + pad * 2);
    canvas.width = 80;
    canvas.height = 80;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, x, y, w, h, 0, 0, 80, 80);
    return canvas.toDataURL('image/jpeg', 0.8);
  }

  function cropAlignedFace(img, landmarks) {
    const canvas = document.createElement('canvas');
    canvas.width = 112;
    canvas.height = 112;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const leftEye = landmarks.getLeftEye();
    const rightEye = landmarks.getRightEye();
    const lx = leftEye.reduce((s, p) => s + p.x, 0) / leftEye.length;
    const ly = leftEye.reduce((s, p) => s + p.y, 0) / leftEye.length;
    const rx = rightEye.reduce((s, p) => s + p.x, 0) / rightEye.length;
    const ry = rightEye.reduce((s, p) => s + p.y, 0) / rightEye.length;
    const angle = Math.atan2(ry - ly, rx - lx);
    const eyeDist = Math.sqrt((rx - lx) ** 2 + (ry - ly) ** 2);
    const scale = 45 / (eyeDist || 1);
    const cx = (lx + rx) / 2;
    const cy = (ly + ry) / 2;
    ctx.save();
    ctx.translate(56, 56);
    ctx.rotate(-angle);
    ctx.scale(scale, scale);
    ctx.drawImage(img, -cx, -cy);
    ctx.restore();
    return canvas.toDataURL('image/jpeg', 0.9);
  }

  function isBlurry(img, box) {
    const BLUR_THRESHOLD = 80;
    const canvas = document.createElement('canvas');
    const pad = 10;
    const x = Math.max(0, box.x - pad);
    const y = Math.max(0, box.y - pad);
    const w = Math.min(img.width - x, box.width + pad * 2);
    const h = Math.min(img.height - y, box.height + pad * 2);
    canvas.width = 64;
    canvas.height = 64;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, x, y, w, h, 0, 0, 64, 64);
    const { data } = ctx.getImageData(0, 0, 64, 64);
    const gray = [];
    for (let i = 0; i < data.length; i += 4) {
      gray.push(0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]);
    }
    let sum = 0, sumSq = 0, count = 0;
    for (let row = 1; row < 63; row++) {
      for (let col = 1; col < 63; col++) {
        const idx = row * 64 + col;
        const lap = gray[idx - 64] + gray[idx + 64] + gray[idx - 1] + gray[idx + 1] - 4 * gray[idx];
        sum += lap;
        sumSq += lap * lap;
        count++;
      }
    }
    const mean = sum / count;
    const variance = (sumSq / count) - (mean * mean);
    return variance < BLUR_THRESHOLD;
  }

  // ─── Main scan ────────────────────────────────────────────────────────────────
  async function scanFolder() {
    scanResults = [];
    clusters = [];

    const send = (type, data) => {
      chrome.runtime.sendMessage({ type, ...data }).catch(() => { });
    };

    try {
      console.log('[TripSorter] Loading face API...');
      send('SCAN_PROGRESS', { percent: 5, processed: 0, total: 0 });
      await loadFaceApi();
      console.log('[TripSorter] Face API loaded');
      send('SCAN_PROGRESS', { percent: 15, processed: 0, total: 0 });
    } catch (e) {
      console.error('[TripSorter] Model load error:', e);
      send('SCAN_ERROR', { error: e.message || 'Could not load face detection model.' });
      return;
    }

    console.log('[TripSorter] Getting drive items...');
    const items = getDriveImageItems();
    console.log('[TripSorter] Found items:', items.length);

    if (items.length === 0) {
      send('SCAN_ERROR', { error: 'No image files found in this folder view.' });
      return;
    }

    const THRESHOLD = 0.5;
    const CONCURRENCY = 4;
    const DETECTOR_OPTIONS = new faceapi.SsdMobilenetv1Options({ minConfidence: 0.5 });

    let processed = 0;
    const allDetections = [];

    // Phase 1: parallel detection
    for (let i = 0; i < items.length; i += CONCURRENCY) {
      const batch = items.slice(i, i + CONCURRENCY);

      const batchResults = await Promise.allSettled(batch.map(async (item) => {
        let src = item.thumbEl?.src;
        if (!src || src.startsWith('data:')) return null;
        src = src.replace(/=s\d+/, '=s600').replace(/=w\d+-h\d+/, '=w600-h600');
        const img = await loadImage(src);
        const raw = await faceapi
          .detectAllFaces(img, DETECTOR_OPTIONS)
          .withFaceLandmarks()
          .withFaceDescriptors();
        if (!raw || !raw.length) return null;
        const detections = raw.map(det => {
          try {
            return {
              descriptor: Array.from(det.descriptor),
              box: det.detection.box,
              landmarks: det.landmarks,
              alignedThumb: cropAlignedFace(img, det.landmarks)
            };
          } catch (e) {
            return {
              descriptor: Array.from(det.descriptor),
              box: det.detection.box,
              landmarks: det.landmarks,
              alignedThumb: cropFace(img, det.detection.box)
            };
          }
        });
        return { item, img, detections };
      }));

      for (const result of batchResults) {
        if (result.status === 'fulfilled' && result.value?.detections?.length) {
          allDetections.push(result.value);
        }
      }

      processed += batch.length;
      const percent = 15 + Math.round((processed / items.length) * 75);
      send('SCAN_PROGRESS', { percent, processed, total: items.length });
    }

    // Phase 2: sharp faces build clusters
    for (const { item, img, detections } of allDetections) {
      const fileClusters = [];
      for (const det of detections) {
        const descriptor = det.descriptor;
        const box = det.box;
        if (isBlurry(img, box)) continue;

        let matchedCluster = null;
        let minDist = Infinity;
        for (const cluster of clusters) {
          for (const stored of cluster.descriptors) {
            const dist = descriptorDistance(descriptor, stored);
            if (dist < minDist) {
              minDist = dist;
              if (dist < THRESHOLD) matchedCluster = cluster;
            }
          }
        }

        if (matchedCluster) {
          if (matchedCluster.descriptors.length < 10) matchedCluster.descriptors.push(descriptor);
          matchedCluster.photoCount++;
          fileClusters.push(matchedCluster.id);
        } else {
          const newCluster = {
            id: clusters.length,
            descriptors: [descriptor],
            thumbnail: det.alignedThumb || cropFace(img, box),
            photoCount: 1,
            name: null
          };
          clusters.push(newCluster);
          fileClusters.push(newCluster.id);
        }
      }
      if (fileClusters.length > 0) {
        scanResults.push({ fileId: item.fileId, name: item.name, el: item.el, clusters: [...new Set(fileClusters)] });
      }
    }

    // Phase 3: blurry faces assigned to nearest cluster
    for (const { item, img, detections } of allDetections) {
      const alreadyAssigned = scanResults.find(r => r.fileId === item.fileId);
      for (const det of detections) {
        const descriptor = det.descriptor;
        const box = det.box;
        if (!isBlurry(img, box)) continue;

        let matchedCluster = null;
        let minDist = Infinity;
        const BLURRY_THRESHOLD = 0.65;
        for (const cluster of clusters) {
          for (const stored of cluster.descriptors) {
            const dist = descriptorDistance(descriptor, stored);
            if (dist < minDist) {
              minDist = dist;
              if (dist < BLURRY_THRESHOLD) matchedCluster = cluster;
            }
          }
        }
        if (!matchedCluster) continue;
        matchedCluster.photoCount++;
        if (alreadyAssigned) {
          if (!alreadyAssigned.clusters.includes(matchedCluster.id)) alreadyAssigned.clusters.push(matchedCluster.id);
        } else {
          scanResults.push({ fileId: item.fileId, name: item.name, el: item.el, clusters: [matchedCluster.id] });
        }
      }
    }

    send('SCAN_PROGRESS', { percent: 98, processed: items.length, total: items.length });

    try {
      localStorage.setItem('ts_clusters_' + location.pathname, JSON.stringify(
        clusters.map(c => ({ id: c.id, thumbnail: c.thumbnail, photoCount: c.photoCount, name: c.name }))
      ));
    } catch (e) { }

    send('SCAN_COMPLETE', {
      clusters: clusters.map(c => ({ id: c.id, thumbnail: c.thumbnail, photoCount: c.photoCount, name: c.name })),
      total: items.length
    });
  }

  // ─── Filter logic ─────────────────────────────────────────────────────────────
  function filterByFace(clusterIds) {
    activeClusterIds = clusterIds;
    const matchingIds = new Set(
      scanResults.filter(r => r.clusters.some(c => clusterIds.includes(c))).map(r => r.fileId)
    );
    applyInPlace(matchingIds);
    showFilterBanner(matchingIds.size);
    startObserver(matchingIds);
  }

  function applyInPlace(matchingIds) {
    if (isApplyingFilter) return;
    isApplyingFilter = true;
    try {
      injectHideStylesheet(matchingIds);
      reorderMatchedToTop(matchingIds);
    } finally {
      setTimeout(() => { isApplyingFilter = false; }, 150);
    }
  }

  function injectHideStylesheet(matchingIds) {
    document.getElementById('ts-hide-style')?.remove();
    if (!matchingIds.size) return;

    const notSelectors = [...matchingIds].map(id => `:not([data-id="${id}"])`).join('');
    const matchSelectors = [...matchingIds].map(id => `[data-id="${id}"]`).join(', ');
    const matchChildSelectors = [...matchingIds].map(id => `[data-id="${id}"] *`).join(', ');

    const style = document.createElement('style');
    style.id = 'ts-hide-style';
    style.textContent = `
      [data-id]${notSelectors} {
        visibility: hidden !important;
        width: 0 !important; height: 0 !important;
        min-width: 0 !important; min-height: 0 !important;
        margin: 0 !important; padding: 0 !important;
        overflow: hidden !important; pointer-events: none !important;
        position: absolute !important;
      }
      ${matchSelectors} {
        visibility: visible !important; pointer-events: all !important;
        position: relative !important;
        width: revert !important; height: revert !important;
        min-width: revert !important; min-height: revert !important;
        margin: revert !important; padding: revert !important;
        overflow: revert !important; z-index: 1 !important;
      }
      ${matchChildSelectors} {
        pointer-events: all !important; visibility: visible !important;
      }
    `;
    document.head.appendChild(style);
  }

  function attachPreviewListeners(matchingIds) {
    matchingIds.forEach(id => {
      const el = document.querySelector(`[data-id="${id}"]`);
      if (!el || el.dataset.tsPreview) return;
      el.dataset.tsPreview = 'true';

      // Use capture:true so we fire BEFORE Drive's own dblclick handler
      el.addEventListener('dblclick', (e) => {
        e.preventDefault();
        e.stopImmediatePropagation(); // stops ALL other dblclick handlers on this element
        e.stopPropagation();

        const img = el.querySelector('img');
        if (!img?.src) return;
        const src = img.src.replace(/=s\d+/, '=s1600').replace(/=w\d+-h\d+/, '=w1600-h1600');
        const name = el.getAttribute('data-tooltip')
          || el.getAttribute('aria-label')
          || el.querySelector('[data-tooltip]')?.getAttribute('data-tooltip')
          || el.querySelector('[aria-label]')?.getAttribute('aria-label')
          || 'Photo';

        showPreviewModal(src, name);
      }, true); // <-- capture phase, fires before Drive's handler
    });
  }

  function showPreviewModal(src, name) {
    document.getElementById('ts-preview')?.remove();

    const overlay = document.createElement('div');
    overlay.id = 'ts-preview';
    overlay.style.cssText = `
      position: fixed; inset: 0; z-index: 999999;
      background: rgba(0,0,0,0.92);
      display: flex; flex-direction: column;
      align-items: center; justify-content: center;
      cursor: zoom-out;
    `;

    const img = document.createElement('img');
    img.src = src;
    img.style.cssText = `
      max-width: 90vw; max-height: 85vh;
      object-fit: contain;
      border-radius: 6px;
      box-shadow: 0 8px 60px rgba(0,0,0,0.8);
      user-select: none;
    `;

    const label = document.createElement('div');
    label.textContent = name;
    label.style.cssText = `
      margin-top: 14px; color: #888; font-family: monospace;
      font-size: 12px; letter-spacing: 0.05em;
    `;

    const closeBtn = document.createElement('button');
    closeBtn.textContent = '✕';
    closeBtn.style.cssText = `
      position: fixed; top: 18px; right: 22px;
      background: none; border: none; color: #888;
      font-size: 22px; cursor: pointer; z-index: 1000000;
      font-family: monospace; line-height: 1;
      transition: color 0.15s;
    `;
    closeBtn.onmouseenter = () => closeBtn.style.color = '#f0c060';
    closeBtn.onmouseleave = () => closeBtn.style.color = '#888';

    const close = () => overlay.remove();
    overlay.addEventListener('click', close);
    img.addEventListener('click', e => e.stopPropagation()); // clicking image itself doesn't close
    closeBtn.addEventListener('click', close);
    document.addEventListener('keydown', function esc(e) {
      if (e.key === 'Escape') { close(); document.removeEventListener('keydown', esc); }
    });

    overlay.appendChild(img);
    overlay.appendChild(label);
    overlay.appendChild(closeBtn);
    document.body.appendChild(overlay);
  }

  function reorderMatchedToTop(matchingIds) {
    const allEls = [...document.querySelectorAll('[data-id]')];
    if (!allEls.length) return;
    const parentMap = new Map();
    allEls.forEach(el => {
      const p = el.parentElement;
      if (!p) return;
      if (!parentMap.has(p)) parentMap.set(p, []);
      parentMap.get(p).push(el);
    });
    parentMap.forEach((children, parent) => {
      const matched = children.filter(el => matchingIds.has(el.dataset.id));
      matched.reverse().forEach(el => {
        if (el !== parent.firstChild) parent.insertBefore(el, parent.firstChild);
      });
    });
  }

  function applyInPlace(matchingIds) {
    if (isApplyingFilter) return;
    isApplyingFilter = true;
    try {
      injectHideStylesheet(matchingIds);
      reorderMatchedToTop(matchingIds);
      attachPreviewListeners(matchingIds); // ← add this line
    } finally {
      setTimeout(() => { isApplyingFilter = false; }, 150);
    }
  }

  function startObserver(matchingIds) {
    stopObserver();
    const target = document.querySelector('main') || document.body;
    let debounce = null;
    driveObserver = new MutationObserver((mutations) => {
      if (isApplyingFilter) return;
      const hasNewItems = mutations.some(m =>
        [...m.addedNodes].some(n => n.nodeType === 1 && (n.dataset?.id || n.querySelector?.('[data-id]')))
      );
      if (!hasNewItems) return;
      clearTimeout(debounce);
      debounce = setTimeout(() => reorderMatchedToTop(matchingIds), 100);
    });
    driveObserver.observe(target, { childList: true, subtree: true });
  }

  function stopObserver() {
    driveObserver?.disconnect();
    driveObserver = null;
  }

  function clearFilter() {
    activeClusterIds = null;
    stopObserver();
    document.getElementById('ts-hide-style')?.remove();
    document.getElementById('ts-preview')?.remove();
    document.querySelectorAll('[data-ts-preview]').forEach(el => delete el.dataset.tsPreview);
    removeFilterBanner();
  }

  function showFilterBanner(count) {
    removeFilterBanner();
    const banner = document.createElement('div');
    banner.id = 'ts-banner';
    banner.style.cssText = `
      position: fixed; top: 12px; left: 50%; transform: translateX(-50%);
      background: #0e0e10; border: 1px solid rgba(240,192,96,0.4);
      color: #f0c060; font-family: monospace; font-size: 12px;
      padding: 8px 18px; border-radius: 20px; z-index: 99999;
      display: flex; align-items: center; gap: 12px;
      box-shadow: 0 4px 24px rgba(0,0,0,0.5); white-space: nowrap;
    `;
    banner.innerHTML = `
      <span>⬡ ${count} photo${count !== 1 ? 's' : ''} matched</span>
      <button id="ts-clear-btn" style="background:none;border:none;color:#888;cursor:pointer;font-size:13px;padding:0;font-family:monospace">✕ clear</button>
    `;
    document.body.appendChild(banner);
    document.getElementById('ts-clear-btn')?.addEventListener('click', clearFilter);
  }

  function removeFilterBanner() {
    document.getElementById('ts-banner')?.remove();
  }

  // ─── Message listener ─────────────────────────────────────────────────────────
  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (msg.type === 'START_SCAN') {
      scanFolder();
      sendResponse({ status: 'started' });
      return true;
    }
    if (msg.type === 'FILTER_BY_FACE') {
      filterByFace(msg.clusterIds);
      sendResponse({ status: 'ok' });
      return true;
    }
    if (msg.type === 'CLEAR_FILTER') {
      clearFilter();
      sendResponse({ status: 'ok' });
      return true;
    }
  });

})();