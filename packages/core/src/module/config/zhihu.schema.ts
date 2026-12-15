/**
 * 知乎配置 Schema
 */
import type { SectionSchema } from './schema'
import { $includes, $not, $or } from './schema'

export const zhihuConfigSchema: SectionSchema = {
  key: 'zhihu',
  title: '知乎解析设置',
  subtitle: '此处为知乎相关的用户偏好设置',
  fields: [
    {
      key: 'switch',
      type: 'switch',
      label: '解析开关',
      description: '知乎解析开关，此开关为单独开关'
    },
    {
      key: 'sendContent',
      type: 'checkbox',
      label: '解析时发送的内容',
      description: '若什么都不选，可能不会返回任何解析结果',
      orientation: 'horizontal',
      disabled: $not('switch'),
      options: [
        { label: '回答信息', value: 'info' },
        { label: '内容图片', value: 'image' },
        { label: '内嵌视频', value: 'video' }
      ]
    },
    { type: 'divider', title: '渲染图卡片' },
    {
      key: 'renderCard.enable',
      type: 'switch',
      label: '启用渲染图发送',
      description: '开启后 info 走渲染图；关闭后改为文字摘要 + 单独图片',
      disabled: $or($not('switch'), $not($includes('sendContent', 'info')))
    },
    {
      key: 'renderCard.includeImages',
      type: 'switch',
      label: '原图并入渲染图合集',
      description: '仅在同时勾选信息、图片并开启渲染图时生效；关闭后仅发已内嵌图片的渲染卡，不再单独发原图；开启后将原图并入同一合集',
      disabled: $or($not('switch'), $not($includes('sendContent', 'info')), $not('renderCard.enable'))
    },
    { type: 'divider', title: '纯链接补发标题' },
    {
      key: 'plainTitleReply.switch',
      type: 'switch',
      label: '纯链接补发标题',
      description: '消息内容只有知乎链接时，解析成功后额外发送「【知乎】作者：标题」',
      disabled: $not('switch')
    },
    {
      key: 'plainTitleReply.types',
      type: 'checkbox',
      label: '补发标题触发类型',
      description: '选择哪些知乎内容类型在纯链接解析成功后补发标题',
      orientation: 'horizontal',
      disabled: $or($not('switch'), $not('plainTitleReply.switch')),
      options: [
        { label: '视频回答', value: 'video' },
        { label: '图文回答', value: 'image' },
        { label: '文字回答', value: 'text' }
      ]
    }
  ]
}
