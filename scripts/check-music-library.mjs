import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import vm from 'node:vm'
import { createPinia, defineStore, setActivePinia } from 'pinia'
import ts from 'typescript'
import { computed, ref } from 'vue'

const source = (await fs.readFile('app/stores/music.ts', 'utf8')).replace(/^import .*$/gm, '').replace(/export /g, '')
const code = ts.transpileModule(`${source}\nglobalThis.storeFactory = useMusicStore`, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText
const data = new Map()
let callback
let delay
let cleared = false
const context = vm.createContext({ ref, computed, defineStore, useAppConfig: () => ({ music: { defaultVolume: 0.6 } }), localStorage: { getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) }, setTimeout: (fn, ms) => {
	callback = fn
	delay = ms
	return 1
}, clearTimeout: () => { cleared = true } })
vm.runInContext(code, context)
setActivePinia(createPinia())
const store = context.storeFactory()
const song = { id: '1', name: 'Song', artist: 'Artist' }
store.toggleFavorite(song)
assert.equal(store.favorites.length, 1)
assert.equal(JSON.parse(data.get('music-player.library')).favorites[0].id, '1')
store.toggleFavorite(song)
assert.equal(store.favorites.length, 0)
for (let i = 0; i < 310; i++) store.toggleFavorite({ ...song, id: String(i) })
assert.equal(store.favorites.length, 300)
store.setSleepTimer(30)
assert.equal(delay, 30 * 60000)
assert.ok(store.sleepDeadline > Date.now())
store.setSleepTimer(0)
assert.equal(store.sleepDeadline, 0)
assert.equal(cleared, true)
store.setSleepTimer(Number.NaN)
assert.equal(store.sleepDeadline, 0)
store.setSleepTimer(999)
assert.equal(delay, 180 * 60000)
callback()
assert.equal(store.sleepDeadline, 0)
console.log('PASS: favorite toggle, persistence, 300-item cap, sleep scheduling, cancel, invalid input, 180-minute cap, expiry')
