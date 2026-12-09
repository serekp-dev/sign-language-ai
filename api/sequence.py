"""Versioned temporal phrase model shared by training and runtime."""

from functools import lru_cache
from threading import Lock

import torch
from torch import nn
from torch.nn import functional as F

from api.studio import FEATURES

SCHEMA = "isl-holistic-v1"
STEPS = 48
UNKNOWN = "__unknown__"
_load_lock = Lock()


def encode(frames):
    clip = torch.as_tensor(frames, dtype=torch.float32)
    return F.interpolate(clip.T.unsqueeze(0), size=STEPS, mode="linear",
                         align_corners=True).squeeze(0).T.contiguous()


class PhraseModel(nn.Module):
    def __init__(self, classes):
        super().__init__()
        self.project = nn.Sequential(nn.Linear(FEATURES, 96), nn.LayerNorm(96), nn.GELU())
        self.temporal = nn.GRU(96, 96, batch_first=True, bidirectional=True)
        self.classify = nn.Linear(192, classes)

    def forward(self, features):
        _, state = self.temporal(self.project(features))
        return self.classify(torch.cat((state[0], state[1]), dim=-1))


def classify(probabilities, threshold, minimum_margin):
    values, indices = probabilities.topk(2, dim=-1)
    scores = values[..., 0]
    accepted = (scores >= threshold) & (scores - values[..., 1] >= minimum_margin)
    return indices[..., 0].where(accepted, 0), scores


@lru_cache(maxsize=1)
def load_checkpoint(path, modified_ns):
    bundle = torch.load(path, map_location="cpu", weights_only=True)
    if not isinstance(bundle, dict) or bundle.get("schema") != SCHEMA:
        raise ValueError("Incompatible landmark schema")
    labels = bundle.get("labels")
    if (not isinstance(labels, list) or not 2 <= len(labels) <= 500 or
        labels[0] != UNKNOWN or not all(
            isinstance(label, str) and label.strip() == label and 0 < len(label) <= 160
            for label in labels
        ) or len(set(labels)) != len(labels)):
        raise ValueError("Invalid phrase labels")
    threshold = bundle.get("threshold")
    margin = bundle.get("minimum_margin")
    if not isinstance(threshold, (int, float)) or not 0.5 <= threshold <= 1:
        raise ValueError("Invalid phrase threshold")
    if not isinstance(margin, (int, float)) or not 0 <= margin <= 1:
        raise ValueError("Invalid phrase margin")
    state = bundle.get("state")
    if not isinstance(state, dict):
        raise ValueError("Missing model state")
    model = PhraseModel(len(labels))
    model.load_state_dict(state)
    return model.eval(), labels, threshold, margin


def predict(path, frames):
    with _load_lock:
        model, labels, threshold, margin = load_checkpoint(path, path.stat().st_mtime_ns)
    with torch.inference_mode():
        probabilities = model(encode(frames)[None]).softmax(dim=-1)
        if not probabilities.isfinite().all():
            raise ValueError("Invalid model scores")
        index, score = classify(probabilities, threshold, margin)
    return labels[index.item()] if index.item() else None, round(score.item(), 3)
