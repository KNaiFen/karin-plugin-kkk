import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({
  tempRoot: '',
  openDbs: [] as Array<{ close: () => Promise<void> }>,
  loggerDebug: vi.fn(),
  loggerInfo: vi.fn(),
  loggerWarn: vi.fn(),
  loggerError: vi.fn(),
  loggerMark: vi.fn(),
  config: {
    pushlist: {
      douyin: [],
      bilibili: []
    }
  }
}))

vi.mock('node-karin', () => ({
  logger: {
    debug: (...args: unknown[]) => state.loggerDebug(...args),
    info: (...args: unknown[]) => state.loggerInfo(...args),
    mark: (...args: unknown[]) => state.loggerMark(...args),
    warn: (...args: unknown[]) => state.loggerWarn(...args),
    error: (...args: unknown[]) => state.loggerError(...args),
    green: (value: string) => value
  }
}))

vi.mock('node-karin/root', () => ({
  get karinPathBase () {
    return state.tempRoot
  }
}))

vi.mock('@/module/utils', () => ({
  Root: {
    pluginName: 'karin-plugin-kkk-test'
  }
}))

vi.mock('@/module/utils/Config', () => ({
  Config: state.config
}))

vi.mock('@ikenxuan/amagi', () => ({
  DynamicType: {
    FORWARD: 'forward',
    AV: 'av'
  }
}))

describe('database concurrency safety', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    state.tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'kkk-db-concurrency-'))
    state.config.pushlist.douyin = []
    state.config.pushlist.bilibili = []
  })

  afterEach(async () => {
    await Promise.all(state.openDbs.splice(0).map(db => db.close()))
    if (state.tempRoot) {
      fs.rmSync(state.tempRoot, { recursive: true, force: true })
      state.tempRoot = ''
    }
  })

  it('upserts parse statistics without unique constraint failures under concurrent first writes', async () => {
    const { StatisticsDBBase } = await import('../src/module/db/statistics')
    const db = await new StatisticsDBBase().init()
    state.openDbs.push(db)

    const results = await Promise.allSettled(Array.from({ length: 12 }, () =>
      db.recordParse('group-1', 'user-1', 'douyin')
    ))

    expect(results.every(result => result.status === 'fulfilled')).toBe(true)
    expect(await db.getTotalParses()).toBe(12)
    expect(await db.getTotalGroups()).toBe(1)
    expect(await db.getPlatformTotalParses('douyin')).toBe(12)
    expect((await db.getGroupStatistics('group-1'))).toHaveLength(1)
    expect((await db.getGroupStatistics('group-1'))[0]?.parseCount).toBe(12)
  })

  it('creates douyin subscription/cache rows safely under concurrent first writes', async () => {
    const { DouyinDBBase } = await import('../src/module/db/douyin')
    const db = await new DouyinDBBase().init()
    state.openDbs.push(db)

    const subscribeResults = await Promise.allSettled(Array.from({ length: 10 }, () =>
      db.subscribeDouyinUser('group-1', 'bot-1', 'sec-1', 'short-1', '主播')
    ))
    expect(subscribeResults.every(result => result.status === 'fulfilled')).toBe(true)

    const cacheResults = await Promise.allSettled(Array.from({ length: 10 }, () =>
      db.addAwemeCache('aweme-1', 'sec-1', 'group-1', 'post')
    ))
    expect(cacheResults.every(result => result.status === 'fulfilled')).toBe(true)
    expect(await db.isAwemePushed('aweme-1', 'sec-1', 'group-1', 'post')).toBe(true)

    const repeatedSubscription = await db.subscribeDouyinUser('group-1', 'bot-1', 'sec-1', 'short-1', '主播')
    expect(repeatedSubscription.groupId).toBe('group-1')
  })

  it('creates bilibili subscription/cache rows safely under concurrent first writes', async () => {
    const { BilibiliDBBase } = await import('../src/module/db/bilibili')
    const db = await new BilibiliDBBase().init()
    state.openDbs.push(db)

    const subscribeResults = await Promise.allSettled(Array.from({ length: 10 }, () =>
      db.subscribeBilibiliUser('group-1', 'bot-1', 1001, 'UP主')
    ))
    expect(subscribeResults.every(result => result.status === 'fulfilled')).toBe(true)

    const cacheResults = await Promise.allSettled(Array.from({ length: 10 }, () =>
      db.addDynamicCache('dynamic-1', 1001, 'group-1', 'video')
    ))
    expect(cacheResults.every(result => result.status === 'fulfilled')).toBe(true)
    expect(await db.isDynamicPushed('dynamic-1', 1001, 'group-1')).toBe(true)

    const repeatedSubscription = await db.subscribeBilibiliUser('group-1', 'bot-1', 1001, 'UP主')
    expect(repeatedSubscription.host_mid).toBe(1001)
  })

  it('renews still-listed works and expires only old rows from successfully synced lists', async () => {
    const { DouyinDBBase } = await import('../src/module/db/douyin')
    const { default: sqlite3 } = await import('node-karin/sqlite3')
    const { sqliteQueries } = await import('../src/module/db/sqlite')
    const db = await new DouyinDBBase().init()
    state.openDbs.push(db)
    const raw = new sqlite3.Database(path.join(state.tempRoot, 'karin-plugin-kkk-test/data/douyin.db'))
    state.openDbs.push({ close: () => new Promise<void>((resolve, reject) => raw.close(error => error ? reject(error) : resolve())) })
    const { runQuery, allQuery } = sqliteQueries(raw)
    const old = new Date(Date.now() - 8 * 86400_000).toISOString()
    const current = new Date().toISOString()
    const rows = [
      ['still-listed', 'author', 'group-1', 'favorite', old, old],
      ['still-listed', 'author', 'group-2', 'favorite', old, old],
      ['dropped', 'author', 'group-1', 'favorite', old, old],
      ['old-empty', 'author', 'group-1', 'favorite', old, ''],
      ['old-null', 'author', 'group-1', 'favorite', old, null],
      ['recent-empty', 'author', 'group-1', 'favorite', current, ''],
      ['recent-null', 'author', 'group-1', 'favorite', current, null],
      ['not-fetched', 'author', 'group-1', 'recommend', old, old],
      ['other-author', 'other', 'group-1', 'favorite', old, old],
      ['old-post', 'author', 'group-1', 'post', old, current],
      ['old-live', 'author', 'group-1', 'live', old, current]
    ]
    for (const row of rows) {
      await runQuery('INSERT INTO AwemeCaches (aweme_id, sec_uid, groupId, pushType, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?, ?)', row)
    }

    expect(await db.cleanOldAwemeCache(7)).toBe(2)
    expect(await db.isAwemePushed('old-empty', 'author', 'group-1', 'favorite')).toBe(true)
    expect(await db.isAwemePushed('not-fetched', 'author', 'group-1', 'recommend')).toBe(true)

    await db.touchAwemeCache('author', 'favorite', ['still-listed'])
    expect(await db.cleanOldAwemeCache(7, [{ sec_uid: 'author', pushType: 'favorite' }])).toBe(3)
    const remaining = await allQuery<{ aweme_id: string, groupId: string, updatedAt: string | null }>(
      'SELECT aweme_id, groupId, updatedAt FROM AwemeCaches ORDER BY id'
    )
    expect(remaining.map(({ aweme_id }) => aweme_id)).toEqual([
      'still-listed', 'still-listed', 'recent-empty', 'recent-null', 'not-fetched', 'other-author'
    ])
    expect(remaining.slice(0, 2).map(row => row.groupId)).toEqual(['group-1', 'group-2'])
    expect(remaining.slice(0, 2).every(row => row.updatedAt && row.updatedAt >= current)).toBe(true)
  })

  it.each(['douyin', 'bilibili'] as const)('migrates the %s legacy database without losing rows or indexes', async platform => {
    const douyin = platform === 'douyin'
    const userTable = douyin ? 'DouyinUsers' : 'BilibiliUsers'
    const userColumn = douyin ? 'sec_uid' : 'host_mid'
    const userId = douyin ? 'author' : 1001
    const missingAuthor = douyin ? 'missing' : 1002
    const cache = douyin ? 'AwemeCaches_old' : 'DynamicCaches'
    const finalCache = douyin ? 'AwemeCaches' : 'DynamicCaches'
    const postColumn = douyin ? 'aweme_id' : 'dynamic_id'
    const date = '2026-01-02T00:00:00.000Z'
    state.config.pushlist[platform] = [{
      ...(douyin ? { sec_uid: userId } : { host_mid: userId }),
      remark: '作者',
      group_id: ['group-A:bot-1', 'group-A:bot-2']
    }] as any

    const dbFile = path.join(state.tempRoot, `karin-plugin-kkk-test/data/${platform}.db`)
    fs.mkdirSync(path.dirname(dbFile), { recursive: true })
    const { default: sqlite3 } = await import('node-karin/sqlite3')
    const { sqliteQueries } = await import('../src/module/db/sqlite')
    const raw = new sqlite3.Database(dbFile)
    state.openDbs.push({ close: () => new Promise<void>((resolve, reject) => raw.close(error => error ? reject(error) : resolve())) })
    const { runQuery, allQuery, getQuery } = sqliteQueries(raw)
    await runQuery('CREATE TABLE Bots (id TEXT PRIMARY KEY, createdAt TEXT, updatedAt TEXT)')
    await runQuery('CREATE TABLE Groups (id TEXT, botId TEXT, createdAt TEXT, updatedAt TEXT, PRIMARY KEY (id, botId), FOREIGN KEY (botId) REFERENCES Bots(id))')
    await runQuery('INSERT INTO Bots (id) VALUES (?), (?)', ['bot-1', 'bot-2'])
    await runQuery('INSERT INTO Groups (id, botId) VALUES (?, ?), (?, ?)', ['group-A', 'bot-1', 'group-A', 'bot-2'])
    const userType = douyin ? 'TEXT' : 'INTEGER'
    await runQuery(`CREATE TABLE ${userTable} (${userColumn} ${userType} PRIMARY KEY, ${douyin ? 'short_id TEXT, living INTEGER,' : ''} remark TEXT, filterMode TEXT, createdAt TEXT, updatedAt TEXT)`)
    await runQuery(`INSERT INTO ${userTable} (${userColumn}, remark) VALUES (?, ?)`, [userId, '作者'])
    await runQuery(`CREATE TABLE GroupUserSubscriptions (
      groupId TEXT, ${userColumn} ${userType}, createdAt TEXT, updatedAt TEXT,
      PRIMARY KEY (groupId, ${userColumn}), FOREIGN KEY (groupId) REFERENCES Groups(id),
      FOREIGN KEY (${userColumn}) REFERENCES ${userTable}(${userColumn})
    )`)
    await runQuery(`INSERT INTO GroupUserSubscriptions (rowid, groupId, ${userColumn}, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?)`, [15, 'group-A', userId, date, date])
    await runQuery(`CREATE INDEX idx_legacy_subscriptions ON GroupUserSubscriptions (${userColumn})`)
    await runQuery(`CREATE TABLE ${cache} (
      id INTEGER PRIMARY KEY AUTOINCREMENT, ${postColumn} TEXT NOT NULL, ${userColumn} ${userType} NOT NULL, groupId TEXT NOT NULL,
      ${douyin ? '' : 'dynamic_type TEXT,'} createdAt TEXT, updatedAt TEXT,
      FOREIGN KEY (${userColumn}) REFERENCES ${userTable}(${userColumn}),
      FOREIGN KEY (groupId) REFERENCES Groups(id), UNIQUE (${postColumn}, ${userColumn}, groupId)
    )`)
    await runQuery(`INSERT INTO ${cache} (id, ${postColumn}, ${userColumn}, groupId, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?, ?), (?, ?, ?, ?, ?, ?)`,
      [40, 'known-post', userId, 'group-A', date, date, 41, 'orphan-post', missingAuthor, 'group-A', '2026-02-02T00:00:00.000Z', date])
    if (!douyin) await runQuery('CREATE INDEX idx_legacy_cache ON DynamicCaches (groupId, createdAt)')
    await expect(allQuery('PRAGMA foreign_key_check')).rejects.toThrow('foreign key mismatch')

    for (let startup = 0; startup < 2; startup++) {
      if (douyin) {
        const { DouyinDBBase } = await import('../src/module/db/douyin')
        const db = await new DouyinDBBase().init()
        state.openDbs.push(db)
        expect(await db.hasHistory(String(userId), 'group-A', 'post')).toBe(true)
        const queryPlan = await getQuery<{ detail: string }>('EXPLAIN QUERY PLAN SELECT 1 FROM AwemeCaches WHERE sec_uid = ? AND groupId = ? AND pushType = ? LIMIT 1', [userId, 'group-A', 'post'])
        expect(queryPlan?.detail).toMatch(/SEARCH .*idx_aweme_history/)
        expect(await db.listAwemeCaches('group-A')).toMatchObject([{ id: 41, remark: null, pushType: 'post' }, { id: 40, remark: '作者', pushType: 'post', createdAt: date }])
        expect(await db.listAwemeCaches('another-group')).toEqual([])
        expect(await getQuery('SELECT 1 FROM sqlite_master WHERE name = ?', [cache])).toBeUndefined()
      } else {
        const { BilibiliDBBase } = await import('../src/module/db/bilibili')
        const db = await new BilibiliDBBase().init()
        state.openDbs.push(db)
        expect(await db.listDynamicCaches('group-A')).toMatchObject([{ id: 41, remark: null }, { id: 40, remark: '作者', createdAt: date }])
        expect(await db.listDynamicCaches('another-group')).toEqual([])
        expect(await getQuery('SELECT 1 FROM sqlite_master WHERE name = ?', ['idx_legacy_cache'])).toBeDefined()
      }
      expect(await allQuery('SELECT rowid, groupId, createdAt, updatedAt FROM GroupUserSubscriptions')).toEqual([{ rowid: 15, groupId: 'group-A', createdAt: date, updatedAt: date }])
      expect(await getQuery('SELECT 1 FROM sqlite_master WHERE name = ?', ['idx_legacy_subscriptions'])).toBeDefined()
      expect(await allQuery('PRAGMA foreign_key_check')).toEqual([{ table: finalCache, rowid: 41, parent: userTable, fkid: 0 }])
    }
  })

  it('initializes in parallel and shares the same rejection and next retry between callers', async () => {
    const { DouyinDBBase } = await import('../src/module/db/douyin')
    const { BilibiliDBBase } = await import('../src/module/db/bilibili')
    const { StatisticsDBBase } = await import('../src/module/db/statistics')
    const gate = Promise.withResolvers<void>()
    const started = Promise.withResolvers<void>()
    let count = 0
    const markStarted = () => {
      if (++count === 3) started.resolve()
      return gate.promise
    }
    const initError = new Error('temporary initialization failure')
    const retry = Promise.withResolvers<DouyinDBBase>()
    const douyin = vi.spyOn(DouyinDBBase.prototype, 'init')
      .mockImplementationOnce(async () => {
        await markStarted()
        throw initError
      })
      .mockImplementationOnce(() => retry.promise)
      .mockImplementationOnce(async function (this: DouyinDBBase) { return this })
    const bilibili = vi.spyOn(BilibiliDBBase.prototype, 'init').mockImplementation(async function (this: BilibiliDBBase) {
      await markStarted()
      return this
    })
    const statistics = vi.spyOn(StatisticsDBBase.prototype, 'init').mockImplementation(async function (this: StatisticsDBBase) {
      await markStarted()
      return this
    })
    try {
      const modulePromise = import('../src/module/db')
      await started.promise
      gate.resolve()
      const db = await modulePromise
      expect(state.loggerError).toHaveBeenCalledWith('[DB] 启动初始化失败:', initError)
      const first = db.getDouyinDB()
      const second = db.getDouyinDB()
      expect(first).toBe(second)
      const pending = Promise.allSettled([first, second])
      retry.reject(initError)
      expect(await pending).toEqual([
        { status: 'rejected', reason: initError },
        { status: 'rejected', reason: initError }
      ])
      expect(await db.initAllDatabases()).toEqual({ douyinDB: db.douyinDB, bilibiliDB: db.bilibiliDB, statisticsDB: db.statisticsDB })
      for (const getDB of [db.getDouyinDB, db.getBilibiliDB, db.getStatisticsDB]) {
        expect(getDB()).toBe(getDB())
      }
      expect(douyin).toHaveBeenCalledTimes(3)
      expect(bilibili).toHaveBeenCalledTimes(1)
      expect(statistics).toHaveBeenCalledTimes(1)
    } finally {
      gate.resolve()
      douyin.mockRestore()
      bilibili.mockRestore()
      statistics.mockRestore()
    }
  })
})
