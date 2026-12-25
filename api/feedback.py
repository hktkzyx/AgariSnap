"""Opt-in photo corrections. Only the local operator can read, export or delete samples."""

import argparse
import math
import os
import sqlite3
import sys
from contextlib import closing
from hashlib import sha256
from io import BytesIO
from pathlib import Path
from typing import Annotated, Literal
from zipfile import ZipFile

from PIL import Image
from pydantic import BaseModel, ConfigDict, Field, model_validator

Face = Annotated[str, Field(pattern=r"^(?:[0-9][mps]|[1-7]z)$")]
Fraction = Annotated[float, Field(ge=0, le=1, allow_inf_nan=False)]
MAX_DB_BYTES = 1024**3


class Record(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)


class Candidate(Record):
    tile: Face | Literal["unknown"]
    score: Fraction


class Reading(Record):
    box: tuple[Fraction, Fraction, Fraction, Fraction]
    candidates: list[Candidate] = Field(min_length=1, max_length=5)
    flags: list[Literal["low_confidence", "disagreement"]] = Field(max_length=2)

    @model_validator(mode="after")
    def check_reading(self):
        l, top, r, b = self.box
        if l >= r or top >= b:
            raise ValueError("invalid box")
        if any(a.score < b.score for a, b in zip(self.candidates, self.candidates[1:])):
            raise ValueError("invalid candidate order")
        return self


class Edit(Record):
    kind: Literal["replace", "confirm", "remove", "insert"]
    # Original zero-based detection index, or the next detection after a missing tile.
    index: int = Field(ge=0)
    tile: Face | None = None


class Sample(Record):
    schema_version: Literal[1]
    request_id: str = Field(pattern=r"^[a-zA-Z0-9_-]{1,64}$")
    model_version: str = Field(pattern=r"^[a-zA-Z0-9_.-]{1,96}$")
    tiles: list[Reading] = Field(min_length=1, max_length=40)
    edits: list[Edit] = Field(min_length=1, max_length=54)

    @model_validator(mode="after")
    def check_edits(self):
        seen = set()
        last = 0
        for t in self.tiles:
            center = (t.box[0] + t.box[2]) / 2
            if center < last:
                raise ValueError("invalid detection order")
            last = center
        for edit in self.edits:
            i = edit.index
            if (edit.kind == "remove") != (edit.tile is None):
                raise ValueError("invalid tile for edit")
            if edit.kind == "insert" and i <= len(self.tiles):
                continue
            if i >= len(self.tiles) or i in seen:
                raise ValueError("invalid detection index")
            seen.add(i)
            first = self.tiles[i].candidates[0].tile
            if edit.kind == "confirm" and (edit.tile != first or not self.tiles[i].flags):
                raise ValueError("invalid confirmation")
            if edit.kind == "replace" and edit.tile == first:
                raise ValueError("unchanged detection")
        return self


def database(path: Path):
    db = sqlite3.connect(path, timeout=2)
    db.execute("PRAGMA secure_delete=ON")
    page_size = db.execute("PRAGMA page_size").fetchone()[0]
    db.execute(f"PRAGMA max_page_count={MAX_DB_BYTES // page_size}")
    db.execute("""CREATE TABLE IF NOT EXISTS samples (
        request_id TEXT PRIMARY KEY,
        saved_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        digest TEXT UNIQUE NOT NULL,
        annotation TEXT NOT NULL,
        jpeg BLOB NOT NULL
    )""")
    return db


def save(path: Path, sample: Sample, pixels: Image.Image) -> bool:
    # Re-encode the pixels so embedded metadata and trailing bytes never reach storage.
    image = BytesIO()
    pixels.info.clear()
    pixels.save(image, "JPEG", quality=96, subsampling=0)
    digest = sha256(image.getbuffer())
    digest.update(sample.model_dump_json(exclude={"request_id"}).encode())
    with closing(database(path)) as db, db:
        result = db.execute(
            """INSERT INTO samples(request_id, digest, annotation, jpeg)
               VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING""",
            (sample.request_id, digest.hexdigest(), sample.model_dump_json(), image.getbuffer()),
        )
        return result.rowcount == 1


def export(db, output, ident=None):
    rows = db.execute(
        """SELECT annotation, jpeg FROM samples
           WHERE ? IS NULL OR request_id=? ORDER BY rowid""",
        (ident, ident),
    )
    with ZipFile(output, "w") as archive:
        for annotation, jpeg in rows:
            sample = Sample.model_validate_json(annotation)
            prefix = sample.request_id + "/"
            archive.writestr(prefix + "hand.jpg", jpeg)
            archive.writestr(prefix + "sample.json", annotation)
            with Image.open(BytesIO(jpeg)) as image:
                for edit in sample.edits:
                    if edit.kind == "insert":
                        continue  # Missing detections require a human to draw the box.
                    l, top, r, b = sample.tiles[edit.index].box
                    rect = (
                        int(l * image.width),
                        int(top * image.height),
                        math.ceil(r * image.width),
                        math.ceil(b * image.height),
                    )
                    crop = BytesIO()
                    image.crop(rect).save(crop, "PNG")
                    archive.writestr(prefix + f"tile_{edit.index}.png", crop.getvalue())


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=["list", "export", "delete"])
    parser.add_argument("request_id", nargs="?")
    args = parser.parse_args()
    ident = args.request_id
    if args.action == "delete" and not ident:
        parser.error("delete requires one request_id")
    with closing(database(Path(os.environ["AGARISNAP_FEEDBACK_DB"]))) as db, db:
        if (
            ident
            and not db.execute("SELECT 1 FROM samples WHERE request_id=?", (ident,)).fetchone()
        ):
            parser.error("unknown request_id")
        if args.action == "delete":
            db.execute("DELETE FROM samples WHERE request_id=?", (ident,))
        elif args.action == "export":
            export(db, sys.stdout.buffer, ident)
        else:
            print("Saved (UTC)          Request ID / model / changes (zero-based)")
            for saved_at, data in db.execute(
                """SELECT saved_at, annotation FROM samples
                   WHERE ? IS NULL OR request_id=? ORDER BY rowid DESC""",
                (ident, ident),
            ):
                sample = Sample.model_validate_json(data)
                changes = []
                for edit in sample.edits:
                    old = (
                        "-"
                        if edit.kind == "insert"
                        else sample.tiles[edit.index].candidates[0].tile
                    )
                    changes.append(f"{edit.kind}[{edit.index}] {old}->{edit.tile or '-'}")
                print(saved_at, sample.request_id, sample.model_version, *changes)


if __name__ == "__main__":
    main()
