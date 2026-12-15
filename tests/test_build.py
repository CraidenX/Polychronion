"""Regression checks for the build and published assets. Standard library only."""
import importlib.util
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("poly_build", ROOT / "tools" / "build.py")
build = importlib.util.module_from_spec(spec)
spec.loader.exec_module(build)


class BuildTests(unittest.TestCase):
    def test_published_html_matches_sources(self):
        subprocess.run([sys.executable, str(ROOT / "tools" / "build.py"), "--check"],
                       cwd=ROOT, check=True)

    def test_repeatable_build(self):
        m, g = build.load_inputs()
        v = json.loads(build.read(ROOT / "version.json"))
        first = build.assemble(m, g, v)
        self.assertEqual(first, build.assemble(m, g, v))
        self.assertEqual(first[0].encode("utf-8"), (ROOT / "index.html").read_bytes())

    def test_check_detects_stale_output_without_writing(self):
        with tempfile.TemporaryDirectory() as tmp:
            output = Path(tmp) / "index.html"
            output.write_bytes(b"stale")
            p = subprocess.run([sys.executable, str(ROOT / "tools" / "build.py"),
                                str(output), "--check"], cwd=ROOT, capture_output=True)
            self.assertNotEqual(p.returncode, 0)
            self.assertEqual(output.read_bytes(), b"stale")

    def test_reject_mismatched_map(self):
        m = '{"W":2,"H":2,"ids":["a"]}'
        g = '{"regions":[["b"]]}'
        with self.assertRaises(ValueError):
            build.validate(m, g)

    def test_map_tiles_present(self):
        for folder in ("hi", "hi_wc", "hi_wc2", "hi_wcc", "hi_wc2c", "hi_wcp", "hi_wc2p"):
            with self.subTest(folder=folder):
                base = ROOT / folder
                meta = json.loads(build.read(base / "index.json"))
                self.assertGreater(meta["T"], 0)
                self.assertTrue(meta["tiles"])
                for x, y in meta["tiles"]:
                    self.assertGreater((base / f"{x}_{y}.jpg").stat().st_size, 0)

    def test_required_assets_present(self):
        for name in ("borders.js", "roads.js", "minimap.js", "map.jpg", "map_wc.jpg",
                     "map_wc2.jpg", "map_pol.jpg", "map_pol2.jpg", "ids.png",
                     "grid.bin", "nav.bin", "movecost.bin", "roadnet.json",
                     "holdzones.json", "settlements.json", "terrain_atlas.webp",
                     "terrain_sprites.json", "minimap_geo.jpg", "minimap_pol.jpg"):
            with self.subTest(name=name):
                self.assertGreater((ROOT / name).stat().st_size, 0)


if __name__ == "__main__":
    unittest.main()
