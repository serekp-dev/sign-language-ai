import json
import sys

import pytest
from fastapi.testclient import TestClient

torch = pytest.importorskip("torch")

from api.sequence import SCHEMA, UNKNOWN, classify, predict
from scripts.train_isl_phrases import main


def test_threshold_margin_and_unknown_class():
    scores = torch.tensor([[0.11, 0.83, 0.06], [0.09, 0.46, 0.45], [0.91, 0.07, 0.02]])
    labels, _ = classify(scores, 0.75, 0.20)
    assert labels.tolist() == [1, 0, 0]
    labels, _ = classify(torch.tensor([[0.01, 0.52, 0.47]]), 0.50, 0.20)
    assert labels.tolist() == [0]


def test_train_evaluate_and_reload_synthetic_clip(tmp_path, monkeypatch):
    from api.studio import FEATURES, MIN_FRAMES

    torch.set_num_threads(1)
    manifest = tmp_path / "manifest.json"
    model = tmp_path / "recognizer.pt"
    report = tmp_path / "report.json"
    entries = []
    for index, split in enumerate(("train", "validation", "test")):
        for class_index, label in enumerate((UNKNOWN, "Synthetic test phrase")):
            clip = tmp_path / f"{index}-{class_index}.json"
            frames = [[0.3 * class_index + step / 100 + index / 1000] * FEATURES for step in range(MIN_FRAMES)]
            clip.write_text(json.dumps({"schema": SCHEMA, "frames": frames}), encoding="utf-8")
            entries.append({"clip": clip.name, "split": split, "signer": str(index), "label": label})
    manifest.write_text(json.dumps(entries), encoding="utf-8")
    monkeypatch.setattr(sys, "argv", ["train", str(manifest), str(model), str(report), "--epochs", "1"])
    main()
    results = json.loads(report.read_text(encoding="utf-8"))
    assert results["test"]["clips"] == 2
    assert results["signers_per_split"] == {"train": 1, "validation": 1, "test": 1}
    phrase, score = predict(model, frames)
    assert phrase in (None, "Synthetic test phrase")
    assert 0 <= score <= 1
    from api.main import app

    monkeypatch.setenv("STUDIO_SEQUENCE_MODEL", str(model))
    with TestClient(app) as client:
        response = client.post("/v1/studio/recognize", json={"frames": frames})
        assert response.status_code == 200
        assert response.json()["text"] == phrase
        assert response.json()["score"] == score
