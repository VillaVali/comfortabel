import { getTableName } from "drizzle-orm";
import { FakeDb, type Row } from "./fakeDb";

/** Synthetic relational adapter: records requested locks, but does not claim
 * MySQL concurrency/FK enforcement. Real SQL and isolated MySQL tests own that. */
export class RetentionTestDb extends FakeDb {
  locks: string[] = [];
  select(projection?: Record<string, { name: string }>): any {
    const self = this;
    return { from(table: any) {
      const name = getTableName(table); let predicate: any; let order: any; let limit: number | undefined;
      const matches = (p: any, row: Row): boolean => {
        if (!p) return true;
        if (p.kind === "eq") return row[p.col.name] === p.value;
        if (p.kind === "gt") return row[p.col.name] > p.value;
        if (p.kind === "lte") return row[p.col.name] <= p.value;
        if (p.kind === "in") return p.values.includes(row[p.col.name]);
        if (p.kind === "and") return p.parts.every((part: any) => matches(part, row));
        throw Error("unsupported synthetic predicate");
      };
      const run = () => {
        let rows = self.rowsOf(name).filter(row => matches(predicate, row)).map(row => ({ ...row }));
        if (order) rows.sort((a, b) => {
          const difference = a[order.col.name] > b[order.col.name] ? 1 : a[order.col.name] < b[order.col.name] ? -1 : 0;
          return order.dir === "desc" ? -difference : difference;
        });
        if (limit !== undefined) rows = rows.slice(0, limit);
        return projection ? rows.map(row => Object.fromEntries(Object.entries(projection).map(([key, col]) => [key, row[col.name]]))) : rows;
      };
      const builder: any = {
        where(p: any) { predicate = p; return builder; }, orderBy(o: any) { order = o; return builder; },
        for(kind: string) { if (kind !== "update") throw Error("unsupported lock"); self.locks.push(name); return builder; },
        limit(n: number) { limit = n; return Promise.resolve(run()); },
        then(resolve: any, reject: any) { return Promise.resolve().then(run).then(resolve, reject); },
      }; return builder;
    } };
  }
}
