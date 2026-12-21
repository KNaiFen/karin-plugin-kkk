/**
 * 抖音配置 Schema
 */
import type { SectionSchema } from './schema'
import { $includes, $ne, $not, $or } from './schema'

const mediaDisabled = $or($not('switch'), $not($includes('nonVideo.sendContent', 'media')))
const commentsDisabled = $or($not('switch'), $not($or($includes('sendContent', 'comment'), $includes('nonVideo.sendContent', 'comment'))))

export const douyinConfigSchema: SectionSchema = {
  key: 'douyin',
  title: '抖音',
  subtitle: '此处为抖音相关的用户偏好设置',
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
      label: '解析抖音分享口令',
      description: '免签匿名解析抖音分享口令，需同时开启抖音解析',
      disabled: $not('switch')
    },
    { type: 'divider', title: '视频解析设置' },
    {
      key: 'sendContent',
      type: 'checkbox',
      label: '视频发送内容',
      description: '仅控制视频作品；留空时不发送这些内容',
      orientation: 'horizontal',
      disabled: $not('switch'),
      options: [
        { label: '视频信息', value: 'info' },
        { label: '评论列表', value: 'comment' },
        { label: '视频文件', value: 'video' }
      ]
    },
    {
      key: 'videoInfoMode',
      type: 'radio',
      label: '视频信息返回形式',
      disabled: $not('switch'),
      options: [
        { label: '图片模式', value: 'image' },
        { label: '文本模式', value: 'text' }
      ]
    },
    {
      key: 'displayContent',
      type: 'checkbox',
      label: '视频信息的内容',
      description: '若什么都不选，则不会返回任何视频相关信息',
      orientation: 'horizontal',
      disabled: $or($not('switch'), $ne('videoInfoMode', 'text')),
      options: [
        { label: '封面', value: 'cover' },
        { label: '标题', value: 'title' },
        { label: '作者', value: 'author' },
        { label: '视频统计信息', value: 'stats' }
      ]
    },
    {
      key: 'longTitleFullText',
      type: 'switch',
      label: '长标题发送全文',
      description: '视频标题超过阈值时独立发送全文，图片模式渲染全文卡，文本模式直接发送全文',
      disabled: $not('switch')
    },
    {
      key: 'longTitleFullTextThreshold',
      type: 'input',
      inputType: 'number',
      label: '长标题触发字数',
      description: '按 Unicode 字素计算，标题长度大于该值时触发，默认 25',
      disabled: $or($not('switch'), $not('longTitleFullText')),
      rules: [{ min: 1, max: 10000 }]
    },
    { type: 'divider', title: '纯链接补发标题' },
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
    { type: 'divider', title: '视频画质' },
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
    { type: 'divider', title: '图文、文章与其他内容设置' },
    {
      key: 'nonVideo.sendContent',
      type: 'checkbox',
      label: '非视频发送内容',
      orientation: 'horizontal',
      disabled: $not('switch'),
      options: [
        { label: '信息与正文', value: 'info', description: '图文信息、文章正文、主页作品列表、合集海报、音乐和直播间信息' },
        { label: '媒体与选集', value: 'media', description: '图文原图与 Live Photo、图文背景音频、音乐语音、直播片段及合集分页选集' },
        { label: '评论列表', value: 'comment', description: '图文和文章评论' }
      ]
    },
    {
      key: 'nonVideo.infoMode',
      type: 'radio',
      label: '图文信息与文章正文返回形式',
      disabled: $not('switch'),
      options: [
        { label: '图片模式', value: 'image' },
        { label: '文本模式', value: 'text' }
      ]
    },
    {
      key: 'nonVideo.displayContent',
      type: 'checkbox',
      label: '文本模式显示内容',
      description: '适用于图文信息与文章正文，留空时不发送',
      orientation: 'horizontal',
      disabled: $or($not('switch'), $ne('nonVideo.infoMode', 'text')),
      options: [
        { label: '封面', value: 'cover' },
        { label: '标题', value: 'title' },
        { label: '作者', value: 'author' },
        { label: '统计信息', value: 'stats' }
      ]
    },
    {
      key: 'nonVideo.longTitleFullText',
      type: 'switch',
      label: '图文长标题发送全文',
      description: '图集或图文标题超过阈值时独立发送全文',
      disabled: $not('switch')
    },
    {
      key: 'nonVideo.longTitleFullTextThreshold',
      type: 'input',
      inputType: 'number',
      label: '图文长标题触发字数',
      description: '按 Unicode 字素计算，标题长度大于该值时触发，默认 25',
      disabled: $or($not('switch'), $not('nonVideo.longTitleFullText')),
      rules: [{ min: 1, max: 10000 }]
    },
    {
      key: 'sendGraphicBgm',
      type: 'switch',
      label: '发送图文背景音频（语音）',
      description: '发送图文媒体时可额外发送背景音乐，不影响 Live Photo 合成视频的配乐',
      disabled: mediaDisabled
    },
    {
      key: 'liveQuality',
      type: 'radio',
      label: '直播清晰度',
      description: '抖音直播拉流清晰度，auto 会优先选择最高可用清晰度，不可用时自动回退',
      orientation: 'horizontal',
      disabled: mediaDisabled,
      options: [
        { label: '自动', value: 'auto' },
        { label: '超清', value: 'FULL_HD1' },
        { label: '高清', value: 'HD1' },
        { label: '标清', value: 'SD1' },
        { label: '流畅', value: 'SD2' }
      ]
    },
    {
      key: 'liveRecordSeconds',
      type: 'input',
      inputType: 'number',
      label: '直播录制时长（秒）',
      description: '启用「媒体与选集」后，解析正在直播的房间时录制片段的时长',
      disabled: mediaDisabled,
      rules: [{ min: 1, max: 120 }]
    },
    { type: 'divider', title: 'Live 图配乐' },
    {
      key: 'liveImageMergeMode',
      type: 'radio',
      label: '合辑 Live 图 BGM 合并方式',
      orientation: 'horizontal',
      disabled: mediaDisabled,
      options: [
        { label: '连续', value: 'continuous', description: 'BGM 接续播放，结束后自动循环' },
        { label: '独立', value: 'independent', description: '每张图 BGM 从头开始' }
      ]
    },
    { type: 'divider', title: '评论详情' },
    {
      key: 'numcomment',
      type: 'input',
      inputType: 'number',
      label: '评论解析数量',
      disabled: commentsDisabled,
      rules: [{ min: 1 }]
    },
    {
      key: 'subCommentLimit',
      type: 'input',
      inputType: 'number',
      label: '次级评论解析数量',
      description: '每条评论最多请求的次级评论数量',
      disabled: commentsDisabled,
      rules: [{ min: 1, max: 20 }]
    },
    {
      key: 'commentImageCollection',
      type: 'switch',
      label: '是否收集评论区的图片',
      description: '开启后将收集评论区的图片，以合并转发的形式返回',
      disabled: commentsDisabled
    },
    { type: 'divider', title: '弹幕烧录与扫码权限' },
    { type: 'divider', title: '弹幕烧录' },
    {
      key: 'burnDanmaku',
      type: 'switch',
      label: '弹幕烧录',
      description: '将弹幕硬编码到视频画面中。开启后视频需要重新编码，耗时较长',
      disabled: $not('switch')
    },
    {
      key: 'danmakuArea',
      type: 'radio',
      label: '弹幕显示区域',
      description: '限制弹幕范围，避免遮挡视频主体',
      orientation: 'horizontal',
      disabled: $or($not('switch'), $not('burnDanmaku')),
      options: [
        { label: '1/4 屏', value: 0.25 },
        { label: '半屏', value: 0.5 },
        { label: '3/4 屏', value: 0.75 },
        { label: '全屏', value: 1 }
      ]
    },
    {
      key: 'danmakuFontSize',
      type: 'radio',
      label: '弹幕字号',
      description: '弹幕文字大小',
      orientation: 'horizontal',
      disabled: $or($not('switch'), $not('burnDanmaku')),
      options: [
        { label: '小', value: 'small' },
        { label: '中', value: 'medium' },
        { label: '大', value: 'large' }
      ]
    },
    {
      key: 'danmakuOpacity',
      type: 'input',
      inputType: 'number',
      label: '弹幕透明度',
      description: '0为完全透明，100为完全不透明，推荐70',
      disabled: $or($not('switch'), $not('burnDanmaku')),
      rules: [{ min: 0, max: 100 }]
    },
    {
      key: 'verticalMode',
      type: 'radio',
      label: '竖屏适配',
      description: '针对横屏视频，模拟手机端竖屏观看体验，视频居中显示，上下黑边区域用于展示弹幕',
      orientation: 'horizontal',
      disabled: $or($not('switch'), $not('burnDanmaku')),
      options: [
        { label: '关闭', value: 'off', description: '保持原始比例，不做转换' },
        { label: '智能', value: 'standard', description: '仅对宽高比 ≥1.7 的横屏视频生效' },
        { label: '强制 9:16', value: 'force', description: '所有视频统一转为竖屏' }
      ]
    },
    {
      key: 'videoCodec',
      type: 'radio',
      label: '视频编码格式',
      description: '烧录弹幕后的视频编码格式',
      orientation: 'horizontal',
      disabled: $or($not('switch'), $not('burnDanmaku')),
      options: [
        { label: 'H.264', value: 'h264' },
        { label: 'H.265', value: 'h265' },
        { label: 'AV1', value: 'av1' }
      ]
    },
    { type: 'divider', title: '登录权限' },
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
      description: 'cron触发后在 0 到该秒数之间随机等待再推送，0 为关闭；设置过大可能导致下一轮任务被跳过',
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
      description: '推送解析时解析视频的分辨率偏好。',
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
      description: '推送解析时根据该值自动选择分辨率进行下载。仅在「画质偏好」 为 "自动选择" 时生效',
      disabled: $or($not('push.switch'), $ne('push.pushVideoQuality', 'adapt')),
      color: 'warning',
      rules: [{ min: 1, max: 20000 }]
    }
  ]
}
