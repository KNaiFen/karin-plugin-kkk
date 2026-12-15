import { aiWorkflowKeywordsDescription, createAiWorkflowFields } from './aiWorkflow.schema'
import { $not, type SectionSchema } from './schema'

export const transcriptOriginalConfigSchema: SectionSchema = {
  key: 'transcriptOriginal',
  title: '转写原文',
  subtitle: '此处用于管理字幕/ASR 原文整理的专用设置',
  fields: [
    { type: 'divider', title: '基础触发与输出' },
    {
      key: 'switch',
      type: 'switch',
      label: '启用转写原文',
      description: '命中 `#关键词 ` 开头的消息后，先解析链接内容，再调用 OpenAI Responses 整理字幕/ASR 原文'
    },
    {
      key: 'keywords',
      type: 'input',
      inputType: 'text',
      label: '触发关键词',
      description: aiWorkflowKeywordsDescription,
      placeholder: '例如：转写原文'
    },
    {
      key: 'sendParsedContent',
      type: 'switch',
      label: '继续发送原解析内容',
      description: '生成转写原文后，是否继续按原平台配置发送解析图文/视频等内容',
      disabled: $not('switch')
    },
    ...createAiWorkflowFields('transcriptOriginal')
  ]
}
