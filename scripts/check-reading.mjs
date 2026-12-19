import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import vm from 'node:vm'
import { createPinia, defineStore, setActivePinia } from 'pinia'
import ts from 'typescript'
import { ref } from 'vue'

const source = await fs.readFile('app/stores/reading.ts', 'utf8')
const code = ts.transpileModule(`${source.replace('export const useReadingStore', 'const useReadingStore').replace('import.meta.client', 'true')}\nglobalThis.storeFactory = useReadingStore`, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText
const data = new Map()
const context = vm.createContext({ ref, defineStore, localStorage: { getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) } })
vm.runInContext(code.replace(/export \{\};?/, ''), context)
setActivePinia(createPinia())
let store = context.storeFactory()
store.init()
store.toggle('/a')
assert.equal(store.bookmarks.includes('/a'), true)
store.toggle('/a')
assert.equal(store.bookmarks.length, 0)
for (let index = 0; index < 55; index++) store.record(`/p${index}`, `Article ${index}`, 2)
assert.equal(store.history.length, 50)
assert.equal(store.history[0].progress, 1)
store.record('/p54', 'Again', -1)
assert.equal(store.history.length, 50)
assert.equal(store.history[0].progress, 0)
setActivePinia(createPinia())
store = context.storeFactory()
store.init()
assert.equal(store.history.length, 50)
store.clear()
assert.equal(store.history.length, 0)
data.set('blog.reading.v1', '{invalid')
setActivePinia(createPinia())
store = context.storeFactory()
assert.doesNotThrow(() => store.init())
assert.equal(store.history.length, 0)
console.log('PASS: bookmarks, deduplication, 50-item cap, progress clamp, persistence, clear, malformed storage')
