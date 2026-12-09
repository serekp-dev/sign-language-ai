"""Train and evaluate bounded ISL recognition on signer-disjoint landmark clips."""

import argparse
import json
from collections import Counter
from pathlib import Path

import torch
from torch.nn import functional as F
from torch.utils.data import DataLoader, TensorDataset

from api.sequence import SCHEMA, UNKNOWN, PhraseModel, classify, encode
from api.studio import Clip

SPLITS = ("train", "validation", "test")


def load_datasets(manifest):
    entries = json.loads(manifest.read_text(encoding="utf-8"))
    if not isinstance(entries, list) or not entries:
        raise ValueError("Expected a non-empty list of clip records.")
    signers, seen = {}, set()
    examples = {name: [] for name in SPLITS}
    for record in entries:
        file = (manifest.parent / record["clip"]).resolve()
        split, signer, label = record["split"], record["signer"], record["label"]
        if split not in SPLITS or not isinstance(signer, str) or not signer.strip():
            raise ValueError("Every clip needs a valid split and a pseudonymous signer ID.")
        if not isinstance(label, str) or not 0 < len(label.strip()) <= 160 or label != label.strip():
            raise ValueError("Every clip needs a phrase label or the unknown label.")
        if signers.setdefault(signer, split) != split or file in seen:
            raise ValueError("A signer crossed splits, or a clip path was duplicated.")
        seen.add(file)
        clip = json.loads(file.read_text(encoding="utf-8"))
        if clip.get("schema") != SCHEMA:
            raise ValueError(f"Incompatible feature schema in {file.name}.")
        examples[split].append((encode(Clip.model_validate(clip).frames), label))
    label_sets = [{label for _, label in group} for group in examples.values()]
    labels = [UNKNOWN, *sorted(label_sets[0] - {UNKNOWN})]
    if not 2 <= len(labels) <= 500 or any(group != set(labels) for group in label_sets):
        raise ValueError("Each split must cover the unknown class and the same 1–499 known phrases.")
    classes = {label: index for index, label in enumerate(labels)}
    datasets = {
        split: TensorDataset(torch.stack([frame for frame, _ in group]),
                             torch.tensor([classes[label] for _, label in group]))
        for split, group in examples.items()
    }
    return datasets, labels, Counter(signers.values())


@torch.inference_mode()
def evaluate(model, loader, labels, device, threshold, margin):
    model.eval()
    matrix = torch.zeros((len(labels), len(labels)), dtype=torch.int64)
    for clips, targets in loader:
        probabilities = model(clips.to(device)).softmax(dim=-1).cpu()
        predictions, _ = classify(probabilities, threshold, margin)
        pairs = targets * len(labels) + predictions
        matrix += torch.bincount(pairs, minlength=matrix.numel()).reshape(matrix.shape)
    correct, totals, assigned = matrix.diag(), matrix.sum(dim=1), matrix.sum(dim=0)
    per_class = []
    for index, label in enumerate(labels):
        tp, actual, predicted = int(correct[index]), int(totals[index]), int(assigned[index])
        per_class.append({
            "label": label, "clips": actual, "precision": tp / max(1, predicted),
            "recall": tp / actual, "f1": 2 * tp / (actual + predicted),
        })
    return {
        "clips": int(matrix.sum()), "accuracy": int(correct.sum()) / int(matrix.sum()),
        "macro_f1": sum(item["f1"] for item in per_class) / len(labels),
        "unknown_false_accept_rate": int(matrix[0, 1:].sum()) / int(totals[0]),
        "known_rejected_as_unknown_rate": int(matrix[1:, 0].sum()) / int(totals[1:].sum()),
        "confusion_matrix": matrix.tolist(), "per_class": per_class,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("manifest", type=Path)
    parser.add_argument("checkpoint", type=Path)
    parser.add_argument("report", type=Path)
    parser.add_argument("--epochs", type=int, default=30)
    parser.add_argument("--batch-size", type=int, default=32)
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--threshold", type=float, default=0.75)
    parser.add_argument("--margin", type=float, default=0.20)
    parser.add_argument("--device", choices=["cpu", "cuda"], default="cpu")
    args = parser.parse_args()
    if not (args.epochs > 0 and args.batch_size > 0 and 0.5 <= args.threshold <= 1 and 0 <= args.margin <= 1):
        parser.error("Use positive epochs and batch size, threshold in [0.5, 1] and margin in [0, 1].")
    if len({path.resolve() for path in (args.manifest, args.checkpoint, args.report)}) != 3:
        parser.error("Manifest, checkpoint and report must be different files.")
    if args.checkpoint.exists() or args.report.exists():
        parser.error("Choose new paths for the checkpoint and report.")

    torch.manual_seed(args.seed)
    device = torch.device(args.device)
    datasets, labels, signers = load_datasets(args.manifest)
    loaders = {
        split: DataLoader(dataset, batch_size=args.batch_size, shuffle=(split == "train"))
        for split, dataset in datasets.items()
    }
    targets = datasets["train"].tensors[1]
    weights = torch.bincount(targets, minlength=len(labels)).float().reciprocal().to(device)
    model = PhraseModel(len(labels)).to(device)
    optimizer = torch.optim.AdamW(model.parameters(), lr=0.001)
    best = None
    for epoch in range(1, args.epochs + 1):
        model.train()
        for clips, targets in loaders["train"]:
            optimizer.zero_grad()
            loss = F.cross_entropy(model(clips.to(device)), targets.to(device), weight=weights)
            loss.backward()
            optimizer.step()
        valid = evaluate(model, loaders["validation"], labels, device, args.threshold, args.margin)
        if best is None or valid["macro_f1"] > best["validation"]["macro_f1"]:
            state = {key: value.detach().cpu().clone() for key, value in model.state_dict().items()}
            best = {"epoch": epoch, "validation": valid, "state": state}
        print(f"Epoch {epoch:02d}: validation macro F1 {valid['macro_f1']:.3f}")

    model.load_state_dict(best["state"])
    test = evaluate(model, loaders["test"], labels, device, args.threshold, args.margin)
    torch.save({
        "schema": SCHEMA, "labels": labels, "state": best["state"],
        "threshold": args.threshold, "minimum_margin": args.margin,
    }, args.checkpoint)
    report = {
        "schema": SCHEMA, "labels": labels, "seed": args.seed, "torch": str(torch.__version__),
        "batch_size": args.batch_size, "epochs": args.epochs, "device": args.device,
        "threshold": args.threshold, "minimum_margin": args.margin,
        "signers_per_split": dict(signers), "epoch": best["epoch"],
        "validation": best["validation"], "test": test,
    }
    with args.report.open("x", encoding="utf-8") as output:
        json.dump(report, output, indent=2, ensure_ascii=False)
        output.write("\n")


if __name__ == "__main__":
    main()
