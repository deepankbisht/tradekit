// Package a second copy that works directly from disk without a web server.
import { readFileSync, writeFileSync } from 'node:fs'

const read = name => readFileSync(name, 'utf8')
let html = read('dist/index.html')
  .replace(/<link[^>]*href="\.\/(assets\/[^"]+\.css)"[^>]*>/, (_, file) =>
    '<style>' + read('dist/' + file) + '</style>')
  .replace(/<script[^>]*src="\.\/(assets\/[^"]+\.js)"[^>]*><\/script>/, (_, file) =>
    '<script type="module">' + read('dist/' + file).replace(/<\/script/gi, '<\\/script') + '</script>')
if (html.includes('./assets/')) throw Error('Bundle still has external references')
const licenses = ['@fontsource-variable/dm-sans', 'react', 'react-dom', 'lucide-react', 'decimal.js']
  .map(name => name + '\n' + read('node_modules/' + name + (name === 'decimal.js' ? '/LICENCE.md' : '/LICENSE')))
const chartNotices = read('public/chart-notices.txt') + '\n' + read('node_modules/lightweight-charts/LICENSE')
licenses.push(chartNotices)
writeFileSync('dist/chart-notices.txt', chartNotices)
writeFileSync('TradeKit.html', html + '\n<!--\n' + licenses.join('\n') + '\n-->\n')
