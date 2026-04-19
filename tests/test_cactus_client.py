"""Tests for src/cactus_client.py — verify Cactus Python bindings are importable
and key symbols are callable.

TDD: these tests are written BEFORE the implementation. Run them first to
confirm they fail, then run again after implementing cactus_client.py.
"""
import sys
import importlib
from pathlib import Path


def _import_cactus_client():
    """Import cactus_client from the tavril src directory."""
    src_dir = Path(__file__).resolve().parent.parent / "src"
    if str(src_dir) not in sys.path:
        sys.path.insert(0, str(src_dir))
    # Force reload in case a previous failed import is cached
    if "cactus_client" in sys.modules:
        return sys.modules["cactus_client"]
    return importlib.import_module("cactus_client")


class TestCactusClientImport:
    """Verify cactus_client.py is importable and exposes the required symbols."""

    def test_module_imports_without_error(self):
        """Importing cactus_client should not raise any exception."""
        client = _import_cactus_client()
        assert client is not None

    def test_ensure_model_is_callable(self):
        """ensure_model must be exported and callable."""
        client = _import_cactus_client()
        assert hasattr(client, "ensure_model"), "cactus_client must export ensure_model"
        assert callable(client.ensure_model), "ensure_model must be callable"

    def test_cactus_init_is_callable(self):
        """cactus_init must be exported and callable."""
        client = _import_cactus_client()
        assert hasattr(client, "cactus_init"), "cactus_client must export cactus_init"
        assert callable(client.cactus_init), "cactus_init must be callable"

    def test_cactus_complete_is_callable(self):
        """cactus_complete must be exported and callable."""
        client = _import_cactus_client()
        assert hasattr(client, "cactus_complete"), "cactus_client must export cactus_complete"
        assert callable(client.cactus_complete), "cactus_complete must be callable"

    def test_cactus_destroy_is_callable(self):
        """cactus_destroy must be exported and callable."""
        client = _import_cactus_client()
        assert hasattr(client, "cactus_destroy"), "cactus_client must export cactus_destroy"
        assert callable(client.cactus_destroy), "cactus_destroy must be callable"

    def test_cactus_transcribe_is_callable(self):
        """cactus_transcribe must be exported and callable."""
        client = _import_cactus_client()
        assert hasattr(client, "cactus_transcribe"), "cactus_client must export cactus_transcribe"
        assert callable(client.cactus_transcribe), "cactus_transcribe must be callable"

    def test_cactus_reset_is_callable(self):
        """cactus_reset must be exported and callable."""
        client = _import_cactus_client()
        assert hasattr(client, "cactus_reset"), "cactus_client must export cactus_reset"
        assert callable(client.cactus_reset), "cactus_reset must be callable"

    def test_cactus_path_is_exported(self):
        """CACTUS_PATH should point to an existing directory."""
        client = _import_cactus_client()
        assert hasattr(client, "CACTUS_PATH"), "cactus_client must export CACTUS_PATH"
        assert Path(client.CACTUS_PATH).exists(), f"CACTUS_PATH {client.CACTUS_PATH} does not exist"
