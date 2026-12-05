#!/usr/bin/env node
// 校验 Nitro 构建产物完整性：
// 扫描 .output/server 下所有脚本的相对引用（from "./x.mjs" / import("./x.mjs") / require("./x.mjs")），
// 若被引用的文件不存在（典型症状：server.mjs 引用了未生成的 chunk），则以非 0 退出。
// 用法：node deploy/verify-output.mjs [入口目录，默认 .output/server]

import { existsSync } from 'node:fs'
import { readdir, readFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import process from 'node:process'

const root = resolve(process.argv[2] ?? '.output/server')

if (!existsSync(root)) {
	console.error(`[verify-output] 目录不存在：${root}`)
	process.exit(1)
}

const scripts = []
async function walk(dir) {
	for (const entry of await readdir(dir, { withFileTypes: true })) {
		const full = join(dir, entry.name)
		if (entry.isDirectory()) {
			await walk(full)
		}
		else if (/\.(?:mjs|js|cjs)$/.test(entry.name)) {
			scripts.push(full)
		}
	}
}
await walk(root)

// 只匹配以 . 开头的相对说明符（外部包名跳过）
const specifierRe = /(?:from\s*|import\s*\(\s*|require\s*\(\s*)(["'])(\.[^"'\n]+)\1/g

const missing = []
for (const file of scripts) {
	const code = await readFile(file, 'utf8')
	for (const match of code.matchAll(specifierRe)) {
		const specifier = match[2].split(/[?#]/)[0]
		if (!existsSync(resolve(dirname(file), specifier))) {
			missing.push({ specifier, importer: file })
		}
	}
}

if (missing.length) {
	console.error(`[verify-output] 发现 ${missing.length} 个缺失的被引用文件：`)
	const seen = new Set()
	for (const item of missing) {
		const line = `${item.specifier}  <-  ${item.importer}`
		if (seen.has(line))
			continue
		seen.add(line)
		if (seen.size <= 40)
			console.error(`  ${line}`)
	}
	if (seen.size > 40)
		console.error(`  ... 其余 ${seen.size - 40} 条省略`)
	process.exit(1)
}

console.log(`[verify-output] 通过：${scripts.length} 个脚本，相对引用均存在`)
