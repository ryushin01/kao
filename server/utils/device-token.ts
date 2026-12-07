// [파일 설명] 실차 장치 토큰을 만들고 해시합니다. 토큰 원문은 장치에만 주고, 저장소에는 SHA-256 해시만 둡니다(비밀번호처럼 새어도 원문을 알 수 없게).
import { createHash, randomBytes } from 'node:crypto'

/**
 * 장치 토큰 형식. 서버(devices.ts)와 장치 관리 스크립트(scripts/devices.mjs)가 함께 씁니다
 * (Node가 TS 파일을 그대로 불러오도록 런타임 의존은 node:crypto만).
 */

/** 장치 토큰 앞머리. 공용 토큰(INGEST_TOKEN)과 섞이지 않게 구분합니다. */
export const DEVICE_TOKEN_PREFIX = 'kaod_'

export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex')
export const createDeviceToken = () => `${DEVICE_TOKEN_PREFIX}${randomBytes(32).toString('base64url')}`
export const createWebhookSecret = () => randomBytes(32).toString('base64url')
