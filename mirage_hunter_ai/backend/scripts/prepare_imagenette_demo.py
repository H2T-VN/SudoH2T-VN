"""Build the reviewed demo subset from the official Imagenette archive."""

import argparse
import csv
import re
import tarfile
from pathlib import Path, PurePosixPath
from tempfile import TemporaryDirectory

from PIL import Image, ImageOps

MANIFEST = Path(__file__).resolve().parents[2] / "datasets" / "imagenette-demo-92.csv"
DEMO_PATH = re.compile(r"images/[0-9]{3}_(n[0-9]{8})_(ILSVRC2012_val_[0-9]{8})\.png")


def prepare(archive, output):
    if output.exists():
        raise FileExistsError(f"Choose a new output directory: {output}")
    with MANIFEST.open(encoding="utf-8", newline="") as stream:
        rows = list(csv.DictReader(stream))
    pending = {}
    for row in rows:
        match = DEMO_PATH.fullmatch(row["image_filename"])
        if not match or match[1] != row["ground_truth_label"]:
            raise ValueError(f"Invalid demo manifest row: {row}")
        pending[tuple(match.groups())] = row["image_filename"]
    if len(rows) != 92 or len(pending) != len(rows):
        raise ValueError("Expected 92 distinct demo images")

    output.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=output.parent) as workspace:
        staged = Path(workspace) / "dataset"
        (staged / "images").mkdir(parents=True)
        with tarfile.open(archive, "r|gz") as source:
            for member in source:
                path = PurePosixPath(member.name)
                if not member.isfile() or len(path.parts) < 3 or path.parts[-3] not in {"train", "val"}:
                    continue
                key = (path.parts[-2], path.stem)
                if key not in pending:
                    continue
                with source.extractfile(member) as image_stream, Image.open(image_stream) as image:
                    ImageOps.exif_transpose(image).convert("RGB").save(staged / pending.pop(key))
                if not pending:
                    break
        if pending:
            raise ValueError(f"Archive is missing {len(pending)} reviewed demo images")
        (staged / "labels.csv").write_bytes(MANIFEST.read_bytes())
        staged.rename(output)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path, help="Official Imagenette 160px tar.gz")
    parser.add_argument("output", type=Path, help="New dataset directory")
    args = parser.parse_args()
    prepare(args.archive, args.output)
