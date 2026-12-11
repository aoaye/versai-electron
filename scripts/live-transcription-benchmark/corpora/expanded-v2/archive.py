"""Pack or restore the pinned public ASR development corpus. Uses Python 3.11+."""
import argparse
import hashlib
import json
import tarfile
import tempfile
from pathlib import Path

MANIFEST = Path(__file__).with_name("manifest-expanded-v2.jsonl")
PREFIX = "versai-transcription-corpus"
rows = [json.loads(line) for line in MANIFEST.read_text().splitlines()]
members = {row["audio"]: row["sha256"] for row in rows}
members[MANIFEST.name] = hashlib.sha256(MANIFEST.read_bytes()).hexdigest()


def verify(root):
    for relative, expected in members.items():
        path = (root / relative).resolve()
        if not path.is_relative_to(root.resolve()):
            raise ValueError(f"Outside corpus directory: {relative}")
        with path.open("rb") as file:
            if hashlib.file_digest(file, "sha256").hexdigest() != expected:
                raise ValueError(f"Checksum mismatch: {relative}")


def pack(root, archive):
    verify(root)
    with tempfile.TemporaryDirectory(dir=archive.parent) as temp:
        result = Path(temp) / "audio.tar.gz"
        with tarfile.open(result, "w:gz", compresslevel=4) as output:
            for relative in members:
                output.add(root / relative, arcname=f"{PREFIX}/{relative}", recursive=False)
        if archive.exists():
            raise FileExistsError(archive)
        result.rename(archive)


def restore(archive, root):
    if root.exists():
        raise FileExistsError(root)
    with tempfile.TemporaryDirectory(dir=root.parent) as temp:
        staged = Path(temp) / PREFIX
        expected = {f"{PREFIX}/{relative}" for relative in members}
        with tarfile.open(archive, "r|gz") as source:
            for member in source:
                if member.name not in expected or not member.isfile():
                    raise ValueError(f"Unexpected archive member: {member.name}")
                expected.remove(member.name)
                source.extract(member, temp, filter="data")
        verify(staged)
        staged.rename(root)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=["pack", "restore", "verify"])
    parser.add_argument("root", type=Path)
    parser.add_argument("archive", type=Path, nargs="?")
    args = parser.parse_args()
    if args.action == "verify":
        verify(args.root)
    elif args.archive is None:
        parser.error("pack and restore require an archive path")
    elif args.action == "pack":
        pack(args.root, args.archive)
    else:
        restore(args.archive, args.root)
    print(f"{args.action}: {len(rows)} clips, {sum(row['duration_seconds'] for row in rows)/60:.2f} minutes")
