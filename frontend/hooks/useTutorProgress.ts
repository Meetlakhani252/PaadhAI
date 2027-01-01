"use client";

import { useState, useCallback, useEffect } from "react";
import type { ProgressItem } from "@/types/tutor";
import type { TutorAuthFetch } from "./useTutorAuthFetch";

interface UseTutorProgressOptions {
  authFetch: TutorAuthFetch;
  userId: string | null | undefined;
}

export function useTutorProgress({ authFetch, userId }: UseTutorProgressOptions) {
  const [progress, setProgress] = useState<ProgressItem[]>([]);
  const [isLoadingProgress, setIsLoadingProgress] = useState(false);
  const [progressError, setProgressError] = useState<string | null>(null);

  const fetchProgress = useCallback(async () => {
    if (!userId) return;
    setIsLoadingProgress(true);
    setProgressError(null);
    try {
      const res = await authFetch("/tutor/progress");
      if (!res.ok) throw new Error(`Failed to load progress (${res.status})`);
      const data: ProgressItem[] = await res.json();
      setProgress(data);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Failed to load topic progress";
      setProgressError(message);
    } finally {
      setIsLoadingProgress(false);
    }
  }, [authFetch, userId]);

  useEffect(() => {
    if (userId) {
      fetchProgress();
    }
  }, [userId, fetchProgress]);

  return {
    progress,
    isLoadingProgress,
    progressError,
    fetchProgress,
  };
}
