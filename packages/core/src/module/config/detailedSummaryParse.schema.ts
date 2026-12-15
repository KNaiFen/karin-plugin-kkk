import { aiWorkflowKeywordsDescription, createAiWorkflowFields } from './aiWorkflow.schema'
import { $not, type SectionSchema } from './schema'

export const detailedSummaryParseConfigSchema: SectionSchema = {
  key: 'detailedSummaryParse',
  title: '详细解析总结',
  subtitle: '此处用于管理解析链接后调用 OpenAI Responses 生成研报的专用设置',
  fields: [
    { type: 'divider', title: '基础触发与输出' },
    {
      key: 'switch',
      type: 'switch',
      label: '启用详细解析总结',
      description: '命中 `#关键词 ` 开头的消息后，先解析链接内容，再调用 OpenAI Responses 生成研报'
    },
    {
      key: 'keywords',
      type: 'input',
      inputType: 'text',
      label: '触发关键词',
      description: aiWorkflowKeywordsDescription,
      placeholder: '例如：详细总结'
    },
    {
      key: 'sendParsedContent',
      type: 'switch',
      label: '继续发送原解析内容',
      description: '生成研报后，是否继续按原平台配置发送解析图文/视频等内容',
      disabled: $not('switch')
    },
    ...createAiWorkflowFields('detailedSummaryParse')
  ]
}
