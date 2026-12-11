import { type Message } from 'node-karin'

import { Config } from '@/module/utils/Config'
import {
  initLongTaskCompletionNotify,
  recordLongTaskCompletionAnchor
} from '@/module/utils/LongTaskCompletionNotify'

import { extractSummaryResolvedLinks, extractSummaryTrigger, stripResolvedLinksFromMessage } from './link'
import { canUseSummaryLLM, summarizeWithOpenAICompatible } from './llm'
import {
  buildSummaryLinkProgressContext,
  cleanupSummaryTaskProgress,
  createSummaryTaskProgress,
  endSummaryProgressTimer,
  logSummaryMessage,
  logSummaryProgress,
  startSummaryProgressTimer
} from './progress'
import {
  buildSummaryReplyPlatformLabel,
  buildSummaryReplyTitle,
  readReplySourceMessage,
  type ReplySourceEvent
} from './sharedRuntime'
import type { SummaryInput, SummaryResult, SummaryRuntimeContext } from './types'
import { resolveSummaryInputWithAsr } from './workflow'

const normalizeSummaryReplyBody = (
  rawSummaryText: string,
  titles: string[]
): string => {
  const trimmed = String(rawSummaryText ?? '').trim()
  if (!trimmed) return ''

  const normalizedTitleSet = new Set(
    titles
      .map(title => title.trim())
      .filter(Boolean)
  )

  const lines = trimmed
    .split(/\r?\n/)
    .map(line => line.trim())
    .filter(Boolean)

  const cleanedLines = lines.filter((line, index) => {
    if (/^以下内容由【.+】总结$/.test(line)) return false
    if (/^【正文总结】$/.test(line)) return false
    if (/^【标题】.*【模型名称】.*$/.test(line)) return false
    if (index === 0 && (normalizedTitleSet.has(line) || /^标题[:：]/.test(line))) return false
    return true
  })

  while (cleanedLines.length > 0) {
    const firstLine = cleanedLines[0]
    if (normalizedTitleSet.has(firstLine) || /^标题[:：]/.test(firstLine)) {
      cleanedLines.shift()
      continue
    }
    break
  }

  return cleanedLines.join('\n').trim() || trimmed
}

const formatSummaryReply = (
  inputs: SummaryInput[],
  model: string,
  rawSummaryText: string
): string => {
  const title = buildSummaryReplyTitle(inputs)
  const body = normalizeSummaryReplyBody(
    rawSummaryText,
    inputs.map(input => input.title)
  )

  return [
    `【${buildSummaryReplyPlatformLabel(inputs)}】x【${model}】`,
    title,
    body
  ].filter(Boolean).join('\n')
}

export const getSummaryParseConfig = () => Config.app.summaryParse

export const shouldTriggerSummaryParse = (message: string): SummaryRuntimeContext | null => {
  const config = getSummaryParseConfig()
  if (!config.switch) return null

  const trigger = extractSummaryTrigger(message, config.keywords)
  if (!trigger || !trigger.rest) return null

  const links = extractSummaryResolvedLinks(trigger.rest)
  if (links.length === 0) return null

  return {
    trigger,
    shareContext: stripResolvedLinksFromMessage(trigger.rest, links),
    links
  }
}

export const resolveSummaryParseContext = async (
  event: ReplySourceEvent
): Promise<SummaryRuntimeContext | null> => {
  const config = getSummaryParseConfig()
  if (!config.switch) return null

  const trigger = extractSummaryTrigger(String(event.msg ?? ''), config.keywords)
  if (!trigger) return null

  const directLinks = extractSummaryResolvedLinks(trigger.rest)
  if (directLinks.length > 0) {
    return {
      trigger,
      shareContext: stripResolvedLinksFromMessage(trigger.rest, directLinks),
      links: directLinks
    }
  }

  const replySourceMessage = await readReplySourceMessage(event)
  if (!replySourceMessage) return null

  const replyLinks = extractSummaryResolvedLinks(replySourceMessage)
  if (replyLinks.length === 0) return null

  return {
    trigger,
    shareContext: stripResolvedLinksFromMessage(trigger.rest, []),
    links: replyLinks
  }
}

export const runSummaryParse = async (
  event: Message,
  context: SummaryRuntimeContext
): Promise<SummaryResult> => {
  const config = getSummaryParseConfig()
  if (!canUseSummaryLLM(config)) {
    throw new Error('解析总结已触发，但 LLM 配置不完整')
  }

  initLongTaskCompletionNotify(event, '解析总结')

  const taskProgress = createSummaryTaskProgress(context.links.length, event)
  const inputs = []

  try {
    startSummaryProgressTimer({
      scope: 'task',
      stage: '开始解析',
      taskId: taskProgress.taskId,
      totalLinks: taskProgress.totalLinks
    })

    for (const [index, link] of context.links.entries()) {
      try {
        const pendingLinkProgress = buildSummaryLinkProgressContext(taskProgress, link, index + 1)
        logSummaryProgress({
          scope: 'link',
          stage: '开始处理',
          taskId: pendingLinkProgress.taskId,
          totalLinks: pendingLinkProgress.totalLinks,
          linkIndex: pendingLinkProgress.linkIndex,
          platform: pendingLinkProgress.platform
        })

        logSummaryMessage(`开始处理 ${link.platform} 总结：${link.url}`, {
          taskId: taskProgress.taskId,
          level: 'debug'
        })
        const enrichedInput = await resolveSummaryInputWithAsr({
          config,
          link,
          shareContext: context.shareContext,
          taskProgress,
          linkIndex: index + 1,
          onParsedPostResolved: cacheHit => {
            if (cacheHit) {
              logSummaryMessage('命中链接级解析缓存，跳过平台解析', {
                taskId: taskProgress.taskId
              })
            } else {
              logSummaryMessage('链接级解析缓存未命中，开始平台解析', {
                taskId: taskProgress.taskId,
                level: 'debug'
              })
            }
          }
        })
        inputs.push(enrichedInput)

        endSummaryProgressTimer({
          scope: 'link',
          stage: '开始处理',
          taskId: taskProgress.taskId,
          totalLinks: taskProgress.totalLinks,
          linkIndex: index + 1,
          platform: enrichedInput.platformLabel || enrichedInput.platform,
          title: enrichedInput.title
        })
      } catch (error) {
        logSummaryMessage(`单条链接解析失败，已跳过：${error instanceof Error ? error.message : String(error)}`, {
          taskId: taskProgress.taskId,
          level: 'warn'
        })
        logSummaryProgress({
          scope: 'link',
          stage: '处理失败，已跳过',
          level: 'warn',
          taskId: taskProgress.taskId,
          totalLinks: taskProgress.totalLinks,
          linkIndex: index + 1,
          platform: link.platform,
          details: error instanceof Error ? error.message : String(error)
        })
      }
    }

    endSummaryProgressTimer({
      scope: 'task',
      stage: '开始解析',
      taskId: taskProgress.taskId,
      totalLinks: taskProgress.totalLinks
    })

    if (inputs.length === 0) {
      throw new Error('解析总结失败：没有可用于总结的解析结果')
    }

    logSummaryProgress({
      scope: 'task',
      stage: 'LLM 总结中',
      taskId: taskProgress.taskId,
      totalLinks: taskProgress.totalLinks
    })

    const rawSummaryText = await summarizeWithOpenAICompatible(config, inputs, taskProgress)
    const summaryText = formatSummaryReply(inputs, config.llm.model, rawSummaryText)

    recordLongTaskCompletionAnchor(event, await event.reply(summaryText))
    logSummaryProgress({
      scope: 'task',
      stage: '总结已发送',
      level: 'info',
      taskId: taskProgress.taskId,
      totalLinks: taskProgress.totalLinks
    })

    if (config.sendParsedContent) {
      logSummaryProgress({
        scope: 'task',
        stage: '开始发送原解析内容',
        level: 'info',
        taskId: taskProgress.taskId,
        totalLinks: taskProgress.totalLinks
      })
    } else {
      logSummaryProgress({
        scope: 'task',
        stage: '任务完成',
        level: 'info',
        taskId: taskProgress.taskId,
        totalLinks: taskProgress.totalLinks
      })
    }

    return {
      inputs,
      summaryText,
      taskId: taskProgress.taskId,
      totalLinks: taskProgress.totalLinks
    }
  } finally {
    cleanupSummaryTaskProgress(taskProgress.taskId)
  }
}

export * from './progress'
