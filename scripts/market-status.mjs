#!/usr/bin/env node
// A missing listing, a namesake and a network error are different outcomes.
import { readFileSync, appendFileSync } from 'node:fs'
const ours = 'lili-luo/dsh-plugin-bundle'
const { plugins } = JSON.parse(readFileSync(new URL('../index.json', import.meta.url)))
const sources = [
  ['Awesome catalog', 'https://awesome-dsh-plugin.com/plugins.json'],
  ['Awesome Discover', 'https://awesome-dsh-plugin.com/index.json'],
  ['DSH Open', 'https://dshopen.org/index.json'],
  ['DSH Store', 'https://dsh.store/registry/catalog-index.json'],
  ['DSH Works', 'https://dsh.works/awesome-dsh-plugins/plugins.json'],
  ['Topic index', 'https://whoishuhu.github.io/dsh-plugin-index/index.json'],
  ['Community store', 'https://qianyumeng0228.github.io/dsh-store/index-installable.json'],
]
async function json(url, missingOK = false) {
  const res = await fetch(url, { signal: AbortSignal.timeout(url.startsWith('https://whoishuhu.github.io/') ? 90000 : 30000), credentials: 'omit' })
  if (missingOK && res.status === 404) return null
  if (!res.ok) throw Error(`HTTP ${res.status}`)
  let size = 0
  const chunks = []
  for await (const part of res.body) {
    size += part.length
    if (size > 128 * 1024 * 1024) throw Error('Index too large')
    chunks.push(part)
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'))
}
function owned(row, name) {
  const source = row.versions?.[0]?.source ?? row.source
  const urls = [row.repo, row.repository?.url, row.repository, row.url, row.repositoryUrl, source?.url, row.homepage]
    .filter(v => typeof v === 'string').map(v => v.replace(/^(?:git\+)?https:\/\/github\.com\//i, '').replace(/\.git(?=$|[#?/])/, ''))
    .filter(v => v === ours || v.startsWith(`${ours}/`) || v.startsWith(`${ours}#`))
  if (!urls.length) return false
  const paths = [row.path, row.pluginPath, row.repository?.directory, source?.path,
    ...urls.map(url => url.match(/\/tree\/[^/]+\/([^?#]+)/)?.[1])].filter(Boolean)
  if (paths.length) return paths.some(p => p === name || p === `${name}/`)
  return [row.name, row.packageName, row.id].some(v => [name, `@lili-luo/${name}`, `${ours}#${name}`].includes(v))
}
const show = version => typeof version === 'string' && /^\d+[.\w+-]{1,48}$/.test(version) ? version : 'listed'
const lines = ['# DSH · public listing check', '', new Date().toISOString(), '',
  `| Channel | ${plugins.map(p => p.name).join(' | ')} |`, `|---|${'---|'.repeat(plugins.length)}`,
  `| Own index | ${plugins.map(p => p.versions[0].version).join(' | ')} |`]
for (const [label, url] of sources) {
  let cells
  try {
    const index = await json(url)
    const entries = [index.plugins, index.items, index.entries, index.records, index].find(Array.isArray)
    if (!entries?.length) throw Error('Unknown schema')
    const matches = entries.filter(r => JSON.stringify(r).includes(ours))
    cells = plugins.map(({ name }) => {
      const row = matches.find(r => owned(r, name))
      if (!row) return '—'
      const status = ['approved', 'blocked', 'unlisted', 'pending', 'unverified'].includes(row.status) ? ` (${row.status})` : ''
      return show(row.versions?.[0]?.version ?? row.version) + status
    })
  } catch (err) {
    console.warn(label, err.message.slice(0, 100)); cells = plugins.map(() => '?')
  }
  lines.push(`| [${label}](${url}) | ${cells.join(' | ')} |`)
}
const npm = await Promise.all(plugins.map(async ({ name }) => {
  try {
    const p = await json(`https://registry.npmjs.org/@lili-luo%2F${name}/latest`, true)
    if (!p) return '—'
    return p.repository?.directory === name && p.repository?.url === `git+https://github.com/${ours}.git` ? show(p.version) : 'verify owner'
  } catch { return '?' }
}))
lines.push(`| npm (@lili-luo) | ${npm.join(' | ')} |`, '', '— = not matched by owner and package/path; ? = unavailable. Listing does not imply approval or installability.')
const report = lines.join('\n') + '\n'
process.stdout.write(report)
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, report)
