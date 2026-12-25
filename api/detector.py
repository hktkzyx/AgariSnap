"""Single-row detector. Run once per crop and twice at a larger tile scale."""

from dataclasses import dataclass
from hashlib import sha256
from pathlib import Path

import numpy as np
import onnxruntime as ort
from PIL import Image

DIGEST = "e810bd3017181b5ed60696bbe23148a8750b1654a25567818fbf0a336c6cffe0"
VERSION = "yolo26n-e810bd30-r2"
LABELS = [f"{n}{s}" for n in range(1, 10) for s in "mpsz" if n <= 7 or s != "z"]
LABELS += ["unknown", "0m", "0p", "0s"]
SIZE = 640


@dataclass
class Hit:
    box: tuple[float, float, float, float]
    scores: dict[str, float]

    @property
    def center(self):
        return (self.box[0] + self.box[2]) / 2

    @property
    def best(self):
        return max(self.scores, key=self.scores.get)

    def iou(self, other):
        l1, t1, r1, b1 = self.box
        l2, t2, r2, b2 = other.box
        intersection = max(0, min(r1, r2) - max(l1, l2)) * max(0, min(b1, b2) - max(t1, t2))
        union = (r1 - l1) * (b1 - t1) + (r2 - l2) * (b2 - t2) - intersection
        return intersection / union if union else 0


def nms(hits):
    kept = []
    for hit in sorted(hits, key=lambda a: -a.scores[a.best]):
        if all(hit.iou(k) < 0.45 for k in kept):
            kept.append(hit)
    return sorted(kept, key=lambda h: h.center)


def merge(whole: list[Hit], local: list[Hit]) -> list[dict]:
    # Match by overlap, never zip by index. One missed tile must not shift its neighbours.
    pending = list(local)
    pairs = []
    for a in whole:
        b = max(pending, key=a.iou, default=None)
        if b and a.iou(b) >= 0.27:
            pending.remove(b)
            pairs.append((a, b))
        else:
            pairs.append((a, None))
    pairs.extend((b, None) for b in pending if all(b.iou(a) < 0.2 for a in whole))
    result = []
    for a, b in sorted(pairs, key=lambda pair: pair[0].center):
        flags = []
        scores = a.scores.copy()
        if b:
            if a.best != b.best:
                flags.append("disagreement")
            for name, value in b.scores.items():
                scores[name] = max(value, scores.get(name, 0))
        names = sorted(scores, key=scores.get, reverse=True)
        if (
            not b
            or names[0] == "unknown"
            or scores[names[0]] < 0.65
            or (len(names) > 1 and scores[names[0]] - scores[names[1]] < 0.12)
        ):
            flags.append("low_confidence")
        result.append(
            {
                "box": list(a.box),
                "candidates": [
                    {"tile": name, "score": round(scores[name], 5)} for name in names[:4]
                ],
                "flags": flags,
            }
        )
    return result


class Detector:
    version = VERSION

    def __init__(self, path: Path, review: Path | None = None):
        data = path.read_bytes()
        if sha256(data).hexdigest() != DIGEST:
            raise ValueError("unexpected detector version")
        options = ort.SessionOptions()
        options.intra_op_num_threads = 2
        options.inter_op_num_threads = 1
        self.session = ort.InferenceSession(data, options, providers=["CPUExecutionProvider"])
        self.input = self.session.get_inputs()[0].name
        self.review = None
        if review:
            weights = review.read_bytes()
            self.review = ort.InferenceSession(weights, options, providers=["CPUExecutionProvider"])
            self.version += "-" + sha256(weights).hexdigest()[:8]

    def detect(self, image: Image.Image, start=0.0, end=1.0) -> list[Hit]:
        x0, x1 = round(start * image.width), round(end * image.width)
        w, h = x1 - x0, image.height
        scale = SIZE / max(w, h)
        sw, sh = max(1, round(w * scale)), max(1, round(h * scale))
        left, top = (SIZE - sw) // 2, (SIZE - sh) // 2
        padded = Image.new("RGB", (SIZE, SIZE), (114, 114, 114))
        part = image.crop((x0, 0, x1, h))
        padded.paste(part.resize((sw, sh), Image.Resampling.BILINEAR), (left, top))
        tensor = np.asarray(padded, dtype=np.float32).transpose(2, 0, 1)[None] / 255
        rows = self.session.run(None, {self.input: tensor})[0][0].T
        filtered = rows[rows[:, 4:].max(axis=1) >= 0.25]
        hits = []
        for row in filtered:
            cx, cy, bw, bh = map(float, row[:4])
            x = (cx - left) / sw * w + x0
            y = (cy - top) / sh
            dx = bw / sw * w / 2
            dy = bh / sh / 2
            box = (
                max(0, x - dx) / image.width,
                max(0, y - dy),
                min(image.width, x + dx) / image.width,
                min(1, y + dy),
            )
            # A clipped, thin strip at the edge of a crop is not a complete tile.
            if (
                box[3] <= box[1]
                or (box[2] - box[0]) * image.width < (box[3] - box[1]) * image.height * 0.32
            ):
                continue
            scores = {
                LABELS[i]: float(row[4 + i]) for i in row[4:].argsort()[-2:] if row[4 + i] >= 0.05
            }
            hits.append(Hit(box, scores))
        return nms(hits)

    def __call__(self, image: Image.Image) -> list[dict]:
        whole = self.detect(image)
        left = [h for h in self.detect(image, 0, 0.6) if h.center < 0.5]
        right = [h for h in self.detect(image, 0.4, 1) if h.center >= 0.5]
        tiles = merge(whole, nms(left + right))
        if tiles and self.review:
            self.refine(image, tiles)
        return tiles

    def refine(self, image, tiles):
        batch = []
        for t in tiles:
            l, top, r, b = t["box"]
            crop = image.crop(
                (
                    int(l * image.width),
                    int(top * image.height),
                    int(np.ceil(r * image.width)),
                    int(np.ceil(b * image.height)),
                )
            )
            batch.append(np.asarray(crop.resize((28, 36), Image.Resampling.BILINEAR)))
        x = np.asarray(batch, dtype=np.float32).transpose(0, 3, 1, 2) / 255
        logits = self.review.run(None, {"tiles": x})[0]
        probs = np.exp(logits - logits.max(axis=1, keepdims=True))
        probs /= probs.sum(axis=1, keepdims=True)
        for t, p in zip(tiles, probs, strict=True):
            first = t["candidates"][0]["tile"]
            name = LABELS[p.argmax()]
            if first.replace("0", "5") == name:
                continue
            if "disagreement" not in t["flags"]:
                t["flags"].append("disagreement")
            # Review covers 34 basic faces only. Keep red/unknown decisions explicit.
            if first.startswith("0") or first == "unknown":
                continue
            scores = {c["tile"]: c["score"] for c in t["candidates"]}
            scores.setdefault(name, 0.0)
            for key in list(scores):
                scores[key] = round(
                    0.48 * scores[key] + 0.52 * float(p[LABELS.index(key.replace("0", "5"))])
                    if key in LABELS[:34]
                    else 0.48 * scores[key],
                    5,
                )
            t["candidates"] = [
                {"tile": k, "score": v} for k, v in sorted(scores.items(), key=lambda kv: -kv[1])
            ]
