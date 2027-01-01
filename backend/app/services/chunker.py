import re
from typing import Any, Dict, List, Optional

HEADING_PATTERNS = (
    re.compile(r"^(Unit\s+\d+\s*:.*|Appendix\s+[A-Z]\s*:.*)$", re.IGNORECASE),
    re.compile(r"^#{1,6}\s+.+$"),
    re.compile(r"^\d+(\.\d+)*\s+[A-Z][A-Za-z0-9\s,&()/-]{2,70}$"),
    re.compile(
        r"^(Course\s+Overview|Course\s+objectives|Course\s+outcomes|Course\s+structure|"
        r"Learning\s+objectives|Contents|Illustrative\s+code|Practical\s+Component|"
        r"Mini-project\s+guidelines|Assessment\s+Scheme.*|End-semester\s+paper\s+pattern.*|"
        r"Cognitive-level\s+distribution|Grading\s+scale.*|Indicative\s+Weekly\s+Teaching\s+Plan|"
        r"Reference\s+Books.*|Textbooks|Reference\s+books|Online\s+resources.*)$",
        re.IGNORECASE,
    ),
)

CODE_START_RE = re.compile(
    r"^\s*(#include\b|#define\b|#pragma\b|template\s*<|class\s+\w+|struct\s+\w+|"
    r"namespace\s+\w+|using\s+namespace\b|public:|private:|protected:|"
    r"(?:int|void|double|float|char|bool|auto|std::\w+)\s+\w+\s*\()"
)
FORMULA_RE = re.compile(r"(\$\$|\\\[|\\\]|∑|∫|∀|∃|≤|≥|≠|→|≈|O\([^)]+\))")
TABLE_ROW_RE = re.compile(r"(\|.+\||\t|\s{3,})")


def _is_heading(line: str) -> bool:
    s = line.strip()
    if not s or len(s) > 100 or s.endswith((".", ";", "{", "}")):
        return False
    return any(p.match(s) for p in HEADING_PATTERNS)


def _is_code_line(line: str) -> bool:
    s = line.strip()
    if not s:
        return False
    if CODE_START_RE.match(s):
        return True
    if s.startswith("//") or s.endswith((";", "{", "}")) or "std::" in s or "<<" in s or ">>" in s:
        return True
    return False


def _is_table_line(line: str) -> bool:
    s = line.strip()
    if not s:
        return False
    if s.startswith("|") and s.endswith("|"):
        return True
    return bool(TABLE_ROW_RE.search(line)) and len(s.split()) >= 3


def _split_page_into_blocks(text: str) -> List[Dict[str, str]]:
    """
    Splits a single page's text into atomic structural blocks:
    heading, code, table, formula, paragraph.
    Code blocks, tables, and formulas are kept intact as single blocks.
    """
    lines = text.splitlines()
    blocks: List[Dict[str, str]] = []
    i = 0
    n = len(lines)

    while i < n:
        line = lines[i]
        stripped = line.strip()

        if not stripped:
            i += 1
            continue

        # 1. Fenced code block (``` ... ```)
        if stripped.startswith("```"):
            buf = [line]
            i += 1
            while i < n:
                buf.append(lines[i])
                if lines[i].strip().startswith("```"):
                    i += 1
                    break
                i += 1
            blocks.append({"type": "code", "text": "\n".join(buf)})
            continue

        # 2. Heading
        if _is_heading(stripped):
            blocks.append({"type": "heading", "text": stripped})
            i += 1
            continue

        # 3. C++/brace-delimited or #include code block
        if _is_code_line(line):
            buf = [line]
            brace_depth = line.count("{") - line.count("}")
            i += 1
            while i < n:
                nxt = lines[i]
                nxt_s = nxt.strip()
                if not nxt_s and brace_depth <= 0:
                    break
                if brace_depth > 0 or _is_code_line(nxt):
                    buf.append(nxt)
                    brace_depth += nxt.count("{") - nxt.count("}")
                    i += 1
                    if brace_depth <= 0 and nxt_s.endswith("}") and not _is_code_line(lines[i] if i < n else ""):
                        # Consume trailing comment line like "// output" if directly attached
                        if i < n and lines[i].strip().startswith("//"):
                            buf.append(lines[i])
                            i += 1
                        break
                else:
                    break
            blocks.append({"type": "code", "text": "\n".join(buf)})
            continue

        # 4. Formula block ($$...$$ or \[...\] or math lines)
        if stripped.startswith(("$$", r"\[")) or FORMULA_RE.search(stripped):
            buf = [line]
            in_display = stripped.startswith(("$$", r"\[")) and not stripped.endswith(("$$", r"\]"))
            i += 1
            while i < n:
                nxt = lines[i]
                nxt_s = nxt.strip()
                if not nxt_s and not in_display:
                    break
                if in_display or FORMULA_RE.search(nxt_s):
                    buf.append(nxt)
                    i += 1
                    if in_display and nxt_s.endswith(("$$", r"\]")):
                        break
                else:
                    break
            blocks.append({"type": "formula", "text": "\n".join(buf)})
            continue

        # 5. Table block (2+ consecutive table-like lines)
        if _is_table_line(line) and i + 1 < n and _is_table_line(lines[i + 1]):
            buf = [line]
            i += 1
            while i < n and lines[i].strip() and (_is_table_line(lines[i]) or not _is_heading(lines[i])):
                # Stop table if we hit a clear new heading or code block
                if _is_code_line(lines[i]) or _is_heading(lines[i]):
                    break
                buf.append(lines[i])
                i += 1
            blocks.append({"type": "table", "text": "\n".join(buf)})
            continue

        # 6. Paragraph block
        buf = [line]
        i += 1
        while i < n:
            nxt = lines[i]
            nxt_s = nxt.strip()
            if not nxt_s or _is_heading(nxt_s) or _is_code_line(nxt) or nxt_s.startswith("```"):
                break
            buf.append(nxt)
            i += 1
        blocks.append({"type": "paragraph", "text": "\n".join(buf)})

    return blocks


def chunk_pages(
    pages: List[Dict[str, Any]],
    max_chars: int = 1400,
    min_chars: int = 200,
) -> List[Dict[str, Any]]:
    """
    Heading- and paragraph-aware chunker that keeps code blocks, tables,
    and formulas intact, and records page_number and section_heading.
    """
    chunks: List[Dict[str, Any]] = []
    current_parts: List[str] = []
    current_len = 0
    current_page: Optional[int] = None
    current_heading: Optional[str] = None
    chunk_heading: Optional[str] = None

    def flush() -> None:
        nonlocal current_parts, current_len, current_page, chunk_heading
        if not current_parts:
            return
        content = "\n\n".join(current_parts).strip()
        if content:
            chunks.append({
                "content": content,
                "page_number": current_page,
                "section_heading": chunk_heading,
            })
        current_parts = []
        current_len = 0
        current_page = None
        chunk_heading = None

    for page in pages:
        page_num = page.get("page_number")
        text = page.get("text", "")
        if not text or not text.strip():
            continue

        blocks = _split_page_into_blocks(text)
        for block in blocks:
            b_type = block["type"]
            b_text = block["text"].strip()
            if not b_text:
                continue

            if b_type == "heading":
                # Flush previous section if we already have substantial content
                if current_parts and current_len >= min_chars:
                    flush()
                current_heading = b_text
                if current_page is None:
                    current_page = page_num
                if chunk_heading is None:
                    chunk_heading = current_heading
                current_parts.append(b_text)
                current_len += len(b_text) + 2
                continue

            # If adding this block would exceed max_chars and we already have content, flush first.
            # Atomic blocks (code, table, formula) are never split internally.
            if current_parts and (current_len + len(b_text) + 2 > max_chars):
                flush()
                if current_heading:
                    current_parts.append(current_heading)
                    current_len += len(current_heading) + 2
                    chunk_heading = current_heading

            if current_page is None:
                current_page = page_num
            if chunk_heading is None:
                chunk_heading = current_heading

            current_parts.append(b_text)
            current_len += len(b_text) + 2

    flush()
    return chunks
