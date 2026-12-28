/** The small slice of SQL access the services need. Both drivers speak real PostgreSQL, so there is one dialect. */
export interface Queryable {
  query<Row extends object = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<Row[]>;
}

export interface Database extends Queryable {
  readonly kind: 'postgres' | 'pglite';
  /** Runs `work` inside one transaction: commits when it resolves, rolls back when it throws. */
  transaction<T>(work: (tx: Queryable) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

/** jsonb parameters are passed as text so that both drivers treat arrays and objects alike. */
export const json = (value: unknown): string => JSON.stringify(value);
