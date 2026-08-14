type LogContext = Record<string, unknown>;

/**
 * Records an error that is handled (degraded behaviour, fallback value) rather
 * than propagated, so failures remain observable instead of disappearing.
 */
export function logError(scope: string, error: unknown, context?: LogContext) {
  if (context) {
    console.error(`[${scope}]`, error, context);
    return;
  }

  console.error(`[${scope}]`, error);
}
