export type MaterialType = "video" | "notes" | "cheatsheet" | "link";
export type MaterialVisibility = "public" | "private";

export type StudyMaterial = {
  id: string;
  userId?: string;
  title: string;
  description: string;
  type: MaterialType;
  url: string;
  subjectName: string;
  topicName?: string;
  authorOrChannel?: string;
  durationOrPages?: string;
  visibility?: MaterialVisibility;
  postedByName?: string;
  postedByUsername?: string;
  postedByAvatar?: string | null;
  isCustom?: boolean;
  isOwner?: boolean;
  createdAt?: string;
};

// No default/sample materials — the library is built entirely from what
// each user adds via the "Add Material" button.
export const DEFAULT_MATERIALS: StudyMaterial[] = [];
