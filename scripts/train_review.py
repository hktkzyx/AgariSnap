"""Train the optional, CPU-only second opinion on individual tile crops.

Use the Wilson Anthony archive, with Jon Chan's Roboflow labels (CC BY 4.0).
Do not copy the training archive, derived crops or weights into version control.
"""

import argparse
import csv
import json
import random
from collections import Counter, defaultdict
from hashlib import sha256
from pathlib import Path
from zipfile import ZipFile

import numpy as np
from PIL import Image


def tile(name):
    if name[0].isdigit():
        if name[1] in "BCD":
            return name[0] + {"B": "s", "C": "m", "D": "p"}[name[1]]
        return None
    if name in ["EW", "SW", "WW", "NW", "WD", "GD", "RD"]:
        return str(["EW", "SW", "WW", "NW", "WD", "GD", "RD"].index(name) + 1) + "z"


CLASSES = [f"{n}{s}" for n in range(1, 10) for s in "mpsz" if n <= 7 or s != "z"]


def source(name):
    return name.split(".rf.")[0].rsplit("_", 1)[0]


def prepare(archive, output):
    frozen = Path(__file__).resolve().parents[1] / "docs/experiments/public-hands.csv"
    with frozen.open() as file:
        held = list(csv.DictReader(file))
        hashes = {r["sha256"] for r in held}
    hands = [Counter(CLASSES.index(r["tiles"][i : i + 2]) for i in range(0, 28, 2)) for r in held]
    z = ZipFile(archive)
    avoid = set()
    for name in z.namelist():
        if name.endswith(".jpg") and sha256(z.read(name)).hexdigest() in hashes:
            avoid.add(source(Path(name).name))
    if len(avoid) != len(hashes):
        raise ValueError("Frozen image set does not match archive")
    data = json.loads(z.read("train/_annotations.coco.json"))
    labels = {a["id"]: tile(a["name"]) for a in data["categories"]}
    boxes = defaultdict(list)
    for a in data["annotations"]:
        code = labels[a["category_id"]]
        if code:
            boxes[a["image_id"]].append((a["bbox"], CLASSES.index(code)))
    images, targets, groups = [], [], []
    counts = Counter()
    for item in data["images"]:
        name = item["file_name"]
        group = source(name)
        items = boxes[item["id"]]
        # Also exclude other photos sharing at least ten tiles with any held-out hand.
        if group in avoid or not items or counts[group] >= 1:
            continue
        faces = Counter(i for _, i in items)
        if len(items) <= 20 and any((faces & h).total() >= 10 for h in hands):
            continue
        counts[group] += 1
        with Image.open(z.open("train/" + name)) as photo:
            for (x, y, w, h), code in items:
                if w < 13 or not 0.45 <= w / h <= 1.05:
                    continue
                crop = photo.crop((round(x), round(y), round(x + w), round(y + h)))
                images.append(
                    np.asarray(crop.convert("RGB").resize((28, 36), Image.Resampling.BILINEAR))
                )
                targets.append(code)
                groups.append(group)
    print("Training pool", len(set(groups)), len(images), Counter(targets), flush=True)
    np.savez(
        output,
        images=np.array(images),
        targets=np.array(targets),
        groups=np.array(groups),
    )


def train(data, destination, epochs):
    import torch
    from torch import nn
    from torch.nn import functional as F

    torch.manual_seed(43)
    torch.set_num_threads(2)
    random.seed(43)
    pool = np.load(data)
    x = torch.from_numpy(pool["images"]).permute(0, 3, 1, 2).float() / 255
    y = torch.from_numpy(pool["targets"])
    validate = torch.tensor(
        [int(sha256(v.encode()).hexdigest()[:4], 16) % 12 == 0 for v in pool["groups"]]
    )
    train_ids = torch.where(~validate)[0]
    check_ids = torch.where(validate)[0]
    print("Train / holdout", len(train_ids), len(check_ids), flush=True)

    def conv(a, b):
        return nn.Sequential(
            nn.Conv2d(a, b, 3, padding=1, bias=False), nn.BatchNorm2d(b), nn.ReLU()
        )

    model = nn.Sequential(
        conv(3, 16),
        nn.MaxPool2d(2),
        conv(16, 32),
        conv(32, 32),
        nn.MaxPool2d(2),
        conv(32, 48),
        conv(48, 64),
        nn.MaxPool2d(2),
        nn.Flatten(),
        nn.Linear(64 * 4 * 3, 96),
        nn.ReLU(),
        nn.Dropout(0.2),
        nn.Linear(96, len(CLASSES)),
    ).to(memory_format=torch.channels_last)
    optimizer = torch.optim.AdamW(model.parameters(), lr=0.003)
    schedule = torch.optim.lr_scheduler.CosineAnnealingLR(optimizer, epochs)
    best = 0
    for epoch in range(epochs):
        model.train()
        for ids in train_ids[torch.randperm(len(train_ids))].split(128):
            inputs = x[ids]
            # Small framing errors and lighting variation, keeping tile orientation.
            theta = torch.eye(2, 3)[None] + (torch.rand(len(ids), 2, 3) - 0.5) * 0.28
            grid = F.affine_grid(theta, inputs.size(), align_corners=False)
            inputs = F.grid_sample(inputs, grid, padding_mode="border", align_corners=False)
            inputs = (
                inputs * (0.72 + 0.53 * torch.rand(len(ids), 3, 1, 1))
                + 0.04 * torch.randn_like(inputs)
            ).clamp(0, 1)
            optimizer.zero_grad()
            loss = F.cross_entropy(model(inputs), y[ids])
            loss.backward()
            optimizer.step()
        schedule.step()
        model.eval()
        with torch.no_grad():
            predicted = torch.cat([model(x[ids]).argmax(1) for ids in check_ids.split(128)])
            accuracy = (predicted == y[check_ids]).float().mean().item()
            print(epoch + 1, round(accuracy, 5), flush=True)
            if accuracy > best:
                best = accuracy
                torch.onnx.export(
                    model,
                    x[:2],
                    destination,
                    opset_version=17,
                    input_names=["tiles"],
                    output_names=["logits"],
                    dynamic_axes={"tiles": {0: "batch"}, "logits": {0: "batch"}},
                    dynamo=False,
                )


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("archive", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--epochs", type=int, default=28)
    args = parser.parse_args()
    dataset = args.output.with_suffix(".npz")
    if not dataset.exists():
        prepare(args.archive, dataset)
    train(dataset, args.output, args.epochs)
