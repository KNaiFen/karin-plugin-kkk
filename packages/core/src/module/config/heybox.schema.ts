/**
 * 小黑盒配置 Schema
 */
import type { SectionSchema } from './schema'
import { $includes, $not, $or } from './schema'

export const heyboxConfigSchema: SectionSchema = {
  key: 'heybox',
  title: '小黑盒解析设置',
  subtitle: '此处为小黑盒相关的用户偏好设置',
  fields: [
    {
      key: 'switch',
      type: 'switch',
      label: '解析开关',
      description: '小黑盒解析开关，此开关为单独开关'
    },
    {
      key: 'sendContent',
      type: 'checkbox',
      label: '解析时发送的内容',
      description: '若什么都不选，可能不会返回任何解析结果',
      orientation: 'horizontal',
      disabled: $not('switch'),
      options: [
        { label: '帖子信息', value: 'info' },
        { label: '评论文本', value: 'comment' },
        { label: '帖子图片', value: 'image' },
        { label: '视频文件', value: 'video' }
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
    { type: 'divider', title: '补发标题与评论' },
    {
      key: 'plainTitleReply.switch',
      type: 'switch',
      label: '纯链接补发标题',
      description: '消息内容只有小黑盒链接时，解析成功后额外发送「【小黑盒】作者：标题」',
      disabled: $not('switch')
    },
    {
      key: 'plainTitleReply.types',
      type: 'checkbox',
      label: '补发标题触发类型',
      description: '选择哪些小黑盒内容类型在纯链接解析成功后补发标题',
      orientation: 'horizontal',
      disabled: $or($not('switch'), $not('plainTitleReply.switch')),
      options: [
        { label: '视频帖', value: 'video' },
        { label: '图文帖', value: 'image' },
        { label: '文字帖', value: 'text' }
      ]
    },
    {
      key: 'numcomment',
      type: 'input',
      inputType: 'number',
      label: '评论解析数量',
      disabled: $not('switch'),
      rules: [{ min: 1, max: 30 }]
    }
  ]
}
