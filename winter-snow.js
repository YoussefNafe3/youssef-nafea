/* Transparent DOM-based winter snowfall. No canvas/GPU surface is used. */
(function(){
 'use strict';
 var page=(location.pathname.split('/').pop()||'index.html').toLowerCase();
 var studentPages=['dashboard.html','courses.html','videos.html','practice.html','online-exams.html','results.html','files.html','booking.html','physics-surprise.html'];
 if(studentPages.indexOf(page)===-1)return;
 if(window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;
 if(document.getElementById('yn-winter-snow'))return;
 var mobile=window.matchMedia&&window.matchMedia('(max-width: 640px)').matches;
 var lowPower=!!(navigator.connection&&navigator.connection.saveData);
 var root=document.createElement('div');
 root.id='yn-winter-snow';
 root.setAttribute('aria-hidden','true');
 root.style.cssText='position:fixed;inset:0;z-index:2;pointer-events:none;overflow:hidden;background:transparent!important;contain:layout style;isolation:isolate;';
 var style=document.createElement('style');
 style.textContent=
  '#yn-winter-snow .yn-snowflake{position:absolute;top:-12vh;left:var(--x);color:var(--c);font-family:Arial,sans-serif;font-size:var(--s);line-height:1;opacity:0;will-change:transform;animation:ynSnowFall var(--d) linear var(--delay) infinite;filter:drop-shadow(0 0 3px rgba(185,231,255,.5));}' +
  '#yn-winter-snow.yn-snow-burst .yn-snowflake{opacity:var(--o);}' +
  '#yn-winter-snow.yn-snow-steady .yn-snowflake{opacity:calc(var(--o) * .68);}' +
  '@keyframes ynSnowFall{0%{transform:translate3d(0,-8vh,0) rotate(0deg)}50%{transform:translate3d(var(--drift),52vh,0) rotate(180deg)}100%{transform:translate3d(calc(var(--drift) * -.45),112vh,0) rotate(360deg)}}' +
  '@media(prefers-reduced-motion:reduce){#yn-winter-snow{display:none!important}}';
 (document.head||document.documentElement).appendChild(style);
 (document.body||document.documentElement).appendChild(root);
 var count=lowPower?9:(mobile?15:27),burstCount=lowPower?15:(mobile?23:42);
 var colors=['#ffffff','#e9f7ff','#d9f1ff','#c9e9ff'];
 var burst=true,last=0;
 try{last=Number(sessionStorage.getItem('yn_winter_burst_at')||0);}catch(e){}
 if(last&&Date.now()-last<10*60*1000)burst=false;
 else{try{sessionStorage.setItem('yn_winter_burst_at',String(Date.now()));}catch(e){}}
 var total=burst?burstCount:count;
 for(var i=0;i<total;i++){
  var flake=document.createElement('span');
  flake.className='yn-snowflake';
  flake.textContent='❄';
  flake.style.setProperty('--x',(Math.random()*100).toFixed(2)+'%');
  flake.style.setProperty('--s',(mobile?8:9)+Math.random()*(mobile?8:13)+'px');
  flake.style.setProperty('--d',(8+Math.random()*12)+'s');
  flake.style.setProperty('--delay',(-Math.random()*(burst?4:16))+'s');
  flake.style.setProperty('--drift',(Math.random()*100-50).toFixed(0)+'px');
  flake.style.setProperty('--o',(0.28+Math.random()*.55).toFixed(2));
  flake.style.setProperty('--c',colors[Math.floor(Math.random()*colors.length)]);
  root.appendChild(flake);
 }
 root.classList.add(burst?'yn-snow-burst':'yn-snow-steady');
 if(burst){
  window.setTimeout(function(){
   root.classList.remove('yn-snow-burst');
   root.classList.add('yn-snow-steady');
   while(root.children.length>count+1)root.lastElementChild.remove();
  },4200);
 }
 document.addEventListener('visibilitychange',function(){
  root.style.visibility=document.hidden?'hidden':'visible';
 });
})();
