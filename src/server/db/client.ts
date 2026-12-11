import "server-only";
import postgres from "postgres";
import { getEnv } from "../env";

export type Sql = postgres.Sql;
export type Tx = postgres.TransactionSql;

/**
 * Pool factory shared by the app and the integration tests, so both run identical type handling.
 *  - int8 (money in minor units, counts) -> JS integer; refuses values beyond 2^53 instead of
 *    silently losing precision. Amounts are integers end to end, never floats.
 *  - result columns are camelCased (organization_id -> organizationId).
 *  - prepare:false: Supabase's transaction pooler (port 6543) does not support prepared statements.
 */
export function createPool(url: string, max = 10): Sql {
  return postgres(url, {
    max,
    idle_timeout: 20,
    connect_timeout: 10,
    prepare: false,
    transform: { column: { from: postgres.toCamel } },
    types: {
      int8: {
        to: 20,
        from: [20],
        serialize: (v: number | bigint) => String(v),
        parse: (v: string) => {
          const n = Number(v);
          if (!Number.isSafeInteger(n)) throw new Error("int8 value exceeds the safe integer range");
          return n;
        },
      },
    },
    onnotice: () => {},
  });
}

let instance: Sql | null = null;

/**
 * Connection pool for the `presora_app` login role. That role has NO table privileges and no
 * BYPASSRLS; data is only reachable inside `withRls()`, which switches to `authenticated`/`anon`.
 */
export function getSql(): Sql {
  if (instance) return instance;
  const env = getEnv();
  instance = createPool(env.DATABASE_URL, env.DATABASE_POOL_MAX);
  return instance;
}

/** Tests inject a pool pointed at the local test database. */
export function setSqlForTesting(sql: Sql | null) {
  instance = sql;
}
