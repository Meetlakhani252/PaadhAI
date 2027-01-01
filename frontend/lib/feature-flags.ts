export type FeatureFlag =
  | "aiTutorStreaming"
  | "paperAnalyzer"
  | "debugHealthDetails";

const DEFAULT_FLAGS: Record<FeatureFlag, boolean> = {
  aiTutorStreaming: true,
  paperAnalyzer: true,
  debugHealthDetails: false,
};

function parseEnvFlag(raw: string | undefined, fallback: boolean): boolean {
  if (raw === undefined) return fallback;
  const normalized = raw.trim().toLowerCase();
  if (normalized === "1" || normalized === "true" || normalized === "yes" || normalized === "on") {
    return true;
  }
  if (normalized === "0" || normalized === "false" || normalized === "no" || normalized === "off") {
    return false;
  }
  return fallback;
}

// Explicit env lookups so Next.js replaces NEXT_PUBLIC_* values at build time.
function readRawFlag(flag: FeatureFlag): string | undefined {
  switch (flag) {
    case "aiTutorStreaming":
      return process.env.NEXT_PUBLIC_FF_AI_TUTOR_STREAMING;
    case "paperAnalyzer":
      return process.env.NEXT_PUBLIC_FF_PAPER_ANALYZER;
    case "debugHealthDetails":
      return process.env.NEXT_PUBLIC_FF_DEBUG_HEALTH_DETAILS;
  }
}

export function isFeatureEnabled(flag: FeatureFlag): boolean {
  return parseEnvFlag(readRawFlag(flag), DEFAULT_FLAGS[flag]);
}

export function getAllFeatureFlags(): Record<FeatureFlag, boolean> {
  return {
    aiTutorStreaming: isFeatureEnabled("aiTutorStreaming"),
    paperAnalyzer: isFeatureEnabled("paperAnalyzer"),
    debugHealthDetails: isFeatureEnabled("debugHealthDetails"),
  };
}
