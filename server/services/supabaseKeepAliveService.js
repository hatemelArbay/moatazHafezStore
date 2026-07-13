const env = require("../config/env");
const db = require("../db/pool");

const DEFAULT_RUN_HOUR = 1;
const DEFAULT_RUN_MINUTE = 0;
const KEEP_ALIVE_QUERY = "select 1 as keep_alive";

function getNextRunDelay(now = new Date(), hour = DEFAULT_RUN_HOUR, minute = DEFAULT_RUN_MINUTE) {
  const nextRun = new Date(now);
  nextRun.setHours(hour, minute, 0, 0);

  if (nextRun <= now) {
    nextRun.setDate(nextRun.getDate() + 1);
  }

  return nextRun.getTime() - now.getTime();
}

function getKeepAliveQuery() {
  return KEEP_ALIVE_QUERY;
}

async function runSupabaseKeepAlive({ logger = console, database = db, config = env } = {}) {
  if (!config.databaseUrl) {
    logger.warn("[supabase-keepalive] Skipped: DATABASE_URL is not configured.");
    return { ok: false, skipped: true };
  }

  try {
    await database.query(getKeepAliveQuery());

    logger.log("[supabase-keepalive] Database activity ping succeeded.");
    return { ok: true };
  } catch (error) {
    logger.error("[supabase-keepalive] Failed:", error);
    return { ok: false, error };
  }
}

function startSupabaseKeepAliveWorker({ logger = console, run = runSupabaseKeepAlive } = {}) {
  if (!env.databaseUrl) {
    logger.warn("[supabase-keepalive] Worker disabled: DATABASE_URL is not configured.");
    return null;
  }

  let timeoutId;

  const scheduleNextRun = () => {
    timeoutId = setTimeout(async () => {
      try {
        await run({ logger });
      } catch (error) {
        logger.error("[supabase-keepalive] Unexpected worker error:", error);
      }

      scheduleNextRun();
    }, getNextRunDelay());

    if (typeof timeoutId.unref === "function") {
      timeoutId.unref();
    }
  };

  scheduleNextRun();
  logger.log("[supabase-keepalive] Worker scheduled daily at 01:00 server time.");

  return {
    stop() {
      clearTimeout(timeoutId);
    },
  };
}

module.exports = {
  getKeepAliveQuery,
  getNextRunDelay,
  runSupabaseKeepAlive,
  startSupabaseKeepAliveWorker,
};
