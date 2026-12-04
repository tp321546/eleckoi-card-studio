var 脚本库页 = (function () {
  'use strict';
  var 接口 = '/api/script-library';
  var 当前;

  function 属于(页) {
    return 当前 === 页 && STORE.project === 页.project && STORE.vault === 页.vault && STORE.live === 页.live;
  }
  function 地址(页, 参数) {
    return 接口 + '?' + new URLSearchParams(Object.assign({project:页.project,vault:页.vault},参数));
  }
  async function 读取(页, 参数) {
    var reply = await fetch(地址(页,参数),{cache:'no-store',signal:AbortSignal.timeout(15000)});
    var data = await reply.json();
    if (!reply.ok || !data.ok) throw new Error(data.error || '无法读取脚本库');
    if (data.project !== 页.project || data.vault !== 页.vault) throw new Error('工程已切换，请重新读取');
    return data;
  }
  function 状态下拉(id, enabled) {
    return '<select id="'+id+'" class="apf-in"><option value="on"'+(enabled ? ' selected' : '')+
      '>启用</option><option value="off"'+(!enabled ? ' selected' : '')+'>停用</option></select>';
  }
  function 写提示(页,text) {
    var element = 页.根.querySelector('#script-library-status');
    if (element) element.textContent = text;
  }
  function 允许放弃(页) {
    return !页.未存 || confirm('放弃脚本库中未保存的修改？');
  }
  function 修改标记(页) {
    页.未存 = true;
    页.根.querySelector('#script-library-save').disabled = false;
    写提示(页,'有修改待保存');
  }
  async function 重读(页) {
    页.未存 = false;
    页.忙 = true;
    画内容(页);
    try {
      页.数据 = await 读取(页);
      页.提示 = '';
    } catch (error) {
      页.提示 = error.message;
    } finally {
      页.忙 = false;
      画内容(页);
    }
  }
  async function 库操作(页, 数据) {
    var reply = await fetch(接口,{method:'POST',headers:{'content-type':'application/json'},
      body:JSON.stringify(Object.assign({project:页.project,vault:页.vault,revision:页.数据.revision},数据)),
      signal:AbortSignal.timeout(15000)});
    var 结果 = await reply.json();
    if (!reply.ok || !结果.ok) throw new Error(结果.error || '脚本库保存失败');
    if (结果.project !== 页.project || 结果.vault !== 页.vault) throw new Error('工程已切换，请重新读取');
    页.数据 = 结果;
    页.未存 = false;
    页.提示 = 数据.action === 'remove' ? '已从工程移除脚本库' : '已保存到当前工程';
  }
  async function 提交(页, 操作) {
    if (!属于(页) || 页.忙 || !页.数据) return;
    页.忙 = true;
    页.根.querySelector('fieldset').disabled = true;
    写提示(页,'正在保存…');
    try {
      await 操作();
      画内容(页);
    } catch (error) {
      页.提示 = error.name === 'TimeoutError' ? '保存回执中断，请重新读取脚本库再确认。' : error.message;
      if (属于(页)) 写提示(页,页.提示);
    } finally {
      页.忙 = false;
      if (属于(页)) 页.根.querySelector('fieldset').disabled = false;
    }
  }
  function 画内容(页) {
    if (!属于(页)) return;
    var 数据 = 页.数据;
    var html = '<div class="phead"><h2>角色脚本库</h2></div>'+
      '<div class="box-plain"><p>导入的脚本与附件会随作品交付。</p>'+
      '<p id="script-library-status" role="status">'+esc(页.提示 || '')+'</p>';
    if (!页.live) {
      页.根.innerHTML = html + '<p>打开工作台服务后可以管理脚本库。</p></div>';
      return;
    }
    var selected = 数据?.items.find(function (item) { return item.id === 页.项目; });
    html += '<fieldset'+(页.忙 ? ' disabled' : '')+'>'+
      '<button type="button" id="script-library-load" class="rsave">'+(数据?.present ? '替换脚本库' : '导入脚本库')+'</button> '+
      '<input type="file" id="script-library-file" accept=".json,application/json" hidden>'+
      '<button type="button" id="script-library-refresh" class="rbtn ghost">重新读取</button>';
    if (数据?.present) {
      html += ' <a class="rbtn ghost" id="script-library-download" href="'+esc(地址(页,{download:'1'}))+'">下载副本</a>';
      html += ' <button type="button" id="script-library-remove" class="rbtn ghost">移除脚本库</button>';
    }
    if (数据?.warning) html += '<p>现有脚本库无法打开。'+esc(数据.warning)+'</p>';
    if (数据?.present && !数据.warning) {
      html += '<p><label for="script-library-enabled">运行状态</label> '+状态下拉('script-library-enabled',数据.enabled)+'</p>';
      if (数据.items.length) {
        html += '<p><label for="script-library-item">脚本或文件夹</label> <select id="script-library-item" class="apf-in">'+
          '<option value="">请选择</option>'+数据.items.map(function (item) {
            return '<option value="'+esc(item.id)+'"'+(item === selected ? ' selected' : '')+'>'+
              (item.parentId ? '　' : '')+esc(item.name || '未命名')+(item.type === 'folder' ? '（文件夹）' : '')+'</option>';
          }).join('')+'</select></p>';
      }
      if (selected) {
        html += '<p><label for="script-library-item-name">名称</label> <input id="script-library-item-name" class="apf-in" value="'+
          esc(selected.name)+'"> <label for="script-library-item-enabled">条目状态</label> '+状态下拉('script-library-item-enabled',selected.enabled)+'</p>';
        if (selected.type === 'script') {
          html += '<details id="script-library-source-fold"><summary>查看或编辑源码</summary>'+
            '<label for="script-library-source">脚本源码</label> '+
            '<textarea id="script-library-source" rows="9" class="apf-in" spellcheck="false" disabled></textarea></details>';
        }
      }
      if (数据.files.length) {
        html += '<details><summary>脚本附件（'+数据.files.length+'）</summary><ul>'+数据.files.map(function (file) {
          return '<li>'+esc(file.path)+'</li>';
        }).join('')+'</ul></details>';
      }
      html += '<p><button type="button" class="rsave" id="script-library-save" disabled>保存修改</button></p>';
    }
    页.根.innerHTML = html + '</fieldset></div>';
    页.已载源码 = false;
    var 取 = function (id) { return 页.根.querySelector('#script-library-'+id); };
    取('load').disabled = !数据;
    取('load').onclick = function () { if (允许放弃(页)) 取('file').click(); };
    取('refresh').onclick = function () { if (允许放弃(页)) 重读(页); };
    取('file').onchange = function () {
      var file = 取('file').files[0];
      if (!file || (数据.present && !confirm('用所选文件替换当前工程的整个脚本库？'))) { 取('file').value = ''; return; }
      提交(页,async function () {
        try {
          var text = await file.text();
          if (!属于(页)) return;
          var library;
          try { library = JSON.parse(text); }
          catch (error) { throw new Error('无法读取 JSON，请选择 ElecKoi 脚本库文件'); }
          await 库操作(页,{action:'import',library:library});
          页.项目 = '';
        } finally { if (属于(页)) 取('file').value = ''; }
      });
    };
    if (取('remove')) 取('remove').onclick = function () {
      if (confirm('从当前工程移除脚本库和全部脚本附件？')) {
        提交(页,function () { return 库操作(页,{action:'remove'}); });
      }
    };
    if (取('item')) 取('item').onchange = function () {
      if (!允许放弃(页)) { 取('item').value = 页.项目 || ''; return; }
      页.未存 = false;
      页.项目 = 取('item').value;
      页.提示 = '';
      画内容(页);
    };
    ['enabled','item-name','item-enabled','source'].forEach(function (id) {
      if (取(id)) 取(id).oninput = function () { 修改标记(页); };
    });
    if (取('source-fold')) 取('source-fold').ontoggle = async function () {
      var field = 取('source');
      if (!取('source-fold').open || 页.已载源码 || field.dataset.loading) return;
      field.dataset.loading = '1';
      try {
        var result = await 读取(页,{item:selected.id});
        if (!属于(页) || 取('source') !== field) return;
        if (result.revision !== 数据.revision) throw new Error('脚本库已变化，请重新读取');
        field.value = result.content || '';
        field.disabled = false;
        页.已载源码 = true;
      } catch (error) { if (属于(页) && 取('source') === field) 写提示(页,error.message); }
      finally { delete field.dataset.loading; }
    };
    if (取('save')) 取('save').onclick = function () {
      var request = {action:'settings',enabled:取('enabled').value === 'on'};
      if (selected) {
        request.item = {id:selected.id,name:取('item-name').value,enabled:取('item-enabled').value === 'on'};
        if (页.已载源码) request.item.content = 取('source').value;
      }
      提交(页,function () { return 库操作(页,request); });
    };
  }
  function 画() {
    if (STATE.mode !== 'scripts') return;
    var 根 = document.getElementById('scripts');
    if (!根 || 当前 && 属于(当前)) return;
    var 页 = 当前 = {根:根,project:STORE.project,vault:STORE.vault,live:STORE.live};
    if (页.live) 重读(页);
    else 画内容(页);
  }
  return {画:画,未保存:function () { return !!(当前 && 属于(当前) && (当前.未存 || 当前.忙)); }};
}());
