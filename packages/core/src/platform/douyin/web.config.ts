import { components } from 'node-karin'

import { normalizePlainTitleReplyConfig } from '@/module/utils/PlainTitleReply'
import { type ConfigType } from '@/types'
import { defaultDouyinNonVideo } from '@/types/config/douyin'

/**
 * 抖音配置组件
 * @param all 配置
 */
export const DouyinWeb = (all: ConfigType) => {
  const plainTitleReply = normalizePlainTitleReplyConfig(all.douyin.plainTitleReply, ['video', 'image', 'article', 'live'])
  const nonVideo = all.douyin.nonVideo ?? defaultDouyinNonVideo
  const videoMediaDisabled = !all.douyin.switch || !all.douyin.sendContent.includes('video')
  const nonVideoMediaDisabled = !all.douyin.switch || !nonVideo.sendContent.includes('media')
  const commentsDisabled = !all.douyin.switch ||
    (!all.douyin.sendContent.includes('comment') && !nonVideo.sendContent.includes('comment'))

  return [
    components.accordion.create('douyin', {
      label: '抖音',
      selectionMode: 'multiple',
      showDivider: true,
      children: [
        components.accordion.createItem('cfg:douyin:basic', {
          title: '基础解析',
          className: 'ml-4 mr-4',
          subtitle: '解析开关与分享口令',
          children: [
            components.switch.create('douyin:switch', {
              label: '解析开关',
              description: '抖音解析开关，此开关为单独开关',
              defaultSelected: all.douyin.switch
            }),
            components.switch.create('douyin:shareCommandParse', {
              label: '解析抖音分享口令',
              description: '免签匿名解析抖音分享口令，需同时开启抖音解析',
              defaultSelected: all.douyin.shareCommandParse,
              isDisabled: !all.douyin.switch
            })
          ]
        }),
        components.accordion.createItem('cfg:douyin:video', {
          title: '视频解析设置',
          className: 'ml-4 mr-4',
          children: [
            components.checkbox.group('sendContent', {
              label: '视频发送内容',
              description: '仅控制视频作品；留空时不发送这些内容',
              orientation: 'horizontal',
              defaultValue: all.douyin.sendContent,
              isDisabled: !all.douyin.switch,
              checkbox: [
                components.checkbox.create('sendContent:checkbox:1', {
                  label: '视频信息',
                  value: 'info'
                }),
                components.checkbox.create('sendContent:checkbox:2', {
                  label: '评论列表',
                  value: 'comment'
                }),
                components.checkbox.create('sendContent:checkbox:3', {
                  label: '视频文件',
                  value: 'video'
                })
              ]
            }),
            components.radio.group('videoInfoMode', {
              label: '视频信息返回形式',
              defaultValue: all.douyin.videoInfoMode,
              isDisabled: !all.douyin.switch,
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
              label: '视频信息的内容',
              description: '若什么都不选，则不会返回任何视频相关信息',
              orientation: 'horizontal',
              defaultValue: all.douyin.displayContent,
              isDisabled: !all.douyin.switch || (all.douyin.switch && all.douyin.videoInfoMode === 'image'),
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
                })
              ]
            }),
            components.switch.create('douyin:longTitleFullText', {
              label: '长标题发送全文',
              description: '视频标题超过阈值时独立发送全文，图片模式渲染全文卡，文本模式直接发送全文',
              defaultSelected: all.douyin.longTitleFullText,
              isDisabled: !all.douyin.switch
            }),
            components.input.number('longTitleFullTextThreshold', {
              label: '长标题触发字数',
              description: '按 Unicode 字素计算，标题长度大于该值时触发，默认 25',
              defaultValue: all.douyin.longTitleFullTextThreshold.toString(),
              isDisabled: !all.douyin.switch || !all.douyin.longTitleFullText,
              rules: [{ min: 1, max: 10000 }]
            }),
            components.divider.create('divider-douyin-quality', {
              description: '视频画质',
              descPosition: 20
            }),
            components.radio.group('videoQuality', {
              label: '画质偏好',
              description: '解析视频的分辨率偏好。',
              orientation: 'horizontal',
              defaultValue: all.douyin.videoQuality.toString(),
              isDisabled: videoMediaDisabled,
              radio: [
                components.radio.create('videoQuality:parse:radio-1', {
                  label: '自动选择',
                  value: 'adapt',
                  description: '根据「视频体积上限（MB）」自动选择分辨率进行下载'
                }),
                components.radio.create('videoQuality:parse:radio-2', {
                  label: '标清 540p',
                  value: '540p'
                }),
                components.radio.create('videoQuality:parse:radio-3', {
                  label: '高清 720p',
                  value: '720p'
                }),
                components.radio.create('videoQuality:parse:radio-4', {
                  label: '高清 1080p',
                  value: '1080p'
                }),
                components.radio.create('videoQuality:parse:radio-5', {
                  label: '超清 2k',
                  value: '2k'
                }),
                components.radio.create('videoQuality:parse:radio-6', {
                  label: '超清 4k',
                  value: '4k'
                })
              ]
            }),
            components.input.number('maxAutoVideoSize', {
              label: '视频体积上限（MB）',
              description: '根据该值自动选择分辨率进行下载。仅在「画质偏好」 为 "自动选择" 时生效',
              defaultValue: all.douyin.maxAutoVideoSize.toString(),
              isDisabled: all.douyin.videoQuality !== 'adapt' || videoMediaDisabled,
              rules: [{ min: 1, max: 20000 }]
            })
          ]
        }),
        components.accordion.createItem('cfg:douyin:nonVideo', {
          title: '图文、文章与其他内容设置',
          className: 'ml-4 mr-4',
          subtitle: '图文、文章、主页、合集、音乐与直播',
          children: [
            components.checkbox.group('nonVideo:sendContent', {
              label: '非视频发送内容',
              orientation: 'horizontal',
              defaultValue: nonVideo.sendContent,
              isDisabled: !all.douyin.switch,
              checkbox: [
                components.checkbox.create('nonVideo:sendContent:checkbox:info', {
                  label: '信息与正文',
                  value: 'info',
                  description: '图文信息、文章正文、主页作品列表、合集海报、音乐和直播间信息'
                }),
                components.checkbox.create('nonVideo:sendContent:checkbox:media', {
                  label: '媒体与选集',
                  value: 'media',
                  description: '图文原图与 Live Photo、图文背景音频、音乐语音、直播片段及合集分页选集'
                }),
                components.checkbox.create('nonVideo:sendContent:checkbox:comment', {
                  label: '评论列表',
                  value: 'comment',
                  description: '图文和文章评论'
                })
              ]
            }),
            components.radio.group('nonVideo:infoMode', {
              label: '图文信息与文章正文返回形式',
              defaultValue: nonVideo.infoMode,
              isDisabled: !all.douyin.switch,
              radio: [
                components.radio.create('nonVideo:infoMode:radio:image', { label: '图片模式', value: 'image' }),
                components.radio.create('nonVideo:infoMode:radio:text', { label: '文本模式', value: 'text' })
              ]
            }),
            components.checkbox.group('nonVideo:displayContent', {
              label: '文本模式显示内容',
              description: '适用于图文信息与文章正文，留空时不发送',
              orientation: 'horizontal',
              defaultValue: nonVideo.displayContent,
              isDisabled: !all.douyin.switch || nonVideo.infoMode !== 'text',
              checkbox: [
                components.checkbox.create('nonVideo:displayContent:checkbox:cover', { label: '封面', value: 'cover' }),
                components.checkbox.create('nonVideo:displayContent:checkbox:title', { label: '标题', value: 'title' }),
                components.checkbox.create('nonVideo:displayContent:checkbox:author', { label: '作者', value: 'author' }),
                components.checkbox.create('nonVideo:displayContent:checkbox:stats', { label: '统计信息', value: 'stats' })
              ]
            }),
            components.switch.create('douyin:nonVideo:longTitleFullText', {
              label: '图文长标题发送全文',
              description: '图集或图文标题超过阈值时独立发送全文',
              defaultSelected: nonVideo.longTitleFullText,
              isDisabled: !all.douyin.switch
            }),
            components.input.number('nonVideo:longTitleFullTextThreshold', {
              label: '图文长标题触发字数',
              description: '按 Unicode 字素计算，标题长度大于该值时触发，默认 25',
              defaultValue: nonVideo.longTitleFullTextThreshold.toString(),
              isDisabled: !all.douyin.switch || !nonVideo.longTitleFullText,
              rules: [{ min: 1, max: 10000 }]
            }),
            components.switch.create('douyin:sendGraphicBgm', {
              label: '发送图文背景音频（语音）',
              description: '发送图文媒体时可额外发送背景音乐，不影响 Live Photo 合成视频的配乐',
              defaultSelected: all.douyin.sendGraphicBgm ?? true,
              isDisabled: nonVideoMediaDisabled
            }),
            components.radio.group('liveQuality', {
              label: '直播清晰度',
              description: '抖音直播拉流清晰度，auto 会优先选择最高可用清晰度，不可用时自动回退',
              orientation: 'horizontal',
              defaultValue: all.douyin.liveQuality.toString(),
              isDisabled: nonVideoMediaDisabled,
              radio: [
                components.radio.create('liveQuality:radio-1', {
                  label: '自动',
                  value: 'auto'
                }),
                components.radio.create('liveQuality:radio-2', {
                  label: '超清',
                  value: 'FULL_HD1'
                }),
                components.radio.create('liveQuality:radio-3', {
                  label: '高清',
                  value: 'HD1'
                }),
                components.radio.create('liveQuality:radio-4', {
                  label: '标清',
                  value: 'SD1'
                }),
                components.radio.create('liveQuality:radio-5', {
                  label: '流畅',
                  value: 'SD2'
                })
              ]
            }),
            components.input.number('liveRecordSeconds', {
              label: '直播录制时长（秒）',
              description: '启用「媒体与选集」后，解析正在直播的房间时录制片段的时长',
              defaultValue: all.douyin.liveRecordSeconds.toString(),
              isDisabled: nonVideoMediaDisabled,
              rules: [{ min: 1, max: 120 }]
            }),
            components.divider.create('divider-douyin-live-bgm', {
              description: 'Live 图配乐',
              descPosition: 20
            }),
            components.radio.group('liveImageMergeMode', {
              label: '合辑 Live 图 BGM 合并方式',
              orientation: 'horizontal',
              defaultValue: all.douyin.liveImageMergeMode.toString(),
              isDisabled: nonVideoMediaDisabled || all.app.livePhotoMode === 'livephoto_only',
              radio: [
                components.radio.create('liveImageMergeMode:radio-1', {
                  label: '连续',
                  value: 'continuous',
                  description: 'BGM 接续播放，结束后自动循环'
                }),
                components.radio.create('liveImageMergeMode:radio-2', {
                  label: '独立',
                  value: 'independent',
                  description: '每张图 BGM 从头开始'
                })
              ]
            })
          ]
        }),
        components.accordion.createItem('cfg:douyin:reply', {
          title: '纯链接补发标题与评论',
          className: 'ml-4 mr-4',
          children: [
            components.switch.create('douyin:plainTitleReply:switch', {
              label: '纯链接补发标题',
              description: '消息内容只有抖音链接时，解析成功后额外发送「【抖音】作者：标题」',
              defaultSelected: plainTitleReply.switch,
              isDisabled: !all.douyin.switch
            }),
            components.checkbox.group('plainTitleReply:types', {
              label: '补发标题触发类型',
              description: '选择哪些抖音内容类型在纯链接解析成功后补发标题',
              orientation: 'horizontal',
              defaultValue: plainTitleReply.types,
              isDisabled: !all.douyin.switch || !plainTitleReply.switch,
              checkbox: [
                components.checkbox.create('plainTitleReply:types:checkbox:video', { label: '视频', value: 'video' }),
                components.checkbox.create('plainTitleReply:types:checkbox:image', { label: '图集图文', value: 'image' }),
                components.checkbox.create('plainTitleReply:types:checkbox:article', { label: '文章', value: 'article' }),
                components.checkbox.create('plainTitleReply:types:checkbox:live', { label: '直播', value: 'live' })
              ]
            }),
            components.divider.create('divider-douyin-comment', {
              description: '评论详情',
              descPosition: 20
            }),
            components.input.number('numcomment', {
              label: '评论解析数量',
              defaultValue: all.douyin.numcomment.toString(),
              rules: [{ min: 1 }],
              isDisabled: commentsDisabled
            }),
            components.input.number('subCommentLimit', {
              label: '次级评论解析数量',
              description: '每条评论最多请求的次级评论数量',
              defaultValue: all.douyin.subCommentLimit.toString(),
              rules: [{ min: 1, max: 20 }],
              isDisabled: commentsDisabled
            }),
            components.switch.create('douyin:commentImageCollection', {
              label: '是否收集评论区的图片',
              description: '开启后将收集评论区的图片，以合并转发的形式返回',
              defaultSelected: all.douyin.commentImageCollection,
              isDisabled: commentsDisabled
            })
          ]
        }),
        components.accordion.createItem('cfg:douyin:advanced', {
          title: '弹幕烧录与扫码权限',
          className: 'ml-4 mr-4',
          subtitle: '进阶 · 弹幕硬编码参数（重编码耗时较高）及扫码登录权限',
          children: [
            components.divider.create('divider-douyin-danmaku', {
              description: '弹幕烧录',
              descPosition: 20
            }),
            components.switch.create('douyin:burnDanmaku', {
              label: '弹幕烧录',
              description: '将弹幕硬编码到视频画面中。开启后视频需要重新编码，耗时较长',
              defaultSelected: all.douyin.burnDanmaku,
              isDisabled: !all.douyin.switch
            }),
            components.radio.group('danmakuArea', {
              label: '弹幕显示区域',
              description: '限制弹幕范围，避免遮挡视频主体',
              orientation: 'horizontal',
              defaultValue: all.douyin.danmakuArea.toString(),
              isDisabled: !all.douyin.switch || !all.douyin.burnDanmaku,
              radio: [
                components.radio.create('danmakuArea:radio-1', {
                  label: '1/4 屏',
                  value: '0.25'
                }),
                components.radio.create('danmakuArea:radio-2', {
                  label: '半屏',
                  value: '0.5'
                }),
                components.radio.create('danmakuArea:radio-3', {
                  label: '3/4 屏',
                  value: '0.75'
                }),
                components.radio.create('danmakuArea:radio-4', {
                  label: '全屏',
                  value: '1'
                })
              ]
            }),
            components.radio.group('danmakuFontSize', {
              label: '弹幕字号',
              description: '弹幕文字大小',
              orientation: 'horizontal',
              defaultValue: all.douyin.danmakuFontSize,
              isDisabled: !all.douyin.switch || !all.douyin.burnDanmaku,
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
              defaultValue: all.douyin.danmakuOpacity.toString(),
              isDisabled: !all.douyin.switch || !all.douyin.burnDanmaku,
              rules: [{ min: 0, max: 100 }]
            }),
            components.radio.group('verticalMode', {
              label: '竖屏适配',
              description: '针对横屏视频，模拟手机端竖屏观看体验，视频居中显示，上下黑边区域用于展示弹幕',
              orientation: 'horizontal',
              defaultValue: all.douyin.verticalMode,
              isDisabled: !all.douyin.switch || !all.douyin.burnDanmaku,
              radio: [
                components.radio.create('verticalMode:radio-1', {
                  label: '关闭',
                  value: 'off',
                  description: '保持原始比例，不做转换'
                }),
                components.radio.create('verticalMode:radio-2', {
                  label: '智能',
                  value: 'standard',
                  description: '仅对宽高比 ≥1.7 的横屏视频生效'
                }),
                components.radio.create('verticalMode:radio-3', {
                  label: '强制 9:16',
                  value: 'force',
                  description: '所有视频统一转为竖屏'
                })
              ]
            }),
            components.radio.group('videoCodec', {
              label: '视频编码格式',
              description: '烧录弹幕后的视频编码格式',
              orientation: 'horizontal',
              defaultValue: all.douyin.videoCodec,
              isDisabled: !all.douyin.switch || !all.douyin.burnDanmaku,
              radio: [
                components.radio.create('videoCodec:radio-1', {
                  label: 'H.264',
                  value: 'h264'
                }),
                components.radio.create('videoCodec:radio-2', {
                  label: 'H.265',
                  value: 'h265'
                }),
                components.radio.create('videoCodec:radio-3', {
                  label: 'AV1',
                  value: 'av1'
                })
              ]
            }),
            components.divider.create('divider-douyin-permission', {
              description: '登录权限',
              descPosition: 20
            }),
            components.radio.group('loginPerm', {
              label: '谁可以触发扫码登录',
              description: '修改后需重启',
              orientation: 'horizontal',
              defaultValue: all.douyin.loginPerm,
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
        components.accordion.createItem('cfg:douyin:push', {
          title: '定时推送设置',
          className: 'ml-4 mr-4',
          subtitle: '订阅推送 · 博主更新推送开关、定时任务与推送画质',
          children: [
            components.switch.create('douyin:push:switch', {
              label: '推送开关',
              description: '推送开关，修改后需重启；使用「#设置抖音推送 + 抖音号」配置推送列表',
              defaultSelected: all.douyin.push.switch,
              color: 'warning'
            }),
            components.radio.group('push:permission', {
              label: '谁可以设置推送',
              description: '修改后需重启',
              orientation: 'horizontal',
              defaultValue: all.douyin.push.permission,
              isDisabled: !all.douyin.push.switch,
              color: 'warning',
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
              defaultValue: all.douyin.push.cron,
              color: 'warning',
              isDisabled: !all.douyin.push.switch
            }),
            components.input.number('push:jitterSeconds', {
              label: '随机延迟上限（秒）',
              description: 'cron触发后在 0 到该秒数之间随机等待再推送，0 为关闭；设置过大可能导致下一轮任务被跳过',
              defaultValue: String(all.douyin.push.jitterSeconds ?? 0),
              color: 'warning',
              isDisabled: !all.douyin.push.switch,
              rules: [{ min: 0, max: 3600 }]
            }),
            components.divider.create('divider-douyin-push-content', {
              description: '推送内容与画质',
              descPosition: 20
            }),
            components.switch.create('douyin:push:parsedynamic', {
              label: '作品解析',
              description: '触发推送时是否一同解析该作品',
              defaultSelected: all.douyin.push.parsedynamic,
              color: 'warning',
              isDisabled: !all.douyin.push.switch
            }),
            components.radio.group('push:shareType', {
              label: '推送图二维码的类型',
              orientation: 'horizontal',
              defaultValue: all.douyin.push.shareType,
              color: 'warning',
              isDisabled: !all.douyin.push.switch,
              radio: [
                components.radio.create('push:shareType.radio-1', {
                  label: '网页链接',
                  description: '识别后访问抖音官网对应的作品地址',
                  value: 'web'
                }),
                components.radio.create('push:shareType.radio-2', {
                  description: '识别后访问无水印作品下载地址',
                  label: '下载链接',
                  value: 'download'
                })
              ]
            }),
            components.radio.group('push:pushVideoQuality', {
              label: '画质偏好',
              description: '推送解析时解析视频的分辨率偏好。',
              orientation: 'horizontal',
              defaultValue: all.douyin.push.pushVideoQuality.toString(),
              isDisabled: !all.douyin.push.switch,
              color: 'warning',
              radio: [
                components.radio.create('push:pushVideoQuality:radio-1', {
                  label: '自动选择',
                  value: 'adapt',
                  description: '根据「视频体积上限（MB）」自动选择分辨率进行下载'
                }),
                components.radio.create('push:pushVideoQuality:radio-2', {
                  label: '标清 540p',
                  value: '540p'
                }),
                components.radio.create('push:pushVideoQuality:radio-3', {
                  label: '高清 720p',
                  value: '720p'
                }),
                components.radio.create('push:pushVideoQuality:radio-4', {
                  label: '高清 1080p',
                  value: '1080p'
                }),
                components.radio.create('push:pushVideoQuality:radio-5', {
                  label: '超清 2k',
                  value: '2k'
                }),
                components.radio.create('push:pushVideoQuality:radio-6', {
                  label: '超清 4k',
                  value: '4k'
                })
              ]
            }),
            components.input.number('push:pushMaxAutoVideoSize', {
              label: '视频体积上限（MB）',
              color: 'warning',
              description: '推送解析时根据该值自动选择分辨率进行下载。仅在「画质偏好」 为 "自动选择" 时生效',
              defaultValue: all.douyin.push.pushMaxAutoVideoSize.toString(),
              isDisabled: all.douyin.push.pushVideoQuality !== 'adapt' || !all.douyin.push.switch,
              rules: [{ min: 1, max: 20000 }]
            })
          ]
        })
      ]
    })
  ]
}
