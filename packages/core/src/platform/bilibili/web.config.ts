import { components } from 'node-karin'

import { normalizePlainTitleReplyConfig } from '@/module/utils/PlainTitleReply'
import { type ConfigType } from '@/types'

/**
 * B站配置组件
 * @param all 配置
 */
export const BilibiliWeb = (all: ConfigType) => {
  const plainTitleReply = normalizePlainTitleReplyConfig(all.bilibili.plainTitleReply, ['video', 'image', 'article', 'live', 'text'])

  return [
    components.accordion.create('bilibili', {
      label: 'B站',
      selectionMode: 'multiple',
      showDivider: true,
      children: [
        components.accordion.createItem('cfg:bilibili:basic', {
          title: '基础解析与内容输出',
          className: 'ml-4 mr-4',
          subtitle: '常用 · 解析开关、返回内容、信息展示与纯链接补发标题',
          children: [
            components.switch.create('bilibili:switch', {
              label: '解析开关',
              description: 'B站解析开关，此开关为单独开关',
              defaultSelected: all.bilibili.switch
            }),
            components.checkbox.group('sendContent', {
              label: '解析时发送的内容',
              description: '若什么都不选，可能不会返回任何解析结果',
              orientation: 'horizontal',
              defaultValue: all.bilibili.sendContent,
              isDisabled: !all.bilibili.switch,
              checkbox: [
                components.checkbox.create('sendContent:checkbox:1', {
                  label: '视频信息',
                  value: 'info',
                  description: '对视频稿件和直播间信息有效（番剧仅选视频文件时仍会发送选集卡）'
                }),
                components.checkbox.create('sendContent:checkbox:2', {
                  label: '评论列表',
                  value: 'comment'
                }),
                components.checkbox.create('sendContent:checkbox:3', {
                  label: '视频文件',
                  value: 'video',
                  description: '对视频稿件和直播片段有效'
                })
              ]
            }),
            components.switch.create('bilibili:sendDynamicInfoCard', {
              label: '发送动态信息卡片',
              description: '解析 B站 动态/专栏链接时，是否渲染并发送动态信息卡片（关闭后仍保留原图、纯链接补发标题与评论等其他输出，不影响定时推送）',
              defaultSelected: all.bilibili.sendDynamicInfoCard ?? true,
              isDisabled: !all.bilibili.switch
            }),
            components.divider.create('divider-bilibili-info', {
              description: '信息展示与图文布局',
              descPosition: 20
            }),
            components.radio.group('videoInfoMode', {
              label: '视频信息返回形式',
              defaultValue: all.bilibili.videoInfoMode,
              isDisabled: !all.bilibili.switch,
              radio: [
                components.radio.create('videoInfoMode:radio-2', {
                  label: '图片模式',
                  value: 'image'
                }),
                components.radio.create('videoInfoMode:radio-1', {
                  label: '文本模式',
                  value: 'text'
                })
              ]
            }),
            components.checkbox.group('displayContent', {
              label: '视频信息前返回的内容',
              description: '若什么都不选，则不会返回任何视频相关信息',
              orientation: 'horizontal',
              defaultValue: all.bilibili.displayContent,
              isDisabled: !all.bilibili.switch || (all.bilibili.switch && all.bilibili.videoInfoMode === 'image'),
              checkbox: [
                components.checkbox.create('displayContent:checkbox:1', {
                  label: '封面',
                  value: 'cover'
                }),
                components.checkbox.create('displayContent:checkbox:2', {
                  label: '标题',
                  value: 'title'
                }),
                components.checkbox.create('displayContent:checkbox:3', {
                  label: '作者',
                  value: 'author'
                }),
                components.checkbox.create('displayContent:checkbox:4', {
                  label: '视频统计信息',
                  value: 'stats'
                }),
                components.checkbox.create('displayContent:checkbox:5', {
                  label: '简介',
                  value: 'desc'
                })
              ]
            }),
            components.radio.group('imageLayout', {
              label: '解析图文动态时，遇到多张图片时的页面布局方式（动态推送图片也生效）',
              description: '自动布局：少于4张时逐张上下排列；4~8张时瀑布流；9张及以上九宫格',
              orientation: 'horizontal',
              defaultValue: all.bilibili.imageLayout,
              radio: [
                components.radio.create('imageLayout:radio-4', {
                  label: '自动布局',
                  value: 'auto'
                }),
                components.radio.create('imageLayout:radio-1', {
                  label: '逐张上下排列',
                  value: 'vertical'
                }),
                components.radio.create('imageLayout:radio-2', {
                  label: '瀑布流排列',
                  value: 'waterfall'
                }),
                components.radio.create('imageLayout:radio-3', {
                  label: '九宫格排列',
                  value: 'grid'
                })
              ]
            }),
            components.divider.create('divider-bilibili-plain-title', {
              description: '纯链接补发标题',
              descPosition: 20
            }),
            components.switch.create('bilibili:plainTitleReply:switch', {
              label: '纯链接补发标题',
              description: '消息内容只有 B站 链接、BV号或 AV号时，解析成功后额外发送「【B站】作者：标题」',
              defaultSelected: plainTitleReply.switch,
              isDisabled: !all.bilibili.switch
            }),
            components.checkbox.group('plainTitleReply:types', {
              label: '补发标题触发类型',
              description: '选择哪些 B站 内容类型在纯链接解析成功后补发标题',
              orientation: 'horizontal',
              defaultValue: plainTitleReply.types,
              isDisabled: !all.bilibili.switch || !plainTitleReply.switch,
              checkbox: [
                components.checkbox.create('plainTitleReply:types:checkbox:video', {
                  label: '视频',
                  value: 'video'
                }),
                components.checkbox.create('plainTitleReply:types:checkbox:image', {
                  label: '图文动态',
                  value: 'image'
                }),
                components.checkbox.create('plainTitleReply:types:checkbox:article', {
                  label: '专栏',
                  value: 'article'
                }),
                components.checkbox.create('plainTitleReply:types:checkbox:live', {
                  label: '直播',
                  value: 'live'
                }),
                components.checkbox.create('plainTitleReply:types:checkbox:text', {
                  label: '纯文动态',
                  value: 'text'
                })
              ]
            })
          ]
        }),
        components.accordion.createItem('cfg:bilibili:media', {
          title: '画质、直播与评论',
          className: 'ml-4 mr-4',
          subtitle: '按需 · 视频分辨率、直播录制与评论详情',
          children: [
            components.divider.create('divider-bilibili-quality', {
              description: '视频画质',
              descPosition: 20
            }),
            components.radio.group('videoQuality', {
              label: '画质偏好',
              description: '解析视频的分辨率偏好。',
              orientation: 'horizontal',
              defaultValue: all.bilibili.videoQuality.toString(),
              isDisabled: !all.bilibili.switch,
              radio: [
                components.radio.create('videoQuality:parse:radio-1', {
                  label: '自动选择',
                  value: '0'
                }),
                components.radio.create('videoQuality:parse:radio-2', {
                  label: '240P 极速',
                  value: '6'
                }),
                components.radio.create('videoQuality:parse:radio-3', {
                  label: '360P 流畅',
                  value: '16'
                }),
                components.radio.create('videoQuality:parse:radio-4', {
                  label: '480P 清晰',
                  value: '32',
                  description: '需登录（配置ck）'
                }),
                components.radio.create('videoQuality:parse:radio-5', {
                  label: '720P 高清',
                  value: '64',
                  description: '需登录（配置ck）'
                }),
                components.radio.create('videoQuality:parse:radio-6', {
                  label: '720P60 高帧率',
                  value: '74',
                  description: '需登录（配置ck）'
                }),
                components.radio.create('videoQuality:parse:radio-7', {
                  label: '1080P 高清',
                  value: '80',
                  description: '需登录（配置ck）'
                }),
                components.radio.create('videoQuality:parse:radio-8', {
                  label: '1080P+ 高码率',
                  value: '112',
                  description: '需大会员&视频支持'
                }),
                components.radio.create('videoQuality:parse:radio-9', {
                  label: '1080P60 高帧率',
                  value: '116',
                  description: '需大会员&视频支持'
                }),
                components.radio.create('videoQuality:parse:radio-10', {
                  label: '4K 超清',
                  value: '120',
                  description: '需大会员&视频支持'
                }),
                components.radio.create('videoQuality:parse:radio-11', {
                  label: '8K 超高清',
                  value: '127',
                  description: '需大会员&视频支持'
                })
              ]
            }),
            components.input.number('maxAutoVideoSize', {
              label: '视频体积上限（MB）',
              description: '根据该值自动选择分辨率进行下载。仅在「画质偏好」 为 "自动选择" 时生效',
              defaultValue: all.bilibili.maxAutoVideoSize.toString(),
              isDisabled: all.bilibili.videoQuality !== 0 || !all.bilibili.switch,
              rules: [{ min: 1, max: 20000 }]
            }),
            components.divider.create('divider-bilibili-live-record', {
              description: '直播录制',
              descPosition: 20
            }),
            components.radio.group('liveQuality', {
              label: '直播清晰度',
              description: '解析 B站直播链接时请求的直播流清晰度，实际会按接口可用清晰度回退',
              orientation: 'horizontal',
              defaultValue: all.bilibili.liveQuality.toString(),
              isDisabled: !all.bilibili.switch || !all.bilibili.sendContent.includes('video'),
              radio: [
                components.radio.create('liveQuality:radio-1', {
                  label: '流畅',
                  value: '80'
                }),
                components.radio.create('liveQuality:radio-2', {
                  label: '高清',
                  value: '150'
                }),
                components.radio.create('liveQuality:radio-3', {
                  label: '超清',
                  value: '250'
                }),
                components.radio.create('liveQuality:radio-4', {
                  label: '蓝光',
                  value: '400'
                }),
                components.radio.create('liveQuality:radio-5', {
                  label: '原画',
                  value: '10000'
                })
              ]
            }),
            components.input.number('liveRecordSeconds', {
              label: '直播录制时长',
              description: '解析 B站直播链接时录制直播流片段的时长，单位：秒，仅在发送内容包含「视频文件」时生效',
              defaultValue: all.bilibili.liveRecordSeconds.toString(),
              isDisabled: !all.bilibili.switch || !all.bilibili.sendContent.includes('video'),
              rules: [{ min: 1, max: 120 }]
            }),
            components.divider.create('divider-bilibili-comment', {
              description: '评论详情',
              descPosition: 20
            }),
            components.input.number('numcomment', {
              label: '评论解析数量',
              defaultValue: all.bilibili.numcomment.toString(),
              rules: [{ min: 1 }],
              isDisabled: !all.bilibili.sendContent.some(content => content === 'comment') || !all.bilibili.switch
            }),
            components.switch.create('bilibili:realCommentCount', {
              label: '显示真实评论数量',
              description: '评论图是否显示真实评论数量，关闭则显示解析到的评论数量',
              defaultSelected: all.bilibili.realCommentCount,
              isDisabled: !all.bilibili.sendContent.some(content => content === 'comment') || !all.bilibili.switch
            }),
            components.switch.create('bilibili:commentImageCollection', {
              label: '是否收集评论区的图片',
              description: '开启后将收集评论区的图片，以合并转发的形式返回',
              defaultSelected: all.bilibili.commentImageCollection,
              isDisabled: !all.bilibili.sendContent.includes('comment') || !all.bilibili.switch
            })
          ]
        }),
        components.accordion.createItem('cfg:bilibili:advanced', {
          title: '弹幕烧录与扫码权限',
          className: 'ml-4 mr-4',
          subtitle: '进阶 · 弹幕硬编码参数（重编码耗时较高）及扫码登录权限',
          children: [
            components.divider.create('divider-bilibili-danmaku', {
              description: '弹幕烧录',
              descPosition: 20
            }),
            components.switch.create('bilibili:burnDanmaku', {
              label: '弹幕烧录',
              description: '将弹幕硬编码到视频画面中。开启后视频需要重新编码，耗时较长，高分辨率视频会占用较多资源',
              defaultSelected: all.bilibili.burnDanmaku,
              isDisabled: !all.bilibili.switch
            }),
            components.radio.group('danmakuArea', {
              label: '弹幕区域',
              description: '限制弹幕的显示范围，避免遮挡视频主体内容',
              orientation: 'horizontal',
              defaultValue: all.bilibili.danmakuArea.toString(),
              isDisabled: !all.bilibili.switch || !all.bilibili.burnDanmaku,
              radio: [
                components.radio.create('danmakuArea:radio-1', {
                  label: '1/4 屏',
                  value: '0.25',
                  description: '仅顶部区域'
                }),
                components.radio.create('danmakuArea:radio-2', {
                  label: '半屏',
                  value: '0.5',
                  description: '上半部分（推荐）'
                }),
                components.radio.create('danmakuArea:radio-3', {
                  label: '3/4 屏',
                  value: '0.75',
                  description: '大部分区域'
                }),
                components.radio.create('danmakuArea:radio-4', {
                  label: '全屏',
                  value: '1',
                  description: '铺满整个画面'
                })
              ]
            }),
            components.radio.group('danmakuFontSize', {
              label: '弹幕字号',
              description: '弹幕文字大小',
              orientation: 'horizontal',
              defaultValue: all.bilibili.danmakuFontSize,
              isDisabled: !all.bilibili.switch || !all.bilibili.burnDanmaku,
              radio: [
                components.radio.create('danmakuFontSize:radio-1', {
                  label: '小',
                  value: 'small'
                }),
                components.radio.create('danmakuFontSize:radio-2', {
                  label: '中',
                  value: 'medium'
                }),
                components.radio.create('danmakuFontSize:radio-3', {
                  label: '大',
                  value: 'large'
                })
              ]
            }),
            components.input.number('danmakuOpacity', {
              label: '弹幕透明度',
              description: '0为完全透明，100为完全不透明，推荐70',
              defaultValue: all.bilibili.danmakuOpacity.toString(),
              isDisabled: !all.bilibili.switch || !all.bilibili.burnDanmaku,
              rules: [{ min: 0, max: 100 }]
            }),
            components.radio.group('verticalMode', {
              label: '竖屏适配',
              description: '模拟手机端竖屏观看体验，视频居中显示，上下黑边区域用于展示弹幕',
              orientation: 'horizontal',
              defaultValue: all.bilibili.verticalMode,
              isDisabled: !all.bilibili.switch || !all.bilibili.burnDanmaku,
              radio: [
                components.radio.create('verticalMode:radio-1', {
                  label: '关闭',
                  value: 'off',
                  description: '保持原始比例，不做转换'
                }),
                components.radio.create('verticalMode:radio-2', {
                  label: '智能',
                  value: 'standard',
                  description: '仅对 16:9、21:9 等常见宽屏比例生效'
                }),
                components.radio.create('verticalMode:radio-3', {
                  label: '强制 9:16',
                  value: 'force',
                  description: '所有视频统一转为 9:16 竖屏，弹幕大小一致'
                })
              ]
            }),
            components.radio.group('videoCodec', {
              label: '视频编码格式',
              description: '弹幕烧录时使用的视频编码格式，会自动检测硬件加速',
              orientation: 'horizontal',
              defaultValue: all.bilibili.videoCodec,
              isDisabled: !all.bilibili.switch || !all.bilibili.burnDanmaku,
              radio: [
                components.radio.create('videoCodec:radio-1', {
                  label: 'H.264',
                  value: 'h264',
                  description: '兼容性最好，支持几乎所有设备'
                }),
                components.radio.create('videoCodec:radio-2', {
                  label: 'H.265',
                  value: 'h265',
                  description: '压缩率更高，近几年设备支持良好（推荐）'
                }),
                components.radio.create('videoCodec:radio-3', {
                  label: 'AV1',
                  value: 'av1',
                  description: '最新编码格式，压缩率最高，但编码较慢'
                })
              ]
            }),
            components.divider.create('divider-bilibili-permission', {
              description: '登录权限',
              descPosition: 20
            }),
            components.radio.group('loginPerm', {
              label: '谁可以触发扫码登录',
              description: '修改后需重启',
              orientation: 'horizontal',
              defaultValue: all.bilibili.loginPerm,
              radio: [
                components.radio.create('permission:radio-1', {
                  label: '所有人',
                  value: 'all'
                }),
                components.radio.create('permission:radio-2', {
                  label: '管理员',
                  value: 'admin'
                }),
                components.radio.create('permission:radio-3', {
                  label: '主人',
                  value: 'master'
                }),
                components.radio.create('permission:radio-4', {
                  label: '群主',
                  value: 'group.owner'
                }),
                components.radio.create('permission:radio-5', {
                  label: '群管理员',
                  value: 'group.admin'
                })
              ]
            })
          ]
        }),
        components.accordion.createItem('cfg:bilibili:push', {
          title: '定时推送设置',
          className: 'ml-4 mr-4',
          subtitle: '订阅推送 · UP 主动态推送开关、定时任务、风控冷却与推送画质',
          children: [
            components.switch.create('bilibili:push:switch', {
              label: '推送开关',
              description: '推送开关，修改后需重启；使用「#设置B站推送 + UID」配置推送列表',
              defaultSelected: all.bilibili.push.switch,
              color: 'warning'
            }),
            components.radio.group('push:permission', {
              label: '谁可以设置推送',
              description: '修改后需重启',
              orientation: 'horizontal',
              defaultValue: all.bilibili.push.permission,
              color: 'warning',
              isDisabled: !all.bilibili.push.switch,
              radio: [
                components.radio.create('push:permission:radio-1', {
                  label: '所有人',
                  value: 'all'
                }),
                components.radio.create('push:permission:radio-2', {
                  label: '管理员',
                  value: 'admin'
                }),
                components.radio.create('push:permission:radio-3', {
                  label: '主人',
                  value: 'master'
                }),
                components.radio.create('push:permission:radio-4', {
                  label: '群主',
                  value: 'group.owner'
                }),
                components.radio.create('push:permission:radio-5', {
                  label: '群管理员',
                  value: 'group.admin'
                })
              ]
            }),
            components.input.string('push:cron', {
              label: '定时任务表达式',
              description: '定时推送的时间，格式为 cron 表达式（默认每十分钟执行一次）；修改后需重启',
              defaultValue: all.bilibili.push.cron,
              color: 'warning',
              isDisabled: !all.bilibili.push.switch
            }),
            components.input.number('push:jitterSeconds', {
              label: '随机延迟上限（秒）',
              description: 'cron触发后在 0 到该秒数之间随机等待再推送，0 为关闭；设置过大可能导致下一轮任务被跳过',
              defaultValue: String(all.bilibili.push.jitterSeconds ?? 0),
              color: 'warning',
              isDisabled: !all.bilibili.push.switch,
              rules: [{ min: 0, max: 3600 }]
            }),
            components.divider.create('divider-bilibili-risk-cooldown', {
              description: '风控保护',
              descPosition: 20
            }),
            components.switch.create('bilibili:push:riskCooldownEnabled', {
              label: '风控冷却',
              description: '命中B站风控后，自动暂停B站推送与强制推送，避免持续触发风控',
              defaultSelected: all.bilibili.push.riskCooldownEnabled ?? true,
              color: 'warning',
              isDisabled: !all.bilibili.push.switch
            }),
            components.input.number('push:riskCooldownMs', {
              label: '风控冷却时长（毫秒）',
              description: '命中 B站 风控后，本轮起暂停多久再恢复推送',
              defaultValue: String(all.bilibili.push.riskCooldownMs ?? 3600000),
              color: 'warning',
              isDisabled: !all.bilibili.push.switch || !(all.bilibili.push.riskCooldownEnabled ?? true),
              rules: [{ min: 1000, max: 86400000 }]
            }),
            components.divider.create('divider-bilibili-push-content', {
              description: '推送内容与画质',
              descPosition: 20
            }),
            components.switch.create('bilibili:push:parsedynamic', {
              label: '作品解析',
              description: '触发推送时是否一同解析该作品，独立于普通聊天的「解析时发送的内容」设置',
              defaultSelected: all.bilibili.push.parsedynamic,
              color: 'warning',
              isDisabled: !all.bilibili.push.switch
            }),
            components.radio.group('push:pushVideoQuality', {
              label: '解析视频动态时的画质偏好',
              description: '「作品解析」开启时生效，仅对视频动态有效',
              orientation: 'horizontal',
              isDisabled: !all.bilibili.push.parsedynamic || !all.bilibili.push.switch,
              defaultValue: all.bilibili.push.pushVideoQuality.toString(),
              color: 'warning',
              radio: [
                components.radio.create('push:pushVideoQuality:radio-1', {
                  label: '自动选择',
                  value: '0'
                }),
                components.radio.create('push:pushVideoQuality:radio-2', {
                  label: '240P 极速',
                  value: '6'
                }),
                components.radio.create('push:pushVideoQuality:radio-3', {
                  label: '360P 流畅',
                  value: '16'
                }),
                components.radio.create('push:pushVideoQuality:radio-4', {
                  label: '480P 清晰',
                  value: '32',
                  description: '需登录（配置ck）'
                }),
                components.radio.create('push:pushVideoQuality:radio-5', {
                  label: '720P 高清',
                  value: '64',
                  description: '需登录（配置ck）'
                }),
                components.radio.create('push:pushVideoQuality:radio-6', {
                  label: '720P60 高帧率',
                  value: '74',
                  description: '需登录（配置ck）'
                }),
                components.radio.create('push:pushVideoQuality:radio-7', {
                  label: '1080P 高清',
                  value: '80',
                  description: '需登录（配置ck）'
                }),
                components.radio.create('push:pushVideoQuality:radio-8', {
                  label: '1080P+ 高码率',
                  value: '112',
                  description: '需大会员&视频支持'
                }),
                components.radio.create('push:pushVideoQuality:radio-9', {
                  label: '1080P60 高帧率',
                  value: '116',
                  description: '需大会员&视频支持'
                }),
                components.radio.create('push:pushVideoQuality:radio-10', {
                  label: '4K 超清',
                  value: '120',
                  description: '需大会员&视频支持'
                }),
                components.radio.create('push:pushVideoQuality:radio-11', {
                  label: '8K 超高清',
                  value: '127',
                  description: '需大会员&视频支持'
                })
              ]
            }),
            components.input.number('push:pushMaxAutoVideoSize', {
              label: '视频动态的视频体积上限（MB）',
              description: '根据该值自动选择分辨率进行下载。仅在「解析视频动态时的画质偏好」 为 "自动选择" 且「作品解析」开启时生效，仅对视频动态有效',
              defaultValue: all.bilibili.push.pushMaxAutoVideoSize.toString(),
              isDisabled: !all.bilibili.push.parsedynamic || all.bilibili.push.pushVideoQuality !== 0 || !all.bilibili.push.switch,
              rules: [{ min: 1, max: 20000 }],
              color: 'warning'
            })
          ]
        })
      ]
    })
  ]
}
