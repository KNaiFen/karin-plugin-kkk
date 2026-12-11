import type { sqlite3 } from 'node-karin/sqlite3'

type Database = sqlite3['Database']

export const sqliteQueries = (db: Database) => ({
  runQuery (sql: string, params: unknown[] = []) {
    return new Promise<{ lastID: number, changes: number }>((resolve, reject) => {
      db.run(sql, params, function (err) {
        if (err) reject(err)
        else resolve({ lastID: this.lastID, changes: this.changes })
      })
    })
  },

  getQuery<T> (sql: string, params: unknown[] = []) {
    return new Promise<T | undefined>((resolve, reject) => {
      db.get(sql, params, (err, row) => {
        if (err) reject(err)
        else resolve(row as T | undefined)
      })
    })
  },

  allQuery<T> (sql: string, params: unknown[] = []) {
    return new Promise<T[]>((resolve, reject) => {
      db.all(sql, params, (err, rows) => {
        if (err) reject(err)
        else resolve(rows as T[])
      })
    })
  }
})

type Queries = ReturnType<typeof sqliteQueries>

export const runInTransaction = async ({ runQuery }: Queries, task: () => Promise<void>) => {
  await runQuery('BEGIN IMMEDIATE')
  try {
    await task()
    await runQuery('COMMIT')
  } catch (error) {
    try {
      await runQuery('ROLLBACK')
    } catch (rollbackError) {
      throw new AggregateError([error, rollbackError], 'SQLite 迁移及回滚失败')
    }
    throw error
  }
}

export const hasGroupForeignKey = async ({ allQuery }: Queries, table: string) =>
  (await allQuery<{ table: string }>(`PRAGMA foreign_key_list(${table})`))
    .some(key => key.table.toLowerCase() === 'groups')

// 表名和列来自本地 DDL；自动索引由表约束重建，显式索引用原 SQL 重建。
export const rebuildTable = async ({ allQuery, runQuery }: Queries, table: string, create: string, columns: string, source = columns) => {
  const indexes = await allQuery<{ sql: string }>(
    'SELECT sql FROM sqlite_master WHERE type = \'index\' AND tbl_name = ? AND sql IS NOT NULL',
    [table]
  )
  const replacement = `${table}_new`
  await runQuery(create.replace(`EXISTS ${table} (`, `EXISTS ${replacement} (`))
  await runQuery(`INSERT INTO ${replacement} (${columns}) SELECT ${source} FROM ${table} AS legacy`)
  await runQuery(`DROP TABLE ${table}`)
  await runQuery(`ALTER TABLE ${replacement} RENAME TO ${table}`)
  for (const { sql } of indexes) await runQuery(sql)
}
