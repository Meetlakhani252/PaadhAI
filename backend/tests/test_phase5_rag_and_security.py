import json
import sys
import unittest
from pathlib import Path
from unittest.mock import AsyncMock, MagicMock, patch

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from fastapi import HTTPException
from fastapi.testclient import TestClient

from app.config import DEFAULT_GEMINI_MODEL, settings
from app.main import app
from app.services.chunker import chunk_pages
from app.services.pdf_parser import PDFParser
from app.services.progress_service import grade_student_answer
from app.services.retrieval_service import retrieve
from app.services.tutor_service import (
    extract_check_question,
    is_topic_change_message,
    stream_tutor_response,
)
from app.utils.rate_limiter import check_rate_limit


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


class Phase5Tests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        pass

    def test_topic_matcher_removed_and_verified_models(self):
        topic_matcher_path = Path(__file__).resolve().parent.parent / "app" / "services" / "topic_matcher.py"
        self.assertFalse(topic_matcher_path.exists())
        self.assertEqual(DEFAULT_GEMINI_MODEL, "gemini-3.8-flash")
        self.assertIn("gemini-3.5-flash", settings.GEMINI_FALLBACK_MODELS)
        self.assertNotIn("gemini-2.5-flash", settings.GEMINI_FALLBACK_MODELS)

    def test_structure_aware_chunking_preserves_code_tables_and_pages(self):
        sample_pages = [
            {
                "page_number": 5,
                "text": (
                    "Unit 2: Control Flow and Functions\n"
                    "Functions support overloading and default arguments.\n\n"
                    "Illustrative code\n"
                    "#include <iostream>\n"
                    "int power(int base, int exp = 2) {\n"
                    "    int result = 1;\n"
                    "    for (int i = 0; i < exp; ++i) { result *= base; }\n"
                    "    return result;\n"
                    "}\n"
                ),
            },
            {
                "page_number": 16,
                "text": (
                    "Assessment Scheme and Examination Pattern\n"
                    "Section   Question type   Marks each   Total\n"
                    "A         MCQ             1            10\n"
                    "B         Short answer    6            30\n"
                    "C         Long answer     10           30\n"
                ),
            },
        ]
        chunks = chunk_pages(sample_pages, max_chars=260, min_chars=80)
        self.assertGreaterEqual(len(chunks), 2)
        for ch in chunks:
            self.assertIsNotNone(ch["page_number"])
            self.assertEqual(ch["content"].count("{"), ch["content"].count("}"))
        code_chunks = [c for c in chunks if "int power(" in c["content"]]
        self.assertEqual(len(code_chunks), 1)
        self.assertEqual(code_chunks[0]["page_number"], 5)
        self.assertIn("return result;", code_chunks[0]["content"])

    def test_pdf_parser_pages_on_cpp_syllabus(self):
        syllabus = Path(__file__).resolve().parent.parent.parent / "docs" / "CPP_Syllabus.pdf"
        parser = PDFParser()
        pages = parser.parse_pdf_pages_bytes(syllabus.read_bytes())
        self.assertEqual(len(pages), 19)
        self.assertEqual(pages[0]["page_number"], 1)
        self.assertEqual(pages[-1]["page_number"], 19)

    async def test_progress_service_uses_response_schema(self):
        fake_resp = {
            "candidates": [
                {
                    "content": {
                        "parts": [
                            {
                                "text": json.dumps(
                                    {
                                        "topic": "Polymorphism",
                                        "grade": "correct",
                                        "feedback": "Spot on explanation of virtual dispatch.",
                                    }
                                )
                            }
                        ]
                    }
                }
            ]
        }
        with patch("app.services.progress_service.generate_content", AsyncMock(return_value=fake_resp)) as mock_gen:
            res = await grade_student_answer(
                question="Why do we need a virtual destructor?",
                answer="So deleting through a base pointer invokes the derived destructor.",
                suggested_topic="Polymorphism",
            )
            self.assertEqual(res["grade"], "correct")
            self.assertEqual(res["topic"], "Polymorphism")
            _, kwargs = mock_gen.call_args
            self.assertEqual(kwargs["response_mime_type"], "application/json")
            self.assertIn("grade", kwargs["response_schema"]["properties"])

    def test_paper_analyzer_uses_response_schema(self):
        fake_resp = {
            "candidates": [
                {
                    "content": {
                        "parts": [
                            {
                                "text": json.dumps(
                                    [
                                        {
                                            "question_text": "Explain virtual base classes.",
                                            "topic": "Inheritance",
                                        }
                                    ]
                                )
                            }
                        ]
                    }
                }
            ]
        }
        with patch("app.routers.paper_analyzer.check_rate_limit", AsyncMock(return_value=1)), \
             patch("app.routers.paper_analyzer.generate_content", AsyncMock(return_value=fake_resp)) as mock_gen:
            client = TestClient(app)
            res = client.post(
                "/papers/analyze",
                headers={"X-User-Id": "user_test_1"},
                json={
                    "subject_id": "sub_1",
                    "year": 2025,
                    "paper_text": "Q1. Explain virtual base classes.",
                    "syllabus_topics": ["Inheritance"],
                },
            )
            self.assertEqual(res.status_code, 200)
            body = res.json()
            self.assertEqual(body["total_extracted"], 1)
            self.assertEqual(body["matched_topics"], ["Inheritance"])
            _, kwargs = mock_gen.call_args
            self.assertEqual(kwargs["response_mime_type"], "application/json")
            self.assertEqual(kwargs["response_schema"]["type"], "ARRAY")

    async def test_hybrid_retrieval_applies_cutoff_and_returns_page_number(self):
        mock_conn = MagicMock()
        mock_conn.transaction.return_value = FakeTransaction()
        mock_conn.execute = AsyncMock()
        mock_conn.fetch = AsyncMock(
            return_value=[
                {
                    "chunk_id": 42,
                    "document_id": 7,
                    "content": "Virtual base classes solve the diamond problem.",
                    "chunk_index": 3,
                    "page_number": 9,
                    "section_heading": "Unit 6: Inheritance",
                    "document_title": "CPP_Syllabus.pdf",
                    "distance": 0.21,
                    "rrf_score": 0.032,
                }
            ]
        )
        mock_pool = MagicMock()
        mock_pool.acquire.return_value = FakeAcquire(mock_conn)

        with patch("app.services.retrieval_service.embed_text", AsyncMock(return_value=[0.1] * 768)), \
             patch("app.database.get_db_pool", AsyncMock(return_value=mock_pool)):
            results = await retrieve("user_1", "diamond problem", k=5, distance_cutoff=0.55)
            self.assertEqual(len(results), 1)
            self.assertEqual(results[0]["page_number"], 9)
            self.assertEqual(results[0]["section_heading"], "Unit 6: Inheritance")
            sql_query = mock_conn.fetch.call_args[0][0]
            self.assertIn("content_tsv", sql_query)
            self.assertIn("websearch_to_tsquery", sql_query)

    def test_topic_change_detection_and_check_question_extraction(self):
        has_q, q_text = extract_check_question(
            "Virtual destructors ensure derived cleanup.\n\nQuick check: What happens if ~Shape() is non-virtual?"
        )
        self.assertTrue(has_q)
        self.assertIn("~Shape()", q_text)

        no_q, _ = extract_check_question("This isn't in your study material. General hint: check STL docs?")
        self.assertFalse(no_q)

        self.assertTrue(
            is_topic_change_message(
                "Explain smart pointers in Unit 11?",
                pending_topic="Inheritance",
                retrieved_chunks=[{"section_heading": "Unit 11: Modern C++"}],
            )
        )
        self.assertFalse(
            is_topic_change_message(
                "It causes undefined behavior and leaks the derived part.",
                pending_topic="Polymorphism",
                retrieved_chunks=[{"section_heading": "Unit 7: Polymorphism"}],
            )
        )

    async def test_topic_change_does_not_grade_or_lower_mastery(self):
        pending_row = {
            "id": 99,
            "content": "Explain inheritance. Quick check: What is a virtual base class?",
            "has_check_question": True,
            "check_question_text": "What is a virtual base class?",
            "check_question_topic": "Inheritance",
            "check_question_answered": False,
        }
        mock_conn = MagicMock()
        mock_conn.transaction.return_value = FakeTransaction()
        mock_conn.fetchrow = AsyncMock(return_value=pending_row)
        mock_conn.execute = AsyncMock()
        mock_pool = MagicMock()
        mock_pool.acquire.return_value = FakeAcquire(mock_conn)

        async def fake_stream(*args, **kwargs):
            yield "Templates allow generic programming."

        with patch("app.services.tutor_service.retrieve", AsyncMock(return_value=[])), \
             patch("app.database.get_db_pool", AsyncMock(return_value=mock_pool)), \
             patch("app.services.tutor_service.grade_and_record_progress", AsyncMock()) as mock_grade, \
             patch("app.services.tutor_service.stream_content", fake_stream):
            events = [
                ev
                async for ev in stream_tutor_response(
                    user_id="user_1",
                    question="What are function templates in Unit 8?",
                    k=5,
                )
            ]
            mock_grade.assert_not_awaited()
            self.assertFalse(any('"type": "progress"' in e for e in events))

    def test_ingest_enforces_streaming_size_limit_without_full_read(self):
        client = TestClient(app)
        oversized = b"%PDF-1.4\n" + (b"A" * 2048)
        with patch.object(settings, "MAX_INGEST_FILE_SIZE_BYTES", 512):
            res = client.post(
                "/tutor/ingest",
                headers={"X-User-Id": "user_test_1"},
                files={"file": ("big.pdf", oversized, "application/pdf")},
            )
        self.assertEqual(res.status_code, 413)


if __name__ == "__main__":
    unittest.main()
