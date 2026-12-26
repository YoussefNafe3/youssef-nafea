/* Dr Youssef Nafea — Announcement Center */
(function(){
'use strict';
if(window.__drYoussefAnnouncementCenter)return;
window.__drYoussefAnnouncementCenter=true;
var URL='https://nhdowqzecpwmkunczodl.supabase.co';
var KEY='eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im5oZG93cXplY3B3bWt1bmN6b2RsIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODA2MDAyNTUsImV4cCI6MjA5NjE3NjI1NX0.Tdfx0e610t059HG1QZVtsqO_UIppi8Axd02fU6jqqTo';
var PAGE=(location.pathname.split('/').pop()||'dashboard.html').toLowerCase();
var TYPES={
 urgent:{label:'عاجل',icon:'🚨',tone:'urgent'},
 announcement:{label:'إعلان',icon:'📢',tone:'announcement'},
 new:{label:'جديد',icon:'✨',tone:'new'},
 reminder:{label:'تذكير',icon:'🔔',tone:'reminder'},
 success:{label:'خبر سار',icon:'⭐',tone:'success'}
};
var db=null,items=[],queue=[],index=0,timer=null,closed=false,modal=null,ticker=null,trackToken=null,loading=false;
var reduced=window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches;
function esc(v){return String(v==null?'':v).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
function rpc(name,args){return db.rpc(name,args||{});}
function injectStyle(){
 if(document.getElementById('yn-announcement-style'))return;
 var s=document.createElement('style');s.id='yn-announcement-style';s.textContent=
'#yn-ann-root{direction:rtl;width:min(1180px,calc(100% - 32px));margin:12px auto 18px;position:relative;z-index:40;font-family:Cairo,Arial,sans-serif;color:#f4f7fb}'+
'#yn-ann-ticker{position:relative;display:flex;align-items:center;gap:0;min-height:58px;border:1px solid rgba(105,210,194,.25);border-radius:17px;overflow:hidden;background:linear-gradient(112deg,#101d30 0%,#152c3c 48%,#132338 100%);box-shadow:0 12px 34px rgba(0,0,0,.17),inset 0 1px rgba(255,255,255,.045);isolation:isolate}'+
'#yn-ann-ticker:before{content:"";position:absolute;inset:0 auto 0 0;width:3px;background:linear-gradient(180deg,#8ce6d2,#d8bd7a);z-index:2}'+
'.yn-ann-brand{align-self:stretch;display:flex;align-items:center;gap:9px;padding:0 17px;background:linear-gradient(135deg,rgba(79,190,170,.18),rgba(216,189,122,.08));border-left:1px solid rgba(255,255,255,.08);white-space:nowrap;font-size:12px;font-weight:900;color:#c5f1e7}'+
'.yn-ann-live{width:7px;height:7px;border-radius:50%;background:#69dfb8;box-shadow:0 0 0 4px rgba(105,223,184,.12),0 0 13px #69dfb8;animation:ynAnnPulse 1.8s infinite}'+
'.yn-ann-track{flex:1;min-width:0;padding:0 16px;overflow:hidden}'+
'.yn-ann-item{display:flex;align-items:center;gap:11px;min-width:0;animation:ynAnnEnter .42s cubic-bezier(.2,.75,.25,1) both}'+
'.yn-ann-type{flex:0 0 auto;padding:4px 9px;border:1px solid rgba(255,255,255,.1);border-radius:8px;background:rgba(255,255,255,.055);font-size:10px;font-weight:900;color:#f3d991}'+
'.yn-ann-copy{min-width:0;display:flex;align-items:center;gap:8px;flex:1}'+
'.yn-ann-copy strong{font-size:13px;font-weight:900;color:#fff;white-space:nowrap}'+
'.yn-ann-copy span{font-size:12px;color:#c4d2e1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}'+
'.yn-ann-link{flex:0 0 auto;border:1px solid rgba(105,210,194,.24);border-radius:9px;padding:6px 10px;background:rgba(105,210,194,.09);color:#b9eee2;text-decoration:none;font-size:10px;font-weight:800;white-space:nowrap}'+
'.yn-ann-tools{display:flex;align-items:center;gap:6px;padding:0 10px}'+
'.yn-ann-tool{position:relative;display:grid;place-items:center;width:34px;height:34px;border:1px solid rgba(255,255,255,.11);border-radius:10px;background:rgba(255,255,255,.045);color:#eaf4f7;font:inherit;cursor:pointer;transition:transform .2s,border-color .2s,background .2s}'+
'.yn-ann-tool:hover{transform:translateY(-2px);border-color:rgba(105,210,194,.4);background:rgba(105,210,194,.1)}'+
'.yn-ann-count{position:absolute;top:-5px;right:-5px;min-width:16px;height:16px;padding:0 4px;display:grid;place-items:center;border-radius:20px;background:#d8bd7a;color:#172332;font:900 9px Arial}'+
'#yn-ann-root[hidden]{display:none!important}'+
'#yn-ann-center{position:fixed;z-index:9998;inset:auto 18px 18px auto;width:52px;height:52px;display:grid;place-items:center;border:1px solid rgba(105,210,194,.4);border-radius:17px;background:linear-gradient(145deg,#193a4b,#102536);color:#eafffa;box-shadow:0 12px 32px rgba(0,0,0,.28),0 0 0 5px rgba(85,198,177,.07);font-size:21px;cursor:pointer;transition:transform .22s,box-shadow .22s}'+
'#yn-ann-center:hover{transform:translateY(-3px);box-shadow:0 17px 36px rgba(0,0,0,.34),0 0 0 7px rgba(85,198,177,.1)}'+
'#yn-ann-center .yn-ann-count{position:absolute;inset:-5px -5px auto auto;min-width:19px;height:19px;padding:0 4px;display:grid;place-items:center;border:2px solid #102536;border-radius:999px;background:#e2bf73;color:#172638;font:900 9px Arial}'+
'#yn-ann-center .yn-ann-count[hidden]{display:none!important}'+
'.yn-ann-modal{position:fixed;inset:0;z-index:100000;background:rgba(2,8,18,.72);backdrop-filter:blur(12px);display:none;align-items:center;justify-content:center;padding:18px;direction:rtl;font-family:Cairo,Arial,sans-serif}'+
'.yn-ann-modal.open{display:flex;animation:ynAnnFade .22s ease both}'+
'.yn-ann-dialog{width:min(690px,100%);max-height:min(82vh,760px);overflow:auto;border:1px solid rgba(105,210,194,.22);border-radius:23px;background:linear-gradient(145deg,#14243a,#0c1728);box-shadow:0 30px 100px rgba(0,0,0,.45);color:#f4f7fb;padding:22px}'+
'.yn-ann-modal-head{display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:18px}'+
'.yn-ann-modal-head h3{margin:0;font-size:19px;font-weight:900}.yn-ann-modal-head p{margin:3px 0 0;color:#9db0c4;font-size:11px}'+
'.yn-ann-close{width:36px;height:36px;border:1px solid rgba(255,255,255,.12);border-radius:11px;background:rgba(255,255,255,.05);color:white;font-size:19px;cursor:pointer}'+
'.yn-ann-history{display:grid;gap:10px}'+
'.yn-ann-history-card{padding:14px;border:1px solid rgba(255,255,255,.09);border-radius:15px;background:rgba(255,255,255,.035);animation:ynAnnEnter .3s ease both}'+
'.yn-ann-history-top{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:7px}.yn-ann-history-top strong{font-size:13px}.yn-ann-history-card p{margin:0;color:#c2cfdd;font-size:12px;line-height:1.9;white-space:pre-wrap;overflow-wrap:anywhere}'+
'.yn-ann-history-meta{margin-top:9px;color:#8fa3b8;font-size:10px;display:flex;gap:12px;flex-wrap:wrap}'+
'.yn-ann-history-actions{display:flex;gap:8px;flex-wrap:wrap;margin-top:11px}'+
'.yn-ann-action{border:1px solid rgba(105,210,194,.24);border-radius:9px;padding:7px 11px;background:rgba(105,210,194,.09);color:#c2f4e9;font:800 11px Cairo,Arial;cursor:pointer;text-decoration:none}'+
'.yn-ann-empty{padding:28px 15px;text-align:center;color:#9db0c4;border:1px dashed rgba(255,255,255,.16);border-radius:14px;font-size:12px;line-height:2}'+
'.yn-ann-ack{color:#f4d991;border-color:rgba(216,189,122,.3);background:rgba(216,189,122,.08)}'+
'@keyframes ynAnnEnter{from{opacity:0;transform:translate3d(0,8px,0)}to{opacity:1;transform:none}}@keyframes ynAnnFade{from{opacity:0}to{opacity:1}}@keyframes ynAnnPulse{50%{box-shadow:0 0 0 7px rgba(105,223,184,.04),0 0 16px #69dfb8}}'+
'@media(max-width:650px){#yn-ann-root{width:calc(100% - 20px);margin:9px auto 13px}#yn-ann-ticker{min-height:54px;border-radius:14px}.yn-ann-brand{padding:0 11px;font-size:10px;gap:7px}.yn-ann-track{padding:0 9px}.yn-ann-item{gap:7px}.yn-ann-copy{display:grid;gap:1px}.yn-ann-copy strong{font-size:11px}.yn-ann-copy span{font-size:10px}.yn-ann-type{font-size:9px;padding:3px 6px}.yn-ann-link{display:none}.yn-ann-tools{padding:0 7px;gap:4px}.yn-ann-tool{width:30px;height:30px}.yn-ann-dialog{padding:15px;border-radius:18px}.yn-ann-modal-head h3{font-size:16px}#yn-ann-center{inset:auto 12px 12px auto;width:47px;height:47px;border-radius:15px}}'+
'@media(prefers-reduced-motion:reduce){.yn-ann-live{animation:none}.yn-ann-item,.yn-ann-modal.open,.yn-ann-history-card{animation:none}#yn-ann-center{transition:none}}';
 document.head.appendChild(s);
}
function createShell(){
 if(document.getElementById('yn-ann-root'))return;
 var root=document.createElement('section');root.id='yn-ann-root';root.hidden=true;root.setAttribute('aria-label','إعلانات المنصة');
 root.innerHTML='<div id="yn-ann-ticker"><div class="yn-ann-brand"><i class="yn-ann-live"></i><span>أخبار المنصة</span></div><div class="yn-ann-track" id="yn-ann-track" aria-live="polite"></div><div class="yn-ann-tools"><button class="yn-ann-tool" id="yn-ann-pause" type="button" aria-label="إيقاف الحركة مؤقتًا" title="إيقاف مؤقت">Ⅱ</button></div></div>';
 var centerButton=document.createElement('button');centerButton.id='yn-ann-center';centerButton.type='button';centerButton.setAttribute('aria-label','مركز الإعلانات');centerButton.title='مركز الإعلانات';centerButton.innerHTML='♧<b class="yn-ann-count" id="yn-ann-count" hidden>0</b>';document.body.appendChild(centerButton);
 var anchor=document.querySelector('header')||document.querySelector('.topbar')||document.querySelector('main')||document.body;
 if(anchor===document.body){document.body.insertBefore(root,document.body.firstChild)}else{anchor.insertAdjacentElement('afterend',root)}
 var modalEl=document.createElement('div');modalEl.className='yn-ann-modal';modalEl.id='yn-ann-modal';modalEl.innerHTML='<div class="yn-ann-dialog" role="dialog" aria-modal="true" aria-labelledby="yn-ann-modal-title"><div class="yn-ann-modal-head"><div><h3 id="yn-ann-modal-title">مركز الإعلانات</h3><p>كل ما تريد معرفته عن أخبار المنصة وتنبيهاتها</p></div><button class="yn-ann-close" type="button" aria-label="إغلاق">×</button></div><div class="yn-ann-history" id="yn-ann-history"></div></div>';
 document.body.appendChild(modalEl);modal=modalEl;
 document.getElementById('yn-ann-center').addEventListener('click',openCenter);
 document.getElementById('yn-ann-pause').addEventListener('click',function(){closed=!closed;this.textContent=closed?'▶':'Ⅱ';this.title=closed?'استئناف الحركة':'إيقاف مؤقت';if(!closed)showCurrent();else clearTimeout(timer)});
 modalEl.querySelector('.yn-ann-close').addEventListener('click',closeCenter);
 modalEl.addEventListener('click',function(e){if(e.target===modalEl)closeCenter()});
 document.addEventListener('keydown',function(e){if(e.key==='Escape')closeCenter()});
}
function showCurrent(){
 clearTimeout(timer);
 if(closed||!queue.length)return;
 if(document.hidden){timer=setTimeout(showCurrent,1000);return;}
 if(index>=queue.length)index=0;
 var a=queue[index],type=TYPES[a.announcement_type]||TYPES.announcement;
 var html='<div class="yn-ann-item" data-ann-id="'+esc(a.id)+'"><span class="yn-ann-type">'+type.icon+' '+type.label+'</span><div class="yn-ann-copy"><strong>'+esc(a.title)+'</strong><span>'+esc(a.message)+'</span></div>'+(a.link_url?'<a class="yn-ann-link" href="'+esc(a.link_url)+'" data-ann-link="'+esc(a.id)+'">'+esc(a.link_label||'عرض التفاصيل')+'</a>':'')+'</div>';
 document.getElementById('yn-ann-track').innerHTML=html;
 var token=(window.crypto&&crypto.randomUUID)?crypto.randomUUID():String(Date.now())+'-'+Math.random().toString(36).slice(2);
 var duration=Math.max(4,Math.min(120,Number(a.display_duration_seconds)||12))*1000;
 var displayStart=Date.now();
 timer=setTimeout(async function(){
  if(Date.now()-displayStart>=duration-100 && !document.hidden && !document.getElementById('yn-ann-root').hidden){
   try{
    var out=await rpc('student_record_announcement_impression',{p_announcement_id:a.id,p_page:PAGE,p_display_token:token});
    if(!out.error&&out.data?.recorded){
     a.impression_count=out.data.impression_count;
     if(Number(a.max_impressions)>0&&a.impression_count>=Number(a.max_impressions))a.can_show_in_ticker=false;
     if(Number(a.repeat_interval_minutes)>0)a.can_show_in_ticker=false;
    }
   }catch(e){console.warn('[Announcements] impression not recorded',e)}
  }
  if(a.can_show_in_ticker){
   var currentIndex=queue.findIndex(function(item){return item.id===a.id;});
   index=currentIndex>=0?(currentIndex+1)%queue.length:0;
  }else{
   index=0;
  }
  updateQueue();
  if(queue.length)showCurrent();
 },duration);
}
function updateQueue(){
 queue=items.filter(function(a){return a.can_show_in_ticker===true;});
 if(!queue.length){
  clearTimeout(timer);
  var hasHistory=items.some(function(a){return a.show_in_center===true;});
  document.getElementById('yn-ann-root').hidden=!hasHistory;
  document.getElementById('yn-ann-track').innerHTML='<div class="yn-ann-empty">لا توجد إعلانات جديدة حاليًا</div>';
  return;
 }
 document.getElementById('yn-ann-root').hidden=false;
 if(index>=queue.length)index=0;
 showCurrent();
}
async function load(){
 if(loading)return;loading=true;
 try{
  if(!window.supabase?.createClient){
   await new Promise(function(resolve){var sc=document.createElement('script');sc.src='https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2';sc.onload=resolve;sc.onerror=resolve;document.head.appendChild(sc)});
  }
  if(!window.supabase?.createClient)return;
  db=window.__ynAnnouncementClient||window.supabase.createClient(URL,KEY);
  window.__ynAnnouncementClient=db;
  var sessionResult=await db.auth.getSession(),session=sessionResult.data?.session;
  if(!session){document.getElementById('yn-ann-root')?.remove();document.getElementById('yn-ann-center')?.remove();document.getElementById('yn-ann-modal')?.remove();return;}
  // Create announcement UI only after a valid signed-in session is confirmed.
  createShell();
  var {data,error}=await rpc('student_list_announcements',{p_page:PAGE});
  if(error)throw error;
  items=Array.isArray(data)?data:[];
  var activeCenter=items.filter(function(a){return a.show_in_center===true});
  var count=activeCenter.filter(function(a){return !a.acknowledged_at&&!a.dismissed_at}).length;
  var centerButton=document.getElementById('yn-ann-center');if(centerButton)centerButton.hidden=!activeCenter.length;
  var badge=document.getElementById('yn-ann-count');badge.textContent=count>99?'99+':String(count);badge.hidden=count<1;
  updateQueue();
 }catch(e){console.warn('[Announcements] load failed:',e.message||e)}
 finally{loading=false}
}
function openCenter(){
 var host=document.getElementById('yn-ann-history');host.innerHTML='';
 var list=items.filter(function(a){return a.show_in_center===true});
 if(!list.length){host.innerHTML='<div class="yn-ann-empty">لا توجد إعلانات متاحة حاليًا.<br>ستجد هنا الإعلانات التي وصلتك من إدارة المنصة.</div>'}
 list.forEach(function(a){
  var type=TYPES[a.announcement_type]||TYPES.announcement,el=document.createElement('article');el.className='yn-ann-history-card';
  var meta='عدد مرات الظهور: '+Number(a.impression_count||0)+(a.acknowledged_at?' · تم تأكيد الاطلاع':'')+(a.dismissed_at?' · تم إخفاؤه':'');
  el.innerHTML='<div class="yn-ann-history-top"><span class="yn-ann-type">'+type.icon+' '+type.label+'</span><strong>'+esc(a.title)+'</strong></div><p>'+esc(a.message)+'</p><div class="yn-ann-history-meta"><span>'+esc(new Date(a.created_at).toLocaleDateString('ar-EG'))+'</span><span>'+esc(meta)+'</span></div><div class="yn-ann-history-actions">'+(a.link_url?'<a class="yn-ann-action" href="'+esc(a.link_url)+'" data-ann-link="'+esc(a.id)+'">'+esc(a.link_label||'عرض التفاصيل')+'</a>':'')+(a.require_acknowledgement&&!a.acknowledged_at?'<button class="yn-ann-action yn-ann-ack" data-ann-ack="'+esc(a.id)+'">تم الاطلاع ✓</button>':'')+(a.allow_dismiss&&!a.dismissed_at?'<button class="yn-ann-action" data-ann-dismiss="'+esc(a.id)+'">إخفاء الإعلان</button>':'')+'</div>';
  host.appendChild(el);
 });
 modal.classList.add('open');document.body.style.overflow='hidden';
}
function closeCenter(){if(modal){modal.classList.remove('open');document.body.style.overflow=''}}
document.addEventListener('click',async function(e){
 var ack=e.target.closest('[data-ann-ack]'),dismiss=e.target.closest('[data-ann-dismiss]'),link=e.target.closest('[data-ann-link]');
 if(link){var id=link.getAttribute('data-ann-link');rpc('student_track_announcement_click',{p_announcement_id:id}).catch(function(){});return}
 if(ack){ack.disabled=true;var r=await rpc('student_acknowledge_announcement',{p_announcement_id:ack.dataset.annAck});if(r.error||!r.data?.success){ack.disabled=false;return}var a=items.find(x=>x.id===ack.dataset.annAck);if(a)a.acknowledged_at=new Date().toISOString();ack.remove();openCenter();return}
 if(dismiss){dismiss.disabled=true;var d=await rpc('student_dismiss_announcement',{p_announcement_id:dismiss.dataset.annDismiss});if(d.error||!d.data?.success){dismiss.disabled=false;return}var item=items.find(x=>x.id===dismiss.dataset.annDismiss);if(item){item.dismissed_at=new Date().toISOString();item.can_show_in_ticker=false;}items=items.filter(x=>x.id!==dismiss.dataset.annDismiss||x.show_in_center);openCenter();updateQueue();}
});
function start(){
 var studentPages=['dashboard.html','courses.html','videos.html','practice.html','online-exams.html','results.html','files.html','booking.html','physics-surprise.html'];
 if(studentPages.indexOf(PAGE)===-1)return;
 injectStyle();
 load();
 document.addEventListener('visibilitychange',function(){if(document.hidden){clearTimeout(timer)}else{load();showCurrent()}});
 setInterval(load,60000);
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});else start();
})();