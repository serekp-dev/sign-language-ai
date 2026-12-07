"""Personal and educational ISL recognition demo, based on Piyush Rawat's v8 model.

Model and feature recipe: https://github.com/Piyush-Rwt/ISL-RECOGNITION
Copyright (c) 2026 Piyush Rawat. See models/LICENSE.
"""
from functools import lru_cache
from pathlib import Path
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

router = APIRouter()
CLASSES = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ"
TIPS = (4, 8, 12, 16, 20)
JOINTS = tuple((base + offset, base + offset + 1, base + offset + 2)
               for base in (1, 5, 9, 13, 17) for offset in (0, 1))
Coordinate = Annotated[float, Field(allow_inf_nan=False, ge=-10, le=10)]
Hand = tuple[tuple[Coordinate, Coordinate, Coordinate], ...]


class Landmarks(BaseModel):
    right: Annotated[Hand, Field(min_length=21, max_length=21)]
    left: Annotated[Hand, Field(min_length=21, max_length=21)] | None = None


@lru_cache(maxsize=1)
def load_model():
    import torch
    from torch import nn

    layers = []
    for width_in, width_out in zip((180, 512, 512, 256, 128), (512, 512, 256, 128, 64)):
        layers.extend([nn.Linear(width_in, width_out), nn.BatchNorm1d(width_out),
                       nn.ReLU()])
        if width_out != 64:
            layers.append(nn.Dropout())
    layers.append(nn.Linear(64, len(CLASSES)))
    model = nn.Module()
    model.net = nn.Sequential(*layers)
    checkpoint = Path(__file__).resolve().parents[1] / "models" / "alphabet_mlp_v8.pth"
    model.load_state_dict(torch.load(checkpoint, map_location="cpu", weights_only=True))
    return model.net.eval()


def features(points):
    import numpy as np

    if points is None:
        return np.zeros(90, dtype=np.float32)
    hand = np.asarray(points, dtype=np.float32)
    hand = hand - hand[0]
    scale = np.linalg.norm(hand[9])
    if scale <= 1e-6:
        return np.zeros(90, dtype=np.float32)
    hand /= scale
    angles = []
    for a, b, c in JOINTS:
        first, second = hand[a] - hand[b], hand[c] - hand[b]
        denom = np.linalg.norm(first) * np.linalg.norm(second)
        angles.append(np.arccos(np.clip(np.dot(first, second) / denom, -1, 1))
                      if denom > 1e-12 else 0)
    distances = [np.linalg.norm(hand[first] - hand[second])
                 for i, first in enumerate(TIPS) for second in TIPS[i + 1:]]
    thumbs = [np.linalg.norm(hand[4] - hand[tip]) for tip in TIPS[1:]]
    normal = np.cross(hand[5], hand[17])
    length = np.linalg.norm(normal)
    if length > 1e-6:
        normal /= length
    else:
        normal.fill(0)
    return np.concatenate((hand.ravel(), angles, distances, thumbs, normal)).astype(np.float32)


@router.post("/v1/recognition/alphabet")
def predict(body: Landmarks):
    try:
        import numpy as np
        import torch
        model = load_model()
    except (ImportError, FileNotFoundError) as error:
        raise HTTPException(503, "Install the local recognition dependencies and model") from error
    right = features(body.right)
    if not right.any():
        return {"prediction": None, "score": 0.0}
    frame = np.concatenate((right, features(body.left)))
    with torch.inference_mode():
        probabilities = model(torch.from_numpy(frame[None, :])).softmax(dim=1)[0]
        values, indices = probabilities.topk(2)
    score, next_score = values.tolist()
    label = CLASSES[indices[0].item()] if score >= 0.70 and score - next_score >= 0.20 else None
    return {"prediction": label, "score": round(score, 3)}

