/* Elegant stars + fireflies ambient layer. Transparent DOM/CSS only; no canvas or layout changes. */
(function () {
  'use strict';

  var page = (location.pathname.split('/').pop() || 'index.html').toLowerCase();
  var studentPages = ['dashboard.html', 'courses.html', 'videos.html', 'practice.html',
    'online-exams.html', 'results.html', 'files.html', 'booking.html', 'physics-surprise.html'];

  if (studentPages.indexOf(page) === -1) return;
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  if (document.getElementById('yn-stars-fireflies')) return;

  var mobile = window.matchMedia && window.matchMedia('(max-width: 640px)').matches;
  var saveData = !!(navigator.connection && navigator.connection.saveData);
  var starCount = saveData ? 7 : (mobile ? 10 : 17);
  var fireflyCount = saveData ? 3 : (mobile ? 4 : 7);

  var root = document.createElement('div');
  root.id = 'yn-stars-fireflies';
  root.setAttribute('aria-hidden', 'true');
  root.style.cssText = [
    'position:fixed', 'inset:0', 'z-index:2', 'pointer-events:none',
    'overflow:hidden', 'background:transparent!important',
    'contain:layout style paint', 'isolation:isolate',
    '--yn-ambient-brightness:.78'
  ].join(';');

  var style = document.createElement('style');
  style.textContent = `
    #yn-stars-fireflies .yn-ambient-star,
    #yn-stars-fireflies .yn-firefly {
      position:absolute; display:block; pointer-events:none;
      will-change:transform,opacity;
    }
    #yn-stars-fireflies .yn-ambient-star {
      left:var(--x); top:var(--y); width:var(--size); height:var(--size);
      border-radius:50%; background:var(--star-color);
      opacity:0; box-shadow:0 0 4px 1px var(--star-glow);
      animation:ynStarTwinkle var(--duration) ease-in-out var(--delay) infinite;
    }
    #yn-stars-fireflies .yn-ambient-star:after {
      content:""; position:absolute; left:50%; top:50%;
      width:2px; height:2px; border-radius:50%;
      transform:translate(-50%,-50%);
      background:rgba(255,255,255,.95);
      box-shadow:0 0 7px 2px var(--star-glow);
    }
    #yn-stars-fireflies .yn-firefly {
      left:var(--x); top:var(--y); width:var(--size); height:var(--size);
      border-radius:50%;
      background:radial-gradient(circle,rgba(255,250,205,.98) 0%,rgba(255,222,132,.72) 28%,rgba(255,203,105,.14) 68%,transparent 100%);
      filter:drop-shadow(0 0 5px rgba(255,220,135,.48));
      opacity:0;
      animation:ynFireflyFloat var(--duration) ease-in-out var(--delay) infinite alternate;
    }
    @keyframes ynStarTwinkle {
      0%,100% { opacity:0; transform:scale(.55); }
      38% { opacity:calc(var(--strength) * var(--yn-ambient-brightness)); transform:scale(1); }
      58% { opacity:calc(var(--strength) * .62 * var(--yn-ambient-brightness)); transform:scale(.82); }
    }
    @keyframes ynFireflyFloat {
      0% { opacity:0; transform:translate3d(0,0,0) scale(.72); }
      22% { opacity:calc(var(--strength) * var(--yn-ambient-brightness)); }
      52% { opacity:calc(var(--strength) * .82 * var(--yn-ambient-brightness)); transform:translate3d(var(--dx),var(--dy),0) scale(1.08); }
      78% { opacity:calc(var(--strength) * var(--yn-ambient-brightness)); }
      100% { opacity:0; transform:translate3d(calc(var(--dx) * -.35),calc(var(--dy) * .45),0) scale(.78); }
    }
    @media (prefers-reduced-motion:reduce) { #yn-stars-fireflies { display:none!important; } }
  `;
  (document.head || document.documentElement).appendChild(style);
  (document.body || document.documentElement).appendChild(root);

  var starColors = [
    ['#ffffff', 'rgba(185,224,255,.65)'],
    ['#dff4ff', 'rgba(142,211,255,.58)'],
    ['#ffe9bd', 'rgba(255,218,151,.52)']
  ];

  for (var i = 0; i < starCount; i++) {
    var star = document.createElement('i');
    star.className = 'yn-ambient-star';
    var palette = starColors[Math.floor(Math.random() * starColors.length)];
    star.style.setProperty('--x', (3 + Math.random() * 94).toFixed(2) + '%');
    star.style.setProperty('--y', (4 + Math.random() * 91).toFixed(2) + '%');
    star.style.setProperty('--size', (1.5 + Math.random() * 2.1).toFixed(1) + 'px');
    star.style.setProperty('--duration', (3.8 + Math.random() * 5.8).toFixed(1) + 's');
    star.style.setProperty('--delay', (-Math.random() * 8).toFixed(2) + 's');
    star.style.setProperty('--strength', (0.28 + Math.random() * 0.36).toFixed(2));
    star.style.setProperty('--star-color', palette[0]);
    star.style.setProperty('--star-glow', palette[1]);
    root.appendChild(star);
  }

  for (var j = 0; j < fireflyCount; j++) {
    var light = document.createElement('i');
    light.className = 'yn-firefly';
    light.style.setProperty('--x', (5 + Math.random() * 90).toFixed(2) + '%');
    light.style.setProperty('--y', (12 + Math.random() * 76).toFixed(2) + '%');
    light.style.setProperty('--size', (8 + Math.random() * 6).toFixed(1) + 'px');
    light.style.setProperty('--duration', (9 + Math.random() * 9).toFixed(1) + 's');
    light.style.setProperty('--delay', (-Math.random() * 12).toFixed(2) + 's');
    light.style.setProperty('--dx', (Math.random() * 68 - 34).toFixed(0) + 'px');
    light.style.setProperty('--dy', (Math.random() * 54 - 27).toFixed(0) + 'px');
    light.style.setProperty('--strength', (0.34 + Math.random() * 0.28).toFixed(2));
    root.appendChild(light);
  }

  document.addEventListener('visibilitychange', function () {
    root.style.visibility = document.hidden ? 'hidden' : 'visible';
  });
})();
