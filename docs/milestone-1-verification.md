# Milestone 1 verification

Verification date: 2026-12-06. Scope: reproducible academic baseline only.

## Changes

- README documents prerequisites, one-command install/dev/test/e2e/Docker workflows, both existing app entry points, environment variables, scope, and known limitations.
- Root npm helpers create a project virtual environment, install pinned dependencies and Chromium, manage development services, and isolate browser checks. Setup builds the frontend because the existing call server requires dist during import. Tests build before importing that server.
- Python direct/transitive dependencies, both npm dependency graphs, toolchain versions, and container image versions/digests are pinned. Docker includes CPU recognition dependencies, the unchanged classifier checkpoint/license, MediaPipe assets, and the web font.
- Vite has separate account/call profiles with WebSocket proxying. Existing external browser checks now run from e2e/ with project dependencies and generated ports.
- content/vocabulary.json has 30 editable English/Hindi draft meanings, shared sign IDs, placeholder sign references, and review metadata. Its validator checks encoding, Devanagari labels, uniqueness, and review fields. The application does not import this catalog.
- Noto Sans Devanagari is bundled with its license and limited to Devanagari Unicode ranges. Existing English font choices are retained.
- .env.example contains placeholders. Generated .env settings, model caches, recordings, and browser artifacts are ignored and excluded from container context.

## Before/after results

| Check | Before edits | After changes in project | Final clean local Git clone |
| --- | --- | --- | --- |
| Existing Python tests | 7 passed, 0 failed | 7 passed, 0 failed | 7 passed, 0 failed |
| Two-browser call | Passed original external check | Passed project-owned check through Vite | Passed project-owned check through Vite |
| Full project browser workflow | No project-owned workflow | 7 of 7 passed | 7 of 7 passed |
| Production frontend build | Existing build used for baseline | Passed | Passed during setup and tests |
| Vocabulary validation | Catalog absent | 30 draft, 0 validated | 30 draft, 0 validated |

The pre-edit record and application source hashes are preserved in milestone-1-baseline.json. Project and final-clone browser results are preserved in milestone-1-project-browser-results.json and milestone-1-fresh-browser-results.json.

The seven browser checks cover accounts, local demo, camera lifecycle, recognition plumbing, the local Devanagari font, avatar playback, and two-person calls. The final call run received audio packet counts 277/275 and decoded video frame counts 109/108. Both participants received captions and advancing signing motion. Microphone/camera toggles, signaling reconnection, third-participant rejection, mobile layout, and ended tracks passed. No browser errors were reported.

All browser media was synthetic. Model execution on synthetic landmarks verifies installation and request plumbing, without measuring sign recognition accuracy.

Six deliberately invalid catalog fixtures were rejected: duplicate meaning ID, duplicate sign ID, missing English label, Hindi without Devanagari, incomplete validated-review metadata, and invalid UTF-8 bytes.

## Fresh-clone procedure

A clean local Git snapshot was cloned into a new folder. The verified snapshot commit is 399df3c1249a8c2fc17ef89f57debc1fcf74efe8. It contained source, lockfiles, required model assets, licenses, and .env.example. It had no .venv, node_modules, dist, active .env, or browser artifacts before installation. Normal machine-level download/browser caches were available.

Using the README workflows on Windows x86-64 with Python 3.14.6, Node 24.23.0, and npm 11.21.3:

| Command | Result |
| --- | --- |
| npm run setup | Passed, including new virtual environment, dependency installs, production build, and Chromium installation. |
| npm run dev | Passed. Both Vite URLs and both API readiness URLs returned HTTP 200. Ctrl+C stopped the services. Windows npm.cmd also displayed its normal batch-termination prompt. |
| npm test | Passed. Catalog check, frontend build, and 7 Python tests completed. |
| npm run test:e2e | Passed all 7 checks against isolated APIs and Vite proxies. |
| npm run docker | Could not execute Compose. The command exited with spawn docker ENOENT because Docker is absent. |

An earlier clean clone exposed the missing initial dist build: the call server failed at import during development startup. The setup/test helpers were corrected, then verification was repeated from another clean clone. Application source was not changed to fix it.

The fresh clone's tracked working tree remained clean after the workflows. Generated secrets, caches, recordings, and artifacts were checked against the ignore rules. Python pip check reported no broken requirements. The report files and an additional models/cache Docker-context exclusion were added after execution. The tested application and workflow scripts are unchanged by those additions. Docker execution remains unverified.

## Unverified items and existing behavior left unchanged

- Docker image build/run, PostgreSQL-in-Compose, and Linux execution remain unverified because this host has no Docker. Container configuration includes the requested dependencies/assets, but execution success is not claimed.
- Physical webcam/microphone hardware, Android Chrome, installed Chrome/Edge channels, cross-network WebRTC, TURN allocations, and recognition accuracy were not evaluated by these synthetic Chromium checks.
- A non-sign synthetic landmark pattern received prediction "0" with score 0.994. This suggests unknown-input/confidence behavior needs measurement. The recognition model, thresholds, and feature extraction remain unchanged.
- The avatar retains its fixed facial expression. ISL correctness and the draft vocabulary still require review by a Deaf ISL signer or qualified interpreter.
- The existing Starlette TestClient/httpx deprecation warning and large Three.js build chunk warning remain. npm also reported an esbuild install-script notice; installation and both builds completed successfully.
- The account-free demo's loopback-client restriction may prevent its use through Docker networking. This is documented, with normal registration for account rooms and the separate anonymous call service retained.
- In-memory call rooms, the external SignPlug dependency, unverified TURN, the recognition model's non-commercial license, and unmeasured accuracy remain as documented in README.

Application Python/JavaScript files and recognition weights were checked against the pre-edit baseline. The only change under apps/web/src is the requested Devanagari font CSS. No call, avatar animation, or recognition behavior was modified. Milestone 2 has not started.
