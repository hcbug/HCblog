#!/usr/bin/env node

import { createHash } from 'node:crypto'
import process from 'node:process'
import { outro, password } from '@clack/prompts'

// 生成文章锁密码的 SHA-256 摘要，复制到文章 frontmatter 的 password 字段
const pwd = (await password({
	message: '请输入要加密的密码',
	validate: val => val?.trim() === '' ? '密码不能为空' : undefined,
}))?.trim()

if (!pwd) {
	outro('已取消')
	process.exit(0)
}

const hash = createHash('sha256').update(pwd).digest('hex')
outro(`密码的 SHA-256 摘要（粘贴到文章 frontmatter 的 password 字段）：\n${hash}`)
