"use server";

import { auth, currentUser } from "@clerk/nextjs/server";
import { sql } from "@/lib/db";
import {
  MaterialType,
  MaterialVisibility,
  StudyMaterial,
} from "@/lib/materials-data";

async function ensureTable() {
  await sql`
    CREATE TABLE IF NOT EXISTS study_materials (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT,
      type TEXT NOT NULL,
      url TEXT NOT NULL,
      subject_name TEXT NOT NULL,
      topic_name TEXT,
      author_or_channel TEXT,
      visibility TEXT NOT NULL DEFAULT 'public',
      author_name TEXT,
      author_avatar TEXT,
      created_at TIMESTAMPTZ DEFAULT now()
    )
  `;
  await sql`
    ALTER TABLE study_materials ADD COLUMN IF NOT EXISTS author_name TEXT
  `;
  await sql`
    ALTER TABLE study_materials ADD COLUMN IF NOT EXISTS author_avatar TEXT
  `;
}

function toUsername(name: string): string {
  const slug = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "");
  return `@${slug || "student"}`;
}

function mapRow(r: any, currentUserId: string | null): StudyMaterial {
  const postedByName = r.author_name ? String(r.author_name) : "Student";
  return {
    id: String(r.id),
    userId: String(r.user_id),
    title: String(r.title),
    description: r.description ? String(r.description) : "",
    type: (r.type as MaterialType) || "link",
    url: String(r.url),
    subjectName: String(r.subject_name),
    topicName: r.topic_name ? String(r.topic_name) : undefined,
    authorOrChannel: r.author_or_channel ? String(r.author_or_channel) : undefined,
    visibility: r.visibility === "private" ? "private" : "public",
    postedByName,
    postedByUsername: toUsername(postedByName),
    postedByAvatar: r.author_avatar ? String(r.author_avatar) : null,
    isCustom: true,
    isOwner: Boolean(currentUserId && r.user_id === currentUserId),
    createdAt:
      r.created_at instanceof Date
        ? r.created_at.toISOString()
        : String(r.created_at),
  };
}

export async function getMaterials(): Promise<StudyMaterial[]> {
  const { userId } = await auth();
  await ensureTable();

  const rows = userId
    ? await sql`
        SELECT id, user_id, title, description, type, url, subject_name, topic_name, author_or_channel, visibility, author_name, author_avatar, created_at
        FROM study_materials
        WHERE visibility = 'public' OR user_id = ${userId}
        ORDER BY created_at DESC
      `
    : await sql`
        SELECT id, user_id, title, description, type, url, subject_name, topic_name, author_or_channel, visibility, author_name, author_avatar, created_at
        FROM study_materials
        WHERE visibility = 'public'
        ORDER BY created_at DESC
      `;

  return rows.map((r: any) => mapRow(r, userId));
}

export async function createMaterial(data: {
  title: string;
  description: string;
  type: MaterialType;
  url: string;
  subjectName: string;
  topicName?: string;
  authorOrChannel?: string;
  visibility: MaterialVisibility;
  authorName?: string;
  authorAvatar?: string | null;
}): Promise<StudyMaterial> {
  const { userId } = await auth();
  if (!userId) {
    throw new Error("Unauthorized");
  }

  await ensureTable();

  const user = await currentUser();
  const clerkName =
    user?.fullName ||
    user?.firstName ||
    user?.username ||
    user?.primaryEmailAddress?.emailAddress?.split("@")[0] ||
    "Student";

  const resolvedAuthorName = data.authorName?.trim() || clerkName;
  const resolvedAuthorAvatar =
    data.authorAvatar !== undefined
      ? data.authorAvatar
      : (user?.imageUrl ?? null);

  const visibilityVal: MaterialVisibility =
    data.visibility === "private" ? "private" : "public";

  const rows = await sql`
    INSERT INTO study_materials (
      user_id,
      title,
      description,
      type,
      url,
      subject_name,
      topic_name,
      author_or_channel,
      visibility,
      author_name,
      author_avatar
    )
    VALUES (
      ${userId},
      ${data.title},
      ${data.description},
      ${data.type},
      ${data.url},
      ${data.subjectName},
      ${data.topicName ?? null},
      ${data.authorOrChannel ?? null},
      ${visibilityVal},
      ${resolvedAuthorName},
      ${resolvedAuthorAvatar}
    )
    RETURNING id, user_id, title, description, type, url, subject_name, topic_name, author_or_channel, visibility, author_name, author_avatar, created_at
  `;

  return mapRow(rows[0], userId);
}

export async function updateMaterialVisibility(
  materialId: string,
  visibility: MaterialVisibility
): Promise<StudyMaterial> {
  const { userId } = await auth();
  if (!userId) {
    throw new Error("Unauthorized");
  }

  const visibilityVal: MaterialVisibility =
    visibility === "private" ? "private" : "public";

  const rows = await sql`
    UPDATE study_materials
    SET visibility = ${visibilityVal}
    WHERE id = ${materialId} AND user_id = ${userId}
    RETURNING id, user_id, title, description, type, url, subject_name, topic_name, author_or_channel, visibility, author_name, author_avatar, created_at
  `;

  if (rows.length === 0) {
    throw new Error("Material not found or unauthorized");
  }

  return mapRow(rows[0], userId);
}

export async function deleteMaterial(materialId: string): Promise<void> {
  const { userId } = await auth();
  if (!userId) {
    throw new Error("Unauthorized");
  }

  await sql`
    DELETE FROM study_materials
    WHERE id = ${materialId} AND user_id = ${userId}
  `;
}
