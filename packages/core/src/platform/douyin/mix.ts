import type { MixAweme, MixAwemeItem } from '@ikenxuan/amagi'
import type { DouyinMixData } from '@kkk/template-contracts'

import { EPISODE_SELECTION_TIMEOUT_SECONDS } from '@/module/utils/EpisodeSelection'

import { getDouyinAvatarCandidates, isHeicImageUrl, pickChromiumImageUrl, resolveDouyinImageForRender } from './image'

export const DOUYIN_MIX_PAGE_SIZE = 15
export const DOUYIN_MIX_MAX_EPISODES = 200

const episodeNumber = (work: MixAwemeItem) => {
  const n = work.mix_info?.statis?.current_episode ?? 0
  return Number.isSafeInteger(n) && n > 0 ? n : 0
}

const stripTopics = (text = '') => text.replace(/#[^\s#]+/g, '').trim()

export const normalizeDouyinMix = (mix: MixAweme) => {
  const { aweme_list: works } = mix
  const first = works[0]
  const info = first?.mix_info
  if (!info) return null

  const total = info.statis?.total_episode
  const isPlaylet = typeof total === 'number' && total > 0
  const episodeNumbers = works.map(episodeNumber)
  const reserved = new Set(episodeNumbers.filter(Boolean))
  const usePositions = !isPlaylet && reserved.size !== works.length
  const assigned = new Set<number>()
  let nextFree = 1
  const episodes = works.map((work, index) => {
    let episode = usePositions ? index + 1 : episodeNumbers[index]
    if (!episode || assigned.has(episode)) {
      episode = index + 1
      if (reserved.has(episode) || assigned.has(episode)) {
        while (reserved.has(nextFree) || assigned.has(nextFree)) nextFree++
        episode = nextFree++
      }
    }
    assigned.add(episode)
    return {
      episode,
      aweme_id: work.aweme_id,
      title: stripTopics(work.desc),
      duration: work.video?.duration ?? work.duration ?? 0,
      covers: work.video?.cover?.url_list ?? [],
      originCovers: work.video?.origin_cover?.url_list ?? []
    }
  }).sort((a, b) => b.episode - a.episode)

  const updated = Math.max(episodes[0].episode, isPlaylet ? info.statis?.updated_to_episode ?? 0 : 0)
  const author = first.author
  const data: Omit<DouyinMixData, 'episodes'> = {
    kind: isPlaylet ? 'playlet' : 'collection',
    mix_name: info.mix_name,
    image_url: '',
    desc: isPlaylet ? stripTopics(first.desc) : '',
    total_episode: isPlaylet ? total : updated,
    updated_to_episode: updated,
    isTruncated: Boolean(mix.incomplete) || mix.has_more === 1 || episodes.length >= DOUYIN_MIX_MAX_EPISODES,
    author: {
      nickname: author?.nickname ?? '',
      avatar: '',
      short_id: author?.unique_id || author?.short_id || '',
      follower_count: author?.follower_count ?? 0,
      verified: Boolean(author?.enterprise_verify_reason || author?.custom_verify)
    },
    statistics: works.reduce((stats, work) => ({
      play_count: stats.play_count + (work.statistics?.play_count ?? 0),
      digg_count: stats.digg_count + (work.statistics?.digg_count ?? 0),
      collect_count: stats.collect_count + (work.statistics?.collect_count ?? 0)
    }), { play_count: 0, digg_count: 0, collect_count: 0 }),
    timeoutSeconds: EPISODE_SELECTION_TIMEOUT_SECONDS,
    posterPageSize: DOUYIN_MIX_PAGE_SIZE
  }
  return {
    data,
    episodes,
    covers: [...info.cover_url?.url_list ?? [], ...first.video?.cover?.url_list ?? []],
    avatars: getDouyinAvatarCandidates(author?.avatar_thumb)
  }
}

export const buildDouyinMixPosterPage = async (
  mix: NonNullable<ReturnType<typeof normalizeDouyinMix>>,
  page: number
): Promise<DouyinMixData> => {
  const deadline = performance.now() + 4000
  const { promise: timeUp, resolve } = Promise.withResolvers<''>()
  const timer = setTimeout(() => resolve(''), 4000)
  const image = async (candidates: ReadonlyArray<string | null | undefined>) => {
    const native = pickChromiumImageUrl(...candidates)
    if (native) return native
    if (performance.now() >= deadline) return ''
    const heic = candidates.find(url => url && isHeicImageUrl(url))
    return heic ? (await Promise.race([resolveDouyinImageForRender([heic]), timeUp])) ?? '' : ''
  }

  try {
    const image_url = await image(mix.covers)
    const avatar = await image(mix.avatars)
    const start = (page - 1) * DOUYIN_MIX_PAGE_SIZE
    const episodes: DouyinMixData['episodes'] = []
    for (const [index, { covers, originCovers, ...item }] of mix.episodes.entries()) {
      const visible = index >= start && index < start + DOUYIN_MIX_PAGE_SIZE
      const playlet = mix.data.kind === 'playlet'
      const thumbnail = visible ? await image(playlet ? [...originCovers, ...covers] : [...covers, ...originCovers]) : ''
      episodes.push({ ...item, ...(playlet ? { originCover: thumbnail } : { cover: thumbnail }) })
    }
    return { ...mix.data, image_url, author: { ...mix.data.author, avatar }, episodes, posterPage: page }
  } finally {
    clearTimeout(timer)
  }
}
