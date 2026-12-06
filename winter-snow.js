/* Seasonal winter snowfall for authenticated student-facing pages only. */
(function(){
 'use strict';
 var page=(location.pathname.split('/').pop()||'index.html').toLowerCase();
 var studentPages=['dashboard.html','courses.html','videos.html','practice.html','online-exams.html','results.html','files.html','booking.html','physics-surprise.html'];
 if(studentPages.indexOf(page)===-1)return;
 if(window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;
 if(document.getElementById('yn-winter-snow'))return;

 var mobile=window.matchMedia&&window.matchMedia('(max-width: 640px)').matches;
 var lowPower=!!(navigator.connection&&navigator.connection.saveData);
 var ratio=Math.min(window.devicePixelRatio||1,1.35);
 var canvas=document.createElement('canvas');
 canvas.id='yn-winter-snow';
 canvas.setAttribute('aria-hidden','true');
 canvas.setAttribute('role','presentation');
 canvas.style.cssText='position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:2;opacity:1;contain:strict;display:block;';
 // Force a genuinely transparent overlay even if a global theme styles canvas elements.
 canvas.style.setProperty('background','transparent','important');
 canvas.style.setProperty('background-color','transparent','important');
 canvas.style.setProperty('mix-blend-mode','screen','important');
 (document.body||document.documentElement).appendChild(canvas);
 var ctx=canvas.getContext('2d',{alpha:true,desynchronized:true});
 if(!ctx){canvas.remove();return;}
 // Explicitly clear the backing store before the first paint; never create an opaque frame.
 ctx.clearRect(0,0,canvas.width,canvas.height);
 ctx.globalCompositeOperation='source-over';

 var width=0,height=0,flakes=[],raf=0,lastFrame=0,elapsed=0,lastBurst=0;
 var burstDuration=4200;
 var steadyCount=lowPower?6:(mobile?10:18);
 var burstCount=lowPower?14:(mobile?25:48);
 var burst=true;
 try{lastBurst=Number(sessionStorage.getItem('yn_winter_burst_at')||0);}catch(e){}
 if(lastBurst&&Date.now()-lastBurst<10*60*1000)burst=false;
 else{try{sessionStorage.setItem('yn_winter_burst_at',String(Date.now()));}catch(e){}}
 var target=burst?burstCount:steadyCount;
 var colors=['#ffffff','#e9f7ff','#d9f1ff','#c9e9ff'];
 function resize(){
  width=Math.max(1,window.innerWidth);height=Math.max(1,window.innerHeight);
  canvas.width=Math.round(width*ratio);canvas.height=Math.round(height*ratio);
  ctx.setTransform(ratio,0,0,ratio,0,0);
  if(!flakes.length)seed(target);
 }
 function random(min,max){return min+Math.random()*(max-min);}
 function makeFlake(fromTop){
  return {x:random(-20,width+20),y:fromTop?random(-height,0):random(-height,height),
   size:random(4.5,13.5),speed:random(0.22,0.72),drift:random(-0.24,0.24),
   phase:random(0,Math.PI*2),sway:random(0.12,0.55),rotation:random(0,Math.PI*2),
   spin:random(-0.0025,0.0025),alpha:random(0.28,0.76),color:colors[Math.floor(Math.random()*colors.length)],
   glow:random(0,4),depth:random(0.65,1.25)};
 }
 function seed(n){flakes=[];for(var i=0;i<n;i++)flakes.push(makeFlake(true));}
 function drawCrystal(f){
  var s=f.size,arm=s*0.48;
  ctx.save();ctx.translate(f.x,f.y);ctx.rotate(f.rotation);
  ctx.globalAlpha=f.alpha*f.depth;
  ctx.strokeStyle=f.color;ctx.lineWidth=Math.max(.65,s*.075);ctx.lineCap='round';ctx.lineJoin='round';
  ctx.shadowColor='#b9e7ff';ctx.shadowBlur=f.glow;
  // Five elegant crystalline arms with tiny split branches.
  for(var k=0;k<5;k++){
   ctx.save();ctx.rotate(k*Math.PI*2/5);
   ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(0,-arm);
   ctx.moveTo(0,-arm*.48);ctx.lineTo(-arm*.19,-arm*.67);
   ctx.moveTo(0,-arm*.48);ctx.lineTo(arm*.19,-arm*.67);
   ctx.moveTo(0,-arm*.76);ctx.lineTo(-arm*.13,-arm*.9);
   ctx.moveTo(0,-arm*.76);ctx.lineTo(arm*.13,-arm*.9);
   ctx.stroke();ctx.restore();
  }
  ctx.beginPath();ctx.arc(0,0,s*.105,0,Math.PI*2);ctx.fillStyle='#fff';ctx.fill();
  ctx.restore();
 }
 function frame(now){
  if(document.hidden){raf=0;return;}
  if(now-lastFrame<32){raf=requestAnimationFrame(frame);return;}
  var dt=Math.min(48,now-(lastFrame||now));lastFrame=now;elapsed+=dt;
  if(burst&&elapsed>burstDuration){
   burst=false;target=steadyCount;
   while(flakes.length>target)flakes.splice(Math.floor(Math.random()*flakes.length),1);
  }
  ctx.clearRect(0,0,width,height);
  ctx.globalCompositeOperation='source-over';
  var fade=burst?1:Math.min(1,Math.max(.72,1-(elapsed-burstDuration)/850));
  canvas.style.opacity=String(fade);
  for(var i=0;i<flakes.length;i++){
   var f=flakes[i],t=now*.001;
   f.phase+=dt*.00045;f.rotation+=f.spin*dt;
   f.x+=(f.drift+Math.sin(f.phase+t*.42)*f.sway)*dt*.035;
   f.y+=f.speed*dt*.052;
   if(f.y>height+24){flakes[i]=makeFlake(true);flakes[i].y=-12;}
   if(f.x<-28)f.x=width+20;if(f.x>width+28)f.x=-20;
   drawCrystal(f);
  }
  raf=requestAnimationFrame(frame);
 }
 function start(){resize();if(!raf)raf=requestAnimationFrame(frame);}
 function stop(){if(raf)cancelAnimationFrame(raf);raf=0;lastFrame=0;}
 window.addEventListener('resize',resize,{passive:true});
 document.addEventListener('visibilitychange',function(){if(document.hidden)stop();else start();});
 start();
})();
