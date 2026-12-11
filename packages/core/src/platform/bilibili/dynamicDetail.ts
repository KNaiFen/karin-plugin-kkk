import type { BiliDynamicInfoUnion, Result } from '@ikenxuan/amagi'
import { DynamicType } from '@ikenxuan/amagi'

type MaybeRecord = Record<string, any>

const isRecord = (value: unknown): value is MaybeRecord => {
  return typeof value === 'object' && value !== null
}

export const extractBilibiliDynamicDetailPayload = (
  value: unknown
): BiliDynamicInfoUnion | null => {
  const queue: unknown[] = [value]
  const seen = new Set<unknown>()

  while (queue.length > 0) {
    const candidate = queue.shift()
    if (!isRecord(candidate) || seen.has(candidate)) continue
    seen.add(candidate)

    if (isRecord(candidate.item)) {
      return candidate as BiliDynamicInfoUnion
    }

    if (isRecord(candidate.data)) {
      queue.push(candidate.data)
    }
  }

  return null
}

export const normalizeBilibiliDynamicDetailResult = <T extends { data?: unknown } | null | undefined> (
  value: T
): (T & Result<BiliDynamicInfoUnion>) | T => {
  if (!isRecord(value)) return value

  const payload = extractBilibiliDynamicDetailPayload(value.data ?? value)
  if (!payload) return value
  if (value.data === payload) return value as (T & Result<BiliDynamicInfoUnion>)

  return {
    ...value,
    data: payload
  } as (T & Result<BiliDynamicInfoUnion>)
}

export const getBilibiliDynamicItem = (value: unknown): Record<string, any> | null => {
  return extractBilibiliDynamicDetailPayload(value)?.item as Record<string, any> | null
}

export const getBilibiliDynamicType = (value: unknown): string => {
  return String(getBilibiliDynamicItem(value)?.type ?? '').trim()
}

export const getBilibiliDynamicDrawImages = (item: unknown): Array<Record<string, any>> => {
  const drawItems = Array.isArray((item as MaybeRecord)?.modules?.module_dynamic?.major?.draw?.items)
    ? (item as MaybeRecord).modules.module_dynamic.major.draw.items
    : []

  if (drawItems.length > 0) {
    return drawItems
  }

  return Array.isArray((item as MaybeRecord)?.modules?.module_dynamic?.major?.opus?.pics)
    ? (item as MaybeRecord).modules.module_dynamic.major.opus.pics
    : []
}

export const getBilibiliDynamicCommentType = (dynamicType: string): number => {
  const mapping: Record<string, number> = {
    [DynamicType.AV]: 1,
    [DynamicType.DRAW]: 11,
    [DynamicType.ARTICLE]: 12,
    [DynamicType.LIVE_RCMD]: 17,
    [DynamicType.FORWARD]: 17,
    [DynamicType.WORD]: 17,
    DYNAMIC_TYPE_COMMON_SQUARE: 17,
    DYNAMIC_TYPE_MEDIALIST: 19
  }
  return mapping[dynamicType] ?? 1
}

export const getBilibiliDynamicCommentOid = (detail: unknown): string => {
  const item = getBilibiliDynamicItem(detail)
  switch (item?.type) {
    case DynamicType.WORD:
    case DynamicType.FORWARD:
      return String(item.id_str ?? '')
    case DynamicType.AV:
      return String(item.modules?.module_dynamic?.major?.archive?.aid || item.basic?.rid_str || item.id_str || '')
    default:
      return String(item?.basic?.rid_str || item?.id_str || '')
  }
}
