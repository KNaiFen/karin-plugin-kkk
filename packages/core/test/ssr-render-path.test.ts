import { access, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { expect, it, vi } from 'vitest'

import { reactServerRender as renderHtml } from '../../template/src/render/SSRRender'

it('writes distinct HTML files for simultaneous renders in the same millisecond', async () => {
  const workspace = await mkdtemp(path.join(tmpdir(), 'kkk-ssr-path-'))
  const now = vi.spyOn(Date, 'now').mockReturnValue(1785000000000)
  try {
    await writeFile(path.join(workspace, 'main.css'), 'body { color: red; }')
    const render = () => renderHtml({
      request: { templateType: 'other', templateName: 'help', data: { list: [] } },
      resourcePaths: { cssDir: workspace, imageDir: workspace },
      outputDir: workspace
    })
    const results = await Promise.all([render(), render()])

    expect(results.every(result => result.success)).toBe(true)
    const paths = results.map(result => result.htmlPath)
    expect(new Set(paths).size).toBe(2)
    expect(paths.every(file => /other_help_1785000000000-\d+\.html$/.test(file))).toBe(true)
    await Promise.all(paths.map(file => access(file)))
  } finally {
    now.mockRestore()
    await rm(workspace, { recursive: true, force: true })
  }
})
