"use server";

import { auth } from "@clerk/nextjs/server";
import { withUserDb } from "@/lib/db";

export interface PaperItem {
  id: string;
  subject_id: string;
  year: number;
  file_url: string;
  uploaded_at: string;
  question_count?: number;
}

export interface TopicFrequency {
  topic: string;
  frequency: number;
  years: number[];
  probability: number;
  priority: "High" | "Medium" | "Low";
  sampleQuestions: string[];
}

export interface PaperAnalysisResult {
  totalPapers: number;
  totalQuestions: number;
  topicFrequencies: TopicFrequency[];
}

export async function getPapersBySubject(subjectId: string): Promise<PaperItem[]> {
  const { userId } = await auth();
  if (!userId) throw new Error("Unauthorized");

  const rows = await withUserDb(userId, async (sql) => {
    const subCheck = await sql`SELECT id FROM subjects WHERE id = ${subjectId} AND user_id = ${userId} AND deleted_at IS NULL`;
    if (subCheck.length === 0) throw new Error("Subject not found or unauthorized");

    return sql`
      SELECT 
        p.id, 
        p.subject_id, 
        p.year, 
        p.file_url, 
        p.uploaded_at,
        COUNT(pq.id)::int as question_count
      FROM papers p
      LEFT JOIN paper_questions pq ON p.id = pq.paper_id
      WHERE p.subject_id = ${subjectId} AND p.deleted_at IS NULL
      GROUP BY p.id
      ORDER BY p.year DESC, p.uploaded_at DESC
    `;
  });

  return rows.map((r: any) => ({
    id: r.id,
    subject_id: r.subject_id,
    year: Number(r.year),
    file_url: r.file_url,
    uploaded_at: r.uploaded_at instanceof Date ? r.uploaded_at.toISOString() : String(r.uploaded_at),
    question_count: Number(r.question_count || 0),
  }));
}

export async function getSubjectPaperAnalysis(subjectId: string): Promise<PaperAnalysisResult> {
  const { userId } = await auth();
  if (!userId) throw new Error("Unauthorized");

  const { totalPapers, rows } = await withUserDb(userId, async (sql) => {
    const subCheck = await sql`SELECT id FROM subjects WHERE id = ${subjectId} AND user_id = ${userId} AND deleted_at IS NULL`;
    if (subCheck.length === 0) throw new Error("Subject not found or unauthorized");

    const paperCountResult = await sql`
      SELECT COUNT(*)::int as count FROM papers WHERE subject_id = ${subjectId} AND deleted_at IS NULL
    `;
    const count = Number(paperCountResult[0]?.count || 0);
    if (count === 0) {
      return { totalPapers: 0, rows: [] as Record<string, any>[] };
    }

    const questionRows = await sql`
      SELECT 
        COALESCE(t.title, pq.raw_topic_label, 'General / Miscellaneous') as topic_name,
        p.year,
        pq.question_text
      FROM paper_questions pq
      JOIN papers p ON pq.paper_id = p.id
      LEFT JOIN topics t ON pq.matched_topic_id = t.id
      WHERE p.subject_id = ${subjectId} AND p.deleted_at IS NULL
    `;
    return { totalPapers: count, rows: questionRows as Record<string, any>[] };
  });

  if (totalPapers === 0) {
    return {
      totalPapers: 0,
      totalQuestions: 0,
      topicFrequencies: [],
    };
  }

  const totalQuestions = rows.length;
  const map: Record<string, { years: Set<number>; count: number; questions: string[] }> = {};

  for (const r of rows) {
    const topic = r.topic_name || "General / Miscellaneous";
    if (!map[topic]) {
      map[topic] = { years: new Set(), count: 0, questions: [] };
    }
    map[topic].count += 1;
    if (r.year) map[topic].years.add(Number(r.year));
    if (r.question_text && map[topic].questions.length < 3) {
      map[topic].questions.push(r.question_text);
    }
  }

  const topicFrequencies: TopicFrequency[] = Object.entries(map).map(([topic, data]) => {
    const yearsArr = Array.from(data.years).sort((a, b) => b - a);
    const probability = Math.min(100, Math.round((yearsArr.length / Math.max(1, totalPapers)) * 100));
    let priority: "High" | "Medium" | "Low" = "Low";
    if (probability >= 60) priority = "High";
    else if (probability >= 30) priority = "Medium";

    return {
      topic,
      frequency: data.count,
      years: yearsArr,
      probability,
      priority,
      sampleQuestions: data.questions,
    };
  });

  topicFrequencies.sort((a, b) => b.probability - a.probability || b.frequency - a.frequency);

  return {
    totalPapers,
    totalQuestions,
    topicFrequencies,
  };
}

export async function uploadAndAnalyzePaper(data: {
  subjectId: string;
  year: number;
  paperType: string;
  pdfBase64?: string;
  sampleQuestionsText?: string;
  fileName?: string;
}): Promise<PaperItem> {
  const { userId, getToken } = await auth();
  if (!userId) throw new Error("Unauthorized");

  const { topicsList } = await withUserDb(userId, async (sql) => {
    const subCheck = await sql`SELECT id FROM subjects WHERE id = ${data.subjectId} AND user_id = ${userId}`;
    if (subCheck.length === 0) throw new Error("Subject not found or unauthorized");

    const existingTopics = await sql`
      SELECT id, title FROM topics WHERE subject_id = ${data.subjectId}
    `;
    return {
      topicsList: existingTopics.map((t: any) => ({ id: t.id, title: t.title })),
    };
  });

  let backendBase = (
    process.env.BACKEND_API_URL ||
    process.env.NEXT_PUBLIC_API_URL ||
    process.env.NEXT_PUBLIC_API_BASE_URL ||
    "http://127.0.0.1:8000"
  )
    .trim()
    .replace(/\/$/, "");
  if (backendBase && !/^https?:\/\//i.test(backendBase)) {
    const isLocal = /^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(backendBase);
    backendBase = `${isLocal ? "http" : "https"}://${backendBase}`;
  }

  const token = await getToken();
  const response = await fetch(`${backendBase}/papers/analyze`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      "X-User-Id": userId,
    },
    body: JSON.stringify({
      subject_id: data.subjectId,
      year: data.year,
      paper_type: data.paperType || "Final Exam",
      pdf_base64: data.pdfBase64 ?? null,
      paper_text: data.sampleQuestionsText ?? null,
      syllabus_topics: topicsList.map((t) => t.title),
    }),
  });

  if (!response.ok) {
    const err = await response.text();
    console.error("FastAPI /papers/analyze error:", response.status, err);
    throw new Error("AI Paper Analysis failed. Please verify the uploaded PDF.");
  }

  const result = (await response.json()) as {
    questions?: Array<{ question_text: string; topic: string }>;
  };
  const extractedQuestions = Array.isArray(result.questions) ? result.questions : [];

  const fileLabel = `${data.paperType || "Exam Paper"} (${data.year}) - ${data.fileName || "paper.pdf"}`;
  const paper = await withUserDb(userId, async (sql) => {
    const paperRows = await sql`
      INSERT INTO papers (subject_id, year, file_url)
      VALUES (${data.subjectId}, ${data.year}, ${fileLabel})
      RETURNING id, subject_id, year, file_url, uploaded_at
    `;
    const inserted = paperRows[0] as any;

    for (const q of extractedQuestions) {
      if (!q.question_text) continue;

      const matched = topicsList.find(
        t => t.title.toLowerCase().trim() === (q.topic || "").toLowerCase().trim()
      );

      await sql`
        INSERT INTO paper_questions (paper_id, question_text, matched_topic_id, raw_topic_label)
        VALUES (${inserted.id}, ${q.question_text}, ${matched ? matched.id : null}, ${q.topic || "General"})
      `;
    }

    return inserted;
  });

  return {
    id: paper.id,
    subject_id: paper.subject_id,
    year: Number(paper.year),
    file_url: paper.file_url,
    uploaded_at: paper.uploaded_at instanceof Date ? paper.uploaded_at.toISOString() : String(paper.uploaded_at),
    question_count: extractedQuestions.length,
  };
}

export async function deletePaper(paperId: string): Promise<void> {
  const { userId } = await auth();
  if (!userId) throw new Error("Unauthorized");

  await withUserDb(userId, (sql) => sql`
    UPDATE papers
    SET deleted_at = now()
    WHERE id = ${paperId}
      AND deleted_at IS NULL
      AND subject_id IN (SELECT id FROM subjects WHERE user_id = ${userId})
  `);
}

export async function restorePaper(paperId: string): Promise<void> {
  const { userId } = await auth();
  if (!userId) throw new Error("Unauthorized");

  await withUserDb(userId, (sql) => sql`
    UPDATE papers
    SET deleted_at = NULL
    WHERE id = ${paperId}
      AND subject_id IN (SELECT id FROM subjects WHERE user_id = ${userId})
  `);
}
