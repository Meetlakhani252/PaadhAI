"use client";

import { useState, useCallback, useEffect, useRef } from "react";
import { toast } from "sonner";
import type { ChatMessage } from "@/types/tutor";
import type { TutorAuthFetch } from "./useTutorAuthFetch";

interface UseTutorChatOptions {
  authFetch: TutorAuthFetch;
  userId: string | null | undefined;
  onProgressUpdate?: () => void;
}

export function useTutorChat({ authFetch, userId, onProgressUpdate }: UseTutorChatOptions) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [isStreaming, setIsStreaming] = useState(false);
  const [isLoadingHistory, setIsLoadingHistory] = useState(true);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [isConfirmingClear, setIsConfirmingClear] = useState(false);
  const [isClearingHistory, setIsClearingHistory] = useState(false);
  const [expandedSources, setExpandedSources] = useState<Record<string | number, boolean>>({});
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const fetchHistory = useCallback(async () => {
    if (!userId) return;
    setIsLoadingHistory(true);
    setHistoryError(null);
    try {
      const res = await authFetch("/tutor/history");
      if (!res.ok) throw new Error(`Failed to load history (${res.status})`);
      const data: ChatMessage[] = await res.json();
      setMessages(data);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Failed to load chat history";
      setHistoryError(message);
    } finally {
      setIsLoadingHistory(false);
    }
  }, [authFetch, userId]);

  useEffect(() => {
    if (userId) {
      fetchHistory();
    }
  }, [userId, fetchHistory]);

  const handleClearHistory = useCallback(async () => {
    setIsClearingHistory(true);
    try {
      const res = await authFetch("/tutor/history", { method: "DELETE" });
      if (!res.ok) throw new Error("Failed to clear chat history");
      setMessages([]);
      setIsConfirmingClear(false);
      toast.success("Chat history cleared.");
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Failed to clear history";
      toast.error(message);
    } finally {
      setIsClearingHistory(false);
    }
  }, [authFetch]);

  const handleSendMessage = useCallback(
    async (e?: React.FormEvent) => {
      if (e) e.preventDefault();
      const query = input.trim();
      if (!query || isStreaming) return;

      setInput("");
      const userMessageId = `user-${Date.now()}`;
      const assistantMessageId = `assistant-${Date.now()}`;

      setMessages((prev) => [
        ...prev,
        { id: userMessageId, role: "user", content: query },
        { id: assistantMessageId, role: "assistant", content: "", isLoading: true },
      ]);

      setIsStreaming(true);

      try {
        const response = await authFetch("/tutor/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ message: query, k: 5 }),
        });

        if (!response.ok) {
          const errData = await response.json().catch(() => ({}));
          throw new Error(errData.detail || `Server error ${response.status}`);
        }

        const reader = response.body?.getReader();
        if (!reader) throw new Error("Unable to establish streaming response.");

        const decoder = new TextDecoder();
        let buffer = "";

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n\n");
          buffer = lines.pop() || "";

          for (const block of lines) {
            for (const line of block.split("\n")) {
              const trimmed = line.trim();
              if (!trimmed.startsWith("data: ")) continue;
              const raw = trimmed.slice(6).trim();
              if (raw === "[DONE]") continue;

              try {
                const payload = JSON.parse(raw);
                if (payload.type === "metadata") {
                  setMessages((prev) =>
                    prev.map((msg) =>
                      msg.id === assistantMessageId
                        ? {
                            ...msg,
                            sources: payload.sources || [],
                            source_chunk_ids: payload.source_chunk_ids || [],
                          }
                        : msg
                    )
                  );
                } else if (payload.type === "delta") {
                  setMessages((prev) =>
                    prev.map((msg) =>
                      msg.id === assistantMessageId
                        ? {
                            ...msg,
                            content: msg.content + (payload.text || ""),
                            isLoading: false,
                          }
                        : msg
                    )
                  );
                } else if (payload.type === "progress") {
                  toast.success(
                    `Mastery Updated: ${payload.topic} (${payload.grade}) -> ${payload.mastery_score}%`,
                    { description: payload.feedback || undefined }
                  );
                  onProgressUpdate?.();
                } else if (payload.type === "done") {
                  setMessages((prev) =>
                    prev.map((msg) =>
                      msg.id === assistantMessageId
                        ? {
                            ...msg,
                            isLoading: false,
                            source_chunk_ids: payload.source_chunk_ids || msg.source_chunk_ids,
                          }
                        : msg
                    )
                  );
                } else if (payload.type === "error") {
                  toast.error(payload.detail || "Error generating response");
                }
              } catch {
                // Ignore partial JSON chunks
              }
            }
          }
        }
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : "Failed to generate tutor response";
        toast.error(message);
        setMessages((prev) =>
          prev.map((msg) =>
            msg.id === assistantMessageId
              ? {
                  ...msg,
                  content:
                    msg.content ||
                    "An error occurred while connecting to the tutor. Please try again.",
                  isLoading: false,
                }
              : msg
          )
        );
      } finally {
        setIsStreaming(false);
        setMessages((prev) =>
          prev.map((msg) =>
            msg.id === assistantMessageId ? { ...msg, isLoading: false } : msg
          )
        );
      }
    },
    [authFetch, input, isStreaming, onProgressUpdate]
  );

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        handleSendMessage();
      }
    },
    [handleSendMessage]
  );

  const toggleSources = useCallback((msgId: string | number) => {
    setExpandedSources((prev) => ({
      ...prev,
      [msgId]: !prev[msgId],
    }));
  }, []);

  return {
    messages,
    input,
    setInput,
    isStreaming,
    isLoadingHistory,
    historyError,
    isConfirmingClear,
    setIsConfirmingClear,
    isClearingHistory,
    expandedSources,
    messagesEndRef,
    fetchHistory,
    handleClearHistory,
    handleSendMessage,
    handleKeyDown,
    toggleSources,
  };
}
