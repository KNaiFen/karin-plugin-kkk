import { components } from 'node-karin'

import { normalizePlainTitleReplyConfig } from '@/module/utils/PlainTitleReply'
import { type ConfigType } from '@/types'
import {
  defaultDouyinArticle,
  defaultDouyinComment,
  defaultDouyinGallery,
  defaultDouyinLive,
  defaultDouyinMix,
  defaultDouyinMusic,
  defaultDouyinTextForward,
  defaultDouyinUser,
  defaultDouyinVideo
} from '@/types/config/douyin'

/**
 * 抖音配置组件（按作品类型分层，互不干扰）
 * @param all 配置
 */
export const DouyinWeb = (all: ConfigType) => {
  const dy = all.douyin
  const plainTitleReply = normalizePlainTitleReplyConfig(dy.plainTitleReply, ['video', 'image', 'article', 'live'])
  const video = { ...defaultDouyinVideo, ...dy.video, danmaku: { ...defaultDouyinVideo.danmaku, ...dy.video?.danmaku } }
  const gallery = { ...defaultDouyinGallery, ...dy.gallery }
  const article = { ...defaultDouyinArticle, ...dy.article }
  const live = { ...defaultDouyinLive, ...dy.live }
  const mix = { ...defaultDouyinMix, ...dy.mix }
  const music = { ...defaultDouyinMusic, ...dy.music }
  const user = { ...defaultDouyinUser, ...dy.user }
  const textForward = { ...defaultDouyinTextForward, ...dy.textForward }
  const comment = { ...defaultDouyinComment, ...dy.comment }

  const disabledAll = !dy.switch
  const videoMediaDisabled = disabledAll || !video.sendContent.includes('video')
  const videoDanmakuDisabled = videoMediaDisabled || !video.danmaku.burn
  const galleryMediaDisabled = disabledAll || !gallery.sendContent.includes('images')
  const liveRecordDisabled = disabledAll || !live.sendContent.includes('record')
  const commentsDisabled = disabledAll || (
    !video.sendContent.includes('comment') &&
    !gallery.sendContent.includes('comment') &&
    !article.sendContent.includes('comment')
  )
  const textForwardDisabled = disabledAll || (gallery.infoMode !== 'text' && article.infoMode !== 'text')

  return [
    components.accordion.create('douyin', {
      label: '抖音',
      selectionMode: 'multiple',
      showDivider: true,
      children: [
        components.accordion.createItem('cfg:douyin:basic', {
          title: '基础解析',
          className: 'ml-4 mr-4',
          subtitle: '总开关、分享口令、纯链接补发标题与扫码登录权限',
          children: [
            components.switch.create('douyin:switch', {
              label: '解析开关',
              description: '抖音解析开关，此开关为单独开关',
              defaultSelected: dy.switch
            }),
            components.switch.create('douyin:shareCommandParse', {
              label: '解析分享口令',
              description: '免签匿名解析抖音视频、图文与文章分享口令，需同时开启抖音解析',
              defaultSelected: dy.shareCommandParse,
              isDisabled: disabledAll
            }),
            components.divider.create('divider-douyin-plain-title', {
              description: '纯链接补发标题',
              descPosition: 20
            }),
            components.switch.create('douyin:plainTitleReply:switch', {
              label: '纯链接补发标题',
              description: '消息内容只有抖音链接时，解析成功后额外发送「【抖音】作者：标题」',
              defaultSelected: plainTitleReply.switch,
              isDisabled: disabledAll
            }),
            components.checkbox.group('plainTitleReply:types', {
              label: '补发标题触发类型',
              description: '选择哪些抖音内容类型在纯链接解析成功后补发标题',
              orientation: 'horizontal',
              defaultValue: plainTitleReply.types,
              isDisabled: disabledAll || !plainTitleReply.switch,
              checkbox: [
                components.checkbox.create('plainTitleReply:types:checkbox:video', { label: '视频', value: 'video' }),
                components.checkbox.create('plainTitleReply:types:checkbox:image', { label: '图集图文', value: 'image' }),
                components.checkbox.create('plainTitleReply:types:checkbox:article', { label: '文章', value: 'article' }),
                components.checkbox.create('plainTitleReply:types:checkbox:live', { label: '直播', value: 'live' })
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
              defaultValue: dy.loginPerm,
              radio: [
                components.radio.create('permission:radio-1', { label: '所有人', value: 'all' }),
                components.radio.create('permission:radio-2', { label: '管理员', value: 'admin' }),
                components.radio.create('permission:radio-3', { label: '主人', value: 'master' }),
                components.radio.create('permission:radio-4', { label: '群主', value: 'group.owner' }),
                components.radio.create('permission:radio-5', { label: '群管理员', value: 'group.admin' })
              ]
            })
          ]
        }),

        components.accordion.createItem('cfg:douyin:video', {
          title: '视频解析',
          className: 'ml-4 mr-4',
          subtitle: '仅控制视频作品：内容选择、信息形式、画质与弹幕烧录',
          children: [
            components.checkbox.group('video:sendContent', {
              label: '视频发送内容',
              description: '仅控制视频作品；留空时不发送这些内容',
              orientation: 'horizontal',
              defaultValue: video.sendContent,
              isDisabled: disabledAll,
              checkbox: [
                components.checkbox.create('video:sendContent:info', { label: '视频信息', value: 'info' }),
                components.checkbox.create('video:sendContent:video', { label: '视频文件', value: 'video' }),
                components.checkbox.create('video:sendContent:comment', { label: '评论列表', value: 'comment' })
              ]
            }),
            components.radio.group('video:infoMode', {
              label: '视频信息展示形式',
              orientation: 'horizontal',
              defaultValue: video.infoMode,
              isDisabled: disabledAll,
              radio: [
                components.radio.create('video:infoMode:image', { label: '图片模式', value: 'image', description: '渲染视频信息卡片' }),
                components.radio.create('video:infoMode:text', { label: '文本模式', value: 'text', description: '以纯文本与封面发送' })
              ]
            }),
            components.checkbox.group('video:textFields', {
              label: '文本模式显示字段',
              description: '仅视频信息为文本模式时生效，留空时不发送普通视频信息',
              orientation: 'horizontal',
              defaultValue: video.textFields,
              isDisabled: disabledAll || video.infoMode !== 'text',
              checkbox: [
                components.checkbox.create('video:textFields:cover', { label: '封面', value: 'cover' }),
                components.checkbox.create('video:textFields:title', { label: '标题', value: 'title' }),
                components.checkbox.create('video:textFields:author', { label: '作者', value: 'author' }),
                components.checkbox.create('video:textFields:stats', { label: '统计信息', value: 'stats' })
              ]
            }),
            components.switch.create('douyin:video:longTitleFullText', {
              label: '长文案自动发全文',
              description: '视频标题超过阈值时发完整文案（图片模式发全文卡，文本模式发全文）；已勾选视频信息时替代信息卡，未勾选时也会单独补发',
              defaultSelected: video.longTitleFullText,
              isDisabled: disabledAll
            }),
            components.input.number('video:longTitleThreshold', {
              label: '长文案触发字数',
              description: '按 Unicode 字素计算，标题长度大于该值时触发，默认 25',
              defaultValue: video.longTitleThreshold.toString(),
              isDisabled: disabledAll || !video.longTitleFullText,
              rules: [{ min: 1, max: 10000 }]
            }),
            components.divider.create('divider-douyin-quality', {
              description: '视频画质',
              descPosition: 20
            }),
            components.radio.group('video:quality', {
              label: '视频画质偏好',
              description: '解析视频的分辨率偏好',
              orientation: 'horizontal',
              defaultValue: video.quality,
              isDisabled: videoMediaDisabled,
              radio: [
                components.radio.create('video:quality:adapt', {
                  label: '自动选择',
                  value: 'adapt',
                  description: '根据「自动画质体积上限」自动选择分辨率'
                }),
                components.radio.create('video:quality:540p', { label: '标清 540p', value: '540p' }),
                components.radio.create('video:quality:720p', { label: '高清 720p', value: '720p' }),
                components.radio.create('video:quality:1080p', { label: '高清 1080p', value: '1080p' }),
                components.radio.create('video:quality:2k', { label: '超清 2k', value: '2k' }),
                components.radio.create('video:quality:4k', { label: '超清 4k', value: '4k' })
              ]
            }),
            components.input.number('video:maxAutoSize', {
              label: '自动画质体积上限（MB）',
              description: '仅在视频画质偏好为「自动选择」时生效',
              defaultValue: video.maxAutoSize.toString(),
              isDisabled: videoMediaDisabled || video.quality !== 'adapt',
              rules: [{ min: 1, max: 20000 }]
            }),
            components.divider.create('divider-douyin-danmaku', {
              description: '弹幕烧录（进阶）',
              descPosition: 20
            }),
            components.switch.create('douyin:video:danmaku:burn', {
              label: '默认烧录弹幕',
              description: '将弹幕硬编码到视频画面中；需要重新编码视频，耗时较长',
              defaultSelected: video.danmaku.burn,
              isDisabled: videoMediaDisabled
            }),
            components.radio.group('video:danmaku:area', {
              label: '弹幕显示区域',
              description: '限制弹幕范围，避免遮挡视频主体',
              orientation: 'horizontal',
              defaultValue: video.danmaku.area.toString(),
              isDisabled: videoDanmakuDisabled,
              radio: [
                components.radio.create('video:danmaku:area:025', { label: '1/4 屏', value: '0.25' }),
                components.radio.create('video:danmaku:area:05', { label: '半屏', value: '0.5' }),
                components.radio.create('video:danmaku:area:075', { label: '3/4 屏', value: '0.75' }),
                components.radio.create('video:danmaku:area:1', { label: '全屏', value: '1' })
              ]
            }),
            components.radio.group('video:danmaku:fontSize', {
              label: '弹幕字号',
              orientation: 'horizontal',
              defaultValue: video.danmaku.fontSize,
              isDisabled: videoDanmakuDisabled,
              radio: [
                components.radio.create('video:danmaku:fontSize:small', { label: '小', value: 'small' }),
                components.radio.create('video:danmaku:fontSize:medium', { label: '中', value: 'medium' }),
                components.radio.create('video:danmaku:fontSize:large', { label: '大', value: 'large' })
              ]
            }),
            components.input.number('video:danmaku:opacity', {
              label: '弹幕透明度',
              description: '0 为完全透明，100 为完全不透明，推荐 70',
              defaultValue: video.danmaku.opacity.toString(),
              isDisabled: videoDanmakuDisabled,
              rules: [{ min: 0, max: 100 }]
            }),
            components.radio.group('video:danmaku:verticalMode', {
              label: '竖屏适配',
              description: '针对横屏视频，模拟竖屏观看体验，上下黑边区域用于展示弹幕',
              orientation: 'horizontal',
              defaultValue: video.danmaku.verticalMode,
              isDisabled: videoDanmakuDisabled,
              radio: [
                components.radio.create('video:danmaku:verticalMode:off', { label: '关闭', value: 'off', description: '保持原始比例' }),
                components.radio.create('video:danmaku:verticalMode:standard', { label: '智能', value: 'standard', description: '仅对宽高比 ≥1.7 的横屏视频生效' }),
                components.radio.create('video:danmaku:verticalMode:force', { label: '强制 9:16', value: 'force', description: '所有视频统一转为竖屏' })
              ]
            }),
            components.radio.group('video:danmaku:codec', {
              label: '烧录视频编码格式',
              orientation: 'horizontal',
              defaultValue: video.danmaku.codec,
              isDisabled: videoDanmakuDisabled,
              radio: [
                components.radio.create('video:danmaku:codec:h264', { label: 'H.264', value: 'h264' }),
                components.radio.create('video:danmaku:codec:h265', { label: 'H.265', value: 'h265' }),
                components.radio.create('video:danmaku:codec:av1', { label: 'AV1', value: 'av1' })
              ]
            })
          ]
        }),

        components.accordion.createItem('cfg:douyin:gallery', {
          title: '图集 / 合辑解析',
          className: 'ml-4 mr-4',
          subtitle: '普通图集与 Live Photo 实况合辑：信息卡、原图补发、混排与配乐',
          children: [
            components.checkbox.group('gallery:sendContent', {
              label: '图集发送内容',
              description: '独立控制图集与合辑作品；勾选「原图与实况」可在图片模式下补发原图与实况图',
              orientation: 'horizontal',
              defaultValue: gallery.sendContent,
              isDisabled: disabledAll,
              checkbox: [
                components.checkbox.create('gallery:sendContent:info', {
                  label: '作品信息',
                  value: 'info',
                  description: '图片模式发信息卡，文本模式与原图图文混排'
                }),
                components.checkbox.create('gallery:sendContent:images', {
                  label: '原图与实况',
                  value: 'images',
                  description: '发送原图及 Live Photo 实况产物'
                }),
                components.checkbox.create('gallery:sendContent:bgm', {
                  label: '背景音乐',
                  value: 'bgm',
                  description: '以语音发送图集配乐，不影响实况视频配乐'
                }),
                components.checkbox.create('gallery:sendContent:comment', { label: '评论列表', value: 'comment' })
              ]
            }),
            components.radio.group('gallery:infoMode', {
              label: '图集展示形式',
              orientation: 'horizontal',
              defaultValue: gallery.infoMode,
              isDisabled: disabledAll,
              radio: [
                components.radio.create('gallery:infoMode:image', {
                  label: '图片模式',
                  value: 'image',
                  description: '渲染信息卡（若勾选）并单独补发原图（若勾选）'
                }),
                components.radio.create('gallery:infoMode:text', {
                  label: '文本模式',
                  value: 'text',
                  description: '文字与原图混排发送，多图或字数超阈值自动合并转发'
                })
              ]
            }),
            components.checkbox.group('gallery:textFields', {
              label: '文本模式显示字段',
              description: '仅图集为文本模式时生效；同时勾选「原图与实况」时不会重复发首图封面',
              orientation: 'horizontal',
              defaultValue: gallery.textFields,
              isDisabled: disabledAll || gallery.infoMode !== 'text',
              checkbox: [
                components.checkbox.create('gallery:textFields:cover', { label: '封面', value: 'cover' }),
                components.checkbox.create('gallery:textFields:title', { label: '标题', value: 'title' }),
                components.checkbox.create('gallery:textFields:author', { label: '作者', value: 'author' }),
                components.checkbox.create('gallery:textFields:stats', { label: '统计信息', value: 'stats' })
              ]
            }),
            components.switch.create('douyin:gallery:longTitleFullText', {
              label: '图集长文案自动发全文',
              description: '图集配文超过阈值时发送完整文案（图片模式发全文卡，文本模式发完整配文）',
              defaultSelected: gallery.longTitleFullText,
              isDisabled: disabledAll
            }),
            components.input.number('gallery:longTitleThreshold', {
              label: '图集长文案触发字数',
              description: '按 Unicode 字素计算，配文长度大于该值时触发，默认 25',
              defaultValue: gallery.longTitleThreshold.toString(),
              isDisabled: disabledAll || !gallery.longTitleFullText,
              rules: [{ min: 1, max: 10000 }]
            }),
            components.divider.create('divider-douyin-live-bgm', {
              description: 'Live 图配乐',
              descPosition: 20
            }),
            components.radio.group('gallery:liveImageMergeMode', {
              label: '合辑 Live 图 BGM 合并方式',
              orientation: 'horizontal',
              defaultValue: gallery.liveImageMergeMode,
              isDisabled: galleryMediaDisabled || all.app.livePhotoMode === 'livephoto_only',
              radio: [
                components.radio.create('gallery:liveImageMergeMode:continuous', {
                  label: '连续',
                  value: 'continuous',
                  description: 'BGM 接续播放，结束后自动循环'
                }),
                components.radio.create('gallery:liveImageMergeMode:independent', {
                  label: '独立',
                  value: 'independent',
                  description: '每张图 BGM 从头开始'
                })
              ]
            })
          ]
        }),

        components.accordion.createItem('cfg:douyin:article', {
          title: '文章解析',
          className: 'ml-4 mr-4',
          subtitle: '抖音长文章（/article/）：排版长图、原图补发与正文图文混排',
          children: [
            components.checkbox.group('article:sendContent', {
              label: '文章发送内容',
              description: '独立控制抖音长文章；勾选「补发原图」可在图片模式下额外发送高清原图',
              orientation: 'horizontal',
              defaultValue: article.sendContent,
              isDisabled: disabledAll,
              checkbox: [
                components.checkbox.create('article:sendContent:content', {
                  label: '文章正文',
                  value: 'content',
                  description: '图片模式渲染文章排版卡，文本模式图文混排正文与插图'
                }),
                components.checkbox.create('article:sendContent:images', {
                  label: '补发原图',
                  value: 'images',
                  description: '图片模式下补发文章全部原图；文本模式已内嵌原图不重复发送'
                }),
                components.checkbox.create('article:sendContent:comment', { label: '评论列表', value: 'comment' })
              ]
            }),
            components.radio.group('article:infoMode', {
              label: '文章展示形式',
              orientation: 'horizontal',
              defaultValue: article.infoMode,
              isDisabled: disabledAll,
              radio: [
                components.radio.create('article:infoMode:image', {
                  label: '图片模式',
                  value: 'image',
                  description: '渲染文章排版长图卡（超长自动智能分页）'
                }),
                components.radio.create('article:infoMode:text', {
                  label: '文本模式',
                  value: 'text',
                  description: '正文与插图按原位图文混排，多图或超长自动合并转发'
                })
              ]
            }),
            components.checkbox.group('article:textFields', {
              label: '文本模式头部字段',
              description: '仅文章为文本模式时生效，控制正文的头部信息；留空则只发正文与插图',
              orientation: 'horizontal',
              defaultValue: article.textFields,
              isDisabled: disabledAll || article.infoMode !== 'text',
              checkbox: [
                components.checkbox.create('article:textFields:cover', { label: '头图', value: 'cover' }),
                components.checkbox.create('article:textFields:title', { label: '标题', value: 'title' }),
                components.checkbox.create('article:textFields:author', { label: '作者', value: 'author' }),
                components.checkbox.create('article:textFields:stats', { label: '统计信息', value: 'stats' })
              ]
            })
          ]
        }),

        components.accordion.createItem('cfg:douyin:other', {
          title: '直播、合集、音乐与主页',
          className: 'ml-4 mr-4',
          subtitle: '各类非单作品链接分别独立设置，互不串台',
          children: [
            components.divider.create('divider-douyin-live', {
              description: '直播间',
              descPosition: 20
            }),
            components.checkbox.group('live:sendContent', {
              label: '直播间发送内容',
              description: '独立控制直播间链接，不再受图集或视频设置影响',
              orientation: 'horizontal',
              defaultValue: live.sendContent,
              isDisabled: disabledAll,
              checkbox: [
                components.checkbox.create('live:sendContent:info', { label: '直播间信息卡', value: 'info' }),
                components.checkbox.create('live:sendContent:record', { label: '录制直播片段', value: 'record' })
              ]
            }),
            components.radio.group('live:quality', {
              label: '直播清晰度',
              description: '录制直播片段时的拉流清晰度，auto 优先最高可用清晰度并自动回退',
              orientation: 'horizontal',
              defaultValue: live.quality,
              isDisabled: liveRecordDisabled,
              radio: [
                components.radio.create('live:quality:auto', { label: '自动', value: 'auto' }),
                components.radio.create('live:quality:FULL_HD1', { label: '超清', value: 'FULL_HD1' }),
                components.radio.create('live:quality:HD1', { label: '高清', value: 'HD1' }),
                components.radio.create('live:quality:SD1', { label: '标清', value: 'SD1' }),
                components.radio.create('live:quality:SD2', { label: '流畅', value: 'SD2' })
              ]
            }),
            components.input.number('live:recordSeconds', {
              label: '直播录制时长（秒）',
              description: '勾选「录制直播片段」后生效，范围 1–120 秒',
              defaultValue: live.recordSeconds.toString(),
              isDisabled: liveRecordDisabled,
              rules: [{ min: 1, max: 120 }]
            }),
            components.divider.create('divider-douyin-mix', {
              description: '合集 / 短剧、音乐与用户主页',
              descPosition: 20
            }),
            components.radio.group('mix:mode', {
              label: '合集 / 短剧解析方式',
              orientation: 'horizontal',
              defaultValue: mix.mode,
              isDisabled: disabledAll,
              radio: [
                components.radio.create('mix:mode:select', {
                  label: '海报并支持分页选集',
                  value: 'select',
                  description: '发送海报后可回复集数继续解析对应单集'
                }),
                components.radio.create('mix:mode:poster', {
                  label: '仅发送首张海报',
                  value: 'poster',
                  description: '只发静态剧集列表海报，不等待选集回复'
                }),
                components.radio.create('mix:mode:off', {
                  label: '关闭',
                  value: 'off',
                  description: '不解析合集与短剧链接'
                })
              ]
            }),
            components.checkbox.group('music:sendContent', {
              label: '音乐链接发送内容',
              orientation: 'horizontal',
              defaultValue: music.sendContent,
              isDisabled: disabledAll,
              checkbox: [
                components.checkbox.create('music:sendContent:info', { label: '音乐信息卡', value: 'info' }),
                components.checkbox.create('music:sendContent:audio', { label: '音乐语音', value: 'audio' })
              ]
            }),
            components.switch.create('douyin:user:enable', {
              label: '启用用户主页解析',
              description: '解析抖音主页链接时发送作品列表卡并支持回复序号选作品',
              defaultSelected: user.enable,
              isDisabled: disabledAll
            })
          ]
        }),

        components.accordion.createItem('cfg:douyin:shared', {
          title: '文本混排防刷屏与评论详情',
          className: 'ml-4 mr-4',
          subtitle: '图集/文章文本模式自动合并转发阈值，以及视频/图集/文章共用评论参数',
          children: [
            components.divider.create('divider-douyin-text-forward', {
              description: '文本模式防刷屏',
              descPosition: 20
            }),
            components.input.number('textForward:maxImages', {
              label: '自动合并转发图片阈值',
              description: '图集或文章文本模式下，图片超过该数量自动包成合并转发消息（0 为不按图数触发，默认 3）',
              defaultValue: textForward.maxImages.toString(),
              isDisabled: textForwardDisabled,
              rules: [{ min: 0, max: 100 }]
            }),
            components.input.number('textForward:maxChars', {
              label: '自动合并转发字数阈值',
              description: '图集或文章文本模式下，文字超过该字数自动包成合并转发消息（0 为不按字数触发，默认 300）',
              defaultValue: textForward.maxChars.toString(),
              isDisabled: textForwardDisabled,
              rules: [{ min: 0, max: 20000 }]
            }),
            components.divider.create('divider-douyin-comment', {
              description: '评论详情',
              descPosition: 20
            }),
            components.input.number('comment:limit', {
              label: '评论解析数量',
              description: '视频、图集或文章开启评论列表时生效',
              defaultValue: comment.limit.toString(),
              rules: [{ min: 1 }],
              isDisabled: commentsDisabled
            }),
            components.input.number('comment:subLimit', {
              label: '次级评论解析数量',
              description: '每条评论最多请求的次级评论数量（1–20）',
              defaultValue: comment.subLimit.toString(),
              rules: [{ min: 1, max: 20 }],
              isDisabled: commentsDisabled
            }),
            components.switch.create('douyin:comment:collectImages', {
              label: '收集评论区图片',
              description: '开启后收集评论区图片，以合并转发形式返回',
              defaultSelected: comment.collectImages,
              isDisabled: commentsDisabled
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
              defaultSelected: dy.push.switch,
              color: 'warning'
            }),
            components.radio.group('push:permission', {
              label: '谁可以设置推送',
              description: '修改后需重启',
              orientation: 'horizontal',
              defaultValue: dy.push.permission,
              isDisabled: !dy.push.switch,
              color: 'warning',
              radio: [
                components.radio.create('push:permission:radio-1', { label: '所有人', value: 'all' }),
                components.radio.create('push:permission:radio-2', { label: '管理员', value: 'admin' }),
                components.radio.create('push:permission:radio-3', { label: '主人', value: 'master' }),
                components.radio.create('push:permission:radio-4', { label: '群主', value: 'group.owner' }),
                components.radio.create('push:permission:radio-5', { label: '群管理员', value: 'group.admin' })
              ]
            }),
            components.input.string('push:cron', {
              label: '定时任务表达式',
              description: '定时推送的时间，格式为 cron 表达式（默认每十分钟执行一次）；修改后需重启',
              defaultValue: dy.push.cron,
              color: 'warning',
              isDisabled: !dy.push.switch
            }),
            components.input.number('push:jitterSeconds', {
              label: '随机延迟上限（秒）',
              description: 'cron 触发后在 0 到该秒数之间随机等待再推送，0 为关闭；设置过大可能导致下一轮任务被跳过',
              defaultValue: String(dy.push.jitterSeconds ?? 0),
              color: 'warning',
              isDisabled: !dy.push.switch,
              rules: [{ min: 0, max: 3600 }]
            }),
            components.divider.create('divider-douyin-push-content', {
              description: '推送内容与画质',
              descPosition: 20
            }),
            components.switch.create('douyin:push:parsedynamic', {
              label: '作品解析',
              description: '触发推送时是否一同解析该作品',
              defaultSelected: dy.push.parsedynamic,
              color: 'warning',
              isDisabled: !dy.push.switch
            }),
            components.radio.group('push:shareType', {
              label: '推送图二维码的类型',
              orientation: 'horizontal',
              defaultValue: dy.push.shareType,
              color: 'warning',
              isDisabled: !dy.push.switch,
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
              description: '推送解析时解析视频的分辨率偏好',
              orientation: 'horizontal',
              defaultValue: dy.push.pushVideoQuality.toString(),
              isDisabled: !dy.push.switch,
              color: 'warning',
              radio: [
                components.radio.create('push:pushVideoQuality:radio-1', {
                  label: '自动选择',
                  value: 'adapt',
                  description: '根据「视频体积上限（MB）」自动选择分辨率进行下载'
                }),
                components.radio.create('push:pushVideoQuality:radio-2', { label: '标清 540p', value: '540p' }),
                components.radio.create('push:pushVideoQuality:radio-3', { label: '高清 720p', value: '720p' }),
                components.radio.create('push:pushVideoQuality:radio-4', { label: '高清 1080p', value: '1080p' }),
                components.radio.create('push:pushVideoQuality:radio-5', { label: '超清 2k', value: '2k' }),
                components.radio.create('push:pushVideoQuality:radio-6', { label: '超清 4k', value: '4k' })
              ]
            }),
            components.input.number('push:pushMaxAutoVideoSize', {
              label: '视频体积上限（MB）',
              color: 'warning',
              description: '推送解析时根据该值自动选择分辨率进行下载。仅在「画质偏好」为「自动选择」时生效',
              defaultValue: dy.push.pushMaxAutoVideoSize.toString(),
              isDisabled: dy.push.pushVideoQuality !== 'adapt' || !dy.push.switch,
              rules: [{ min: 1, max: 20000 }]
            })
          ]
        })
      ]
    })
  ]
}
