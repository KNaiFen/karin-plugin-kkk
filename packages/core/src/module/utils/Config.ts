import fs from 'node:fs'
import path from 'node:path'
import { isDeepStrictEqual } from 'node:util'

import { copyConfigSync, filesByExt, logger, watch } from 'node-karin'
import { karinPathBase } from 'node-karin/root'
import YAML from 'node-karin/yaml'

import type { ConfigType } from '@/types'
import { buildMigratedDouyinSections, LEGACY_DOUYIN_RETIRED_KEYS } from '@/types/config/douyin'
import type { bilibiliPushItem, douyinPushItem, pushlistConfig } from '@/types/config/pushlist'

import { Root } from '../../root'
import { mergeConfigObjects, normalizeDottedConfigObject } from './configPath'


type ConfigDirType = 'config' | 'default_config'
type ConfigSnapshot = Partial<{ [K in keyof ConfigType]: ConfigType[K] }>

const retiredConfigKeys: Partial<Record<keyof ConfigType, readonly string[]>> = {
  app: ['APIServer', 'APIServerPort', 'APIServerMount', 'qrLoginAddrType', 'qrLoginExternalAddr'],
  douyin: LEGACY_DOUYIN_RETIRED_KEYS,
  bilibili: ['tip'],
  kuaishou: ['tip'],
  xiaohongshu: ['tip']
}

class Cfg {

  /** 用户配置文件路径 */
  private dirCfgPath: string
  /** 默认配置文件路径 */
  private defCfgPath: string
  /** 默认配置与用户配置合并后的只读来源快照 */
  private mergedSnapshot: ConfigSnapshot = {}
  /** 串行执行带回滚的配置事务，避免失败事务覆盖后续成功写入 */
  private modifyProQueue: Promise<void> = Promise.resolve()
  /** 串行执行订阅同步，确保较新的配置最终写入数据库 */
  private configSyncQueue: Promise<void> = Promise.resolve()

  constructor () {
    this.dirCfgPath = `${karinPathBase}/${Root.pluginName}/config`
    this.defCfgPath = `${Root.pluginPath}/config/default_config/`
  }

  /** 初始化配置 */
  initCfg () {
    copyConfigSync(this.defCfgPath, this.dirCfgPath)

    const files = filesByExt(this.dirCfgPath, '.yaml', 'name')
    for (const file of files) {
      const config = YAML.parseDocument(fs.readFileSync(`${this.dirCfgPath}/${file}`, 'utf8'))
      const defConfig = YAML.parseDocument(fs.readFileSync(`${this.defCfgPath}/${file}`, 'utf8'))
      const name = path.basename(file, '.yaml') as keyof ConfigType
      const { result, differences } = this.mergeObjectsWithPriority(config, defConfig, name)

      if (differences) {
        fs.writeFileSync(`${this.dirCfgPath}/${file}`, result.toString({ lineWidth: -1 }))
      }
    }

    this.rebuildSnapshot(true)

    let amagiReloadTimer: ReturnType<typeof setTimeout> | undefined
    const scheduleAmagiReload = (fileName: string) => {
      if (amagiReloadTimer) clearTimeout(amagiReloadTimer)
      amagiReloadTimer = setTimeout(() => {
        logger.debug(`[Config] 检测到 ${fileName} 配置变化，正在重载 Amagi Client...`)
        import('../utils/amagiClient').then(({ reloadAmagiConfig }) => {
          reloadAmagiConfig()
        }).catch((error) => {
          logger.error(`[Config] 重载 Amagi Client 失败: ${error}`)
        })
      }, 500)
    }

    /**
     * @description 监听配置文件
     */
    setTimeout(() => {
      const list = filesByExt(this.dirCfgPath, '.yaml', 'abs')
      list.forEach((file) => watch(file, (_old, _now) => {
        const fileName = path.basename(file, '.yaml')
        if (!this.rebuildSnapshot(false)) return

        // 检查是否是 cookies 或 request 配置文件变化
        if (fileName === 'cookies' || fileName === 'request') {
          scheduleAmagiReload(fileName)
        }
      }))
    }, 2000)

    return this
  }

  /**
   * 获取默认配置和用户配置
   * @param name 配置文件名
   * @returns 返回合并后的配置
   */
  getDefOrConfig<T extends keyof ConfigType> (name: T): ConfigType[T] {
    const value = this.mergedSnapshot[name]
    if (value === undefined) throw new Error(`[Config] 配置模块 ${String(name)} 不存在`)
    return this.cloneValue(value) as ConfigType[T]
  }

  /** 获取所有配置文件 */
  async All (): Promise<ConfigType> {
    const { getDouyinDB, getBilibiliDB } = await import('../db')
    const douyinDB = await getDouyinDB()
    const bilibiliDB = await getBilibiliDB()

    const allConfig = this.cloneValue(this.mergedSnapshot) as ConfigType

    // 从数据库获取过滤配置并合并到推送列表中
    if (allConfig.pushlist) {
      try {
        if (allConfig.pushlist.douyin) {
          for (const item of allConfig.pushlist.douyin) {
            const filterWords = await douyinDB.getFilterWords(item.sec_uid)
            const filterTags = await douyinDB.getFilterTags(item.sec_uid)
            const userInfo = await douyinDB.getDouyinUser(item.sec_uid)
            if (userInfo) item.filterMode = (userInfo.filterMode as 'blacklist' | 'whitelist' || 'blacklist') || 'blacklist'
            item.Keywords = filterWords
            item.Tags = filterTags
          }
        }
        if (allConfig.pushlist.bilibili) {
          for (const item of allConfig.pushlist.bilibili) {
            const filterWords = await bilibiliDB.getFilterWords(item.host_mid)
            const filterTags = await bilibiliDB.getFilterTags(item.host_mid)
            const userInfo = await bilibiliDB.getOrCreateBilibiliUser(item.host_mid)
            if (userInfo) item.filterMode = (userInfo.filterMode as 'blacklist' | 'whitelist' || 'blacklist') || 'blacklist'
            item.Keywords = filterWords
            item.Tags = filterTags
          }
        }
      } catch (error) {
        logger.error(`从数据库获取过滤配置时出错: ${error}`)
      }
    }

    return allConfig as ConfigType
  }

  private cloneValue<T> (value: T): T {
    return value === undefined ? value : structuredClone(value)
  }

  private getConfigFilePath (type: ConfigDirType, name: keyof ConfigType): string {
    const directory = type === 'config' ? this.dirCfgPath : this.defCfgPath
    return path.join(directory, `${name}.yaml`)
  }

  private readConfigFile<T extends keyof ConfigType> (
    type: ConfigDirType,
    name: T,
    optional: boolean
  ): ConfigType[T] | Record<string, never> {
    const filePath = this.getConfigFilePath(type, name)

    try {
      const parsed = YAML.parse(fs.readFileSync(filePath, 'utf8')) as unknown
      if (parsed === null || parsed === undefined) return {}
      if (typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error('配置文件顶层必须是对象')
      }
      const normalized = normalizeDottedConfigObject(parsed) as Record<string, unknown>
      if (name === 'douyin' && type === 'config') {
        const migrated = buildMigratedDouyinSections(normalized)
        for (const [sectionKey, sectionValue] of Object.entries(migrated)) {
          if (!Object.hasOwn(normalized, sectionKey)) {
            normalized[sectionKey] = sectionValue
          }
        }
      }
      for (const key of retiredConfigKeys[name] ?? []) delete normalized[key]
      return normalized as ConfigType[T]
    } catch (error) {
      if (optional && (error as NodeJS.ErrnoException)?.code === 'ENOENT') {
        return {}
      }

      const message = name === 'cookies' ? 'Cookies 配置格式无效' : error instanceof Error ? error.message : String(error)
      throw new Error(`[Config] 无法解析配置文件 ${filePath}: ${message}`)
    }
  }

  private buildSnapshot (): ConfigSnapshot {
    const merged: ConfigSnapshot = {}
    const files = fs.readdirSync(this.defCfgPath)
      .filter(file => file.endsWith('.yaml'))

    for (const file of files) {
      const name = path.basename(file, '.yaml') as keyof ConfigType
      const defaults = this.readConfigFile('default_config', name, false)
      const userConfig = this.readConfigFile('config', name, true)

      merged[name] = mergeConfigObjects(defaults, userConfig) as never
    }

    return merged
  }

  private rebuildSnapshot (throwOnError: boolean): boolean {
    try {
      this.mergedSnapshot = this.buildSnapshot()
      return true
    } catch (error) {
      if (throwOnError) throw error
      logger.error(error instanceof Error ? error.message : String(error))
      return false
    }
  }

  /**
   * 修改配置文件
   * @param name 文件名
   * @param key 键
   * @param value 值
   * @param type 配置文件类型，默认为用户配置文件 `config`
   */
  Modify (
    name: keyof ConfigType,
    key: string,
    value: any,
    type: ConfigDirType = 'config'
  ) {
    const filePath =
      type === 'config'
        ? `${this.dirCfgPath}/${name}.yaml`
        : `${this.defCfgPath}/${name}.yaml`

    // 读取 YAML 文件
    const yamlData = YAML.parseDocument(fs.readFileSync(filePath, 'utf8'))

    // 处理嵌套路径
    const keys = key.split('.')
    yamlData.setIn(keys, value)

    const existingContent = fs.readFileSync(filePath, 'utf8')
    const nextContent = yamlData.toString({ lineWidth: -1 })
    fs.writeFileSync(filePath, nextContent, 'utf8')
    try {
      this.rebuildSnapshot(true)
    } catch (error) {
      fs.writeFileSync(filePath, existingContent, 'utf8')
      throw error
    }
  }

  /**
   * 修改整个配置文件，保留注释
   * @param name 文件名
   * @param config 要合并的字段，或在写入队列中依据当前配置生成字段的函数
   * @param type 配置文件类型，默认为用户配置文件 `config`
   */
  ModifyPro<T extends keyof ConfigType> (
    name: T,
    config: Partial<ConfigType[T]> | ((current: ConfigType[T]) => Partial<ConfigType[T]>),
    type: ConfigDirType = 'config'
  ) {
    const operation = this.modifyProQueue
      .catch(() => undefined)
      .then(() => this.runModifyPro(name, typeof config === 'function' ? config(this.getDefOrConfig(name)) : config, type))
    this.modifyProQueue = operation.then(
      () => undefined,
      () => undefined
    )
    return operation
  }

  private async runModifyPro (
    name: keyof ConfigType,
    config: Partial<ConfigType[keyof ConfigType]>,
    type: ConfigDirType
  ) {
    const filePath =
      type === 'config'
        ? `${this.dirCfgPath}/${name}.yaml`
        : `${this.defCfgPath}/${name}.yaml`

    try {
      // 1. 读取现有文件（包含注释）
      const existingContent = fs.readFileSync(filePath, 'utf8')
      const doc = YAML.parseDocument(existingContent)

      // 2. 将新配置转换为YAML节点（不解析注释）
      let filterCfg = config
      if (name === 'pushlist') {
        const cleanedConfig = { ...config } as Partial<pushlistConfig>

        // 处理抖音配置
        if (cleanedConfig.douyin) {
          cleanedConfig.douyin = cleanedConfig.douyin.map(item => {
            const { Keywords, Tags, filterMode, ...rest } = item
            return rest as Omit<douyinPushItem, 'Keywords' | 'Tags' | 'filterMode'>
          })
        }

        // 处理B站配置
        if (cleanedConfig.bilibili) {
          cleanedConfig.bilibili = cleanedConfig.bilibili.map(item => {
            const { Keywords, Tags, filterMode, ...rest } = item
            return rest as Omit<bilibiliPushItem, 'Keywords' | 'Tags' | 'filterMode'>
          })
        }

        filterCfg = cleanedConfig
      }

      const newConfigNode = YAML.parseDocument(YAML.stringify(filterCfg)).contents

      // 3. 深度合并新配置到现有文档（保留注释结构）
      this.deepMergeYaml(doc.contents, newConfigNode)
      if (name === 'app' && YAML.isMap(doc.contents)) {
        doc.contents.delete('multiPageHeight')
      }
      this.removeRetiredConfigKeys(name, doc.contents)

      // 4. 写回文件；快照重建或数据库同步失败时恢复原内容与快照。
      const nextContent = doc.toString({ lineWidth: -1 })
      fs.writeFileSync(filePath, nextContent, 'utf8')
      try {
        this.rebuildSnapshot(true)

        if (name === 'pushlist' && type === 'config') {
          // 只有请求明确提交的推送平台才同步过滤配置。
          const submitted = config as Partial<pushlistConfig>
          const { getDouyinDB, getBilibiliDB } = await import('../db')
          if (submitted.douyin) {
            const douyinDB = await getDouyinDB()
            await this.syncFilterConfigToDb(submitted.douyin, douyinDB, 'sec_uid')
            logger.debug('已同步抖音过滤配置到数据库')
          }
          if (submitted.bilibili) {
            const bilibiliDB = await getBilibiliDB()
            await this.syncFilterConfigToDb(submitted.bilibili, bilibiliDB, 'host_mid')
            logger.debug('已同步B站过滤配置到数据库')
          }
        }
      } catch (error) {
        this.rollbackModifyProConfig(filePath, existingContent, nextContent, filterCfg)
        this.rebuildSnapshot(true)
        throw error
      }
      return true
    } catch (error) {
      logger.error(name === 'cookies' ? '修改 Cookies 配置文件失败' : `修改配置文件时发生错误：${error}`)
      return false
    }
  }

  /**
   * 同步过滤配置到数据库
   * @param items 推送项列表
   * @param db 数据库实例
   * @param idField ID字段名称
   */
  private async syncFilterConfigToDb (items: any[], db: any, idField: string) {
    for (const item of items) {
      const id = item[idField]
      if (!id) continue

      // 更新过滤模式
      if (item.filterMode) {
        await db.updateFilterMode(id, item.filterMode)
      }

      // 更新过滤词
      if (item.Keywords && Array.isArray(item.Keywords)) {
        const existingWords = await db.getFilterWords(id)

        // 删除不再需要的过滤词
        for (const word of existingWords) {
          if (!item.Keywords.includes(word)) {
            await db.removeFilterWord(id, word)
          }
        }

        // 添加新的过滤词
        for (const word of item.Keywords) {
          if (!existingWords.includes(word)) {
            await db.addFilterWord(id, word)
          }
        }
      }

      // 更新过滤标签
      if (item.Tags && Array.isArray(item.Tags)) {
        const existingTags = await db.getFilterTags(id)

        // 删除不再需要的过滤标签
        for (const tag of existingTags) {
          if (!item.Tags.includes(tag)) {
            await db.removeFilterTag(id, tag)
          }
        }

        // 添加新的过滤标签
        for (const tag of item.Tags) {
          if (!existingTags.includes(tag)) {
            await db.addFilterTag(id, tag)
          }
        }
      }
    }
  }

  /**
   * 深度合并YAML节点（保留目标注释）
   * @param target 目标节点（保留注释的原始节点）
   * @param source 源节点（提供新值的节点）
   */
  private deepMergeYaml (target: any, source: any) {
    if (YAML.isMap(target) && YAML.isMap(source)) {
      for (const pair of source.items) {
        const key = pair.key
        const sourceVal = pair.value
        const targetVal = target.get(key)

        if (targetVal === undefined) {
          target.set(key, sourceVal)
        } else if (YAML.isMap(targetVal) && YAML.isMap(sourceVal)) {
          this.deepMergeYaml(targetVal, sourceVal)
        } else if (YAML.isSeq(targetVal) && YAML.isSeq(sourceVal)) {
          // 替换序列内容并保持源序列格式
          targetVal.items = sourceVal.items
          // 同步序列的显示格式
          targetVal.flow = sourceVal.flow
        } else {
          target.set(key, sourceVal)
        }
      }
    }
  }

  /**
   * 回滚失败事务自身尚未被后续写入覆盖的字段。
   * 后续同步写入可能已经基于本次内容更新了其他平台，不能整体恢复旧文件。
   */
  private rollbackModifyProConfig (
    filePath: string,
    existingContent: string,
    nextContent: string,
    changedConfig: unknown
  ) {
    const currentContent = fs.readFileSync(filePath, 'utf8')
    if (currentContent === nextContent) {
      fs.writeFileSync(filePath, existingContent, 'utf8')
      return
    }
    if (!changedConfig || typeof changedConfig !== 'object' || Array.isArray(changedConfig)) return

    const previousConfig = YAML.parse(existingContent) as Record<string, unknown>
    const nextConfig = YAML.parse(nextContent) as Record<string, unknown>
    const currentConfig = YAML.parse(currentContent) as Record<string, unknown>
    const currentDoc = YAML.parseDocument(currentContent)
    if (!YAML.isMap(currentDoc.contents)) return

    let restored = false
    for (const key of Object.keys(changedConfig)) {
      if (!isDeepStrictEqual(currentConfig[key], nextConfig[key])) continue

      if (Object.hasOwn(previousConfig, key)) {
        currentDoc.set(key, previousConfig[key])
      } else {
        currentDoc.delete(key)
      }
      restored = true
    }

    if (restored) {
      fs.writeFileSync(filePath, currentDoc.toString({ lineWidth: -1 }), 'utf8')
    }
  }

  private removeRetiredConfigKeys (name: keyof ConfigType, node: unknown): boolean {
    if (!YAML.isMap(node)) return false
    let removed = false
    for (const key of retiredConfigKeys[name] ?? []) {
      if (node.delete(key)) removed = true
    }
    return removed
  }

  mergeObjectsWithPriority (
    userDoc: YAML.Document.Parsed,
    defaultDoc: YAML.Document.Parsed,
    name: keyof ConfigType
  ): { result: YAML.Document.Parsed; differences: boolean } {
    let differences = false
    if (name === 'douyin' && YAML.isMap(userDoc.contents)) {
      const rawUser = userDoc.toJSON() as unknown
      if (rawUser && typeof rawUser === 'object' && !Array.isArray(rawUser)) {
        const migrated = buildMigratedDouyinSections(rawUser as Record<string, unknown>)
        for (const [sectionKey, sectionValue] of Object.entries(migrated)) {
          if (!userDoc.has(sectionKey)) {
            userDoc.set(sectionKey, userDoc.createNode(sectionValue))
            differences = true
          }
        }
      }
    }
    differences = this.removeRetiredConfigKeys(name, userDoc.contents) || differences

    /** 合并 YAML 对象，确保注释保留 */
    const mergeYamlNodes = (target: any, source: any) => {
      if (YAML.isMap(target) && YAML.isMap(source)) {
        // 遍历 source 中的每一项，合并到 target 中
        for (const pair of source.items) {
          const key = pair.key
          const value = pair.value

          // 查找现有的键
          const existing = target.get(key)

          // 如果目标中没有该键，则添加新的键值对
          if (existing === undefined) {
            differences = true
            target.set(key, value)
          } else if (YAML.isMap(value) && YAML.isMap(existing)) {
            // 如果值是一个嵌套的 Map 类型，则递归合并
            mergeYamlNodes(existing, value)
          } else if (existing !== value) {
            // 如果值不同，进行覆盖
            differences = true
            target.set(key, value)
          }
        }
      }
    }

    // 执行合并操作
    mergeYamlNodes(defaultDoc.contents, userDoc.contents)

    if (name === 'app' && YAML.isMap(defaultDoc.contents)) {
      const summaryParseNode = defaultDoc.contents.get('summaryParse', true)
      if (YAML.isMap(summaryParseNode) && summaryParseNode.has('prompt')) {
        differences = true
        summaryParseNode.delete('prompt')
      }
    }
    differences = this.removeRetiredConfigKeys(name, defaultDoc.contents) || differences

    return { differences, result: defaultDoc }
  }

  /**
   * 同步配置到数据库
   * 这个方法应该在所有模块都初始化完成后调用
   */
  syncConfigToDatabase () {
    const queuedSync = this.configSyncQueue
      .catch(() => undefined)
      .then(() => this.runConfigDatabaseSync())
    this.configSyncQueue = queuedSync
    return queuedSync
  }

  private async runConfigDatabaseSync () {
    // 动态引入，避免顶层 await 循环依赖
    const dbModule = import('../db')
    const pushCfg = this.getDefOrConfig('pushlist') as ConfigType['pushlist']
    const syncTasks: Array<{ platform: string, run: () => Promise<void> }> = [
      {
        platform: 'BilibiliDB',
        run: async () => {
          const { getBilibiliDB } = await dbModule
          const bilibiliDB = await getBilibiliDB()
          if (pushCfg.bilibili) await bilibiliDB.syncConfigSubscriptions(pushCfg.bilibili)
        }
      },
      {
        platform: 'DouyinDB',
        run: async () => {
          const { getDouyinDB } = await dbModule
          const douyinDB = await getDouyinDB()
          if (pushCfg.douyin) await douyinDB.syncConfigSubscriptions(pushCfg.douyin)
        }
      }
    ]

    const results = await Promise.allSettled(syncTasks.map(({ run }) => run()))
    const failedPlatforms = results.flatMap((result, index) =>
      result.status === 'rejected' ? [syncTasks[index].platform] : []
    )

    for (const platform of failedPlatforms) {
      logger.error(`[${platform}] 配置同步到数据库失败`)
    }
    if (failedPlatforms.length > 0) {
      throw new Error('订阅数据库同步失败')
    }

    logger.debug('[BilibiliDB] + [DouyinDB] 配置已同步到数据库')
  }
}

type Config$ = ConfigType & Pick<Cfg, 'All' | 'Modify' | 'ModifyPro' | 'syncConfigToDatabase'>

/**
 * 配置实例缓存
 */
let configInstance: Config$ | null = null

/**
 * 获取配置实例（延迟初始化）
 * @returns 配置实例
 */
const getConfigInstance = (): Config$ => {
  if (!configInstance) {
    configInstance = new Proxy(new Cfg().initCfg(), {
      get (target, prop: string) {
        if (prop in target) {
          const value = target[prop as keyof Cfg]
          return typeof value === 'function' ? value.bind(target) : value
        }
        return target.getDefOrConfig(prop as keyof ConfigType)
      }
    }) as unknown as Config$
  }
  return configInstance
}

/**
 * 配置对象代理
 */
export const Config: Config$ = new Proxy({} as Config$, {
  get (target, prop: string) {
    return getConfigInstance()[prop as keyof Config$]
  }
})
