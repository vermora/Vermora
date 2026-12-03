/* Vermora dashboard */
(async function(){
const $=id=>document.getElementById(id);const {api,usd,short}=VW;
const esc=s=>String(s==null?'':s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const ago=t=>{const s=(Date.now()-t)/1000;return s<60?'just now':s<3600?Math.floor(s/60)+'m ago':s<86400?Math.floor(s/3600)+'h ago':Math.floor(s/86400)+'d ago'};
let user=await VW.me().catch(()=>null);
if(!user){location.href='/login?next=/dashboard';return}
const setBal=u=>{if(!u)return;if(VM.credit){$('bal').textContent=usd(u.credit);$('bal2').textContent=usd(u.credit)}else{const f=u.free||{used:0,limit:VM.freeDaily};const left=Math.max(0,f.limit-f.used);$('ballab').textContent=f.holder?'Free today · Holder':'Free today';$('bal').textContent=left+' / '+f.limit;$('bal2').textContent=left+' / '+f.limit}};
if(!VM.credit){$('ctitle').textContent='Free requests left today';$('tcard').hidden=true;$('fcard').hidden=false;$('ccard').classList.replace('span5','span5')}
$('who').textContent=short(user.address);setBal(user);
$('base').textContent=location.origin+'/v1';$('tre').textContent=VM.treasury||'not set';
if(!VM.downloadWin){$('dl').textContent='Windows build coming soon';$('dl').removeAttribute('href');$('dl').classList.add('ghost')}
$('out').onclick=async()=>{await VW.logout();location.href='/'};
if(VM.credit)api('/api/eth-price').then(d=>{$('px').textContent='1 ETH ≈ $'+d.usd.toFixed(0);window._px=d.usd;upd()}).catch(()=>{});
const upd=()=>{const a=+$('amt').value||0;if(window._px)$('tnote').textContent=a?'≈ '+usd(a*window._px)+' of credit':'';$('tnote').className='note'};
$('amt').oninput=upd;document.querySelectorAll('[data-a]').forEach(b=>b.onclick=()=>{$('amt').value=b.dataset.a;upd()});
async function credit(tx){const n=$('tnote');n.className='note';n.textContent='Confirming on Robinhood Chain…';const r=await VW.creditTx(tx);setBal({credit:r.credit});n.className='note ok';n.textContent='Added '+usd(r.usd)+' ('+r.eth+' ETH). Thank you!';loadAct()}
$('pay').onclick=async()=>{const b=$('pay'),n=$('tnote');const a=+$('amt').value;if(!(a>0)){n.className='note bad';n.textContent='Enter an amount';return}
  if(a<(VM.minTopupEth||0)){n.className='note bad';n.textContent='Minimum is '+VM.minTopupEth+' ETH';return}
  b.disabled=true;try{n.className='note';n.textContent='Confirm the transfer in your wallet…';const tx=await VW.sendTopup(a);await credit(tx)}catch(e){n.className='note bad';n.textContent=e.message||'Cancelled'}b.disabled=false};
$('claim').onclick=async()=>{const t=$('txh').value.trim();if(!t)return;$('claim').disabled=true;try{await credit(t);$('txh').value=''}catch(e){$('tnote').className='note bad';$('tnote').textContent=e.message}$('claim').disabled=false};

async function loadProjects(){const {projects}=await api('/api/projects');const el=$('projects');
  if(!projects.length){el.innerHTML='<p class="empty">No projects yet. Ask the agent in the app to build something.</p>';return}
  el.innerHTML=projects.map(p=>`<div class="it"><span class="pillg ${p.live?'on':''}">${p.live?'online':'offline'}</span><span class="grow"><b>${esc(p.name)}</b> · <a href="/s/${p.id}/" target="_blank" rel="noopener">/s/${p.id}/</a> <span class="muted">· ${p.files} files · ${ago(p.updated)}</span></span><button data-live="${p.id}" data-v="${p.live?0:1}">${p.live?'Take down':'Bring up'}</button><button data-del="${p.id}">Delete</button></div>`).join('');
  el.querySelectorAll('[data-live]').forEach(b=>b.onclick=async()=>{await api('/api/projects/'+b.dataset.live+'/live',{method:'POST',body:JSON.stringify({live:b.dataset.v==='1'})});loadProjects()});
  el.querySelectorAll('[data-del]').forEach(b=>b.onclick=async()=>{if(b.dataset.sure!=='1'){b.dataset.sure='1';b.textContent='Sure?';return}await api('/api/projects/'+b.dataset.del,{method:'DELETE'});loadProjects()})}
async function loadKeys(){const {keys}=await api('/api/keys');const el=$('keys');
  el.innerHTML=keys.length?keys.map(k=>`<div class="it"><span class="grow"><b>${esc(k.name)}</b> <span class="mono muted">${esc(k.prefix)}…</span> <span class="muted">· ${k.last_used?'used '+ago(k.last_used):'never used'}</span></span><button data-k="${k.hash}">Revoke</button></div>`).join(''):'<p class="empty">No keys yet.</p>';
  el.querySelectorAll('[data-k]').forEach(b=>b.onclick=async()=>{if(b.dataset.sure!=='1'){b.dataset.sure='1';b.textContent='Sure?';return}await api('/api/keys',{method:'DELETE',body:JSON.stringify({hash:b.dataset.k})});loadKeys()})}
$('mk').onclick=async()=>{const {key}=await api('/api/keys',{method:'POST',body:JSON.stringify({name:$('kname').value||'Desktop'})});const nk=$('newkey');nk.style.display='block';nk.innerHTML='Copy this key now; it will not be shown again:<br><b>'+esc(key)+'</b> <button class="cbtn ghost" style="margin-top:8px;color:var(--soft)" id="ck">Copy</button>';$('ck').onclick=async()=>{try{await navigator.clipboard.writeText(key);$('ck').textContent='Copied'}catch(e){}};$('kname').value='';loadKeys()};
async function loadAct(){const d=await api('/api/activity');$('spent').textContent=VM.credit?'Last 30 days: '+usd(d.month.spent)+' across '+d.month.n+' requests':'Resets every day at 00:00 UTC · '+d.month.n+' requests in the last 30 days';
  const rows=[...d.topups.map(t=>({t:t.created,h:`<span class="pillg on">top-up</span><span class="grow">+${usd(t.usd)} · ${t.eth} ETH · <a href="${VM.explorer}/tx/${t.tx}" target="_blank" rel="noopener">${short(t.tx)}</a></span>`})),...d.usage.map(u=>({t:u.created,h:`<span class="pillg">${esc(u.source)}</span><span class="grow">${esc(u.model)} <span class="muted">· ${u.tin+u.tout} tokens</span></span><span class="mono">${u.charged?'−'+usd(u.charged):'free'}</span>`}))].sort((a,b)=>b.t-a.t).slice(0,40);
  $('act').innerHTML=rows.length?rows.map(r=>`<div class="it">${r.h}<span class="muted" style="min-width:56px;text-align:right">${ago(r.t)}</span></div>`).join(''):'<p class="empty">Nothing yet.</p>';
  const me=await VW.me();if(me)setBal(me)}
loadProjects();loadKeys();loadAct();
})();
