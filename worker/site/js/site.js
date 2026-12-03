/* Vermora — shared page behaviour */
(function(){
// split headings into lines (by <br>)
document.querySelectorAll('.split').forEach(h=>{const parts=h.innerHTML.split(/<br\s*\/?>/i);h.innerHTML=parts.map(p=>`<span class="ln"><span>${p.trim()}</span></span>`).join('')});
const io=new IntersectionObserver(es=>es.forEach(e=>{if(e.isIntersecting){e.target.classList.add('in');io.unobserve(e.target)}}),{threshold:.15,rootMargin:'0px 0px -40px 0px'});
document.querySelectorAll('.rv,.split').forEach(el=>io.observe(el));

// floating pill nav
const pill=document.querySelector('.pill');
if(pill){const hero=document.querySelector('.hero');const on=()=>pill.classList.toggle('on',scrollY>(hero?hero.offsetHeight*.55:200));addEventListener('scroll',on,{passive:true});on()}

// faq
document.querySelectorAll('.qa button').forEach(b=>b.addEventListener('click',()=>{const q=b.parentElement;const open=!q.classList.contains('open');q.classList.toggle('open',open);b.setAttribute('aria-expanded',open)}));

// pricing toggle
const tg=document.querySelector('.toggle');
if(tg){const set=y=>{tg.querySelectorAll('button').forEach(b=>b.classList.toggle('on',(b.dataset.y==='1')===y));document.querySelectorAll('[data-m]').forEach(el=>{el.style.opacity=0;setTimeout(()=>{el.textContent=y?el.dataset.y:el.dataset.m;el.style.opacity=1},160)})};tg.querySelectorAll('button').forEach(b=>b.addEventListener('click',()=>set(b.dataset.y==='1')))}

// copy contract address
document.querySelectorAll('[data-copy]').forEach(b=>b.addEventListener('click',async()=>{const v=b.dataset.copy;try{await navigator.clipboard.writeText(v);b.textContent='COPIED'}catch(e){b.textContent='SELECT'}setTimeout(()=>b.textContent='COPY',1400)}));

// server config (window.VM is injected by the worker)
const VM=window.VM||{};
document.querySelectorAll('[data-ca]').forEach(el=>{if(VM.ca){el.textContent=VM.ca.slice(0,6)+'…'+VM.ca.slice(-4);el.title=VM.ca}});
document.querySelectorAll('[data-ca-full]').forEach(el=>{if(VM.ca)el.textContent=VM.ca});
document.querySelectorAll('[data-copy]').forEach(b=>{if(VM.ca)b.dataset.copy=VM.ca;else if(!b.dataset.copy)b.style.display='none'});
document.querySelectorAll('[data-soc]').forEach(a=>{const u=VM[a.dataset.soc];if(u){a.href=u;a.hidden=false;a.target='_blank';a.rel='noopener'}else a.hidden=true});
if(!VM.downloadWin)document.querySelectorAll('[data-win]').forEach(a=>{a.href='/docs#desktop';const sp=a.querySelector('span');(sp||a).textContent='Windows app (coming soon)'});
if(VM.version)fetch('/api/me',{credentials:'same-origin'}).then(r=>r.ok?r.json():null).then(u=>{if(!u)return;document.querySelectorAll('[data-auth]').forEach(a=>{a.href='/dashboard';a.textContent='Dashboard'})}).catch(()=>{});

// cookie notice
const ck=document.querySelector('.cookie');
if(ck){let seen=null;try{seen=localStorage.getItem('vm-cookie')}catch(e){}if(!seen)setTimeout(()=>ck.classList.add('on'),900);ck.querySelectorAll('[data-ck]').forEach(b=>b.addEventListener('click',()=>{try{localStorage.setItem('vm-cookie',b.dataset.ck)}catch(e){}ck.classList.remove('on')}))}

// parallax for art backgrounds
const px=[...document.querySelectorAll('[data-parallax]')];
if(px.length&&!matchMedia('(prefers-reduced-motion: reduce)').matches){const f=()=>{px.forEach(el=>{const r=el.parentElement.getBoundingClientRect();const k=+el.dataset.parallax||.15;el.style.transform=`translate3d(0,${(-r.top*k).toFixed(1)}px,0) scale(1.15)`});requestAnimationFrame(f)};requestAnimationFrame(f)}
})();
;(function(){const b=document.querySelector('.bar');if(!b)return;const f=()=>b.classList.toggle('scrolled',scrollY>12);addEventListener('scroll',f,{passive:true});f()})();
