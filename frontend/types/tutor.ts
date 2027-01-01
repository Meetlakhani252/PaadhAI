export interface SourceItem {
  chunk_id: number;
  document_id: number;
  document_title: string;
  page_number?: number | null;
  section_heading?: string | null;
  distance?: number;
}

export interface ChatMessage {
  id: string | number;
  role: "user" | "assistant";
  content: string;
  sources?: SourceItem[];
  source_chunk_ids?: number[];
  created_at?: string;
  isLoading?: boolean;
}

export interface DocumentItem {
  id: number;
  title: string;
  created_at: string;
  chunk_count: number;
}

export interface ProgressItem {
  topic: string;
  mastery_score: number;
  last_revised: string;
}

export type TutorSidePanelType = "materials" | "mastery" | null;
