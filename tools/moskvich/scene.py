"""Запускается из корня проекта через npm."""
from pathlib import Path
import runpy
import subprocess
import sys

blender = runpy.run_path('.agents/skills/blender-core/scripts/run_in_blender.py')['find_blender']()
cmd = [blender, '--background', '--factory-startup', '--disable-autoexec', '--python-exit-code', '1']
action = sys.argv[1]
if action == 'check':
    cmd.append(str(Path(sys.argv[2] if len(sys.argv)>2 else 'assets/vehicles/moskvich/Moskvich.blend').resolve(strict=True)))
elif action != 'build':
    raise ValueError(action)
subprocess.run([*cmd, '--python', 'tools/moskvich/blender.py', '--', action], check=True)
