"""Start an isolated Blender process for the studio scene and its acceptance test."""
import argparse
import os
from pathlib import Path
import runpy
import subprocess

ROOT = Path(__file__).resolve().parents[2]
RUNNER = ROOT / '.agents/skills/blender-core/scripts/run_in_blender.py'


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('action', choices=['build', 'check'])
    parser.add_argument('--glb', type=Path, default=ROOT / 'public/Poer.glb')
    parser.add_argument('--blend', type=Path, help='Scene to reopen for check')
    options = parser.parse_args()
    if options.blend and options.action != 'check':
        parser.error('Only check accepts --blend. Build always writes to .cache/poer.')
    executable = runpy.run_path(str(RUNNER))['find_blender']()
    if not executable:
        parser.error('Install Blender or set BLENDER_EXE to the executable.')
    command = [executable, '--background', '--factory-startup', '--disable-autoexec',
               '--python-exit-code', '1']
    if options.action == 'check':
        scene = options.blend or ROOT / 'assets/vehicles/poer/Poer.blend'
        command.append(str(scene.resolve(strict=True)))
        script = ROOT / 'tests/check_blend.py'
    else:
        script = ROOT / 'tools/poer/blender.py'
    env = dict(os.environ, POER_GLB=str(options.glb.resolve(strict=True)),
               PYTHONDONTWRITEBYTECODE='1')
    subprocess.run([*command, '--python', str(script)], cwd=ROOT, env=env, check=True)


if __name__ == '__main__':
    main()
