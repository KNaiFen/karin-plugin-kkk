import { app as karinApp } from 'node-karin'
import express from 'node-karin/express'

import { apiRouter } from './api'
import { getVideoRouter, videoPreviewEventsRouter, videoStreamRouter } from './router'

const app = express.Router()
app.use(express.json())
app.use(express.urlencoded({ extended: true }))

// 视频流服务
app.get('/stream/:token', videoStreamRouter)
app.get('/video/:token', getVideoRouter)
app.get('/video/:token/events', videoPreviewEventsRouter)

// v1 API 路由
app.use('/v1', apiRouter)

/** 将子路由挂载到主路由上 */
karinApp.use('/api/kkk', app)
