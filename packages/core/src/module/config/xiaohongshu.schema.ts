/**
 * 小红书配置 Schema
 */
import type { SectionSchema } from './schema'
import { $includes, $ne, $not, $or } from './schema'

export const XIAOHONGSHU_SUB_COMMENT_RANGE = { min: 0, max: 50 }
export const isValidXiaohongshuSubCommentCount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) &&
  value >= XIAOHONGSHU_SUB_COMMENT_RANGE.min && value <= XIAOHONGSHU_SUB_COMMENT_RANGE.max

export const xiaohongshuConfigSchema: SectionSchema = {
  key: 'xiaohongshu',
  title: '小红书解析设置',
  subtitle: '此处为小红书相关的用户偏好设置',
  fields: [
    {
      key: 'switch',
      type: 'switch',
      label: '解析开关',
      description: '小红书解析开关，此开关为单独开关'
    },
    {
      key: 'sendContent',
      type: 'checkbox',
      label: '解析时发送的内容',
      description: '若什么都不选，可能不会返回任何解析结果',
      orientation: 'horizontal',
      disabled: $not('switch'),
      options: [
        { label: '笔记信息', value: 'info' },
        { label: '评论列表', value: 'comment' },
        { label: '笔记图片', value: 'image' },
        { label: '视频文件', value: 'video', description: '仅对视频笔记有效' }
      ]
    },
    { type: 'divider', title: '纯链接补发标题' },
    {
      key: 'plainTitleReply.switch',
      type: 'switch',
      label: '纯链接补发标题',
      description: '消息内容只有小红书链接时，解析成功后额外发送「【小红书】作者：标题」',
      disabled: $not('switch')
    },
    {
      key: 'plainTitleReply.types',
      type: 'checkbox',
      label: '补发标题触发类型',
      description: '选择哪些小红书内容类型在纯链接解析成功后补发标题',
      orientation: 'horizontal',
      disabled: $or($not('switch'), $not('plainTitleReply.switch')),
      options: [
        { label: '视频笔记', value: 'video' },
        { label: '图文笔记', value: 'image' }
      ]
    },
    { type: 'divider', title: '画质与评论' },
    {
      key: 'videoQuality',
      type: 'radio',
      label: '画质偏好',
      description: '解析视频的分辨率偏好。',
      orientation: 'horizontal',
      disabled: $or($not('switch'), $not($includes('sendContent', 'video'))),
      options: [
        { label: '自动选择', value: 'adapt', description: '根据「视频体积上限（MB）」自动选择分辨率进行下载' },
        { label: '标清 540p', value: '540p' },
        { label: '高清 720p', value: '720p' },
        { label: '高清 1080p', value: '1080p' },
        { label: '超清 2k', value: '2k' },
        { label: '超清 4k', value: '4k' }
      ]
    },
    {
      key: 'maxAutoVideoSize',
      type: 'input',
      inputType: 'number',
      label: '视频体积上限（MB）',
      description: '根据该值自动选择分辨率进行下载。仅在「画质偏好」 为 "自动选择" 时生效',
      disabled: $or($not('switch'), $not($includes('sendContent', 'video')), $ne('videoQuality', 'adapt')),
      rules: [{ min: 1, max: 20000 }]
    },
    {
      key: 'numcomment',
      type: 'input',
      inputType: 'number',
      label: '评论解析数量',
      disabled: $or($not('switch'), $not($includes('sendContent', 'comment'))),
      rules: [{ min: 1 }]
    },
    {
      key: 'subCommentCount',
      type: 'input',
      inputType: 'number',
      label: '每条评论的子评论数量',
      description: '0 仅展示原有预览，不额外请求；1–50 按需补拉。',
      disabled: $or($not('switch'), $not($includes('sendContent', 'comment'))),
      rules: [XIAOHONGSHU_SUB_COMMENT_RANGE]
    }
  ]
}
