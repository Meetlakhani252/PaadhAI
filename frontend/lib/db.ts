import { Pool } from "@neondatabase/serverless";

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL environment variable is missing.");
}

let _pool: Pool | null = null;

function getPool(): Pool {
  if (!_pool) {
    if (!process.env.DATABASE_URL) {
      throw new Error("DATABASE_URL environment variable is missing.");
    }
    _pool = new Pool({
      connectionString: process.env.DATABASE_URL,
      max: 10,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 10_000,
    });
  }
  return _pool;
}

export type TxSql = (
  strings: TemplateStringsArray,
  ...values: unknown[]
) => Promise<Record<string, unknown>[]>;

function buildParameterizedQuery(
  strings: TemplateStringsArray,
  values: unknown[]
): { text: string; params: unknown[] } {
  let text = strings[0] ?? "";
  for (let i = 0; i < values.length; i++) {
    text += `$${i + 1}${strings[i + 1] ?? ""}`;
  }
  return { text, params: values };
}

/**
 * Runs a callback inside a Postgres transaction with `app.user_id` set via
 * `set_config(..., true)` so Neon Row Level Security policies apply per user.
 */
export async function withUserDb<T>(
  userId: string | null | undefined,
  fn: (tx: TxSql) => Promise<T>
): Promise<T> {
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT set_config('app.user_id', $1, true)", [
      userId ?? "",
    ]);

    const tx: TxSql = async (strings, ...values) => {
      const { text, params } = buildParameterizedQuery(strings, values);
      const result = await client.query(text, params);
      return result.rows as Record<string, unknown>[];
    };

    const output = await fn(tx);
    await client.query("COMMIT");
    return output;
  } catch (err) {
    try {
      await client.query("ROLLBACK");
    } catch {
      // Ignore rollback errors if connection already closed
    }
    throw err;
  } finally {
    client.release();
  }
}
