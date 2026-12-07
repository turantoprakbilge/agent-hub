import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

export function openMembershipDatabase(path = ':memory:') {
  const database = new DatabaseSync(path);
  const initialized = database.prepare("SELECT 1 FROM sqlite_schema WHERE name = 'memberships' AND type = 'table'").get();
  if (!initialized) database.exec(readFileSync(new URL('./drizzle/0000_memberships.sql', import.meta.url), 'utf8'));
  return {
    close: () => database.close(),
    prepare(sql) {
      const statement = database.prepare(sql);
      return { bind(...args) { return { first: () => statement.get(...args) || null, run: () => statement.run(...args) }; } };
    },
  };
}
