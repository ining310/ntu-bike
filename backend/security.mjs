import {
  createCipheriv, createDecipheriv, createHash, randomBytes, scrypt, timingSafeEqual,
} from 'node:crypto'
import { promisify } from 'node:util'

const derive = promisify(scrypt)

export async function hashPassword(password) {
  const salt = randomBytes(16)
  const digest = await derive(password, salt, 32)
  return `scrypt:${salt.toString('hex')}:${digest.toString('hex')}`
}

export async function verifyPassword(password, stored) {
  if (!/^scrypt:[0-9a-f]{32}:[0-9a-f]{64}$/.test(stored ?? '')) return false
  const [, salt, digest] = stored.split(':')
  return timingSafeEqual(await derive(password, Buffer.from(salt, 'hex'), 32), Buffer.from(digest, 'hex'))
}

function lockKey() {
  const key = process.env.NTUBIKE_LOCK_KEY ?? ''
  if (!/^[0-9a-f]{64}$/i.test(key)) {
    throw new Error('NTUBIKE_LOCK_KEY must contain 64 hexadecimal characters')
  }
  return Buffer.from(key, 'hex')
}

export function encryptLockPassword(password) {
  const nonce = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', lockKey(), nonce)
  const encrypted = Buffer.concat([cipher.update(password, 'utf8'), cipher.final()])
  return Buffer.concat([nonce, cipher.getAuthTag(), encrypted]).toString('base64')
}

export function decryptLockPassword(stored) {
  const encrypted = Buffer.from(stored, 'base64')
  const decipher = createDecipheriv('aes-256-gcm', lockKey(), encrypted.subarray(0, 12))
  decipher.setAuthTag(encrypted.subarray(12, 28))
  return Buffer.concat([decipher.update(encrypted.subarray(28)), decipher.final()]).toString('utf8')
}

export const tokenHash = (token) => createHash('sha256').update(token).digest('hex')
