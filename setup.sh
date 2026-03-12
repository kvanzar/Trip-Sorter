#!/bin/bash
# Trip Sorter — One-time setup: downloads face-api.js + model weights into lib/
# Run this ONCE from the trip-sorter-extension folder, then load the extension.

set -e
cd "$(dirname "$0")"

echo "📦 Setting up Trip Sorter face detection assets..."
echo ""

mkdir -p lib/weights

# ── 1. Download face-api.js library ──────────────────────────────────────────
echo "⬇ Downloading face-api.js..."
curl -L --progress-bar \
  "https://cdn.jsdelivr.net/npm/face-api.js@0.22.2/dist/face-api.min.js" \
  -o lib/face-api.min.js
echo "✓ face-api.js downloaded ($(du -sh lib/face-api.min.js | cut -f1))"
echo ""

# ── 2. Download model weights ─────────────────────────────────────────────────
BASE="https://cdn.jsdelivr.net/gh/justadudewhohacks/face-api.js@0.22.2/weights"

echo "⬇ Downloading TinyFaceDetector model..."
curl -L --progress-bar "$BASE/tiny_face_detector_model-weights_manifest.json" -o lib/weights/tiny_face_detector_model-weights_manifest.json
curl -L --progress-bar "$BASE/tiny_face_detector_model-shard1"               -o lib/weights/tiny_face_detector_model-shard1

echo "⬇ Downloading FaceLandmark68Tiny model..."
curl -L --progress-bar "$BASE/face_landmark_68_tiny_model-weights_manifest.json" -o lib/weights/face_landmark_68_tiny_model-weights_manifest.json
curl -L --progress-bar "$BASE/face_landmark_68_tiny_model-shard1"                -o lib/weights/face_landmark_68_tiny_model-shard1

echo "⬇ Downloading FaceRecognition model..."
curl -L --progress-bar "$BASE/face_recognition_model-weights_manifest.json" -o lib/weights/face_recognition_model-weights_manifest.json
curl -L --progress-bar "$BASE/face_recognition_model-shard1"                -o lib/weights/face_recognition_model-shard1
curl -L --progress-bar "$BASE/face_recognition_model-shard2"                -o lib/weights/face_recognition_model-shard2

echo ""
echo "✅ All assets downloaded!"
echo ""
echo "Next steps:"
echo "  1. Open Chrome → chrome://extensions"
echo "  2. Enable Developer mode (top right)"
echo "  3. Click 'Load unpacked' → select this folder"
echo "  4. Open Google Drive, navigate to your trip folder"
echo "  5. Click the Trip Sorter icon → Scan Faces"
echo ""
ls -lh lib/ lib/weights/
echo "⬇ Downloading SSD MobileNet model (stronger, better for groups)..."
curl -L --progress-bar "$BASE/ssd_mobilenetv1_model-weights_manifest.json" -o lib/weights/ssd_mobilenetv1_model-weights_manifest.json
curl -L --progress-bar "$BASE/ssd_mobilenetv1_model-shard1" -o lib/weights/ssd_mobilenetv1_model-shard1
curl -L --progress-bar "$BASE/ssd_mobilenetv1_model-shard2" -o lib/weights/ssd_mobilenetv1_model-shard2

echo "⬇ Downloading full FaceLandmark68 model (more accurate than tiny)..."
curl -L --progress-bar "$BASE/face_landmark_68_model-weights_manifest.json" -o lib/weights/face_landmark_68_model-weights_manifest.json
curl -L --progress-bar "$BASE/face_landmark_68_model-shard1" -o lib/weights/face_landmark_68_model-shard1
