import type { MenuGroup } from '@kkk/template-contracts'
import { expect, it, vi } from 'vitest'

import { DEFAULT_FALLBACK_ICON, resolveIcon } from '../../template/src/components/common/iconRegistry'

const render = vi.hoisted(() => vi.fn(async (_event: unknown, _path: string, _data: { menu: MenuGroup[] }) => []))

vi.mock('node-karin', () => ({
  default: { command: (_pattern: RegExp, handler: unknown) => handler },
  logs: vi.fn()
}))
vi.mock('@/module', () => ({ Render: render, replyRenderedImages: vi.fn(), Root: {} }))
vi.mock('@/module/utils/Config', () => ({ Config: { douyin: { push: {} }, bilibili: { push: {} } } }))
vi.mock('@/module/utils/ErrorHandler', () => ({ wrapWithErrorHandler: (handler: unknown) => handler }))
vi.mock('@/module/utils/master', () => ({ getNonConsoleMasters: () => ['master'] }))

it('resolves every master help menu icon without falling back to HelpCircle', async () => {
  const { help } = await import('../src/apps/help')
  await (help as unknown as (event: { sender: { userId: string } }) => Promise<boolean>)({ sender: { userId: 'master' } })

  expect(render).toHaveBeenCalledOnce()
  const menu = render.mock.calls[0]![2].menu
  const items = menu.flatMap(group => [...group.items, ...group.subGroups?.flatMap(sub => sub.items) ?? []])
  const icons = new Set(items.map(({ icon }) => typeof icon === 'object' ? icon.name : icon))
  expect(icons.size).toBe(11)
  for (const name of icons) {
    if (!name) throw new Error('帮助项未配置图标')
    expect(resolveIcon(name), name).not.toBe(DEFAULT_FALLBACK_ICON)
  }
})
