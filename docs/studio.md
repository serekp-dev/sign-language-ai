# Two-way communication workspace

See [verification results](studio-verification.md) for the checks run and remaining accuracy evaluation.

Use the [repository setup](../README.md), then run `npm run dev` and open [the workspace](http://localhost:5173/?studio=1) in Chrome or Edge. Text sharing and history work without model assets. Browser transcription supports English (India) and Hindi (India) as locale selections. The browser may send audio to a recognition provider. Voice and recognition availability depend on the client.

The English research avatar is available with `LOCAL_DEMO=1`. Enabling it fetches the SignPlug rig and rest pose. Only text explicitly submitted with **Send English text to SignPlug** is forwarded for translation. The gloss and signing sequence are unverified research results. The renderer animates hands and upper-body joints and uses a fixed facial expression. See [asset and service licenses](asset-licenses.md).

Conversation mode is designed for people sharing a device. It keeps up to 100 turns in page memory. The existing video-call server runs separately. Camera frames stay in the browser. Finishing phrase capture sends its landmark sequence to the app server. Inference logs contain status and timing fields without landmark payloads or recognized text.

## Train a bounded phrase model

1. For local evaluation, place Google's [MediaPipe Holistic Landmarker Float16 v1 bundle](https://storage.googleapis.com/mediapipe-models/holistic_landmarker/holistic_landmarker/float16/1/holistic_landmarker.task) at `apps/web/public/holistic_landmarker.task`. The tested file SHA-256 is `e2dab61191e2dcd0a15f943d8e3ed1dce13c82dfa597b9dd39f562975a50c3f8`. Rebuild before serving the built app. Review applicable model terms before redistribution or production use. [MediaPipe Holistic documentation](https://developers.google.com/edge/mediapipe/solutions/vision/holistic_landmarker)
2. Work with Deaf ISL signers to select and review a phrase inventory. Collect consented recordings with documented training and deployment rights. Include different signing speeds, regional variations, lighting, backgrounds, angles and distances. Label visually similar out-of-vocabulary signs and incidental hand movements `__unknown__`. Keep each signer and source recording in a single split and include every class in each split. [iSign](https://huggingface.co/datasets/Exploration-Lab/iSign) is a gated, noncommercial research resource with a different landmark format.
3. Open the [local collection view](http://localhost:5173/?studio=1&collect=1) through Vite. Start the camera, capture a phrase and download the landmarks. Store clips and pseudonymous signer IDs in a private `captures/` directory. Each file contains `schema: "isl-holistic-v1"` and `frames`, with 8–80 arrays of 219 values in pose, face, left-hand and right-hand order. The worker normalizes selected points by shoulder center and width. Missing points are zero-filled. The temporal model resamples the clip to 48 steps.
4. Assemble a JSON manifest with one record per clip. Paths are relative to the manifest. Use `train`, `validation` or `test` for `split`, a pseudonymous `signer` ID, and a signer-reviewed phrase or `__unknown__` for `label`. Example record:

   `{"clip":"clip-a.json","split":"train","signer":"participant-a","label":"__unknown__"}`

5. Train and evaluate from the repository root, then point the server at the checkpoint. For Windows PowerShell:

   ```powershell
   .\.venv\Scripts\python.exe -m scripts.train_isl_phrases captures/manifest.json models/isl-phrases.pt captures/evaluation.json
   $env:STUDIO_SEQUENCE_MODEL = (Resolve-Path models/isl-phrases.pt).Path
   npm.cmd run dev
   ```

   The server uses a CPU bidirectional GRU. Training supports `--device cuda` with CUDA-enabled PyTorch. The trainer selects the checkpoint by validation macro F1 and evaluates it on the held-out signers. Reports include accuracy, per-class precision, recall, macro F1, the confusion matrix, unknown false acceptance, and the rate of known phrases rejected as unknown. Use validation data to tune rejection thresholds. Keep the test data for final evaluation.

6. Capture one phrase at a time. The model returns a suggestion and top model score, or an unknown result. Review and optionally edit the reply before using speech output. The score is a model output without calibration. The checkpoint's label list defines the supported phrases. The classifier is bounded to that phrase inventory.

## Deployment

The existing Dockerfile and Compose configuration build the frontend, both API entry points, and a local PostgreSQL-backed evaluation. For hosted evaluation, use HTTPS, set `APP_ORIGIN` and secure cookies, use private database credentials, and apply request and concurrency limits at the reverse proxy. Gate optional inference behind deployment access controls. Keep `LOCAL_DEMO=0` outside research evaluation. Mount approved model assets read-only at `/app/apps/web/dist/holistic_landmarker.task` and a private checkpoint path specified by `STUDIO_SEQUENCE_MODEL`. Recognition accepts JSON clips up to 350 KB, returns HTTP 429 under excess inference concurrency, and returns HTTP 503 if the model is unavailable.

The separate in-memory WebRTC service needs shared room state and verified TURN for production scaling. A production release requires rights-cleared avatar and translation assets, facial and non-manual animation, and validated continuous ISL recognition and translation. Evaluate with Deaf ISL signers on target devices before presenting system output as reliable.
