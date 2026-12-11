// API Key 암호화 · AES-256-GCM (키 = APP_SECRET 에서 유도)
import crypto from 'node:crypto'
import { config } from './config.js'

const KEY = crypto.scryptSync(config.appSecret, 'pm-llm-settings', 32)

export function encrypt(plain) {
  if (!plain) return ''
  const iv = crypto.randomBytes(12)
  const c = crypto.createCipheriv('aes-256-gcm', KEY, iv)
  const enc = Buffer.concat([c.update(plain, 'utf8'), c.final()])
  return ['v1', iv.toString('base64'), c.getAuthTag().toString('base64'), enc.toString('base64')].join(':')
}

export function decrypt(stored) {
  if (!stored) return ''
  const [, iv, tag, enc] = stored.split(':')
  const d = crypto.createDecipheriv('aes-256-gcm', KEY, Buffer.from(iv, 'base64'))
  d.setAuthTag(Buffer.from(tag, 'base64'))
  return Buffer.concat([d.update(Buffer.from(enc, 'base64')), d.final()]).toString('utf8')
}

export const mask = (plain) => (plain ? '••••••••' + plain.slice(-4) : '')
