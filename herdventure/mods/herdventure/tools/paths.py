"""Where the art tools find their source sheets.

In order: the environment (HERDVENTURE_SRC for the character sheets, HERDVENTURE_FX for the attack
effect sheets), then tools/local.json ({"src": "...", "fx": "..."}: your own folders, kept out of
the shared package by tools/pack.py), then the mod's own sources/ and sources/fx folders.
"""
import json, os

HERE = os.path.dirname(os.path.abspath(__file__))
MOD = os.path.dirname(HERE)
LOCAL = os.path.join(HERE, "local.json")
ENV = {"src": "HERDVENTURE_SRC", "fx": "HERDVENTURE_FX"}
DEFAULT = {"src": "sources", "fx": os.path.join("sources", "fx")}


def local():
    try:
        return json.load(open(LOCAL))
    except Exception:
        return {}


def source(kind, recipe=None):
    """The folder for kind ("src" or "fx"): absolute, ~ expanded; relative ones are from the mod."""
    p = os.environ.get(ENV[kind]) or local().get(kind) or (recipe or {}).get(kind) or DEFAULT[kind]
    p = os.path.expanduser(p)
    return p if os.path.isabs(p) else os.path.join(MOD, p)
