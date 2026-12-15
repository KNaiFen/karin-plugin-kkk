import { AppleEmojiImage, splitUnicodeEmoji } from '@kkk/richtext'
import type { DouyinArticleWorkProps } from '@kkk/template-contracts'
import { format } from 'date-fns'
import { Bookmark, Clock, Eye, Hash, Heart, Maximize, MessageCircle, Share2, Users } from 'lucide-react'
import React from 'react'
import ReactMarkdown, { type AllowElement, defaultUrlTransform } from 'react-markdown'

import { DefaultLayout } from '../../layouts/DefaultLayout'

type MarkdownParent = NonNullable<Parameters<AllowElement>[2]>

const rehypeAppleEmoji = () => function replaceEmoji (parent: MarkdownParent): void {
  if (parent.type === 'element' && (parent.tagName === 'pre' || parent.tagName === 'code')) return
  // 逆序替换，原始文本的下标不会因前面插入的节点变化。
  for (let i = parent.children.length - 1; i >= 0; i--) {
    const child = parent.children[i]
    if (child.type === 'element') replaceEmoji(child)
    if (child.type !== 'text') continue
    const parts = splitUnicodeEmoji(child.value)
    if (!parts.some(part => part.type === 'emoji')) continue
    parent.children.splice(i, 1, ...parts.map<MarkdownParent['children'][number]>(part => part.type === 'text'
      ? { type: 'text', value: part.text }
      : { type: 'element', tagName: 'img', properties: { dataAppleEmoji: true, src: part.src, alt: part.text }, children: [] }))
  }
}

/**
 * 抖音Logo头部组件
 */
const DouyinHeader: React.FC<{ useDarkTheme?: boolean }> = ({ useDarkTheme }) => {
  return (
    <div className='flex items-center gap-8 px-16 pt-16 pb-10' data-page-avoid-split>
      <div className='w-62 h-24'>
        <img
          src={useDarkTheme ? '/image/douyin/dylogo-light.svg' : '/image/douyin/dylogo-dark.svg'}
          alt='抖音Logo'
          className='object-contain w-full h-full'
        />
      </div>
      <span className='border-l border-border pl-8 text-4xl text-muted'>
        文章
      </span>
    </div>
  )
}

const renderTextWithAppleEmoji = (text: string): React.ReactNode => {
  const parts = splitUnicodeEmoji(text)
  if (!parts.some(part => part.type === 'emoji')) return text
  return parts.map((part, index) => (
    part.type === 'text'
      ? <React.Fragment key={index}>{part.text}</React.Fragment>
      : <AppleEmojiImage key={index} src={part.src} text={part.text} />
  ))
}

/**
 * 文章标题组件
 */
const TitleSection: React.FC<{ title: string; createTime: string; readTime: number }> = ({ title, createTime, readTime }) => {
  return (
    <div className='flex flex-col px-16 pt-9 pb-8' data-page-avoid-split>
      <h1 className='text-8xl font-bold leading-tight mb-7 text-foreground select-text wrap-break-word'>
        {renderTextWithAppleEmoji(title)}
      </h1>
      <div className='flex flex-wrap items-center gap-7 text-4xl text-muted'>
        <div className='flex items-center gap-2'>
          <Clock className='w-10 h-10' />
          <span>{createTime}</span>
        </div>
        {readTime > 0 && <span>· 阅读 {readTime} 分钟</span>}
      </div>
    </div>
  )
}

/**
 * 文章内容组件
 */
const ContentSection: React.FC<{ markdown: string; images: DouyinArticleWorkProps['data']['images'] }> = ({ markdown, images }) => {
  // 创建图片URL映射
  const imageMap = new Map<string, string>()
  images.forEach(img => {
    imageMap.set(img.markdown_url, img.high_image_url)
  })

  // 预处理markdown：移除图片URL后的width/height参数
  // Douyin使用自定义语法: ![alt](url width=xxx height=xxx)
  // 需要转换为标准markdown: ![alt](url)
  const preprocessedMarkdown = markdown.replace(
    /!\[([^\]]*)\]\(([^\s)]+)(?:\s+width=\d+)?(?:\s+height=\d+)?\)/g,
    '![$1]($2)'
  )

  return (
    <div className='px-16 py-8'>
      <div className='text-6xl leading-[1.65] text-foreground select-text wrap-break-word'>
        <ReactMarkdown
          children={preprocessedMarkdown}
          rehypePlugins={[rehypeAppleEmoji]}
          urlTransform={(url, key, node) => key === 'src' && node.properties.dataAppleEmoji ? url : defaultUrlTransform(url)}
          components={{
            h1: ({ children }) => (
              <h1 className='text-8xl font-bold mb-8 mt-12 text-foreground'>{children}</h1>
            ),
            h2: ({ children }) => (
              <h2 className='text-7xl font-bold mb-6 mt-10 text-foreground'>{children}</h2>
            ),
            h3: ({ children }) => (
              <h3 className='text-6xl font-bold mb-5 mt-8 text-foreground'>{children}</h3>
            ),
            h4: ({ children }) => (
              <h4 className='text-5xl font-bold mb-4 mt-6 text-foreground'>{children}</h4>
            ),
            p: ({ children }) => (
              <p className='mb-8 text-foreground/90' data-page-block>
                {children}
              </p>
            ),
            ul: ({ children }) => (
              <ul className='list-disc pl-12 mb-8 text-foreground/90'>{children}</ul>
            ),
            ol: ({ children }) => (
              <ol className='list-decimal pl-12 mb-8 text-foreground/90'>{children}</ol>
            ),
            li: ({ children }) => (
              <li className='mb-3 leading-relaxed'>{children}</li>
            ),
            img: ({ src, alt, node }) => {
              if (node?.properties.dataAppleEmoji && typeof src === 'string') {
                return <AppleEmojiImage src={src} text={alt ?? ''} />
              }
              const highQualityUrl = src ? imageMap.get(src) || src : ''
              return (
                <span className='flex flex-col items-center my-8 w-full' data-page-avoid-split>
                  <img
                    src={highQualityUrl}
                    alt={alt || '文章图片'}
                    className='rounded-2xl shadow-large w-full h-auto'
                  />
                  {alt && alt !== '图片描述' && (
                    <span className='text-5xl text-muted mt-4'>{alt}</span>
                  )}
                </span>
              )
            },
            strong: ({ children }) => (
              <strong className='font-bold text-foreground'>{children}</strong>
            ),
            em: ({ children }) => (
              <em className='italic text-foreground/80'>{children}</em>
            ),
            blockquote: ({ children }) => (
              <blockquote className='my-9 rounded-r-2xl border-l-4 border-accent bg-surface px-8 py-5 text-foreground/85 [&>p:last-child]:mb-0'>
                {children}
              </blockquote>
            ),
            pre: ({ children }) => (
              <pre className='my-9 rounded-2xl bg-surface p-8 text-4xl leading-relaxed whitespace-pre-wrap' data-page-block>
                {children}
              </pre>
            ),
            code: ({ children }) => (
              <code className='rounded bg-surface px-2 text-[0.88em] font-mono text-foreground [pre>&]:px-0'>
                {children}
              </code>
            )
          }}
        />
      </div>
    </div>
  )
}

/**
 * 作品信息组件
 */
const InfoSection: React.FC<DouyinArticleWorkProps> = (props) => {
  return (
    <div className='flex flex-col px-16 py-5' data-page-avoid-split>
      <div className='flex items-center gap-6 text-5xl text-muted font-light mb-2.5 select-text'>
        <div className='flex gap-2 items-center'>
          <Heart className='w-11 h-11 text-like' />
          <span>{props.data.dianzan}点赞</span>
        </div>
        <span>·</span>
        <div className='flex gap-2 items-center'>
          <MessageCircle className='w-11 h-11 text-comment' />
          <span>{props.data.pinglun}评论</span>
        </div>
        <span>·</span>
        <div className='flex gap-2 items-center'>
          <Bookmark className='w-11 h-11' />
          <span>{props.data.shouchang}收藏</span>
        </div>
        <span>·</span>
        <div className='flex gap-2 items-center'>
          <Share2 className='w-11 h-11 text-success' />
          <span>{props.data.share}分享</span>
        </div>
      </div>
      <div className='flex items-center gap-2 text-5xl text-muted font-light select-text'>
        <Maximize className='w-11 h-11 text-time' />
        <span>图片生成于: {format(new Date(), 'yyyy-MM-dd HH:mm:ss')}</span>
      </div>
    </div>
  )
}

/**
 * 用户信息组件
 */
const UserInfoSection: React.FC<DouyinArticleWorkProps> = (props) => {
  return (
    <div className='flex flex-col gap-12'>
      {/* 头像和用户名/抖音号 */}
      <div className='flex gap-12 items-start'>
        {/* 头像 */}
        <div className='relative shrink-0'>
          <div className='flex justify-center items-center bg-white rounded-full w-35 h-35'>
            <img
              src={props.data.avater_url}
              alt='头像'
              className='rounded-full w-33 h-33 shadow-large'
            />
          </div>
        </div>
        
        {/* 用户名和抖音号 - 纵向排列 */}
        <div className='flex flex-col gap-5'>
          <div className='text-7xl font-bold select-text text-foreground'>
            @{props.data.username}
          </div>
          <div className='flex gap-2 items-center text-4xl text-muted'>
            <Hash className='w-8 h-8 text-muted' />
            <span className='select-text'>抖音号: {props.data.抖音号}</span>
          </div>
        </div>
      </div>
      
      {/* 用户统计信息 */}
      <div className='text-3xl flex gap-6 items-center text-foreground/70'>
        <div className='flex flex-col gap-1 items-start px-6 py-3 rounded-2xl bg-surface'>
          <div className='flex gap-1 items-center'>
            <Heart className='w-7 h-7 text-like' />
            <span className='text-muted'>获赞</span>
          </div>
          <div className='w-full h-px bg-border' />
          <span className='select-text font-medium text-4xl'>{props.data.获赞}</span>
        </div>
        <div className='flex flex-col gap-1 items-start px-6 py-3 rounded-2xl bg-surface'>
          <div className='flex gap-1 items-center'>
            <Eye className='w-7 h-7 text-view' />
            <span className='text-muted'>关注</span>
          </div>
          <div className='w-full h-px bg-border' />
          <span className='select-text font-medium text-4xl'>{props.data.关注}</span>
        </div>
        <div className='flex flex-col gap-1 items-start px-6 py-3 rounded-2xl bg-surface'>
          <div className='flex gap-1 items-center'>
            <Users className='w-7 h-7 text-accent' />
            <span className='text-muted'>粉丝</span>
          </div>
          <div className='w-full h-px bg-border' />
          <span className='select-text font-medium text-4xl'>{props.data.粉丝}</span>
        </div>
      </div>
    </div>
  )
}

/**
 * 抖音文章作品组件
 */
export const DouyinArticleWork: React.FC<Omit<DouyinArticleWorkProps, 'templateType' | 'templateName'>> = (props) => {
  return (
    <DefaultLayout {...props}>
      <div className='bg-background'>
        <DouyinHeader useDarkTheme={props.data.useDarkTheme} />
        {props.data.cover_url && (
          <div className='mx-16 overflow-hidden rounded-3xl bg-surface' data-page-avoid-split>
            <img src={props.data.cover_url} alt='文章封面' className='block aspect-[2.25] w-full object-cover' />
          </div>
        )}

        {/* 文章标题 */}
        <TitleSection title={props.data.title} createTime={props.data.create_time} readTime={props.data.read_time} />

        {/* 文章内容 */}
        <ContentSection markdown={props.data.markdown} images={props.data.images} />
        <div className='h-15' />

        {/* 作品信息 */}
        <InfoSection {...props} />
        <div className='h-25' />

        <div className='flex flex-col gap-10 px-0 pt-25'>
          {/* 底部信息区域 */}
          <div className='flex justify-between items-start px-20 pb-20' data-page-avoid-split>
            {/* 左侧：用户信息 */}
            <UserInfoSection {...props} />

            {/* 右侧：二维码 */}
            <div className='flex flex-col items-center gap-4'>
              {props.qrCodeDataUrl
                ? (
                  <img
                    src={props.qrCodeDataUrl}
                    alt='二维码'
                    className='h-auto w-75 rounded-xl'
                  />
                )
                : (
                  <div className='flex justify-center items-center rounded-2xl bg-surface w-100 h-100'>
                    <span className='text-muted'>二维码</span>
                  </div>
                )}
            </div>
          </div>
        </div>
      </div>
    </DefaultLayout>
  )
}

export default DouyinArticleWork
