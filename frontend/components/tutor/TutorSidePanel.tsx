"use client";

import {
  Loader2,
  Trash2,
  FolderGit2,
  TrendingUp,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import type { DocumentItem, ProgressItem, TutorSidePanelType } from "@/types/tutor";

interface TutorSidePanelProps {
  activeSidePanel: Exclude<TutorSidePanelType, null>;
  onClose: () => void;
  documents: DocumentItem[];
  isLoadingDocuments: boolean;
  documentsError: string | null;
  deletingDocId: number | null;
  onRetryDocuments: () => void;
  onDeleteDocument: (docId: number, title: string) => void;
  progress: ProgressItem[];
  isLoadingProgress: boolean;
  progressError: string | null;
  onRetryProgress: () => void;
}

function getMasteryColor(score: number) {
  if (score < 40) return { bar: "bg-red-500", text: "text-red-500", label: "Needs Work" };
  if (score <= 70) return { bar: "bg-amber-500", text: "text-amber-500", label: "Developing" };
  return { bar: "bg-emerald-500", text: "text-emerald-500", label: "Mastered" };
}

export function TutorSidePanel({
  activeSidePanel,
  onClose,
  documents,
  isLoadingDocuments,
  documentsError,
  deletingDocId,
  onRetryDocuments,
  onDeleteDocument,
  progress,
  isLoadingProgress,
  progressError,
  onRetryProgress,
}: TutorSidePanelProps) {
  return (
    <aside className="w-full lg:w-80 shrink-0 border border-border bg-card rounded-3xl p-5 shadow-sm flex flex-col h-full overflow-hidden">
      <div className="flex items-center justify-between pb-3 border-b border-border/70">
        <div className="flex items-center gap-2 font-semibold text-sm text-foreground">
          {activeSidePanel === "materials" ? (
            <>
              <FolderGit2 className="size-4 text-primary" />
              <span>My Materials</span>
            </>
          ) : (
            <>
              <TrendingUp className="size-4 text-primary" />
              <span>Topic Mastery</span>
            </>
          )}
        </div>

        <Button
          onClick={onClose}
          variant="ghost"
          size="icon"
          className="size-7 rounded-full text-muted-foreground hover:text-foreground"
        >
          <X className="size-4" />
          <span className="sr-only">Close panel</span>
        </Button>
      </div>

      <div className="flex-1 overflow-y-auto pt-4 space-y-3">
        {activeSidePanel === "materials" ? (
          isLoadingDocuments ? (
            <div className="flex flex-col items-center justify-center h-48 text-muted-foreground gap-2">
              <Loader2 className="size-5 animate-spin text-primary" />
              <p className="text-xs">Loading documents...</p>
            </div>
          ) : documentsError ? (
            <div className="p-3 rounded-xl border border-destructive/30 bg-destructive/10 text-destructive text-xs space-y-2">
              <p>{documentsError}</p>
              <Button onClick={onRetryDocuments} variant="outline" size="sm" className="h-7 text-xs w-full">
                Retry
              </Button>
            </div>
          ) : documents.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-48 text-center text-muted-foreground px-2">
              <FolderGit2 className="size-8 text-muted-foreground/60 mb-2" />
              <p className="text-xs font-medium text-foreground">No materials uploaded</p>
              <p className="text-[11px] mt-1">Upload a PDF to ground tutor answers in your notes.</p>
            </div>
          ) : (
            documents.map((doc) => (
              <div
                key={doc.id}
                className="flex items-center justify-between p-3 rounded-xl border border-border/80 bg-secondary/30 hover:bg-secondary/60 transition-colors"
              >
                <div className="min-w-0 pr-2">
                  <p className="text-xs font-semibold text-foreground truncate" title={doc.title}>
                    {doc.title}
                  </p>
                  <div className="flex items-center gap-2 mt-1">
                    <Badge variant="outline" className="text-[10px] px-1.5 py-0">
                      {doc.chunk_count} chunks
                    </Badge>
                    <span className="text-[10px] text-muted-foreground">
                      {new Date(doc.created_at).toLocaleDateString()}
                    </span>
                  </div>
                </div>

                <Button
                  onClick={() => onDeleteDocument(doc.id, doc.title)}
                  disabled={deletingDocId === doc.id}
                  variant="ghost"
                  size="icon"
                  className="size-7 text-muted-foreground hover:text-destructive shrink-0"
                  title="Delete document"
                >
                  {deletingDocId === doc.id ? (
                    <Loader2 className="size-3.5 animate-spin" />
                  ) : (
                    <Trash2 className="size-3.5" />
                  )}
                  <span className="sr-only">Delete</span>
                </Button>
              </div>
            ))
          )
        ) : isLoadingProgress ? (
          <div className="flex flex-col items-center justify-center h-48 text-muted-foreground gap-2">
            <Loader2 className="size-5 animate-spin text-primary" />
            <p className="text-xs">Loading progress...</p>
          </div>
        ) : progressError ? (
          <div className="p-3 rounded-xl border border-destructive/30 bg-destructive/10 text-destructive text-xs space-y-2">
            <p>{progressError}</p>
            <Button onClick={onRetryProgress} variant="outline" size="sm" className="h-7 text-xs w-full">
              Retry
            </Button>
          </div>
        ) : progress.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-48 text-center text-muted-foreground px-2">
            <TrendingUp className="size-8 text-muted-foreground/60 mb-2" />
            <p className="text-xs font-medium text-foreground">No topic progress yet</p>
            <p className="text-[11px] mt-1">
              Answer check questions in your tutor chat to track mastery per syllabus topic.
            </p>
          </div>
        ) : (
          progress.map((prog, idx) => {
            const colors = getMasteryColor(prog.mastery_score);
            return (
              <div
                key={idx}
                className="p-3 rounded-xl border border-border/80 bg-secondary/30 space-y-2"
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-foreground truncate max-w-[140px]" title={prog.topic}>
                    {prog.topic}
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className={`text-[10px] font-bold ${colors.text}`}>
                      {prog.mastery_score}%
                    </span>
                    <span className="text-[9px] text-muted-foreground">({colors.label})</span>
                  </div>
                </div>

                <div className="w-full bg-secondary h-2 rounded-full overflow-hidden">
                  <div
                    className={`h-full transition-all duration-500 ${colors.bar}`}
                    style={{ width: `${Math.min(100, Math.max(0, prog.mastery_score))}%` }}
                  />
                </div>

                <p className="text-[10px] text-muted-foreground text-right">
                  Revised {new Date(prog.last_revised).toLocaleDateString()}
                </p>
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
}
