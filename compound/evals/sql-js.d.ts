// The small part of sql.js the evals use (it ships no types of its own).
declare module "sql.js" {
  type QueryResult = { columns: string[]; values: unknown[][] };
  type Database = { exec(sql: string): QueryResult[]; close(): void };
  type SqlJs = { Database: new () => Database };
  export default function initSqlJs(config?: Record<string, unknown>): Promise<SqlJs>;
}
