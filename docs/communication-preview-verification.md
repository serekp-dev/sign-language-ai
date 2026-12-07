# Communication preview verification

Verified 2026-12-07. Branch: feature/voice-sign-preview. At verification time, these changes were uncommitted; Git publication is a separate step.

## Delivered

- Public HTTPS research preview with a Voice → Sign / Sign → Voice selector and video-call entry. The temporary Cloudflare URL is recorded locally in .cache/public-preview.json; it lasts only while the computer and managed preview process remain running.
- Voice → Sign: explicit browser speech consent, English/Hindi selection, interim text, final editable captions, and a separate Sign/Send action. English uses the existing SignPlug path. Hindi only matches exact draft catalog phrases to their English labels. Unmatched Hindi remains caption-only. These mappings and generated signs are not validated ISL.
- Sign → Voice: explicit camera/landmark consent, existing isolated A–Z/0–9 suggestions, Add suggestion, editable message, and explicit speech confirmation. Suggestions never speak automatically. Local/remote voice labels and a separate remote-service opt-in are provided. Unsupported speech APIs leave text available.
- Calls expose the same mode choices. Confirmed text is broadcast with a server message ID and language; the receiver can opt into read-aloud. This path does not invoke SignPlug. Slow translation still uses the existing signaling path; Milestone 3 was not implemented.
- Recognition on the public preview requires an existing room ticket and Origin validation, with 180 requests/minute per participant. REST translation and WebSocket messages share the existing 10/minute participant quota. No account or database API is exposed by the preview entry point.
- One-command preview helper builds the web app, binds api.call_main to loopback, and manages an official cloudflared Quick Tunnel. Access logs are disabled. Local model bundles remain excluded from Git. MediaPipe source/hash/license notices accompany the served hand tracker.

The avatar appearance, motion interpretation, classifier weights, feature recipe, and confidence thresholds were not changed. This is a prototype feature slice, not completion of Milestone 2a or the replacement-avatar design.

## Test results

The Python baseline before edits was 7 passing tests. Final command: npm test.

```text
Vocabulary file checks passed for 30 entries. 30 draft, 0 validated.
vite v7.3.8 building client environment for production...
46 modules transformed.
built in 1.99s
11 passed, 1 warning in 3.46s
```

New Python checks:

| Test | Result |
| --- | --- |
| test_preview_home_and_research_routes_require_ticket | PASS |
| test_recognition_ticket_origin_expiry_and_budget | PASS |
| test_rest_and_websocket_share_translation_budget | PASS |
| test_confirmed_sign_text_reaches_both_peers_without_translation | PASS |

Final full browser command: npm run test:e2e. All checks passed using Playwright Chromium and synthetic camera/microphone streams.

| Browser check | Result |
| --- | --- |
| accounts | PASS |
| demo | PASS |
| camera | PASS |
| recognition | PASS |
| font | PASS |
| avatar | PASS |
| call | PASS |
| communication | PASS |

```text
Voice mode: consent, partial/final capture fixtures, live signing, draft Hindi phrase mapping and unsupported Hindi fallback passed.
Sign mode: camera lifecycle, candidate fixture, no automatic speech, explicit confirmation, remote voice consent and mobile layout passed.
Unsupported browser speech APIs: clear fallback, manual signing input and preserved confirmed text passed.
Speech/model fixtures verify UI behavior; real microphone speech and sign accuracy are not measured by this check.
8 browser checks passed.
```

Full browser artifacts: e2e-artifacts/2026-12-07T16-57-55.148Z/results.json and adjacent screenshots/logs (ignored by Git).

An additional run of e2e/call.cjs targeted the actual public HTTPS URL, using two isolated browser contexts and synthetic media. It exited 0:

```text
Two isolated browser sessions connected with received camera video.
Both screens received the caption and animated signing sequence.
Received media statistics: audio packets 830/827; decoded video frames 330/328.
Signalling reconnection recovered the two video streams.
Confirmed sign/text reply reached the other participant and was read aloud once after receiver opt-in (voice fixture).
Capacity, mobile layout, end-call cleanup and browser errors checked.
```

Public call artifacts: e2e-artifacts/public-communication-preview/call-output.txt and video-call.png (ignored by Git).

Public endpoint checks returned 200 for the home page, both mode URLs, health, hand-tracker bundle and its notice; 404 for /v1/auth/me; 401 for recognition without a ticket; and 403 for room creation with a mismatched Origin. A visible browser loaded the public avatar, played the default signing phrase, switched to Sign → Voice, and showed Camera off. No personal camera/microphone capture was started during that inspection.

Initial browser runs exposed ambiguous accessible names on wrapped selects/textareas. Explicit accessible names fixed these; the final full suite passed.

## Unverified and known limitations

- Browser ASR, TTS and new candidate UI tests use deterministic fixtures. Live SignPlug rendering and the existing classifier plumbing run for real. Physical microphones, actual spoken audio, physical Android devices, and speech-provider availability were not verified. Browser language/voice availability varies.
- Recognition still suggests letters/digits only. The existing synthetic landmark payload again produced “0” at 0.994. This known overconfidence finding remains for the planned Milestone 4 named regression test; no accuracy claim or classifier fix is made here.
- No labeled ISL evaluation, Deaf signer/interpreter validation, free-form Hindi translation, or sentence-level sign recognition was added. Draft vocabulary signs are not a validated dictionary.
- In-memory one-hour call rooms, global creation/capacity limits, seat reservation/restart limitations, and existing reconnect behavior remain. The accepted Milestone 2a room/security work is not complete. The account service and call service remain separate: use port 5174 or the public preview for the new modes, and /?rooms=1 for account features.
- TURN across restrictive networks, Docker, iPhone/Safari, and permanent hosting remain unverified. The two-browser public check runs both peers on this machine and does not establish cross-network reliability.
- Existing Starlette TestClient deprecation and Vite large-chunk warnings remain. Third-party SignPlug availability, processing policies, and non-commercial research asset restrictions still apply.

The verification workflow did not commit, merge, or push source. No new character/texture was selected. Restricted model weights, motion/rig data, secrets, databases and media remain outside the public source history.
