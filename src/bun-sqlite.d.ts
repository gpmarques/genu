// Only the Bun 1.4.4 SQLite reader surface used here.
declare module 'bun:sqlite' {
  export class Database {
    constructor(file: string, options: { readwrite: true; create: false });
    exec(sql: string): void;
    query<Row>(sql: string): {
      get(...params: (number | string)[]): Row | null;
      all(...params: (number | string)[]): Row[];
      iterate(...params: (number | string)[]): Iterable<Row>;
    };
    close(): void;
  }
}
