// 새 비밀번호 규칙 (core/password.js)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { passwordProblem } from '../src/core/password.js'

const me = { current: 'old-pass-phrase-1', loginId: 'dev1', name: '박개발', email: 'dev1@example.com' }

test('길이 15자 이상이면 조합 규칙 없이 통과 · 문장 · 한글도 됨', () => {
  assert.equal(passwordProblem('blue river morning', me), null)
  assert.equal(passwordProblem('오늘은 비가 오는 화요일 아침', me), null)
})

test('거절: 짧음 · 72바이트 초과 · 현재와 같음 · 반복 · 아이디/이메일 포함 · 흔한 패턴', () => {
  assert.match(passwordProblem('short pass 1', me), /15자/)
  assert.match(passwordProblem('가'.repeat(25), me), /너무 깁니다/)
  assert.match(passwordProblem('old-pass-phrase-1', me), /같습니다/)
  assert.match(passwordProblem('aaaaaaaaaaaaaaaaaaaa', me), /반복/)
  assert.match(passwordProblem('my account dev1 forever', me), /아이디/)
  assert.match(passwordProblem('qwerty keyboard sunshine', me), /흔하게/)
  assert.match(passwordProblem('my password is long', me), /흔하게/)
})
