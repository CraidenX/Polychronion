#!/usr/bin/env python3
"""Build Polychronion from tracked map/scenario snapshots or new generator outputs."""
import argparse
import datetime
import json
from pathlib import Path
import subprocess
import sys

TOOLS = Path(__file__).resolve().parent
ROOT = TOOLS.parent
INPUTS = TOOLS / "build_inputs"
MAP = INPUTS / "map-data.json"
SCENARIO = INPUTS / "scenario-data.json"
MODULES = (
    "2_data.js", "3_core.js", "3n_nav.js", "3h_hold.js",
    "4_events.js", "5_battle.js",
    "6_ui/00_shared.js",
    "6_ui/10_audio.js",
    "6_ui/20_loading.js",
    "6_ui/30_map_interaction.js",
    "6_ui/40_map_base.js",
    "6_ui/50_map_features.js",
    "6_ui/60_terrain_cache.js",
    "6_ui/70_map_animation.js",
    "6_ui/80_clock.js",
    "6_ui/90_panels.js",
    "6_ui/95_battle_view.js",
    "6_ui/99_persistence.js",
)
TAIL = '\n</script>\n<script src="minimap.js"></script>\n</body>\n</html>\n'


def read(path):
    return path.read_text(encoding="utf-8")


def write(path, content):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(content.encode("utf-8"))


def compact(data):
    return json.dumps(data, ensure_ascii=False, separators=(",", ":"), allow_nan=False)


def validate(map_text, scenario_text):
    mi, gen = json.loads(map_text), json.loads(scenario_text)
    if not isinstance(mi, dict) or not isinstance(gen, dict):
        raise ValueError("map and scenario must be JSON objects")
    if not all(isinstance(mi.get(k), int) and mi[k] > 0 for k in ("W", "H")):
        raise ValueError("map dimensions must be positive integers")
    ids = mi.get("ids")
    regions = gen.get("regions")
    if not isinstance(ids, list) or not ids or not isinstance(regions, list):
        raise ValueError("missing map IDs or scenario regions")
    if ids != [region[0] for region in regions] or len(set(ids)) != len(ids):
        raise ValueError("map IDs and scenario region IDs disagree")
    return mi, gen


def load_inputs(map_path=None, scenario_path=None):
    if map_path is None:
        # Keep the exact literals to reproduce the checked-in HTML, including
        # floating-point spelling and Unicode. Do not read the previous HTML.
        m, g = read(MAP).strip(), read(SCENARIO).strip()
    else:
        mi = json.loads(read(map_path))
        if "ids" not in mi:
            mi["ids"] = [r[0] for r in json.loads(read(TOOLS / "regions.json"))]
        mi.pop("adj", None)
        labels = TOOLS / "umap" / "labels_fit.json"
        if labels.exists():
            mi["lfit"] = json.loads(read(labels))
        m, g = compact(mi), compact(json.loads(read(scenario_path)))
    validate(m, g)
    return m, g


def assemble(map_text, scenario_text, version):
    source = "".join(read(TOOLS / "src" / name) for name in MODULES)
    for marker, value in (("/*MAPINFO*/null", map_text), ("/*GEN*/null", scenario_text)):
        if source.count(marker) != 1:
            raise ValueError(f"expected exactly one {marker} in source")
        if "</script" in value.lower():
            raise ValueError("unsafe closing script tag in generated data")
        source = source.replace(marker, value, 1)
    js = "const GAME_VERSION = " + json.dumps(version, ensure_ascii=False) + ";\n" + source
    html = read(TOOLS / "src" / "1_head.html") + js + TAIL
    roads = read(ROOT / "roads.js").replace("const ROADS", "var ROADS", 1)
    return html, roads + js


def release_version():
    def git(*args):
        return subprocess.check_output(["git", "-C", str(ROOT), *args], text=True).strip()
    if git("rev-parse", "--is-shallow-repository") == "true":
        raise ValueError("release numbering requires full Git history (git fetch --unshallow)")
    number = int(git("rev-list", "--count", "HEAD")) + 1
    zone = datetime.timezone(datetime.timedelta(hours=4))
    return {"v": number, "date": datetime.datetime.now(zone).strftime("%d.%m.%Y %H:%M")}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", nargs="?", type=Path, default=ROOT / "index.html")
    parser.add_argument("mapinfo", nargs="?", type=Path, help="generator output, relative to tools/")
    parser.add_argument("scenario", nargs="?", type=Path, help="generator output, relative to tools/")
    parser.add_argument("--check", action="store_true", help="compare built HTML with output; do not write files")
    parser.add_argument("--release", action="store_true", help="update release version and timestamp")
    args = parser.parse_args()
    if (args.mapinfo is None) != (args.scenario is None):
        parser.error("provide both mapinfo and scenario, or neither")
    if args.check and (args.release or args.mapinfo is not None):
        parser.error("--check uses tracked snapshots and cannot update release metadata")
    try:
        version = release_version() if args.release else json.loads(read(ROOT / "version.json"))
        m, g = load_inputs(TOOLS / args.mapinfo if args.mapinfo is not None else None,
                           TOOLS / args.scenario if args.scenario is not None else None)
        html, headless = assemble(m, g, version)
        if args.check:
            if args.output.read_bytes() != html.encode("utf-8"):
                raise ValueError("HTML is out of date; run python tools/build.py and commit the result")
            print("OK: HTML matches sources and tracked build inputs")
            return 0
        if args.mapinfo is not None:
            write(MAP, m + "\n")
            write(SCENARIO, g + "\n")
        write(args.output, html)
        write(TOOLS / "game.js", headless)
        if args.release:
            write(ROOT / "version.json", json.dumps(version, ensure_ascii=False))
        print(f"Built {args.output} ({len(html.encode('utf-8'))} bytes)")
        return 0
    except (OSError, ValueError, TypeError, KeyError, IndexError, subprocess.CalledProcessError) as exc:
        print(f"Build failed: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
