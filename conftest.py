"""Pytest configuration - handles src module conflicts between tavril and cactus."""
import sys
from pathlib import Path

# This runs at import time, which is when pytest loads conftest
_project_root = Path(__file__).parent
_tavril_src = _project_root / "src"


def _ensure_tavril_src():
    """Ensure tavril's src is importable, not cactus's."""
    # Evict wrong 'src' module if cached
    if "src" in sys.modules:
        cached_file = getattr(sys.modules["src"], "__file__", "") or ""
        if str(_tavril_src) not in cached_file:
            del sys.modules["src"]
            for k in list(sys.modules):
                if k.startswith("src."):
                    del sys.modules[k]

    # Ensure project root is at front of path
    if str(_project_root) in sys.path:
        sys.path.remove(str(_project_root))
    sys.path.insert(0, str(_project_root))


def pytest_configure(config):
    """Called before test collection."""
    _ensure_tavril_src()


def pytest_runtest_setup(item):
    """Called before each test runs."""
    _ensure_tavril_src()


# Run at import
_ensure_tavril_src()
