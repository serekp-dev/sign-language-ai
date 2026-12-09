# Two-way ISL implementation plan

Baseline: public `main` at `1714b8d`. React/Vite serves account, camera, avatar and call entry points. FastAPI separates database-backed accounts from in-memory WebRTC rooms. The existing hand classifier predicts letters and digits from one frame. It supplies no sentence model and its checkpoint is research-only. SignPlug renders text through an external research service and its rig and motion rights are restricted. The 30 vocabulary entries are draft metadata.

1. Verify the public build, account/room API and browser flows available without unpublished assets. Keep the existing account, call and research routes.
2. Add a same-device conversation workspace with microphone transcription, editable text, region-appropriate TTS, explicit sign translation, replay, camera controls, accessible settings and session history. Reuse the original renderer and keep SignPlug opt-in. Label its output as unverified research signing.
3. Add worker-based whole-person landmarks and a trainable, bounded ISL phrase recognizer. Require an explicit clip boundary, licensed assets, signer-disjoint evaluation, an unknown class and human confirmation before speaking a prediction. Keep text available whenever a model or device is unavailable.
4. Verify interface and integration behavior independently of accuracy. Report model, licensing and deployment gaps against the brief. Production rollout requires rights-cleared generation assets and a sentence-translation system validated by Deaf ISL signers under realistic conditions.
