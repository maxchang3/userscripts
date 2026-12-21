// ==UserScript==
// @name         知乎强制经典布局
// @description  强制知乎网页版使用经典布局，恢复旧版浅色配色。
// @icon         https://static.zhihu.com/heifetz/favicon.ico
// @namespace    com.zhihu.classic
// @version      0.0.7
// @license      MIT
// @match        https://www.zhihu.com/*
// @match        https://zhuanlan.zhihu.com/*
// @run-at       document-start
// @grant        none
// ==/UserScript==

;(() => {
  const IS_ZHUANLAN = location.hostname === 'zhuanlan.zhihu.com'

  // "1" -> t-shape（新版左侧导航），其他值 -> classic（旧版顶部导航）。
  const rawParse = JSON.parse
  JSON.parse = function (...args) {
    const data = Reflect.apply(rawParse, this, args)
    try {
      const layout = data?.initialState?.env?.abV2?.config?.paramMap?.wm_pc_Layout
      if (layout) layout.value = '0'
    } catch {}
    return data
  }

  // 只维护一份色表，RGB 映射由它生成。
  const HEX = {
    '#191b1f': '#121212',
    '#373a40': '#444444',
    '#535861': '#646464',
    '#81858f': '#8590a6',
    '#9196a1': '#999999',
    '#adb0b7': '#bfbfbf',
    '#09408e': '#175199',
    '#1772f6': '#056de8',
    '#18afff': '#03a9f4',
    '#8491a5': '#8590a6',
    '#c4c7ce': '#d3d3d3',
    '#ebeced': '#ebebeb',
    '#e8e9ed': '#ebebeb',
    '#f8f8fa': '#f6f6f6',
    '#f4f6f9': '#f6f6f6',
    '#d95350': '#f1403c',
    '#fa9d14': '#ff9607',
  }
  const hexToRgb = (hex) =>
    hex
      .match(/[\da-f]{2}/gi)
      .map((channel) => parseInt(channel, 16))
      .join(',')
  const RGB = Object.fromEntries(
    Object.entries(HEX).map(([from, to]) => [hexToRgb(from), hexToRgb(to)]),
  )

  const replaceRgb = (match, r, g, b, alpha = '') => {
    const color = RGB[`${r},${g},${b}`]
    if (!color) return match
    // 保留逗号 / 空格两种 CSS 语法及原有 alpha 部分。
    if (/^rgba?\(\s*\d+\s*,/i.test(match)) {
      return `${alpha ? 'rgba' : 'rgb'}(${color}${alpha})`
    }
    return `rgb(${color.replaceAll(',', ' ')}${alpha})`
  }

  const remap = (value) => {
    if (!value || typeof value !== 'string') return value
    if (value.includes('#')) {
      value = value.replace(/#[\da-f]{6}\b/gi, (color) => HEX[color.toLowerCase()] || color)
    }
    if (/rgb/i.test(value)) {
      value = value
        .replace(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(\s*,[^)]*)?\)/g, replaceRgb)
        .replace(/rgba?\(\s*(\d+)\s+(\d+)\s+(\d+)(\s*\/\s*[^)]+)?\)/g, replaceRgb)
    }
    return value
  }

  const processStyle = (style) => {
    const changed = []
    for (let i = 0; i < style.length; i++) {
      const property = style[i]
      const value = style.getPropertyValue(property)
      if (!value || (!value.includes('#') && !/rgb/i.test(value))) continue
      const replacement = remap(value)
      if (replacement !== value) {
        changed.push([property, replacement, style.getPropertyPriority(property)])
      }
    }
    // 先收集再写入，避免修改正在遍历的 CSSStyleDeclaration。
    for (const [property, value, priority] of changed) {
      style.setProperty(property, value, priority)
    }
  }

  const processRule = (rule) => {
    try {
      if (rule.style) processStyle(rule.style)
      if (rule.cssRules) {
        for (const nestedRule of rule.cssRules) processRule(nestedRule)
      }
    } catch {}
  }

  const processSheet = (sheet) => {
    try {
      for (const rule of sheet.cssRules) processRule(rule)
    } catch {}
  }

  // CSS-in-JS 运行时可能通过任一入口插入样式。
  try {
    for (const method of ['insertRule', 'replaceSync', 'replace']) {
      const original = CSSStyleSheet.prototype[method]
      if (!original) continue
      CSSStyleSheet.prototype[method] = function (cssText, ...args) {
        return original.call(this, remap(String(cssText)), ...args)
      }
    }
  } catch {}

  const ZHUANLAN_HEADER =
    'html.zhihu-classic-zhuanlan :is(header.AppHeader,header.LeanAppHeaderBar)'
  const LEGACY_CSS = `
    html[data-theme="light"] {
      --MapInfo:#056de8;--MapBrand:#056de8;--MapBrandAlt:#03a9f4;--MapInfoSub:#8590a6;--MapLink:#175199;
      --MapText02A:#121212;--MapText03A:#444;--MapText04A:#646464;--MapText05A:#8590a6;--MapText06A:#999;--MapText07A:#bfbfbf;
      --MapUIFrame03B:#121212;--MapUIFrame03C:#646464;--MapUIFrame08A:#d3d3d3;--MapUIFrame08B:#d3d3d3;
      --MapUIFrame09A:#ebebeb;--MapUIFrame09B:#ebebeb;--MapUIFrame09C:#ebebeb;--MapUIFrame10A:#f6f6f6;--MapUIFrame10C:#f6f6f6;
      --MapCriticalHot:#f1403c;--MapCriticalTip:#f1403c;--MapFavorite:#ff9607;
    }
    /* 旧版灰底与白色卡片；覆盖 CSS-in-JS 写入的白色 body 背景。 */
    html[data-theme="light"],html[data-theme="light"] body { background-color:#f6f6f6 !important; }
    /* React 重渲染为 classic 前隐藏新版 SSR 首屏。 */
    #root { visibility:hidden !important;opacity:0 !important; }
    html.zhihu-classic-ready #root { visibility:visible !important;opacity:1 !important; }

    /* 专栏仍使用 Lean 头部结构；classic 下侧边栏变量为 0，需要重排头部。 */
    ${ZHUANLAN_HEADER} > div:first-of-type {
      display:flex!important;align-items:center!important;gap:16px!important;width:100%!important;max-width:1378px!important;
      box-sizing:border-box!important;padding:0 20px!important;margin:0 auto!important;height:58px!important;
    }
    ${ZHUANLAN_HEADER} > div:first-of-type > a[aria-label="知乎"] {
      position:static!important;left:auto!important;top:auto!important;height:100%!important;flex:0 0 auto!important;
    }
    ${ZHUANLAN_HEADER} > div:first-of-type > div:nth-child(2) {
      margin-left:0!important;flex:1 1 0%!important;min-width:0!important;height:100%!important;overflow:visible!important;
    }
    ${ZHUANLAN_HEADER} > div:first-of-type > div:nth-child(2) > div:first-child {
      display:flex!important;align-items:center!important;gap:16px!important;width:100%!important;height:100%!important;
    }
    ${ZHUANLAN_HEADER} > div:first-of-type > div:nth-child(2) > div:first-child > nav {
      flex:0 0 auto!important;height:100%!important;
    }
    ${ZHUANLAN_HEADER} > div:first-of-type > div:nth-child(2) > div:first-child > div:has(> .TopNavigationSearchBar) {
      flex:1 1 0%!important;width:auto!important;min-width:0!important;display:flex!important;align-items:center!important;
    }
    ${ZHUANLAN_HEADER} .TopNavigationSearchBar { width:100%!important;flex:1 1 auto!important; }
    ${ZHUANLAN_HEADER} > div:first-of-type > div:nth-child(2) > div:first-child > div:last-child {
      flex:0 0 auto!important;width:auto!important;margin-left:0!important;justify-content:flex-end!important;
    }
    /* 下滑后第二个面板显示文章标题，取消新版居中偏移以免标题溢出屏幕。 */
    ${ZHUANLAN_HEADER} > div:first-of-type > div:nth-child(2) > div:first-child + div {
      left:0!important;right:0!important;transform:none!important;width:100%!important;max-width:none!important;
    }
    ${ZHUANLAN_HEADER} > div:first-of-type > div:last-child {
      position:relative!important;left:auto!important;right:auto!important;top:auto!important;height:100%!important;width:auto!important;
      display:flex!important;align-items:center!important;pointer-events:auto!important;flex:0 0 auto!important;margin:0!important;
    }
  `

  let styleAttached = false
  const ensureEarlyStyle = () => {
    if (styleAttached) return true
    const root = document.documentElement
    if (!root) return false

    root.classList.toggle('zhihu-classic-zhuanlan', IS_ZHUANLAN)
    const style = document.createElement('style')
    style.id = 'zhihu-legacy-palette'
    style.textContent = LEGACY_CSS
    ;(document.head || root).appendChild(style)
    styleAttached = true
    return true
  }

  // document-start 时 documentElement 可能尚未解析出来。
  if (!ensureEarlyStyle()) {
    const styleObserver = new MutationObserver(() => {
      if (ensureEarlyStyle()) styleObserver.disconnect()
    })
    styleObserver.observe(document, { childList: true, subtree: true })
  }

  let revealed = false
  const reveal = () => {
    if (revealed) return
    revealed = true
    ensureEarlyStyle()
    document.documentElement.classList.add('zhihu-classic-ready')
  }

  const isClassicReady = () => {
    if (document.querySelector('aside')) return false
    if (document.querySelector('header.AppHeader')) return true
    // 专栏最终仍使用 Lean 头部；主站出现它时则还处于重渲染中间态。
    return IS_ZHUANLAN && Boolean(document.querySelector('header.LeanAppHeaderBar'))
  }

  const fixInline = (element) => {
    const value = element.getAttribute('style')
    if (!value || (!value.includes('#') && !/rgb/i.test(value))) return
    const replacement = remap(value)
    if (replacement !== value) element.setAttribute('style', replacement)
  }

  const boot = () => {
    ensureEarlyStyle()
    for (const sheet of document.styleSheets) processSheet(sheet)
    document.querySelectorAll('[style]').forEach(fixInline)

    // 样式表加载事件不冒泡，但可以在捕获阶段处理；慢速样式也不需要定时全量重扫。
    document.addEventListener(
      'load',
      ({ target }) => {
        if (target.tagName === 'LINK' && target.relList.contains('stylesheet')) {
          processSheet(target.sheet)
        }
      },
      true,
    )
    if (isClassicReady()) reveal()

    // 首屏 reveal 与后续动态样式共用一个 observer。
    const observer = new MutationObserver((mutations) => {
      if (!revealed && isClassicReady()) reveal()

      for (const mutation of mutations) {
        if (mutation.type === 'attributes') {
          fixInline(mutation.target)
          continue
        }
        for (const node of mutation.addedNodes) {
          if (node.nodeType === Node.TEXT_NODE) {
            if (node.parentNode?.tagName === 'STYLE') processSheet(node.parentNode.sheet)
            continue
          }
          if (node.nodeType !== Node.ELEMENT_NODE) continue

          if (node.tagName === 'STYLE') {
            processSheet(node.sheet)
            continue
          }
          if (node.hasAttribute('style')) fixInline(node)
          node.querySelectorAll('style').forEach((style) => processSheet(style.sheet))
          node.querySelectorAll('[style]').forEach(fixInline)
        }
      }
    })
    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['style'],
    })

    setTimeout(reveal, 5000)
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, { once: true })
  } else {
    boot()
  }
})()
