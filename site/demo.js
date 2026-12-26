// 演示只维护本页的样例。所有按钮都在本地工作，不调用浏览器扩展接口。
(() => {
  const demo = document.getElementById('demo');
  const en = document.documentElement.lang === 'en';
  const word = (zh, english) => en ? english : zh;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const narrow = matchMedia('(max-width: 545px)');
  const labels = [
    word('京都旅行','Kyoto trip'), word('扩展开发','Development'),
    word('产品设计','Design'), word('周末读物','Weekend reads')
  ];
  const rows = [
    [
      ['map', 'google.com', '京都站周边地图', 'Kyoto Station'],
      ['sun', 'japan.travel', '京都赏樱路线', 'Cherry blossom walk'],
      ['house', 'airbnb.com', '鸭川旁的町屋', 'Riverside townhouse'],
      ['list', 'docs.google.com', '行程与预算', 'Trip budget'],
      ['train', 'jr-odekake.net', '京都到大阪', 'Kyoto to Osaka'],
    ], [
      ['code', 'github.com', 'Cearl Tab Out', 'Cearl Tab Out'],
      ['page', 'developer.chrome.com', '扩展开发指南', 'Extension guide'],
    ], [
      ['pen', 'figma.com', '移动端原型', 'Mobile prototype'],
      ['ball', 'dribbble.com', '交互动效参考', 'Motion ideas'],
      ['note', 'notion.so', '周四设计评审', 'Design review'],
    ], [
      ['book', 'sspai.com', '胶片摄影入门', 'Film photography'],
      ['leaf', 'read.cearl.cc', '城市的胜利', 'Triumph of the City'],
    ],
  ];
  const glyphs = {
    map: ['#208365','M15 10c0 4-5 8-5 8s-5-4-5-8a5 5 0 1 1 10 0M11 10a1 1 0 1 1-2 0 1 1 0 1 1 2 0'],
    sun: ['#db4947','M14 9a4 4 0 1 1-8 0 4 4 0 0 1 8 0M4 15h12'],
    house: ['#df5872','M4 10l6-6 6 6v6H4Z M9 16v-5h2v5'],
    list: ['#22976d','M5 5h10v10H5zM5 9h10m-6 0v6'],
    train: ['#3474bf','M5 12V6q0-2 2-2h6q2 0 2 2v6q0 1-1 1H6q-1 0-1-1ZM5 9h10M8 13l-3 3m7-3 3 3'],
    code: ['#26292d','M7 6l-4 4 4 4m6-8 4 4-4 4m-4 1 2-10'],
    page: ['#4374c1','M5 4h10v12H5zM8 8h4m-4 4h3'],
    pen: ['#8553c4','M5 12l8-8 3 3-8 8-4 1zM11 6l3 3'],
    ball: ['#c45382','M16 10a6 6 0 1 1-12 0 6 6 0 0 1 12 0M7 5q5 6 5 11M4 9q7 0 10-3M6 14q3-5 10-3'],
    note: ['#292b2f','M6 15V5l8 10V5'],
    book: ['#c13f30','M5 5h4l1 1 1-1h4v10h-4l-1 1-1-1H5ZM10 6v9'],
    leaf: ['#408875','M5 15q-2-9 10-10 0 12-10 10ZM5 15l6-6'],
  };
  const total = demo.querySelector('#total');
  const reopen = demo.querySelector('#reopen');
  const status = demo.querySelector('#status');
  const initial = status.textContent;
  const columns = demo.querySelector('.columns');
  const make = (parent, tag, cls, text) => {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text) el.textContent = text;
    parent.append(el);
    return el;
  };
  function mark(parent, name) {
    const [color, d] = glyphs[name];
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('class','app-icon');
    svg.setAttribute('viewBox','0 0 20 20');
    svg.setAttribute('aria-hidden','true');
    svg.style.background = color;
    svg.style.borderRadius = '5px';
    const path = document.createElementNS(ns, 'path');
    for (const [key,value] of Object.entries({d, fill:'none', stroke:'white', 'stroke-width':'1.5', 'stroke-linejoin':'round', 'stroke-linecap':'round'})) path.setAttribute(key,value);
    svg.append(path);
    parent.append(svg);
  }
  const lanes = [make(columns,'div','column'), make(columns,'div','column')];
  const panels = rows.map((tabs, i) => {
    const card = make(lanes[i >> 1], 'section', 'panel');
    card.style.setProperty('--dot',['#ef8835','#4685d7','#9460d1','#429376'][i]);
    const heading = make(card,'h2','',labels[i]);
    const close = make(heading,'button');
    const items = tabs.map(([key,host,zh,english]) => {
      const row = make(card,'div','entry');
      const name = word(zh,english);
      mark(row,key);
      make(make(row,'div','name',name),'small','',host);
      const button = make(row,'button');
      button.setAttribute('aria-label',word('关闭','Close ') + name);
      return {row,button};
    });
    const stamp = make(card, 'div', '', '✓ ' + labels[i] + word('已关闭',' closed'));
    return {card, heading, close, items, stamp, title:labels[i]};
  });
  const hint = panels[0].items[0].button;
  make(hint, 'i').setAttribute('aria-hidden','true');
  const cleared = make(columns,'div','cleared',word('✓ 已清空模拟标签页','✓ All sample tabs closed'));
  const live = panel => panel.items.filter(item => !item.row.hidden);
  const visible = () => panels.slice(0, narrow.matches ? 2 : 4);
  let closed = 0, deadline = 0, timer, held = false, pressed = false, completed = false;
  const playing = new Set();
  function slide(el, y) {
    if (reduced.matches || Math.abs(y)<1) return;
    const anim = el.animate([{transform:'translateY('+y+'px)'},{transform:'none'}],
      {duration:200,easing:'cubic-bezier(.2,.75,.2,1)'});
    playing.add(anim);
    anim.onfinish = anim.oncancel = () => playing.delete(anim);
  }
  function burst(button, many) {
    if (reduced.matches) return;
    const box = button.getBoundingClientRect(), outer = demo.getBoundingClientRect();
    for (let i=0; i<(many?21:10); i++) {
      const bit = make(demo,'i','piece');
      bit.setAttribute('aria-hidden','true');
      const angle = i * 2.4, v = (many?52:30) + Math.random()*20;
      Object.assign(bit.style, {left:(box.left-outer.left+box.width/2)+'px',top:(box.top-outer.top+box.height/2)+'px',
        background:['#ed652c','#298d71','#f3b536','#906ac9'][i%4]});
      const frames = Array.from({length:9},(_,k)=>{
        const t = k/8, x = v*Math.cos(angle)*t, y = (v*Math.sin(angle)-40)*t+50*t*t;
        return {transform:'translate('+x+'px,'+y+'px) rotate('+(i*11+200*t)+'deg)',opacity:Math.min(1,2*(1-t))};
      });
      const anim = bit.animate(frames,{duration:many?555:375,easing:'ease-out'});
      anim.onfinish = anim.oncancel = () => bit.remove();
    }
  }
  function update() {
    for(const panel of panels) {
      const n = live(panel).length;
      panel.close.textContent = word('关闭 '+n+' 个','Close '+n);
      panel.close.setAttribute('aria-label',panel.title+' · '+panel.close.textContent);
      panel.heading.hidden = !n;
      panel.stamp.hidden = !!n;
      panel.card.classList.toggle('done', !n);
    }
    total.textContent = String(visible().reduce((n,p)=>n+live(p).length,0));
    reopen.disabled = !closed;
  }
  function schedule(delay = 0) {
    if (!held) return;
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (pressed || (matchMedia('(hover: hover)').matches && columns.querySelector('button:hover'))) return;
      held = false;
      const before = panels.map(p=>p.card.getBoundingClientRect().top);
      for(const p of panels) {
        p.card.style.minHeight = '';
        p.card.hidden = !live(p).length;
      }
      for(const [i,p] of panels.entries()) {
        if(!p.card.hidden) slide(p.card,before[i]-p.card.getBoundingClientRect().top);
      }
      cleared.hidden = Number(total.textContent) > 0;
    },Math.max(delay, deadline-performance.now()));
  }
  function close(panel, target, keyboard) {
    const members = live(panel);
    const index = members.indexOf(target);
    const list = target ? [target] : members;
    if (!list.length || target?.row.hidden) return;
    const card = panel.card;
    card.style.minHeight = card.offsetHeight+'px';
    hint.classList.remove('hint');
    burst(target?.button || panel.close,!target);
    for(const item of list) item.row.hidden = true;
    if (!closed) window.cearlMetrics?.track('demo_start');
    closed += list.length;
    if (!completed && !live(panel).length) {
      completed = true;
      window.cearlMetrics?.track('demo_complete');
    }
    update();
    if (target) for(const item of members.slice(index+1)) {
      for(const el of item.row.querySelectorAll('.app-icon,.name')) slide(el,item.row.offsetHeight);
    }
    if(keyboard){
      const next = live(panel)[index] || live(panel).at(-1);
      (next?.button || reopen).focus({preventScroll:true});
    }
    status.textContent = word('已关闭 '+closed+' 个模拟标签页','Closed '+closed+' sample tab'+(closed===1?'':'s'));
    held = true;
    deadline = performance.now()+650;
    schedule();
  }
  function restore(undo) {
    if (undo && closed) window.cearlMetrics?.track('demo_reopen');
    clearTimeout(timer);
    held = false;
    cleared.hidden = true;
    for (const anim of playing) anim.cancel();
    for(const p of panels) {
      p.card.hidden = false;
      p.card.style.minHeight = '';
      for (const item of p.items) item.row.hidden = false;
    }
    hint.classList.toggle('hint',!undo);
    status.textContent = undo ? word('已重新打开 '+closed+' 个模拟标签页','Reopened '+closed+' sample tab'+(closed===1?'':'s')) : initial;
    closed = 0;
    completed = false;
    update();
  }
  for(const p of panels){
    p.close.addEventListener('click',e=>close(p,null,!e.detail));
    for(const item of p.items) {
      item.button.addEventListener('click',e=>close(p,item,!e.detail));
      item.row.addEventListener('mousedown',e=>{if(e.button===1)e.preventDefault()});
      item.row.addEventListener('auxclick',e=>{if(e.button===1)close(p,item,false)});
    }
  }
  hint.addEventListener('pointerenter',()=>hint.classList.remove('hint'));
  demo.addEventListener('pointerdown',()=>{
    pressed = true;
    for(const anim of playing){const time = anim.currentTime; anim.pause(); anim.currentTime=time;}
  });
  function release(){
    if (!pressed) return;
    pressed = false;
    for(const anim of playing) anim.play();
    schedule(170);
  }
  window.addEventListener('pointerup',release);
  window.addEventListener('pointercancel',release);
  window.addEventListener('blur',release);
  demo.addEventListener('pointermove',()=>schedule(170));
  demo.addEventListener('pointerleave',()=>schedule(170));
  narrow.addEventListener('change',()=>restore(false));
  reopen.addEventListener('click',e=>{restore(true);if(!e.detail)hint.focus({preventScroll:true})});
  demo.querySelector('#again').addEventListener('click',()=>restore(false));
  restore(false);
  demo.hidden = false;
})();
