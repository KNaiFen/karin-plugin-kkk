/**
 * 抖音配置 Schema
 */
import type { SectionSchema } from './schema'
import { $includes, $ne, $not, $or } from './schema'

const videoMediaDisabled = $or($not('switch'), $not($includes('video.sendContent', 'video')))
const videoDanmakuDisabled = $or(videoMediaDisabled, $not('video.danmaku.burn'))
const galleryMediaDisabled = $or($not('switch'), $not($includes('gallery.sendContent', 'images')))
const liveRecordDisabled = $or($not('switch'), $not($includes('live.sendContent', 'record')))
const commentsDisabled = $or(
  $not('switch'),
  $not($or(
    $includes('video.sendContent', 'comment'),
    $includes('gallery.sendContent', 'comment'),
    $includes('article.sendContent', 'comment')
  ))
)
const textForwardDisabled = $or(
  $not('switch'),
  $not($or(
    $ne('gallery.infoMode', 'image'),
    $ne('article.infoMode', 'image')
  ))
)

export const douyinConfigSchema: SectionSchema = {
  key: 'douyin',
  title: '抖音',
  subtitle: '按作品类型独立配置抖音解析、展示形式、防刷屏转发与定时推送',
  fields: [
    { type: 'divider', title: '基础解析' },
    {
      key: 'switch',
      type: 'switch',
      label: '解析开关',
      description: '抖音解析开关，此开关为单独开关'
    },
    {
      key: 'shareCommandParse',
      type: 'switch',
      label: '解析分享口令',
      description: '免签匿名解析抖音视频、图文与文章分享口令，需同时开启抖音解析',
      disabled: $not('switch')
    },
    {
      key: 'plainTitleReply.switch',
      type: 'switch',
      label: '纯链接补发标题',
      description: '消息内容只有抖音链接时，解析成功后额外发送「【抖音】作者：标题」',
      disabled: $not('switch')
    },
    {
      key: 'plainTitleReply.types',
      type: 'checkbox',
      label: '补发标题触发类型',
      description: '选择哪些抖音内容类型在纯链接解析成功后补发标题',
      orientation: 'horizontal',
      disabled: $or($not('switch'), $not('plainTitleReply.switch')),
      options: [
        { label: '视频', value: 'video' },
        { label: '图集图文', value: 'image' },
        { label: '文章', value: 'article' },
        { label: '直播', value: 'live' }
      ]
    },
    {
      key: 'loginPerm',
      type: 'radio',
      label: '谁可以触发扫码登录',
      description: '修改后需重启',
      orientation: 'horizontal',
      options: [
        { label: '所有人', value: 'all' },
        { label: '管理员', value: 'admin' },
        { label: '主人', value: 'master' },
        { label: '群主', value: 'group.owner' },
        { label: '群管理员', value: 'group.admin' }
      ]
    },

    { type: 'divider', title: '视频解析' },
    {
      key: 'video.sendContent',
      type: 'checkbox',
      label: '视频发送内容',
      description: '仅控制视频作品；留空时不发送这些内容',
      orientation: 'horizontal',
      disabled: $not('switch'),
      options: [
        { label: '视频信息', value: 'info' },
        { label: '视频文件', value: 'video' },
        { label: '评论列表', value: 'comment' }
      ]
    },
    {
      key: 'video.infoMode',
      type: 'radio',
      label: '视频信息展示形式',
      orientation: 'horizontal',
      disabled: $not('switch'),
      options: [
        { label: '图片模式', value: 'image', description: '渲染视频信息卡片' },
        { label: '文本模式', value: 'text', description: '以纯文本与封面发送' }
      ]
    },
    {
      key: 'video.textFields',
      type: 'checkbox',
      label: '文本模式显示字段',
      description: '仅视频信息为文本模式时生效，留空时不发送普通视频信息',
      orientation: 'horizontal',
      disabled: $or($not('switch'), $ne('video.infoMode', 'text')),
      options: [
        { label: '封面', value: 'cover' },
        { label: '标题', value: 'title' },
        { label: '作者', value: 'author' },
        { label: '统计信息', value: 'stats' }
      ]
    },
    {
      key: 'video.longTitleFullText',
      type: 'switch',
      label: '长文案自动发全文',
      description: '视频标题超过阈值时发完整文案（图片模式发全文卡，文本模式发全文）；已勾选视频信息时替代信息卡，未勾选时也会单独补发',
      disabled: $not('switch')
    },
    {
      key: 'video.longTitleThreshold',
      type: 'input',
      inputType: 'number',
      label: '长文案触发字数',
      description: '按 Unicode 字素计算，标题长度大于该值时触发，默认 25',
      disabled: $or($not('switch'), $not('video.longTitleFullText')),
      rules: [{ min: 1, max: 10000 }]
    },
    {
      key: 'video.quality',
      type: 'radio',
      label: '视频画质偏好',
      description: '解析视频的分辨率偏好',
      orientation: 'horizontal',
      disabled: videoMediaDisabled,
      options: [
        { label: '自动选择', value: 'adapt', description: '根据「自动画质体积上限」自动选择分辨率' },
        { label: '标清 540p', value: '540p' },
        { label: '高清 720p', value: '720p' },
        { label: '高清 1080p', value: '1080p' },
        { label: '超清 2k', value: '2k' },
        { label: '超清 4k', value: '4k' }
      ]
    },
    {
      key: 'video.maxAutoSize',
      type: 'input',
      inputType: 'number',
      label: '自动画质体积上限（MB）',
      description: '仅在视频画质偏好为「自动选择」时生效',
      disabled: $or(videoMediaDisabled, $ne('video.quality', 'adapt')),
      rules: [{ min: 1, max: 20000 }]
    },
    { type: 'divider', title: '视频弹幕烧录（进阶）' },
    {
      key: 'video.danmaku.burn',
      type: 'switch',
      label: '默认烧录弹幕',
      description: '将弹幕硬编码到视频画面中；需要重新编码视频，耗时较长',
      disabled: videoMediaDisabled
    },
    {
      key: 'video.danmaku.area',
      type: 'radio',
      label: '弹幕显示区域',
      description: '限制弹幕范围，避免遮挡视频主体',
      orientation: 'horizontal',
      disabled: videoDanmakuDisabled,
      options: [
        { label: '1/4 屏', value: 0.25 },
        { label: '半屏', value: 0.5 },
        { label: '3/4 屏', value: 0.75 },
        { label: '全屏', value: 1 }
      ]
    },
    {
      key: 'video.danmaku.fontSize',
      type: 'radio',
      label: '弹幕字号',
      orientation: 'horizontal',
      disabled: videoDanmakuDisabled,
      options: [
        { label: '小', value: 'small' },
        { label: '中', value: 'medium' },
        { label: '大', value: 'large' }
      ]
    },
    {
      key: 'video.danmaku.opacity',
      type: 'input',
      inputType: 'number',
      label: '弹幕透明度',
      description: '0 为完全透明，100 为完全不透明，推荐 70',
      disabled: videoDanmakuDisabled,
      rules: [{ min: 0, max: 100 }]
    },
    {
      key: 'video.danmaku.verticalMode',
      type: 'radio',
      label: '竖屏适配',
      description: '针对横屏视频，模拟竖屏观看体验，上下黑边区域用于展示弹幕',
      orientation: 'horizontal',
      disabled: videoDanmakuDisabled,
      options: [
        { label: '关闭', value: 'off', description: '保持原始比例' },
        { label: '智能', value: 'standard', description: '仅对宽高比 ≥1.7 的横屏视频生效' },
        { label: '强制 9:16', value: 'force', description: '所有视频统一转为竖屏' }
      ]
    },
    {
      key: 'video.danmaku.codec',
      type: 'radio',
      label: '烧录视频编码格式',
      orientation: 'horizontal',
      disabled: videoDanmakuDisabled,
      options: [
        { label: 'H.264', value: 'h264' },
        { label: 'H.265', value: 'h265' },
        { label: 'AV1', value: 'av1' }
      ]
    },

    { type: 'divider', title: '图集 / 合辑解析' },
    {
      key: 'gallery.sendContent',
      type: 'checkbox',
      label: '图集发送内容',
      description: '独立控制图集与合辑作品；勾选「原图与实况」可在图片模式下补发原图与实况图',
      orientation: 'horizontal',
      disabled: $not('switch'),
      options: [
        { label: '作品信息', value: 'info', description: '图片模式发信息卡，文本模式与原图图文混排' },
        { label: '原图与实况', value: 'images', description: '发送原图及 Live Photo 实况产物' },
        { label: '背景音乐', value: 'bgm', description: '以语音发送图集配乐，不影响实况视频配乐' },
        { label: '评论列表', value: 'comment' }
      ]
    },
    {
      key: 'gallery.infoMode',
      type: 'radio',
      label: '图集展示形式',
      orientation: 'horizontal',
      disabled: $not('switch'),
      options: [
        { label: '图片模式', value: 'image', description: '渲染信息卡（若勾选）并单独补发原图（若勾选）' },
        { label: '文本模式', value: 'text', description: '文字与原图混排发送，多图或字数超阈值自动合并转发' }
      ]
    },
    {
      key: 'gallery.textFields',
      type: 'checkbox',
      label: '文本模式显示字段',
      description: '仅图集为文本模式时生效；同时勾选「原图与实况」时不会重复发首图封面',
      orientation: 'horizontal',
      disabled: $or($not('switch'), $ne('gallery.infoMode', 'text')),
      options: [
        { label: '封面', value: 'cover' },
        { label: '标题', value: 'title' },
        { label: '作者', value: 'author' },
        { label: '统计信息', value: 'stats' }
      ]
    },
    {
      key: 'gallery.longTitleFullText',
      type: 'switch',
      label: '图集长文案自动发全文',
      description: '图集配文超过阈值时发送完整文案（图片模式发全文卡，文本模式发完整配文）',
      disabled: $not('switch')
    },
    {
      key: 'gallery.longTitleThreshold',
      type: 'input',
      inputType: 'number',
      label: '图集长文案触发字数',
      description: '按 Unicode 字素计算，配文长度大于该值时触发，默认 25',
      disabled: $or($not('switch'), $not('gallery.longTitleFullText')),
      rules: [{ min: 1, max: 10000 }]
    },
    {
      key: 'gallery.liveImageMergeMode',
      type: 'radio',
      label: '合辑 Live 图 BGM 合并方式',
      orientation: 'horizontal',
      disabled: galleryMediaDisabled,
      options: [
        { label: '连续', value: 'continuous', description: 'BGM 接续播放，结束后自动循环' },
        { label: '独立', value: 'independent', description: '每张图 BGM 从头开始' }
      ]
    },

    { type: 'divider', title: '文章解析' },
    {
      key: 'article.sendContent',
      type: 'checkbox',
      label: '文章发送内容',
      description: '独立控制抖音长文章（/article/）；勾选「补发原图」可在图片模式下额外发送高清原图',
      orientation: 'horizontal',
      disabled: $not('switch'),
      options: [
        { label: '文章正文', value: 'content', description: '图片模式渲染文章排版卡，文本模式图文混排正文与插图' },
        { label: '补发原图', value: 'images', description: '图片模式下补发文章全部原图；文本模式已内嵌原图不重复发送' },
        { label: '评论列表', value: 'comment' }
      ]
    },
    {
      key: 'article.infoMode',
      type: 'radio',
      label: '文章展示形式',
      orientation: 'horizontal',
      disabled: $not('switch'),
      options: [
        { label: '图片模式', value: 'image', description: '渲染文章排版长图卡（超长自动智能分页）' },
        { label: '文本模式', value: 'text', description: '正文与插图按原位图文混排，多图或超长自动合并转发' }
      ]
    },
    {
      key: 'article.textFields',
      type: 'checkbox',
      label: '文本模式头部字段',
      description: '仅文章为文本模式时生效，控制正文的头部信息；留空则只发正文与插图',
      orientation: 'horizontal',
      disabled: $or($not('switch'), $ne('article.infoMode', 'text')),
      options: [
        { label: '头图', value: 'cover' },
        { label: '标题', value: 'title' },
        { label: '作者', value: 'author' },
        { label: '统计信息', value: 'stats' }
      ]
    },

    { type: 'divider', title: '直播、合集、音乐与主页' },
    {
      key: 'live.sendContent',
      type: 'checkbox',
      label: '直播间发送内容',
      description: '独立控制直播间链接，不再受图集或视频设置影响',
      orientation: 'horizontal',
      disabled: $not('switch'),
      options: [
        { label: '直播间信息卡', value: 'info' },
        { label: '录制直播片段', value: 'record' }
      ]
    },
    {
      key: 'live.quality',
      type: 'radio',
      label: '直播清晰度',
      description: '录制直播片段时的拉流清晰度，auto 优先最高可用清晰度并自动回退',
      orientation: 'horizontal',
      disabled: liveRecordDisabled,
      options: [
        { label: '自动', value: 'auto' },
        { label: '超清', value: 'FULL_HD1' },
        { label: '高清', value: 'HD1' },
        { label: '标清', value: 'SD1' },
        { label: '流畅', value: 'SD2' }
      ]
    },
    {
      key: 'live.recordSeconds',
      type: 'input',
      inputType: 'number',
      label: '直播录制时长（秒）',
      description: '勾选「录制直播片段」后生效，范围 1–120 秒',
      disabled: liveRecordDisabled,
      rules: [{ min: 1, max: 120 }]
    },
    {
      key: 'mix.mode',
      type: 'radio',
      label: '合集 / 短剧解析方式',
      orientation: 'horizontal',
      disabled: $not('switch'),
      options: [
        { label: '海报并支持分页选集', value: 'select', description: '发送海报后可回复集数继续解析对应单集' },
        { label: '仅发送首张海报', value: 'poster', description: '只发静态剧集列表海报，不等待选集回复' },
        { label: '关闭', value: 'off', description: '不解析合集与短剧链接' }
      ]
    },
    {
      key: 'music.sendContent',
      type: 'checkbox',
      label: '音乐链接发送内容',
      orientation: 'horizontal',
      disabled: $not('switch'),
      options: [
        { label: '音乐信息卡', value: 'info' },
        { label: '音乐语音', value: 'audio' }
      ]
    },
    {
      key: 'user.enable',
      type: 'switch',
      label: '启用用户主页解析',
      description: '解析抖音主页链接时发送作品列表卡并支持回复序号选作品',
      disabled: $not('switch')
    },

    { type: 'divider', title: '文本混排防刷屏与评论详情' },
    {
      key: 'textForward.maxImages',
      type: 'input',
      inputType: 'number',
      label: '文本模式自动合并转发图片阈值',
      description: '图集或文章文本模式下，图片超过该数量自动包成合并转发消息（0 为不按图数触发，默认 3）',
      disabled: textForwardDisabled,
      rules: [{ min: 0, max: 100 }]
    },
    {
      key: 'textForward.maxChars',
      type: 'input',
      inputType: 'number',
      label: '文本模式自动合并转发字数阈值',
      description: '图集或文章文本模式下，文字超过该字数自动包成合并转发消息（0 为不按字数触发，默认 300）',
      disabled: textForwardDisabled,
      rules: [{ min: 0, max: 20000 }]
    },
    {
      key: 'comment.limit',
      type: 'input',
      inputType: 'number',
      label: '评论解析数量',
      description: '视频、图集或文章开启评论列表时生效',
      disabled: commentsDisabled,
      rules: [{ min: 1 }]
    },
    {
      key: 'comment.subLimit',
      type: 'input',
      inputType: 'number',
      label: '次级评论解析数量',
      description: '每条评论最多请求的次级评论数量（1–20）',
      disabled: commentsDisabled,
      rules: [{ min: 1, max: 20 }]
    },
    {
      key: 'comment.collectImages',
      type: 'switch',
      label: '收集评论区图片',
      description: '开启后收集评论区图片，以合并转发形式返回',
      disabled: commentsDisabled
    },

    { type: 'divider', title: '定时推送设置' },
    {
      key: 'push.switch',
      type: 'switch',
      label: '推送开关',
      description: '推送开关，修改后需重启；使用「#设置抖音推送 + 抖音号」配置推送列表',
      color: 'warning'
    },
    {
      key: 'push.permission',
      type: 'radio',
      label: '谁可以设置推送',
      description: '修改后需重启',
      orientation: 'horizontal',
      disabled: $not('push.switch'),
      color: 'warning',
      options: [
        { label: '所有人', value: 'all' },
        { label: '管理员', value: 'admin' },
        { label: '主人', value: 'master' },
        { label: '群主', value: 'group.owner' },
        { label: '群管理员', value: 'group.admin' }
      ]
    },
    {
      key: 'push.cron',
      type: 'input',
      inputType: 'text',
      label: '定时任务表达式',
      description: '定时推送的时间，格式为 cron 表达式（默认每十分钟执行一次）；修改后需重启',
      color: 'warning',
      disabled: $not('push.switch')
    },
    {
      key: 'push.jitterSeconds',
      type: 'input',
      inputType: 'number',
      label: '随机延迟上限（秒）',
      description: 'cron 触发后在 0 到该秒数之间随机等待再推送，0 为关闭；设置过大可能导致下一轮任务被跳过',
      color: 'warning',
      disabled: $not('push.switch'),
      rules: [{ min: 0, max: 3600 }]
    },
    { type: 'divider', title: '推送内容与画质' },
    {
      key: 'push.parsedynamic',
      type: 'switch',
      label: '作品解析',
      description: '触发推送时是否一同解析该作品',
      color: 'warning',
      disabled: $not('push.switch')
    },
    {
      key: 'push.shareType',
      type: 'radio',
      label: '推送图二维码的类型',
      orientation: 'horizontal',
      color: 'warning',
      disabled: $not('push.switch'),
      options: [
        { label: '网页链接', value: 'web', description: '识别后访问抖音官网对应的作品地址' },
        { label: '下载链接', value: 'download', description: '识别后访问无水印作品下载地址' }
      ]
    },
    {
      key: 'push.pushVideoQuality',
      type: 'radio',
      label: '画质偏好',
      description: '推送解析时解析视频的分辨率偏好',
      orientation: 'horizontal',
      disabled: $not('push.switch'),
      color: 'warning',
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
      key: 'push.pushMaxAutoVideoSize',
      type: 'input',
      inputType: 'number',
      label: '视频体积上限（MB）',
      description: '推送解析时根据该值自动选择分辨率进行下载。仅在「画质偏好」为「自动选择」时生效',
      disabled: $or($not('push.switch'), $ne('push.pushVideoQuality', 'adapt')),
      color: 'warning',
      rules: [{ min: 1, max: 20000 }]
    }
  ]
}
