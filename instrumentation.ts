export async function register() {
  // Clear a timer retained by development hot reload from an older version.
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    if (process.env.NODE_ENV === 'production' && process.env.NEXT_PHASE !== 'phase-production-build') {
      const { checkPublishDatabase } = await import('./lib/production-schema');
      // Production startup is read-only and fail-closed, including deployments bypassing publish.js.
      await checkPublishDatabase(process.env.USER_POSTGRESQL_URL);
    } else if (process.env.NODE_ENV === 'development') {
      const { checkDevelopmentSchema } = await import('./lib/startup-migrations');
      await checkDevelopmentSchema();
    }
    const state = globalThis as typeof globalThis & { knowledgeTimer?: ReturnType<typeof setInterval> };
    if (state.knowledgeTimer) {
      clearInterval(state.knowledgeTimer);
      delete state.knowledgeTimer;
    }
  }
}
