/* 宝可梦前端快照：本地可验证的完整包；宿主变量仍是正式存档来源。 */
(function (根) {
  'use strict';
  function 文(v) { return v == null ? '' : String(v); }
  function 复(v) { try { return JSON.parse(JSON.stringify(v)); } catch (e) { return null; } }
  function 键(input) {
    var x = input || {};
    return 'pk-ui:' + 文(x.卡ID || 'card') + ':' + 文(x.会话ID || x.对话ID || 'conversation');
  }
  function 指纹(v) { var s = ''; try { s = JSON.stringify(v == null ? '' : v); } catch (e) { s = String(v); } var h = 2166136261; for (var i=0;i<s.length;i++) { h ^= s.charCodeAt(i); h = Math.imul(h,16777619); } return ('00000000'+(h>>>0).toString(16)).slice(-8); }
  function 分批总结(input, n) { var a=Array.isArray(input)?input.slice():[input], size=Math.max(1,Number(n)||8), out=[]; for(var i=0;i<a.length;i+=size) { var b=a.slice(i,i+size).map(function(v){return 文(typeof v==='string'?v:JSON.stringify(v));}).filter(Boolean); out.push({序号:out.length+1,条数:b.length,摘要:b.join('；').slice(0,1200)}); } return out; }
  function 总结(x) { x=x||{}; var u=x.ui||{}, rows=x.日志||u.日志||[], 批次=分批总结(rows, x.总结批大小||8); return {版本:1,批次:批次,文本:批次.map(function(v){return '第'+v.序号+'批（'+v.条数+'条）：'+(v.摘要||'无记录');}).join('\n'),指纹:指纹(批次)}; }
  function 完整包(x) {
    x=x||{}; var s=x.态||{},u=x.ui||{};
    var logs=Array.isArray(x.日志||u.日志)?(x.日志||u.日志).slice():[], sum=x.总结||u.总结||总结({日志:logs,总结批大小:x.总结批大小});
    return {协议:'pokemon-save/v2',版本:2,时间:new Date().toISOString(),卡ID:文(x.卡ID),会话ID:文(x.会话ID||x.对话ID),战斗ID:文(s.战斗ID),回合:Number(s.回合||0),结束:文(s.结束),本场程序版本:文(x.版本戳||s.本场程序版本),宿主变量快照:复(x.宿主变量快照||x.变量||{}),前端状态:复(u.前端状态||u),开场:复(x.开场||{}),战斗:复(s),队伍:复(x.队伍||s.队伍||s.我方队伍||[]),背包:复(x.背包||s.背包||{}),日志:logs,总结:复(sum),聊天指纹:文(x.聊天指纹||u.聊天指纹),聊天:复(x.聊天||{}),选中动作:文(u.选中动作),输入草稿:文(u.输入草稿),指纹:指纹({战斗:s,队伍:x.队伍||s.队伍,背包:x.背包||s.背包,聊天:x.聊天||u.聊天})};
  }
  function 摘要(态, ui) {
    var s = 态 || {}, u = ui || {};
    return {
      版本: 1,
      时间: new Date().toISOString(),
      战斗ID: 文(s.战斗ID), 回合: Number(s.回合 || 0), 结束: 文(s.结束),
      我方ID: 文(s.我 && (s.我.id || s.我.ID || s.我.编号)),
      敌方ID: 文(s.敌 && (s.敌.id || s.敌.ID || s.敌.编号)),
      开场ID: 文(u.开场ID), 开场已锁定: !!u.开场已锁定,
      选中动作: 文(u.选中动作), 输入草稿: 文(u.输入草稿),
      日志: Array.isArray(u.日志) ? u.日志.slice().map(文) : [],
      聊天指纹: 文(u.聊天指纹), 版本戳: 文(u.版本戳)
    };
  }
  function 存储操作(kind, key, value) {
    return new Promise(function (resolve, reject) {
      var done=false, db=null, tx=null, result;
      function fail(e) { if(done)return;done=true;if(db)db.close();reject(e || new Error('本机快照存储失败')); }
      var req;
      try { if(!根.indexedDB)throw new Error('当前环境无法使用本机快照存储');req=根.indexedDB.open('pokemon-ui-snapshots',1); }
      catch(e){fail(e);return;}
      req.onblocked=function(){fail(new Error('快照存储被其他页面占用，请关闭其他页面后重试'));};
      req.onerror=function(){fail(req.error);};
      req.onupgradeneeded=function(){if(done){req.transaction.abort();return;}req.result.createObjectStore('snapshots');};
      req.onsuccess=function(){
        db=req.result;if(done){db.close();return;}
        db.onversionchange=function(){db.close();};
        try {
          tx=db.transaction('snapshots',kind==='get'?'readonly':'readwrite');
          tx.onabort=function(){fail(tx.error || new Error('快照事务已取消，原快照保留'));};
          tx.onerror=function(){}; // 等待 abort 终态，不能把单个请求成功当成已保存。
          tx.oncomplete=function(){if(done)return;done=true;db.close();resolve(result);};
          var store=tx.objectStore('snapshots'), op=kind==='put'?store.put(value,key):kind==='delete'?store.delete(key):store.get(key);
          op.onsuccess=function(){result=op.result;};
        } catch(e){if(tx)try{tx.abort();}catch(_){}fail(e);}
      };
    });
  }
  async function 保存(input) {
    var x=input||{},k=键(x);
    try { var snap=完整包(x);snap.摘要=摘要(x.态,x.ui);await 存储操作('put',k,snap);return {好:true,键:k,快照:snap}; }
    catch(e){return {好:false,键:k,因:e.name==='QuotaExceededError'?'本机存储空间不足，快照未保存；原快照保留':文(e.message)};}
  }
  async function 读取(input) {
    var k=键(input);
    try { var snap=await 存储操作('get',k);return snap?{好:true,键:k,快照:snap}:{好:false,键:k,因:'没有本地快照'}; }
    catch(e){return {好:false,键:k,因:文(e.message)};}
  }
  async function 清除(input) { try { await 存储操作('delete',键(input));return true; }catch(e){return false;} }
  function 可恢复(current, snap) {
    if (!snap) return { 好: false, 因: '快照为空' };
    // 日常页也允许读取：没有当前战斗时只恢复前端/总结，不覆盖宿主战斗事实。
    if (snap.协议 !== 'pokemon-save/v2' || Number(snap.版本) !== 2) return { 好:false, 因:'存档协议或版本不兼容' };
    if (!current) return { 好: true, 仅前端: true };
    if (文(current.战斗ID) && 文(snap.战斗ID) && 文(current.战斗ID) !== 文(snap.战斗ID)) return { 好: false, 因: '不是同一场战斗' };
    if (Number(current.回合 || 0) < Number(snap.回合 || 0)) return { 好: false, 因: '宿主状态尚未追上快照' };
    return { 好: true };
  }
  根.宝可梦前端快照 = { 键: 键, 摘要: 摘要, 完整包:完整包, 分批总结:分批总结, 总结:总结, 指纹:指纹, 保存: 保存, 读取: 读取, 清除: 清除, 可恢复: 可恢复 };
})(typeof window !== 'undefined' ? window : globalThis);
