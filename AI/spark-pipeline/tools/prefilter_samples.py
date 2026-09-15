"""Shared local sample discovery and optional pinned-input verification."""
from hashlib import sha256
import json
from pathlib import Path
import platform
import zlib


def measurement_runtime() -> dict:
    """Compression bytes can differ across Python/zlib builds at equal levels."""
    return {
        "python": platform.python_version(),
        "zlib_compile": zlib.ZLIB_VERSION,
        "zlib_runtime": zlib.ZLIB_RUNTIME_VERSION,
        "gzip_level": 6,
    }


def collect_samples(input_dirs: list[Path], manifest: Path | None = None) -> list[Path]:
    paths: dict[str, Path] = {}
    checksums: dict[str, str] = {}
    for folder in input_dirs:
        if not folder.is_dir():
            raise ValueError(f"SAMPLE_DIRECTORY_NOT_FOUND:{folder}")
        for path in sorted(folder.glob("*.zip")):
            checksum = sha256(path.read_bytes()).hexdigest()
            if path.name in checksums and checksums[path.name] != checksum:
                raise ValueError(f"SAMPLE_ARCHIVE_CONFLICT:{path.name}")
            paths[path.name], checksums[path.name] = path, checksum
    if not paths:
        raise ValueError("NO_SAMPLE_ARCHIVES")
    if manifest is not None:
        records = json.loads(manifest.read_text(encoding="utf-8"))["archives"]
        expected = {item["name"]: item["sha256"] for item in records}
        if len(expected) != len(records):
            raise ValueError("SAMPLE_MANIFEST_DUPLICATE_NAME")
        if expected != checksums:
            raise ValueError("SAMPLE_MANIFEST_MISMATCH")
    return [paths[name] for name in sorted(paths)]
