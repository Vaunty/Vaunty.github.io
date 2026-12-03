"""Run in a Blender bridge started from the portfolio root."""
from pathlib import Path
from runpy import run_path

build_script = Path.cwd() / "scripts" / "gallery-camera" / "build_gallery_camera.py"
result = run_path(str(build_script))["run"]()
