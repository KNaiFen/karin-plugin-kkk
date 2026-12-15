import type { DouyinMusicInfoProps } from '@kkk/template-contracts'
import { Music, QrCode } from 'lucide-react'
import React from 'react'

import { QRCodeWithAvatar } from '../../common/QRCodeWithAvatar'
import { DefaultLayout } from '../../layouts/DefaultLayout'

export const DouyinMusicInfo = (props: DouyinMusicInfoProps) => {
  const { data, qrCodeDataUrl, qrAvatarDataUrl } = props
  const dark = data.useDarkTheme
  const hsv = data.cover_color_hsv
  const tint = hsv
    ? `hsla(${hsv.h}, ${Math.min(38, Math.round(hsv.s * 38))}%, ${dark ? Math.round(18 + hsv.v * 10) : Math.round(93 - hsv.v * 8)}%, ${dark ? 0.55 : 0.75})`
    : (dark ? 'rgba(255, 255, 255, 0.05)' : 'rgba(15, 23, 42, 0.05)')
  const accountDetails = [
    ['ID', data.user_shortid],
    ['获赞', data.total_favorited],
    ['关注', data.following_count],
    ['粉丝', data.fans]
  ].filter(([, value]) => value !== undefined && value !== '')
  const duration = data.duration === undefined
    ? undefined
    : `${Math.floor(data.duration / 60)}:${String(Math.floor(data.duration % 60)).padStart(2, '0')}`
  const facts = [
    ['音乐 ID', data.music_id],
    ['时长', duration],
    ['使用人数', data.user_count],
    ['素材使用量', data.material_use_count]
  ].filter(([, value]) => value !== undefined && value !== '')

  return (
    <DefaultLayout {...props}>
      <div
        className='px-20 pt-16 pb-20'
        style={{ backgroundImage: `linear-gradient(168deg, ${tint} 0%, transparent 56%)` }}
      >
        <div className='flex items-center justify-between gap-8 pb-10 text-4xl font-medium text-foreground/75'>
          <span className='inline-flex items-center gap-4'><Music size={40} /> 抖音音乐</span>
          {data.is_pgc && <span className='rounded-full bg-surface px-6 py-3 ring-1 ring-border/50'>曲库音乐</span>}
        </div>
        {data.image_url && (
          <div className='overflow-hidden rounded-[2.5rem] bg-surface shadow-large' data-page-avoid-split>
            <img src={data.image_url} alt='音乐封面' className='block h-auto max-h-[920px] w-full object-cover' />
          </div>
        )}
        <section className='py-14' data-page-avoid-split>
          <h1 className='text-8xl leading-tight font-bold text-foreground wrap-break-word'>{data.desc}</h1>
          <p className='mt-5 text-5xl text-foreground/70'>{data.username}</p>
          <dl className='mt-12 grid grid-cols-2 gap-8 rounded-3xl bg-surface/85 p-9 ring-1 ring-border/50'>
            {facts.map(([label, value]) => (
              <div className='min-w-0' key={label}>
                <dt className='text-3xl text-muted'>{label}</dt>
                <dd className='mt-2 wrap-break-word text-5xl font-medium text-foreground'>{value}</dd>
              </div>
            ))}
          </dl>
        </section>
        {(data.has_author_profile || accountDetails.length > 0) && (
          <section className='flex items-center gap-9 rounded-3xl bg-surface p-9 ring-1 ring-border/50' data-page-avoid-split>
            {data.avater_url && <img src={data.avater_url} alt='音乐作者头像' className='size-32 shrink-0 rounded-full object-cover' />}
            <div className='min-w-0'>
              <p className='text-3xl text-muted'>音乐作者</p>
              <h2 className='mt-2 wrap-break-word text-5xl font-semibold'>{data.username}</h2>
              <div className='mt-5 flex flex-wrap gap-x-6 gap-y-3 text-3xl text-muted empty:hidden'>
                {accountDetails.map(([label, value]) => <span key={label}>{label}: {value}</span>)}
              </div>
            </div>
          </section>
        )}
        {qrCodeDataUrl && (
          <div className='mt-12 flex items-center justify-between gap-8 border-t border-border/60 pt-10' data-page-avoid-split>
            <div className='flex items-center gap-5 text-4xl text-muted'>
              <QrCode size={44} /> 扫码打开音乐直链
            </div>
            <div className='w-70 shrink-0'>
              <QRCodeWithAvatar qrCodeDataUrl={qrCodeDataUrl} avatarUrl={qrAvatarDataUrl} />
            </div>
          </div>
        )}
        <p className='mt-9 text-3xl text-muted'>图片生成于: {data.create_time}</p>
      </div>
    </DefaultLayout>
  )
}

export default DouyinMusicInfo
