import { components } from 'node-karin'

import { normalizePlainTitleReplyConfig } from '@/module/utils/PlainTitleReply'
import { type ConfigType } from '@/types'

export const TiebaWeb = (all: ConfigType) => {
  const plainTitleReply = normalizePlainTitleReplyConfig(all.tieba.plainTitleReply, ['video', 'image', 'text'])

  return [
    components.accordion.create('tieba', {
      label: '贴吧',
      children: [
        components.accordion.createItem('cfg:tieba', {
          title: '贴吧解析设置',
          className: 'ml-4 mr-4',
          subtitle: '常用 · 内容输出、渲染卡片、补发标题与评论',
          children: [
            components.switch.create('tieba:switch', {
              label: '解析开关',
              description: '贴吧解析开关，此开关为单独开关',
              defaultSelected: all.tieba.switch
            }),
            components.checkbox.group('sendContent', {
              label: '解析时发送的内容',
              description: '若什么都不选，可能不会返回任何解析结果',
              orientation: 'horizontal',
              defaultValue: all.tieba.sendContent,
              isDisabled: !all.tieba.switch,
              checkbox: [
                components.checkbox.create('sendContent:checkbox:info', {
                  label: '帖子信息',
                  value: 'info'
                }),
                components.checkbox.create('sendContent:checkbox:comment', {
                  label: '评论文本',
                  value: 'comment'
                }),
                components.checkbox.create('sendContent:checkbox:image', {
                  label: '帖子图片',
                  value: 'image'
                }),
                components.checkbox.create('sendContent:checkbox:video', {
                  label: '视频文件',
                  value: 'video'
                })
              ]
            }),
            components.divider.create('divider-tieba-render-card', {
              description: '渲染图卡片',
              descPosition: 20
            }),
            components.switch.create('tieba:renderCard:enable', {
              label: '启用渲染图发送',
              description: '开启后 info 走渲染图；关闭后改为文字摘要 + 单独图片',
              defaultSelected: all.tieba.renderCard.enable,
              isDisabled: !all.tieba.switch || !all.tieba.sendContent.includes('info')
            }),
            components.switch.create('tieba:renderCard:includeImages', {
              label: '原图并入渲染图合集',
              description: '仅在同时勾选信息、图片并开启渲染图时生效；关闭后仅发已内嵌图片的渲染卡，不再单独发原图；开启后将原图并入同一合集',
              defaultSelected: all.tieba.renderCard.includeImages,
              isDisabled: !all.tieba.switch || !all.tieba.sendContent.includes('info') || !all.tieba.renderCard.enable
            }),
            components.divider.create('divider-tieba-plain-title', {
              description: '补发标题与评论',
              descPosition: 20
            }),
            components.switch.create('tieba:plainTitleReply:switch', {
              label: '纯链接补发标题',
              description: '消息内容只有贴吧链接时，解析成功后额外发送「【贴吧】作者：标题」',
              defaultSelected: plainTitleReply.switch,
              isDisabled: !all.tieba.switch
            }),
            components.checkbox.group('plainTitleReply:types', {
              label: '补发标题触发类型',
              description: '选择哪些贴吧内容类型在纯链接解析成功后补发标题',
              orientation: 'horizontal',
              defaultValue: plainTitleReply.types,
              isDisabled: !all.tieba.switch || !plainTitleReply.switch,
              checkbox: [
                components.checkbox.create('plainTitleReply:types:checkbox:video', {
                  label: '视频帖',
                  value: 'video'
                }),
                components.checkbox.create('plainTitleReply:types:checkbox:image', {
                  label: '图文帖',
                  value: 'image'
                }),
                components.checkbox.create('plainTitleReply:types:checkbox:text', {
                  label: '文字帖',
                  value: 'text'
                })
              ]
            }),
            components.input.number('numcomment', {
              label: '评论解析数量',
              defaultValue: all.tieba.numcomment.toString(),
              rules: [{ min: 1, max: 30 }],
              isDisabled: !all.tieba.switch || !all.tieba.sendContent.includes('comment')
            })
          ]
        })
      ]
    })
  ]
}
