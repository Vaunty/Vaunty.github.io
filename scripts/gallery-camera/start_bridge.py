"""Start the Blender Lab MCP bridge inside an isolated background Blender.

Run:
    blender --background --factory-startup --online-mode --python scripts/gallery-camera/start_bridge.py -- --port 9877

--factory-startup keeps Matthew's startup.blend/preferences out of the
session, and background mode never auto-saves preferences, so nothing in
his normal Blender state is touched. The add-on is enabled only in memory.
"""
import sys

import addon_utils
import bpy

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
mod = "bl_ext.user_default.mcp"
addon_utils.enable(mod, default_set=False, persistent=False)
bpy.ops.wm.read_homefile(use_empty=True, use_factory_startup=True)

import importlib

cli = importlib.import_module(mod + ".cli")
sys.exit(cli.cli_execute(argv))
