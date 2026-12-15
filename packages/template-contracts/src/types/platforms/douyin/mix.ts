import type { BaseComponentProps } from '../../index'

/** 抖音合集 / 短剧里的单集条目 */
export interface DouyinMixEpisode {
  /** 展示与选集使用的集号 */
  episode: number
  /** 作品 ID */
  aweme_id: string
  /** 本集标题（已去除话题标签） */
  title: string
  /** 时长（毫秒） */
  duration: number
  /** 方形封面（普通合集每集不同） */
  cover?: string
  /** 竖版原始帧封面（短剧每集不同） */
  originCover?: string
}

/** 抖音合集 / 短剧选集海报数据 */
export interface DouyinMixData {
  /** 合集类型：短剧按集号竖版网格选集；普通合集按标题卡片列表选集 */
  kind: 'playlet' | 'collection'
  /** 合集名称 */
  mix_name: string
  /** 合集封面 URL（允许为空，模板将渲染占位封面） */
  image_url: string
  /** 剧情简介（短剧取首集文案，普通合集为空） */
  desc: string
  /** 合集总集数（普通合集等于已更新集数） */
  total_episode: number
  /** 已更新到第几集 */
  updated_to_episode: number
  /** 当前已加载集数是否仅部分加载或触发上限截断 */
  isTruncated?: boolean
  /** 作者信息 */
  author: {
    nickname: string
    avatar: string
    short_id: string
    follower_count: number
    verified: boolean
  }
  /** 已拉取剧集的数据汇总 */
  statistics: {
    play_count: number
    digg_count: number
    collect_count: number
  }
  /** 已拉取到的剧集（按展示顺序传入，最新在前） */
  episodes: DouyinMixEpisode[]
  /** 等待用户选集的秒数 */
  timeoutSeconds: number
  /** 海报当前页码（从 1 开始，默认 1） */
  posterPage?: number
  /** 海报每页展示的集数（默认 15） */
  posterPageSize?: number
}

/** 抖音合集 / 短剧选集组件属性 */
export type DouyinMixProps = BaseComponentProps<DouyinMixData>
