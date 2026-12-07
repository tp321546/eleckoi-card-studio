/* 宝可梦资料、持物、关键库存与徽章的纯展示模块。
 * 不读写业务状态；除调用方明确信任的操作 HTML 外，所有动态文本均转义。
 */
(function(根){
  function 建立(){
    var 六维=['生命','攻击','防御','特攻','特防','速度'];
    var 分类=[
      {名:'Mega进化石',提示:'按物种或形态核对适用范围'},
      {名:'Z纯晶',提示:'按属性或专属对象核对适用范围'},
      {名:'极巨',提示:'极巨相关道具与资格'},
      {名:'太晶',提示:'太晶相关道具与资格'},
      {名:'神兽馈赠',提示:'按来源神兽与馈赠档位核对效果'},
      {名:'其他',提示:'其他已登记的关键道具与资格'}
    ];

    function 逃(x){
      return String(x==null?'':x).replace(/[&<>"']/g,function(c){
        return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];
      });
    }
    function 有(x){return x!==null&&x!==undefined&&x!=='';}
    function 数(x){
      if(x===null||x===undefined||typeof x==='boolean')return null;
      if(typeof x==='string'&&!x.trim())return null;
      var n=Number(x);return Number.isFinite(n)?n:null;
    }
    function 展(x,空,层,看过){
      var 缺=空===undefined?'资料未登记':String(空);
      if(x===null||x===undefined||x==='')return 缺;
      if(typeof x==='number')return Number.isFinite(x)?String(x):缺;
      if(typeof x==='boolean')return x?'是':'否';
      if(typeof x!=='object')return String(x);
      层=层||0;看过=看过||[];
      if(层>5)return '…';
      if(看过.indexOf(x)>=0)return '（循环资料）';
      看过.push(x);
      var a=[];
      if(Array.isArray(x)){
        x.forEach(function(v){var s=展(v,'',层+1,看过);if(s)a.push(s);});
        看过.pop();return a.length?a.join('、'):缺;
      }
      Object.keys(x).forEach(function(k){
        var s=展(x[k],'',层+1,看过);if(s)a.push(k+'：'+s);
      });
      看过.pop();return a.length?a.join(' · '):缺;
    }
    function 帮助(说明){
      return '<span class="pkdi-help" tabindex="0" role="note" aria-label="'+逃(说明)+'" title="'+逃(说明)+'">?</span>';
    }
    function 项(名,值,空){
      return '<div class="pkdi-field"><dt>'+逃(名)+'</dt><dd>'+逃(展(值,空))+'</dd></div>';
    }
    function 列表(x){
      if(Array.isArray(x))return x;
      return 有(x)?[x]:[];
    }
    function 简文(x){
      if(typeof x!=='string'&&!(typeof x==='number'&&Number.isFinite(x)))return '';
      var s=String(x);return s.trim()?s:'';
    }
    function 友好名(x){
      var s=简文(x);if(s)return s;
      if(!x||typeof x!=='object')return '';
      return 简文(x.名)||简文(x.原名)||简文(x.名称);
    }
    function 友好说明(x){
      var s=简文(x);if(s)return s;
      if(!x||typeof x!=='object')return '';
      return 简文(x.描述)||简文(x.说明);
    }
    function 样式(){
      return `
.bt-info:has(.pkdi-root),.pkdi-root{
  color-scheme:light;
  --pkdi-panel:#fffaf3;--pkdi-surface:#fff4e7;--pkdi-surface2:#f7ecdf;
  --pkdi-text:#382f28;--pkdi-muted:#76695c;--pkdi-line:#ddcbb7;
  --pkdi-accent:#a76132;--pkdi-accent-soft:#f0cfa9;--pkdi-accent-text:#fffaf3;
  --pkdi-cool:#447d78;--pkdi-cool-soft:#dcebe4;--pkdi-track:#e6d8c8;
  --pkdi-shadow:0 18px 52px #35241638;
}
@media(prefers-color-scheme:dark){
  .bt-info:has(.pkdi-root),.pkdi-root{
    color-scheme:dark;
    --pkdi-panel:#292521;--pkdi-surface:#342e28;--pkdi-surface2:#3c342d;
    --pkdi-text:#f4ede4;--pkdi-muted:#c4b5a4;--pkdi-line:#67584a;
    --pkdi-accent:#e5b976;--pkdi-accent-soft:#665039;--pkdi-accent-text:#2c241b;
    --pkdi-cool:#9bc8bb;--pkdi-cool-soft:#354c45;--pkdi-track:#52463c;
    --pkdi-shadow:0 20px 60px #0008;
  }
}
:where(body:has(.bt-shell[data-sk="墨夜"]),body:has(.bt-shell[data-sk="青瓷"]),body[data-theme="dark"]) .bt-info:has(.pkdi-root),
:where(body:has(.bt-shell[data-sk="墨夜"]),body:has(.bt-shell[data-sk="青瓷"]),body[data-theme="dark"]) .pkdi-root{
  color-scheme:dark;
  --pkdi-panel:#292521;--pkdi-surface:#342e28;--pkdi-surface2:#3c342d;
  --pkdi-text:#f4ede4;--pkdi-muted:#c4b5a4;--pkdi-line:#67584a;
  --pkdi-accent:#e5b976;--pkdi-accent-soft:#665039;--pkdi-accent-text:#2c241b;
  --pkdi-cool:#9bc8bb;--pkdi-cool-soft:#354c45;--pkdi-track:#52463c;
  --pkdi-shadow:0 20px 60px #0008;
}
:where(body:has(.bt-shell[data-sk="暖白"]),body[data-theme="light"]) .bt-info:has(.pkdi-root),
:where(body:has(.bt-shell[data-sk="暖白"]),body[data-theme="light"]) .pkdi-root{
  color-scheme:light;
  --pkdi-panel:#fffaf3;--pkdi-surface:#fff4e7;--pkdi-surface2:#f7ecdf;
  --pkdi-text:#382f28;--pkdi-muted:#76695c;--pkdi-line:#ddcbb7;
  --pkdi-accent:#a76132;--pkdi-accent-soft:#f0cfa9;--pkdi-accent-text:#fffaf3;
  --pkdi-cool:#447d78;--pkdi-cool-soft:#dcebe4;--pkdi-track:#e6d8c8;
  --pkdi-shadow:0 18px 52px #35241638;
}
.bt-info-mask:has(.pkdi-root){padding:clamp(8px,2vw,20px)}
.bt-info:has(.pkdi-root){
  box-sizing:border-box;width:fit-content;min-width:0;max-width:min(920px,100%);
  max-height:85vh;max-height:85dvh;overflow:auto;overscroll-behavior:contain;
  padding:clamp(12px,2vw,20px);border:1px solid var(--pkdi-line);border-radius:20px;
  background:var(--pkdi-panel);color:var(--pkdi-text);box-shadow:var(--pkdi-shadow);
  scrollbar-width:thin;scrollbar-color:var(--pkdi-line) transparent;
}
.bt-info:has(.pkdi-root)>header{
  top:calc(-1 * clamp(12px,2vw,20px));z-index:3;margin:0 0 10px;padding:4px 0 10px;
  border-bottom:1px solid var(--pkdi-line);background:var(--pkdi-panel);color:var(--pkdi-text);
}
.bt-info:has(.pkdi-root)>header .bt-btn{
  flex:0 0 auto;margin:0;padding:7px 14px;border:1px solid var(--pkdi-line);border-radius:12px;
  background:var(--pkdi-surface);color:var(--pkdi-text);
}
.pkdi-root,.pkdi-root *{box-sizing:border-box;min-width:0}
.pkdi-root [hidden]{display:none!important}
.pkdi-root{
  width:min(840px,calc(100vw - 52px));max-width:100%;margin:0 auto;
  color:var(--pkdi-text);font:inherit;font-size:14px;line-height:1.6;
  overflow-wrap:anywhere;word-break:break-word;
}
.pkdi-root :where(h2,h3,h4,p,dl,dd,ul){margin:0}
.pkdi-root :where(ul){padding:0;list-style:none}
.pkdi-root :where(button,input,summary,[tabindex]):focus-visible,
.bt-info:has(.pkdi-root)>header .bt-btn:focus-visible{
  outline:3px solid var(--pkdi-accent);outline-offset:3px;
}
.pkdi-sr{
  position:absolute!important;width:1px!important;height:1px!important;padding:0!important;margin:-1px!important;
  overflow:hidden!important;clip:rect(0,0,0,0)!important;white-space:nowrap!important;border:0!important;
}
.pkdi-muted{color:var(--pkdi-muted)}
.pkdi-help{
  display:inline-flex;align-items:center;justify-content:center;flex:0 0 auto;
  width:1.55em;height:1.55em;border:1px solid var(--pkdi-line);border-radius:50%;
  color:var(--pkdi-muted);background:var(--pkdi-surface);font-size:12px;font-weight:700;
  line-height:1;cursor:help;user-select:none;
}
.pkdi-hero{
  padding:15px 16px;border:1px solid var(--pkdi-line);border-radius:18px;
  background:linear-gradient(135deg,var(--pkdi-surface),var(--pkdi-panel));
  box-shadow:0 5px 16px #694a2410;
}
.pkdi-hero-line{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.pkdi-name{font-size:clamp(20px,3vw,27px);line-height:1.25;letter-spacing:.02em}
.pkdi-level{
  display:inline-flex;align-items:center;min-height:28px;padding:3px 11px;border-radius:999px;
  background:var(--pkdi-accent-soft);color:var(--pkdi-text);font-weight:700;font-size:12px;
}
.pkdi-original{margin-top:3px;color:var(--pkdi-muted);font-size:12px}
.pkdi-types{display:flex;gap:6px;flex-wrap:wrap;margin-top:10px!important}
.pkdi-types li,.pkdi-tag{
  display:inline-flex;align-items:center;padding:2px 9px;border:1px solid var(--pkdi-line);
  border-radius:999px;background:var(--pkdi-cool-soft);color:var(--pkdi-text);font-size:12px;
}
.pkdi-hp{margin-top:12px}
.pkdi-hp-line{display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;font-size:13px}
.pkdi-hp-line b{font-variant-numeric:tabular-nums}
.pkdi-hp-track,.pkdi-stat-track{
  display:block;overflow:hidden;border-radius:999px;background:var(--pkdi-track);
  box-shadow:inset 0 1px 2px #38281820;
}
.pkdi-hp-track{height:10px;margin-top:5px}
.pkdi-hp-track>span,.pkdi-stat-track>span{
  display:block;height:100%;border-radius:inherit;background:linear-gradient(90deg,var(--pkdi-cool),var(--pkdi-accent));
}
.pkdi-fields{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin-top:12px!important}
.pkdi-field{
  display:grid;grid-template-columns:minmax(4.5em,auto) minmax(0,1fr);gap:8px;
  padding:8px 10px;border:1px solid var(--pkdi-line);border-radius:12px;background:var(--pkdi-panel);
}
.pkdi-field dt{color:var(--pkdi-muted);font-weight:650}
.pkdi-field dd{overflow-wrap:anywhere}
.pkdi-section{margin-top:15px;padding-top:13px;border-top:1px solid var(--pkdi-line)}
.pkdi-section-head{display:flex;align-items:center;gap:7px;margin-bottom:9px}
.pkdi-section-head h3{font-size:16px;line-height:1.35}
.pkdi-stats{display:grid;gap:6px}
.pkdi-stat{
  display:grid;grid-template-columns:4em minmax(70px,1fr) minmax(4em,auto);align-items:center;gap:10px;
  padding:5px 8px;border-radius:10px;background:var(--pkdi-surface);
}
.pkdi-stat dt{font-weight:650}
.pkdi-stat dd{text-align:right;font-weight:700;font-variant-numeric:tabular-nums}
.pkdi-stat-track{height:8px}
.pkdi-detail{
  margin-top:10px;border:1px solid var(--pkdi-line);border-radius:13px;background:var(--pkdi-surface);
}
.pkdi-detail>summary{padding:9px 12px;border-radius:12px;cursor:pointer;font-weight:650;color:var(--pkdi-text)}
.pkdi-detail[open]>summary{border-bottom:1px solid var(--pkdi-line)}
.pkdi-detail-body{padding:10px 12px 12px}
.pkdi-detail-body>.pkdi-fields{margin-top:0!important}
.pkdi-compose{display:grid;gap:5px}
.pkdi-compose>div{
  display:grid;grid-template-columns:4em minmax(0,1fr);gap:8px;padding:6px 8px;
  border-radius:9px;background:var(--pkdi-panel);
}
.pkdi-compose dt{font-weight:650}
.pkdi-compose dd{color:var(--pkdi-muted)}
.pkdi-moves{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:9px}
.pkdi-move{padding:11px 12px;border:1px solid var(--pkdi-line);border-radius:14px;background:var(--pkdi-surface)}
.pkdi-move-head{display:flex;align-items:flex-start;justify-content:space-between;gap:8px;flex-wrap:wrap}
.pkdi-move-head h4{font-size:15px;line-height:1.4}
.pkdi-tags{display:flex;justify-content:flex-end;gap:4px;flex-wrap:wrap}
.pkdi-move-stats{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:5px;margin-top:8px!important}
.pkdi-move-stats>div{padding:5px 7px;border-radius:9px;background:var(--pkdi-panel)}
.pkdi-move-stats dt{color:var(--pkdi-muted);font-size:11px}
.pkdi-move-stats dd{font-size:13px;font-weight:700;font-variant-numeric:tabular-nums}
.pkdi-move-desc{margin:7px 0 0;border:0;background:transparent}
.pkdi-move-desc>summary{display:inline-block;padding:3px 0;color:var(--pkdi-muted);font-size:12px}
.pkdi-move-desc[open]>summary{border:0}
.pkdi-move-desc p{padding:6px 8px;border-left:3px solid var(--pkdi-accent-soft);color:var(--pkdi-muted);font-size:13px}
.pkdi-empty{
  padding:16px 12px;border:1px dashed var(--pkdi-line);border-radius:14px;
  color:var(--pkdi-muted);background:var(--pkdi-surface);text-align:center;
}
.pkdi-actions{display:flex;gap:9px;flex-wrap:wrap;margin-top:15px;padding-top:13px;border-top:1px solid var(--pkdi-line)}
.pkdi-actions :where(.bt-btn,button){
  flex:1 1 180px;max-width:100%;min-height:42px;margin:0;padding:9px 16px;
  border:1px solid var(--pkdi-accent);border-radius:13px;background:var(--pkdi-accent);
  color:var(--pkdi-accent-text);font:inherit;font-weight:700;cursor:pointer;
}
.pkdi-actions :where(.bt-btn,button):disabled{cursor:not-allowed;opacity:.5}
.pkdi-toolbar{display:flex;align-items:flex-end;gap:8px;margin-bottom:11px}
.pkdi-search{display:block;flex:1 1 auto;min-width:0}
.pkdi-search input{
  display:block;width:100%;min-height:42px;padding:8px 12px;border:1px solid var(--pkdi-line);
  border-radius:13px;background:var(--pkdi-surface);color:var(--pkdi-text);font:inherit;
}
.pkdi-search input::placeholder{color:var(--pkdi-muted);opacity:.85}
.pkdi-toolbar>.pkdi-help{margin-bottom:11px}
.pkdi-group{margin-top:9px;border:1px solid var(--pkdi-line);border-radius:14px;background:var(--pkdi-surface)}
.pkdi-group>summary{padding:10px 12px;cursor:pointer;border-radius:13px;font-weight:700}
.pkdi-group-count{color:var(--pkdi-muted);font-size:12px;font-weight:500}
.pkdi-group[open]>summary{border-bottom:1px solid var(--pkdi-line)}
.pkdi-group-body{padding:9px}
.pkdi-key-list{display:grid;gap:7px}
.pkdi-key-row{
  display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:10px;
  padding:10px 11px;border:1px solid var(--pkdi-line);border-radius:12px;background:var(--pkdi-panel);
}
.pkdi-key-title{display:flex;align-items:center;gap:7px;flex-wrap:wrap}
.pkdi-key-title>b{font-size:14px}
.pkdi-key-sub{color:var(--pkdi-muted);font-size:12px}
.pkdi-key-meta{display:flex;gap:5px;flex-wrap:wrap;margin-top:6px}
.pkdi-pill{
  display:inline-flex;align-items:center;padding:2px 8px;border-radius:999px;
  background:var(--pkdi-surface2);color:var(--pkdi-muted);font-size:12px;
}
.pkdi-pill.pkdi-owned{background:var(--pkdi-cool-soft);color:var(--pkdi-text);font-weight:700}
.pkdi-equipped{margin-top:5px;color:var(--pkdi-cool);font-size:12px}
.pkdi-key-detail{margin-top:5px}
.pkdi-key-detail>summary{padding:2px 0;color:var(--pkdi-muted);font-size:12px}
.pkdi-key-detail-body{padding-top:6px;color:var(--pkdi-muted);font-size:12px}
.pkdi-key-detail-body .pkdi-field{padding:5px 7px;background:var(--pkdi-surface)}
.pkdi-source-list{display:grid;gap:3px;margin-top:6px!important}
.pkdi-source-list li{padding-left:9px;border-left:2px solid var(--pkdi-accent-soft)}
.pkdi-use{
  min-height:38px;padding:7px 13px;border:1px solid var(--pkdi-accent);border-radius:12px;
  background:var(--pkdi-accent);color:var(--pkdi-accent-text);font:inherit;font-size:13px;font-weight:700;
  cursor:pointer;white-space:normal;
}
.pkdi-use:disabled{border-color:var(--pkdi-line);background:var(--pkdi-surface2);color:var(--pkdi-muted);cursor:not-allowed;opacity:.8}
.pkdi-catalog{margin-top:8px;border-top:1px dashed var(--pkdi-line);padding-top:6px}
.pkdi-catalog>summary{padding:5px 4px;cursor:pointer;color:var(--pkdi-muted);font-size:12px}
.pkdi-catalog>.pkdi-key-list{margin-top:6px}
.pkdi-no-result{margin-top:10px}
.pkdi-badge-summary{display:flex;align-items:center;gap:8px;margin-bottom:11px}
.pkdi-badge-total{
  display:inline-flex;align-items:center;min-height:34px;padding:4px 13px;border:1px solid var(--pkdi-line);
  border-radius:999px;background:var(--pkdi-accent-soft);color:var(--pkdi-text);font-weight:700;
}
.pkdi-badge-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(210px,100%),1fr));gap:9px}
.pkdi-badge{
  position:relative;padding:12px;border:1px solid var(--pkdi-line);border-radius:16px;
  background:linear-gradient(145deg,var(--pkdi-surface),var(--pkdi-panel));
}
.pkdi-badge-head{display:flex;align-items:center;gap:12px}
.pkdi-badge-mark{
  position:relative;display:block;flex:0 0 38px;width:38px;height:38px;margin:3px;
  border:2px solid var(--pkdi-accent);border-radius:12px;transform:rotate(45deg);
  background:var(--pkdi-accent-soft);box-shadow:0 3px 8px #76522620;
}
.pkdi-badge-mark::before{
  content:"";position:absolute;inset:6px;border:2px solid var(--pkdi-panel);border-radius:50%;
}
.pkdi-badge-mark::after{
  content:"";position:absolute;inset:13px;border-radius:50%;background:var(--pkdi-cool);
}
.pkdi-badge:nth-child(3n+2) .pkdi-badge-mark{border-radius:50% 50% 12px 50%;border-color:var(--pkdi-cool);background:var(--pkdi-cool-soft)}
.pkdi-badge:nth-child(3n) .pkdi-badge-mark{border-radius:10px 16px 10px 16px}
.pkdi-badge h3{font-size:15px;line-height:1.35}
.pkdi-badge-fields{display:grid;gap:2px;margin-top:9px!important;font-size:12px}
.pkdi-badge-fields>div{display:grid;grid-template-columns:3.5em minmax(0,1fr);gap:7px}
.pkdi-badge-fields dt{color:var(--pkdi-muted)}
.pkdi-badge-record{margin-top:8px}
.pkdi-badge-record>summary{padding:3px 0;color:var(--pkdi-muted);font-size:12px}
.pkdi-badge-record p{padding-top:5px;color:var(--pkdi-muted);font-size:12px}
.pkdi-held{display:grid;gap:12px}
.pkdi-held-head{display:flex;align-items:flex-start;justify-content:space-between;gap:10px}
.pkdi-held-eyebrow{color:var(--pkdi-cool);font-size:12px;font-weight:700;letter-spacing:.08em}
.pkdi-held-head h2{margin-top:2px;font-size:clamp(20px,3vw,26px);line-height:1.3}
.pkdi-held-person{margin-top:3px;color:var(--pkdi-muted);font-size:13px}
.pkdi-held-person strong{color:var(--pkdi-text)}
.pkdi-held-head>.pkdi-help{margin-top:5px}
.pkdi-held-notice{
  padding:9px 12px;border:1px solid var(--pkdi-line);border-radius:12px;
  background:var(--pkdi-surface2);color:var(--pkdi-text);
}
.pkdi-held-notice strong{display:block;color:var(--pkdi-muted);font-size:12px}
.pkdi-held-section{
  padding:12px;border:1px solid var(--pkdi-line);border-radius:16px;
  background:linear-gradient(145deg,var(--pkdi-surface),var(--pkdi-panel));
}
.pkdi-held-section-head{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:9px}
.pkdi-held-section-head h3{font-size:16px;line-height:1.4}
.pkdi-held-count{color:var(--pkdi-muted);font-size:12px;white-space:nowrap}
.pkdi-held-current{
  display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:start;gap:10px;
  padding:11px 12px;border:1px solid var(--pkdi-line);border-radius:13px;background:var(--pkdi-panel);
}
.pkdi-held-current-name{display:flex;align-items:center;gap:7px;flex-wrap:wrap}
.pkdi-held-current-name>strong{font-size:15px}
.pkdi-held-equipped{
  display:inline-flex;align-items:center;padding:2px 8px;border-radius:999px;
  background:var(--pkdi-cool-soft);color:var(--pkdi-text);font-size:12px;font-weight:700;
}
.pkdi-held-detail{margin-top:5px}
.pkdi-held-detail>summary{
  display:inline-flex;align-items:center;min-height:36px;padding:3px 0;border-radius:8px;
  color:var(--pkdi-muted);font-size:12px;font-weight:650;cursor:pointer;
}
.pkdi-held-detail-body{padding:1px 0 5px;color:var(--pkdi-muted);font-size:13px}
.pkdi-held-detail-body p+p{margin-top:5px}
.pkdi-held-reason{color:var(--pkdi-text)}
.pkdi-held-list{display:grid;gap:8px}
.pkdi-held-item{
  display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:start;gap:10px;
  padding:10px 11px;border:1px solid var(--pkdi-line);border-radius:13px;background:var(--pkdi-panel);
}
.pkdi-held-item-head{display:flex;align-items:center;gap:7px;flex-wrap:wrap}
.pkdi-held-item h4{font-size:14px;line-height:1.45}
.pkdi-held-stock{
  display:inline-flex;align-items:center;padding:2px 8px;border-radius:999px;
  background:var(--pkdi-cool-soft);color:var(--pkdi-text);font-size:12px;font-weight:700;
  font-variant-numeric:tabular-nums;
}
.pkdi-held-stock.pkdi-held-out{background:var(--pkdi-surface2);color:var(--pkdi-muted)}
.pkdi-held-remove,.pkdi-held-equip,.pkdi-held-cancel{
  min-height:42px;max-width:100%;margin:0;padding:8px 14px;border-radius:12px;
  font:inherit;font-size:13px;font-weight:700;line-height:1.4;cursor:pointer;white-space:normal;
}
.pkdi-held-remove,.pkdi-held-cancel{border:1px solid var(--pkdi-line);background:var(--pkdi-surface);color:var(--pkdi-text)}
.pkdi-held-equip{border:1px solid var(--pkdi-accent);background:var(--pkdi-accent);color:var(--pkdi-accent-text)}
.pkdi-held-remove:disabled,.pkdi-held-equip:disabled,.pkdi-held-cancel:disabled{
  border-color:var(--pkdi-line);background:var(--pkdi-surface2);color:var(--pkdi-muted);cursor:not-allowed;opacity:.72;
}
.pkdi-held-actions{display:flex;justify-content:flex-end}
.pkdi-held-cancel{min-width:110px;padding-right:20px;padding-left:20px}
.pkdi-held-section>.pkdi-empty{padding:12px 10px;background:var(--pkdi-panel)}
@media(max-width:520px){
  .pkdi-fields,.pkdi-moves{grid-template-columns:minmax(0,1fr)}
  .pkdi-key-row{grid-template-columns:minmax(0,1fr)}
  .pkdi-use{width:100%}
  .pkdi-held-current,.pkdi-held-item{grid-template-columns:minmax(0,1fr)}
  .pkdi-held-remove,.pkdi-held-equip{width:100%}
  .pkdi-held-actions,.pkdi-held-cancel{width:100%}
}
@media(max-width:400px){
  .bt-info-mask:has(.pkdi-root){padding:6px}
  .bt-info:has(.pkdi-root){padding:10px;border-radius:16px}
  .bt-info:has(.pkdi-root)>header{top:-10px}
  .pkdi-root{width:calc(100vw - 34px);font-size:14px}
  .pkdi-hero{padding:12px}
  .pkdi-field{grid-template-columns:minmax(0,1fr);gap:2px}
  .pkdi-stat{grid-template-columns:minmax(0,1fr) auto;gap:5px 8px}
  .pkdi-stat-track{grid-column:1/-1;grid-row:2}
  .pkdi-move-stats{grid-template-columns:minmax(0,1fr)}
  .pkdi-compose>div{grid-template-columns:minmax(0,1fr);gap:2px}
  .pkdi-badge-grid{grid-template-columns:minmax(0,1fr)}
  .pkdi-held-section,.pkdi-held-current{padding:10px}
}
@media(pointer:coarse){
  .pkdi-held-detail>summary{min-height:44px}
  .pkdi-held-remove,.pkdi-held-equip,.pkdi-held-cancel{min-height:44px}
  .pkdi-held-head>.pkdi-help{min-width:36px;min-height:36px}
}
@media(prefers-reduced-motion:reduce){
  .pkdi-root *{scroll-behavior:auto!important;transition:none!important}
}
`;
    }

    function 六维条(r){
      var o=r.当前六维&&typeof r.当前六维==='object'?r.当前六维:{};
      var nums=六维.map(function(k){return 数(o[k]);}).filter(function(n){return n!==null;});
      var max=Math.max.apply(null,[1].concat(nums.map(function(n){return Math.max(0,n);})));
      return '<dl class="pkdi-stats">'+六维.map(function(k){
        var n=数(o[k]),宽=n===null?0:Math.max(0,Math.min(100,n/max*100));
        return '<div class="pkdi-stat"><dt>'+逃(k)+'</dt>'+
          '<span class="pkdi-stat-track" aria-hidden="true"><span style="width:'+宽.toFixed(2)+'%"></span></span>'+
          '<dd>'+逃(展(o[k]))+'</dd></div>';
      }).join('')+'</dl>';
    }
    function 六维构成(r){
      var 评 = r.个体评定 && typeof r.个体评定 === 'object' ? r.个体评定 : null;
      var 头 = 评 ? '<p class="pkdi-iv-summary" style="margin:0 0 8px;font-size:.9em;color:#92400e;font-weight:600">先天资质总评：' + 逃(评.评级) + '（个体总和 ' + 逃(评.总和) + ' / 186' + (评.满项数 > 0 ? ' · ' + 逃(评.满项数) + 'V满项' : '') + '）</p>' : '';
      return 头 + '<dl class="pkdi-compose">'+六维.map(function(k){
        var 种=r.种族值&&typeof r.种族值==='object'?r.种族值[k]:null;
        var 个=r.个体值&&typeof r.个体值==='object'?r.个体值[k]:null;
        var 努=r.努力值&&typeof r.努力值==='object'?r.努力值[k]:null;
        var 个文 = Number(个) >= 31 ? (展(个) + ' (V·最佳)') : 展(个);
        return '<div><dt>'+逃(k)+'</dt><dd>种族值 '+逃(展(种))+' · 个体值 '+逃(个文)+' · 努力值 '+逃(展(努))+'</dd></div>';
      }).join('')+'</dl>';
    }
    function 招式卡(m){
      var o=m&&typeof m==='object'?m:{名:m};
      var 当前=o.当前PP,最大=o.最大PP;
      var pp=有(当前)||有(最大)?展(当前)+' / '+展(最大):'资料未登记';
      var 来源=o.说明来源;
      var 版本名=来源 && {'lets-go-pikachu-lets-go-eevee':'Let’s Go！皮卡丘／伊布','sword-shield':'剑／盾','scarlet-violet':'朱／紫'}[来源.版本];
      var 说明注=来源?'<small>'+逃(来源.名称+(版本名?' · '+版本名:'')+(来源.译文?' · 中文译文':''))+'</small>':'';
      var 标签=[o.属性,o.类型].filter(function(x){return 有(x);}).map(function(x){
        return '<span class="pkdi-tag">'+逃(展(x))+'</span>';
      }).join('');
      return '<article class="pkdi-move">'+
        '<div class="pkdi-move-head"><h4>'+逃(展(o.名))+'</h4><div class="pkdi-tags">'+标签+'</div></div>'+
        '<dl class="pkdi-move-stats">'+
          '<div><dt>PP</dt><dd>'+逃(pp)+'</dd></div>'+
          '<div><dt>威力</dt><dd>'+逃(展(o.威力))+'</dd></div>'+
          '<div><dt>命中</dt><dd>'+逃(o.必中===true?'必中':展(o.命中))+'</dd></div>'+
        '</dl>'+
        '<details class="pkdi-detail pkdi-move-desc" open><summary>招式说明</summary><p>'+逃(展(o.描述))+'</p>'+说明注+'</details>'+
      '</article>';
    }
    function 个体(r,操作html){
      r=r&&typeof r==='object'?r:{};
      var 名=r.昵称||r.名||r.原名;
      var 特性名=友好名(r.特性名称)||友好名(r.特性);
      var 特性描述=友好说明(r.特性说明)||友好说明(r.特性);
      var 持物名=友好名(r.持物);
      if(!持物名){
        var 持物列表=列表(r.持物资料).map(友好名).filter(function(x){return !!x;});
        if(持物列表.length)持物名=持物列表.join('、');
      }
      var 类型=列表(r.属性).map(function(x){return '<li>'+逃(展(x))+'</li>';}).join('');
      var 原名=r.原名&&r.原名!==名?'<p class="pkdi-original">原名：'+逃(展(r.原名))+'</p>':'';
      var 当前=数(r.当前生命),最大=数(r.最大生命);
      var 生命宽=当前===null||最大===null||最大<=0?0:Math.max(0,Math.min(100,当前/最大*100));
      var 生命=有(r.当前生命)||有(r.最大生命)?
        '<div class="pkdi-hp"><div class="pkdi-hp-line"><span>生命</span><b>'+逃(展(r.当前生命))+' / '+逃(展(r.最大生命))+'</b></div>'+
        '<span class="pkdi-hp-track" aria-hidden="true"><span style="width:'+生命宽.toFixed(2)+'%"></span></span></div>':'';
      var 招式=Array.isArray(r.招式)?r.招式:[];
      var h='<article class="pkdi-root pkdi-person" aria-label="个体资料">'+
        '<section class="pkdi-hero" aria-labelledby="pkdi-person-name">'+
          '<div class="pkdi-hero-line"><h2 class="pkdi-name" id="pkdi-person-name">'+逃(展(名))+'</h2>'+
          (r.闪光===true?'<span class="pkdi-level pkdi-shiny-badge" data-pk-shiny="1" style="background:linear-gradient(135deg,#fef3c7,#fde68a);color:#92400e;border:1px solid #f59e0b;font-weight:700">✨ 闪光（异色）</span>':'')+
          '<span class="pkdi-level">等级 '+逃(展(r.等级))+'</span></div>'+原名+
          '<ul class="pkdi-types" aria-label="属性">'+(类型||'<li>属性资料未登记</li>')+'</ul>'+生命+
        '</section>'+
        '<dl class="pkdi-fields">'+
          项('性格',有(r.性格)?r.性格:r.性格说明)+项('特性',特性名)+
          项('持物',持物名,'未携带')+项('状态',r.状态,'状态正常')+
        '</dl>'+
        '<section class="pkdi-section" aria-labelledby="pkdi-stats-name">'+
          '<div class="pkdi-section-head"><h3 id="pkdi-stats-name">当前六维</h3>'+帮助('条形仅用于同屏比较，右侧保留准确数值。')+'</div>'+六维条(r)+
        '</section>'+
        '<details class="pkdi-detail"><summary>六维构成</summary><div class="pkdi-detail-body">'+六维构成(r)+'</div></details>'+
        '<details class="pkdi-detail"><summary>详细资料</summary><div class="pkdi-detail-body"><dl class="pkdi-fields">'+
          项('个体ID',r.个体ID)+项('登记名',r.名)+项('昵称',r.昵称)+项('原名',r.原名)+项('资格来源',r.资格来源)+
          项('特性说明',特性描述)+
        '</dl></div></details>'+
        '<section class="pkdi-section" aria-labelledby="pkdi-moves-name">'+
          '<div class="pkdi-section-head"><h3 id="pkdi-moves-name">招式</h3>'+帮助('PP 显示当前值与最大值；招式说明按需展开。')+'</div>'+
          (招式.length?'<div class="pkdi-moves">'+招式.map(招式卡).join('')+'</div>':'<p class="pkdi-empty">招式资料未登记</p>')+
        '</section>';
      if(操作html!==null&&操作html!==undefined&&String(操作html)!==''){
        h+='<footer class="pkdi-actions">'+String(操作html)+'</footer>';
      }
      return h+'</article>';
    }

    function 归类(t){
      if(t.类别==='神兽馈赠')return '神兽馈赠';
      if(t.类别==='Z')return 'Z纯晶';
      var s=[t.类别,t.副类,t.名].map(function(x){return 展(x,'');}).join(' ').toLowerCase();
      if(/mega|进化石|超进化/.test(s))return 'Mega进化石';
      if(/z纯晶|z水晶|z[-\s]?crystal/.test(s))return 'Z纯晶';
      if(/极巨|gmax|gigantamax/.test(s))return '极巨';
      if(/太晶|tera|terastal/.test(s))return '太晶';
      return '其他';
    }
    function 库存数(x){var n=数(x);return n===null?0:Math.max(0,n);}
    function 道具行(t){
      var 库存=库存数(t.库存),装备=列表(t.已装备).filter(function(x){return 有(x);});
      var 来源=列表(t.来源).filter(function(x){return 有(x);});
      var 拥有=库存>0,已装备=装备.length>0;
      var 名=展(t.名||t.id);
      var 锁定=展(t.锁定原因,'');
      var 可用=t.可使用===true&&拥有;
      var 原因=锁定||(拥有?'当前不可使用':'没有未装备库存');
      var 检索=[t.名,t.id,t.类别,t.副类,t.地区].concat(装备,来源).map(function(x){return 展(x,'');}).join(' ');
      var 动作=t.训练家?'装备训练家':'选择个体';
      var 状态='';
      if(拥有)状态+='<span class="pkdi-pill pkdi-owned">库存 ×'+逃(库存)+'</span>';
      if(已装备)状态+='<span class="pkdi-pill pkdi-owned">已装备</span>';
      if(t.训练家同机制)状态+='<span class="pkdi-pill">资格已有</span>';
      if(!拥有&&!已装备)状态+='<span class="pkdi-pill">未持有</span>';
      var 细='';
      if(有(t.id)||有(t.目录位)||来源.length){
        细='<details class="pkdi-key-detail"><summary>来源与技术资料</summary><div class="pkdi-key-detail-body"><dl class="pkdi-fields">'+
          项('道具ID',t.id)+项('目录位',t.目录位)+'</dl>'+
          (来源.length?'<ul class="pkdi-source-list">'+来源.map(function(x){return '<li>'+逃(展(x))+'</li>';}).join('')+'</ul>':'')+
        '</div></details>';
      }
      return '<article class="pkdi-key-row" data-key-row data-search="'+逃(检索)+'">'+
        '<div class="pkdi-key-main"><div class="pkdi-key-title"><b>'+逃(名)+'</b>'+
          (有(t.副类)?'<span class="pkdi-key-sub">'+逃(展(t.副类))+'</span>':'')+'</div>'+
          '<div class="pkdi-key-meta"><span class="pkdi-pill">'+逃(展(t.地区))+'</span>'+状态+'</div>'+
          (已装备?'<p class="pkdi-equipped">装备于：'+逃(展(装备))+'</p>':'')+细+
        '</div>'+
        '<button type="button" class="pkdi-use" data-key-pick="'+逃(t.目录位)+'" aria-label="'+逃(动作)+' '+逃(名)+'"'+
          (可用?'':' disabled title="'+逃(原因)+'"')+'>'+逃(动作)+'</button>'+
      '</article>';
    }
    function 关键库存(v){
      v=v&&typeof v==='object'?v:{};
      var 条目=Array.isArray(v.条目)?v.条目:[];
      var 显示目录=v.显示目录===true;
      var 组={};分类.forEach(function(c){组[c.名]=[];});
      条目.forEach(function(t,i){
        if(!t||typeof t!=='object')t={名:t};
        组[归类(t)].push({值:t,原序:i});
      });
      var 总行=0,提示=有(v.提示)?逃(v.提示):'';
      var h='<section class="pkdi-root pkdi-keys" aria-labelledby="pkdi-keys-name"><h2 class="pkdi-sr" id="pkdi-keys-name">关键道具与资格</h2>'+
        (提示?'<p class="pkdi-empty" role="status">'+提示+'</p>':'')+
        '<div class="pkdi-toolbar"><label class="pkdi-search"><span class="pkdi-sr">搜索关键道具</span>'+
        '<input type="search" data-key-search aria-label="搜索关键道具" placeholder="搜索名称、地区、类别" autocomplete="off"></label>'+
        帮助('优先展示已拥有或已装备项目；未拥有项目收在分类目录中。')+'</div>';
      分类.forEach(function(c){
        var 全部=组[c.名].slice().sort(function(a,b){
          function 级(x){return 列表(x.已装备).filter(function(v){return 有(v);}).length?2:(库存数(x.库存)>0?1:0);}
          return 级(b.值)-级(a.值)||a.原序-b.原序;
        });
        var 主要=全部.filter(function(x){return 库存数(x.值.库存)>0||列表(x.值.已装备).filter(function(v){return 有(v);}).length>0;});
        var 未持=显示目录?全部.filter(function(x){return 主要.indexOf(x)<0;}):[];
        var 可见=显示目录?全部:主要;
        if(!可见.length)return;
        总行+=可见.length;
        h+='<details class="pkdi-group" data-key-group'+(主要.length?' open':'')+'><summary>'+逃(c.名)+
          ' <span class="pkdi-group-count">拥有 '+主要.length+' / 目录 '+可见.length+'</span></summary><div class="pkdi-group-body">'+
          (主要.length?'<div class="pkdi-key-list">'+主要.map(function(x){return 道具行(x.值);}).join('')+'</div>':'')+
          (未持.length?'<details class="pkdi-catalog"><summary>查看目录（未持有 '+未持.length+'）</summary><div class="pkdi-key-list">'+
            未持.map(function(x){return 道具行(x.值);}).join('')+'</div></details>':'')+
        '</div></details>';
      });
      if(!总行)h+='<p class="pkdi-empty">尚未持有或装备关键道具</p>';
      h+='<p class="pkdi-empty pkdi-no-result" data-key-empty hidden>没有匹配的关键道具</p></section>';
      return h;
    }

    function 持物(v){
      v=v&&typeof v==='object'?v:{};
      var 个体名=简文(v.个体名)||'这位伙伴';
      var 当前=v.当前&&typeof v.当前==='object'?v.当前:null;
      var 候选=Array.isArray(v.候选)?v.候选:[];
      var 禁用=简文(v.禁用原因);
      function 折叠(说明,原因,限制摘要,标识){
        if(!说明&&!原因.length)return '';
        var 摘要=说明?(原因.length?'说明与操作限制':'道具说明'):限制摘要;
        return '<details class="pkdi-held-detail"><summary>'+逃(摘要)+'</summary>'+
          '<div class="pkdi-held-detail-body"'+(标识?' id="'+逃(标识)+'"':'')+'>'+
          (说明?'<p>'+逃(说明)+'</p>':'')+
          原因.map(function(x){return '<p class="pkdi-held-reason">'+逃(x)+'</p>';}).join('')+
          '</div></details>';
      }
      var h='<section class="pkdi-root pkdi-held" aria-labelledby="pkdi-held-name">'+
        '<header class="pkdi-held-head"><div><p class="pkdi-held-eyebrow">伙伴装备</p><h2 id="pkdi-held-name">持物</h2>'+
        '<p class="pkdi-held-person"><strong>'+逃(个体名)+'</strong> 的携带道具</p></div>'+
        帮助('每个伙伴同时携带一件道具；库存不足或受限时，可展开查看原因。')+'</header>'+
        (禁用?'<p class="pkdi-held-notice" role="note"><strong>暂不能调整持物</strong>'+逃(禁用)+'</p>':'')+
        '<section class="pkdi-held-section" aria-labelledby="pkdi-held-current-name">'+
        '<div class="pkdi-held-section-head"><h3 id="pkdi-held-current-name">当前携带</h3></div>';
      if(当前){
        var 当前名=简文(当前.名)||'未命名道具';
        var 当前说明=简文(当前.说明);
        var 卸下原因=[];
        if(禁用)卸下原因.push('页面限制：'+禁用);
        if(v.可卸下!==true)卸下原因.push('这件持物当前不可卸下。');
        var 可卸下=v.可卸下===true&&!禁用;
        var 卸下提示=卸下原因.join('；');
        h+='<div class="pkdi-held-current"><div><div class="pkdi-held-current-name"><strong>'+逃(当前名)+'</strong>'+
          '<span class="pkdi-held-equipped">携带中</span></div>'+
          折叠(当前说明,卸下原因,'为何不能卸下',卸下原因.length?'pkdi-held-remove-reason':'')+'</div>'+
          '<button type="button" class="pkdi-held-remove" data-held-remove aria-label="卸下'+逃(当前名)+'"'+
          (卸下提示?' title="'+逃(卸下提示)+'" aria-describedby="pkdi-held-remove-reason"':'')+
          (可卸下?'':' disabled')+'>卸下</button></div>';
      }else{
        h+='<p class="pkdi-empty">当前没有携带道具</p>';
      }
      h+='</section><section class="pkdi-held-section" aria-labelledby="pkdi-held-stock-name">'+
        '<div class="pkdi-held-section-head"><h3 id="pkdi-held-stock-name">可用库存</h3>'+
        '<span class="pkdi-held-count">'+逃(候选.length)+' 项</span></div>';
      if(!候选.length){
        h+='<p class="pkdi-empty">背包里暂时没有可用于携带的道具</p>';
      }else{
        h+='<div class="pkdi-held-list">'+候选.map(function(t,i){
          t=t&&typeof t==='object'?t:{名:t};
          var 名=简文(t.名)||'未命名道具';
          var 数量=数(t.数量);
          var 库存=数量===null?0:Math.max(0,Math.floor(数量));
          var 说明=简文(t.说明);
          var 锁定=简文(t.锁定原因);
          var 原因=[];
          if(禁用)原因.push('页面限制：'+禁用);
          if(锁定)原因.push('道具限制：'+锁定);
          if(库存<=0)原因.push('库存为 0，暂时无法装备。');
          var 可用=!禁用&&!锁定&&库存>0;
          var 提示=原因.join('；');
          var 原因ID='pkdi-held-item-reason-'+i;
          return '<article class="pkdi-held-item"><div><div class="pkdi-held-item-head"><h4>'+逃(名)+'</h4>'+
            '<span class="pkdi-held-stock'+(库存>0?'':' pkdi-held-out')+'">库存 ×'+逃(库存)+'</span></div>'+
            折叠(说明,原因,'为何不能装备',原因.length?原因ID:'')+'</div>'+
            '<button type="button" class="pkdi-held-equip" data-held-select="'+逃(简文(t.id))+'" aria-label="装备'+逃(名)+'"'+
            (提示?' title="'+逃(提示)+'" aria-describedby="'+逃(原因ID)+'"':'')+
            (可用?'':' disabled')+'>装备</button></article>';
        }).join('')+'</div>';
      }
      return h+'</section><footer class="pkdi-held-actions">'+
        '<button type="button" class="pkdi-held-cancel" data-held-cancel>返回</button></footer></section>';
    }

    function 徽章段(v){
      v=v&&typeof v==='object'?v:{};
      var 条目=Array.isArray(v.条目)?v.条目:[];
      var h='<div class="pkdi-badge-summary"><span class="pkdi-badge-total">徽章总数 '+逃(展(v.总数))+'</span>'+
        帮助('徽章轮廓仅为界面装饰；名称、地区、道馆与记录均来自当前资料。')+'</div>';
      if(!条目.length){
        var 总数=数(v.总数);
        var 空=总数!==null&&总数>0?'已有 '+逃(总数)+' 枚徽章，但暂无可核验的道馆记录':
          (总数===0?'还没有徽章，第一道馆挑战正等着你':'徽章总数未登记，暂无可核验的道馆记录');
        return h+'<p class="pkdi-empty">'+空+'</p>';
      }
      return h+'<div class="pkdi-badge-grid">'+条目.map(function(b){
        b=b&&typeof b==='object'?b:{名:b};
        var 名=展(b.名);
        return '<article class="pkdi-badge" aria-label="'+逃(名)+'">'+
          '<div class="pkdi-badge-head"><span class="pkdi-badge-mark" aria-hidden="true"></span><h3>'+逃(名)+'</h3></div>'+
          '<dl class="pkdi-badge-fields">'+项('地区',b.地区)+项('道馆',b.道馆)+'</dl>'+
          '<details class="pkdi-badge-record"><summary>获得记录</summary><p>'+逃(展(b.获得记录))+'</p></details>'+
        '</article>';
      }).join('')+'</div>';
    }
    function 徽章(v){
      return '<section class="pkdi-root pkdi-badges" aria-labelledby="pkdi-badges-name"><h2 class="pkdi-sr" id="pkdi-badges-name">旅行徽章</h2>'+徽章段(v)+'</section>';
    }

    function 训练家档案(v){
      v=v&&typeof v==='object'?v:{};
      var t=v.训练家&&typeof v.训练家==='object'?v.训练家:{};
      var 名=简文(t.名)||'训练家';
      var 已登记=t.已登记===true;
      var 等级=数(t.等级);
      var 境界=简文(t.境界);
      var 能力=列表(t.能力).map(function(x){
        if(x&&typeof x==='object')return 友好名(x)||简文(x.名)||简文(x.id);
        return 简文(x);
      }).filter(function(x){return !!x;});
      var 提示=简文(t.提示);
      var h='<section class="pkdi-root pkdi-trainer" aria-labelledby="pkdi-trainer-name" data-trainer-profile>'+
        '<section class="pkdi-hero" aria-labelledby="pkdi-trainer-name">'+
          '<div class="pkdi-hero-line"><h2 class="pkdi-name" id="pkdi-trainer-name">'+逃(名)+'</h2>'+
            (境界?'<span class="pkdi-level">'+逃(境界)+'</span>':'')+
            (已登记&&等级!==null?'<span class="pkdi-level">训练家 Lv.'+逃(等级)+' / 8</span>':'')+
          '</div>'+
          '<p class="pkdi-original">只读档案 · 数据来自本对话的永久训练家记录</p>'+
        '</section>'+
        (提示?'<p class="pkdi-empty" role="status">'+逃(提示)+'</p>':'')+
        '<dl class="pkdi-fields">'+
          项('境界',已登记?境界:'未登记')+
          项('训练家等级',已登记&&等级!==null?'Lv.'+等级+' / 8':'未登记')+
          项('出生能力',能力.length?能力.join('、'):(已登记?'无':'未登记'))+
          项('可命令等级',有(t.可命令等级)?'Lv.'+展(t.可命令等级):'未登记')+
          项('金钱',有(t.金钱)?'₽ '+展(t.金钱):'未登记')+
          项('徽章',有(t.徽章)?逃(展(t.徽章))+' 枚':'未登记')+
        '</dl>';
      if(能力.length)h+='<section class="pkdi-section"><div class="pkdi-section-head"><h3>能力</h3>'+
        帮助('出生能力按作者设置的成长规则参与训练家加成；此处只读。')+'</div><ul class="pkdi-types" aria-label="出生能力">'+
        能力.map(function(x){return '<li>'+逃(x)+'</li>';}).join('')+'</ul></section>';
      h+='<section class="pkdi-section" aria-labelledby="pkdi-trainer-badges"><div class="pkdi-section-head"><h3 id="pkdi-trainer-badges">旅行徽章</h3>'+
        帮助('徽章记录来自已保存的道馆首通；此处只读。')+'</div>'+徽章段(v.徽章)+'</section>';
      return h+'</section>';
    }

    function 筛选(根DOM,关键词){
      if(!根DOM||typeof 根DOM.querySelectorAll!=='function')return 0;
      var 词=String(关键词===null||关键词===undefined?'':关键词).trim().toLowerCase();
      var 片段=词?词.split(/\s+/):[];
      var 行=Array.prototype.slice.call(根DOM.querySelectorAll('[data-key-row]'));
      var 数=0;
      function 折叠(x,中){
        if(词){
          if(x.__pkdi原开===undefined)x.__pkdi原开=!!x.open;
          x.open=!!中;
        }else if(x.__pkdi原开!==undefined){
          x.open=x.__pkdi原开;
          x.__pkdi原开=undefined;
        }
      }
      行.forEach(function(x){
        var s=String(x.getAttribute('data-search')||'')+' '+String(x.textContent||'');
        s=s.toLowerCase();
        var 中=!片段.length||片段.every(function(p){return s.indexOf(p)>=0;});
        x.hidden=!中;if(中)数++;
      });
      Array.prototype.forEach.call(根DOM.querySelectorAll('[data-key-group]'),function(g){
        var a=Array.prototype.slice.call(g.querySelectorAll('[data-key-row]'));
        var 中=a.filter(function(x){return !x.hidden;}).length;
        g.hidden=!中;折叠(g,中);
      });
      Array.prototype.forEach.call(根DOM.querySelectorAll('.pkdi-catalog'),function(c){
        var a=Array.prototype.slice.call(c.querySelectorAll('[data-key-row]'));
        var 中=a.filter(function(x){return !x.hidden;}).length;
        c.hidden=!!词&&!中;折叠(c,中);
      });
      Array.prototype.forEach.call(根DOM.querySelectorAll('[data-key-empty]'),function(x){x.hidden=!词||数>0;});
      return 数;
    }
    function 源码(){return 'window.宝可梦资料界面=('+建立.toString()+')();';}
    return {样式:样式,个体:个体,持物:持物,关键库存:关键库存,徽章:徽章,训练家档案:训练家档案,筛选:筛选,源码:源码};
  }
  var API=建立();if(根)根.宝可梦资料界面=API;if(typeof module!=='undefined'&&module.exports)module.exports=API;
})(typeof window!=='undefined'?window:globalThis);
