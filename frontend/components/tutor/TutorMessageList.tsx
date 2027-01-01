"use client";

import type { RefObject } from "react";
import dynamic from "next/dynamic";
import {
  FileText,
  ChevronDown,
  ChevronUp,
  Loader2,
  Bot,
  User,
  AlertCircle,
  BookOpen,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import type { ChatMessage } from "@/types/tutor";

const MarkdownRenderer = dynamic(
  () => import("@/components/markdown-renderer").then((m) => m.MarkdownRenderer),
  {
    ssr: false,
    loading: () => (
      <span className="text-muted-foreground text-xs">Formatting response…</span>
    ),
  }
);

const SUGGESTED_PROMPTS = [
  "What are the main topics in my uploaded syllabus?",
  "Explain the core concept in simple terms.",
  "Give me a check question to test my understanding.",
  "Summarize the key exam formulas.",
];

interface TutorMessageListProps {
  messages: ChatMessage[];
  isLoadingHistory: boolean;
  historyError: string | null;
  expandedSources: Record<string | number, boolean>;
  messagesEndRef: RefObject<HTMLDivElement | null>;
  onRetryHistory: () => void;
  onSelectSuggestion: (suggestion: string) => void;
  onToggleSources: (msgId: string | number) => void;
}

export function TutorMessageList({
  messages,
  isLoadingHistory,
  historyError,
  expandedSources,
  messagesEndRef,
  onRetryHistory,
  onSelectSuggestion,
  onToggleSources,
}: TutorMessageListProps) {
  return (
    <div className="flex-1 overflow-y-auto pr-2 space-y-4 rounded-2xl">
      {isLoadingHistory ? (
        <div className="flex flex-col items-center justify-center h-48 text-muted-foreground gap-2">
          <Loader2 className="size-6 animate-spin text-primary" />
          <p className="text-xs">Loading conversation history...</p>
        </div>
      ) : historyError ? (
        <div className="p-4 rounded-xl border border-destructive/30 bg-destructive/10 text-destructive text-xs flex items-center justify-between">
          <div className="flex items-center gap-2">
            <AlertCircle className="size-4" />
            <span>{historyError}</span>
          </div>
          <Button onClick={onRetryHistory} variant="ghost" size="sm" className="h-7 text-xs">
            Retry
          </Button>
        </div>
      ) : messages.length === 0 ? (
        <div className="flex flex-col items-center justify-center h-full py-12 text-center">
          <div className="p-4 rounded-full bg-primary/10 border border-primary/20 mb-4">
            <Bot className="size-10 text-primary" />
          </div>
          <h3 className="text-lg font-semibold text-foreground">
            Welcome to your Personal AI Tutor
          </h3>
          <p className="text-sm text-muted-foreground max-w-md mt-1">
            Upload your syllabus or study notes PDF above, then ask any question. Answers are
            grounded strictly in your material.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-6 max-w-lg w-full text-left">
            {SUGGESTED_PROMPTS.map((suggestion, idx) => (
              <button
                key={idx}
                onClick={() => onSelectSuggestion(suggestion)}
                className="p-3 text-xs rounded-xl border border-border bg-card/60 hover:bg-card hover:border-primary/40 transition-colors text-muted-foreground hover:text-foreground text-left"
              >
                {suggestion}
              </button>
            ))}
          </div>
        </div>
      ) : (
        messages.map((msg, index) => (
          <div
            key={msg.id || index}
            className={`flex gap-3 ${msg.role === "user" ? "justify-end" : "justify-start"}`}
          >
            {msg.role === "assistant" && (
              <div className="size-8 rounded-full bg-primary/10 border border-primary/30 flex items-center justify-center shrink-0 mt-1">
                <Bot className="size-4 text-primary" />
              </div>
            )}

            <div
              className={`max-w-[85%] sm:max-w-[75%] rounded-2xl p-4 text-sm shadow-xs ${
                msg.role === "user"
                  ? "bg-primary text-primary-foreground ml-auto"
                  : "bg-card border border-border/80 text-foreground"
              }`}
            >
              <div className="whitespace-pre-wrap leading-relaxed">
                {msg.role === "assistant" ? (
                  <MarkdownRenderer content={msg.content} />
                ) : (
                  msg.content
                )}
                {msg.isLoading && (
                  <span className="inline-flex items-center gap-1 ml-1 text-muted-foreground animate-pulse">
                    <span className="size-1.5 rounded-full bg-current" />
                    <span className="size-1.5 rounded-full bg-current" />
                    <span className="size-1.5 rounded-full bg-current" />
                  </span>
                )}
              </div>

              {msg.role === "assistant" &&
                ((msg.sources && msg.sources.length > 0) ||
                  (msg.source_chunk_ids && msg.source_chunk_ids.length > 0)) && (
                  <div className="mt-3 pt-3 border-t border-border/60">
                    <button
                      onClick={() => onToggleSources(msg.id || index)}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:underline focus:outline-none"
                    >
                      <BookOpen className="size-3.5" />
                      <span>
                        Study Material Sources (
                        {msg.sources?.length || msg.source_chunk_ids?.length || 0})
                      </span>
                      {expandedSources[msg.id || index] ? (
                        <ChevronUp className="size-3.5" />
                      ) : (
                        <ChevronDown className="size-3.5" />
                      )}
                    </button>

                    {expandedSources[msg.id || index] && (
                      <div className="mt-2 space-y-1.5">
                        {msg.sources && msg.sources.length > 0
                          ? msg.sources.map((src, sIdx) => (
                              <div
                                key={sIdx}
                                className="flex items-center justify-between text-xs p-2 rounded-lg bg-secondary/50 border border-border/50"
                              >
                                <div className="flex items-center gap-2 truncate">
                                  <FileText className="size-3.5 text-primary shrink-0" />
                                  <span className="font-medium truncate text-foreground">
                                    {src.document_title}
                                  </span>
                                  <Badge variant="outline" className="text-[10px] px-1.5 py-0">
                                    {src.page_number
                                      ? `p.${src.page_number} · #${src.chunk_id}`
                                      : `Chunk #${src.chunk_id}`}
                                  </Badge>
                                </div>
                                {src.distance !== undefined && (
                                  <span className="text-[11px] text-muted-foreground shrink-0 ml-2">
                                    {`${((1 - src.distance) * 100).toFixed(0)}% match`}
                                  </span>
                                )}
                              </div>
                            ))
                          : msg.source_chunk_ids?.map((cid, cIdx) => (
                              <div
                                key={cIdx}
                                className="flex items-center gap-2 text-xs p-2 rounded-lg bg-secondary/50 border border-border/50"
                              >
                                <FileText className="size-3.5 text-primary shrink-0" />
                                <span className="text-muted-foreground">Source Chunk #{cid}</span>
                              </div>
                            ))}
                      </div>
                    )}
                  </div>
                )}
            </div>

            {msg.role === "user" && (
              <div className="size-8 rounded-full bg-secondary border border-border flex items-center justify-center shrink-0 mt-1">
                <User className="size-4 text-foreground" />
              </div>
            )}
          </div>
        ))
      )}
      <div ref={messagesEndRef} />
    </div>
  );
}
