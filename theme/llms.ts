import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import type { DefaultTheme, HeadConfig, MarkdownRenderer, SiteConfig } from 'vitepress'

interface Options {
  title: string
  description: string
  hostname: string
  sidebar: DefaultTheme.SidebarItem[]
}

interface Page {
  body: string
  description?: string
  home: boolean
}

const FENCE = /^ {0,3}(`{3,}|~{3,})/
const INLINE = /(`+)[^`]*?\1|\]\(([^)\s]+)/g
const DEFINITION = /^( {0,3}\[[^\]]+\]:\s*)(\S+)/
const ABSOLUTE = /^([a-z][a-z\d+.-]*:|\/\/)/i

// Rewrites link destinations outside code: fenced blocks, inline code spans.
function rewriteLinks(body: string, resolve: (href: string) => string) {
  let fence = ''

  return body.split('\n').map((line) => {
    const marker = line.match(FENCE)?.[1]

    if (fence) {
      if (marker && marker[0] === fence[0] && marker.length >= fence.length && line.trim() === marker) fence = ''
      return line
    }

    if (marker) {
      fence = marker
      return line
    }

    return line
      .replace(DEFINITION, (_, label, href) => label + resolve(href))
      .replace(INLINE, (match, ticks, href) => (ticks ? match : `](${resolve(href)}`))
  }).join('\n')
}

/**
 * Serves every page as Markdown, plus llms.txt and llms-full.txt, from the Markdown VitePress
 * renders: includes already expanded, frontmatter already parsed.
 * Relative links are made absolute, to a page's .md where one is published.
 */
export function llms({ title, description, hostname, sidebar }: Options) {
  const pages = new Map<string, Page>()

  const published = (file: string) => {
    const page = pages.get(file)
    return page !== undefined && !page.home
  }

  const htmlUrl = (file: string) => `${hostname}/${file.replace(/(^|\/)index\.md$/, '$1').replace(/\.md$/, '')}`

  const resolve = (href: string, from: string) => {
    if (ABSOLUTE.test(href)) return href

    const url = new URL(href, htmlUrl(from))
    const path = decodeURIComponent(url.pathname).slice(1).replace(/\.html$/, '')
    const candidates = path.endsWith('.md')
      ? [path]
      : path === '' || path.endsWith('/') ? [`${path}index.md`] : [`${path}.md`, `${path}/index.md`]
    const target = candidates.find(published)

    return target ? `${hostname}/${target}${url.search}${url.hash}` : url.href
  }

  const document = (file: string) => {
    const { body, description } = pages.get(file)!
    const frontmatter = [`url: ${hostname}/${file}`, ...(description ? [`description: ${JSON.stringify(description)}`] : [])]

    return `---\n${frontmatter.join('\n')}\n---\n\n${rewriteLinks(body, href => resolve(href, file)).trim()}\n`
  }

  const fileOf = (link: string) => resolve(link, 'index.md').slice(hostname.length + 1)

  const entries = (items: DefaultTheme.SidebarItem[] = []): { text: string, file: string }[] => items.flatMap(item => [
    ...(item.link && published(fileOf(item.link)) ? [{ text: item.text ?? '', file: fileOf(item.link) }] : []),
    ...entries(item.items),
  ])

  return {
    markdown(md: MarkdownRenderer) {
      md.core.ruler.push('kloudkit-llms', (state) => {
        const { relativePath, content, frontmatter = {} } = state.env

        if (relativePath && typeof content === 'string') {
          pages.set(relativePath, { body: content, description: frontmatter.description, home: frontmatter.layout === 'home' })
        }
      })
    },

    head(relativePath: string): HeadConfig[] {
      return [
        ...(published(relativePath) ? [['link', { rel: 'alternate', type: 'text/markdown', href: `/${relativePath}` }] as HeadConfig] : []),
        ['link', { rel: 'describedby', href: '/llms.txt' }],
      ]
    },

    async write({ outDir }: SiteConfig) {
      const sections = sidebar.map(group => ({ text: group.text ?? '', entries: entries([group]) }))
      const listed = new Set(sections.flatMap(section => section.entries.map(entry => entry.file)))
      const others = [...pages.keys()].filter(file => published(file) && !listed.has(file)).sort()

      if (others.length) {
        sections.push({ text: 'Other', entries: others.map(file => ({ text: file.replace(/\.md$/, ''), file })) })
      }

      const toc = sections.filter(section => section.entries.length).map(section => [
        `### ${section.text}`,
        '',
        ...section.entries.map(({ text, file }) => {
          const summary = pages.get(file)!.description
          return `- [${text}](${hostname}/${file})${summary ? `: ${summary}` : ''}`
        }),
      ].join('\n'))

      const files = [...listed, ...others]

      await Promise.all(files.map(async (file) => {
        const path = join(outDir, file)
        await mkdir(dirname(path), { recursive: true })
        await writeFile(path, document(file))
      }))

      await writeFile(join(outDir, 'llms.txt'), `# ${title}\n\n> ${description}\n\n## Table of Contents\n\n${toc.join('\n\n')}\n`)
      await writeFile(join(outDir, 'llms-full.txt'), files.map(document).join('\n'))
    },
  }
}
