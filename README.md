# 🗂 Trip Sorter — Face Filter for Google Drive

Sort trip photos by face, directly inside Google Drive — just like Google Photos, but for your shared folders.

---

## How it works

1. Everyone dumps their photos into a shared Drive folder (as usual)
2. You open that folder, click the **Trip Sorter** extension icon
3. Hit **Scan Faces** — the extension reads visible thumbnails and runs face detection locally in your browser (no data leaves your machine)
4. Face clusters appear in the popup — one bubble per person
5. Click a face → Drive instantly dims all other photos and highlights only the ones with that person
6. Click **✕ clear** to go back to normal

---

## Installation (Developer Mode)

Since this is a personal tool, you load it as an unpacked extension:

1. Open Chrome and go to `chrome://extensions`
2. Enable **Developer mode** (top-right toggle)
3. Click **Load unpacked**
4. Select this `trip-sorter-extension` folder
5. The Trip Sorter icon appears in your toolbar

> Pin it via the puzzle-piece icon → pin Trip Sorter for easy access.

---

## Usage

1. Go to **drive.google.com** and open the shared trip folder
2. Click the **Trip Sorter** icon in the toolbar
3. Click **⬡ Scan Faces**
4. Wait for the scan (depends on folder size — thumbnails must be loaded in the Drive view)
5. Face bubbles appear — click any face to filter the folder view
6. Click **✦ All** or **✕ clear** to reset

### Tips
- **Scroll through the folder first** so Drive has loaded the thumbnails — the extension reads what's visible
- For large folders (100+ photos), the scan may take 1–2 minutes
- The scan result is cached — closing and reopening the popup won't re-scan
- Click **↺ Re-scan folder** to refresh after new photos are added

---

## Technical details

- Face detection: **face-api.js** (TinyFaceDetector + FaceRecognitionNet) — runs 100% in browser
- No backend, no API keys, no data uploaded anywhere
- Clusters faces by Euclidean distance on 128-d face embeddings (threshold: 0.5)
- Works on Drive's grid view and list view
- Filtering is visual-only — it dims non-matching items with CSS, doesn't move or delete anything

---

## Limitations

- Drive must have loaded the image thumbnails in the current view (scroll to load them)
- HEIC files may not be detectable (Drive converts them to JPEG thumbnails — usually fine)
- Very small faces or group shots at a distance may not be detected
- Face clustering is automatic and may occasionally merge two similar-looking people

---

## Files

```
trip-sorter-extension/
├── manifest.json      — Extension config
├── popup.html         — The face cluster UI
├── popup.js           — Popup logic
├── content.js         — Injected into Drive: face scanning + filtering
├── content.css        — Minimal injected styles
├── background.js      — Service worker (message relay)
└── icons/             — Extension icons
```
