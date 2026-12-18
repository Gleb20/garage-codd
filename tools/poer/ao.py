"""Bake local ambient occlusion into linear vertex colours before GLB packing.

The tracer is compiled once per build into an automatically removed directory.
Furniture and tray see only those parts that always move together. In
particular, closing the lids cannot leave shadows on the open bed.
"""
from pathlib import Path
from os import environ
from api import CACHE
from subprocess import run, PIPE
from tempfile import TemporaryDirectory
import numpy as np


# node names, ray reach in metres, maximum linear RGB reduction
ASSEMBLIES = (
    (('Cabin','SteeringWheel'), .23, .52),
    (('Body','Fairlead'), .066, .49),
    (('EquipmentShelves', 'BedLiner'), .17, .49),
    (('TraySlide', 'TrayEquipment'), .135, .50),
    (('TailgateHinge',), .090, .39),
    (('HatchHinge',), .085, .38),
    (('SideLeftHinge',), .085, .38),
    (('SideRightHinge',), .085, .38),
)


def trace(program, positions, radius):
    # Welding by position AND normal keeps discontinuities at sharp edges.
    unique, ids = np.unique(positions, axis=0, return_inverse=True)
    data = positions[:, :3].tobytes() + unique.tobytes()
    count = len(positions) // 3
    raw = run([program, str(count), str(len(unique)), str(radius)],
              check=True, input=data, stdout=PIPE).stdout
    occ = np.frombuffer(raw, dtype=np.float32)
    assert len(occ) == len(unique) and np.all((occ >= 0) & (occ <= 1))
    return occ[ids.reshape(-1)], len(unique)


def apply(api):
    batches = []
    with TemporaryDirectory(prefix='poer-ao-',dir=CACHE) as tmp:
        binary = Path(tmp) / 'trace'
        run([environ.get('CXX','c++'), '-std=c++17', '-O3', Path(__file__).with_name('ao_bvh.cpp'),
             '-o', binary], check=True)
        for names, radius, strength in ASSEMBLIES:
            keys, arrays = [], []
            for key, parts in api.groups.items():
                node, mat, textured, coloured = key
                if api.g['nodes'][node]['name'] not in names:
                    continue
                # Skip paint, decals, punched alpha sheets, glass and LEDs.
                material = api.g['materials'][mat]
                if (textured and material['name'] != 'Cab • stitched hide') or material.get('emissiveFactor') or material.get('alphaMode'):
                    continue
                if material['name'].startswith('Kit') and not coloured:
                    continue
                world = np.concatenate(parts)[:, :6].copy()
                world[:, :3] += api.pivots[node]
                arrays.append(world)
                keys.append(key)
            if not keys:
                continue
            occ, samples = trace(binary, np.concatenate(arrays).astype(np.float32), radius)
            multiplier = 1 - strength*occ
            batches.append(dict(nodes=names, samples=samples, rays=96*samples,
                                minimum=float(multiplier.min()), mean=float(multiplier.mean())))
            start = 0
            for key in keys:
                node, mat, textured, coloured = key
                raw = np.concatenate(api.groups.pop(key))
                factor = multiplier[start:start+len(raw),None]
                start += len(raw)
                if coloured:
                    raw[:, -3:] *= factor
                else:
                    raw = np.column_stack((raw, np.repeat(factor, 3, axis=1)))
                api.groups[(node, mat, textured, True)].append(raw)
            assert start == len(occ)
    return batches
