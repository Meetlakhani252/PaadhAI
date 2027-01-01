"use client";

import type { RefObject } from "react";
import {
  Sparkles,
  Upload,
  Loader2,
  FolderGit2,
  TrendingUp,
  RotateCcw,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import type { TutorSidePanelType } from "@/types/tutor";

interface TutorHeaderProps {
  messageCount: number;
  documentCount: number;
  progressCount: number;
  activeSidePanel: TutorSidePanelType;
  onToggleSidePanel: (panel: Exclude<TutorSidePanelType, null>) => void;
  isConfirmingClear: boolean;
  isClearingHistory: boolean;
  onSetConfirmingClear: (confirming: boolean) => void;
  onClearHistory: () => void;
  isUploading: boolean;
  fileInputRef: RefObject<HTMLInputElement | null>;
  onFileUpload: (e: React.ChangeEvent<HTMLInputElement>) => void;
}

export function TutorHeader({
  messageCount,
  documentCount,
  progressCount,
  activeSidePanel,
  onToggleSidePanel,
  isConfirmingClear,
  isClearingHistory,
  onSetConfirmingClear,
  onClearHistory,
  isUploading,
  fileInputRef,
  onFileUpload,
}: TutorHeaderProps) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 pb-2 border-b border-border/60">
      <div>
        <div className="inline-flex items-center gap-1.5 rounded-full border border-primary/20 bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">
          <Sparkles className="size-3.5" />
          <span>RAG Personal Tutor</span>
        </div>
        <h1 className="mt-1 font-display text-2xl md:text-3xl font-bold tracking-tight text-foreground">
          PaadhAI Tutor
        </h1>
        <p className="text-xs text-muted-foreground hidden sm:block">
          Answers strictly from your uploaded materials and tracks topic mastery.
        </p>
      </div>

      <div className="flex items-center gap-2">
        {messageCount > 0 && (
          <>
            {isConfirmingClear ? (
              <div className="flex items-center gap-1">
                <Button
                  onClick={onClearHistory}
                  disabled={isClearingHistory}
                  variant="destructive"
                  size="sm"
                  className="rounded-full text-xs h-8"
                >
                  {isClearingHistory ? (
                    <Loader2 className="size-3.5 animate-spin mr-1" />
                  ) : null}
                  Confirm Clear?
                </Button>
                <Button
                  onClick={() => onSetConfirmingClear(false)}
                  variant="ghost"
                  size="sm"
                  className="rounded-full text-xs h-8"
                >
                  Cancel
                </Button>
              </div>
            ) : (
              <Button
                onClick={() => onSetConfirmingClear(true)}
                variant="ghost"
                size="sm"
                className="rounded-full text-xs text-muted-foreground hover:text-destructive h-8 gap-1.5"
                title="Clear chat history"
              >
                <RotateCcw className="size-3.5" />
                <span className="hidden sm:inline">Clear Chat</span>
              </Button>
            )}
          </>
        )}

        <Button
          onClick={() => onToggleSidePanel("materials")}
          variant={activeSidePanel === "materials" ? "default" : "outline"}
          size="sm"
          className="rounded-full text-xs h-8 gap-1.5"
        >
          <FolderGit2 className="size-3.5" />
          <span>Materials</span>
          {documentCount > 0 && (
            <Badge variant="secondary" className="px-1.5 py-0 text-[10px] ml-0.5">
              {documentCount}
            </Badge>
          )}
        </Button>

        <Button
          onClick={() => onToggleSidePanel("mastery")}
          variant={activeSidePanel === "mastery" ? "default" : "outline"}
          size="sm"
          className="rounded-full text-xs h-8 gap-1.5"
        >
          <TrendingUp className="size-3.5" />
          <span>Mastery</span>
          {progressCount > 0 && (
            <Badge variant="secondary" className="px-1.5 py-0 text-[10px] ml-0.5">
              {progressCount}
            </Badge>
          )}
        </Button>

        <input
          ref={fileInputRef}
          type="file"
          accept="application/pdf"
          onChange={onFileUpload}
          className="hidden"
          id="tutor-pdf-upload"
        />
        <Button
          onClick={() => fileInputRef.current?.click()}
          disabled={isUploading}
          size="sm"
          className="rounded-full gap-1.5 text-xs h-8"
        >
          {isUploading ? (
            <Loader2 className="size-3.5 animate-spin" />
          ) : (
            <Upload className="size-3.5" />
          )}
          <span>{isUploading ? "Indexing..." : "Upload PDF"}</span>
        </Button>
      </div>
    </div>
  );
}
