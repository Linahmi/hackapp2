/**
 * Lets the real Neon HTTP driver talk to an ordinary local Postgres, for tests only.
 * Like Neon, it runs one query alone and a batch as one transaction, and answers in Postgres's own text format.
 */
import { neonConfig } from "@neondatabase/serverless";
import { Pool } from "pg";

export function connectLocalPostgres(connectionString) {
  if (!["localhost", "127.0.0.1"].includes(new URL(connectionString).hostname)) throw new Error("Only a local database can be used here");
  const pool = new Pool({ connectionString, max: 20 });
  const types = { getTypeParser: () => (value) => value };
  const run = async (client, { params, query }) => {
    const { command, fields, rowCount, rows } = await client.query({ rowMode: "array", text: query, types, values: params });
    return { command, fields, rowCount, rows };
  };

  neonConfig.fetchFunction = async (_url, { body }) => {
    const request = JSON.parse(body);
    const client = await pool.connect();
    try {
      if (!request.queries) return Response.json(await run(client, request));
      await client.query("begin");
      const results = [];
      for (const query of request.queries) results.push(await run(client, query));
      await client.query("commit");
      return Response.json({ results });
    } catch (error) {
      if (request.queries) await client.query("rollback");
      return Response.json({ code: error.code, message: error.message }, { status: 400 });
    } finally {
      client.release();
    }
  };
  return pool;
}
