import type { externalRenderCardConfig } from './externalRenderCard'
import type { plainTitleReplyConfigCompat } from './plainTitleReply'

export type { externalRenderCardConfig } from './externalRenderCard'

/** 微博配置 */
export interface weiboConfig {
  /** 是否开启微博解析功能 */
  switch: boolean

  /** 解析时发送的内容 */
  sendContent: ('info' | 'image' | 'video')[]

  /** 外链内容渲染图设置 */
  renderCard: externalRenderCardConfig

  /** 当消息只有链接时，解析成功后额外发送作者和标题文本 */
  plainTitleReply: plainTitleReplyConfigCompat
}
