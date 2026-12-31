"use server";

import { auth } from "@clerk/nextjs/server";
import { withUserDb } from "@/lib/db";
import { Topic } from "@/types";

export async function getTopicsBySubject(subjectId: string): Promise<Topic[]> {
  const { userId } = await auth();
  if (!userId) {
    throw new Error("Unauthorized");
  }

  const rows = await withUserDb(userId, async (sql) => {
    const subjectCheck = await sql`
      SELECT id FROM subjects WHERE id = ${subjectId} AND user_id = ${userId} AND deleted_at IS NULL
    `;
    if (subjectCheck.length === 0) {
      throw new Error("Subject not found or unauthorized");
    }

    return sql`
      SELECT id, subject_id, title, status, is_weak, created_at
      FROM topics
      WHERE subject_id = ${subjectId} AND deleted_at IS NULL
      ORDER BY created_at ASC
    `;
  });

  return rows.map((r: any) => ({
    ...r,
    created_at: r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at),
    is_weak: Boolean(r.is_weak),
  })) as Topic[];
}

export async function addTopics(subjectId: string, titles: string[]): Promise<Topic[]> {
  const { userId } = await auth();
  if (!userId) {
    throw new Error("Unauthorized");
  }

  return withUserDb(userId, async (sql) => {
    const subjectCheck = await sql`
      SELECT id FROM subjects WHERE id = ${subjectId} AND user_id = ${userId}
    `;
    if (subjectCheck.length === 0) {
      throw new Error("Subject not found or unauthorized");
    }

    const insertedTopics: Topic[] = [];

    for (const title of titles) {
      const rows = await sql`
        INSERT INTO topics (subject_id, title, status, is_weak)
        VALUES (${subjectId}, ${title}, 'Not Started', false)
        RETURNING id, subject_id, title, status, is_weak, created_at
      `;
      insertedTopics.push({
        ...(rows[0] as any),
        created_at: (rows[0] as any).created_at instanceof Date ? (rows[0] as any).created_at.toISOString() : String((rows[0] as any).created_at),
        is_weak: Boolean((rows[0] as any).is_weak),
      } as Topic);
    }

    return insertedTopics;
  });
}

export async function updateTopicStatus(topicId: string, status: Topic["status"]): Promise<void> {
  const { userId } = await auth();
  if (!userId) {
    throw new Error("Unauthorized");
  }

  await withUserDb(userId, (sql) => sql`
    UPDATE topics
    SET status = ${status}
    WHERE id = ${topicId}
      AND deleted_at IS NULL
      AND subject_id IN (SELECT id FROM subjects WHERE user_id = ${userId} AND deleted_at IS NULL)
  `);
}

export async function toggleTopicWeak(topicId: string, isWeak: boolean): Promise<void> {
  const { userId } = await auth();
  if (!userId) {
    throw new Error("Unauthorized");
  }

  await withUserDb(userId, (sql) => sql`
    UPDATE topics
    SET is_weak = ${isWeak}
    WHERE id = ${topicId}
      AND deleted_at IS NULL
      AND subject_id IN (SELECT id FROM subjects WHERE user_id = ${userId} AND deleted_at IS NULL)
  `);
}

export async function deleteTopic(topicId: string): Promise<void> {
  const { userId } = await auth();
  if (!userId) {
    throw new Error("Unauthorized");
  }

  await withUserDb(userId, (sql) => sql`
    UPDATE topics
    SET deleted_at = now()
    WHERE id = ${topicId}
      AND deleted_at IS NULL
      AND subject_id IN (SELECT id FROM subjects WHERE user_id = ${userId})
  `);
}

export async function restoreTopic(topicId: string): Promise<void> {
  const { userId } = await auth();
  if (!userId) {
    throw new Error("Unauthorized");
  }

  await withUserDb(userId, (sql) => sql`
    UPDATE topics
    SET deleted_at = NULL
    WHERE id = ${topicId}
      AND subject_id IN (SELECT id FROM subjects WHERE user_id = ${userId})
  `);
}

