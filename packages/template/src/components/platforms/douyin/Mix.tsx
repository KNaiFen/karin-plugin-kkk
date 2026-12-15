import { AppleEmojiImage, splitUnicodeEmoji } from '@kkk/richtext'
import type { DouyinMixEpisode, DouyinMixProps } from '@kkk/template-contracts'
import { ArrowDownWideNarrow, BadgeCheck, Clapperboard, Film, Timer } from 'lucide-react'
import React from 'react'

import { DefaultLayout } from '../../layouts/DefaultLayout'

const DEFAULT_POSTER_PAGE_SIZE = 15
const DEFAULT_TIMEOUT_SECONDS = 120
const MISSING_SEGMENT_LIMIT = 8
const ACCENT = '#FE2C55'
const CHIP_BG = '#D91448'

const renderRichInlineText = (text: string): React.ReactNode => {
  if (!text) return null
  const parts = splitUnicodeEmoji(text)
  if (!parts.some(part => part.type === 'emoji')) return text
  return parts.map((part, index) => (
    part.type === 'emoji'
      ? <AppleEmojiImage key={`emoji-${index}`} src={part.src} text={part.text} />
      : <React.Fragment key={`text-${index}`}>{part.text}</React.Fragment>
  ))
}

const splitCount = (count: number): { value: string; unit: string } => {
  const safe = Number.isFinite(count) && count > 0 ? count : 0
  if (safe >= 1e9) return { value: `${Number((safe / 1e8).toFixed(1))}`, unit: '亿' }
  if (safe >= 1e8) return { value: `${Number((safe / 1e8).toFixed(2))}`, unit: '亿' }
  if (safe >= 1e4) return { value: `${Number((safe / 1e4).toFixed(1))}`, unit: '万' }
  return { value: Math.round(safe).toString(), unit: '' }
}

const splitRuntime = (milliseconds: number): { value: string; unit: string } => {
  const safe = Number.isFinite(milliseconds) && milliseconds > 0 ? milliseconds : 0
  const minutes = Math.max(1, Math.round(safe / 60_000))
  if (safe === 0) return { value: '0', unit: '分钟' }
  if (minutes < 60) return { value: minutes.toString(), unit: '分钟' }
  return { value: `${Number((minutes / 60).toFixed(1))}`, unit: '小时' }
}

const formatDuration = (milliseconds: number): string => {
  const total = Number.isFinite(milliseconds) && milliseconds > 0 ? Math.round(milliseconds / 1000) : 0
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const seconds = (total % 60).toString().padStart(2, '0')
  return hours > 0 ? `${hours}:${minutes.toString().padStart(2, '0')}:${seconds}` : `${minutes}:${seconds}`
}

const formatMissingEpisodes = (numbers: number[]): string => {
  if (numbers.length === 0) return ''
  const segments: string[] = []
  let index = 0
  while (index < numbers.length) {
    let end = index
    while (end + 1 < numbers.length && numbers[end + 1] === numbers[end] + 1) end++
    if (end - index >= 2) segments.push(`${numbers[index]}–${numbers[end]}`)
    else segments.push(...numbers.slice(index, end + 1).map(String))
    index = end + 1
  }
  if (segments.length <= MISSING_SEGMENT_LIMIT) return `接口未返回第 ${segments.join('、')} 集`
  return `接口未返回第 ${segments.slice(0, MISSING_SEGMENT_LIMIT).join('、')} 等 ${numbers.length} 集`
}

const getTitleClassName = (length: number): string => {
  if (length <= 8) return 'text-[80px] leading-[1.08]'
  if (length <= 16) return 'text-[68px] leading-[1.12] line-clamp-2'
  if (length <= 28) return 'text-[56px] leading-[1.16] line-clamp-2'
  return 'text-[48px] leading-[1.2] line-clamp-3'
}

const getRangeFontSize = (label: string): number => {
  return Math.min(116, Math.floor(430 / Math.max(label.length * 0.58, 1)))
}

const CommandChip: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <span
    className='inline-flex items-center rounded-xl px-4 py-1.5 text-[24px] font-bold tracking-wide text-white shadow-xs'
    style={{ backgroundColor: CHIP_BG }}
  >
    {children}
  </span>
)

const PlayletEpisodeCard: React.FC<{ item: DouyinMixEpisode; dark: boolean }> = ({ item, dark }) => {
  const thumb = item.originCover || item.cover || ''
  return (
    <div
      className='group relative overflow-hidden rounded-3xl bg-surface ring-1 ring-border/60'
      data-page-avoid-split
    >
      <div className='relative aspect-[3/4] w-full overflow-hidden bg-surface'>
        {thumb ? (
          <>
            <img
              src={thumb}
              alt={`第 ${item.episode} 集`}
              className='block h-full w-full object-cover'
            />
            <div
              className='pointer-events-none absolute inset-x-0 bottom-0 h-28'
              style={{
                backgroundImage: 'linear-gradient(to top, rgba(9, 9, 11, 0.88) 0%, rgba(9, 9, 11, 0.42) 55%, transparent 100%)'
              }}
            />
          </>
        ) : (
          <div
            className='flex h-full w-full flex-col items-center justify-center gap-3 pb-10'
            style={{
              backgroundImage: dark
                ? 'linear-gradient(145deg, rgba(254, 44, 85, 0.16), rgba(255, 255, 255, 0.03))'
                : 'linear-gradient(145deg, rgba(254, 44, 85, 0.09), rgba(15, 23, 42, 0.04))'
            }}
          >
            <Film className='size-12 text-foreground/30' strokeWidth={1.6} />
            <span className='text-[44px] leading-none font-black tabular-nums text-foreground/25'>
              {item.episode}
            </span>
          </div>
        )}
        {item.duration > 0 && (
          <span
            className={
              thumb
                ? 'absolute top-3 right-3 rounded-lg bg-black/65 px-2.5 py-1 text-[20px] font-semibold tabular-nums text-white'
                : 'absolute top-3 right-3 rounded-lg bg-foreground/10 px-2.5 py-1 text-[20px] font-semibold tabular-nums text-foreground/75'
            }
          >
            {formatDuration(item.duration)}
          </span>
        )}
        <div className={thumb ? 'absolute inset-x-4 bottom-3.5 flex items-baseline justify-between gap-2 text-white' : 'absolute inset-x-4 bottom-3.5 flex items-baseline justify-between gap-2 text-foreground'}>
          <span className={thumb ? 'text-[30px] leading-none font-black tabular-nums drop-shadow-xs' : 'text-[30px] leading-none font-black tabular-nums'}>
            第 {item.episode} 集
          </span>
        </div>
      </div>
    </div>
  )
}

const CollectionEpisodeCard: React.FC<{ item: DouyinMixEpisode; dark: boolean }> = ({ item, dark }) => {
  const thumb = item.cover || item.originCover || ''
  const displayTitle = item.title.trim() || `第 ${item.episode} 集`

  return (
    <div
      className='flex flex-col overflow-hidden rounded-3xl bg-surface/90 ring-1 ring-border/60'
      data-page-avoid-split
    >
      <div className='relative aspect-[16/10] w-full overflow-hidden bg-surface'>
        {thumb ? (
          <img
            src={thumb}
            alt={displayTitle}
            className='block h-full w-full object-cover'
          />
        ) : (
          <div
            className='flex h-full w-full items-center justify-center'
            style={{
              backgroundImage: dark
                ? 'linear-gradient(145deg, rgba(254, 44, 85, 0.14), rgba(255, 255, 255, 0.03))'
                : 'linear-gradient(145deg, rgba(254, 44, 85, 0.09), rgba(15, 23, 42, 0.04))'
            }}
          >
            <Clapperboard className='size-14 text-foreground/25' strokeWidth={1.6} />
          </div>
        )}
        <span
          className='absolute top-3 left-3 rounded-xl px-3 py-1 text-[22px] leading-tight font-extrabold tabular-nums text-white shadow-xs'
          style={{ backgroundColor: CHIP_BG }}
        >
          第 {item.episode} 集
        </span>
        {item.duration > 0 && (
          <span className='absolute right-3 bottom-3 rounded-lg bg-black/68 px-2.5 py-1 text-[20px] font-semibold tabular-nums text-white'>
            {formatDuration(item.duration)}
          </span>
        )}
      </div>
      <div className='flex flex-1 flex-col justify-between px-5 py-4'>
        <h3 className='line-clamp-2 text-[26px] leading-[1.35] font-semibold wrap-break-word text-foreground'>
          {renderRichInlineText(displayTitle)}
        </h3>
      </div>
    </div>
  )
}

export const DouyinMix: React.FC<DouyinMixProps> = (props) => {
  const { data } = props
  const dark = data.useDarkTheme === true
  const isPlaylet = data.kind === 'playlet'
  const pageSize = Math.max(1, data.posterPageSize ?? DEFAULT_POSTER_PAGE_SIZE)
  const episodes = Array.isArray(data.episodes) ? data.episodes : []
  const pageCount = Math.max(1, Math.ceil(episodes.length / pageSize))
  const currentPage = Math.min(pageCount, Math.max(1, data.posterPage ?? 1))
  const startIndex = (currentPage - 1) * pageSize
  const pageEpisodes = episodes.slice(startIndex, startIndex + pageSize)
  const timeoutSeconds = data.timeoutSeconds > 0 ? data.timeoutSeconds : DEFAULT_TIMEOUT_SECONDS

  const firstEp = pageEpisodes[0]?.episode ?? 0
  const lastEp = pageEpisodes[pageEpisodes.length - 1]?.episode ?? 0
  const rangeLabel = pageEpisodes.length === 0
    ? '—'
    : firstEp === lastEp ? `${firstEp}` : `${firstEp}–${lastEp}`

  // 计算已加载范围里的缺失集号（仅当存在合理上限时统计，避免超长截断时产生噪声）
  const presentSet = new Set(episodes.map(item => item.episode))
  const minLoaded = episodes.reduce((min, item) => Math.min(min, item.episode), Number.POSITIVE_INFINITY)
  const maxLoaded = episodes.reduce((max, item) => Math.max(max, item.episode), 0)
  const missingNumbers: number[] = []
  if (episodes.length > 0 && Number.isFinite(minLoaded) && maxLoaded >= minLoaded && maxLoaded - minLoaded <= 500) {
    for (let ep = minLoaded; ep <= maxLoaded; ep++) {
      if (!presentSet.has(ep)) missingNumbers.push(ep)
    }
  }
  const missingNote = formatMissingEpisodes(missingNumbers)

  const totalDurationMs = episodes.reduce((sum, item) => sum + (Number.isFinite(item.duration) ? Math.max(0, item.duration) : 0), 0)
  const playStat = splitCount(data.statistics.play_count)
  const diggStat = splitCount(data.statistics.digg_count)
  const collectStat = splitCount(data.statistics.collect_count)
  const runtimeStat = splitRuntime(totalDurationMs)
  const followerStat = splitCount(data.author.follower_count)

  const kickerItems = [
    isPlaylet ? '抖音短剧' : '抖音合集',
    data.updated_to_episode > 0 ? `更新至第 ${data.updated_to_episode} 集` : '',
    isPlaylet && data.total_episode > 0 ? `共 ${data.total_episode} 集` : '',
    `已载 ${episodes.length} 集`
  ].filter(Boolean)

  const topTint = dark ? 'rgba(254, 44, 85, 0.14)' : 'rgba(254, 44, 85, 0.08)'

  return (
    <DefaultLayout {...props}>
      <div
        className='px-16 pt-14 pb-16'
        style={{ backgroundImage: `linear-gradient(172deg, ${topTint} 0%, transparent 42%)` }}
      >
        {/* 刊头 */}
        <header className='flex items-center justify-between pb-10' data-page-avoid-split>
          <div className='flex items-center gap-4 text-[26px] font-bold tracking-[0.28em] text-foreground/85'>
            <span className='size-5 shrink-0 rounded-[4px]' style={{ backgroundColor: ACCENT }} />
            <span>{isPlaylet ? 'PLAYLET · 短剧选集' : 'COLLECTION · 合集选集'}</span>
          </div>
          <img
            src={dark ? '/image/douyin/dylogo-light.svg' : '/image/douyin/dylogo-dark.svg'}
            alt='抖音'
            className='h-14 w-auto object-contain'
          />
        </header>

        {/* 专题 Hero */}
        <section className='flex items-stretch gap-12' data-page-avoid-split>
          <div
            className={
              isPlaylet
                ? 'relative w-[330px] shrink-0 overflow-hidden rounded-[2rem] bg-surface ring-1 ring-border/60 aspect-[2/3]'
                : 'relative w-[340px] shrink-0 overflow-hidden rounded-[2rem] bg-surface ring-1 ring-border/60 aspect-square self-start'
            }
          >
            {data.image_url ? (
              <img
                src={data.image_url}
                alt={data.mix_name}
                className='block h-full w-full object-cover'
              />
            ) : (
              <div
                className='flex h-full w-full flex-col items-center justify-center gap-4'
                style={{
                  backgroundImage: dark
                    ? 'linear-gradient(145deg, rgba(254, 44, 85, 0.18), rgba(255, 255, 255, 0.03))'
                    : 'linear-gradient(145deg, rgba(254, 44, 85, 0.10), rgba(15, 23, 42, 0.04))'
                }}
              >
                <Clapperboard className='size-20 text-foreground/30' strokeWidth={1.5} />
                <span className='text-[26px] font-semibold text-foreground/45'>暂无封面</span>
              </div>
            )}
          </div>

          <div className='flex min-w-0 flex-1 flex-col justify-between gap-7 py-2'>
            <div className='flex flex-col gap-5'>
              <div className='flex flex-wrap items-center gap-x-3.5 gap-y-2 text-[28px] font-bold' style={{ color: ACCENT }}>
                {kickerItems.map((item, index) => (
                  <React.Fragment key={`${index}-${item}`}>
                    {index > 0 && <span className='text-foreground/35'>·</span>}
                    <span>{item}</span>
                  </React.Fragment>
                ))}
                {data.isTruncated && (
                  <span className='ml-1 rounded-full bg-amber-500/15 px-4 py-1 text-[22px] font-bold text-amber-800 ring-1 ring-amber-600/30 dark:text-amber-300 dark:ring-amber-400/35'>
                    部分加载
                  </span>
                )}
              </div>

              <h1 className={`font-black tracking-tight wrap-break-word text-foreground ${getTitleClassName(data.mix_name.length)}`}>
                {renderRichInlineText(data.mix_name)}
              </h1>

              {data.desc.trim() && (
                <p className='line-clamp-3 text-[30px] leading-[1.52] wrap-break-word text-foreground/75'>
                  {renderRichInlineText(data.desc.trim())}
                </p>
              )}
            </div>

            {/* 创作者署名 */}
            <div className='flex items-center gap-5 rounded-3xl bg-surface/85 px-7 py-5 ring-1 ring-border/55'>
              {data.author.avatar ? (
                <img
                  src={data.author.avatar}
                  alt={data.author.nickname}
                  className='size-18 shrink-0 rounded-full object-cover ring-2 ring-border/50'
                />
              ) : (
                <div className='flex size-18 shrink-0 items-center justify-center rounded-full bg-foreground/10 text-[30px] font-bold text-foreground/70'>
                  {data.author.nickname.slice(0, 1) || '抖'}
                </div>
              )}
              <div className='min-w-0 flex-1'>
                <div className='flex items-center gap-2.5'>
                  <span className='truncate text-[32px] leading-tight font-bold text-foreground'>
                    {renderRichInlineText(data.author.nickname || '未知作者')}
                  </span>
                  {data.author.verified && (
                    <BadgeCheck className='size-7 shrink-0' style={{ color: ACCENT }} />
                  )}
                </div>
                <div className='mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[24px] text-muted'>
                  {data.author.short_id && <span>抖音号：{data.author.short_id}</span>}
                  {data.author.follower_count > 0 && (
                    <span className='tabular-nums'>粉丝 {followerStat.value}{followerStat.unit}</span>
                  )}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 数据栏 */}
        <section
          className='mt-10 grid grid-cols-4 gap-8 rounded-3xl bg-surface/85 px-10 py-8 ring-1 ring-border/55'
          data-page-avoid-split
        >
          {[
            { label: '已载播放', ...playStat },
            { label: '已载点赞', ...diggStat },
            { label: '已载收藏', ...collectStat },
            { label: '已载总时长', ...runtimeStat }
          ].map((metric) => (
            <div key={metric.label} className='min-w-0'>
              <div className='text-[24px] font-medium text-muted'>{metric.label}</div>
              <div className='mt-2 flex items-baseline gap-1.5 text-foreground'>
                <span className='text-[54px] leading-none font-black tabular-nums'>{metric.value}</span>
                {metric.unit && <span className='text-[26px] font-bold text-foreground/80'>{metric.unit}</span>}
              </div>
            </div>
          ))}
        </section>

        {/* 目录与选集说明 */}
        <section className='mt-12' data-page-avoid-split>
          <div className='flex items-end justify-between gap-6'>
            <div className='flex items-baseline gap-4'>
              <span className='size-5 self-center rounded-[4px]' style={{ backgroundColor: ACCENT }} />
              <h2 className='text-[56px] leading-none font-black text-foreground'>选集目录</h2>
              <span className='text-[22px] font-bold tracking-[0.28em] text-muted'>CONTENTS</span>
            </div>
            <div className='rounded-full bg-surface px-7 py-2.5 text-[30px] font-bold tabular-nums text-foreground ring-1 ring-border/60'>
              第 {currentPage} / {pageCount} 页
            </div>
          </div>

          <div className='mt-7 flex items-stretch gap-8 rounded-3xl bg-surface/80 p-8 ring-1 ring-border/55'>
            {/* 左侧大号区间数字 */}
            <div className='flex w-[440px] shrink-0 flex-col justify-center border-r border-border/60 pr-8'>
              <div className='flex items-center gap-2.5 text-[24px] font-semibold text-muted'>
                <ArrowDownWideNarrow className='size-6' />
                <span>本页范围（最新在前）</span>
              </div>
              <div
                className='mt-3 leading-[0.9] font-light tracking-[-0.04em] whitespace-nowrap tabular-nums text-foreground'
                style={{ fontSize: `${getRangeFontSize(rangeLabel)}px` }}
              >
                {rangeLabel}
              </div>
              {(missingNote || data.isTruncated) && (
                <div className='mt-4 flex flex-col gap-1 text-[22px] leading-snug text-muted'>
                  {missingNote && <span>{missingNote}</span>}
                  {data.isTruncated && <span>列表已达单次加载上限或仅加载部分剧集</span>}
                </div>
              )}
            </div>

            {/* 右侧文字操作指引 */}
            <div className='flex min-w-0 flex-1 flex-col justify-center gap-4'>
              <div className='flex flex-wrap items-center gap-3.5'>
                <span className='w-20 shrink-0 text-[26px] font-bold text-foreground'>选集</span>
                <CommandChip>第?集</CommandChip>
                <CommandChip>12</CommandChip>
                <CommandChip>第十二集</CommandChip>
              </div>
              <div className='flex flex-wrap items-center gap-3.5'>
                <span className='w-20 shrink-0 text-[26px] font-bold text-foreground'>翻页</span>
                {pageCount > 1 ? (
                  <>
                    {currentPage > 1 && <CommandChip>上一页</CommandChip>}
                    {currentPage < pageCount && <CommandChip>下一页</CommandChip>}
                    <CommandChip>第?页</CommandChip>
                  </>
                ) : (
                  <span className='text-[25px] text-muted'>共 1 页，直接回复集数即可解析</span>
                )}
              </div>
              <div className='flex items-center gap-2.5 pt-1 text-[23px] text-muted'>
                <Timer className='size-6 shrink-0' />
                <span>{timeoutSeconds} 秒内有效 · 回复「取消」或发送新链接可自动结束选集</span>
              </div>
            </div>
          </div>
        </section>

        {/* 本页剧集网格 / 列表 */}
        <section className='mt-10'>
          {isPlaylet ? (
            <div className='grid grid-cols-5 gap-5'>
              {pageEpisodes.map((item) => (
                <PlayletEpisodeCard key={`${item.aweme_id}-${item.episode}`} item={item} dark={dark} />
              ))}
            </div>
          ) : (
            <div className='grid grid-cols-3 gap-6'>
              {pageEpisodes.map((item) => (
                <CollectionEpisodeCard key={`${item.aweme_id}-${item.episode}`} item={item} dark={dark} />
              ))}
            </div>
          )}
        </section>
      </div>
    </DefaultLayout>
  )
}

export default DouyinMix
