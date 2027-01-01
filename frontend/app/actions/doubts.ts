"use server";

import { auth } from "@clerk/nextjs/server";
import { withUserDb } from "@/lib/db";

export interface GroundingSource {
  title: string;
  url: string;
}

export interface DoubtItem {
  id: string;
  subject_id: string;
  user_id: string;
  question_text: string;
  image_url: string | null;
  answer_text: string | null;
  created_at: string;
  sources?: GroundingSource[];
  web_search_used?: boolean;
}

const DAILY_LIMIT = 25;

export async function getDoubtsBySubject(subjectId: string): Promise<DoubtItem[]> {
  const { userId } = await auth();
  if (!userId) {
    throw new Error("Unauthorized");
  }

  const rows = await withUserDb(userId, (sql) => sql`
    SELECT id, subject_id, user_id, question_text, image_url, answer_text, created_at
    FROM doubts
    WHERE subject_id = ${subjectId} AND user_id = ${userId} AND deleted_at IS NULL
    ORDER BY created_at DESC
  `);

  return rows.map((r: any) => {
    let parsedSources: GroundingSource[] = [];
    let webUsed = false;
    let cleanAnswer = r.answer_text || "";

    // Parse grounded sources if tagged in answer_text
    if (cleanAnswer.includes("\n<!-- RAG_SOURCES:")) {
      try {
        const parts = cleanAnswer.split("\n<!-- RAG_SOURCES:");
        cleanAnswer = parts[0];
        const jsonStr = parts[1].replace("-->", "").trim();
        parsedSources = JSON.parse(jsonStr);
        webUsed = parsedSources.length > 0;
      } catch {
        // ignore parse error
      }
    }

    return {
      ...r,
      answer_text: cleanAnswer,
      sources: parsedSources,
      web_search_used: webUsed,
      created_at: r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at),
    };
  }) as DoubtItem[];
}

export async function getUserDailyDoubtUsage(): Promise<{ used: number; limit: number }> {
  const { userId } = await auth();
  if (!userId) {
    throw new Error("Unauthorized");
  }

  const countResult = await withUserDb(userId, (sql) => sql`
    SELECT count(*)::int as count
    FROM doubts
    WHERE user_id = ${userId} AND created_at >= CURRENT_DATE
  `);

  const used = Number(countResult[0]?.count || 0);
  return { used, limit: DAILY_LIMIT };
}

export async function createAndSolveDoubt(data: {
  subjectId: string;
  questionText: string;
  imageBase64?: string;
  mimeType?: string;
  enableWebSearch?: boolean;
}): Promise<DoubtItem> {
  const { userId, getToken } = await auth();
  if (!userId) {
    throw new Error("Unauthorized");
  }

  const { used, limit } = await getUserDailyDoubtUsage();
  if (used >= limit) {
    throw new Error(`Daily AI limit reached (${limit}/${limit} doubts). Please try again tomorrow.`);
  }

  const userQuery = data.questionText.trim()
    ? data.questionText
    : "Please solve and explain the question or concept shown in the image step-by-step.";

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
  const response = await fetch(`${backendBase}/doubts/solve`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      "X-User-Id": userId,
    },
    body: JSON.stringify({
      subject_id: data.subjectId,
      question_text: userQuery,
      image_base64: data.imageBase64 ?? null,
      mime_type: data.mimeType || "image/jpeg",
      enable_web_search: data.enableWebSearch !== false,
    }),
  });

  if (!response.ok) {
    const errBody = await response.text();
    console.error("FastAPI /doubts/solve failed:", response.status, errBody);
    throw new Error("AI Tutor is currently busy. Please try again in a few moments.");
  }

  const solved = (await response.json()) as {
    answer_text: string;
    sources?: GroundingSource[];
    web_search_used?: boolean;
  };

  const answerText = solved.answer_text || "No explanation could be generated.";
  const uniqueSources: GroundingSource[] = Array.from(
    new Map((solved.sources || []).map((s) => [s.url, s])).values()
  );
  const webSearchUsed = Boolean(solved.web_search_used) || uniqueSources.length > 0;

  // Append serializable metadata tag into DB row for seamless recovery
  let dbStoredAnswer = answerText;
  if (uniqueSources.length > 0) {
    dbStoredAnswer += `\n<!-- RAG_SOURCES:${JSON.stringify(uniqueSources)} -->`;
  }

  const storedImageUrl = data.imageBase64
    ? `data:${data.mimeType || "image/jpeg"};base64,${data.imageBase64}`
    : null;

  const rows = await withUserDb(userId, (sql) => sql`
    INSERT INTO doubts (subject_id, user_id, question_text, image_url, answer_text)
    VALUES (${data.subjectId}, ${userId}, ${userQuery}, ${storedImageUrl}, ${dbStoredAnswer})
    RETURNING id, subject_id, user_id, question_text, image_url, answer_text, created_at
  `);

  const r = rows[0] as any;
  return {
    ...r,
    answer_text: answerText,
    sources: uniqueSources,
    web_search_used: webSearchUsed,
    created_at: r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at),
  } as DoubtItem;
}

export async function deleteDoubt(doubtId: string): Promise<void> {
  const { userId } = await auth();
  if (!userId) {
    throw new Error("Unauthorized");
  }

  await withUserDb(userId, (sql) => sql`
    UPDATE doubts
    SET deleted_at = now()
    WHERE id = ${doubtId} AND user_id = ${userId} AND deleted_at IS NULL
  `);
}

export async function restoreDoubt(doubtId: string): Promise<void> {
  const { userId } = await auth();
  if (!userId) {
    throw new Error("Unauthorized");
  }

  await withUserDb(userId, (sql) => sql`
    UPDATE doubts
    SET deleted_at = NULL
    WHERE id = ${doubtId} AND user_id = ${userId}
  `);
}
