"""Check source/index/history for assets and credentials excluded from publication."""
import argparse
import json
from pathlib import Path
import re
import subprocess


BLOCKED_EXTENSIONS = {
    ".pth", ".pt", ".ckpt", ".safetensors", ".onnx", ".tflite", ".task",
    ".npz", ".npy", ".pkl", ".db", ".sqlite", ".sqlite3", ".mp4", ".webm", ".wav",
}
SECRET_PATTERNS = (
    re.compile(r"gh[pousr]_[A-Za-z0-9]{20,}"),
    re.compile(r"github_pat_[A-Za-z0-9_]{20,}"),
    re.compile(r"-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----"),
    re.compile(r"AKIA[A-Z0-9]{16}"),
)


def blocked_path(name):
    path = Path(name)
    parts = [part.lower() for part in path.parts]
    if path.suffix.lower() in BLOCKED_EXTENSIONS:
        return True
    if path.name.startswith(".env") and path.name != ".env.example":
        return True
    if any(part in {".local-assets", "restricted-assets", "motion-data", "rig-data", "recordings", "recorded-media", "captures", "e2e-artifacts"}
           or part.startswith("smpl") or part in {"signplug-data", "signplug-motion", "signplug-rig"}
           for part in parts):
        return True
    return (path.name.lower().startswith("hand_means")
            or path.name.lower() == "finalclothedmale.glb"
            or path.suffix.lower() in {".json", ".glb", ".gltf", ".vrm"}
            and any(word in name.lower() for word in ("signplug", "smpl", "hand_means")))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--git", default="git")
    parser.add_argument("--root", type=Path, default=Path(__file__).resolve().parents[1])
    args = parser.parse_args()

    def git(*arguments):
        return subprocess.check_output([args.git, "-C", str(args.root), *arguments], encoding="utf-8")

    failures = []
    try:
        names = [name for name in git("ls-files", "-z").split("\0") if name]
        for name in names:
            if blocked_path(name):
                failures.append("Excluded path is tracked: " + name)
                continue
            content = git("show", ":" + name)
            if any(pattern.search(content) for pattern in SECRET_PATTERNS):
                failures.append("Possible credential in tracked file: " + name)
            if name == ".env.example":
                for line in content.splitlines():
                    if line.strip() and not line.lstrip().startswith("#"):
                        value = line.split("=", 1)[1].strip() if "=" in line else ""
                        if not re.fullmatch(r"<[^<>]+>", value):
                            failures.append("Environment template contains a non-placeholder assignment")
            if name.endswith(".json"):
                data = json.loads(content)
                if isinstance(data, dict) and isinstance(data.get("frames"), list) and data["frames"]:
                    failures.append("Motion JSON payload is tracked: " + name)
        history_paths = set()
        for line in git("rev-list", "--objects", "--all").splitlines():
            fields = line.split(" ", 1)
            if len(fields) == 2:
                history_paths.add(fields[1])
        for name in sorted(history_paths):
            if blocked_path(name):
                failures.append("Excluded path exists in Git history: " + name)
    except (OSError, subprocess.CalledProcessError, UnicodeError, ValueError) as error:
        print("Public source audit could not complete: " + str(error))
        return 1
    if failures:
        for failure in failures:
            print(failure)
        return 1
    print(f"Public source audit passed: {len(names)} tracked files, {len(history_paths)} historical paths.")
    print("No excluded assets, active environment files, motion JSON, or common credential signatures found.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
