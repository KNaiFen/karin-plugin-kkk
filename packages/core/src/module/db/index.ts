import { logger } from 'node-karin'

import { BilibiliDBBase } from './bilibili'
import { DouyinDBBase, type DouyinSlidingCacheScope } from './douyin'
import { StatisticsDBBase } from './statistics'

export * from './bilibili'
export * from './douyin'
export * from './statistics'

const initOnce = <T>(init: () => Promise<T>): (() => Promise<T>) => {
  let pending: Promise<T> | undefined
  return () => pending ??= Promise.resolve().then(init).catch(error => {
    pending = undefined
    throw error
  })
}

export const douyinDBInstance = new DouyinDBBase()
export const bilibiliDBInstance = new BilibiliDBBase()
export const statisticsDBInstance = new StatisticsDBBase()

export const getDouyinDB = initOnce(() => douyinDBInstance.init())
export const getBilibiliDB = initOnce(() => bilibiliDBInstance.init())
export const getStatisticsDB = initOnce(() => statisticsDBInstance.init())

const initializeDatabases = () => [getDouyinDB(), getBilibiliDB(), getStatisticsDB()] as const

/**
 * 初始化所有数据库
 * @returns 初始化后的数据库实例
 */
export const initAllDatabases = async () => {
  const [douyin, bilibili, statistics] = await Promise.all(initializeDatabases())

  return { douyinDB: douyin, bilibiliDB: bilibili, statisticsDB: statistics }
}

// 保留模块可用，启动后可以通过 get*DB 或 initAllDatabases 重试失败的连接。
await Promise.all(initializeDatabases().map(init => init.catch(error => logger.error('[DB] 启动初始化失败:', error))))

// 为了保持向后兼容性，保留原有的导出名称
export { bilibiliDBInstance as bilibiliDB, douyinDBInstance as douyinDB, statisticsDBInstance as statisticsDB }

/**
 * 清理旧的动态缓存记录
 * @param platform 指定数据库，'douyin' | 'bilibili'
 * @param days 保留最近几天的记录，默认为7天
 * @param syncedDouyinLists 本轮成功同步的抖音喜欢/推荐列表
 * @returns 删除的记录数量
 */
export const cleanOldDynamicCache = async (
  platform: 'douyin' | 'bilibili',
  days: number = 7,
  syncedDouyinLists?: DouyinSlidingCacheScope[]
): Promise<number> => {
  if (platform === 'douyin') {
    const db = await getDouyinDB()
    return await db.cleanOldAwemeCache(days, syncedDouyinLists)
  } else {
    const db = await getBilibiliDB()
    return await db.cleanOldDynamicCache(days)
  }
}
