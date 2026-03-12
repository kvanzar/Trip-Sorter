@echo off
REM Trip Sorter — One-time setup for Windows
REM Downloads face-api.js + model weights into lib\
REM Run from the trip-sorter-extension folder, then load the extension.

echo Setting up Trip Sorter face detection assets...
echo.

if not exist lib\weights mkdir lib\weights

set BASE=https://cdn.jsdelivr.net/gh/justadudewhohacks/face-api.js@0.22.2/weights

echo Downloading face-api.js...
curl -L "%BASE:gh/justadudewhohacks/face-api.js@0.22.2/weights=npm/face-api.js@0.22.2/dist%" -o lib\face-api.min.js
REM Fix URL — proper npm URL
curl -L "https://cdn.jsdelivr.net/npm/face-api.js@0.22.2/dist/face-api.min.js" -o lib\face-api.min.js

echo Downloading TinyFaceDetector model...
curl -L "%BASE%/tiny_face_detector_model-weights_manifest.json" -o "lib\weights\tiny_face_detector_model-weights_manifest.json"
curl -L "%BASE%/tiny_face_detector_model-shard1" -o "lib\weights\tiny_face_detector_model-shard1"

echo Downloading FaceLandmark model...
curl -L "%BASE%/face_landmark_68_tiny_model-weights_manifest.json" -o "lib\weights\face_landmark_68_tiny_model-weights_manifest.json"
curl -L "%BASE%/face_landmark_68_tiny_model-shard1" -o "lib\weights\face_landmark_68_tiny_model-shard1"

echo Downloading FaceRecognition model...
curl -L "%BASE%/face_recognition_model-weights_manifest.json" -o "lib\weights\face_recognition_model-weights_manifest.json"
curl -L "%BASE%/face_recognition_model-shard1" -o "lib\weights\face_recognition_model-shard1"
curl -L "%BASE%/face_recognition_model-shard2" -o "lib\weights\face_recognition_model-shard2"

echo.
echo Done! All assets downloaded.
echo.
echo Next steps:
echo   1. Open Chrome -^> chrome://extensions
echo   2. Enable Developer mode
echo   3. Load unpacked -^> select this folder
echo   4. Open Google Drive trip folder
echo   5. Click Trip Sorter icon -^> Scan Faces
pause
