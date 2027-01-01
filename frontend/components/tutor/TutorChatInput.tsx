"use client";

import { Send, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

interface TutorChatInputProps {
  input: string;
  isStreaming: boolean;
  onChange: (value: string) => void;
  onKeyDown: (e: React.KeyboardEvent<HTMLTextAreaElement>) => void;
  onSubmit: (e?: React.FormEvent) => void;
}

export function TutorChatInput({
  input,
  isStreaming,
  onChange,
  onKeyDown,
  onSubmit,
}: TutorChatInputProps) {
  return (
    <form
      onSubmit={onSubmit}
      className="rounded-2xl border border-border bg-card p-3 shadow-md"
    >
      <div className="flex items-end gap-2">
        <Textarea
          value={input}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder="Ask a question from your study material... (Press Enter to send)"
          rows={2}
          className="min-h-[52px] max-h-32 resize-none border-0 bg-transparent focus-visible:ring-0 focus-visible:ring-offset-0 p-2 text-sm"
        />

        <div className="flex items-center gap-1.5 pb-1 pr-1 shrink-0">
          <Button
            type="submit"
            disabled={!input.trim() || isStreaming}
            size="icon"
            className="size-9 rounded-xl shadow-xs"
          >
            {isStreaming ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <Send className="size-4" />
            )}
            <span className="sr-only">Send</span>
          </Button>
        </div>
      </div>
    </form>
  );
}
