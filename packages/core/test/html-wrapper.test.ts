import { mkdirSync, mkdtempSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { Window } from 'happy-dom'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { DefaultLayout } from '../../template/src/components/layouts/DefaultLayout'
import { HtmlWrapper } from '../../template/src/render/HtmlWrapper'

const createWrapper = (cssDir: string, imageDir: string) => {
  return new HtmlWrapper({
    getResourcePaths: () => ({ cssDir, imageDir })
  })
}

describe('HtmlWrapper', () => {
  it('falls back to main.css when the legacy karin-plugin-kkk.css file is absent', () => {
    const workspaceDir = mkdtempSync(path.join(tmpdir(), 'kkk-html-wrapper-'))
    const cssDir = path.join(workspaceDir, 'css')
    const imageDir = path.join(workspaceDir, 'image')

    mkdirSync(cssDir, { recursive: true })
    mkdirSync(imageDir, { recursive: true })
    writeFileSync(path.join(cssDir, 'main.css'), '.external-post { color: rgb(17, 24, 39); }', 'utf8')

    const wrapper = createWrapper(cssDir, imageDir)
    const styles = wrapper.getInlineStyles(path.join(workspaceDir, 'external-post.html'), false)

    expect(styles).toContain('.external-post { color: rgb(17, 24, 39); }')
  })

  it.each([
    { theme: 'light', isDark: false, background: /^(#ffffff|rgb\(255,\s*255,\s*255\))$/ },
    { theme: 'dark', isDark: true, background: /^(#111318|rgb\(17,\s*19,\s*24\))$/ }
  ])('renders the $theme canvas with the matching background and 40px radius', ({ isDark, background }) => {
    const workspaceDir = mkdtempSync(path.join(tmpdir(), 'kkk-html-wrapper-'))
    const cssDir = path.join(workspaceDir, 'css')
    const imageDir = path.join(workspaceDir, 'image')

    mkdirSync(cssDir, { recursive: true })
    mkdirSync(imageDir, { recursive: true })
    writeFileSync(path.join(cssDir, 'main.css'), '', 'utf8')

    const wrapper = createWrapper(cssDir, imageDir)
    const content = renderToStaticMarkup(createElement(DefaultLayout, {
      data: { useDarkTheme: isDark },
      children: '内容'
    }))
    const window = new Window()
    const { document } = window
    document.write(wrapper.wrapContent(content, path.join(workspaceDir, 'page.html'), isDark))

    expect(document.body.classList.contains('dark')).toBe(isDark)
    expect(window.getComputedStyle(document.documentElement).backgroundColor).toMatch(background)
    expect(window.getComputedStyle(document.body).backgroundColor).toMatch(background)
    const container = document.getElementById('container')!
    expect(window.getComputedStyle(container).borderRadius).toBe('40px')
    expect(window.getComputedStyle(container).overflow).toBe('hidden')
  })

  it('uses the system font stack and includes each font from the built CSS only once', () => {
    const workspaceDir = mkdtempSync(path.join(tmpdir(), 'kkk-html-wrapper-'))
    const cssDir = path.join(workspaceDir, 'css')
    const imageDir = path.join(workspaceDir, 'image')
    mkdirSync(cssDir)

    const sourceCss = readFileSync(new URL('../../template/src/styles/main.css', import.meta.url), 'utf8')
    const fontStack = sourceCss.match(/--kkk-sans-font: [^;]+;/)?.[0]
    const names = ['mono', 'bilifont', 'fansmedal-num']
    const fontFaces = names.map(name => {
      const fontDir = path.join(workspaceDir, 'font', name)
      mkdirSync(fontDir, { recursive: true })
      const rule = `@font-face { font-family: ${name}; src: url(data:font/woff2;base64,AA==); }`
      writeFileSync(path.join(fontDir, 'font.css'), rule)
      return rule
    })
    writeFileSync(path.join(cssDir, 'main.css'), [`:root { ${fontStack} }`, ...fontFaces].join('\n'))
    writeFileSync(path.join(cssDir, 'karin-plugin-kkk.css'), fontFaces.join('\n'))
    const wrapper = createWrapper(cssDir, imageDir)
    const htmlPath = path.join(workspaceDir, 'external-post.html')
    const html = wrapper.wrapContent('<div id="container">content</div>', htmlPath)

    const window = new Window()
    window.document.write(html)
    expect(window.getComputedStyle(window.document.body).fontFamily).toContain('"Microsoft YaHei"')
    const rules = Array.from(window.document.styleSheets).flatMap(sheet => Array.from(sheet.cssRules))
    expect(rules.filter(rule => rule.type === window.CSSRule.FONT_FACE_RULE)).toHaveLength(names.length)
    expect(wrapper.getInlineStyles(htmlPath, false)).toBe(wrapper.getInlineStyles(htmlPath, true))
  })

  it('reuses processed CSS across wrapper instances and reloads a changed file', () => {
    const cssDir = mkdtempSync(path.join(tmpdir(), 'kkk-html-wrapper-'))
    const cssPath = path.join(cssDir, 'main.css')
    const fontPath = path.join(cssDir, 'sample.woff2')
    writeFileSync(cssPath, '@font-face { src: url(sample.woff2); }')
    writeFileSync(fontPath, 'sample font')

    const first = createWrapper(cssDir, cssDir).getInlineStyles('')
    expect(first).toContain('data:font/woff2;base64,')
    unlinkSync(fontPath)
    expect(createWrapper(cssDir, cssDir).getInlineStyles('')).toBe(first)

    writeFileSync(cssPath, 'body { color: red; }')
    expect(createWrapper(cssDir, cssDir).getInlineStyles('')).toBe('body { color: red; }')
  })
})

describe('DefaultLayout', () => {
  it('leaves no footer without a version or Restore ID', () => {
    const { document } = new Window()
    document.body.innerHTML = renderToStaticMarkup(createElement(DefaultLayout, {
      data: {},
      children: createElement('main', null, '内容')
    }))
    const container = document.getElementById('container')!
    expect(Array.from(container.children).map(child => child.tagName)).toEqual(['MAIN'])
  })

  it('shows a compact footer when only the Restore ID is set', () => {
    const { document } = new Window()
    document.body.innerHTML = renderToStaticMarkup(createElement(DefaultLayout, {
      data: {},
      watermarkTextBitSize: 0,
      children: createElement('main', null, '内容')
    }))
    const footer = document.querySelector('#container > [data-page-avoid-split]')!
    expect(footer.textContent).toBe('Restore ID: 0')
    expect(footer.classList.contains('py-6')).toBe(true)
  })
})
