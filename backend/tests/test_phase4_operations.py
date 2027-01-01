import os
import sys
import unittest
from pathlib import Path
from unittest.mock import AsyncMock, MagicMock, patch

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from fastapi.testclient import TestClient
from app.main import app
from app.utils.feature_flags import get_all_feature_flags, is_feature_enabled


class FakeAcquire:
    def __init__(self, conn):
        self.conn = conn

    async def __aenter__(self):
        return self.conn

    async def __aexit__(self, exc_type, exc, tb):
        return False


class Phase4OperationsTests(unittest.TestCase):
    def test_feature_flags_defaults_and_env_overrides(self):
        with patch.dict(os.environ, {}, clear=False):
            os.environ.pop("FF_AI_TUTOR_STREAMING", None)
            os.environ.pop("FF_DEBUG_HEALTH_DETAILS", None)
            self.assertTrue(is_feature_enabled("ai_tutor_streaming"))
            self.assertFalse(is_feature_enabled("debug_health_details"))

        with patch.dict(
            os.environ,
            {"FF_AI_TUTOR_STREAMING": "false", "FF_DEBUG_HEALTH_DETAILS": "true"},
        ):
            self.assertFalse(is_feature_enabled("ai_tutor_streaming"))
            self.assertTrue(is_feature_enabled("debug_health_details"))
            flags = get_all_feature_flags()
            self.assertFalse(flags["ai_tutor_streaming"])
            self.assertTrue(flags["debug_health_details"])

    def test_health_live_returns_200(self):
        client = TestClient(app)
        res = client.get("/health/live")
        self.assertEqual(res.status_code, 200)
        body = res.json()
        self.assertEqual(body["status"], "alive")
        self.assertEqual(body["service"], "paadhai-api")

    def test_health_returns_200_when_db_ok(self):
        mock_conn = MagicMock()
        mock_conn.fetchval = AsyncMock(return_value=1)
        mock_pool = MagicMock()
        mock_pool.acquire.return_value = FakeAcquire(mock_conn)

        with patch("app.main.get_db_pool", AsyncMock(return_value=mock_pool)):
            client = TestClient(app)
            res = client.get("/health")
            self.assertEqual(res.status_code, 200)
            body = res.json()
            self.assertEqual(body["status"], "healthy")
            self.assertEqual(body["checks"]["database"], "ok")

    def test_health_returns_503_when_db_fails(self):
        with patch("app.main.get_db_pool", AsyncMock(side_effect=RuntimeError("db down"))):
            client = TestClient(app)
            res = client.get("/health")
            self.assertEqual(res.status_code, 503)
            body = res.json()
            self.assertEqual(body["status"], "degraded")
            self.assertEqual(body["checks"]["database"], "error")


if __name__ == "__main__":
    unittest.main()
