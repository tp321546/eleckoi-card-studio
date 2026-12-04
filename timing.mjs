import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import vm from 'node:vm'

const D = process.cwd() + '/prototype/'
function makeEl(id) {
  return { id: id || '', innerHTML: '', textContent: '', className: '', value: '', placeholder: '', disabled: false, files: null, width: 0, height: 0,
    style: { display: '', backgroundImage: '', filter: '', opacity: '', transform: '', setProperty() {}, removeProperty() {} },
    classList: { add() {}, remove() {}, toggle() {}, contains() { return false } },
    addEventListener() {}, removeEventListener() {}, setAttribute() {}, getAttribute() { return null }, removeAttribute() {}, hasAttribute() { return false },
    querySelector() { return makeEl() }, querySelectorAll() { return [] }, focus() {}, click() {}, appendChild() {}, remove() {}, select() {}, parentNode: null }
}
const els = new Map()
const document = { body: makeEl('body'), documentElement: makeEl('html'),
  getElementById(id) { if (!els.has(id)) els.set(id, makeEl(id)); return els.get(id) },
  querySelector() { return makeEl() }, querySelectorAll() { return [] }, addEventListener() {},
  createElement(t) { return makeEl(t) }, execCommand() { return true } }
const sb = { console, Math, JSON, Date, String, Number, Boolean, Object, Array, RegExp, Error, Promise, setTimeout, clearTimeout, isNaN, parseInt, parseFloat,
  document, location: { protocol: 'file:', hash: '' }, localStorage: { getItem() { return null }, setItem() {}, removeItem() {} }, navigator: {},
  fetch: () => Promise.reject(new Error('x')), addEventListener() {}, removeEventListener() {} }
sb.window = sb; sb.globalThis = sb
const ctx = vm.createContext(sb)
for (const f of ['params.js', 'guide.js', 'eleckoi.js', 'theme.js', 'store.js', 'data.js', 'app.js']) vm.runInContext(readFileSync(D + f, 'utf8'), ctx, { filename: f })

const code = [
  'var R = [];',
  'function ms(n, times, fn) { var t0 = Date.now(); for (var i = 0; i < times; i++) fn(); R.push(n + "：" + ((Date.now() - t0) / times).toFixed(1) + " ms"); }',
  'var TXT = "我拔出星尘剑，指着她说：血月之夜那天，你到底看见了什么？";',
  'STATE.mode = "author"; STATE.ui = "full";',
  'ms("render() 制卡页（专家）", 20, function () { render(); });',
  'STATE.ui = "simple";',
  'ms("render() 制卡页（简单）", 20, function () { render(); });',
  'STATE.mode = "eleckoi";',
  'ms("render() 设定库页", 10, function () { render(); });',
  'ms("simulate() 单次", 20, function () { simulate(TXT, "narrator"); });',
  'ms("projectLibrary() 单次", 20, function () { projectLibrary(simulate(TXT, "narrator")); });',
  'STATE.mode = "guide";',
  'ms("render() 流程页", 10, function () { render(); });',
  'ms("workflowSteps() 单次", 20, function () { workflowSteps(); });',
  'STATE.mode = "author";',
  'ms("renderTree()", 50, function () { renderTree(); });',
  'ms("renderEditor()", 50, function () { renderEditor(); });',
  'ms("renderDerived()", 50, function () { renderDerived(); });',
  'R.join(String.fromCharCode(10));'
].join('\n')
console.log(vm.runInContext(code, ctx))
