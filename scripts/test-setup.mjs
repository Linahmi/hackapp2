/** Loaded before every test file: routes run without a database, so nothing is limited unless a test says so. */
import { mock } from "bun:test";

mock.module("@/db/queries/rate-limits", () => ({ secondsToWait: async () => 0 }));
