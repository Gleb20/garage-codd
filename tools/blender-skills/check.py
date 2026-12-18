"""Verify the project-only Blender skills offline. --smoke uses disposable Blender scenes."""

import argparse
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import re

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
SKILLS = ROOT / ".agents" / "skills"
VENDOR = (
    "blender-core", "blender-scene-setup", "blender-hardsurface-modeling",
    "blender-retopology-uv", "blender-pbr-materials", "blender-texture-baking",
    "blender-geometry-nodes", "blender-game-optimization", "blender-export-pipelines",
    "blender-asset-qa", "blender-interchange-qa", "blender-rendering", "blender-camera-framing",
)


PROJECT = (
    "realistic-building-modeling", "realistic-material-library",
    "realistic-reference-reconstruction", "realistic-vehicle-modeling",
    "threejs-asset-acceptance", "vehicle-interaction-rig",
)


def verify_skills():
    actual = {p.parent.name for p in SKILLS.glob("*/SKILL.md")}
    expected = set(VENDOR + PROJECT)
    if actual != expected:
        raise ValueError(f"Unexpected or missing skills: {actual ^ expected}")
    for name in sorted(expected):
        skill = SKILLS / name / "SKILL.md"
        text = skill.read_text(encoding="utf-8")
        if f"name: {name}\n" not in text or not (skill.parent / "agents/openai.yaml").is_file():
            raise ValueError(f"Skill metadata incomplete: {name}")
        for link in re.findall(r"\]\(([^ )]+)\)", text):
            path = link.split("#")[0]
            if path and "://" not in path and not (skill.parent / path).exists():
                raise ValueError(f"Broken link in {name}: {link}")
    for line in (HERE / "vendor.sha256").read_text().splitlines():
        digest, rel = line.split("  ", 1)
        path = ROOT / rel
        if path.is_symlink() or hashlib.sha256(path.read_bytes()).hexdigest() != digest:
            raise ValueError(f"Modified vendor file: {rel}")
    print(f"Verified {len(expected)} skills and Blender script checksums", flush=True)


def runner(*args, expected=0):
    script = SKILLS / "blender-core" / "scripts" / "run_in_blender.py"
    result = subprocess.run(
        [sys.executable, "-B", str(script), *args], capture_output=True, text=True,
        timeout=120, env={**os.environ, "PYTHONDONTWRITEBYTECODE": "1"},
    )
    if result.returncode != expected:
        raise RuntimeError(f"{args}: exit {result.returncode} (expected {expected})\n{result.stdout}\n{result.stderr}")
    record = json.loads(result.stdout.strip().splitlines()[-1])
    if not record.get("ok"):
        raise RuntimeError(str(record))
    return record


def smoke():
    # Each invocation uses the factory scene. No user .blend is opened or saved.
    (ROOT / ".cache").mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="blender-skills-", dir=ROOT / ".cache") as directory:
        out = str(Path(directory) / "probe.glb")
        runner("--tool", "qa_check", "--require-pass", "--", "--objects", "Cube")
        runner("--tool", "export_asset", "--", "--preset", "gltf", "--objects", "Cube", "--out", out)
        verify = ["--tool", "check_export", "--require-pass", "--", "--file", out,
                  "--dimensions", "2", "2", "2", "--names", "Cube", "--require", "uv", "--max-tris"]
        good = runner(*verify, "12")
        bad = runner(*verify, "11", expected=3)
        if good.get("pass") is not True or bad.get("pass") is not False or not any(
                "12 triangles exceed 11" in text for text in bad["errors"]):
            raise ValueError(f"Unexpected positive/negative result: {good} {bad}")
        print("PASS Blender QA, GLB export, clean re-import, 2 m cube, UV, 12 tris, 11-tri rejection")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--smoke", action="store_true", help="Run the Blender export and failure cases")
    args = parser.parse_args()
    verify_skills()
    tools = runner("--list")["tools"]
    if set(tools.values()) != set(VENDOR):
        raise ValueError(f"Unexpected tool catalog: {tools}")
    print(f"Discovered {len(tools)} headless tools", flush=True)
    if args.smoke:
        smoke()
