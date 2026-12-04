"""Download the demo ONNX bundle and demo dataset at container start (they are not committed to git).

Env:
  DEMO_BUNDLE_URL / DEMO_BUNDLE_SHA256    ZIP of the model bundle folder (model_manifest.json at its root or in one folder)
  DEMO_DATASET_URL / DEMO_DATASET_SHA256  ZIP of images/ + labels.csv
  MIRAGEHUNTER_ARTIFACT_DIR / MIRAGEHUNTER_DATASET_DIR  where to extract (skipped if already populated)
A SHA256 mismatch aborts the download; the backend then starts without that demo item.
"""
import hashlib
import io
import os
import sys
import urllib.request
import zipfile
from pathlib import Path, PurePosixPath


def fetch(url: str, expected_sha: str | None, target: Path, marker: str) -> None:
    if (target / marker).exists():
        print(f"[fetch] {target} already populated")
        return
    print(f"[fetch] downloading {url}")
    with urllib.request.urlopen(url, timeout=120) as response:  # noqa: S310 - operator-provided URL
        data = response.read()
    digest = hashlib.sha256(data).hexdigest()
    if expected_sha and digest != expected_sha.lower():
        print(f"[fetch] SHA256 mismatch for {url}: got {digest}", file=sys.stderr)
        return
    archive = zipfile.ZipFile(io.BytesIO(data))
    names = [n for n in archive.namelist() if not n.endswith("/") and "__MACOSX" not in n]
    # Accept both layouts: marker at the archive root, or everything inside one top-level folder.
    strip = ""
    if marker not in names:
        tops = {PurePosixPath(n).parts[0] for n in names}
        if len(tops) == 1 and f"{next(iter(tops))}/{marker}" in names:
            strip = next(iter(tops)) + "/"
    target.mkdir(parents=True, exist_ok=True)
    for name in names:
        parts = PurePosixPath(name[len(strip):]).parts
        if not parts or ".." in parts or name.startswith("/"):
            raise ValueError(f"Unsafe entry in demo archive: {name}")
        destination = target.joinpath(*parts)
        destination.parent.mkdir(parents=True, exist_ok=True)
        destination.write_bytes(archive.read(name))
    print(f"[fetch] extracted {len(names)} files to {target} (sha256 {digest})")


def main() -> None:
    jobs = [("DEMO_BUNDLE_URL", "DEMO_BUNDLE_SHA256", "MIRAGEHUNTER_ARTIFACT_DIR", "model_manifest.json"),
            ("DEMO_DATASET_URL", "DEMO_DATASET_SHA256", "MIRAGEHUNTER_DATASET_DIR", "labels.csv")]
    for url_key, sha_key, dir_key, marker in jobs:
        url, target = os.environ.get(url_key), os.environ.get(dir_key)
        if not url or not target:
            continue
        try:
            fetch(url, os.environ.get(sha_key), Path(target), marker)
        except Exception as exc:  # noqa: BLE001 - never block server start
            print(f"[fetch] {url_key} failed: {exc}", file=sys.stderr)


if __name__ == "__main__":
    main()
