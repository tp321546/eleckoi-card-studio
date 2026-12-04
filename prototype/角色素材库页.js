var 角色素材库页 = (function () {
  'use strict';
  var URL路径 = '/api/role-assets';
  var 当前;
  var 视图 = 'scene';

  function 同工程(页) { return 页 === 当前 && 页.project === STORE.project && 页.vault === STORE.vault; }
  function 控件(页,id) { return 页.root.querySelector('#role-assets-'+id); }
  function 起始HTML() {
    return '<nav class="role-assets-tabs maker-workbench-editor-tabs" aria-label="素材库类别">'+
      '<button type="button" class="maker-workbench-editor-tab" data-assets-view="scene">演出素材</button>'+
      '<button type="button" class="maker-workbench-editor-tab" data-assets-view="role">角色素材</button></nav>';
  }
  function 路径(页,参数) {
    return URL路径+'?'+new URLSearchParams(Object.assign({project:页.project,vault:页.vault},参数));
  }
  function 状态(页,text) {
    页.message = text;
    var field = 控件(页,'status');
    if (field) field.textContent = text;
  }
  function option(value,name,selected) {
    return '<option value="'+esc(value)+'"'+(value===selected ? ' selected' : '')+'>'+esc(name)+'</option>';
  }
  function 名称(页,item) {
    var folders = new Map(页.data.folders.map(folder=>[folder.id,folder]));
    var name = [item.name], visited = new Set([item.id]);
    for (var id = item.parentId || item.folderId; folders.has(id) && !visited.has(id); id = folders.get(id).parentId) {
      name.unshift(folders.get(id).name); visited.add(id);
    }
    return name.join(' / ');
  }
  function 跟随目录(页,scope,selected,exclude) {
    return option('','根目录',selected || '')+页.data.folders.filter(folder=>
      folder.id!==exclude && (folder.scope==='both' || folder.scope===scope))
      .map(folder=>option(folder.id,名称(页,folder),selected)).join('');
  }
  function 文件正文(file) {
    return new Promise(function (resolve,reject) {
      var reader = new FileReader();
      reader.onload = function () { resolve(String(reader.result).split(',')[1]); };
      reader.onerror = function () { reject(new Error('无法读取所选文件')); };
      reader.readAsDataURL(file);
    });
  }
  async function 请求(页,input) {
    var init = {cache:'no-store',signal:AbortSignal.timeout(30000)};
    if (input) Object.assign(init,{method:'POST',headers:{'content-type':'application/json'},
      body:JSON.stringify(Object.assign({project:页.project,vault:页.vault,revision:页.data.revision,viewScope:页.scope},input))});
    var response = await fetch(input ? URL路径 : 路径(页),init);
    var data = await response.json();
    if (!response.ok || !data.ok) throw new Error(data.error || '无法读取或保存素材库');
    if (data.project!==页.project || data.vault!==页.vault) throw new Error('工程已切换，请重新读取素材库');
    return data;
  }
  async function 处理(页,input,makeInput) {
    if (!同工程(页) || 页.busy || !STORE.live) return;
    页.busy = true;
    页.root.querySelectorAll('fieldset, [data-assets-refresh]').forEach(element=>element.disabled=true);
    状态(页,input ? '正在保存…' : '正在读取…');
    try {
      if (makeInput) input = await makeInput(input);
      if (!同工程(页)) return;
      var data = await 请求(页,input);
      if (!同工程(页)) return;
      页.data = data;
      if (input) 页.selected = input.action==='remove' ? '' : data.id;
      状态(页,input ? '已保存到当前工程' : '');
      画(页);
    } catch (error) {
      if (同工程(页)) 状态(页,error.name==='TimeoutError' ? '操作回执中断，请重新读取素材库。' : error.message);
    } finally {
      页.busy = false;
      if (同工程(页)) 页.root.querySelectorAll('fieldset, [data-assets-refresh]').forEach(element=>element.disabled=false);
    }
  }
  function 画(页) {
    var data = 页.data;
    var html = '<div class="apx-flow"><h3>角色素材</h3></div>'+
      '<p id="role-assets-status" role="status">'+esc(页.message || '')+'</p>';
    if (!STORE.live) { 页.root.innerHTML = html+'<p>打开工作台服务后可以管理素材。</p>'; return; }
    if (!data) {
      页.root.innerHTML = html+'<button type="button" class="rbtn ghost" data-assets-refresh>重新读取</button>';
      页.root.querySelector('[data-assets-refresh]').onclick = function () { 处理(页); };
      return;
    }
    var scopeName = 媒体库API()?.适用名[页.scope] || 页.scope;
    var items = [...data.folders,...data.items].filter(item=>页.all || item.scope==='both' || item.scope===页.scope);
    var selected = items.find(item=>item.id===页.selected);
    var isFolder = selected && Object.hasOwn(selected,'parentId');
    html += '<form id="role-assets-add"><fieldset><legend>添加素材</legend><div class="role-assets-fields">'+
      '<label>添加内容 <select id="role-assets-kind" class="apf-in"><option value="upload">文件</option><option value="folder">文件夹</option></select></label>'+
      '<label>适用组合 <select id="role-assets-scope" class="apf-in">'+option(页.scope,scopeName,页.scope)+option('both','所有组合共用')+'</select></label>'+
      '<label>所在目录 <select id="role-assets-add-parent" class="apf-in">'+跟随目录(页,页.scope)+'</select></label>'+
      '<label>名称 <input id="role-assets-add-name" class="apf-in" maxlength="240" placeholder="文件可沿用原名"></label>'+
      '<label id="role-assets-upload-label">文件 <input type="file" id="role-assets-file" accept="'+esc(data.accept)+'"></label>'+
      '<button class="rsave" type="submit">添加</button></div></fieldset></form>'+
      '<fieldset><legend>库内素材</legend><div class="role-assets-fields">'+
      '<label>显示 <select id="role-assets-filter" class="apf-in">'+option('current','当前组合 · '+scopeName,页.all?'all':'current')+
      option('all','所有组合',页.all?'all':'current')+'</select></label>'+
      '<label>选择素材 <select id="role-assets-selected" class="apf-in">'+option('','请选择')+
      items.map(item=>option(item.id,名称(页,item)+(Object.hasOwn(item,'parentId')?'（文件夹）':''),页.selected)).join('')+'</select></label>'+
      '<button type="button" class="rbtn ghost" data-assets-refresh>重新读取</button></div>';
    if (!items.length) html += '<p>这里还没有素材。</p>';
    if (selected) {
      var scopes = [...new Set([selected.scope,页.scope,'both'])];
      html += '<div class="role-assets-fields">'+
        '<label>名称 <input class="apf-in" maxlength="240" id="role-assets-name" value="'+esc(selected.name)+'"></label>'+
        '<label>适用组合 <select class="apf-in" id="role-assets-edit-scope">'+scopes.map(scope=>
          option(scope,scope==='both'?'所有组合共用':(媒体库API()?.适用名[scope] || scope),selected.scope)).join('')+'</select></label>'+
        '<label>所在目录 <select class="apf-in" id="role-assets-parent">'+跟随目录(页,selected.scope,selected.parentId || selected.folderId,selected.id)+'</select></label>'+
        '<button type="button" class="rsave" id="role-assets-save">保存修改</button>'+
        '<button type="button" class="rbtn ghost" id="role-assets-remove">从工程移除</button>';
      if (!isFolder) html += '<a class="rbtn ghost" href="'+esc(路径(页,{download:selected.id}))+'">下载素材</a>'+
        '<button type="button" class="rbtn ghost" id="role-assets-copy">复制素材引用</button>'+
        '<input id="role-assets-reference" class="apf-in" aria-label="素材引用" value="asset://'+esc(selected.id)+'" readonly hidden>';
      html += '</div>';
    }
    页.root.innerHTML = html+'</fieldset>';
    var 取 = function (id) { return 控件(页,id); };
    页.root.querySelector('[data-assets-refresh]').onclick = function () { 处理(页); };
    取('kind').onchange = function () { 取('upload-label').hidden=取('kind').value==='folder'; };
    取('scope').onchange = function () { 取('add-parent').innerHTML=跟随目录(页,取('scope').value); };
    取('add').onsubmit = function (event) {
      event.preventDefault();
      var action = 取('kind').value, name = 取('add-name').value.trim();
      var input = {action:action,name:name,scope:取('scope').value,parent:取('add-parent').value || null};
      if (action==='folder') { 处理(页,input); return; }
      var file = 取('file').files[0];
      if (!file) { 状态(页,'请先选择文件'); return; }
      if (file.size>96*1024*1024) { 状态(页,'单个素材最多 96 MiB'); return; }
      input.filename=file.name; input.name=name || file.name;
      处理(页,input,async function () { input.data=await 文件正文(file); return input; });
    };
    取('filter').onchange = function () { 页.all=取('filter').value==='all'; 页.selected=''; 画(页); };
    取('selected').onchange = function () { 页.selected=取('selected').value; 画(页); };
    if (selected) {
      取('edit-scope').onchange = function () {
        var parent = 取('parent');
        parent.innerHTML = 跟随目录(页,取('edit-scope').value,parent.value,selected.id);
      };
      取('save').onclick = function () { 处理(页,{action:'edit',id:selected.id,name:取('name').value,
        scope:取('edit-scope').value,parent:取('parent').value || null}); };
      取('remove').onclick = function () { if (confirm('从当前工程移除「'+selected.name+'」？')) 处理(页,{action:'remove',id:selected.id}); };
      if (!isFolder) 取('copy').onclick = async function () {
        var field = 取('reference');
        try { await navigator.clipboard.writeText(field.value); 状态(页,'已复制素材引用'); }
        catch (error) { field.hidden=false; field.select(); 状态(页,'请复制选中的素材引用'); }
      };
    }
  }
  function 挂接(root) {
    var role = root.querySelector('[data-role-assets]');
    var scene = root.querySelector('[data-scene-assets]');
    if (!role || !scene) return;
    var mod = typeof CARDINFO === 'undefined' ? null : CARDINFO?.战斗模组;
    var scope = 媒体清单.原生角色素材范围(是GAL卡() ? 'galgame' : 'normal',mod);
    if (当前 && 同工程(当前) && 当前.scope===scope && 当前.live===STORE.live) {
      role.replaceWith(当前.root);
      role = 当前.root;
    } else {
      当前 = {project:STORE.project,vault:STORE.vault,root:role,scope:scope,live:STORE.live};
      画(当前);
    }
    var tabs = root.querySelectorAll('[data-assets-view]');
    function 更新(open) {
      视图 = open;
      role.hidden=open!=='role';
      scene.hidden=open!=='scene';
      tabs.forEach(button=>button.setAttribute('aria-current',button.dataset.assetsView===open?'page':'false'));
      if (open==='role' && !当前.data && !当前.busy && !当前.message) 处理(当前);
    }
    tabs.forEach(button=>button.onclick=function () { 更新(button.dataset.assetsView); });
    更新(视图);
  }
  return {起始HTML:起始HTML,挂接:挂接,显示演出:function () { 视图='scene'; },
    保存中:function () { return !!(当前 && 同工程(当前) && 当前.busy); }};
}());
