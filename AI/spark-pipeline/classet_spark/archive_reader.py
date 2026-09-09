"""ZIP boundary for GDELT archives.

Spark does not split ZIP members.  Each binary input file is therefore one
partition item, unpacked here; all column parsing and filtering happens later
with Spark SQL expressions.
"""

from __future__ import annotations

from hashlib import md5
from io import BytesIO
from pathlib import PurePosixPath
from typing import Iterable, Iterator
from zipfile import BadZipFile, ZipFile


def unzip_partition(rows: Iterable[object]) -> Iterator[tuple[str, str, str, int, str, str]]:
    """Yield path, archive, checksum, row number, raw line, archive error."""
    for row in rows:
        path = str(row.path)
        archive = PurePosixPath(path.replace("\\", "/")).name
        content = bytes(row.content)
        checksum = md5(content).hexdigest()
        try:
            with ZipFile(BytesIO(content)) as bundle:
                members = [item for item in bundle.namelist() if not item.endswith("/")]
                if len(members) != 1:
                    yield path, archive, checksum, 0, "", f"ZIP_MEMBER_COUNT:{len(members)}"
                    continue
                with bundle.open(members[0]) as handle:
                    for row_number, raw in enumerate(handle, start=1):
                        yield (
                            path,
                            archive,
                            checksum,
                            row_number,
                            raw.decode("utf-8", errors="replace").rstrip("\r\n"),
                            "",
                        )
        except (BadZipFile, OSError, RuntimeError) as exc:
            yield path, archive, checksum, 0, "", f"ZIP_ERROR:{type(exc).__name__}"
