# ISL workspace verification

Run on December 9, 2026, against the public base `1714b8d` plus this change. Windows x64, Node 23.7.0, npm 11.6.2, Python 3.14.2, CPU PyTorch 2.15.0, and Playwright Chromium. The host Node and Python patch versions differed from the README reference versions. Dependencies were installed directly, then the existing build, native development, and test commands ran.

## Build and API

`npm test` passed the production frontend build, vocabulary check, and 12 Python tests. Vocabulary validation found 30 draft entries and zero validated entries. The suite checks account and call behavior, origin and payload validation, no-checkpoint behavior, unknown results, model loading and actual CPU inference via HTTP. The temporal train/save/reload test used six synthetic clips and three synthetic signer IDs. Its scores are test-fixture outputs. `pip check` and the public source audit passed. Vite reported the existing large Three.js chunk warning and FastAPI reported a TestClient dependency deprecation warning.

## Speech to sign

The browser test exercised interim and final speech events, editable text, the real SignPlug HTTP service, motion playback, replay and pause. Speech input events used a browser test fixture. Word error rate, accent coverage, punctuation quality, true microphone latency, and signer-judged translation accuracy remain unmeasured. The avatar retained its fixed face.

## Sign to speech

MediaPipe Holistic initialized from the pinned local bundle in both Vite and the production build. Browser checks exercised camera acquisition and release, editable replies, speech synthesis dispatch and replay with test fixtures. The existing alphabet classifier ran a synthetic landmark input and returned `0` at `0.994`. That result is a known false-acceptance warning on a non-sign sample. The temporal classifier's unknown threshold and model integration ran against synthetic data. Real signer accuracy, dynamic phrase coverage, unknown false acceptance under realistic conditions, lighting, camera angles, TTS quality and accessibility with actual users remain unmeasured.

## Conversation and regression checks

All eight browser checks passed using synthetic browser media. Durations are complete test runtimes, including browser setup and external requests.

| Check | Elapsed |
| --- | ---: |
| Accounts | 4.497 s |
| Demo | 4.155 s |
| Camera | 2.171 s |
| Devanagari font | 0.919 s |
| Live avatar | 14.203 s |
| Two-browser call | 24.732 s |
| Communication workspace | 8.992 s |
| Legacy alphabet recognition | 11.449 s |

The call check received video and audio in two isolated contexts and covered signaling reconnection. The workspace check covered mobile width, dark mode, history, pause, and stopping camera and microphone sessions. Both local development URLs returned HTTP 200. Docker, physical mobile devices, and cross-network TURN deployment were outside this verification.

## Real-world evaluation still required

Before reporting quality figures, record word error rate by spoken locale, accent and noise level on a reference speech set. For ISL, measure phrase macro F1 and unknown false acceptance on held-out signers, and separately have Deaf ISL signers assess sentence meaning and the intelligibility of hand, body and facial motion. Measure capture-to-output latency at the median and 95th percentile on target hardware, including failure and recovery cases. A dataset with documented permission, a trained checkpoint, licensed avatar assets, and signer feedback are needed for those results.
