import json
import os
from datetime import datetime, timedelta, timezone
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase
from unittest.mock import patch

from fastapi.testclient import TestClient

from scripts.pilot_report import compare_pilots
from server.main import app
from server.models.consultation import Needs, ReviewLabel
from server.repositories import approvals, audit, replay, reviews, stock
from server.services.diarization import (
    ManualFallbackSegmenter,
    SpeakerSegment,
    evaluate_diarization,
    safe_turn_speaker,
)
from server.services.validation import score_reviews


class GovernanceTests(TestCase):
    def setUp(self):
        self.tmp = TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        root = Path(self.tmp.name)
        tokens = json.dumps(
            [
                {"token": "assoc-tok", "user_id": "assoc-1", "role": "associate"},
                {"token": "mgr-tok", "user_id": "mgr-1", "role": "manager"},
                {"token": "rev-tok", "user_id": "rev-1", "role": "reviewer"},
            ]
        )
        self.patches = [
            patch.object(approvals, "APPROVALS_DB", root / "approvals.sqlite3"),
            patch.object(audit, "AUDIT_DB", root / "audit.sqlite3"),
            patch.object(replay, "REPLAY_DB", root / "replay.sqlite3"),
            patch.object(reviews, "REVIEWS", root / "reviews.sqlite3"),
            patch.object(stock, "STOCK_DB", root / "stock.sqlite3"),
            patch(
                "server.controllers.consultations.stock_provider.path",
                root / "stock.sqlite3",
            ),
            patch.dict(os.environ, {"CARALAYS_TOKENS_JSON": tokens}, clear=False),
        ]
        for p in self.patches:
            p.start()
            self.addCleanup(p.stop)
        self.client = TestClient(app)
        self.addCleanup(self.client.close)

    def _valid_frame(self):
        return next(
            p
            for p in self.client.get("/api/catalog").json()
            if p["stock"] and p["size"] and p["price"] and p["days"]
        )

    def test_stock_provider_blocks_zero_and_stale_stock(self):
        frame = self._valid_frame()
        needs = dict(size=frame["size"], budget=int(frame["price"]), rx="Verified", max_days=5)
        mgr_headers = {"Authorization": "Bearer mgr-tok"}

        # Fresh stock update -> Eligible
        res = self.client.put(
            f"/api/stock/{frame['id']}",
            headers=mgr_headers,
            json={"available_qty": 3, "eta_days": 2, "source": "feed"},
        )
        self.assertEqual(res.status_code, 200)
        offer = self.client.post(
            "/api/offer", json={"product_id": frame["id"], "needs": needs, "discount": 0}
        ).json()
        self.assertEqual(offer["status"], "Eligible")
        self.assertEqual(offer["stock_check"]["source"], "feed")
        self.assertFalse(offer["stock_check"]["stale"])

        # Stock drops to 0 before confirmation -> Blocked
        self.client.put(
            f"/api/stock/{frame['id']}",
            headers=mgr_headers,
            json={"available_qty": 0, "eta_days": 2, "source": "feed"},
        )
        blocked_zero = self.client.post(
            "/api/offer", json={"product_id": frame["id"], "needs": needs, "discount": 0}
        ).json()
        self.assertEqual(blocked_zero["status"], "Blocked")
        self.assertIn("Out of stock", blocked_zero["reasons"])

        # Stale refresh timestamp -> Blocked (never turns stale stock into a promise)
        stale_ts = (datetime.now(timezone.utc) - timedelta(hours=2)).isoformat()
        self.client.put(
            f"/api/stock/{frame['id']}",
            headers=mgr_headers,
            json={"available_qty": 5, "eta_days": 1, "refreshed_at": stale_ts, "source": "feed"},
        )
        blocked_stale = self.client.post(
            "/api/offer", json={"product_id": frame["id"], "needs": needs, "discount": 0}
        ).json()
        self.assertEqual(blocked_stale["status"], "Blocked")
        self.assertTrue(any("stale" in r.lower() for r in blocked_stale["reasons"]))

    def test_manager_approval_roles_self_denial_and_edit_invalidation(self):
        frame = self._valid_frame()
        needs = dict(size=frame["size"], budget=int(frame["price"]), rx="Verified")
        assoc = {"Authorization": "Bearer assoc-tok"}
        mgr = {"Authorization": "Bearer mgr-tok"}

        # Unauthenticated creation rejected
        self.assertEqual(
            self.client.post(
                "/api/approvals",
                json={"product_id": frame["id"], "discount": 15, "needs": needs},
            ).status_code,
            401,
        )

        # Associate creates pending approval
        req = self.client.post(
            "/api/approvals",
            headers=assoc,
            json={"product_id": frame["id"], "discount": 15, "needs": needs, "reason": "VIP"},
        )
        self.assertEqual(req.status_code, 200)
        approval_id = req.json()["approval_id"]
        self.assertEqual(req.json()["status"], "pending")

        # Associate cannot approve own request
        self.assertEqual(
            self.client.post(
                f"/api/approvals/{approval_id}/decide",
                headers=assoc,
                json={"decision": "approved"},
            ).status_code,
            403,
        )

        # Manager approves associate's request
        decided = self.client.post(
            f"/api/approvals/{approval_id}/decide",
            headers=mgr,
            json={"decision": "approved", "note": "OK for demo"},
        )
        self.assertEqual(decided.status_code, 200)
        self.assertEqual(decided.json()["status"], "approved")

        # Exact match verifies valid
        ok = self.client.post(
            f"/api/approvals/{approval_id}/verify",
            json={"product_id": frame["id"], "discount": 15, "needs": needs},
        ).json()
        self.assertTrue(ok["valid"])

        # Editing discount invalidates approval
        bad = self.client.post(
            f"/api/approvals/{approval_id}/verify",
            json={"product_id": frame["id"], "discount": 20, "needs": needs},
        ).json()
        self.assertFalse(bad["valid"])
        self.assertIn("invalidated", bad["reason"].lower())

        # Manager cannot approve their own request
        mgr_req = self.client.post(
            "/api/approvals",
            headers=mgr,
            json={"product_id": frame["id"], "discount": 15, "needs": needs},
        ).json()
        self.assertEqual(
            self.client.post(
                f"/api/approvals/{mgr_req['approval_id']}/decide",
                headers=mgr,
                json={"decision": "approved"},
            ).status_code,
            403,
        )

    def test_auth_required_transcripts_audit_and_retention_purge(self):
        first_id = self.client.get("/api/library").json()["ids"][0]
        with patch.dict(os.environ, {"CARALAYS_REQUIRE_AUTH": "1"}, clear=False):
            self.assertEqual(self.client.get(f"/api/transcripts/{first_id}").status_code, 401)
            allowed = self.client.get(
                f"/api/transcripts/{first_id}",
                headers={"Authorization": "Bearer assoc-tok"},
            )
            self.assertEqual(allowed.status_code, 200)

        # Audit log is manager/reviewer-only and stores metadata without raw transcript text
        self.assertEqual(
            self.client.get("/api/audit", headers={"Authorization": "Bearer assoc-tok"}).status_code,
            403,
        )
        logs = self.client.get(
            "/api/audit", headers={"Authorization": "Bearer rev-tok"}
        ).json()["events"]
        self.assertTrue(any(e["event_type"] == "transcript_read" for e in logs))

        # Seed old audit & replay records, then purge
        old_ts = (datetime.now(timezone.utc) - timedelta(days=45)).isoformat()
        audit.log_event("old_event", "x", created_at=old_ts)
        replay.save_event("s-old", "Turn", "Old", Needs().model_dump(), created_at=old_ts)
        self.assertEqual(
            self.client.post(
                "/api/privacy/purge",
                headers={"Authorization": "Bearer assoc-tok"},
                json={"retention_days": 30},
            ).status_code,
            403,
        )
        purged = self.client.post(
            "/api/privacy/purge",
            headers={"Authorization": "Bearer mgr-tok"},
            json={"retention_days": 30},
        ).json()
        self.assertEqual(purged["replay_deleted"], 1)
        self.assertEqual(purged["audit_deleted"], 1)

    def test_durable_replay_and_session_deletion(self):
        saved = self.client.post(
            "/api/replay",
            json={
                "session_id": "sess-1",
                "event_type": "Offer",
                "title": "Demo offer",
                "needs": {"budget": 2500, "size": "Medium", "rx": "Verified"},
                "status": "Blocked",
                "discount": 15,
            },
        )
        self.assertEqual(saved.status_code, 200)
        event_id = saved.json()["event_id"]
        self.assertEqual(saved.json()["rule_version"], "rules-v2")

        listed = self.client.get("/api/replay?session_id=sess-1").json()["events"]
        self.assertEqual(len(listed), 1)
        self.assertEqual(listed[0]["event_id"], event_id)

        deleted = self.client.delete(f"/api/privacy/sessions/sess-1").json()
        self.assertEqual(deleted["deleted_events"], 1)
        self.assertEqual(self.client.get("/api/replay?session_id=sess-1").json()["events"], [])

    def test_extended_review_scoring_with_splits_and_actions(self):
        transcripts = {
            1: "Black medium frame budget 2000",
            2: "Frame is nice",
        }
        products = [
            dict(
                id="SKU-1",
                name="Match",
                color="Black",
                shape="Rectangle",
                size="Medium",
                price=1800,
                stock=2,
                days=2,
            ),
            dict(
                id="SKU-BAD",
                name="Too Expensive",
                color="Black",
                shape="Rectangle",
                size="Medium",
                price=2500,
                stock=2,
                days=2,
            ),
        ]
        reviews.save(
            transcripts[1],
            ReviewLabel(
                color="Black",
                size="Medium",
                budget=2000,
                rx="Verified",
                acceptable_actions=["Show the best available frame matches"],
                disallowed_offers=["SKU-BAD"],
                evidence="budget 2000",
                split="val",
                reviewer="rev-1",
            ),
        )
        reviews.save(
            transcripts[2],
            ReviewLabel(
                color="Brown",
                acceptable_actions=["Ask for the maximum frame price"],
                split="final",
            ),
        )

        all_scores = score_reviews(transcripts, {}, products=products)
        self.assertEqual(all_scores["count"], 2)
        self.assertEqual(all_scores["by_split"]["val"], 1)
        self.assertEqual(all_scores["by_split"]["final"], 1)
        self.assertEqual(all_scores["next_action_accuracy"]["correct"], 1)
        self.assertEqual(all_scores["next_action_accuracy"]["total"], 2)
        self.assertEqual(all_scores["missed_invalid_actions"]["missed"], 0)
        self.assertEqual(all_scores["missed_invalid_actions"]["total"], 1)
        self.assertEqual(all_scores["false_blocks"]["blocked"], 0)
        self.assertEqual(all_scores["field_accuracy"]["color"]["omissions"], 1)

        val_only = score_reviews(transcripts, {}, split="val", products=products)
        self.assertEqual(val_only["count"], 1)
        self.assertEqual(val_only["matched"], 1)

    def test_diarization_fallback_and_pilot_report(self):
        segmenter = ManualFallbackSegmenter(min_confidence=0.85)
        gold = [
            SpeakerSegment(0.0, 2.0, "Budget 2000", "Customer", 1.0, False),
            SpeakerSegment(2.0, 4.0, "This frame is 3200", "Associate", 1.0, True),
        ]
        raw_preds = [
            SpeakerSegment(0.0, 2.0, "Budget 2000", "Customer", 0.92, False),
            SpeakerSegment(2.0, 4.0, "This frame is 3200", "Customer", 0.40, True),
        ]
        guarded = segmenter.segment(raw_preds)
        self.assertEqual(guarded[1].speaker, "Uncertain")
        self.assertEqual(safe_turn_speaker(guarded[1], manual_speaker="Associate"), "Associate")

        metrics = evaluate_diarization(gold, guarded)
        self.assertEqual(metrics["uncertain_turns"], 1)
        self.assertEqual(metrics["quote_overwrite_errors"], 0)

        pilot = compare_pilots(
            [{"invalid_promises": 1, "corrections": 2, "seconds_to_valid_shortlist": 45}],
            [{"invalid_promises": 0, "corrections": 1, "seconds_to_valid_shortlist": 25}],
        )
        self.assertEqual(pilot["observed_delta_assisted_minus_unaided"]["invalid_promises_per_100"], -100.0)
        self.assertIn("Observed comparison", pilot["caveat"])
