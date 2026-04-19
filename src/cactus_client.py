"""Cactus Python bindings loader for Tavril.

Resolves the import path to the local Cactus source at ../cactus/python/
and re-exports the symbols needed by the rest of the application.

Note on the "src" package name collision: both tavril/src/ and
cactus/python/src/ are Python packages named "src".  This module ensures
that when importing cactus symbols, Python resolves "src" to cactus/python/src/
by placing cactus/python/ first on sys.path and evicting any already-cached
"src" module that points elsewhere.

Usage:
    from cactus_client import (
        ensure_model,
        cactus_init, cactus_complete, cactus_destroy,
        cactus_transcribe, cactus_reset,
        CACTUS_PATH,
    )
"""
import sys
from pathlib import Path

# Absolute path to the cactus python package relative to this file:
# tavril/src/cactus_client.py -> ../../cactus/python
_TAVRIL_SRC = Path(__file__).resolve().parent
_CACTUS_PYTHON = (_TAVRIL_SRC.parent.parent / "cactus" / "python").resolve()
_CACTUS_SRC = _CACTUS_PYTHON / "src"

if not _CACTUS_PYTHON.exists():
    raise ImportError(
        f"Cactus python directory not found at {_CACTUS_PYTHON}. "
        "Clone cactus next to tavril: git clone <cactus-repo> ../cactus"
    )

# Ensure cactus/python/ is at the front of sys.path so that "src" resolves
# to cactus/python/src/ rather than any other "src" package.
if str(_CACTUS_PYTHON) not in sys.path:
    sys.path.insert(0, str(_CACTUS_PYTHON))
else:
    # Move it to position 0 if it exists elsewhere.
    sys.path.remove(str(_CACTUS_PYTHON))
    sys.path.insert(0, str(_CACTUS_PYTHON))

# If a "src" module is already cached in sys.modules and it doesn't come
# from cactus/python/src/, evict it so the next import resolves correctly.
_cached_src = sys.modules.get("src")
if _cached_src is not None:
    cached_file = getattr(_cached_src, "__file__", None) or ""
    if str(_CACTUS_SRC) not in cached_file:
        del sys.modules["src"]
        # Also evict any sub-modules that belong to the wrong "src".
        stale_keys = [k for k in sys.modules if k.startswith("src.")]
        for k in stale_keys:
            del sys.modules[k]

# Re-export cactus symbols so callers import from one place.
from src.downloads import ensure_model  # noqa: E402
from src.cactus import (  # noqa: E402
    cactus_init,
    cactus_complete,
    cactus_destroy,
    cactus_transcribe,
    cactus_reset,
)

# Expose the resolved path so tests can verify it.
CACTUS_PATH: str = str(_CACTUS_PYTHON)

__all__ = [
    "ensure_model",
    "cactus_init",
    "cactus_complete",
    "cactus_destroy",
    "cactus_transcribe",
    "cactus_reset",
    "CACTUS_PATH",
]
