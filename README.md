# ISL Connect — Milestone 1 baseline

A reproducible academic evaluation baseline for the existing ISL video-call prototype.

## Voice and signing preview

The working preview adds a communication-mode selector at /. Choose Voice → Sign or Sign → Voice, or open a video call and select a mode inside it. These changes are a prototype beyond the accepted Milestone 1 baseline; they do not complete room unification, sign-recognition measurement, or the original replacement-avatar work.

Voice → Sign uses the browser's speech API after explicit consent. Review the captured caption, then select Sign (or Send and sign in a call). English text uses the existing SignPlug path. Hindi supports exact matches against the 30 draft phrase labels; matched English labels are shown for review. Unmatched Hindi remains caption-only. Neither the phrase mapping nor the rendered signs are validated ISL.

Sign → Voice suggests isolated A–Z / 0–9 characters. Add suggestions to a message, edit it, and explicitly confirm speech. The classifier and its thresholds are unchanged, including the known overconfidence limitation. Whole-sign/sentence recognition is not implemented. In calls, confirmed text reaches the other participant, who can opt into read-aloud. Browser-installed voices determine available spoken languages; remote voices need a separate consent checkbox.

The preview starts no microphone/camera capture automatically. Browser speech recognition may send audio to its provider. Hand tracking runs in the browser and landmarks go to the Python classifier. The application does not record call media. SignPlug receives submitted text and supplies rig/rest/motion data under the research limitations in the asset inventory.

For a temporary public HTTPS URL, install the official [Cloudflare cloudflared client](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/) and run npm run preview:public. The helper requires the two local model bundles, builds the frontend, starts only api.call_main on loopback, and starts a Cloudflare Quick Tunnel. It does not expose the account API or a development database. The URL works while the process/computer remain running; Ctrl+C stops both owned services. Cloudflare Quick Tunnels are for testing, not permanent hosting.

This public repository contains source and license notices. Local ML weight bundles and restricted SignPlug/SMPL-X-derived rig or motion data are excluded from Git and Docker images. Public visibility does not grant a commercial license to third-party components. See [the asset inventory](docs/asset-licenses.md) and [local research asset setup](models/README.md).

## Baseline decisions and scope

- Selected locales for future speech and caption work are English (India), en-IN, and Hindi (India), hi-IN.
- Target clients are desktop Chrome/Edge and Android Chrome. Automated checks use desktop Chromium by default. Physical Android testing is pending.
- The editable catalog contains 30 draft everyday meanings in content/vocabulary.json. Each record has one meaning_id, one shared sign_id, an English label, a Hindi label in Devanagari, a placeholder sign_reference, review_status, reviewed_by, reviewed_on, and notes.
- A Deaf ISL signer or qualified interpreter must review meaning and sign choice before a record is presented as validated ISL.
- This milestone establishes installation, configuration, vocabulary metadata, typography, and test workflows. Live speech recognition and language-specific speech/caption controls belong to later milestones.
- iPhone/Safari, other spoken languages, free-form Hindi/English sentence translation, and commercial release are outside the baseline scope.

For the accepted baseline, the vocabulary was planning metadata only. The newer voice preview reads its draft Hindi labels for exact phrase matching and shows the corresponding English label for review before using the existing SignPlug path. Editing a label does not create a sign asset or validate signing coverage.

## Prerequisites

Open a terminal in the repository directory containing this README and package.json.

For native development, use Python 3.14.6 x86-64 and Node.js 24.23.0 with npm 11.21.3. The versions are recorded in .python-version, .nvmrc, and package.json. Python must be available as python on Windows or python3 on Linux. PYTHON_BIN can select another Python 3.14 executable.

The native reference environment is Windows x86-64. Linux hosts need the system libraries required by Playwright Chromium. On Debian/Ubuntu, an administrator can install those with npx playwright install-deps chromium after npm dependencies have been installed.

Docker requires Docker Engine with Compose v2, or Docker Desktop running Linux containers. The provided image targets linux/amd64 and installs CPU PyTorch.

Internet access is required for initial package/browser installation and for live avatar checks against SignPlug. Keep approximately 3 GB available for the virtual environment and browser binaries.

In PowerShell, npm.cmd can be used wherever the commands below say npm if execution policy blocks npm.ps1. Setup uses the available Python interpreter to create .venv and calls that interpreter directly. Shell activation is optional.

## One-command workflows

| Workflow | Command from repository root | What it does |
| --- | --- | --- |
| Fresh native install | npm run setup | Creates .venv, installs exact Python dependencies including CPU recognition, runs both npm ci installs, builds the frontend required by the existing call server, and installs pinned Playwright Chromium. |
| Development | npm run dev | Migrates the development database and starts two FastAPI applications plus two Vite development servers with HTTP/WebSocket proxies. |
| Tests | npm test | Checks vocabulary metadata, builds the frontend, and runs the eleven Python tests. |
| Browser checks | npm run test:e2e | Starts isolated backends and Vite servers on temporary ports, runs all eight browser checks, and shuts those servers down. |
| Public preview | npm run preview:public | Builds and serves the communication preview behind a temporary HTTPS tunnel using a locally installed cloudflared client. |
| Docker | npm run docker | Creates local environment settings if needed and runs docker compose up --build for PostgreSQL, the account/recognition app, and the call app. |

A focused two-browser call check is available through npm run test:e2e:call. Vocabulary-only validation is available through npm run validate:vocabulary. A production frontend build is available through npm run build.

Setup installs software dependencies, but does not download ML weight bundles. Install the two local assets described in models/README.md before webcam tracking/recognition or the full browser suite. Python tests, the frontend build, account flows, and the focused call check do not require those weights. Live signing still requires the SignPlug service. The full browser suite intentionally reports a failure when required local assets are absent.

Before publishing a Git branch, run python scripts/audit_public_assets.py. It checks the index, all local Git refs, motion JSON payloads, environment files, and common credential patterns. Use --git PATH when selecting a particular Git executable. The audit is a release check, not a complete legal or secret-scanning guarantee.

Setup creates a git-ignored .env containing a random local PostgreSQL password when the file is absent. This also supplies the password used by Docker Compose. The template .env.example contains placeholders only. Use it as a field reference, then add actual assignments to .env. Remove unused placeholder assignments. The helpers reject angle-bracket placeholders in an active .env.

The existing call server mounts apps/web/dist during import. Setup creates that build before development or browser checks run. If the build directory is removed later, recreate it with npm run build. npm test also builds before importing the Python tests.

Native development uses SQLite unless DATABASE_URL or POSTGRES_HOST selects PostgreSQL. A native PostgreSQL setup requires a database named isl and user isl when using POSTGRES_HOST. DATABASE_URL can specify a different database, user, or port. Environment variables already set by the shell take precedence over .env.

## Development URLs

After npm run dev has started all services, open the following URLs.

| Feature | URL |
| --- | --- |
| Communication-mode selector | http://localhost:5174/ |
| Accounts and database-backed room admission | http://localhost:5173/?rooms=1 |
| Voice → Sign preview | http://localhost:5174/?mode=voice-to-sign |
| Sign → Voice preview | http://localhost:5174/?mode=sign-to-voice |
| Account-free local room demo | http://localhost:5173/?demo=1 |
| Webcam preview | http://localhost:5173/?camera=1 |
| Experimental alphabet/digit recognition | http://localhost:5173/?camera=1&recognize=1 |
| Standalone text-to-sign avatar | http://localhost:5173/?avatar=1 |
| Video-call test | http://localhost:5174/?call=1 |
| Account API documentation | http://127.0.0.1:8000/docs |

Use localhost in the browser URLs as shown, because origin checks use the complete browser origin. The Vite accounts profile proxies /v1 to port 8000. The calls profile proxies /v1, including WebSocket upgrades, to port 8020. This reproduces the two existing application entry points.

Use the calls profile on port 5174 for the new conversion modes. Their temporary research tickets come from the call server. The separate accounts API does not implement those ticket endpoints; its account/room interface remains available through /?rooms=1. Room unification is still pending.

The API processes watch api/ for changes, and Vite updates the frontend during editing. Ctrl+C stops the managed development processes. Ports 8000, 8020, 5173, and 5174 must be available.

To test a call, select Start call and allow camera and microphone access. Copy the invitation into a second browser profile or device, then select Join call. Type a message and select Send and sign. Both participants receive the typed caption and signing sequence. Physical devices accessing the camera across a network need a secure HTTPS origin.

## Tests and browser checks

The Python suite contains the seven baseline account/room/call tests and four preview tests covering authorization, recognition access/limits, shared REST/WebSocket translation limits, and confirmed messages. Its default database is a fresh temporary SQLite file. TEST_DATABASE_URL can select a disposable PostgreSQL test database. The tests create schema and records in that database.

The project-owned browser checks are in e2e/. They preserve the earlier checks and add communication-mode, consent, caption, Hindi fallback, confirmation, TTS, and cleanup checks. Speech recognition, speech synthesis, and candidate suggestions in the new UI checks use deterministic fixtures. They do not verify a real browser speech provider, physical microphone, actual spoken output, or signing accuracy.

The call check verifies received audio packets and decoded video on both peers, captions and signing progress on both screens, microphone/camera toggles, reconnection, third-participant rejection, mobile layout, and ended media tracks.

All automated browser checks use synthetic camera and microphone streams, including headed runs. Recognition receives an additional synthetic landmark payload to verify that the model and dependencies load and execute. This is a plumbing check. Recognition accuracy requires labeled signing examples and a separate evaluation.

Live avatar checks use the real SignPlug research service. Service outages cause a check failure. The Python signaling test uses its existing stubbed translation response.

Reports, screenshots, and server logs are written to the ignored e2e-artifacts/ directory. The harness creates its own SQLite database and allocates its own ports. A successful run cleans up the processes it started.

To use an installed browser, set E2E_BROWSER_CHANNEL to chrome or msedge in .env, then run npm run test:e2e. Leave it empty to use the pinned Playwright Chromium download. E2E_HEADED=1 displays the browser while retaining synthetic media.

## Editable vocabulary

Edit content/vocabulary.json as UTF-8 JSON. Both labels share the sign_id on their record. sign_reference is null until a reviewed asset reference is available. All initial review_status values are draft, with reviewed_by and reviewed_on set to null.

The validator checks unique meaning/sign IDs, non-empty English/Hindi labels, UTF-8 decoding, Devanagari letters in Hindi labels, review fields, and ISO review dates. A validated status also requires reviewer details, review date, and a sign reference. The metadata check cannot verify the reviewer's qualifications or signing correctness.

Run npm run validate:vocabulary after editing. A different file can be checked with npm run validate:vocabulary -- path/to/vocabulary.json. The count is editable.

Noto Sans Devanagari Variable 5.3.2 is bundled through the pinned Fontsource package under its OFL-1.1 license. The license is included in apps/web/public/fonts/NotoSansDevanagari-LICENSE.txt. The Devanagari subset is served by the app. The CSS uses its Unicode range for Hindi text while English uses the existing system typography. Browser checks load the local font and render a Hindi sample. The catalog is read by development tools and the draft phrase-matching preview.

## Docker

Run npm run docker from the repository root with Docker running. The wrapper creates .env with a random local PostgreSQL password if needed.

| Service | Browser address | Storage and purpose |
| --- | --- | --- |
| app | http://localhost:8000/ | Account/room app, standalone webcam recognition, and avatar tests, backed by PostgreSQL. |
| calls | http://localhost:8020/?call=1 | Existing anonymous video-call test with process-memory rooms. |
| db | Internal Compose network | PostgreSQL data persists in the postgres_data volume. |

The Dockerfile installs pinned CPU recognition dependencies, including NumPy and PyTorch, and includes model license notices and the Devanagari font. The Docker context excludes ML weight bundles, including the local recognition checkpoint and MediaPipe hand model. The image runs as an unprivileged user. Node, Python, and PostgreSQL image versions and manifest digests are pinned.

Research recognition inside Docker additionally requires explicitly supplied read-only mounts at /app/models/alphabet_mlp_v8.pth and /app/apps/web/dist/hand_landmarker.task. Obtain the files under their applicable terms first. The default public image does not include them. Docker execution remains unverified on the reference host because Docker is unavailable there.

Docker enables LOCAL_DEMO so standalone recognition routes are available. Use normal registration/sign-in for account rooms in Docker. The account-free local demo endpoint checks for a loopback client, which container networking can prevent. Anonymous call rooms use the calls service.

Docker is configured for localhost development. Public hosting, proxy trust configuration, verified TURN, and production deployment belong to later milestones. Stop Compose with Ctrl+C or docker compose down. Keep the same POSTGRES_PASSWORD when reusing an existing PostgreSQL volume.

## Environment variables

The npm helpers load optional repository-root .env settings and then apply the workflow defaults below. Backend commands launched manually read shell environment variables. Docker Compose reads .env through Compose.

| Variable | Default or workflow behavior | Purpose |
| --- | --- | --- |
| DATABASE_URL | Native SQLite at sqlite:///isl.db | SQLAlchemy database URL. Overrides POSTGRES_HOST. |
| POSTGRES_HOST | Empty for native development; db in Compose | PostgreSQL host using the fixed isl database/user. |
| POSTGRES_PASSWORD | Generated locally by setup/Docker wrapper | Password for PostgreSQL and Compose initialization. |
| APP_ORIGIN | http://localhost:5173 in dev; http://localhost:8000 in Compose | Accepted browser origin for the account application. The call app checks its request origin directly. |
| SECURE_COOKIES | Backend default 1; local dev/Compose set 0 | Secure session-cookie flag. HTTPS hosting needs 1. |
| LOCAL_DEMO | Backend default disabled; dev/Compose set 1 | Enables the existing local demo, signing, and recognition routes in api.main. |
| ICE_SERVERS_JSON | Empty, so built-in STUN servers are used | JSON array of additional ICE/TURN server objects. |
| TURN_URLS_JSON | Empty | JSON array of coturn URLs for shared-secret credentials. |
| TURN_SHARED_SECRET | Empty | Secret for time-limited coturn credentials. |
| TEST_DATABASE_URL | Empty, so pytest uses temporary SQLite | Optional disposable PostgreSQL database for Python tests. |
| TORCH_HOME | .cache/torch through npm helpers; /var/cache/isl/torch in Docker | Model cache directory. The classifier loads a separately supplied local checkpoint. |
| PYTHON_BIN | python on Windows; python3 on Linux | Python executable used by setup to create .venv. |
| DEV_API_TARGET | http://127.0.0.1:8000 | Vite account-profile HTTP/WebSocket upstream. |
| DEV_CALL_TARGET | http://127.0.0.1:8020 | Vite calls-profile HTTP/WebSocket upstream. |
| E2E_PYTHON | Project .venv interpreter | Optional interpreter override for browser checks. |
| E2E_BROWSER_CHANNEL | Empty for pinned Playwright Chromium | Optional installed chrome or msedge channel. |
| E2E_HEADED | Empty for headless execution | Set 1 to show browser windows. Media remains synthetic. |
| CLOUDFLARED_BIN | cloudflared on PATH | Optional path to the official cloudflared executable for the public preview. |
| PUBLIC_PREVIEW_PORT | 8030 | Loopback port used by the isolated public preview backend. |

The e2e harness overrides its database URL, origin, upstream ports, demo flags, and TURN settings to isolate its checks. npm supplies its own npm_execpath automatically. Python/Node process and installer variables follow their toolchain defaults.

.env files, local model bundles/caches, recorded-media directories, and browser artifacts are git-ignored and excluded from Docker context. Keep recordings under recordings/, recorded-media/, or captures/. License notices remain in source; restricted binaries remain local. Milestone 1 verification reports describe earlier local tests with those assets present, before preparation of the public source repository.

## Known Limitations

- Live-call rooms and participant tickets are in memory and need one server worker. A restart clears the rooms. Database-backed account rooms and live-call rooms use different application entry points.
- TURN configuration hooks exist, but a working TURN allocation and cross-network relay reliability are unverified. Initial physical-device tests should use the same Wi-Fi.
- SignPlug supplies the skeleton, resting pose, and signing motion through an external research service. Internet access and upstream availability affect the avatar. Speech-driven signing is a later milestone.
- The separately supplied recognition model and upstream feature recipe have a personal, educational, non-commercial restriction. Review models/LICENSE and docs/asset-licenses.md. The weights are excluded from Git and public images.
- Recognition precision, recall, F1, unknown-sign behavior, and signer-independent accuracy are unmeasured. The current model handles isolated letters/digits. The avatar's fixed facial expression and retargeted signing need review by Deaf ISL users.
- Automated e2e checks use synthetic media only. Physical cameras, Android devices, mobile networks, and Chrome/Edge hardware combinations need manual testing.
- The Python suite currently reports a Starlette TestClient deprecation warning for httpx. Dependency versions preserve the tested baseline.
- The frontend build can report a large Three.js chunk warning. Performance on low-end phones needs measurement.
- iPhone/Safari, other spoken languages, free-form Hindi/English sentence translation, and commercial release are out of scope.

## Source map

- apps/web/src contains the existing React interfaces, WebRTC client, MediaPipe tracking, and Three.js player/character.
- api/main.py serves accounts and database-backed room admission. api/call_main.py serves the anonymous call test. api/signing.py bridges SignPlug, and api/recognition.py loads the third-party classifier.
- migrations/ contains the database schema. models/ contains local research setup instructions and license notices; its checkpoint is an ignored local file.
- scripts/ owns workflow helpers and vocabulary validation. e2e/ owns browser checks. content/ contains the editable draft vocabulary.
- requirements files and constraints.txt pin Python dependencies. Both npm package-lock.json files pin the JavaScript dependency graphs.

SignPlug project information and attribution are at https://sharif-commits.github.io/SignPlug/. The recognition checkpoint and feature recipe are from Piyush Rawat's ISL-RECOGNITION project at commit 7da303e381592e0195bfb17327194b31a981bd70.
