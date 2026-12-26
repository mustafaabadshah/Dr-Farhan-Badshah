import fs from 'node:fs'
import path from 'node:path'
import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tsconfigPaths from 'vite-tsconfig-paths'
import tailwindcss from '@tailwindcss/vite'
import { TanStackRouterVite } from '@tanstack/router-plugin/vite'
import { handleChatRequest } from './src/lib/chatbot/server-handler'

function cmsSyncPlugin(serverEnv: Record<string, string>) {
  return {
    name: 'cms-sync-plugin',
    configureServer(server: any) {
      server.middlewares.use('/api/chat', (req: any, res: any) => {
        let body = ''
        let aborted = false
        req.on('data', (chunk: any) => {
          body += chunk
          if (body.length > 32_000) {
            aborted = true
            res.statusCode = 413
            res.setHeader('Content-Type', 'application/json')
            res.end(JSON.stringify({ error: 'Request body too large' }))
            req.destroy()
          }
        })
        req.on('end', () => {
          if (aborted) return
          void handleChatRequest(req, res, body, { isDev: true, env: serverEnv }).catch((err) => {
            if (!res.headersSent) {
              res.statusCode = 500
              res.setHeader('Content-Type', 'application/json')
              res.end(JSON.stringify({ error: String(err) }))
            } else {
              res.end()
            }
          })
        })
      })

      server.middlewares.use('/api/save-cms-data', (req: any, res: any) => {
        if (req.method === 'POST') {
          let body = ''
          req.on('data', (chunk: any) => {
            body += chunk
          })
          req.on('end', () => {
            try {
              const data = JSON.parse(body)
              const jsonPath = path.resolve(__dirname, 'src/data/cms-data.json')
              fs.writeFileSync(jsonPath, JSON.stringify(data, null, 2), 'utf8')
              res.setHeader('Content-Type', 'application/json')
              res.end(JSON.stringify({ success: true, message: 'Saved to disk successfully' }))
            } catch (err) {
              res.statusCode = 500
              res.setHeader('Content-Type', 'application/json')
              res.end(JSON.stringify({ success: false, error: String(err) }))
            }
          })
        } else {
          res.statusCode = 405
          res.end('Method Not Allowed')
        }
      })
    },
  }
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const serverEnv = loadEnv(mode, process.cwd(), '')

  return {
    plugins: [
      TanStackRouterVite({ target: 'react', autoCodeSplitting: false }),
      react(),
      tsconfigPaths(),
      tailwindcss(),
      cmsSyncPlugin(serverEnv),
    ],
    build: {
      rollupOptions: {
        output: {
          manualChunks: {
            'vendor-react': ['react', 'react-dom'],
            'vendor-router': ['@tanstack/react-router', '@tanstack/react-query'],
            'vendor-ui': [
              '@radix-ui/react-dialog',
              '@radix-ui/react-accordion',
              '@radix-ui/react-select',
              '@radix-ui/react-tabs',
              '@radix-ui/react-tooltip',
            ],
            'vendor-charts': ['recharts'],
            'vendor-icons': ['lucide-react', 'react-icons'],
          },
        },
      },
    },
  }
})


