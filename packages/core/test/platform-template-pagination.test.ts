import '../src/module/utils/Render/appleEmoji'

import { createRichTextDocument, renderRichTextToReact, splitUnicodeEmoji } from '@kkk/richtext'
import { Window } from 'happy-dom'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { BilibiliVideoInfo } from '../../template/src/components/platforms/bilibili/videoInfo'
import { DouyinArticleWork } from '../../template/src/components/platforms/douyin/ArticleWork'
import { DouyinVideoInfo } from '../../template/src/components/platforms/douyin/videoInfo'
import { XiaohongshuComment } from '../../template/src/components/platforms/xiaohongshu/Comment'
import { XiaohongshuNoteInfo } from '../../template/src/components/platforms/xiaohongshu/noteInfo'

const photo = 'https://example.com/cover.png'
const qrCodeDataUrl = 'data:image/png;base64,AA=='
const richText = createRichTextDocument([{ type: 'text', text: '测试内容' }])

describe('Platform template pagination', () => {
  it('keeps a Markdown image and caption inside valid phrasing markup', () => {
    const { document } = new Window()
    document.body.innerHTML = renderToStaticMarkup(createElement(DouyinArticleWork, {
      qrCodeDataUrl,
      data: {
        title: '测试文章',
        markdown: '图片前 **![测试图注](https://example.com/small.png width=200 height=100)** 图片后',
        images: [{
          markdown_url: 'https://example.com/small.png',
          high_image_url: photo,
          ai_high_image_url: photo,
          origin_image_url: photo
        }],
        read_time: 1,
        dianzan: '1',
        pinglun: '2',
        shouchang: '3',
        share: '4',
        create_time: '2026-12-11',
        avater_url: photo,
        username: '测试作者',
        抖音号: '123',
        获赞: '4',
        关注: '5',
        粉丝: '6',
        share_url: 'https://example.com/article'
      }
    }))

    const paragraph = document.querySelector('p[data-page-block]')!
    const figure = paragraph.querySelector('strong > span[data-page-avoid-split]')!
    expect(figure.querySelector('img')?.getAttribute('src')).toBe(photo)
    expect(figure.textContent).toBe('测试图注')
    expect(paragraph.textContent).toBe('图片前 测试图注 图片后')
    expect(paragraph.querySelector('div')).toBeNull()
  })

  it('在原有链接和字体样式内嵌入离线 Apple Emoji，并保留文本呈现和平台表情', () => {
    const bare = '™ © ® ❤\uFE0E ⚠\uFE0E'
    const expected = ['❤', '👩‍💻', '👍🏽', '🇨🇳']
    expect(splitUnicodeEmoji(bare)).toEqual([{ type: 'text', text: bare }])
    const { document } = new Window()
    document.body.innerHTML = renderToStaticMarkup(renderRichTextToReact(createRichTextDocument([
      { type: 'text', text: bare + ' ' + expected.join(' '), style: { link: 'https://example.com', color: 'red', fontSize: '24px' } },
      { type: 'emoji', name: '平台表情', src: photo, scale: 3 }
    ])))
    const anchor = document.querySelector('a')!
    const emojis = [...anchor.querySelectorAll('img[data-apple-emoji="true"]')]
    expect(anchor.getAttribute('href')).toBe('https://example.com')
    expect(anchor.style.color).toBe('red')
    expect(anchor.style.fontSize).toBe('24px')
    expect(anchor.textContent).toContain(bare)
    expect(emojis.map(emoji => emoji.alt)).toEqual(expected)
    expect(emojis.every(emoji => emoji.getAttribute('src')?.startsWith('data:image/png;base64,iVBOR'))).toBe(true)
    expect(document.querySelector('img[alt="平台表情"]')?.style.height).toBe('4.5em')
  })

  it('Markdown 只转普通文字中的 Emoji，并把封面、正文映射图片和图注分开', () => {
    const { document } = new Window()
    document.body.innerHTML = renderToStaticMarkup(createElement(DouyinArticleWork, {
      qrCodeDataUrl: '',
      data: {
        title: '测试文章', cover_url: photo, read_time: 2,
        markdown: '普通 **❤** 与 `👩‍💻`\n\n```txt\n👍🏽\n```\n\n![图片图注](https://example.com/small.png)',
        images: [{ markdown_url: 'https://example.com/small.png', high_image_url: photo, ai_high_image_url: photo, origin_image_url: photo }],
        dianzan: '0', pinglun: '0', shouchang: '0', share: '0', create_time: '2026-12-15',
        avater_url: photo, username: '作者', 抖音号: '123', 获赞: '0', 关注: '0', 粉丝: '0', share_url: ''
      }
    }))
    const emojis = [...document.querySelectorAll('img[data-apple-emoji="true"]')]
    expect(emojis).toHaveLength(1)
    expect(emojis[0].closest('strong')).not.toBeNull()
    expect(emojis[0].getAttribute('src')).toMatch(/^data:image\/png;base64,iVBOR/)
    expect([...document.querySelectorAll('code')].map(el => el.textContent.trim())).toEqual(['👩‍💻', '👍🏽'])
    const cover = document.querySelector('img[alt="文章封面"]')
    expect(cover?.parentElement?.hasAttribute('data-page-avoid-split')).toBe(true)
    const figure = document.querySelector('img[alt="图片图注"]')
    expect(figure?.getAttribute('src')).toBe(photo)
    expect(figure?.parentElement?.textContent).toBe('图片图注')
  })

  it('uses a themed Xiaohongshu QR surface and reports hidden comment images', () => {
    const { document } = new Window()
    document.body.innerHTML = renderToStaticMarkup(createElement(XiaohongshuComment, {
      qrCodeDataUrl,
      data: {
        useDarkTheme: true,
        Type: '图文',
        ImageLength: 3,
        CommentLength: 1,
        share_url: 'https://example.com/note',
        CommentsData: [{
          id: 'comment-1',
          note_id: 'note-1',
          content: richText,
          user_info: { user_id: 'user-1', nickname: '示例用户', image: photo, xsec_token: '' },
          create_time: 0,
          ip_location: '',
          like_count: '0',
          liked: false,
          pictures: Array.from({ length: 3 }, (_, index) => ({
            height: 10, width: 10, url_pre: photo, url_default: photo + '#' + index, info_list: []
          })),
          sub_comment_count: '0',
          sub_comments: [],
          show_tags: [],
          at_users: [],
          status: 0
        }]
      }
    }))

    const qrWrapper = document.querySelector('img[alt="二维码"]')!.parentElement!
    expect(document.getElementById('container')?.getAttribute('data-theme')).toBe('dark')
    expect(qrWrapper.classList.contains('bg-surface')).toBe(true)
    expect(qrWrapper.classList.contains('bg-white')).toBe(false)
    const commentImgs = document.querySelectorAll('img[alt="评论图片"]')
    expect(commentImgs).toHaveLength(1)
    expect(commentImgs[0].parentElement?.hasAttribute('data-page-avoid-split')).toBe(true)
    expect(commentImgs[0].parentElement?.textContent).toBe('+2')
  })

  it('renders a standard-sized Xiaohongshu note ID badge without a static action button', () => {
    const { document } = new Window()
    document.body.innerHTML = renderToStaticMarkup(createElement(XiaohongshuNoteInfo, {
      data: {
        title: '测试笔记',
        desc: richText,
        statistics: { share_count: 0, followed: false, relation: '', liked: false, liked_count: 0, collected: false, collected_count: 0, comment_count: 0 },
        note_id: 'note-1',
        author: { user_id: 'user-12345678', nickname: '测试作者', avatar: photo },
        image_url: photo,
        time: 0,
        ip_location: ''
      }
    }))

    const container = document.getElementById('container')!
    expect(container.textContent).toContain('笔记ID：note-1')
    expect(container.textContent).not.toContain('查看原文')
    expect(container.querySelector('button')).toBeNull()
    expect(container.querySelector('[class*="scale-[2.5]"], [class*="scale-[3.5]"]')).toBeNull()
  })

  it('excludes Bilibili and Douyin ambient covers while keeping the actual covers measurable', () => {
    const cases = [
      {
        filter: '#biliNoise',
        coverAlt: 'B 站标题',
        html: renderToStaticMarkup(createElement(BilibiliVideoInfo, {
          data: {
            share_url: 'https://example.com/bilibili',
            title: 'B 站标题',
            desc: richText,
            stat: { aid: 1, view: 1, danmaku: 0, reply: 1, favorite: 1, coin: 0, share: 0, now_rank: 0, his_rank: 0, like: 1, dislike: 0, evaluation: '', vt: 0 },
            bvid: 'BV1',
            ctime: 0,
            pic: photo,
            owner: { mid: 1, name: '测试作者', face: photo }
          }
        }))
      },
      {
        filter: '#douyinNoise',
        coverAlt: 'Cover',
        html: renderToStaticMarkup(createElement(DouyinVideoInfo, {
          data: {
            desc: '抖音标题',
            statistics: { admire_count: 0, aweme_id: '1', collect_count: 0, comment_count: 0, digg_count: 0, play_count: 0, share_count: 0 },
            aweme_id: '1',
            author: { name: '测试作者', avatar: photo, short_id: '1' },
            image_url: photo,
            create_time: 0,
            video: { duration: 12000, width: 1200, height: 900, ratio: '4:3' }
          }
        }))
      }
    ]
    for (const { filter, coverAlt, html } of cases) {
      const { document } = new Window()
      document.body.innerHTML = html
      const background = document.querySelector(filter)?.closest('[data-page-ignore]')
      expect(background?.querySelector('img')?.getAttribute('src')).toBe(photo)
      const cover = document.querySelector('img[alt="' + coverAlt + '"]')!
      expect(cover.closest('[data-page-ignore]')).toBeNull()
      expect(cover.closest('[data-page-avoid-split]')).not.toBeNull()
      if (coverAlt === 'Cover') {
        const title = document.querySelector('h1')!
        const sharedSection = cover.closest('[data-page-avoid-split]')!.parentElement!
        expect(sharedSection.hasAttribute('data-page-avoid-split')).toBe(true)
        expect(sharedSection.contains(title)).toBe(true)
        expect(sharedSection.textContent).toContain('0:12')
      }
    }
  })
})
