"""Fit a calibrated perspective camera to 3D/2D landmarks. See docs/calibration.md."""
from __future__ import annotations

import argparse
import json
from pathlib import Path

import cv2 as cv
import numpy as np


def array(value, shape, field):
    a = np.asarray(value, dtype=np.float64)
    if a.shape != shape or not np.isfinite(a).all():
        raise ValueError(f"{field} must have shape {shape} and finite values")
    return a


def calibrate(data):
    """Estimate world-to-camera extrinsics, keeping check points out of the fit."""
    w, h = array(data["image_size_px"], (2,), "image_size_px")
    k = array(data["camera_matrix"], (3, 3), "camera_matrix")
    if min(w, h, k[0, 0], k[1, 1]) <= 0 or w % 1 or h % 1:
        raise ValueError("Positive integer image dimensions and positive focal lengths required")
    if not np.allclose(k[2], [0, 0, 1]) or k[0, 1] or k[1, 0]:
        raise ValueError("Expected standard OpenCV intrinsics without skew")
    coeffs = np.asarray(data.get("distortion", []), dtype=np.float64)
    if coeffs.ndim != 1 or coeffs.size not in (0, 4, 5, 8, 12, 14) or not np.isfinite(coeffs).all():
        raise ValueError("Invalid OpenCV distortion coefficients")
    dist = coeffs if coeffs.size else None
    points = data["points"]
    names = [p["name"] for p in points]
    if not all(isinstance(s, str) and s.strip() for s in names) or len(set(names)) != len(names):
        raise ValueError("Point names must be distinct and non-empty")
    xyz = array([p["xyz_m"] for p in points], (len(points), 3), "xyz_m")
    uv = array([p["xy_px"] for p in points], (len(points), 2), "xy_px")
    if any(type(p.get("holdout", False)) is not bool for p in points):
        raise ValueError("holdout must be a boolean")
    fit = np.array([not p.get("holdout", False) for p in points], dtype=bool)
    x, u = xyz[fit], uv[fit]
    if len(x) < 4 or len(np.unique(x, axis=0)) < len(x) or len(np.unique(u, axis=0)) < len(u):
        raise ValueError("Use at least four distinct fit landmarks")
    rank = np.linalg.matrix_rank(x - x.mean(axis=0))
    if rank < 2 or np.linalg.matrix_rank(u - u.mean(axis=0)) < 2:
        raise ValueError("Collinear landmarks do not constrain the pose")
    planar = bool(rank == 2)
    if not planar and len(x) < 6:
        raise ValueError("ITERATIVE requires six or more non-coplanar fit landmarks")
    method = cv.SOLVEPNP_IPPE if planar else cv.SOLVEPNP_ITERATIVE
    _, rotations, translations, _ = cv.solvePnPGeneric(x, u, k, dist, flags=method)
    candidates = []
    for r, t in zip(rotations, translations):
        rotation = cv.Rodrigues(r)[0]
        if not np.isfinite(rotation).all() or np.any((x @ rotation.T + t.reshape(3))[:, 2] <= 0):
            continue
        pixels = cv.projectPoints(xyz, r, t, k, dist)[0].reshape(-1, 2)
        if np.isfinite(pixels).all():
            residual = np.linalg.norm(pixels - uv, axis=1)
            candidates.append((float(np.sqrt(np.mean(residual[fit] ** 2))), rotation, t, pixels, residual))
    if not candidates:
        raise ValueError("No finite pose with all fitted points in front of the camera")
    candidates.sort(key=lambda c: c[0])
    _, rotation, t, pixels, residual = candidates[0]
    pose = np.eye(4)
    pose[:3, :3] = rotation
    pose[:3, 3] = t.ravel()
    # OpenCV camera: +X right, +Y down, +Z forward. Blender camera: +X right, +Y up, -Z forward.
    blender_world = np.linalg.inv(pose) @ np.diag([1, -1, -1, 1])
    depth = (xyz @ rotation.T + t.ravel())[:, 2]

    def summary(mask):
        err = residual[mask]
        if not len(err):
            return None
        rms = float(np.sqrt(np.mean(err ** 2)))
        return dict(count=len(err), rms_px=rms, rms_fraction_diagonal=float(rms / np.hypot(w, h)),
                    max_px=float(err.max()), p95_px=float(np.percentile(err, 95)),
                    behind_camera=int(np.count_nonzero(depth[mask] <= 0)))

    return dict(method="IPPE" if planar else "ITERATIVE", planar=planar,
                candidate_fit_rms_px=[v[0] for v in candidates],
                world_to_camera_cv=pose.tolist(), blender_camera_matrix_world=blender_world.tolist(),
                fit=summary(fit), holdout=summary(~fit),
                points=[dict(name=name, holdout=not bool(fit[i]), projected_px=pixels[i].tolist(),
                             residual_px=float(residual[i]), depth_m=float(depth[i]))
                        for i, name in enumerate(names)])


def synthetic_fixture():
    """Use a known camera, a non-planar box and two landmarks invisible to the fit."""
    k = np.array([[1180., 0, 600], [0, 1180., 380], [0, 0, 1]])
    xyz = np.array([[x, y, z] for x in (-2., 2.) for y in (-.8, .8) for z in (0., 1.3)]
                   + [[-.7, -.75, .85], [.95, -.8, .6]])
    r = np.array([-.96, .14, .26])
    t = np.array([.04, -.47, 7.6])
    distortion = np.array([-.11, .018, .0003, -.0006, 0.])
    uv = cv.projectPoints(xyz, r, t, k, distortion)[0].reshape(-1, 2)
    return dict(source="synthetic", image_size_px=[1200, 760], camera_matrix=k.tolist(),
                distortion=distortion.tolist(),
                points=[dict(name=f"P{i}", xyz_m=a.tolist(), xy_px=b.tolist(), holdout=i >= 8)
                        for i, (a, b) in enumerate(zip(xyz, uv))])


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    source = parser.add_mutually_exclusive_group(required=True)
    source.add_argument("--input", type=Path, help="JSON with intrinsics and labelled landmarks")
    source.add_argument("--demo", action="store_true", help="Run the synthetic check only")
    parser.add_argument("--out", type=Path, required=True, help="Destination JSON")
    args = parser.parse_args()
    if args.input and args.out.resolve() == args.input.resolve():
        parser.error("Choose an output different from the source")
    try:
        data = synthetic_fixture() if args.demo else json.loads(args.input.read_text(encoding="utf-8"))
        result = calibrate(data)
        args.out.parent.mkdir(parents=True, exist_ok=True)
        args.out.write_text(json.dumps({"input": data, "result": result}, ensure_ascii=False,
                                       indent=2, allow_nan=False) + "\n", encoding="utf-8")
        print(json.dumps({key: result[key] for key in ("method", "fit", "holdout")}))
    except (ValueError, KeyError, TypeError, OSError, cv.error) as error:
        parser.error(str(error))
