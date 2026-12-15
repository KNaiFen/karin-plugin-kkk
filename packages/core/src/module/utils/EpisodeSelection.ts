import karin, { type HookCallback, type ImageElement, logger, type Message, segment } from 'node-karin'

const chineseDigits = '零一二三四五六七八九'
const chineseUnits: Record<string, number> = { 十: 10, 百: 100, 千: 1000 }
const chineseSection = /^(?:[一二两三四五六七八九]千)?(?:零?[一二两三四五六七八九]百)?(?:零?[一二两三四五六七八九]?十)?(?:零?[一二两三四五六七八九])?$/

export const parseEpisodeSelectionNumber = (msg: string, maxEpisode: number): number | null => {
  const match = /^(第)?(\d+|[零一二两三四五六七八九十百千万]+)(集)?$/.exec(msg.trim())
  if (!match || (match[1] && !match[3])) return null

  const input = match[2]
  let episode = Number(input)
  if (Number.isNaN(episode)) {
    const sections = input.split('万')
    if (sections.length > 2 || !sections[0] || sections[0].startsWith('零') ||
      !sections.every(section => chineseSection.test(section))) return null

    episode = 0
    for (const section of sections) {
      let value = 0
      for (const [, digit, unit] of section.matchAll(/([一二两三四五六七八九])([十百千])?|(十)/g)) {
        value += digit ? chineseDigits.indexOf(digit === '两' ? '二' : digit) * (chineseUnits[unit] ?? 1) : 10
      }
      episode = episode * 10000 + value
    }
  }

  return Number.isSafeInteger(episode) && episode >= 1 && episode <= maxEpisode ? episode : null
}

type EpisodeSelectionResult =
  | { status: 'replied'; message: string }
  | { status: 'timeout' | 'already_waiting' | 'busy' }

const activeSelections = new Set<string>()
const MAX_ACTIVE_SELECTIONS = 500
export const EPISODE_SELECTION_TIMEOUT_SECONDS = 120

export const getEpisodeSelectionKey = (e: Message): string =>
  e.contact.peer + ':' + (e.contact.subPeer ?? '') + ':' + e.sender.userId

export const hasActiveEpisodeSelection = (e: Message): boolean => {
  const key = getEpisodeSelectionKey(e)
  return activeSelections.has(key) || activePaginatedSelections.has(key)
}

export const waitForEpisodeSelection = async (
  e: Message,
  { timeoutSeconds, prompt }: { timeoutSeconds: number, prompt: () => Promise<unknown> }
): Promise<EpisodeSelectionResult> => {
  const key = getEpisodeSelectionKey(e)
  if (hasActiveEpisodeSelection(e)) {
    await e.reply('你已有一个待选集的请求，请先回复集数', { reply: true })
    return { status: 'already_waiting' }
  }
  if (activeSelections.size >= MAX_ACTIVE_SELECTIONS) {
    await e.reply('当前选集请求较多，请稍后重新发送链接', { reply: true })
    return { status: 'busy' }
  }

  activeSelections.add(key)
  try {
    await prompt()
    const response = await karin.ctx(e, { reply: false, time: timeoutSeconds, throwOnTimeout: false })
    if (response) return { status: 'replied', message: response.msg }

    const text = '选集已超时，请重新发送链接'
    await e.reply(e.isGroup ? [segment.at(e.sender.userId), segment.text(text)] : text, { reply: true })
    return { status: 'timeout' }
  } finally {
    activeSelections.delete(key)
  }
}

export const parseEpisodePosterPageAction = (text: string): 'prev' | 'next' | number | null => {
  const input = text.trim()
  if (/^上(?:一)?[页頁]$/.test(input)) return 'prev'
  if (/^下(?:一)?[页頁]$/.test(input)) return 'next'
  const page = /^page:\s*(\d+)$/i.exec(input)?.[1] ??
    /^第?\s*(\d+|[零一二两三四五六七八九十百千万]+)\s*[页頁]$/.exec(input)?.[1]
  return page === undefined ? null : parseEpisodeSelectionNumber(page, Number.MAX_SAFE_INTEGER) ?? 0
}

interface PaginatedEpisodeOptions {
  episodes: readonly number[]
  pageCount: number
  renderPage: (page: number) => Promise<ImageElement[]>
  sendPage: (event: Message, images: ImageElement[]) => Promise<unknown>
  onSelect: (episode: number, event: Message) => Promise<unknown>
}

interface PaginatedEpisodeSession {
  options: PaginatedEpisodeOptions
  timer: NodeJS.Timeout
  closed: boolean
  rendering: boolean
  page: number
  invalidAttempts: number
  posters: Map<number, ImageElement[]>
}

const activePaginatedSelections = new Map<string, PaginatedEpisodeSession>()

const closePaginatedSelection = (key: string, session: PaginatedEpisodeSession) => {
  session.closed = true
  clearTimeout(session.timer)
  activePaginatedSelections.delete(key)
  session.posters.clear()
}

export const resetPaginatedEpisodeSelectionsForTest = () => {
  for (const [key, session] of activePaginatedSelections) closePaginatedSelection(key, session)
}

const postEpisodePage = async (key: string, session: PaginatedEpisodeSession, e: Message, page: number) => {
  session.rendering = true
  try {
    const images = session.posters.get(page) ?? await session.options.renderPage(page)
    if (activePaginatedSelections.get(key) !== session || session.closed) return
    if (images.length === 0) throw new Error('选集海报渲染失败')
    session.posters.set(page, images)
    if (session.posters.size > 3) session.posters.delete(session.posters.keys().next().value!)
    await session.options.sendPage(e, images)
    session.page = page
  } finally {
    session.rendering = false
  }
}

export const startPaginatedEpisodeSelection = async (e: Message, options: PaginatedEpisodeOptions) => {
  const key = getEpisodeSelectionKey(e)
  if (hasActiveEpisodeSelection(e)) {
    await e.reply('你已有一个待选集的请求，请先回复集数', { reply: true })
    return
  }
  if (activePaginatedSelections.size >= MAX_ACTIVE_SELECTIONS) {
    await e.reply('当前选集请求较多，请稍后重新发送链接', { reply: true })
    return
  }

  const session: PaginatedEpisodeSession = {
    options,
    timer: setTimeout(async () => {
      closePaginatedSelection(key, session)
      const text = '选集已超时，请重新发送链接'
      try {
        await e.reply(e.isGroup ? [segment.at(e.sender.userId), segment.text(text)] : text, { reply: e.isGroup })
      } catch (error) {
        logger.warn('[选集] 超时提醒发送失败', error)
      }
    }, EPISODE_SELECTION_TIMEOUT_SECONDS * 1000),
    closed: false,
    rendering: false,
    page: 1,
    invalidAttempts: 0,
    posters: new Map()
  }
  activePaginatedSelections.set(key, session)
  try {
    await postEpisodePage(key, session, e, 1)
  } catch (error) {
    if (!session.closed) closePaginatedSelection(key, session)
    throw error
  }
}

const newRequest = /^[#/]|https?:\/\/|\b(?:(?:douyin|iesdouyin|bilibili|kuaishou|xiaohongshu|tiktok|github|zhihu|weibo|twitter|x)\.com|b23\.tv|bili2233\.cn|xhslink\.(?:com|cn)|xiaoheihe\.cn|tieba\.baidu\.com|mp\.weixin\.qq\.com|weibo\.cn)(?![\w.-])|\b(?:BV[1-9a-zA-Z]{10}|av\d+)\b/i

export const handlePaginatedEpisodeSelection: HookCallback<Message> = async (e, next) => {
  const key = getEpisodeSelectionKey(e)
  const session = activePaginatedSelections.get(key)
  if (!session) return next()

  const input = e.msg.trim()
  if (/^(?:取消|退出选集|结束选集)$/.test(input)) {
    closePaginatedSelection(key, session)
    await e.reply('已取消选集', { reply: true })
    return
  }
  if (newRequest.test(input)) {
    closePaginatedSelection(key, session)
    return next()
  }

  const rejectInput = async (text: string) => {
    const exhausted = ++session.invalidAttempts >= 5
    if (exhausted) closePaginatedSelection(key, session)
    await e.reply(exhausted ? text + '。已结束选集，请重新发送链接' : text, { reply: true })
  }
  const action = parseEpisodePosterPageAction(input)
  if (action !== null) {
    if (session.rendering) return
    const page = action === 'prev' ? session.page - 1 : action === 'next' ? session.page + 1 : action
    if (page < 1 || page > session.options.pageCount) {
      await rejectInput('页码超出范围，可选 1–' + session.options.pageCount + ' 页')
    } else {
      try {
        await postEpisodePage(key, session, e, page)
      } catch (error) {
        logger.warn('[选集] 翻页失败', error)
        if (!session.closed) await e.reply('翻页失败，请稍后重试', { reply: true })
      }
    }
    return
  }

  const episodeInput = /^(?:第)?(\d+|[零一二两三四五六七八九十百千万]+)集$|^(\d+|[零一二两三四五六七八九十百千万]+)$|第(\d+|[零一二两三四五六七八九十百千万]+)集/.exec(input)
  if (!episodeInput) return next()
  const numberText = episodeInput[1] ?? episodeInput[2] ?? episodeInput[3]
  const episode = parseEpisodeSelectionNumber(numberText, Number.MAX_SAFE_INTEGER)
  if (episode === null || !session.options.episodes.includes(episode)) {
    await rejectInput('第 ' + (episode ?? numberText) + ' 集不在可解析的剧集里，请重新选择')
    return
  }
  closePaginatedSelection(key, session)
  await session.options.onSelect(episode, e)
}
