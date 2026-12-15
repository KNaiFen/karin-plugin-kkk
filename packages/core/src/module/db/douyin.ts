import fs from 'node:fs'
import path from 'node:path'

import { logger } from 'node-karin'
import { karinPathBase } from 'node-karin/root'
import sqlite3, { sqlite3 as sqlite3Types } from 'node-karin/sqlite3'

import { Root } from '@/module/utils'
import { Config } from '@/module/utils/Config'
import { DouyinPushItem } from '@/platform/douyin/push'
import { douyinPushItem } from '@/types/config/pushlist'

import { hasGroupForeignKey, rebuildTable, runInTransaction, sqliteQueries } from './sqlite'

/**
 * 机器人接口 - 存储机器人信息
 */
interface Bot {
  /** 机器人ID */
  id: string
  /** 创建时间 */
  createdAt: string
  /** 更新时间 */
  updatedAt: string
}

/**
 * 群组接口 - 存储群组信息
 */
interface Group {
  /** 群组ID */
  id: string
  /** 所属机器人ID */
  botId: string
  /** 创建时间 */
  createdAt: string
  /** 更新时间 */
  updatedAt: string
}

/**
 * 抖音用户接口 - 存储抖音用户信息
 */
interface DouyinUser {
  /** 抖音用户sec_uid */
  sec_uid: string
  /** 抖音号 */
  short_id?: string
  /** 抖音用户昵称 */
  remark?: string
  /** 是否正在直播 */
  living: boolean
  /** 过滤模式：黑名单或白名单 */
  filterMode: 'blacklist' | 'whitelist'
  /** 创建时间 */
  createdAt: string
  /** 更新时间 */
  updatedAt: string
}

/**
 * 群组用户订阅关系接口 - 存储群组订阅的抖音用户关系
 */
interface GroupUserSubscription {
  /** 群组ID */
  groupId: string
  /** 抖音用户sec_uid */
  sec_uid: string
  /** 创建时间 */
  createdAt: string
  /** 更新时间 */
  updatedAt: string
}

/**
 * 作品缓存接口 - 存储已推送的作品ID
 */
interface AwemeCache {
  /** 缓存ID */
  id: number
  /** 作品ID */
  aweme_id: string
  /** 抖音用户sec_uid */
  sec_uid: string
  /** 群组ID */
  groupId: string
  /** 推送类型：post(作品列表)、favorite(喜欢列表)、recommend(推荐列表)、live(直播) */
  pushType: string
  /** 创建时间 */
  createdAt: string
  /** 更新时间 */
  updatedAt: string
}

/**
 * 过滤词接口 - 存储过滤词
 */
interface FilterWord {
  /** 过滤词ID */
  id: number
  /** 抖音用户sec_uid */
  sec_uid: string
  /** 过滤词 */
  word: string
  /** 创建时间 */
  createdAt: string
  /** 更新时间 */
  updatedAt: string
}

/**
 * 过滤标签接口 - 存储过滤标签
 */
interface FilterTag {
  /** 过滤标签ID */
  id: number
  /** 抖音用户sec_uid */
  sec_uid: string
  /** 过滤标签 */
  tag: string
  /** 创建时间 */
  createdAt: string
  /** 更新时间 */
  updatedAt: string
}

const subscriptionsTable = `CREATE TABLE IF NOT EXISTS GroupUserSubscriptions (
  groupId TEXT,
  sec_uid TEXT,
  createdAt TEXT DEFAULT CURRENT_TIMESTAMP,
  updatedAt TEXT DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (groupId, sec_uid),
  FOREIGN KEY (sec_uid) REFERENCES DouyinUsers(sec_uid)
)`
const awemeColumns = 'aweme_id, sec_uid, groupId, pushType, createdAt, updatedAt'
const defaultPushType = '\'post\''
const normalizedPushType = `COALESCE(legacy.pushType, ${defaultPushType})`

export type DouyinSlidingCacheScope = { sec_uid: string, pushType: 'favorite' | 'recommend' }

/** 数据库操作类 */
export class DouyinDBBase {
  private db!: sqlite3Types['Database']
  private queries!: ReturnType<typeof sqliteQueries>
  private dbPath: string
  private static readonly AWEME_CACHES_TABLE_SQL = `
    CREATE TABLE IF NOT EXISTS AwemeCaches (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      aweme_id TEXT NOT NULL,
      sec_uid TEXT NOT NULL,
      groupId TEXT NOT NULL,
      pushType TEXT DEFAULT 'post',
      createdAt TEXT DEFAULT CURRENT_TIMESTAMP,
      updatedAt TEXT DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (sec_uid) REFERENCES DouyinUsers(sec_uid),
      UNIQUE(aweme_id, sec_uid, groupId, pushType)
    )
  `

  constructor () {
    this.dbPath = path.join(`${karinPathBase}/${Root.pluginName}/data`, 'douyin.db')

  }

  /**
   * 初始化数据库
   */
  async init (): Promise<DouyinDBBase> {
    try {
      logger.debug(logger.green('--------------------------[DouyinDB] 开始初始化数据库--------------------------'))
      logger.debug('[DouyinDB] 正在连接数据库...')

      // 创建数据库连接
      await fs.promises.mkdir(path.dirname(this.dbPath), { recursive: true })
      this.db = new sqlite3.Database(this.dbPath)
      this.queries = sqliteQueries(this.db)

      await runInTransaction(this.queries, async () => {
        await this.createTables()
        await this.migrate()
      })

      logger.debug('[DouyinDB] 数据库模型同步成功')

      logger.debug('[DouyinDB] 正在同步配置订阅...')
      logger.debug('[DouyinDB] 配置项数量:', Config.pushlist.douyin?.length || 0)
      await this.syncConfigSubscriptions(Config.pushlist.douyin)
      logger.debug('[DouyinDB] 配置订阅同步成功')
      logger.debug(logger.green('--------------------------[DouyinDB] 初始化数据库完成--------------------------'))
    } catch (error) {
      logger.error('[DouyinDB] 数据库初始化失败:', error)
      await this.close().catch(closeError => logger.error('[DouyinDB] 关闭数据库失败:', closeError))
      throw error
    }

    return this
  }

  /**
   * 数据库迁移
   */
  private async migrate (): Promise<void> {
    if (await hasGroupForeignKey(this.queries, 'GroupUserSubscriptions')) {
      await rebuildTable(this.queries, 'GroupUserSubscriptions', subscriptionsTable, 'rowid, groupId, sec_uid, createdAt, updatedAt')
    }

    const hasPushType = await this.hasAwemeCachesPushType('AwemeCaches')
    if (!hasPushType || await hasGroupForeignKey(this.queries, 'AwemeCaches')) {
      logger.info('[DouyinDB] 开始重建 AwemeCaches 标准表结构...')
      await rebuildTable(
        this.queries, 'AwemeCaches', DouyinDBBase.AWEME_CACHES_TABLE_SQL, `id, ${awemeColumns}`,
        `id, aweme_id, sec_uid, groupId, ${hasPushType ? normalizedPushType : defaultPushType}, createdAt, updatedAt`
      )
    }
    await this.recoverHalfMigratedAwemeCaches()
    await this.queries.runQuery('CREATE INDEX IF NOT EXISTS idx_aweme_history ON AwemeCaches (sec_uid, groupId, pushType)')
  }

  /**
   * 创建数据库表结构
   */
  private async createTables (): Promise<void> {
    const queries = [
      // 创建机器人表
      `CREATE TABLE IF NOT EXISTS Bots (
        id TEXT PRIMARY KEY,
        createdAt TEXT DEFAULT CURRENT_TIMESTAMP,
        updatedAt TEXT DEFAULT CURRENT_TIMESTAMP
      )`,

      // 创建群组表
      `CREATE TABLE IF NOT EXISTS Groups (
        id TEXT NOT NULL,
        botId TEXT NOT NULL,
        createdAt TEXT DEFAULT CURRENT_TIMESTAMP,
        updatedAt TEXT DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (id, botId),
        FOREIGN KEY (botId) REFERENCES Bots(id)
      )`,

      // 创建抖音用户表
      `CREATE TABLE IF NOT EXISTS DouyinUsers (
        sec_uid TEXT PRIMARY KEY,
        short_id TEXT,
        remark TEXT,
        living INTEGER DEFAULT 0,
        filterMode TEXT DEFAULT 'blacklist',
        createdAt TEXT DEFAULT CURRENT_TIMESTAMP,
        updatedAt TEXT DEFAULT CURRENT_TIMESTAMP
      )`,

      // 创建群组用户订阅关系表
      subscriptionsTable,

      // 创建作品缓存表
      DouyinDBBase.AWEME_CACHES_TABLE_SQL,

      // 创建过滤词表
      `CREATE TABLE IF NOT EXISTS FilterWords (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        sec_uid TEXT NOT NULL,
        word TEXT NOT NULL,
        createdAt TEXT DEFAULT CURRENT_TIMESTAMP,
        updatedAt TEXT DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (sec_uid) REFERENCES DouyinUsers(sec_uid),
        UNIQUE(sec_uid, word)
      )`,

      // 创建过滤标签表
      `CREATE TABLE IF NOT EXISTS FilterTags (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        sec_uid TEXT NOT NULL,
        tag TEXT NOT NULL,
        createdAt TEXT DEFAULT CURRENT_TIMESTAMP,
        updatedAt TEXT DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (sec_uid) REFERENCES DouyinUsers(sec_uid),
        UNIQUE(sec_uid, tag)
      )`
    ]

    for (const query of queries) {
      await this.queries.runQuery(query)
    }
  }

  private async hasAwemeCachesPushType (table: 'AwemeCaches' | 'AwemeCaches_old'): Promise<boolean> {
    const columns = await this.queries.allQuery<{ name: string }>(`PRAGMA table_info(${table})`)
    return columns.some(column => column.name.toLowerCase() === 'pushtype')
  }

  private async recoverHalfMigratedAwemeCaches (): Promise<void> {
    const oldTable = await this.queries.getQuery('SELECT 1 FROM sqlite_master WHERE type = \'table\' AND name = \'AwemeCaches_old\'')
    if (!oldTable) return

    logger.warn('[DouyinDB] 检测到遗留 AwemeCaches_old，开始恢复半迁移状态...')
    const pushType = await this.hasAwemeCachesPushType('AwemeCaches_old') ? normalizedPushType : defaultPushType
    const source = `aweme_id, sec_uid, groupId, ${pushType}, createdAt, updatedAt`
    // 两张表可能已分别分配相同的 ID；先保留不冲突的旧 ID，再为其余作品分配 ID。
    await this.queries.runQuery(`
      INSERT INTO AwemeCaches (id, ${awemeColumns})
      SELECT id, ${source} FROM AwemeCaches_old AS legacy WHERE id NOT IN (SELECT id FROM AwemeCaches)
      ON CONFLICT(aweme_id, sec_uid, groupId, pushType) DO NOTHING
    `)
    await this.queries.runQuery(`
      INSERT INTO AwemeCaches (${awemeColumns})
      SELECT ${source} FROM AwemeCaches_old AS legacy
      WHERE NOT EXISTS (
        SELECT 1 FROM AwemeCaches AS current
        WHERE current.aweme_id = legacy.aweme_id AND current.sec_uid = legacy.sec_uid
          AND current.groupId = legacy.groupId AND current.pushType = ${pushType}
      )
      ON CONFLICT(aweme_id, sec_uid, groupId, pushType) DO NOTHING
    `)
    await this.queries.runQuery('DROP TABLE AwemeCaches_old')
  }

  /**
   * 获取或创建机器人记录
   * @param botId 机器人ID
   */
  async getOrCreateBot (botId: string): Promise<Bot> {
    const now = new Date().toISOString()
    await this.queries.runQuery(
      'INSERT OR IGNORE INTO Bots (id, createdAt, updatedAt) VALUES (?, ?, ?)',
      [botId, now, now]
    )

    const bot = await this.queries.getQuery<Bot>('SELECT * FROM Bots WHERE id = ?', [botId])
    return bot || { id: botId, createdAt: now, updatedAt: now }
  }

  /**
   * 获取或创建群组记录
   * @param groupId 群组ID
   * @param botId 机器人ID
   */
  async getOrCreateGroup (groupId: string, botId: string): Promise<Group> {
    await this.getOrCreateBot(botId)

    const now = new Date().toISOString()
    await this.queries.runQuery(
      'INSERT OR IGNORE INTO Groups (id, botId, createdAt, updatedAt) VALUES (?, ?, ?, ?)',
      [groupId, botId, now, now]
    )

    const group = await this.queries.getQuery<Group>('SELECT * FROM Groups WHERE id = ? AND botId = ?', [groupId, botId])
    return group || { id: groupId, botId, createdAt: now, updatedAt: now }
  }

  /**
   * 获取或创建抖音用户记录
   * @param sec_uid 抖音用户sec_uid
   * @param short_id 抖音号
   * @param remark 用户昵称
   */
  async getOrCreateDouyinUser (sec_uid: string, short_id: string = '', remark: string = ''): Promise<DouyinUser> {
    const now = new Date().toISOString()
    await this.queries.runQuery(
      'INSERT OR IGNORE INTO DouyinUsers (sec_uid, short_id, remark, living, filterMode, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [sec_uid, short_id, remark, 0, 'blacklist', now, now]
    )

    const user = await this.queries.getQuery<DouyinUser>('SELECT * FROM DouyinUsers WHERE sec_uid = ?', [sec_uid])

    if (user) {
      // 如果提供了新的信息，更新用户记录
      let needUpdate = false
      const updates: string[] = []
      const params: any[] = []

      if (remark && user.remark !== remark) {
        updates.push('remark = ?')
        params.push(remark)
        user.remark = remark
        needUpdate = true
      }

      if (short_id && user.short_id !== short_id) {
        updates.push('short_id = ?')
        params.push(short_id)
        user.short_id = short_id
        needUpdate = true
      }

      if (needUpdate) {
        const updateNow = new Date().toISOString()
        updates.push('updatedAt = ?')
        params.push(updateNow)
        params.push(sec_uid)

        await this.queries.runQuery(
          `UPDATE DouyinUsers SET ${updates.join(', ')} WHERE sec_uid = ?`,
          params
        )
        user.updatedAt = updateNow
      }

      return user
    }

    return {
      sec_uid,
      short_id,
      remark,
      living: false,
      filterMode: 'blacklist',
      createdAt: now,
      updatedAt: now
    }
  }

  /**
   * 订阅抖音用户
   * @param groupId 群组ID
   * @param botId 机器人ID
   * @param sec_uid 抖音用户sec_uid
   * @param short_id 抖音号
   * @param remark 用户昵称
   */
  async subscribeDouyinUser (groupId: string, botId: string, sec_uid: string, short_id: string = '', remark: string = ''): Promise<GroupUserSubscription> {
    await this.getOrCreateGroup(groupId, botId)
    await this.getOrCreateDouyinUser(sec_uid, short_id, remark)

    const now = new Date().toISOString()
    await this.queries.runQuery(
      'INSERT OR IGNORE INTO GroupUserSubscriptions (groupId, sec_uid, createdAt, updatedAt) VALUES (?, ?, ?, ?)',
      [groupId, sec_uid, now, now]
    )

    const subscription = await this.queries.getQuery<GroupUserSubscription>(
      'SELECT * FROM GroupUserSubscriptions WHERE groupId = ? AND sec_uid = ?',
      [groupId, sec_uid]
    )

    return subscription || { groupId, sec_uid, createdAt: now, updatedAt: now }
  }

  /**
   * 取消订阅抖音用户
   * @param groupId 群组ID
   * @param sec_uid 抖音用户sec_uid
   */
  async unsubscribeDouyinUser (groupId: string, sec_uid: string): Promise<boolean> {
    const result = await this.queries.runQuery(
      'DELETE FROM GroupUserSubscriptions WHERE groupId = ? AND sec_uid = ?',
      [groupId, sec_uid]
    )

    // 清除相关的作品缓存
    await this.queries.runQuery(
      'DELETE FROM AwemeCaches WHERE groupId = ? AND sec_uid = ?',
      [groupId, sec_uid]
    )

    // 检查该用户是否还有其他群组订阅
    const remainingSubscriptions = await this.queries.getQuery<{ count: number }>(
      'SELECT COUNT(*) as count FROM GroupUserSubscriptions WHERE sec_uid = ?',
      [sec_uid]
    )

    // 如果没有任何群组订阅该用户，删除用户记录及相关数据
    if (remainingSubscriptions && remainingSubscriptions.count === 0) {
      logger.info(`[DouyinDB] 用户 ${sec_uid} 已无任何群组订阅，清理相关数据`)
      
      // 删除用户记录
      await this.queries.runQuery('DELETE FROM DouyinUsers WHERE sec_uid = ?', [sec_uid])
      
      // 删除过滤词
      await this.queries.runQuery('DELETE FROM FilterWords WHERE sec_uid = ?', [sec_uid])
      
      // 删除过滤标签
      await this.queries.runQuery('DELETE FROM FilterTags WHERE sec_uid = ?', [sec_uid])
      
      // 删除所有相关的作品缓存（所有群组的）
      await this.queries.runQuery('DELETE FROM AwemeCaches WHERE sec_uid = ?', [sec_uid])
    }

    return result.changes > 0
  }

  /**
   * 添加作品缓存
   * @param aweme_id 作品ID
   * @param sec_uid 抖音用户sec_uid
   * @param groupId 群组ID
   * @param pushType 推送类型：post(作品列表)、favorite(喜欢列表)、recommend(推荐列表)、live(直播)
   */
  async addAwemeCache (aweme_id: string, sec_uid: string, groupId: string, pushType: string = 'post'): Promise<AwemeCache> {
    const now = new Date().toISOString()
    await this.queries.runQuery(
      'INSERT OR IGNORE INTO AwemeCaches (aweme_id, sec_uid, groupId, pushType, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?, ?)',
      [aweme_id, sec_uid, groupId, pushType, now, now]
    )

    const cache = await this.queries.getQuery<AwemeCache>(
      'SELECT * FROM AwemeCaches WHERE aweme_id = ? AND sec_uid = ? AND groupId = ? AND pushType = ?',
      [aweme_id, sec_uid, groupId, pushType]
    )

    return cache || {
      id: 0,
      aweme_id,
      sec_uid,
      groupId,
      pushType,
      createdAt: now,
      updatedAt: now
    }
  }

  /**
   * 检查作品是否已推送
   * @param aweme_id 作品ID
   * @param sec_uid 抖音用户sec_uid
   * @param groupId 群组ID
   * @param pushType 推送类型：post(作品列表)、favorite(喜欢列表)、recommend(推荐列表)、live(直播)
   */
  async isAwemePushed (aweme_id: string, sec_uid: string, groupId: string, pushType: string = 'post'): Promise<boolean> {
    return Boolean(await this.queries.getQuery(
      'SELECT 1 FROM AwemeCaches WHERE aweme_id = ? AND sec_uid = ? AND groupId = ? AND pushType = ? LIMIT 1',
      [aweme_id, sec_uid, groupId, pushType]
    ))
  }

  /**
   * 检查群组是否有推送历史（用于判断是否为新订阅）
   * @param sec_uid 抖音用户sec_uid
   * @param groupId 群组ID
   * @param pushType 推送类型
   */
  async hasHistory (sec_uid: string, groupId: string, pushType: string): Promise<boolean> {
    return Boolean(await this.queries.getQuery(
      'SELECT 1 FROM AwemeCaches WHERE sec_uid = ? AND groupId = ? AND pushType = ? LIMIT 1',
      [sec_uid, groupId, pushType]
    ))
  }

  /**
   * 获取机器人管理的所有群组
   * @param botId 机器人ID
   */
  async getBotGroups (botId: string): Promise<Group[]> {
    return await this.queries.allQuery<Group>('SELECT * FROM Groups WHERE botId = ?', [botId])
  }

  /**
   * 更新群组的机器人ID
   * @param groupId 群组ID
   * @param oldBotId 旧的机器人ID
   * @param newBotId 新的机器人ID
   */
  async updateGroupBotId (groupId: string, oldBotId: string, newBotId: string): Promise<void> {
    await this.getOrCreateBot(newBotId)
    const now = new Date().toISOString()
    await this.queries.runQuery(
      'UPDATE Groups SET botId = ?, updatedAt = ? WHERE id = ? AND botId = ?',
      [newBotId, now, groupId, oldBotId]
    )
  }

  /**
   * 获取群组订阅的所有抖音用户
   * @param groupId 群组ID
   */
  async getGroupSubscriptions (groupId: string): Promise<(GroupUserSubscription & { douyinUser: DouyinUser })[]> {
    const subscriptions = await this.queries.allQuery<any>(
      `SELECT 
        gus.groupId, gus.sec_uid, gus.createdAt, gus.updatedAt,
        du.short_id, du.remark, du.living, du.filterMode,
        du.createdAt as du_createdAt, du.updatedAt as du_updatedAt
      FROM GroupUserSubscriptions gus
      LEFT JOIN DouyinUsers du ON gus.sec_uid = du.sec_uid
      WHERE gus.groupId = ?`,
      [groupId]
    )

    return subscriptions.map(sub => ({
      groupId: sub.groupId,
      sec_uid: sub.sec_uid,
      createdAt: sub.createdAt,
      updatedAt: sub.updatedAt,
      douyinUser: {
        sec_uid: sub.sec_uid,
        short_id: sub.short_id,
        remark: sub.remark,
        living: !!sub.living,
        filterMode: sub.filterMode as 'blacklist' | 'whitelist',
        createdAt: sub.du_createdAt,
        updatedAt: sub.du_updatedAt
      }
    }))
  }

  /**
   * 获取抖音用户的所有订阅群组
   * @param sec_uid 抖音用户sec_uid
   */
  async getUserSubscribedGroups (sec_uid: string): Promise<Group[]> {
    return await this.queries.allQuery<Group>(
      `SELECT g.* FROM Groups g
      INNER JOIN GroupUserSubscriptions gus ON g.id = gus.groupId
      WHERE gus.sec_uid = ?`,
      [sec_uid]
    )
  }

  /**
   * 检查群组是否已订阅抖音用户
   * @param sec_uid 抖音用户sec_uid
   * @param groupId 群组ID
   */
  async isSubscribed (sec_uid: string, groupId: string): Promise<boolean> {
    const result = await this.queries.getQuery<{ count: number }>(
      'SELECT COUNT(*) as count FROM GroupUserSubscriptions WHERE sec_uid = ? AND groupId = ?',
      [sec_uid, groupId]
    )

    return (result?.count || 0) > 0
  }

  /**
   * 获取抖音用户信息
   * @param sec_uid 抖音用户sec_uid
   * @returns 返回用户信息，如果不存在则返回null
   */
  async getDouyinUser (sec_uid: string): Promise<DouyinUser | null> {
    const user = await this.queries.getQuery<DouyinUser>('SELECT * FROM DouyinUsers WHERE sec_uid = ?', [sec_uid])

    if (user) {
      user.living = !!user.living // 转换为boolean
    }

    return user || null
  }

  /**
   * 更新用户直播状态
   * @param sec_uid 抖音用户sec_uid
   * @param living 是否正在直播
   */
  async updateLiveStatus (sec_uid: string, living: boolean): Promise<boolean> {
    const user = await this.getDouyinUser(sec_uid)
    if (!user) return false

    const now = new Date().toISOString()
    const result = await this.queries.runQuery(
      'UPDATE DouyinUsers SET living = ?, updatedAt = ? WHERE sec_uid = ?',
      [living ? 1 : 0, now, sec_uid]
    )

    return result.changes > 0
  }

  /**
   * 获取用户直播状态
   * @param sec_uid 抖音用户sec_uid
   */
  async getLiveStatus (sec_uid: string): Promise<{ living: boolean }> {
    const user = await this.getDouyinUser(sec_uid)
    return { living: user?.living || false }
  }

  /**
   * 批量同步配置文件中的订阅到数据库
   * @param configItems 配置文件中的订阅项
   */
  async syncConfigSubscriptions (configItems: douyinPushItem[]): Promise<void> {
    // 1. 收集配置文件中的所有订阅关系
    const configSubscriptions: Map<string, Set<string>> = new Map()

    // 初始化每个群组的订阅用户集合
    for (const item of configItems) {
      const sec_uid = item.sec_uid
      const short_id = item.short_id ?? ''
      const remark = item.remark ?? ''

      // 创建或更新抖音用户记录
      await this.getOrCreateDouyinUser(sec_uid, short_id, remark)

      // 处理该用户的所有群组订阅
      for (const groupWithBot of item.group_id) {
        const [groupId, botId] = groupWithBot.split(':')
        if (!groupId || !botId) continue

        // 确保群组存在
        await this.getOrCreateGroup(groupId, botId)

        // 记录配置文件中的订阅关系
        if (!configSubscriptions.has(groupId)) {
          configSubscriptions.set(groupId, new Set())
        }
        configSubscriptions.get(groupId)?.add(sec_uid)

        // 检查是否已订阅
        const isSubscribed = await this.isSubscribed(sec_uid, groupId)

        // 如果未订阅，创建订阅关系
        if (!isSubscribed) {
          await this.subscribeDouyinUser(groupId, botId, sec_uid, short_id, remark)
        }
      }
    }

    // 2. 获取数据库中的所有订阅关系，并与配置文件比较，删除不在配置文件中的订阅
    // 获取所有群组
    const allGroups = await this.queries.allQuery<Group>('SELECT * FROM Groups')

    for (const group of allGroups) {
      const groupId = group.id
      const configUsers = configSubscriptions.get(groupId) ?? new Set()

      // 获取该群组在数据库中的所有订阅
      const dbSubscriptions = await this.getGroupSubscriptions(groupId)

      // 找出需要删除的订阅（在数据库中存在但配置文件中不存在）
      for (const subscription of dbSubscriptions) {
        const sec_uid = subscription.sec_uid

        if (!configUsers.has(sec_uid)) {
          // 删除订阅关系
          await this.unsubscribeDouyinUser(groupId, sec_uid)
          logger.mark(`已删除群组 ${groupId} 对抖音用户 ${sec_uid} 的订阅`)
        }
      }
    }

    // 3. 清理不再被任何群组订阅的抖音用户记录及其过滤词和过滤标签
    // 获取所有抖音用户
    const allUsers = await this.queries.allQuery<DouyinUser>('SELECT * FROM DouyinUsers')

    for (const user of allUsers) {
      const sec_uid = user.sec_uid

      // 检查该用户是否还有群组订阅
      const subscribedGroups = await this.getUserSubscribedGroups(sec_uid)

      if (subscribedGroups.length === 0) {
        // 删除该用户的过滤词和过滤标签
        await this.queries.runQuery('DELETE FROM FilterWords WHERE sec_uid = ?', [sec_uid])
        await this.queries.runQuery('DELETE FROM FilterTags WHERE sec_uid = ?', [sec_uid])

        // 删除该用户记录
        await this.queries.runQuery('DELETE FROM DouyinUsers WHERE sec_uid = ?', [sec_uid])

        logger.mark(`已删除抖音用户 ${sec_uid} 的记录及相关过滤设置（不再被任何群组订阅）`)
      }
    }
  }

  /**
   * 通过ID获取群组信息
   * @param groupId 群组ID
   */
  async getGroupById (groupId: string): Promise<Group | null> {
    return await this.queries.getQuery<Group>('SELECT * FROM Groups WHERE id = ?', [groupId]) || null
  }

  /**
   * 更新用户的过滤模式
   * @param sec_uid 抖音用户sec_uid
   * @param filterMode 过滤模式
   */
  async updateFilterMode (sec_uid: string, filterMode: 'blacklist' | 'whitelist'): Promise<DouyinUser> {
    const user = await this.getOrCreateDouyinUser(sec_uid)
    const now = new Date().toISOString()

    await this.queries.runQuery(
      'UPDATE DouyinUsers SET filterMode = ?, updatedAt = ? WHERE sec_uid = ?',
      [filterMode, now, sec_uid]
    )

    return { ...user, filterMode, updatedAt: now }
  }

  /**
   * 添加过滤词
   * @param sec_uid 抖音用户sec_uid
   * @param word 过滤词
   */
  async addFilterWord (sec_uid: string, word: string): Promise<FilterWord> {
    await this.getOrCreateDouyinUser(sec_uid)

    let filterWord = await this.queries.getQuery<FilterWord>(
      'SELECT * FROM FilterWords WHERE sec_uid = ? AND word = ?',
      [sec_uid, word]
    )

    if (!filterWord) {
      const now = new Date().toISOString()
      const result = await this.queries.runQuery(
        'INSERT INTO FilterWords (sec_uid, word, createdAt, updatedAt) VALUES (?, ?, ?, ?)',
        [sec_uid, word, now, now]
      )
      filterWord = {
        id: result.lastID,
        sec_uid,
        word,
        createdAt: now,
        updatedAt: now
      }
    }

    return filterWord
  }

  /**
   * 删除过滤词
   * @param sec_uid 抖音用户sec_uid
   * @param word 过滤词
   */
  async removeFilterWord (sec_uid: string, word: string): Promise<boolean> {
    const result = await this.queries.runQuery(
      'DELETE FROM FilterWords WHERE sec_uid = ? AND word = ?',
      [sec_uid, word]
    )
    return result.changes > 0
  }

  /**
   * 添加过滤标签
   * @param sec_uid 抖音用户sec_uid
   * @param tag 过滤标签
   */
  async addFilterTag (sec_uid: string, tag: string): Promise<FilterTag> {
    await this.getOrCreateDouyinUser(sec_uid)

    let filterTag = await this.queries.getQuery<FilterTag>(
      'SELECT * FROM FilterTags WHERE sec_uid = ? AND tag = ?',
      [sec_uid, tag]
    )

    if (!filterTag) {
      const now = new Date().toISOString()
      const result = await this.queries.runQuery(
        'INSERT INTO FilterTags (sec_uid, tag, createdAt, updatedAt) VALUES (?, ?, ?, ?)',
        [sec_uid, tag, now, now]
      )
      filterTag = {
        id: result.lastID,
        sec_uid,
        tag,
        createdAt: now,
        updatedAt: now
      }
    }

    return filterTag
  }

  /**
   * 删除过滤标签
   * @param sec_uid 抖音用户sec_uid
   * @param tag 过滤标签
   */
  async removeFilterTag (sec_uid: string, tag: string): Promise<boolean> {
    const result = await this.queries.runQuery(
      'DELETE FROM FilterTags WHERE sec_uid = ? AND tag = ?',
      [sec_uid, tag]
    )
    return result.changes > 0
  }

  /**
   * 获取用户的所有过滤词
   * @param sec_uid 抖音用户sec_uid
   */
  async getFilterWords (sec_uid: string): Promise<string[]> {
    const filterWords = await this.queries.allQuery<FilterWord>('SELECT * FROM FilterWords WHERE sec_uid = ?', [sec_uid])
    return filterWords.map(word => word.word)
  }

  /**
   * 获取用户的所有过滤标签
   * @param sec_uid 抖音用户sec_uid
   */
  async getFilterTags (sec_uid: string): Promise<string[]> {
    const filterTags = await this.queries.allQuery<FilterTag>('SELECT * FROM FilterTags WHERE sec_uid = ?', [sec_uid])
    return filterTags.map(tag => tag.tag)
  }

  /**
   * 获取用户的过滤配置
   * @param sec_uid 抖音用户sec_uid
   */
  async getFilterConfig (sec_uid: string): Promise<{ filterMode: 'blacklist' | 'whitelist', filterWords: string[], filterTags: string[] }> {
    const user = await this.getOrCreateDouyinUser(sec_uid)
    const filterWords = await this.getFilterWords(sec_uid)
    const filterTags = await this.getFilterTags(sec_uid)

    return {
      filterMode: user.filterMode,
      filterWords,
      filterTags
    }
  }

  /**
   * 检查内容是否应该被过滤
   * @param PushItem 推送项
   * @param tags 标签列表
   */
  async shouldFilter (PushItem: DouyinPushItem, tags: string[] = []): Promise<boolean> {
    // 使用 PushItem.sec_uid 而不是 PushItem.Detail_Data.sec_uid
    const sec_uid = PushItem.sec_uid
    if (!sec_uid) {
      logger.warn(`推送项缺少 sec_uid 参数: ${JSON.stringify(PushItem)}`)
      return false // 如果没有 sec_uid，默认不过滤
    }

    const { filterMode, filterWords, filterTags } = await this.getFilterConfig(sec_uid)
    logger.debug(`
      获取用户${PushItem.remark}（${PushItem.sec_uid}）的过滤配置：
      过滤模式：${filterMode}
      过滤词：${filterWords}
      过滤标签：${filterTags}
      `)
    const detail = PushItem.Detail_Data
    const title = PushItem.pushType === 'live'
      ? (detail.live_data?.data?.data?.data?.[0]?.title ?? detail.room_data?.title ?? '')
      : (detail.desc ?? '')
    const desc = typeof title === 'string' ? title : ''

    // 检查内容中是否包含过滤词
    const hasFilterWord = filterWords.some(word => desc.includes(word))

    // 检查标签中是否包含过滤标签
    const hasFilterTag = filterTags.some(filterTag =>
      tags.some(tag => tag === filterTag)
    )

    logger.debug(`
      作者：${PushItem.remark}
      检查内容：${desc}
      命中词：[${filterWords.join('], [')}]
      命中标签：[${filterTags.join('], [')}]
      过滤模式：${filterMode}
      是否过滤：${(hasFilterWord || hasFilterTag) ? logger.red(`${hasFilterWord || hasFilterTag}`) : logger.green(`${hasFilterWord || hasFilterTag}`)}
      作品地址：${logger.green(`https://www.douyin.com/video/${PushItem.Detail_Data.aweme_id}`)}
      `)

    // 根据过滤模式决定是否过滤
    if (filterMode === 'blacklist') {
      // 黑名单模式：如果包含过滤词或过滤标签，则过滤
      if (hasFilterWord || hasFilterTag) {
        logger.warn(`
          作品内容命中黑名单规则，已过滤该作品不再推送
          作品地址：${logger.yellow(PushItem.Detail_Data.share_url)}
          命中的黑名单词：[${filterWords.join('], [')}]
          命中的黑名单标签：[${filterTags.join('], [')}]
          `)
        return true
      }
      return false
    } else {
      // 白名单模式：如果不包含任何白名单词或白名单标签，则过滤
      // 注意：如果白名单为空，则不过滤任何内容
      if (filterWords.length === 0 && filterTags.length === 0) {
        return false
      }

      if (hasFilterWord || hasFilterTag) {
        return false // 不过滤
      }
      logger.warn(`
        作品内容未命中白名单规则，已过滤该作品不再推送
        作品地址：${logger.yellow(PushItem.Detail_Data.share_url)}
        命中的黑名单词：[${filterWords.join('], [')}]
        命中的黑名单标签：[${filterTags.join('], [')}]
        `)
      return true
    }
  }

  async touchAwemeCache (sec_uid: string, pushType: string, aweme_ids: string[]): Promise<void> {
    if (aweme_ids.length === 0) return
    await this.queries.runQuery(
      `UPDATE AwemeCaches SET updatedAt = ? WHERE sec_uid = ? AND pushType = ? AND aweme_id IN (${aweme_ids.map(() => '?').join(', ')})`,
      [new Date().toISOString(), sec_uid, pushType, ...aweme_ids]
    )
  }

  /** 喜欢和推荐仅清理本轮成功同步的列表。 */
  async cleanOldAwemeCache (days: number = 7, syncedLists: DouyinSlidingCacheScope[] = []): Promise<number> {
    const cutoffDateStr = new Date(Date.now() - days * 86400000).toISOString()

    const result = await this.queries.runQuery(
      `DELETE FROM AwemeCaches WHERE COALESCE(pushType, ${defaultPushType}) IN ('post', 'live') AND createdAt < ?`,
      [cutoffDateStr]
    )
    let deletedCount = result.changes
    for (const { sec_uid, pushType } of syncedLists) {
      const deleted = await this.queries.runQuery(
        'DELETE FROM AwemeCaches WHERE sec_uid = ? AND pushType = ? AND COALESCE(NULLIF(updatedAt, \'\'), createdAt) < ?',
        [sec_uid, pushType, cutoffDateStr]
      )
      deletedCount += deleted.changes
    }
    return deletedCount
  }

  /** 为了向后兼容，保留groupRepository和awemeCacheRepository属性 */
  get groupRepository () {
    return {
      find: async (options?: {
        where?: {
          botId?: string
          id?: string
        }
      }) => {
        if (options?.where?.botId) {
          return await this.getBotGroups(options.where.botId)
        }
        return await this.queries.allQuery<Group>('SELECT * FROM Groups')
      }
    }
  }

  async listAwemeCaches (groupId: string) {
    return this.queries.allQuery<AwemeCache & { remark: string | null, short_id: string | null }>(
      `SELECT c.*, u.remark, u.short_id
       FROM AwemeCaches c
       LEFT JOIN DouyinUsers u ON c.sec_uid = u.sec_uid
       WHERE c.groupId = ?
       ORDER BY c.createdAt DESC
       LIMIT 100`,
      [groupId]
    )
  }

  get awemeCacheRepository () {
    return {
      delete: async (conditions: {
        groupId?: string
        sec_uid?: string
        aweme_id?: string
      }) => {
        const { groupId, sec_uid, aweme_id } = conditions

        // 优先处理 aweme_id + groupId 的精确删除（单条记录）
        if (aweme_id && groupId) {
          const result = await this.queries.runQuery(
            'DELETE FROM AwemeCaches WHERE aweme_id = ? AND groupId = ?',
            [aweme_id, groupId]
          )
          return { affected: result.changes }
        }
        if (groupId && sec_uid) {
          const result = await this.queries.runQuery(
            'DELETE FROM AwemeCaches WHERE groupId = ? AND sec_uid = ?',
            [groupId, sec_uid]
          )
          return { affected: result.changes }
        }
        if (groupId) {
          const result = await this.queries.runQuery(
            'DELETE FROM AwemeCaches WHERE groupId = ?',
            [groupId]
          )
          return { affected: result.changes }
        }
        if (sec_uid) {
          const result = await this.queries.runQuery(
            'DELETE FROM AwemeCaches WHERE sec_uid = ?',
            [sec_uid]
          )
          return { affected: result.changes }
        }
        if (aweme_id) {
          const result = await this.queries.runQuery(
            'DELETE FROM AwemeCaches WHERE aweme_id = ?',
            [aweme_id]
          )
          return { affected: result.changes }
        }
        return { affected: 0 }
      }
    }
  }

  /**
   * 关闭数据库连接
   */
  async close (): Promise<void> {
    if (!this.db) return
    await new Promise<void>((resolve, reject) => {
      this.db.close((err) => {
        if (err) reject(err)
        else resolve()
      })
    })
  }
}
