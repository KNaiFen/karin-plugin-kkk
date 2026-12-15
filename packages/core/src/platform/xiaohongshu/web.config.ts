import { components } from 'node-karin'

import { XIAOHONGSHU_SUB_COMMENT_RANGE } from '@/module/config/xiaohongshu.schema'
import { normalizePlainTitleReplyConfig } from '@/module/utils/PlainTitleReply'
import { type ConfigType } from '@/types'

/**
 * 小红书配置组件
 * @param all 配置
 */
export const XiaohongshuWeb = (all: ConfigType) => {
  const plainTitleReply = normalizePlainTitleReplyConfig(all.xiaohongshu.plainTitleReply, ['video', 'image'])

  return [
    components.accordion.create('xiaohongshu', {
      label: '小红书',
      children: [
        components.accordion.createItem('cfg:xiaohongshu', {
          title: '小红书解析设置',
          className: 'ml-4 mr-4',
          subtitle: '常用 · 内容输出、补发标题、画质与评论',
          children: [
            components.switch.create('xiaohongshu:switch', {
              label: '解析开关',
              description: '小红书解析开关，此开关为单独开关',
              defaultSelected: all.xiaohongshu.switch
            }),
            components.checkbox.group('sendContent', {
              label: '解析时发送的内容',
              description: '若什么都不选，可能不会返回任何解析结果',
              orientation: 'horizontal',
              defaultValue: all.xiaohongshu.sendContent,
              isDisabled: !all.xiaohongshu.switch,
              checkbox: [
                components.checkbox.create('sendContent:checkbox:1', {
                  label: '笔记信息',
                  value: 'info'
                }),
                components.checkbox.create('sendContent:checkbox:2', {
                  label: '评论列表',
                  value: 'comment'
                }),
                components.checkbox.create('sendContent:checkbox:3', {
                  label: '笔记图片',
                  value: 'image'
                }),
                components.checkbox.create('sendContent:checkbox:4', {
                  label: '视频文件',
                  value: 'video',
                  description: '仅对视频笔记有效'
                })
              ]
            }),
            components.divider.create('divider-xiaohongshu-plain-title', {
              description: '纯链接补发标题',
              descPosition: 20
            }),
            components.switch.create('xiaohongshu:plainTitleReply:switch', {
              label: '纯链接补发标题',
              description: '消息内容只有小红书链接时，解析成功后额外发送「【小红书】作者：标题」',
              defaultSelected: plainTitleReply.switch,
              isDisabled: !all.xiaohongshu.switch
            }),
            components.checkbox.group('plainTitleReply:types', {
              label: '补发标题触发类型',
              description: '选择哪些小红书内容类型在纯链接解析成功后补发标题',
              orientation: 'horizontal',
              defaultValue: plainTitleReply.types,
              isDisabled: !all.xiaohongshu.switch || !plainTitleReply.switch,
              checkbox: [
                components.checkbox.create('plainTitleReply:types:checkbox:video', {
                  label: '视频笔记',
                  value: 'video'
                }),
                components.checkbox.create('plainTitleReply:types:checkbox:image', {
                  label: '图文笔记',
                  value: 'image'
                })
              ]
            }),
            components.divider.create('divider-xiaohongshu-media', {
              description: '画质与评论',
              descPosition: 20
            }),
            components.radio.group('videoQuality', {
              label: '画质偏好',
              description: '解析视频的分辨率偏好。',
              orientation: 'horizontal',
              defaultValue: all.xiaohongshu.videoQuality.toString(),
              isDisabled: !all.xiaohongshu.switch,
              radio: [
                components.radio.create('videoQuality:radio-1', {
                  label: '自动选择',
                  value: 'adapt',
                  description: '根据「视频体积上限（MB）」自动选择分辨率进行下载'
                }),
                components.radio.create('videoQuality:radio-2', {
                  label: '标清 540p',
                  value: '540p'
                }),
                components.radio.create('videoQuality:radio-3', {
                  label: '高清 720p',
                  value: '720p'
                }),
                components.radio.create('videoQuality:radio-4', {
                  label: '高清 1080p',
                  value: '1080p'
                }),
                components.radio.create('videoQuality:radio-5', {
                  label: '超清 2k',
                  value: '2k'
                }),
                components.radio.create('videoQuality:radio-6', {
                  label: '超清 4k',
                  value: '4k'
                })
              ]
            }),
            components.input.number('maxAutoVideoSize', {
              label: '视频体积上限（MB）',
              description: '根据该值自动选择分辨率进行下载。仅在「画质偏好」 为 "自动选择" 时生效',
              defaultValue: all.xiaohongshu.maxAutoVideoSize.toString(),
              isDisabled: all.xiaohongshu.videoQuality !== 'adapt' || !all.xiaohongshu.switch,
              rules: [{ min: 1, max: 20000 }]
            }),
            components.input.number('numcomment', {
              label: '评论解析数量',
              defaultValue: all.xiaohongshu.numcomment.toString(),
              rules: [{ min: 1 }],
              isDisabled: !all.xiaohongshu.sendContent.some(content => content === 'comment') || !all.xiaohongshu.switch
            }),
            components.input.number('subCommentCount', {
              label: '每条评论的子评论数量',
              description: '0 仅展示原有预览，不额外请求；1–50 按需补拉。',
              defaultValue: String(all.xiaohongshu.subCommentCount ?? 0),
              rules: [{ ...XIAOHONGSHU_SUB_COMMENT_RANGE, regex: '^(?:[0-9]|[1-4][0-9]|50)$', error: '请输入 0 到 50 的整数' }],
              isDisabled: !all.xiaohongshu.sendContent.includes('comment') || !all.xiaohongshu.switch
            })
          ]
        })
      ]
    })
  ]
}
