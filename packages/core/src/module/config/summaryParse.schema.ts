import { aiWorkflowKeywordsDescription, createAiWorkflowFields } from './aiWorkflow.schema'
import { $not, type SectionSchema } from './schema'

export const summaryParseConfigSchema: SectionSchema = {
  key: 'summaryParse',
  title: '解析总结',
  subtitle: '此处用于管理解析链接后调用 OpenAI Responses 生成总结的专用设置',
  fields: [
    { type: 'divider', title: '基础触发与输出' },
    {
      key: 'switch',
      type: 'switch',
      label: '启用解析总结',
      description: '命中 `#关键词 ` 开头的消息后，先解析链接内容，再调用 OpenAI Responses 生成总结'
    },
    {
      key: 'keywords',
      type: 'input',
      inputType: 'text',
      label: '触发关键词',
      description: aiWorkflowKeywordsDescription,
      placeholder: '例如：总结'
    },
    {
      key: 'sendParsedContent',
      type: 'switch',
      label: '继续发送原解析内容',
      description: '生成总结后，是否继续按原平台配置发送解析图文/视频等内容',
      disabled: $not('switch')
    },
    ...createAiWorkflowFields('summaryParse')
  ]
}
