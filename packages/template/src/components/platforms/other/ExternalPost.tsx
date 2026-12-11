import type { ExternalPostCardProps, ExternalPostContentBlock, ExternalPostPlatformKey } from '@kkk/template-contracts'
import { ExternalLink, Image as ImageIcon } from 'lucide-react'
import React from 'react'

import { DefaultLayout } from '../../layouts/DefaultLayout'

const platformNameMap: Record<ExternalPostPlatformKey, string> = {
  zhihu: 'ZH',
  tieba: 'TB',
  heybox: 'HX',
  weibo: 'WB',
  x: 'X',
  bilibili: 'BI',
  douyin: 'DY',
  wechat: 'WX',
  xiaohongshu: 'XHS',
  tiktok: 'TT',
  kuaishou: 'KS',
  github: 'GH'
}

const getHost = (url: string): string => {
  try {
    return new URL(url).hostname
  } catch {
    return url
  }
}

const getInitial = (name: string): string => {
  return name.trim().charAt(0).toUpperCase() || '?'
}

const ImageGrid: React.FC<{ images: string[], title: string, accentColor: string }> = ({ images, title, accentColor }) => {
  const visibleImages = images.slice(0, 9)
  const extraCount = images.length - visibleImages.length
  const isSingle = images.length === 1

  return (
    <section className='mt-10'>
      <h2 className='mb-5 flex items-center gap-3 text-[30px] font-semibold text-slate-700' data-page-keep-with-next>
        <ImageIcon size={30} style={{ color: accentColor }} />
        <span>图片内容</span>
        <span className='text-slate-500'>{images.length} 张</span>
      </h2>
      <div className={isSingle ? undefined : 'grid grid-cols-2 gap-5'}>
        {visibleImages.map((image, index) => (
          <figure
            key={image}
            className='relative overflow-hidden rounded-2xl border border-slate-200/80 bg-[#f8fafc]'
            data-page-avoid-split
          >
            <img
              src={image}
              alt={`${title} 图片 ${index + 1}`}
              className={isSingle ? 'block w-full h-auto rounded-2xl' : 'block w-full h-[360px] object-cover'}
            />
            {extraCount > 0 && index === visibleImages.length - 1 && (
              <div className='absolute inset-0 flex items-center justify-center bg-black/55 text-white text-[72px] font-bold'>
                +{extraCount}
              </div>
            )}
          </figure>
        ))}
      </div>
    </section>
  )
}

const RichTextStyles: React.FC = () => (
  <style>{`
    .external-post-richtext,
    .external-post-text {
      font-size: 38px;
      line-height: 1.78;
      color: #1f2937;
      letter-spacing: 0.01em;
      word-break: break-word;
    }

    .external-post-richtext p,
    .external-post-richtext div {
      margin: 0 0 1em;
    }

    .external-post-richtext p:last-child,
    .external-post-richtext div:last-child {
      margin-bottom: 0;
    }

    .external-post-richtext strong,
    .external-post-richtext b {
      font-weight: 850;
      color: currentColor;
    }

    .external-post-richtext em,
    .external-post-richtext i {
      font-style: italic;
    }

    .external-post-richtext ul,
    .external-post-richtext ol {
      margin: 0 0 1em 1.35em;
      padding: 0;
    }

    .external-post-richtext ul {
      list-style: disc;
    }

    .external-post-richtext ol {
      list-style: decimal;
    }

    .external-post-richtext li {
      margin: 0.28em 0;
      padding-left: 0.12em;
    }

    .external-post-richtext blockquote {
      margin: 1em 0;
      padding: 0.65em 0.95em;
      border-left: 6px solid var(--external-post-accent);
      border-radius: 0 12px 12px 0;
      background: #f8fafc;
      color: #334155;
    }

    .external-post-richtext h1,
    .external-post-richtext h2,
    .external-post-richtext h3,
    .external-post-richtext h4,
    .external-post-richtext h5,
    .external-post-richtext h6 {
      margin: 1.15em 0 0.5em;
      font-weight: 800;
      line-height: 1.32;
      color: #0f172a;
    }

    .external-post-richtext h1 { font-size: 1.34em; }
    .external-post-richtext h2 { font-size: 1.22em; }
    .external-post-richtext h3 { font-size: 1.12em; }
    .external-post-richtext h4,
    .external-post-richtext h5,
    .external-post-richtext h6 { font-size: 1.05em; }

    .external-post-richtext a {
      color: var(--external-post-link);
      text-decoration: underline;
      text-underline-offset: 0.14em;
      word-break: break-word;
    }

    .external-post-richtext a img {
      display: inline-block;
      width: auto;
      max-width: 100%;
      height: auto;
      margin: 0 0.18em 0.12em 0;
      vertical-align: middle;
    }

    .external-post-richtext img {
      display: block;
      max-width: 100%;
      height: auto;
      margin: 0.75em auto;
      border-radius: 8px;
    }

    .external-post-richtext table {
      width: 100%;
      border-collapse: collapse;
      margin: 1em 0;
      overflow: hidden;
      border-radius: 12px;
      border: 1px solid #e2e8f0;
      font-size: 0.84em;
      word-break: break-word;
    }

    .external-post-richtext thead {
      background: #f8fafc;
    }

    .external-post-richtext th,
    .external-post-richtext td {
      padding: 0.5em 0.68em;
      border: 1px solid #e2e8f0;
      text-align: left;
      vertical-align: top;
    }

    .external-post-richtext hr {
      margin: 1.2em 0;
      border: none;
      border-top: 2px solid color-mix(in srgb, currentColor 12%, transparent);
    }

    .external-post-richtext details {
      margin: 1em 0;
      padding: 0.65em 0.9em;
      border-radius: 12px;
      background: #f8fafc;
      border: 1px solid #e2e8f0;
    }

    .external-post-richtext summary {
      cursor: default;
      font-weight: 700;
    }

    .external-post-richtext kbd {
      display: inline-block;
      padding: 0.08em 0.3em;
      border-radius: 6px;
      border: 1px solid color-mix(in srgb, currentColor 18%, transparent);
      background: color-mix(in srgb, currentColor 6%, transparent);
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: 0.85em;
    }

    .external-post-richtext code {
      padding: 0.1em 0.32em;
      border-radius: 6px;
      background: #f1f5f9;
      color: #0f172a;
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: 0.86em;
      word-break: break-word;
    }

    .external-post-richtext pre {
      margin: 1em 0;
      padding: 0.8em 0.95em;
      overflow: hidden;
      border-radius: 14px;
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      font-size: 0.82em;
      line-height: 1.6;
      white-space: pre-wrap;
      word-break: break-word;
    }

    .external-post-richtext pre code {
      padding: 0;
      background: transparent;
      font-size: inherit;
    }

    .external-post-richtext figcaption {
      margin-top: 0.45em;
      font-size: 0.86em;
      color: currentColor;
      opacity: 0.7;
    }
  `}</style>
)

const splitParagraphs = (text: string) => text.split(/\r?\n\s*\r?\n+/).filter(paragraph => paragraph.trim())

const isStickerImageBlock = (block: Extract<ExternalPostContentBlock, { type: 'image' }>) =>
  block.alt?.includes('表情') || /\/assets\/tieba\/|\/editor\/(?:images\/)?face\//i.test(block.url)

const imageUrlKey = (url: string) => url.trim().split('#', 1)[0]

const getExtraGridImages = (images: string[], blocks: ExternalPostContentBlock[]): string[] => {
  const seen = new Set<string>()
  for (const block of blocks) {
    if (block.type === 'image') seen.add(imageUrlKey(block.url))
    if (block.type === 'html') {
      // 上游将正文图片写入带引号的 src，并转义属性值。
      for (const [, , src] of block.html.matchAll(/<img\b(?:[^>"']|"[^"]*"|'[^']*')*?\ssrc\s*=\s*(["'])(.*?)\1/gi)) {
        seen.add(imageUrlKey(src.replaceAll('&quot;', '"').replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&amp;', '&')))
      }
    }
  }

  return images.filter(image => {
    const key = imageUrlKey(image)
    if (!key || seen.has(key)) return false
    seen.add(key)
    return true
  })
}

const ContentFlow: React.FC<{ blocks: ExternalPostContentBlock[], title: string, accentColor: string, linkColor: string }> = ({ blocks, title, accentColor, linkColor }) => {
  const visibleBlocks = blocks.slice(0, 240)
  const hiddenBlockCount = blocks.length - visibleBlocks.length

  return (
    <div
      className='mt-9 flex flex-col items-start gap-7'
      style={{
        '--external-post-accent': accentColor,
        '--external-post-link': linkColor
      } as React.CSSProperties}
    >
      {visibleBlocks.map((block, index) => {
        if (block.type === 'html') {
          return (
            <div
              key={index}
              className='external-post-richtext w-full'
              data-page-block
              dangerouslySetInnerHTML={{ __html: block.html }}
            />
          )
        }

        if (block.type === 'text') {
          return splitParagraphs(block.text).map((paragraph, paragraphIndex) => (
            <p key={`${index}-${paragraphIndex}`} className='external-post-text whitespace-pre-wrap' data-page-block>
              {paragraph}
            </p>
          ))
        }

        const isSticker = isStickerImageBlock(block)
        return (
          <figure
            key={index}
            className={isSticker
              ? 'inline-flex items-center my-2'
              : 'external-post-inline-image w-full overflow-hidden rounded-2xl bg-[#f8fafc] border border-slate-200/80'}
            data-page-avoid-split
          >
            <img
              src={block.url}
              alt={block.alt || `${title} 图片 ${index + 1}`}
              className={isSticker
                ? 'block max-w-[200px] max-h-[200px] w-auto h-auto rounded-xl'
                : 'block w-full h-auto'}
            />
          </figure>
        )
      })}
      {hiddenBlockCount > 0 && (
        <p className='w-full rounded-2xl bg-slate-100 px-6 py-4 text-[28px] text-slate-600' data-page-avoid-split>
          还有 {hiddenBlockCount} 段内容未在卡片中展开，请打开原链接查看完整内容
        </p>
      )}
    </div>
  )
}

const StatRow: React.FC<{ items: ExternalPostCardProps['data']['stats'], accentColor: string }> = ({ items, accentColor }) => {
  if (items.length === 0) return null

  return (
    <div className='flex flex-wrap gap-4' data-page-avoid-split>
      {items.map(item => (
        <div key={`${item.label}-${item.value}`} className='flex items-center gap-3 px-5 py-3 rounded-xl bg-[#f8fafc] border border-slate-200/80'>
          <span className='w-2.5 h-2.5 rounded-full' style={{ backgroundColor: accentColor }} />
          <span className='text-[26px] text-slate-500'>{item.label}</span>
          <span className='text-[30px] font-bold text-[#0f172a] tabular-nums'>{item.value}</span>
        </div>
      ))}
    </div>
  )
}

const MetaRow: React.FC<{ items: ExternalPostCardProps['data']['meta'] }> = ({ items }) => {
  if (items.length === 0) return null

  return (
    <div className='mt-5 flex flex-wrap gap-x-6 gap-y-2.5 text-[26px] text-slate-500' data-page-avoid-split>
      {items.map(item => (
        <span key={`${item.label}-${item.value}`}>
          {item.label}: <span className='text-slate-700 font-medium'>{item.value}</span>
        </span>
      ))}
    </div>
  )
}

export const ExternalPostCard: React.FC<Omit<ExternalPostCardProps, 'templateType' | 'templateName'>> = React.memo((props) => {
  const { data } = props
  const accentColor = data.platform.accentColor || '#3f7cff'
  const linkColor = '#0969da'
  const platformShortName = platformNameMap[data.platform.key] ?? data.platform.label.slice(0, 2).toUpperCase()
  const contentBlocks = (data.content ?? []).filter(block => {
    if (block.type === 'html') return block.html.trim()
    if (block.type === 'text') return block.text.trim()
    return block.url.trim()
  })
  const extraGridImages = getExtraGridImages(data.images, contentBlocks)
  const summaryParagraphs = contentBlocks.length === 0 ? splitParagraphs(data.summary) : []

  return (
    <DefaultLayout
      {...props}
      style={{ backgroundColor: '#ffffff' }}
    >
      <RichTextStyles />
      <div className='h-2.5' style={{ backgroundColor: accentColor }} aria-hidden='true' />
      <main className='px-16 pt-12 pb-10'>
        <header data-page-avoid-split>
          <div className='flex items-center justify-between gap-6'>
            <div
              className='inline-flex items-center gap-3.5 px-4 py-2 rounded-2xl border'
              style={{
                backgroundColor: `color-mix(in srgb, ${accentColor} 9%, #ffffff)`,
                borderColor: `color-mix(in srgb, ${accentColor} 22%, transparent)`
              }}
            >
              <div
                className='w-11 h-11 rounded-xl flex items-center justify-center text-white text-[22px] font-extrabold tracking-tight'
                style={{ backgroundColor: accentColor }}
              >
                {platformShortName}
              </div>
              <span className='text-[30px] font-bold text-[#0f172a]'>{data.platform.label}</span>
            </div>

            <div className='inline-flex min-w-0 items-center gap-2.5 px-4 py-2 rounded-full bg-[#f8fafc] border border-slate-200/80 max-w-[560px] text-[26px] text-slate-500'>
              <ExternalLink size={26} className='shrink-0' />
              <span className='truncate'>{getHost(data.url)}</span>
            </div>
          </div>

          <h1 className='mt-8 text-[56px] leading-[1.32] font-extrabold tracking-[-0.015em] text-[#0f172a] break-words' data-page-block>
            {data.title || '未命名内容'}
          </h1>

          <div className='mt-7 pb-8 border-b border-slate-200/80 flex items-center gap-5'>
            {data.author.avatar ? (
              <img
                src={data.author.avatar}
                alt={data.author.name}
                className='w-16 h-16 rounded-full object-cover border-2 shrink-0'
                style={{ borderColor: accentColor }}
              />
            ) : (
              <div
                className='w-16 h-16 rounded-full flex items-center justify-center text-white text-[32px] font-bold shrink-0'
                style={{ backgroundColor: accentColor }}
              >
                {getInitial(data.author.name)}
              </div>
            )}
            <div className='min-w-0 max-w-[1140px] text-[34px] font-bold text-[#1e293b] truncate'>{data.author.name || '未知作者'}</div>
          </div>
        </header>

        {contentBlocks.length > 0 && (
          <ContentFlow blocks={contentBlocks} title={data.title} accentColor={accentColor} linkColor={linkColor} />
        )}
        {summaryParagraphs.length > 0 && (
          <div className='mt-9 space-y-7 rounded-2xl border border-slate-200/80 bg-[#f8fafc] p-7'>
            {summaryParagraphs.map((paragraph, index) => (
              <p key={index} className='external-post-text whitespace-pre-wrap' data-page-block>{paragraph}</p>
            ))}
          </div>
        )}

        {extraGridImages.length > 0 && <ImageGrid images={extraGridImages} title={data.title} accentColor={accentColor} />}
        {(data.stats.length > 0 || data.meta.length > 0) && (
          <div className='mt-10 pt-8 border-t border-slate-200/80'>
            <StatRow items={data.stats} accentColor={accentColor} />
            <MetaRow items={data.meta} />
          </div>
        )}
      </main>
    </DefaultLayout>
  )
})

ExternalPostCard.displayName = 'ExternalPostCard'

export default ExternalPostCard
