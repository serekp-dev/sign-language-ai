# Local research assets

The public source repository does not redistribute ML weight bundles. Setup installs dependencies without downloading these files. Existing local copies can remain in place and are ignored by Git and Docker.

| Asset | Local path | Source and restriction |
| --- | --- | --- |
| Alphabet/digit classifier | models/alphabet_mlp_v8.pth | [Piyush Rawat's ISL-RECOGNITION](https://github.com/Piyush-Rwt/ISL-RECOGNITION/tree/7da303e381592e0195bfb17327194b31a981bd70). Research/non-commercial only under the retained [license](LICENSE). Obtain the matching v8 checkpoint directly under those terms. |
| Hand detector/landmark bundle | apps/web/public/hand_landmarker.task | The local hash matches [Google's float16 version 1 bundle](https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task). Google's [hand-tracking model card](https://storage.googleapis.com/mediapipe-assets/Model%20Card%20Hand%20Tracking%20%28Lite_Full%29%20with%20Fairness%20Oct%202021.pdf) states Apache-2.0. License and source notices are retained in apps/web/public/licenses/. The binary remains excluded from Git/Docker by project policy. |

Known local reference SHA-256 values, recorded for reproducibility rather than as permission to redistribute:

```text
alphabet_mlp_v8.pth     0191b738fe6c987bbeba94a1e7a2666aea90a9088b9f0914f1db6e2bad9ce32b
hand_landmarker.task   fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1
```

Recognition needs both assets. The Python tests and production build work without them. The full browser workflow includes actual synthetic landmark inference and fails when its required assets are missing; it is not silently skipped. No recognition accuracy claim follows from a successful plumbing check.

For Docker research use, supply these files using explicit read-only mounts at /app/models/alphabet_mlp_v8.pth and /app/apps/web/dist/hand_landmarker.task. Do not copy them into a published image. Consult ../docs/asset-licenses.md before acquiring or distributing other assets.
