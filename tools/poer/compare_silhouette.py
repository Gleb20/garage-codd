"""Compare co-registered foreground masks of the same view."""
from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path

import cv2 as cv
import numpy as np
from PIL import Image


def load_mask(path):
    with Image.open(path) as image:
        if "A" in image.getbands() or "transparency" in image.info:
            channel = np.asarray(image.convert("RGBA").getchannel("A"))
        elif image.mode in ("1", "L"):
            channel = np.asarray(image.convert("L"))
        else:
            raise ValueError(f"{path}: provide alpha or a single-channel white-on-black mask")
    return channel > 128


def boundary(mask):
    kernel = cv.getStructuringElement(cv.MORPH_CROSS, (3, 3))
    interior = cv.erode(mask.astype("uint8"), kernel, borderType=cv.BORDER_CONSTANT, borderValue=0)
    return mask & ~interior.astype(bool)


def compare(reference, model, ignore=None):
    if reference.ndim != 2 or model.shape != reference.shape or (ignore is not None and ignore.shape != model.shape):
        raise ValueError("Masks must be 2D with identical resolution and framing, automatic fitting is disabled")
    valid = np.ones(reference.shape, dtype=bool) if ignore is None else ~ignore.astype(bool)
    ref, pred = reference.astype(bool), model.astype(bool)
    for mask in (ref, pred):
        if not (mask & valid).any() or not (~mask & valid).any():
            raise ValueError("Both masks need a visible foreground and background")
    a, b = boundary(ref), boundary(pred)
    # Do not create edges at the boundary of an occlusion mask.
    def distances(source, target):
        if not (source & valid).any():
            raise ValueError("The visible region has no contour")
        return cv.distanceTransform((~target).astype("uint8"), cv.DIST_L2, cv.DIST_MASK_PRECISE)[source & valid]

    forward, backward = distances(a, b), distances(b, a)
    combined = np.concatenate((forward, backward))
    overlap = int((ref & pred & valid).sum())
    missed = int((ref & ~pred & valid).sum())
    excess = int((pred & ~ref & valid).sum())
    p95 = float(np.percentile(combined, 95))
    h, w = ref.shape
    return dict(image_size_px=[w, h], ignored_px=int((~valid).sum()), intersection_px=overlap,
                reference_only_px=missed, model_only_px=excess, iou=overlap/(overlap + missed + excess),
                boundary_mean_px=float(combined.mean()), boundary_p95_px=p95,
                boundary_max_px=float(combined.max()), boundary_p95_fraction_diagonal=float(p95 / np.hypot(w, h)),
                reference_to_model_p95_px=float(np.percentile(forward, 95)),
                model_to_reference_p95_px=float(np.percentile(backward, 95)),
                touches_frame=bool(any(m[0].any() or m[-1].any() or m[:, 0].any() or m[:, -1].any()
                                       for m in (ref, pred))))


def overlay(reference, model, ignore):
    base = np.full(reference.shape, 251, dtype=np.uint8)
    rgb = np.repeat(base[:, :, None], 3, axis=2)
    rgb[reference & model] = (230, 233, 239)
    rgb[reference & ~model] = (159, 211, 251)
    rgb[model & ~reference] = (255, 202, 152)
    rgb[boundary(reference)] = (4, 90, 163)
    rgb[boundary(model)] = (191, 62, 7)
    rgb[boundary(reference) & boundary(model)] = (38, 42, 48)
    if ignore is not None:
        rgb[ignore] = (197, 197, 197)
    return Image.fromarray(rgb)


def process(reference_path, model_path, destination, *, ignore_path=None):
    model = load_mask(model_path)
    ignore = load_mask(ignore_path) if ignore_path else None
    reference = load_mask(reference_path)
    stats = compare(reference, model, ignore)
    inputs = {"reference": reference_path, "model": model_path, "ignore": ignore_path}
    files = {key: {"file": path.name, "sha256": hashlib.sha256(path.read_bytes()).hexdigest()}
             for key, path in inputs.items() if path is not None}
    frame = overlay(reference, model, ignore)
    outputs = {"overlay.png": frame, "reference-mask.png": Image.fromarray(reference.astype("uint8") * 255),
               "model-mask.png": Image.fromarray(model.astype("uint8") * 255)}
    sources = {p.resolve() for p in inputs.values() if p is not None}
    if any((destination / name).resolve() in sources for name in (*outputs, "metrics.json")):
        raise ValueError("Use a report directory separate from input masks")
    destination.mkdir(parents=True, exist_ok=True)
    for name, image in outputs.items():
        image.save(destination / name)
    data = {"inputs": files, "metrics": stats}
    (destination / "metrics.json").write_text(json.dumps(data, indent=2, allow_nan=False) + "\n", encoding="utf-8")
    return data


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--reference", type=Path, required=True)
    parser.add_argument("--model", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True, help="Dedicated output folder")
    parser.add_argument("--ignore", type=Path, help="Optional aligned mask, white means excluded")
    args = parser.parse_args()
    try:
        report = process(args.reference, args.model, args.out, ignore_path=args.ignore)
        print(json.dumps(report["metrics"]))
    except (ValueError, OSError, cv.error) as error:
        parser.error(str(error))
