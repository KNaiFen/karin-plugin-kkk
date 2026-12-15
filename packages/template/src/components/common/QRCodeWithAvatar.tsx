import React from 'react'

export const QRCodeWithAvatar = ({ qrCodeDataUrl, avatarUrl }: {
  qrCodeDataUrl: string
  avatarUrl?: string
}) => (
  <div className='relative aspect-square w-full overflow-hidden rounded-lg bg-surface' data-qr-code>
    <img src={qrCodeDataUrl} alt='二维码' className='block h-full w-full' />
    {avatarUrl && (
      <img
        src={avatarUrl}
        alt=''
        data-qr-avatar
        className='absolute left-1/2 top-1/2 aspect-square w-[21%] -translate-x-1/2 -translate-y-1/2 rounded-full border-4 border-background bg-background object-cover'
      />
    )}
  </div>
)
