import unittest
from unittest.mock import AsyncMock, MagicMock, patch
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app import database


class FakeTransaction:
    async def __aenter__(self):
        return self

    async def __aexit__(self, exc_type, exc, tb):
        return False


class FakeAcquire:
    def __init__(self, conn):
        self.conn = conn

    async def __aenter__(self):
        return self.conn

    async def __aexit__(self, exc_type, exc, tb):
        return False


class Phase1SecurityTests(unittest.IsolatedAsyncioTestCase):
    async def test_get_user_db_connection_sets_rls_user_id(self):
        mock_conn = MagicMock()
        mock_conn.transaction.return_value = FakeTransaction()
        mock_conn.execute = AsyncMock()

        mock_pool = MagicMock()
        mock_pool.acquire.return_value = FakeAcquire(mock_conn)

        with patch.object(database, "get_db_pool", AsyncMock(return_value=mock_pool)):
            async with database.get_user_db_connection("user_clerk_123") as conn:
                self.assertIs(conn, mock_conn)

        mock_conn.execute.assert_awaited_once_with(
            "SELECT set_config('app.user_id', $1, true)",
            "user_clerk_123",
        )

    async def test_get_db_pool_disables_statement_cache(self):
        database._pool = None
        fake_pool = MagicMock()
        with patch.object(database.settings, "DATABASE_URL", "postgresql://user:pass@ep-pooler.neon.tech/db"), \
             patch("app.database.asyncpg.create_pool", AsyncMock(return_value=fake_pool)) as mock_create:
            pool = await database.get_db_pool()
            self.assertIs(pool, fake_pool)
            _, kwargs = mock_create.call_args
            self.assertEqual(kwargs.get("statement_cache_size"), 0)
        database._pool = None


if __name__ == "__main__":
    unittest.main()
