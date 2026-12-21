import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import DouyinArticleWork from '../../template/src/components/platforms/douyin/ArticleWork'
import { normalizeDouyinArticleContent } from '../src/platform/douyin/articleContent'
import { buildDouyinHtmlWorkFromAwemeDetail, buildDouyinWorkResultFromHtmlWork, mergeDouyinWorkResults, parseDouyinHtmlWork } from '../src/platform/douyin/html'

const state = vi.hoisted(() => ({
  fetchDouyinOneWork: vi.fn(),
  getDouyinID: vi.fn(),
  logger: {
    warn: vi.fn(),
    info: vi.fn(),
    debug: vi.fn(),
    error: vi.fn()
  }
}))

vi.mock('node-karin', () => ({
  logger: state.logger
}))

vi.mock('@ikenxuan/amagi', () => ({
  DynamicType: {
    AV: 'DYNAMIC_TYPE_AV'
  }
}))

vi.mock('@/module', () => ({
  baseHeaders: {
    'User-Agent': 'Unit Test UA'
  }
}))

vi.mock('@/module/utils/Config', () => ({
  Config: {
    cookies: {
      bilibili: '',
      douyin: '',
      heybox: '',
      zhihu: ''
    }
  }
}))

vi.mock('@/module/utils/amagiClient', () => ({
  amagiClient: {
    douyin: {
      fetcher: {
        fetchUserProfile: vi.fn(),
        fetchLiveRoomInfo: vi.fn()
      }
    }
  }
}))

vi.mock('@/platform/heybox/api', () => ({
  fetchHeyboxDetail: vi.fn()
}))

vi.mock('@/platform/tieba/api', () => ({
  getTiebaContentText: vi.fn(),
  getTiebaPostDetail: vi.fn(),
  tiebaMediaHeaders: vi.fn(() => ({}))
}))

vi.mock('@/platform/tiktok/api', () => ({
  fetchTikTokVideoDetail: vi.fn()
}))

vi.mock('@/platform/weibo/api', () => ({
  fetchWeiboDetail: vi.fn()
}))

vi.mock('@/platform/weibo/summaryBlocks', () => ({
  buildWeiboShowCard: vi.fn(),
  buildWeiboStatusCard: vi.fn(),
  pickPrimaryVideo: vi.fn()
}))

vi.mock('@/platform/x/api', () => ({
  fetchXDetail: vi.fn()
}))

vi.mock('@/platform/x/summaryBlocks', () => ({
  buildXExternalPostCard: vi.fn(),
  pickPrimaryVideo: vi.fn()
}))

vi.mock('@/platform/xiaohongshu/xiaohongshu', () => ({
  xiaohongshuProcessVideos: vi.fn()
}))

vi.mock('@/platform/zhihu/api', () => ({
  fetchZhihuDetail: vi.fn()
}))

vi.mock('@/platform/bilibili', () => ({
  getBilibiliID: vi.fn()
}))

vi.mock('@/platform/douyin', () => ({
  getDouyinID: (...args: unknown[]) => state.getDouyinID(...args),
  fetchDouyinOneWork: (...args: unknown[]) => state.fetchDouyinOneWork(...args)
}))

vi.mock('@/platform/kuaishou', () => ({
  fetchKuaishouData: vi.fn(),
  getKuaishouID: vi.fn()
}))

vi.mock('@/platform/heybox', () => ({
  getHeyboxID: vi.fn()
}))

vi.mock('@/platform/tieba', () => ({
  getTiebaID: vi.fn()
}))

vi.mock('@/platform/tiktok', () => ({
  getTikTokID: vi.fn()
}))

vi.mock('@/platform/wechat', () => ({
  getWechatID: vi.fn(),
  fetchWechatArticleDetail: vi.fn()
}))

vi.mock('@/platform/weibo', () => ({
  getWeiboID: vi.fn()
}))

vi.mock('@/platform/x', () => ({
  getXID: vi.fn()
}))

vi.mock('@/platform/xiaohongshu', () => ({
  getXiaohongshuID: vi.fn()
}))

vi.mock('@/platform/zhihu', () => ({
  getZhihuID: vi.fn()
}))

vi.mock('@/module/summaryParse/bilibiliSubtitles', () => ({
  fetchBilibiliSubtitleReferences: vi.fn(async () => [])
}))

const { resolveDouyinParsedPost, resolveDouyinParsedPostFromWorkData } = await import('../src/platform/resolveParsedPost')

const createArticleWorkData = (overrides: Partial<any> = {}) => ({
  data: {
    aweme_detail: {
      aweme_id: 'article-123',
      aweme_type: 163,
      desc: '文章描述回退',
      preview_title: '文章预览标题',
      share_url: 'https://www.douyin.com/note/article-123',
      statistics: {
        digg_count: 1,
        comment_count: 2,
        collect_count: 3,
        share_count: 4
      },
      author: {
        nickname: '作者甲',
        avatar_thumb: {
          url_list: ['https://example.com/avatar.jpg']
        }
      },
      article_info: {
        article_title: '文章标题',
        article_content: JSON.stringify({ markdown: '文章正文' }),
        fe_data: JSON.stringify({
          image_list: [
            { url: 'https://example.com/article-1.jpg' }
          ]
        })
      },
      ...overrides
    }
  }
})

const createFetchDouyinOneWorkResult = (overrides: Partial<any> = {}) => ({
  htmlWork: {
    awemeId: 'article-123',
    subtype: 'article'
  },
  workData: createArticleWorkData(overrides),
  source: 'html',
  enrichment: null
})

describe('resolveDouyinParsedPost article fallback', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    state.getDouyinID.mockResolvedValue({
      aweme_id: 'article-123'
    })
    state.fetchDouyinOneWork.mockResolvedValue(createFetchDouyinOneWorkResult())
  })

  it('renders HTML fallback article images at their high-quality URLs and retains the full body after merging incomplete API data', async () => {
    const awemeId = '7720176174617365786'
    const url = 'https://www.douyin.com/article/' + awemeId
    const detailUrl = (name: string) => 'https://example.com/' + name + '.jpg'
    const first = {
      high_image_url: detailUrl('high-first'),
      origin_image_url: detailUrl('origin-first'),
      markdown_url: detailUrl('markdown-first')
    }
    const second = {
      high_image_url: detailUrl('high-second'),
      origin_image_url: detailUrl('origin-second'),
      markdown_url: detailUrl('markdown-second')
    }
    const markdown = '文章首段\n\n![图片描述](' + first.markdown_url + ' width=1200 height=800)\n\n' +
      '![第二张图片](' + second.markdown_url + ' width=600 height=900)'
    const articleContent = {
      markdown, head_poster_list: { url_list: [detailUrl('content-poster')] }
    }
    const feData = {
      image_list: [first, second],
      head_poster_list: { url_list: [detailUrl('cover')] },
      pre_cover: detailUrl('pre-cover'),
      read_time: 3
    }
    const articleInfo = {
      article_title: '文章标题',
      article_content: JSON.stringify(articleContent),
      fe_data: JSON.stringify(feData)
    }
    const item = { aweme_id: awemeId, aweme_type: 163, desc: '分享摘要', article_info: articleInfo }
    const loader = { loaderData: { 'article_(id)/page': { aweme_detail: item } } }
    const context = { url, awemeId, typeHint: 'article' } as const
    const direct = buildDouyinHtmlWorkFromAwemeDetail(item, context)
    const html = parseDouyinHtmlWork('<script>window._ROUTER_DATA = ' + JSON.stringify(loader) + '</script>', context)
    expect(html.article).toEqual(direct?.article)
    expect(html.article?.images).toEqual([{ url: first.high_image_url }, { url: second.high_image_url }])
    const base = buildDouyinWorkResultFromHtmlWork(html)
    expect(base.data.aweme_detail.article_info).toEqual(articleInfo)

    const api = buildDouyinWorkResultFromHtmlWork({
      ...html,
      article: {
        ...html.article!,
        rawArticleContent: '{}',
        rawFeData: JSON.stringify({ image_list: [first], read_time: 0, head_poster_list: { url_list: [] }, pre_cover: '' })
      }
    })
    const merged = mergeDouyinWorkResults(base, api)
    const detail = merged.data.aweme_detail
    expect(JSON.parse(detail.article_info!.article_content)).toEqual(articleContent)
    expect(JSON.parse(detail.article_info!.fe_data)).toEqual(feData)
    const urlOnly = buildDouyinWorkResultFromHtmlWork({
      ...html,
      article: { ...html.article!, rawFeData: undefined }
    })
    expect(JSON.parse(mergeDouyinWorkResults(base, urlOnly).data.aweme_detail.article_info!.fe_data)).toEqual(feData)

    const article = normalizeDouyinArticleContent(detail)
    expect(article.readTime).toBe(3)
    expect(article.coverUrl).toBe(feData.head_poster_list.url_list[0])
    const rendered = renderToStaticMarkup(createElement(DouyinArticleWork, { data: {
      title: article.title, markdown: article.markdownOrText, images: article.images, cover_url: article.coverUrl,
      read_time: article.readTime, create_time: '2026-12-21', avater_url: '', username: '作者',
      dianzan: '0', pinglun: '0', shouchang: '0', share: '0', 抖音号: '', 获赞: '0', 关注: '0', 粉丝: '0', share_url: url
    } }))
    expect(rendered).toContain('阅读 3 分钟')
    expect(rendered).toContain('src="' + first.high_image_url + '" alt="图片描述"')
    expect(rendered).toContain('src="' + second.high_image_url + '" alt="第二张图片"')
    expect(rendered).not.toContain('src="' + first.markdown_url + '"')

    const post = await resolveDouyinParsedPostFromWorkData(url, merged, { type: 'one_work', aweme_id: awemeId })
    expect(post.summary).toBe(markdown)
    expect(post.images).toEqual([{ url: first.high_image_url }, { url: second.high_image_url }])
    expect(post.contentBlocks.filter(block => block.type === 'image').map(block => block.url)).toEqual(post.images.map(image => image.url))
  })

  it('falls back to description text when article_content is dirty json', async () => {
    state.fetchDouyinOneWork.mockResolvedValueOnce(createFetchDouyinOneWorkResult({
      article_info: {
        article_title: '文章标题',
        article_content: '{bad json',
        fe_data: JSON.stringify({
          image_list: [
            { url: 'https://example.com/article-1.jpg' }
          ]
        })
      }
    }))

    const result = await resolveDouyinParsedPost('https://v.douyin.com/article')

    expect(result).toMatchObject({
      platform: 'douyin',
      subtype: 'article',
      title: '文章标题',
      summary: '文章描述回退'
    })
    expect(result.contentBlocks).toEqual([
      { type: 'text', text: '文章描述回退' },
      { type: 'image', url: 'https://example.com/article-1.jpg', alt: '文章图片' }
    ])
    expect(state.logger.warn).toHaveBeenCalledWith(expect.stringContaining('抖音文章字段解析失败'))
  })

  it('keeps article parsing successful when fe_data is dirty json', async () => {
    state.fetchDouyinOneWork.mockResolvedValueOnce(createFetchDouyinOneWorkResult({
      article_info: {
        article_title: '文章标题',
        article_content: JSON.stringify({ markdown: '文章正文' }),
        fe_data: '{bad json'
      }
    }))

    const result = await resolveDouyinParsedPost('https://v.douyin.com/article')

    expect(result).toMatchObject({
      platform: 'douyin',
      subtype: 'article',
      title: '文章标题',
      summary: '文章正文'
    })
    expect(result.images).toEqual([])
    expect(result.contentBlocks).toEqual([
      { type: 'text', text: '文章正文' }
    ])
    expect(state.logger.warn).toHaveBeenCalledWith(expect.stringContaining('抖音文章字段解析失败'))
  })

  it('falls back to article head poster when image_list is empty', async () => {
    state.fetchDouyinOneWork.mockResolvedValueOnce(createFetchDouyinOneWorkResult({
      article_info: {
        article_title: '文章标题',
        article_content: JSON.stringify({
          markdown: '文章正文',
          head_poster_list: {
            url_list: ['https://example.com/article-head-from-content.jpg']
          }
        }),
        fe_data: JSON.stringify({
          image_list: [],
          head_poster_list: {
            url_list: ['https://example.com/article-head.jpg']
          }
        })
      }
    }))

    const result = await resolveDouyinParsedPost('https://v.douyin.com/article')

    expect(result.images).toEqual([
      { url: 'https://example.com/article-head.jpg' }
    ])
    expect(result.contentBlocks).toEqual([
      { type: 'text', text: '文章正文' },
      { type: 'image', url: 'https://example.com/article-head.jpg', alt: '文章图片' }
    ])
  })

  it('falls back to plain article_content text when markdown json is unavailable', async () => {
    state.fetchDouyinOneWork.mockResolvedValueOnce(createFetchDouyinOneWorkResult({
      desc: '文章描述回退',
      article_info: {
        article_title: '文章标题',
        article_content: '纯文本正文内容',
        fe_data: JSON.stringify({
          image_list: [
            { url: 'https://example.com/article-1.jpg' }
          ]
        })
      }
    }))

    const result = await resolveDouyinParsedPost('https://v.douyin.com/article')

    expect(result).toMatchObject({
      platform: 'douyin',
      subtype: 'article',
      title: '文章标题',
      summary: '纯文本正文内容'
    })
    expect(result.contentBlocks).toEqual([
      { type: 'text', text: '纯文本正文内容' },
      { type: 'image', url: 'https://example.com/article-1.jpg', alt: '文章图片' }
    ])
  })
})
