// 화면은 이 파일의 api 만 사용 → .env 의 VITE_USE_MOCK 으로 목 / 실제 API 전환
import * as mock from './mock'
import * as http from './http'

export const USE_MOCK = import.meta.env.VITE_USE_MOCK !== 'false'
export const api = USE_MOCK ? mock : http
export const dayIndex = mock.dayIndex
