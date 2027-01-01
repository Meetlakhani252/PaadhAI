"use client";

import { useState, useCallback, useEffect, useRef } from "react";
import { toast } from "sonner";
import type { DocumentItem } from "@/types/tutor";
import type { TutorAuthFetch } from "./useTutorAuthFetch";

interface UseTutorDocumentsOptions {
  authFetch: TutorAuthFetch;
  userId: string | null | undefined;
}

export function useTutorDocuments({ authFetch, userId }: UseTutorDocumentsOptions) {
  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [isLoadingDocuments, setIsLoadingDocuments] = useState(false);
  const [documentsError, setDocumentsError] = useState<string | null>(null);
  const [deletingDocId, setDeletingDocId] = useState<number | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const fetchDocuments = useCallback(async () => {
    if (!userId) return;
    setIsLoadingDocuments(true);
    setDocumentsError(null);
    try {
      const res = await authFetch("/tutor/documents");
      if (!res.ok) throw new Error(`Failed to load materials (${res.status})`);
      const data: DocumentItem[] = await res.json();
      setDocuments(data);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Failed to load study materials";
      setDocumentsError(message);
    } finally {
      setIsLoadingDocuments(false);
    }
  }, [authFetch, userId]);

  useEffect(() => {
    if (userId) {
      fetchDocuments();
    }
  }, [userId, fetchDocuments]);

  const handleDeleteDocument = useCallback(
    async (docId: number, title: string) => {
      const index = documents.findIndex((d) => d.id === docId);
      const removed = index >= 0 ? documents[index] : null;
      setDeletingDocId(docId);
      try {
        const res = await authFetch(`/tutor/documents/${docId}`, {
          method: "DELETE",
        });
        if (!res.ok) throw new Error("Failed to delete document");
        setDocuments((prev) => prev.filter((d) => d.id !== docId));
        toast.success(`Deleted "${title}"`, {
          action: removed
            ? {
                label: "Undo",
                onClick: async () => {
                  try {
                    const restoreRes = await authFetch(`/tutor/documents/${docId}/restore`, {
                      method: "POST",
                    });
                    if (!restoreRes.ok) throw new Error("Failed to restore document");
                    setDocuments((prev) => {
                      if (prev.some((d) => d.id === removed.id)) return prev;
                      const next = [...prev];
                      next.splice(Math.min(index, next.length), 0, removed);
                      return next;
                    });
                    toast.success(`Restored "${title}"`);
                  } catch (err: unknown) {
                    const message = err instanceof Error ? err.message : "Failed to restore document";
                    toast.error(message);
                  }
                },
              }
            : undefined,
        });
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : "Failed to delete document";
        toast.error(message);
      } finally {
        setDeletingDocId(null);
      }
    },
    [authFetch, documents]
  );

  const handleFileUpload = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;

      if (!file.name.toLowerCase().endsWith(".pdf")) {
        toast.error("Please upload a PDF document.");
        return;
      }

      setIsUploading(true);
      const toastId = toast.loading(`Uploading and indexing "${file.name}"...`);

      try {
        const formData = new FormData();
        formData.append("file", file);
        formData.append("title", file.name);

        const response = await authFetch("/tutor/ingest", {
          method: "POST",
          body: formData,
        });

        const data = await response.json();
        if (!response.ok) {
          throw new Error(data.detail || "Failed to index PDF document");
        }

        toast.success(`Indexed "${file.name}" (${data.chunk_count} chunks ready)`, { id: toastId });
        await fetchDocuments();
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : "Failed to upload document";
        toast.error(message, { id: toastId });
      } finally {
        setIsUploading(false);
        if (fileInputRef.current) fileInputRef.current.value = "";
      }
    },
    [authFetch, fetchDocuments]
  );

  return {
    documents,
    isLoadingDocuments,
    documentsError,
    deletingDocId,
    isUploading,
    fileInputRef,
    fetchDocuments,
    handleDeleteDocument,
    handleFileUpload,
  };
}
