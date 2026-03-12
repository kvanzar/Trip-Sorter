// popup.js — orchestrates the face cluster UI

const statusDot = document.getElementById('statusDot');
const statusText = document.getElementById('statusText');
const mainContent = document.getElementById('mainContent');
const notDriveMsg = document.getElementById('notDriveMsg');

let activeFaceId = null;
let currentTab = null;

async function getActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
}

function setStatus(text, state = '') {
  statusText.textContent = text;
  statusDot.className = 'status-dot' + (state ? ' ' + state : '');
}

let selectedFaces = new Set();

function renderFaces(clusters) {
  mainContent.innerHTML = '';

  if (!clusters || clusters.length === 0) {
    mainContent.innerHTML = `<div class="empty">No faces found.<br>Make sure the folder contains photos and try scanning again.</div>`;
    return;
  }

  const filterBar = document.createElement('div');
  filterBar.className = 'filter-active-bar';
  filterBar.id = 'filterBar';
  filterBar.innerHTML = `<span id="filterLabel">No filter active</span><button class="clear-filter" id="clearBtn">✕ clear</button>`;
  mainContent.appendChild(filterBar);

  const section = document.createElement('div');
  section.className = 'faces-section';
  section.innerHTML = `<div class="section-label">Tap to select · multiple allowed</div>`;

  const grid = document.createElement('div');
  grid.className = 'faces-grid';

  clusters.forEach((cluster, i) => {
    const card = document.createElement('div');
    card.className = 'face-card';
    card.dataset.id = cluster.id;

    const ring = document.createElement('div');
    ring.className = 'face-ring';

    const img = document.createElement('img');
    img.src = cluster.thumbnail;
    img.alt = `Person ${i + 1}`;
    ring.appendChild(img);

    const check = document.createElement('div');
    check.className = 'face-check';
    check.textContent = '✓';
    ring.appendChild(check);

    const count = document.createElement('div');
    count.className = 'face-count';
    count.textContent = `${cluster.photoCount} photos`;

    card.appendChild(ring);
    card.appendChild(count);
    card.addEventListener('click', () => toggleFace(cluster, card));
    grid.appendChild(card);
  });

  section.appendChild(grid);
  mainContent.appendChild(section);

  // Apply button
  const applyBtn = document.createElement('button');
  applyBtn.className = 'scan-btn apply-btn';
  applyBtn.id = 'applyBtn';
  applyBtn.textContent = 'Show selected photos';
  applyBtn.style.cssText = 'margin:0 18px 8px;width:calc(100% - 36px);background:var(--accent);color:#0e0e10;border-color:var(--accent);font-weight:500;opacity:0.4;cursor:not-allowed';
  applyBtn.disabled = true;
  applyBtn.addEventListener('click', applyFilter);
  mainContent.appendChild(applyBtn);

  const divider = document.createElement('div');
  divider.className = 'divider';
  mainContent.appendChild(divider);

  const scanBtn = document.createElement('button');
  scanBtn.className = 'scan-btn';
  scanBtn.textContent = '↺ Re-scan folder';
  scanBtn.addEventListener('click', startScan);
  mainContent.appendChild(scanBtn);

  document.getElementById('clearBtn').addEventListener('click', clearFilter);
}

function toggleFace(cluster, cardEl) {
  if (selectedFaces.has(cluster.id)) {
    selectedFaces.delete(cluster.id);
    cardEl.classList.remove('active');
  } else {
    selectedFaces.add(cluster.id);
    cardEl.classList.add('active');
  }

  const applyBtn = document.getElementById('applyBtn');
  const filterLabel = document.getElementById('filterLabel');
  const filterBar = document.getElementById('filterBar');

  if (selectedFaces.size > 0) {
    applyBtn.disabled = false;
    applyBtn.style.opacity = '1';
    applyBtn.style.cursor = 'pointer';
    applyBtn.textContent = `Show ${selectedFaces.size} person${selectedFaces.size > 1 ? "'s" : "'s"} photos`;
    filterBar?.classList.add('visible');
    if (filterLabel) filterLabel.textContent = `${selectedFaces.size} person${selectedFaces.size > 1 ? 's' : ''} selected`;
  } else {
    applyBtn.disabled = true;
    applyBtn.style.opacity = '0.4';
    applyBtn.style.cursor = 'not-allowed';
    applyBtn.textContent = 'Show selected photos';
    filterBar?.classList.remove('visible');
  }
}

async function applyFilter() {
  if (selectedFaces.size === 0) return;
  setStatus(`Filtering...`, 'scanning');
  await chrome.tabs.sendMessage(currentTab.id, {
    type: 'FILTER_BY_FACE',
    clusterIds: [...selectedFaces]
  });
  setStatus(`Showing photos for ${selectedFaces.size} person${selectedFaces.size > 1 ? 's' : ''}`, 'ready');
  window.close(); // close popup so user sees the Drive view
}

async function clearFilter() {
  selectedFaces.clear();
  document.querySelectorAll('.face-card').forEach(c => c.classList.remove('active'));
  const filterBar = document.getElementById('filterBar');
  if (filterBar) filterBar.classList.remove('visible');
  const applyBtn = document.getElementById('applyBtn');
  if (applyBtn) { applyBtn.disabled = true; applyBtn.style.opacity = '0.4'; applyBtn.textContent = 'Show selected photos'; }
  setStatus('Showing all photos', 'ready');
  await chrome.tabs.sendMessage(currentTab.id, { type: 'CLEAR_FILTER' });
}

async function startScan() {
  if (!currentTab) return;

  setStatus('Loading face detection model...', 'scanning');
  mainContent.innerHTML = `
    <div class="empty">Scanning faces in this folder...<br><br>
    This may take a moment for large folders.</div>
    <div class="progress-wrap visible" id="progressWrap">
      <div class="progress-bar" id="progressBar" style="width:5%"></div>
    </div>
  `;

  try {
    // Inject content script message
    const response = await chrome.tabs.sendMessage(currentTab.id, {
      type: 'START_SCAN'
    });

    if (response && response.status === 'started') {
      setStatus('Scanning photos for faces...', 'scanning');
    }
  } catch (e) {
    setStatus('Could not connect to page — refresh Drive', '');
    mainContent.innerHTML = `<div class="empty">Could not connect.<br>Please refresh the Google Drive tab and try again.</div>
    <button class="scan-btn" id="retryScan" style="margin:0 18px 14px;width:calc(100% - 36px)">↺ Retry</button>`;
    const retry = document.getElementById('retryScan');
    if (retry) retry.addEventListener('click', startScan);
  }
}

// Listen for messages from content script
chrome.runtime.onMessage.addListener((msg) => {
  console.log('[Popup] received message:', msg.type);

  if (msg.type === 'SCAN_PROGRESS') {
    const bar = document.getElementById('progressBar');
    if (bar) bar.style.width = msg.percent + '%';
    setStatus(`Scanning... ${msg.processed}/${msg.total} photos`, 'scanning');
  }

  if (msg.type === 'SCAN_COMPLETE') {
    console.log('[Popup] scan complete, clusters:', msg.clusters?.length);
    setStatus(`Found ${msg.clusters.length} people in ${msg.total} photos`, 'ready');
    renderFaces(msg.clusters);
  }

  if (msg.type === 'SCAN_ERROR') {
    setStatus('Scan failed — ' + msg.error, '');
    mainContent.innerHTML = `<div class="empty">Error: ${msg.error}<br><br>Make sure you're in a Drive folder with images.</div>
    <button class="scan-btn" style="margin:0 18px 14px;width:calc(100% - 36px)" id="retryScan">↺ Try Again</button>`;
    document.getElementById('retryScan')?.addEventListener('click', startScan);
  }
});

// Init
(async () => {
  currentTab = await getActiveTab();

  if (!currentTab?.url?.includes('drive.google.com')) {
    setStatus('Not on Google Drive');
    mainContent.innerHTML = `<div class="not-drive">
      <strong>Navigate to Google Drive</strong>
      Open a folder with your trip photos, then click <em>Scan Faces</em>.
    </div>`;
    return;
  }

  // Check if we already have scan results cached
  // Read cache via content script's localStorage instead
  let cachedClusters = null;
  try {
    const result = await chrome.scripting.executeScript({
      target: { tabId: currentTab.id },
      func: (path) => {
        const v = localStorage.getItem('ts_clusters_' + path);
        return v ? JSON.parse(v) : null;
      },
      args: [new URL(currentTab.url).pathname]
    });
    cachedClusters = result?.[0]?.result;
  } catch (e) { }
  if (cachedClusters) {
    setStatus(`${cachedClusters.length} people found — click to filter`, 'ready');
    renderFaces(cachedClusters);
  } else {
    setStatus('Ready to scan');
    mainContent.innerHTML = `
      <div class="empty">Click below to scan faces in<br>the current Drive folder.</div>
      <button class="scan-btn" id="scanBtn" style="margin:0 18px 14px;width:calc(100% - 36px)">⬡ Scan Faces</button>
      <div class="progress-wrap" id="progressWrap">
        <div class="progress-bar" id="progressBar"></div>
      </div>
    `;
    document.getElementById('scanBtn')?.addEventListener('click', startScan);
  }
})();
