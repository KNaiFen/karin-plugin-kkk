import { builtinModules } from 'node:module'
import path, { resolve } from 'node:path'
import { fileURLToPath, URL } from 'node:url'

import tailwindcss from '@tailwindcss/vite'
import { DevTools } from '@vitejs/devtools'
import react from '@vitejs/plugin-react'
import { codeInspectorPlugin } from 'code-inspector-plugin'
import { defineConfig } from 'vite'
import checker from 'vite-plugin-checker'

import { mockApiPlugin } from './src/dev/vite-mock-plugin'

const __dirname = fileURLToPath(new URL('.', import.meta.url))
const nodeKarinDistDir = resolve(__dirname, '../../node_modules/node-karin/dist/module')
const nodeKarinDevAliases = {
  'node-karin/lodash': resolve(nodeKarinDistDir, 'lodash.mjs')
}

export default defineConfig(({ command }) => {
  // 基础配置
  const baseConfig = {
    plugins: [
      // DevTools 仅在需要时启用，避免 Vue 警告
      // DevTools(),
      codeInspectorPlugin({
        bundler: 'vite',
        showSwitch: true,
        hotKeys: ['shiftKey', 'altKey'],
        exclude: [
          // 排除左侧工具栏和中间工具栏，避免被检查器检测
          /App\.tsx.*左侧垂直工具栏/,
          /App\.tsx.*中间垂直工具栏/
        ]
      }),
      react(),
      tailwindcss()
    ],
    resolve: {
      alias: [
        { find: '@kkk/richtext', replacement: resolve(__dirname, '../richtext/src/index.ts') },
        { find: '@', replacement: resolve(__dirname, './src') }
      ]
    }
  }

  // 开发模式
  if (command === 'serve') {
    return {
      ...baseConfig,
      resolve: {
        alias: [
          ...baseConfig.resolve.alias,
          ...Object.entries(nodeKarinDevAliases).map(([find, replacement]) => ({ find, replacement }))
        ]
      },
      plugins: [
        ...baseConfig.plugins,
        DevTools(),
        mockApiPlugin(),
        checker({
          // e.g. use TypeScript check
          typescript: true
        })
      ],
      root: path.resolve(__dirname, './src/dev'),
      publicDir: path.resolve(__dirname, './public'),
      server: {
        port: 5174
      },
      define: {
        __DEV__: true,
        // Vue feature flags (消除警告)
        __VUE_OPTIONS_API__: true,
        __VUE_PROD_DEVTOOLS__: false,
        __VUE_PROD_HYDRATION_MISMATCH_DETAILS__: false
      },
      build: {
        sourcemap: true,
        rolldownOptions: {
          devtools: {} // enable devtools mode
        }
      }
    }
  }

  // 模板包只构建自身产物，由 core 的构建流程统一复制发布资源。
  return {
    ...baseConfig,
    emptyOutDir: true,
    plugins: baseConfig.plugins,
    build: {
      lib: {
        entry: {
          index: resolve(__dirname, 'src/index.ts'),
          server: resolve(__dirname, 'src/server.ts')
        },
        formats: ['es']
      },
      outDir: 'dist',
      cssCodeSplit: false,
      rolldownOptions: {
        external: [
          ...builtinModules,
          ...builtinModules.map((mod) => `node:${mod}`),
          ...['', '/express', '/root', '/lodash', '/yaml', '/axios', '/log4js', '/template'].map(p => `node-karin${p}`)
        ],
        output: {
          format: 'es',
          inlineDynamicImports: false,
          manualChunks: (id) => {
            if (id.includes('/src/components/') || id.includes('\\src\\components\\')) {
              return 'template'
            }

            // 主要依赖文件放到deps目录
            if (id.includes('/src/main.ts') || id.includes('\\src\\main.ts') ||
              id.includes('/src/utils/') || id.includes('\\src\\utils\\') ||
              id.includes('/src/config/') || id.includes('\\src\\config\\') ||
              id.includes('/src/types/') || id.includes('\\src\\types\\')) {
              return 'deps/main'
            }

            // React相关依赖
            if (id.includes('react') || id.includes('react-dom')) {
              return 'deps/react'
            }

            // 其他第三方库
            if (id.includes('node_modules')) {
              return 'deps/vendor'
            }

            // 其他模块保持默认行为
            return undefined
          },
          assetFileNames: (assetInfo) => {
            if (assetInfo.name?.endsWith('.css')) {
              return 'main.css'
            }
            return 'assets/[name].[hash][extname]'
          },
          chunkFileNames: (chunkInfo) => {
            if (chunkInfo.name === 'template') {
              return 'template.js'
            }
            if (chunkInfo.name?.startsWith('deps/')) {
              return `${chunkInfo.name}.js`
            }
            return 'chunks/[name].[hash].js'
          },
          entryFileNames: (chunkInfo) => {
            if (chunkInfo.name === 'index') {
              return 'index.js'
            }
            return '[name].js'
          }
        }
      },
      target: 'esnext',
      minify: false
    }
  }
})
