"use client";

import { useCallback } from "react";
import { useAuth } from "@clerk/nextjs";

const API_BASE_URL = "/api/backend";

export type TutorAuthFetch = (endpoint: string, options?: RequestInit) => Promise<Response>;

export function useTutorAuthFetch() {
  const { getToken, userId } = useAuth();

  const authFetch = useCallback<TutorAuthFetch>(
    async (endpoint: string, options: RequestInit = {}) => {
      const token = await getToken();
      return fetch(`${API_BASE_URL}${endpoint}`, {
        ...options,
        headers: {
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...(userId ? { "X-User-Id": userId } : {}),
          ...options.headers,
        },
      });
    },
    [getToken, userId]
  );

  return { authFetch, userId };
}
