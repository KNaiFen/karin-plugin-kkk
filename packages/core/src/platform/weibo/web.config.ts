import { components } from 'node-karin'

import { normalizePlainTitleReplyConfig } from '@/module/utils/PlainTitleReply'
import { type ConfigType } from '@/types'

export const WeiboWeb = (all: ConfigType) => {
  const plainTitleReply = normalizePlainTitleReplyConfig(all.weibo.plainTitleReply, ['video', 'image', 'text'])

  return [
    components.accordion.create('weibo', {
      label: '微博',
      children: [
        components.accordion.createItem('cfg:weibo', {
          title: '微博解析设置',
          className: 'ml-4 mr-4',
          subtitle: '常用 · 内容输出、渲染卡片与纯链接补发标题',
          children: [
            components.switch.create('weibo:switch', {
              label: '解析开关',
              description: '微博解析开关，此开关为单独开关',
              defaultSelected: all.weibo.switch
            }),
            components.checkbox.group('sendContent', {
              label: '解析时发送的内容',
              description: '若什么都不选，可能不会返回任何解析结果',
              orientation: 'horizontal',
              defaultValue: all.weibo.sendContent,
              isDisabled: !all.weibo.switch,
              checkbox: [
                components.checkbox.create('sendContent:checkbox:info', {
                  label: '微博信息',
                  value: 'info'
                }),
                components.checkbox.create('sendContent:checkbox:image', {
                  label: '内容图片',
                  value: 'image'
                }),
                components.checkbox.create('sendContent:checkbox:video', {
                  label: '视频文件',
                  value: 'video'
                })
              ]
            }),
            components.divider.create('divider-weibo-render-card', {
              description: '渲染图卡片',
              descPosition: 20
            }),
            components.switch.create('weibo:renderCard:enable', {
              label: '启用渲染图发送',
              description: '开启后 info 走渲染图；关闭后改为文字摘要 + 单独图片',
              defaultSelected: all.weibo.renderCard.enable,
              isDisabled: !all.weibo.switch || !all.weibo.sendContent.includes('info')
            }),
            components.switch.create('weibo:renderCard:includeImages', {
              label: '原图并入渲染图合集',
              description: '仅在同时勾选信息、图片并开启渲染图时生效；关闭后仅发已内嵌图片的渲染卡，不再单独发原图；开启后将原图并入同一合集',
              defaultSelected: all.weibo.renderCard.includeImages,
              isDisabled: !all.weibo.switch || !all.weibo.sendContent.includes('info') || !all.weibo.renderCard.enable
            }),
            components.divider.create('divider-weibo-plain-title', {
              description: '纯链接补发标题',
              descPosition: 20
            }),
            components.switch.create('weibo:plainTitleReply:switch', {
              label: '纯链接补发标题',
              description: '消息内容只有微博链接时，解析成功后额外发送「【微博】作者：标题」',
              defaultSelected: plainTitleReply.switch,
              isDisabled: !all.weibo.switch
            }),
            components.checkbox.group('plainTitleReply:types', {
              label: '补发标题触发类型',
              description: '选择哪些微博内容类型在纯链接解析成功后补发标题',
              orientation: 'horizontal',
              defaultValue: plainTitleReply.types,
              isDisabled: !all.weibo.switch || !plainTitleReply.switch,
              checkbox: [
                components.checkbox.create('plainTitleReply:types:checkbox:video', {
                  label: '视频微博',
                  value: 'video'
                }),
                components.checkbox.create('plainTitleReply:types:checkbox:image', {
                  label: '图文微博',
                  value: 'image'
                }),
                components.checkbox.create('plainTitleReply:types:checkbox:text', {
                  label: '文字微博',
                  value: 'text'
                })
              ]
            })
          ]
        })
      ]
    })
  ]
}
