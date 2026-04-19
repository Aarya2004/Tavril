"""Tests for the AuditLog."""

from __future__ import annotations

import json
from pathlib import Path

from cactus_clinical_router.audit import AuditLog
from cactus_clinical_router.types import PolicyScores, Query, RouteDecision


def _scores(**overrides) -> PolicyScores:
    return PolicyScores(
        criticality=overrides.get("criticality", 0.1),
        pii_density=overrides.get("pii_density", 0.0),
        latency_pressure=overrides.get("latency_pressure", 0.0),
        battery_network=overrides.get("battery_network", 0.0),
        confidence=overrides.get("confidence", 0.9),
        novelty=overrides.get("novelty", 0.0),
        consent=overrides.get("consent", 1.0),
    )


class TestAuditLog:
    def test_records_cloud_call(self):
        log = AuditLog()
        q = Query(text="What's new with PCSK9?")
        stripped = Query(text="What's new with PCSK9?")
        log.log_cloud_call(
            q, stripped, RouteDecision.CLOUD_WITH_PII_STRIP,
            scores=_scores(novelty=0.9),
            rationale="novel research",
        )
        entries = log.export_to_user()
        assert len(entries) == 1
        assert entries[0]["decision"] == "cloud_stripped"
        assert entries[0]["cloud_called"] is True
        assert entries[0]["rationale"] == "novel research"

    def test_preview_is_stripped_version_not_raw(self):
        log = AuditLog()
        raw = Query(text="Sarah Johnson SSN 123-45-6789 asks about inclisiran")
        stripped = Query(text="PATIENT_1 SSN_1 asks about inclisiran")
        log.log_cloud_call(
            raw, stripped, RouteDecision.CLOUD_WITH_PII_STRIP,
            scores=_scores(novelty=0.9),
        )
        entries = log.export_to_user()
        assert entries[0]["stripped_query_preview"] == stripped.text[:200]
        # Original PII MUST NOT leak into the log.
        assert "Sarah Johnson" not in entries[0]["stripped_query_preview"]
        assert "123-45-6789" not in entries[0]["stripped_query_preview"]

    def test_records_local_decision_with_no_preview(self):
        log = AuditLog()
        q = Query(text="benign")
        log.log_decision(q, None, RouteDecision.LOCAL, _scores())
        entries = log.export_to_user()
        assert len(entries) == 1
        assert entries[0]["cloud_called"] is False
        assert entries[0]["stripped_query_preview"] is None

    def test_export_cloud_only_filters(self):
        log = AuditLog()
        q = Query(text="x")
        log.log_decision(q, None, RouteDecision.LOCAL, _scores())
        log.log_cloud_call(q, q, RouteDecision.CLOUD_WITH_PII_STRIP, scores=_scores())
        assert len(log.export_to_user()) == 2
        assert len(log.export_cloud_only()) == 1

    def test_clear_empties_log(self):
        log = AuditLog()
        log.log_decision(Query(text="x"), None, RouteDecision.LOCAL, _scores())
        assert len(log) == 1
        log.clear()
        assert len(log) == 0

    def test_persist_path_writes_jsonl(self, tmp_path: Path):
        log_path = tmp_path / "audit.jsonl"
        log = AuditLog(persist_path=log_path)
        log.log_cloud_call(
            Query(text="x"),
            Query(text="y"),
            RouteDecision.CLOUD_WITH_PII_STRIP,
            scores=_scores(novelty=0.9),
        )
        assert log_path.exists()
        lines = log_path.read_text().strip().splitlines()
        assert len(lines) == 1
        parsed = json.loads(lines[0])
        assert parsed["decision"] == "cloud_stripped"

    def test_max_in_memory_bounds(self):
        log = AuditLog(max_in_memory=3)
        for _ in range(10):
            log.log_decision(Query(text="x"), None, RouteDecision.LOCAL, _scores())
        assert len(log) == 3
