/**
 * 配置 Schema 统一导出
 */
export { appConfigSchema } from './app.schema'
export { bilibiliConfigSchema } from './bilibili.schema'
export { cookiesConfigSchema } from './cookies.schema'
export { detailedSummaryParseConfigSchema } from './detailedSummaryParse.schema'
export { douyinConfigSchema } from './douyin.schema'
export { githubConfigSchema } from './github.schema'
export { heyboxConfigSchema } from './heybox.schema'
export { kuaishouConfigSchema } from './kuaishou.schema'
export { requestConfigSchema } from './request.schema'
export * from './schema'
export { summaryParseConfigSchema } from './summaryParse.schema'
export { tiebaConfigSchema } from './tieba.schema'
export { tiktokConfigSchema } from './tiktok.schema'
export { transcriptOriginalConfigSchema } from './transcriptOriginal.schema'
export { uploadConfigSchema } from './upload.schema'
export { wechatConfigSchema } from './wechat.schema'
export { weiboConfigSchema } from './weibo.schema'
export { xConfigSchema } from './x.schema'
export { xiaohongshuConfigSchema } from './xiaohongshu.schema'
export { zhihuConfigSchema } from './zhihu.schema'

import { appConfigSchema } from './app.schema'
import { bilibiliConfigSchema } from './bilibili.schema'
import { cookiesConfigSchema } from './cookies.schema'
import { detailedSummaryParseConfigSchema } from './detailedSummaryParse.schema'
import { douyinConfigSchema } from './douyin.schema'
import { githubConfigSchema } from './github.schema'
import { heyboxConfigSchema } from './heybox.schema'
import { kuaishouConfigSchema } from './kuaishou.schema'
import { requestConfigSchema } from './request.schema'
import type { ConfigSchema, ModuleSchema, SectionSchema } from './schema'
import { summaryParseConfigSchema } from './summaryParse.schema'
import { tiebaConfigSchema } from './tieba.schema'
import { tiktokConfigSchema } from './tiktok.schema'
import { transcriptOriginalConfigSchema } from './transcriptOriginal.schema'
import { uploadConfigSchema } from './upload.schema'
import { wechatConfigSchema } from './wechat.schema'
import { weiboConfigSchema } from './weibo.schema'
import { xConfigSchema } from './x.schema'
import { xiaohongshuConfigSchema } from './xiaohongshu.schema'
import { zhihuConfigSchema } from './zhihu.schema'

/** 所有配置区块 Schema */
export const allSectionSchemas: Record<string, SectionSchema> = {
  cookies: cookiesConfigSchema,
  summaryParse: summaryParseConfigSchema,
  detailedSummaryParse: detailedSummaryParseConfigSchema,
  transcriptOriginal: transcriptOriginalConfigSchema,
  app: appConfigSchema,
  douyin: douyinConfigSchema,
  bilibili: bilibiliConfigSchema,
  kuaishou: kuaishouConfigSchema,
  xiaohongshu: xiaohongshuConfigSchema,
  heybox: heyboxConfigSchema,
  github: githubConfigSchema,
  x: xConfigSchema,
  zhihu: zhihuConfigSchema,
  tieba: tiebaConfigSchema,
  wechat: wechatConfigSchema,
  weibo: weiboConfigSchema,
  tiktok: tiktokConfigSchema,
  upload: uploadConfigSchema,
  request: requestConfigSchema
}

/** 获取完整配置 Schema（用于 API 返回） */
export function getConfigSchema(): ConfigSchema {
  const modules: ModuleSchema[] = [
    {
      key: 'app',
      label: '插件全局设置',
      sections: [appConfigSchema]
    },
    {
      key: 'cookies',
      label: '平台 Cookies',
      sections: [cookiesConfigSchema]
    },
    {
      key: 'douyin',
      label: '抖音',
      sections: [douyinConfigSchema]
    },
    {
      key: 'bilibili',
      label: 'B站',
      sections: [bilibiliConfigSchema]
    },
    {
      key: 'xiaohongshu',
      label: '小红书',
      sections: [xiaohongshuConfigSchema]
    },
    {
      key: 'kuaishou',
      label: '快手',
      sections: [kuaishouConfigSchema]
    },
    {
      key: 'tiktok',
      label: 'TikTok',
      sections: [tiktokConfigSchema]
    },
    {
      key: 'weibo',
      label: '微博',
      sections: [weiboConfigSchema]
    },
    {
      key: 'wechat',
      label: '微信公众号',
      sections: [wechatConfigSchema]
    },
    {
      key: 'zhihu',
      label: '知乎',
      sections: [zhihuConfigSchema]
    },
    {
      key: 'tieba',
      label: '贴吧',
      sections: [tiebaConfigSchema]
    },
    {
      key: 'heybox',
      label: '小黑盒',
      sections: [heyboxConfigSchema]
    },
    {
      key: 'x',
      label: 'X / Twitter',
      sections: [xConfigSchema]
    },
    {
      key: 'github',
      label: 'GitHub',
      sections: [githubConfigSchema]
    },
    {
      key: 'summaryParse',
      label: '解析总结',
      sections: [summaryParseConfigSchema]
    },
    {
      key: 'detailedSummaryParse',
      label: '详细解析总结',
      sections: [detailedSummaryParseConfigSchema]
    },
    {
      key: 'transcriptOriginal',
      label: '转写原文',
      sections: [transcriptOriginalConfigSchema]
    },
    {
      key: 'upload',
      label: '媒体上传与下载',
      sections: [uploadConfigSchema]
    },
    {
      key: 'request',
      label: '网络请求与全局代理',
      sections: [requestConfigSchema]
    }
  ]

  return { modules }
}

/** 获取指定模块的 Schema */
export function getModuleSchema(moduleKey: string): SectionSchema | undefined {
  return allSectionSchemas[moduleKey]
}
