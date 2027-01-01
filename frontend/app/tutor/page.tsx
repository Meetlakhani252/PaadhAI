"use client";

import { useState } from "react";
import { StudyLayout } from "@/components/study-layout";
import { TutorHeader } from "@/components/tutor/TutorHeader";
import { TutorMessageList } from "@/components/tutor/TutorMessageList";
import { TutorChatInput } from "@/components/tutor/TutorChatInput";
import { TutorSidePanel } from "@/components/tutor/TutorSidePanel";
import { useTutorAuthFetch } from "@/hooks/useTutorAuthFetch";
import { useTutorDocuments } from "@/hooks/useTutorDocuments";
import { useTutorProgress } from "@/hooks/useTutorProgress";
import { useTutorChat } from "@/hooks/useTutorChat";
import type { TutorSidePanelType } from "@/types/tutor";

function TutorContent() {
  const { authFetch, userId } = useTutorAuthFetch();
  const [activeSidePanel, setActiveSidePanel] = useState<TutorSidePanelType>(null);

  const {
    documents,
    isLoadingDocuments,
    documentsError,
    deletingDocId,
    isUploading,
    fileInputRef,
    fetchDocuments,
    handleDeleteDocument,
    handleFileUpload,
  } = useTutorDocuments({ authFetch, userId });

  const {
    progress,
    isLoadingProgress,
    progressError,
    fetchProgress,
  } = useTutorProgress({ authFetch, userId });

  const {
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
  } = useTutorChat({
    authFetch,
    userId,
    onProgressUpdate: fetchProgress,
  });

  const handleToggleSidePanel = (panel: Exclude<TutorSidePanelType, null>) => {
    setActiveSidePanel((prev) => (prev === panel ? null : panel));
  };

  return (
    <div className="flex flex-col lg:flex-row h-[calc(100vh-8rem)] max-w-7xl mx-auto gap-4">
      <div className="flex flex-col flex-1 h-full min-w-0 space-y-4">
        <TutorHeader
          messageCount={messages.length}
          documentCount={documents.length}
          progressCount={progress.length}
          activeSidePanel={activeSidePanel}
          onToggleSidePanel={handleToggleSidePanel}
          isConfirmingClear={isConfirmingClear}
          isClearingHistory={isClearingHistory}
          onSetConfirmingClear={setIsConfirmingClear}
          onClearHistory={handleClearHistory}
          isUploading={isUploading}
          fileInputRef={fileInputRef}
          onFileUpload={handleFileUpload}
        />

        <TutorMessageList
          messages={messages}
          isLoadingHistory={isLoadingHistory}
          historyError={historyError}
          expandedSources={expandedSources}
          messagesEndRef={messagesEndRef}
          onRetryHistory={fetchHistory}
          onSelectSuggestion={setInput}
          onToggleSources={toggleSources}
        />

        <TutorChatInput
          input={input}
          isStreaming={isStreaming}
          onChange={setInput}
          onKeyDown={handleKeyDown}
          onSubmit={handleSendMessage}
        />
      </div>

      {activeSidePanel && (
        <TutorSidePanel
          activeSidePanel={activeSidePanel}
          onClose={() => setActiveSidePanel(null)}
          documents={documents}
          isLoadingDocuments={isLoadingDocuments}
          documentsError={documentsError}
          deletingDocId={deletingDocId}
          onRetryDocuments={fetchDocuments}
          onDeleteDocument={handleDeleteDocument}
          progress={progress}
          isLoadingProgress={isLoadingProgress}
          progressError={progressError}
          onRetryProgress={fetchProgress}
        />
      )}
    </div>
  );
}

export default function TutorPage() {
  return (
    <StudyLayout>
      <TutorContent />
    </StudyLayout>
  );
}
