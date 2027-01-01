import asyncio
import json
import os
import sys
import time
import unittest
from pathlib import Path
from unittest.mock import AsyncMock, MagicMock, patch

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import asyncpg
import httpx
import jwt
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import rsa
from fastapi import HTTPException

from app import database
from app.config import settings
from app.main import app
from app.utils.auth import get_authenticated_user_id
from app.utils.rate_limiter import check_rate_limit, reset_rate_limit


def _generate_rsa_keypair():
    private_key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    private_pem = private_key.private_bytes(
        encoding=serialization.Encoding.PEM,
        format=serialization.PrivateFormat.PKCS8,
        encryption_algorithm=serialization.NoEncryption(),
    ).decode("utf-8")
    public_pem = private_key.public_key().public_bytes(
        encoding=serialization.Encoding.PEM,
        format=serialization.PublicFormat.SubjectPublicKeyInfo,
    ).decode("utf-8")
    return private_pem, public_pem


TEST_PRIVATE_PEM, TEST_PUBLIC_PEM = _generate_rsa_keypair()
ROGUE_PRIVATE_PEM, _ = _generate_rsa_keypair()
TEST_DATABASE_URL = os.getenv("TEST_DATABASE_URL", "")


async def _bootstrap_test_schema(dsn: str) -> None:
    conn = await asyncpg.connect(dsn)
    try:
        await conn.execute("CREATE EXTENSION IF NOT EXISTS vector;")
        await conn.execute(
            """
            CREATE TABLE IF NOT EXISTS documents (
                id SERIAL PRIMARY KEY,
                user_id TEXT NOT NULL,
                title TEXT NOT NULL,
                source_type TEXT NOT NULL DEFAULT 'pdf',
                created_at TIMESTAMPTZ DEFAULT now(),
                deleted_at TIMESTAMPTZ DEFAULT NULL
            );
            CREATE TABLE IF NOT EXISTS chunks (
                id SERIAL PRIMARY KEY,
                document_id INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
                content TEXT NOT NULL,
                embedding vector(768) NOT NULL,
                chunk_index INTEGER NOT NULL,
                page_number INTEGER DEFAULT NULL,
                section_heading TEXT DEFAULT NULL,
                content_tsv tsvector GENERATED ALWAYS AS (to_tsvector('english', coalesce(content, ''))) STORED
            );
            CREATE INDEX IF NOT EXISTS idx_chunks_content_tsv ON chunks USING GIN (content_tsv);
            CREATE TABLE IF NOT EXISTS tutor_messages (
                id SERIAL PRIMARY KEY,
                user_id TEXT NOT NULL,
                role TEXT NOT NULL,
                content TEXT NOT NULL,
                source_chunk_ids INTEGER[] DEFAULT '{}',
                has_check_question BOOLEAN NOT NULL DEFAULT FALSE,
                check_question_text TEXT DEFAULT NULL,
                check_question_topic TEXT DEFAULT NULL,
                check_question_answered BOOLEAN NOT NULL DEFAULT FALSE,
                created_at TIMESTAMPTZ DEFAULT now()
            );
            CREATE TABLE IF NOT EXISTS student_progress (
                user_id TEXT NOT NULL,
                topic TEXT NOT NULL,
                mastery_score INTEGER NOT NULL DEFAULT 0,
                last_revised TIMESTAMPTZ DEFAULT now(),
                PRIMARY KEY (user_id, topic)
            );
            CREATE TABLE IF NOT EXISTS rate_limits (
                scope TEXT NOT NULL,
                user_id TEXT NOT NULL,
                window_start TIMESTAMPTZ NOT NULL,
                request_count INTEGER NOT NULL DEFAULT 1,
                PRIMARY KEY (scope, user_id, window_start)
            );
            """
        )
    finally:
        await conn.close()


class AuthIntegrationTests(unittest.TestCase):
    def _make_token(self, private_pem: str, sub: str | None = "user_clerk_test", exp_offset: int = 300) -> str:
        payload = {"exp": int(time.time()) + exp_offset}
        if sub is not None:
            payload["sub"] = sub
        return jwt.encode(payload, private_pem, algorithm="RS256")

    def test_missing_auth_header_returns_401(self):
        with patch.object(settings, "CLERK_JWT_KEY", TEST_PUBLIC_PEM), \
             patch.object(settings, "ALLOW_DEV_USER_HEADER", False):
            with self.assertRaises(HTTPException) as ctx:
                get_authenticated_user_id(authorization=None, x_user_id=None)
            self.assertEqual(ctx.exception.status_code, 401)

    def test_x_user_id_rejected_when_dev_header_disabled(self):
        with patch.object(settings, "CLERK_JWT_KEY", TEST_PUBLIC_PEM), \
             patch.object(settings, "ALLOW_DEV_USER_HEADER", False):
            with self.assertRaises(HTTPException) as ctx:
                get_authenticated_user_id(authorization=None, x_user_id="spoofed_user")
            self.assertEqual(ctx.exception.status_code, 401)

    def test_expired_jwt_returns_401(self):
        token = self._make_token(TEST_PRIVATE_PEM, exp_offset=-60)
        with patch.object(settings, "CLERK_JWT_KEY", TEST_PUBLIC_PEM), \
             patch.object(settings, "ALLOW_DEV_USER_HEADER", False):
            with self.assertRaises(HTTPException) as ctx:
                get_authenticated_user_id(authorization=f"Bearer {token}", x_user_id=None)
            self.assertEqual(ctx.exception.status_code, 401)
            self.assertIn("expired", ctx.exception.detail.lower())

    def test_invalid_malformed_jwt_returns_401(self):
        with patch.object(settings, "CLERK_JWT_KEY", TEST_PUBLIC_PEM), \
             patch.object(settings, "ALLOW_DEV_USER_HEADER", False):
            with self.assertRaises(HTTPException) as ctx:
                get_authenticated_user_id(authorization="Bearer not.a.valid.jwt", x_user_id=None)
            self.assertEqual(ctx.exception.status_code, 401)

    def test_forged_jwt_signature_returns_401(self):
        forged = self._make_token(ROGUE_PRIVATE_PEM, sub="victim_user")
        with patch.object(settings, "CLERK_JWT_KEY", TEST_PUBLIC_PEM), \
             patch.object(settings, "ALLOW_DEV_USER_HEADER", False):
            with self.assertRaises(HTTPException) as ctx:
                get_authenticated_user_id(authorization=f"Bearer {forged}", x_user_id=None)
            self.assertEqual(ctx.exception.status_code, 401)

    def test_jwt_missing_subject_returns_401(self):
        token = self._make_token(TEST_PRIVATE_PEM, sub=None)
        with patch.object(settings, "CLERK_JWT_KEY", TEST_PUBLIC_PEM), \
             patch.object(settings, "ALLOW_DEV_USER_HEADER", False):
            with self.assertRaises(HTTPException) as ctx:
                get_authenticated_user_id(authorization=f"Bearer {token}", x_user_id=None)
            self.assertEqual(ctx.exception.status_code, 401)

    def test_valid_jwt_returns_subject(self):
        token = self._make_token(TEST_PRIVATE_PEM, sub="user_clerk_ok")
        with patch.object(settings, "CLERK_JWT_KEY", TEST_PUBLIC_PEM), \
             patch.object(settings, "ALLOW_DEV_USER_HEADER", False):
            uid = get_authenticated_user_id(authorization=f"Bearer {token}", x_user_id=None)
            self.assertEqual(uid, "user_clerk_ok")


class RateLimiterUnitTests(unittest.IsolatedAsyncioTestCase):
    async def test_rate_limiter_enforces_limit_with_atomic_sql(self):
        mock_conn = MagicMock()
        mock_conn.fetchval = AsyncMock(side_effect=[1, 2, 3])
        mock_pool = MagicMock()
        mock_pool.acquire.return_value.__aenter__ = AsyncMock(return_value=mock_conn)
        mock_pool.acquire.return_value.__aexit__ = AsyncMock(return_value=False)

        with patch("app.utils.rate_limiter.get_db_pool", AsyncMock(return_value=mock_pool)):
            self.assertEqual(await check_rate_limit("u1", scope="tutor", limit=2), 1)
            self.assertEqual(await check_rate_limit("u1", scope="tutor", limit=2), 2)
            with self.assertRaises(HTTPException) as ctx:
                await check_rate_limit("u1", scope="tutor", limit=2)
            self.assertEqual(ctx.exception.status_code, 429)
            sql = mock_conn.fetchval.call_args[0][0]
            self.assertIn("ON CONFLICT (scope, user_id, window_start)", sql)


@unittest.skipUnless(TEST_DATABASE_URL, "TEST_DATABASE_URL not set; skipping live test-DB integration tests")
class PostgresIntegrationTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        await database.close_db_pool()
        await _bootstrap_test_schema(TEST_DATABASE_URL)
        self._db_patch = patch.object(settings, "DATABASE_URL", TEST_DATABASE_URL)
        self._db_patch.start()
        await reset_rate_limit()
        pool = await database.get_db_pool()
        async with pool.acquire() as conn:
            await conn.execute("TRUNCATE chunks, documents, tutor_messages, student_progress, rate_limits RESTART IDENTITY CASCADE")

    async def asyncTearDown(self):
        await database.close_db_pool()
        self._db_patch.stop()

    async def test_postgres_rate_limiter_atomic_under_concurrency(self):
        results = await asyncio.gather(
            *[check_rate_limit("concurrent_user", scope="tutor", limit=5) for _ in range(10)],
            return_exceptions=True,
        )
        allowed = [r for r in results if isinstance(r, int)]
        rejected = [r for r in results if isinstance(r, HTTPException) and r.status_code == 429]
        self.assertEqual(len(allowed), 5)
        self.assertEqual(len(rejected), 5)

        # Different scope has independent quota
        self.assertEqual(await check_rate_limit("concurrent_user", scope="doubts", limit=2), 1)

    async def test_ingest_and_chat_end_to_end_with_mocked_gemini(self):
        syllabus = Path(__file__).resolve().parent.parent.parent / "docs" / "CPP_Syllabus.pdf"
        pdf_bytes = syllabus.read_bytes()
        token = jwt.encode(
            {"sub": "integration_user_1", "exp": int(time.time()) + 300},
            TEST_PRIVATE_PEM,
            algorithm="RS256",
        )
        headers = {"Authorization": f"Bearer {token}"}

        async def fake_batch_embed(texts):
            return [[0.1] * 768 for _ in texts]

        async def fake_embed(text):
            return [0.1] * 768

        async def fake_stream(*args, **kwargs):
            yield "Virtual base classes solve the diamond problem. "
            yield "Quick check: Why is virtual inheritance used?"

        with patch.object(settings, "CLERK_JWT_KEY", TEST_PUBLIC_PEM), \
             patch.object(settings, "ALLOW_DEV_USER_HEADER", False), \
             patch.object(settings, "TUTOR_RATE_LIMIT_PER_HOUR", 2), \
             patch("app.routers.tutor.generate_embeddings_batch", side_effect=fake_batch_embed), \
             patch("app.services.retrieval_service.embed_text", side_effect=fake_embed), \
             patch("app.services.tutor_service.stream_content", side_effect=fake_stream):
            transport = httpx.ASGITransport(app=app)
            async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
                # 1. Ingest PDF
                ingest_res = await client.post(
                    "/tutor/ingest",
                    headers=headers,
                    files={"file": ("CPP_Syllabus.pdf", pdf_bytes, "application/pdf")},
                )
                self.assertEqual(ingest_res.status_code, 200)
                ingest_body = ingest_res.json()
                self.assertGreater(ingest_body["chunk_count"], 10)

                # 2. Chat SSE stream
                chat_res = await client.post(
                    "/tutor/chat",
                    headers=headers,
                    json={"message": "How does Unit 6 solve the diamond problem?", "k": 3},
                )
                self.assertEqual(chat_res.status_code, 200)
                body = chat_res.text
                self.assertIn('"type": "metadata"', body)
                self.assertIn('"page_number"', body)
                self.assertIn('"type": "delta"', body)
                self.assertIn('"type": "done"', body)

                # 3. Verify messages persisted in Postgres with explicit check-question state
                pool = await database.get_db_pool()
                async with pool.acquire() as conn:
                    rows = await conn.fetch(
                        "SELECT role, has_check_question, check_question_answered FROM tutor_messages WHERE user_id = $1 ORDER BY id ASC",
                        "integration_user_1",
                    )
                self.assertEqual(len(rows), 2)
                self.assertEqual(rows[0]["role"], "user")
                self.assertEqual(rows[1]["role"], "assistant")
                self.assertTrue(rows[1]["has_check_question"])
                self.assertFalse(rows[1]["check_question_answered"])

                # 4. Rate limit enforcement: 2nd request succeeds, 3rd returns 429
                chat_res_2 = await client.post(
                    "/tutor/chat",
                    headers=headers,
                    json={"message": "Explain Unit 7 polymorphism?", "k": 3},
                )
                self.assertEqual(chat_res_2.status_code, 200)

                chat_res_3 = await client.post(
                    "/tutor/chat",
                    headers=headers,
                    json={"message": "Explain Unit 8 templates?", "k": 3},
                )
                self.assertEqual(chat_res_3.status_code, 429)


if __name__ == "__main__":
    unittest.main()
