const assert = require("node:assert/strict");
const test = require("node:test");

const {
  getKeepAliveQuery,
  getNextRunDelay,
  runSupabaseKeepAlive,
} = require("../services/supabaseKeepAliveService");

test("builds a lightweight database keep-alive query", () => {
  assert.equal(getKeepAliveQuery(), "select 1 as keep_alive");
});

test("calculates the next 1:00 AM run today when it has not passed", () => {
  const delay = getNextRunDelay(new Date("2026-06-17T00:30:00.000"), 1, 0);
  assert.equal(delay, 30 * 60 * 1000);
});

test("calculates the next 1:00 AM run tomorrow when it has passed", () => {
  const delay = getNextRunDelay(new Date("2026-06-17T01:30:00.000"), 1, 0);
  assert.equal(delay, 23.5 * 60 * 60 * 1000);
});

test("sends only a small database query and logs success", async () => {
  const queries = [];
  const logs = [];

  const result = await runSupabaseKeepAlive({
    config: { databaseUrl: "postgres://postgres:postgres@localhost:5432/moataz_store" },
    logger: {
      log: (message) => logs.push(message),
      warn: () => {},
      error: () => {},
    },
    database: {
      query: async (...args) => {
        queries.push(args);
      },
    },
  });

  assert.deepEqual(result, { ok: true });
  assert.equal(queries.length, 1);
  assert.equal(queries[0][0], "select 1 as keep_alive");
  assert.match(logs[0], /succeeded/);
});

test("skips safely when the database URL is missing", async () => {
  const warnings = [];

  const result = await runSupabaseKeepAlive({
    config: { databaseUrl: "" },
    logger: {
      log: () => {},
      warn: (message) => warnings.push(message),
      error: () => {},
    },
  });

  assert.equal(result.ok, false);
  assert.equal(result.skipped, true);
  assert.match(warnings[0], /Skipped/);
  assert.match(warnings[0], /DATABASE_URL/);
});
