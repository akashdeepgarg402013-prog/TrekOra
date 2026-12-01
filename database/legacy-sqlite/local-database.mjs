import { readFileSync, readdirSync, mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { DatabaseSync } from 'node:sqlite'

const migrations = fileURLToPath(new URL('./migrations/', import.meta.url))
export function localDatabasePath() {
  return process.env.TRACKORA_DB_PATH || resolve('.trackora-local', 'records.sqlite')
}

export function openLocalDatabase(filename = localDatabasePath()) {
  if (filename !== ':memory:') mkdirSync(dirname(resolve(filename)), { recursive: true, mode: 0o700 })
  const sqlite = new DatabaseSync(filename)
  try {
    sqlite.exec('PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON')
    sqlite.exec('BEGIN IMMEDIATE')
    sqlite.exec('CREATE TABLE IF NOT EXISTS local_migrations (filename TEXT PRIMARY KEY)')
    const applied = sqlite.prepare('SELECT 1 FROM local_migrations WHERE filename = ?')
    const record = sqlite.prepare('INSERT INTO local_migrations (filename) VALUES (?)')
    for (const name of readdirSync(migrations).filter(name => name.endsWith('.sql')).sort()) {
      if (applied.get(name)) continue
      sqlite.exec(readFileSync(resolve(migrations, name), 'utf8'))
      record.run(name)
    }
    sqlite.exec('COMMIT')
  } catch (error) {
    // Closing the connection rolls back any uncommitted migration.
    sqlite.close()
    throw error
  }

  return {
    async batch(statements) {
      sqlite.exec("BEGIN IMMEDIATE")
      try { const results = statements.map(item => item.run()); sqlite.exec("COMMIT"); return results }
      catch (error) { sqlite.exec("ROLLBACK"); throw error }
    },
    prepare(sql) {
      const statement = sqlite.prepare(sql)
      return {
        bind(...values) {
          return { run: () => statement.run(...values), first: () => statement.get(...values) ?? null, all: () => ({results:statement.all(...values)}) }
        },
      }
    },
    close() { sqlite.close() },
  }
}
