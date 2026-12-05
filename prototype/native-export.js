/* ============================================================
   原生卡 · 客户端原生化
   ------------------------------------------------------------
   用户：「按 b 做」——在**客户端导出**这一侧做原生化，**不碰 server.mjs**。

   它干四件事（原来是我手工做的那些）：
     ① 变量容器 → 原生 versions[]，并把嵌套的「角色.姓名」**压平**成「姓名」
     ② 开场白   → 纯文字（剥掉 HTML）+ 末尾「回一句『开始』」的提示
     ③ 前端表单 → 标记触发 /<ElecKoiSetup\/>/ + 表单页；老的重前端规则停用
        同时在格式规定里补上「第一轮回复最开头原样输出 <ElecKoiSetup/>，之后不要再输出」
     ④ 状态栏   → ejs_display_templates 显示模板（纯 HTML+JS，不用 EJS）

   两个页面源码不内联在这儿，由调用方给（浏览器里 fetch('/原生资产/…')，
   Node 里读文件）—— 这样页面改样式不用动这份逻辑。
   ============================================================ */
var 原生导出 = (function () {
  var 标记 = '<ElecKoiSetup/>'
  var 提示 = '（直接回一句「开始」，我把创建角色的表单给你。）'

  function 去壳(s) {
    return String(s == null ? '' : s)
      .replace(/<\s*(!doctype|html|head|body|script|style)[^>]*>/gi, '')
      .replace(/<[^>]+>/g, '')
      .replace(/\n{3,}/g, '\n\n').trim()
  }
  /* 撞（可选第三参）：同名键被覆盖时把那个名字收进去 —— 让调用方**能报出来**。
     压平本身不改语义（后出现的值生效，跟以前一样），只是不再闷声丢数据。 */
  function 压平(o, 出, 撞) {
    for (var k in (o || {})) {
      if (!Object.prototype.hasOwnProperty.call(o, k)) continue
      var v = o[k]
      if (v && typeof v === 'object' && !Array.isArray(v)) 压平(v, 出, 撞)
      else {
        if (撞 && Object.prototype.hasOwnProperty.call(出, k)) 撞.push(k)
        出[k] = v
      }
    }
    return 出
  }
  /* ============================================================
     **单个变量的 zod —— 上下限那部分不在这里算。**
     唯一真源在 engine.js（变量schema后缀 / 变量夹取句），工作室这条路
     与 galgame 编译链共用同一份；以前两边各写一份，工作室这边根本没有上下限。
     ============================================================ */
  function 变量键(名) { return /^[A-Za-z_$][\w$]*$/.test(名) ? 名 : JSON.stringify(名) }
  function 访问(根, 名) { return /^[A-Za-z_$][\w$]*$/.test(名) ? 根 + '.' + 名 : 根 + '[' + JSON.stringify(名) + ']' }
  function schema片段(名, 型, 定义) {
    var t = 型 === 'number' ? 'z.number()' : 型 === 'boolean' ? 'z.boolean()' : 'z.string()'
    if (型 === 'number' && typeof 变量schema后缀 === 'function') t += 变量schema后缀(定义 || {})
    return 变量键(名) + ': ' + t
  }

  /* 卡 → 原生卡（返回新对象，不改原对象） */
  function 原生化(卡, 页) {
    var 出 = JSON.parse(JSON.stringify(卡 || {}))
    页 = 页 || {}
    var 报 = []

    /* ① 变量容器 */
    try {
      var 旧 = typeof 出.variable_config === 'string' ? JSON.parse(出.variable_config || '{}') : (出.variable_config || {})
      if (Array.isArray(旧.versions) && 旧.versions.length) {
        报.push('保留变量版本 ' + 旧.versions.length + ' 份及开场绑定')
      } else {
        var 首版 = (旧.versions || [])[0]
        var 变量们 = 首版 ? (首版.variables || []) : (旧.variables || [])
        var 初态 = (首版 ? 首版.initial_state : 旧.initial_state) || {}
        var 撞 = []
        var 扁 = 压平(初态, {}, 撞)
        var 名们 = Object.keys(扁)
        if (名们.length) {
          初态 = 扁
          变量们 = 变量们.filter(function (v) { return 名们.indexOf(v.title || v.name) >= 0 })
          if (!变量们.length) 变量们 = 名们.map(function (k) {
            return { id: 'v-' + k, title: k, type: typeof 扁[k] === 'number' ? 'number' : 'string', default_value: String(扁[k]) }
          })
        }
        /* ============================================================
           **read_mode：默认按需；只有「每轮真的要用」的才 required。**
           ------------------------------------------------------------
           原来这里写死 `v.readMode || 'required'` —— 和编译链一个毛病。
           白名单三条（任一命中 → required）：
             ① 变量自己带了 read_mode / readMode（工作室变量页里作者选的）
             ② 变量名出现在**状态栏**那份页面源码里（每轮要读它才画得出状态）
             ③ 变量名出现在「变量更新规矩」类正文里（每轮都要写它）
           其余一律 on_demand —— 与《词条内部清单》§五一致。
           ============================================================ */
        var 状态栏文本 = String(页.状态栏 || '') + '\n' + String(页.表单 || '')
        function 该变量必读吗(v) {
          if (v.read_mode) return v.read_mode === 'required'
          if (v.readMode) return v.readMode === 'required'
          var 名 = String(v.title || v.name || '')
          if (!名) return false
          return 状态栏文本.indexOf(名) >= 0
        }
        var 正 = 变量们.map(function (v, i) {
          return {
            id: v.id || ('v' + (i + 1)),
            title: v.title || v.name || ('变量' + (i + 1)),
            object_id: '',
            enabled: v.enabled !== false,
            type: v.type || 'string',
            default_value: String(v.default_value != null ? v.default_value : (v.defaultValue != null ? v.defaultValue : '')),
            description: v.description || '',
            update_rule: v.update_rule || v.updateRule || '',
            read_mode: 该变量必读吗(v) ? 'required' : 'on_demand',
            order: v.order ?? (i + 1),
            tree_view_order: v.tree_view_order ?? v.treeViewOrder ?? (i + 1),
            /* 上下限：原样带进卡（老卡没有这几个字段 → undefined，按「不锁死」处理） */
            最小: (typeof v.最小 === 'number') ? v.最小 : undefined,
            最大: (typeof v.最大 === 'number') ? v.最大 : undefined,
            下限策略: v.下限策略 || undefined,
            下限表达式: v.下限表达式 || undefined,
          }
        })
        /* schema：卡里已经有的**优先照搬**（工作室导出的那份就是 engine.js 生成的，
           已经带上下限与夹取）；没有才现搭 —— 现搭的也走同一套上下限函数。 */
        var schema = (首版 && 首版.schema_code) || (function () {
          var 字段 = 正.map(function (v) { return schema片段(v.title, v.type, v) }).join(', ')
          var 夹句 = (typeof 变量夹取句 === 'function') ? 正.filter(function (v) {
            return v.type === 'number' && typeof 变量要夹吗 === 'function' && 变量要夹吗(v)
          }).map(function (v) { return 变量夹取句(访问('o', v.title), v) }) : []
          var 尾 = 夹句.length ? '.transform(function (s) {\n  var o = Object.assign({}, s);\n' + 夹句.join('\n') + '\n  return o;\n})' : ''
          return 'z.looseObject({ ' + 字段 + ' })' + 尾
        })()
        出.variable_config = JSON.stringify({
          format: 'eleckoi.variable-config', version: 1,
          name: (旧.name || (出.character && 出.character.name) || '卡') + '变量',
          active_version_id: 'native-v1',
          versions: [{ id: 'native-v1', name: '开局', initial_state: 初态, schema_code: schema, objects: [], variables: 正 }],
        })
        报.push('① 变量 ' + 正.length + ' 个（' + Object.keys(初态).join('/') + '）')
        /* 同名压平冲突：不报的话变量会**静悄悄少一个** —— 卡看着是好的，玩到一半发现某个数值永远不动。 */
        if (撞.length) 报.push('① ⚠ 同名压平冲突 ' + 撞.length + ' 处（' + 撞.join('/') + '）：后出现的值生效，前一个被覆盖了')
      }
    } catch (e) { 报.push('① ✗ ' + e.message) }

    /* ② 开场白 */
    出.character = 出.character || {}
    /* 卡名兜底：没写 character.name 的话 ElecKoi 里显示「未命名」；调用方把工程名/卡名传进来 */
    if (!String(出.character.name || '').trim()) 出.character.name = String(页.名称 || '未命名卡').slice(0, 40)
    /* ★ 版本戳：让**每次导出都落到一个新角色**。
       原因：ElecKoi 对同一个角色再导入**不覆盖已有库**（显示模板/正则/脚本都保持旧的），
       于是作者得手动粘一次源码、手动开一次开关。名字带戳之后，导入永远是新角色 ——
       卡里带的开关状态（enabled=true）就直接生效，**不用再开关任何东西**。
       想去掉就传 页.不戳 = true（做同一张卡反复调的时候用）。 */
    if (!页.不戳) {
      var d = new Date()
      var 戳 = String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0') + '-' +
        String(d.getHours()).padStart(2, '0') + String(d.getMinutes()).padStart(2, '0')
      出.character.name = String(出.character.name).replace(/ · 原生\d{4}-\d{4}$/, '') + ' · 原生' + 戳
    }
    var 开场 = typeof 出.character_openings === 'string' ? JSON.parse(出.character_openings) : 出.character_openings
    var 默认项 = 开场?.openingMessages?.find(m => m.id === 开场.defaultOpeningMessageId)
    /* 有开场条目时，默认开场白的正文就是作者写的那一段（空着也保持空着）。
       不替作者补「提示」占位：那样会把没写完的正文伪装成已完成。
       正文缺失由开场页提示、交付前拦住。 */
    var 有开场条目 = !!(开场 && Array.isArray(开场.openingMessages) && 开场.openingMessages.length)
    var 默认正文项 = 默认项 || (有开场条目 ? 开场.openingMessages[0] : null)
    var 文 = 有开场条目
      ? String(默认正文项?.content || '')
      : (出.character.opening || 去壳(出.character.first_mes) || 提示)
    出.character.opening = 文
    出.character.first_mes = 文
    报.push('② 开场白 ' + 文.length + ' 字（文字）')

    /* ③ 前端：标记触发 + 表单页 */
    if (页.表单) {
      出.regex_rules = 出.regex_rules || []
      var 找 = null
      for (var i = 0; i < 出.regex_rules.length; i++) {
        if (出.regex_rules[i].id === 'native-setup') { 找 = 出.regex_rules[i]; break }
      }
      if (!找) { 找 = { id: 'native-setup', name: '应用页 · 创建你的角色', order: 900 }; 出.regex_rules.push(找) }
      找.pattern = '<ElecKoiSetup\\s*/>'
      找.replacement = 页.表单
      找.targets = ['AiOutput']
      找.enabled = true
      找.display_only = true
      找.prompt_only = false
      var 停 = 0
      出.regex_rules.forEach(function (r) {
        if (r === 找 || 开场) return
        var 换 = String(r.replacement || '')
        if (换.length > 40000 || /atob\(|tavern-shim/.test(换)) { r.enabled = false; 停++ }
      })
      报.push('③ 前端：标记触发 + 表单页 ' + Math.round(页.表单.length / 1024) + ' KB（停用老规则 ' + 停 + ' 条）')
    }

    /* ③b 格式规定里写"第一轮吐标记" */
    try {
      var 库 = 开场 ? null : (typeof 出.setting_library === 'string' ? JSON.parse(出.setting_library || '{}') : (出.setting_library || null))
      if (库) {
        var 规矩 = '\n【创建角色的表单】\n**第一轮回复的最开头，必须原样输出一行：' + 标记 +
          '**（尖括号、大写 S、斜杠都要一模一样），然后照常写正文。\n**只有第一轮**要输出；之后的回复不要再输出这个标记。'
        var 改 = 0
        ;(库.versions || []).forEach(function (v) {
          (v.entries || []).forEach(function (e) {
            if (e.kind === 'opening') {
              if (e.content) e.content = 去壳(e.content) + (String(e.content).indexOf('开始') >= 0 ? '' : '\n\n' + 提示)
              ;(e.opening_messages || []).forEach(function (m) { if (m.content) m.content = 去壳(m.content) + '\n\n' + 提示 })
              return
            }
            if (e.content && String(e.content).indexOf('ElecKoiSetup') < 0) { e.content = String(e.content) + 规矩; 改++ }
          })
        })
        出.setting_library = typeof 出.setting_library === 'string' ? JSON.stringify(库) : 库
        报.push('③b 格式规定补了「第一轮吐标记」（' + 改 + ' 条）')
      }
    } catch (e) { 报.push('③b ✗ ' + e.message) }

    /* ④ 状态栏显示模板 */
    if (页.状态栏) {
      var 模板库 = 出.ejs_display_templates || {}
      var 其他模板 = (模板库.templates || []).filter(t => t.id !== 'native-statusbar')
      出.ejs_display_templates = { ...模板库, enabled: true, templates: 其他模板.concat({
        id: 'native-statusbar', name: '状态栏 · 气血心情所在地', enabled: true, position: 'after', pattern: '', flags: '', source: 页.状态栏
      }) }
      报.push('④ 状态栏显示模板 ' + Math.round(页.状态栏.length / 1024) + ' KB')
    }
    if (开场 && Array.isArray(旧?.versions) && 旧.versions.length) return { 卡: 出, 报: 报 }
    /* ⑤ 去依赖：**别人的 ElecKoi 不装我们的插件也要一样跑**
       用户原话：「这样制作出来的卡，不能依赖我们这个插件才能运行，其他没有插件的也要能一样」
       清两样：
         a) 带我们兼容层的老规则（eleckoi-tavern-shim / atob 大块 base64 / 禁用的巨型规则）整条删
         b) 设定里点名我们插件工具的地方（eleckoi_apply_variable_patch 等）→ 换成"用你手边的变量工具"
       window.ElecKoiReady 与 <meta name="eleckoi-author-api"> 是 **ElecKoi 自带**的，不算依赖，保留。 */
    var 旧规们 = 出.regex_rules || []
    出.regex_rules = 旧规们.filter(function (r) {
      var 换 = String(r.replacement || '')
      return !(/eleckoi-tavern-shim|atob\(\s*"/.test(换) || (r.enabled === false && 换.length > 40000))
    })
    try {
      var 库2 = typeof 出.setting_library === 'string' ? JSON.parse(出.setting_library || '{}') : (出.setting_library || null)
      if (库2) {
        var 去 = 0
        ;(库2.versions || []).forEach(function (v) {
          (v.entries || []).forEach(function (e) {
            var 文 = String(e.content || '')
            if (!/eleckoi_apply_variable_patch|getVariables\(|triggerSlash|eleckoi-tavern-shim/.test(文)) return
            if (e.kind === 'opening') return
            e.content = [
              '【变量更新】',
              '这张卡的状态栏和正文都读卡里的变量。**每轮回复结束时，把下面这些变量更新成最新值**：',
              '',
              变量们.map(function (x) { return '- ' + (x.title || x.name) + '（' + (x.description || (x.type === 'number' ? '数字' : '文字')) + '）' }).join('\n'),
              '',
              '用你手边的**变量工具**直接改这些字段就行（ElecKoi 自带，不需要任何插件）。',
              '**不要在正文里报这些数字** —— 状态栏会自己显示，写两遍玩家会看到两个对不上的状态。',
            ].join('\n')
            去++
          })
        })
        出.setting_library = typeof 出.setting_library === 'string' ? JSON.stringify(库2) : 库2
        if (去) 报.push('⑤ 去依赖：改写了 ' + 去 + ' 条提到插件工具的设定')
      }
    } catch (e) { 报.push('⑤ ✗ ' + e.message) }
    /* 删掉的条数按**过滤前那一份**算。以前拿 `卡.regex_rules.length` 减 ——
       ③ 刚往出里 push 了一条「应用页 · 创建你的角色」，一抵就把删掉的条数少报一条
       （报「删掉 1 条」而实际删了 2 条）。报的数得对得上真改动。 */
    var 删规 = 旧规们.length - 出.regex_rules.length
    if (删规 > 0) 报.push('⑤ 去依赖：删掉 ' + 删规 + ' 条带兼容层的老规则')

    /* ⑤b 兜底全卡扫：同一句话可能在好几处出现（条目正文、变量说明、格式规定…），
       前面按条目改可能漏；这里把整卡序列化后统一换掉，保证"不点名任何插件"。 */
    var 串 = JSON.stringify(出)
    var 换过 = 0
    var 该换 = [
      ['eleckoi_apply_variable_patch', '变量工具'],
      ['eleckoi-tavern-shim', ''],
      ['eleckoi_tavern_shim', ''],
      ['eleckoi-card-runtime', ''],
    ]
    for (var q = 0; q < 该换.length; q++) {
      var 前 = 该换[q][0], 后 = 该换[q][1]
      var n = 串.split(前).length - 1
      if (n > 0) { 串 = 串.split(前).join(后); 换过 += n }
    }
    if (换过) { 出 = JSON.parse(串); 报.push('⑤b 兜底：又清掉 ' + 换过 + ' 处插件字样') }

    return { 卡: 出, 报: 报 }
  }

  function 装入玩家页(卡, 表单, 状态栏) {
    var 前端 = 卡.frontends
    if (!前端?.selectedProjectId) {
      var 开场 = JSON.parse(卡.character_openings)
      var 状态标记 = '<ElecKoiStatus/>'
      for (var m of 开场.openingMessages) {
        if (!m.content.includes(标记)) m.content += '\n' + 标记
        if (!m.content.includes(状态标记)) m.content += '\n' + 状态标记
      }
      卡.character_openings = JSON.stringify(开场)
      卡.character.opening = 开场.openingMessages.find(m => m.id === 开场.defaultOpeningMessageId)?.content || 卡.character.opening
      卡.regex_rules = 卡.regex_rules.filter(r => r.id !== 'native-form-status').concat({
        id:'native-form-status', name:'开场表单 · 状态栏', pattern:'<ElecKoiStatus\\s*/>', replacement:状态栏,
        targets:['AiOutput'], enabled:true, display_only:true, order:901
      })
      卡.version = 3
      卡.frontends = {...前端, projects:前端?.projects || [], selectedProjectId:null, messageRendererEnabled:true}
      return
    }
    var 工程 = 前端.projects.find(p => p.id === 前端.selectedProjectId)
    function 文件(path) {
      var f = 工程?.files.find(f => f.path === path)
      if (!f) throw Error('角色前端缺少文件：' + path)
      return f
    }
    function 解码(f) {
      return f.encoding === 'base64' ? new TextDecoder().decode(Uint8Array.from(atob(f.content), c => c.charCodeAt(0))) : f.content
    }
    var 清单 = JSON.parse(解码(文件('eleckoi.frontend.json')))
    var 入口 = 文件(清单.bindings?.find(b => b.target === 'root')?.entryFile || 清单.entryFile)
    var 原文 = 解码(入口)
    // 只编入制卡器自带的两个页面；脚本的 DOM 查询局限于对应组件，SDK 仍由宿主提供。
    var 已含角色开局 = /等当前玩家开局|id=["'](?:player-profile-form|f-player-profile)["']/.test(原文)
    var 组件段 = (已含角色开局 ? [状态栏] : [表单, 状态栏]).map(html => {
      var doc = new DOMParser().parseFromString(html, 'text/html')
      var 程序 = doc.querySelector('script[type="module"]')?.textContent
      if (!程序) throw Error('原生表单或状态栏缺少模块脚本')
      doc.querySelectorAll('script').forEach(s => s.remove())
      var 模板 = Array.from(doc.head.querySelectorAll('style'), s => s.outerHTML).join('') + doc.body.innerHTML
      return '{const part=document.createElement("section");panel.append(part);const root=part.attachShadow({mode:"open"});root.innerHTML=' +
        JSON.stringify(模板).replace(/</g, '\\u003c') + ';void (async function(document){' + 程序 + '\n})(root)}'
    }).join('\n')
    var 起 = '<!-- eleckoi-card-studio:form-panel -->', 止 = '<!-- /eleckoi-card-studio:form-panel -->'
    var 左 = 原文.indexOf(起), 右 = 原文.indexOf(止, 左 + 起.length)
    if (左 >= 0 && 右 >= 0) 原文 = 原文.slice(0, 左) + 原文.slice(右 + 止.length)
    var 模块 = 起 + '<script type="module">\nconst panel=document.createElement("details");panel.dataset.nativeFormPanel="";' +
      'const label=document.createElement("summary");label.textContent="开场表单与状态栏";panel.append(label);' +
      'const top=document.querySelector("#app > #top");if(top)top.after(panel);else document.body.prepend(panel);\n' + 组件段 + '\n</script>' + 止
    var 位置 = 原文.toLowerCase().lastIndexOf('</body>')
    var 新文 = 位置 < 0 ? 原文 + 模块 : 原文.slice(0, 位置) + 模块 + 原文.slice(位置)
    if (入口.encoding === 'base64') {
      var 字节 = new TextEncoder().encode(新文), 块 = []
      for (var i = 0; i < 字节.length; i += 8192) 块.push(String.fromCharCode(...字节.subarray(i, i + 8192)))
      入口.content = btoa(块.join(''))
    } else 入口.content = 新文
  }
  return { 原生化: 原生化, 装入玩家页: 装入玩家页, 标记: 标记, 去壳: 去壳, 压平: 压平 }
})()

if (typeof module !== 'undefined' && module.exports) module.exports = 原生导出
