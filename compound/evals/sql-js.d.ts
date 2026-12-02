// The small part of sql.js the evals use (it ships no types of its own),
// and the shared runner script (public/runner/sql-run.js) that sets a global.
declare module "sql.js" {
  type QueryResult = { columns: string[]; values: unknown[][] };
  type Statement = { getColumnNames(): string[]; step(): boolean; get(): unknown[] };
  type Database = { exec(sql: string): QueryResult[]; iterateStatements(sql: string): Iterable<Statement>; close(): void };
  type SqlJs = { Database: new () => Database };
  export default function initSqlJs(config?: Record<string, unknown>): Promise<SqlJs>;
}

declare module "*/public/runner/sql-run.js";

declare const CompoundSql: {
  cellText(value: unknown): string;
  runLast(
    db: unknown,
    code: string,
    maxRows: number,
  ): { table: { columns: string[]; rows: string[][]; total: number } | null; changed: number };
};
