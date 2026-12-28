import { loadEnv } from 'vite'
import { marketMiddleware } from './server/market.mjs'

function quotes(server) {
  const env=loadEnv(server.config.mode,server.config.root,'UPSTOX_ANALYTICS_TOKEN')
  server.middlewares.use(marketMiddleware(env.UPSTOX_ANALYTICS_TOKEN?.trim()))
}

export default {
  plugins: [{name:'tradekit-quotes',configureServer:quotes,configurePreviewServer:quotes}],
  base: './',
  build: {
    assetsInlineLimit: 200000,
    modulePreload: false,
    target: 'es2022',
  },
}
