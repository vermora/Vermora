/* Vermora web app — the agent loop runs here; models are called through the metered /v1 proxy. */
(async function(){
const $=id=>document.getElementById(id);const {api,usd,short}=VW;
const esc=s=>String(s==null?'':s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const rid=()=>{const a='abcdefghijkmnpqrstuvwxyz23456789';let s='';const b=crypto.getRandomValues(new Uint8Array(12));for(const x of b)s+=a[x%a.length];return s};
const LS={get:k=>{try{return localStorage.getItem(k)}catch(e){return null}},set:(k,v)=>{try{localStorage.setItem(k,v)}catch(e){}}};

const user=await VW.me().catch(()=>null);
if(!user){location.href='/login?next=/app';return}
$('who').textContent=short(user.address);
const setBal=u=>{if(!u)return;if(VM.credit){$('ballab').textContent='Credit';$('bal').textContent=usd(u.credit)}else{$('ballab').textContent=(u.free&&u.free.holder)?'Free today · Holder':'Free today';$('bal').textContent=u.free?(Math.max(0,u.free.limit-u.free.used)+' / '+u.free.limit):'—'}};setBal(user);
const KEY={get:()=>LS.get('vm-orkey')||'',set:v=>LS.set('vm-orkey',v)};

// ---------- state ----------
let chat=null;            // {id,title,model,project,messages}
let busy=false,abort=null;
const feed=$('feed'),feedwrap=$('feedwrap');

// ---------- models ----------
const sel=$('model');let ALL=[];
const raw=m=>VM.credit&&VM.markup?{i:m.input/VM.markup,o:m.output/VM.markup}:{i:m.input,o:m.output};
function fillModels(){
  const k=KEY.get();let h='';
  h+=`<optgroup label="Vermora Free"><option value="vermora/free"${VM.free?'':' disabled'}>Vermora Free · ${VM.freeDaily} requests a day${VM.free?'':' (not switched on)'}</option></optgroup>`;
  if(k){const own=ALL.filter(m=>m.id!=='openrouter/auto').map(m=>({m,r:raw(m)})).sort((a,b)=>(a.r.i+a.r.o)-(b.r.i+b.r.o));
    h+='<optgroup label="My OpenRouter key">'+`<option value="own:openrouter/free">Free models router · $0</option>`+own.map(({m,r})=>`<option value="own:${esc(m.id)}">${esc(m.name||m.id)} · ${r.i===0&&r.o===0?'FREE':'$'+r.i.toFixed(2)+'/$'+r.o.toFixed(2)+' per 1M'}</option>`).join('')+'</optgroup>'}
  else h+='<optgroup label="My OpenRouter key"><option value="__addkey">＋ Add my OpenRouter key (free models available)…</option></optgroup>';
  if(VM.credit)h+='<optgroup label="Vermora credit">'+ALL.map(m=>`<option value="${esc(m.id)}">${esc(m.name||m.id)}${m.input<0?'':' · $'+m.input.toFixed(2)+'/$'+m.output.toFixed(2)+' per 1M'}</option>`).join('')+'</optgroup>';
  sel.innerHTML=h;
  const pref=LS.get('vm-model')||(VM.free?'vermora/free':(k?'own:openrouter/free':''));
  if([...sel.options].some(o=>o.value===pref&&!o.disabled))sel.value=pref;
}
try{const d=await api('/api/models');ALL=d.models||[]}catch(e){}
fillModels();
let lastSel=sel.value;
sel.onchange=()=>{if(sel.value==='__addkey'){sel.value=lastSel;openKey();return}lastSel=sel.value;LS.set('vm-model',sel.value);if(chat)chat.model=sel.value};
function openKey(){$('orkey').value=KEY.get();$('knote').textContent='';$('keym').classList.add('on')}
$('keybtn').onclick=openKey;$('kclose').onclick=()=>$('keym').classList.remove('on');
$('kdel').onclick=()=>{KEY.set('');fillModels();$('keym').classList.remove('on')};
$('ksave').onclick=async()=>{const v=$('orkey').value.trim();const n=$('knote');if(!/^sk-or-/.test(v)){n.className='note bad';n.textContent='That does not look like an OpenRouter key (sk-or-…).';return}
  n.className='note';n.textContent='Checking…';try{const r=await fetch('https://openrouter.ai/api/v1/key',{headers:{authorization:'Bearer '+v}});if(!r.ok)throw new Error('OpenRouter rejected this key ('+r.status+')');KEY.set(v);fillModels();sel.value='own:openrouter/free';lastSel=sel.value;LS.set('vm-model',sel.value);n.className='note ok';n.textContent='Saved. Using free models via your key.';setTimeout(()=>$('keym').classList.remove('on'),700)}catch(e){n.className='note bad';n.textContent=e.message}};

// ---------- markdown (small and safe) ----------
function md(src){
  const blocks=[];src=String(src||'').replace(/```(\w*)\n([\s\S]*?)```/g,(_,l,c)=>{blocks.push('<pre><code>'+esc(c)+'</code></pre>');return '\u0000'+(blocks.length-1)+'\u0000'});
  let h=esc(src).replace(/`([^`\n]+)`/g,'<code>$1</code>').replace(/\*\*([^*]+)\*\*/g,'<b>$1</b>').replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+|\/[^\s)]*)\)/g,'<a href="$2" target="_blank" rel="noopener">$1</a>').replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g,'$1<a href="$2" target="_blank" rel="noopener">$2</a>');
  h=h.split(/\n{2,}/).map(p=>{if(/^\s*([-*]|\d+\.)\s/.test(p)){const ol=/^\s*\d+\./.test(p);return(ol?'<ol>':'<ul>')+p.split(/\n/).filter(Boolean).map(l=>'<li>'+l.replace(/^\s*([-*]|\d+\.)\s/,'')+'</li>').join('')+(ol?'</ol>':'</ul>')}if(/^#{1,4}\s/.test(p))return '<p><b>'+p.replace(/^#+\s/,'')+'</b></p>';return '<p>'+p.replace(/\n/g,'<br>')+'</p>'}).join('');
  return h.replace(/\u0000(\d+)\u0000/g,(_,i)=>blocks[+i]).replace(/<p>(<pre>[\s\S]*?<\/pre>)<\/p>/g,'$1');
}

// ---------- rendering ----------
const scroll=()=>{feedwrap.scrollTop=feedwrap.scrollHeight};
function add(cls,html){const d=document.createElement('div');d.className=cls;d.innerHTML=html;feed.appendChild(d);scroll();return d}
function welcome(){feed.innerHTML=`<div class="welcome"><h2>Prompt in.<br>Live link out.</h2><p>Describe a website or tool. Vermora writes the files and puts it online at its own link.</p><div class="sugg">${['A launch page for my token with a countdown and a waitlist','A tip calculator that splits a bill between friends','A portfolio for a landscape photographer with a full-screen gallery','Docs for my API: quickstart, auth and endpoints'].map(s=>`<button>${esc(s)}</button>`).join('')}</div></div>`;
  feed.querySelectorAll('.sugg button').forEach(b=>b.onclick=()=>{$('inp').value=b.textContent;send()})}
const TOOLNAME={write_file:'Write',read_file:'Read',list_files:'List',delete_file:'Delete'};
function toolLine(name,args,state,extra){const a=args&&args.path?'<code>'+esc(args.path)+'</code>':'';return add('mt '+state,`<i></i>${TOOLNAME[name]||esc(name)} ${a}<em>${esc(extra||'')}</em>`)}
function renderAll(){feed.innerHTML='';const msgs=chat.messages;if(!msgs.length)return welcome();
  const res={};msgs.forEach(m=>{if(m.role==='tool')res[m.tool_call_id]=m.content});
  for(const m of msgs){
    if(m.role==='user')add('mu',esc(m.content));
    else if(m.role==='assistant'){if(m.content)add('ma',md(m.content));(m.tool_calls||[]).forEach(t=>{let a={};try{a=JSON.parse(t.function.arguments||'{}')}catch(e){}const r=res[t.id]||'';toolLine(t.function.name,a,/^Error/.test(r)?'bad':'',summ(t.function.name,a,r))})}
  }
  if(chat.project)liveCard(false);}
function summ(n,a,r){if(/^Error/.test(r))return 'failed';if(n==='write_file')return (a.content||'').length+' chars';if(n==='list_files')return (r.match(/\n/g)||[]).length+1+' files';return ''}
function liveCard(scrollTo=true){const u=location.origin+'/s/'+chat.project+'/';const old=feed.querySelector('.livecard');if(old)old.remove();const d=add('livecard',`<span class="lv"></span><span>Live at <a href="${u}" target="_blank" rel="noopener">${u}</a></span>`);if(!scrollTo)return d}

// ---------- preview ----------
const grid=$('grid');
function showPreview(on){grid.classList.toggle('nopv',!on);if(innerWidth<1000)grid.classList.toggle('showpv',on);if(on)loadPreview()}
function loadPreview(){if(!chat||!chat.project){$('plink').textContent='No project yet';$('frame').removeAttribute('src');return}const u=location.origin+'/s/'+chat.project+'/';$('plink').textContent=u;$('plink').href=u;$('frame').src=u+'?t='+Date.now();loadFiles()}
async function loadFiles(){if(!chat||!chat.project)return;const {files}=await api('/api/projects/'+chat.project+'/files');const el=$('files');el.innerHTML=files.map(f=>`<a data-p="${esc(f.path)}">${esc(f.path)} <span style="opacity:.5">${f.size} B</span></a>`).join('')||'<p style="padding:12px;opacity:.6">No files.</p>';el.querySelectorAll('a').forEach(a=>a.onclick=async()=>{const r=await api('/api/projects/'+chat.project+'/files?path='+encodeURIComponent(a.dataset.p));el.innerHTML='<a id="bk">← Files</a><pre>'+esc(r.content)+'</pre>';$('bk').onclick=loadFiles})}
$('pvbtn').onclick=()=>showPreview(grid.classList.contains('nopv')||(innerWidth<1000&&!grid.classList.contains('showpv')));
$('pclose').onclick=()=>showPreview(false);$('reload').onclick=loadPreview;
document.querySelectorAll('.prev .tabs button').forEach(b=>b.onclick=()=>{document.querySelectorAll('.prev .tabs button').forEach(x=>x.classList.toggle('on',x===b));const f=b.dataset.t==='fl';$('files').classList.toggle('on',f);$('frame').style.display=f?'none':'block';if(f)loadFiles()});

// ---------- tools ----------
const TOOLS=[
 {type:'function',function:{name:'list_files',description:'List the files in the current web project.',parameters:{type:'object',properties:{}}}},
 {type:'function',function:{name:'read_file',description:'Read a file from the current web project.',parameters:{type:'object',properties:{path:{type:'string'}},required:['path']}}},
 {type:'function',function:{name:'write_file',description:'Create or overwrite a file in the web project. The project is served live, so the change is online immediately. Always write the complete file.',parameters:{type:'object',properties:{path:{type:'string',description:'e.g. index.html, css/style.css, app.js'},content:{type:'string'}},required:['path','content']}}},
 {type:'function',function:{name:'delete_file',description:'Delete a file from the web project.',parameters:{type:'object',properties:{path:{type:'string'}},required:['path']}}},
];
async function ensureProject(){if(chat.project)return chat.project;const r=await api('/api/projects',{method:'POST',body:JSON.stringify({name:chat.title||'Untitled'})});chat.project=r.id;$('proj').textContent='Project /s/'+r.id+'/';return r.id}
async function runTool(name,a){
  try{
    if(name==='list_files'){if(!chat.project)return 'The project is empty.';const {files}=await api('/api/projects/'+chat.project+'/files');return files.map(f=>f.path+' ('+f.size+' bytes)').join('\n')||'The project is empty.'}
    if(name==='read_file'){if(!chat.project)return 'Error: the project is empty.';const r=await api('/api/projects/'+chat.project+'/files?path='+encodeURIComponent(a.path));return r.content}
    if(name==='write_file'){if(!a.path||typeof a.content!=='string')return 'Error: path and content are required.';const pid=await ensureProject();const r=await fetch('/api/projects/'+pid+'/files?path='+encodeURIComponent(a.path),{method:'PUT',body:a.content,credentials:'same-origin'});const d=await r.json();if(!r.ok)return 'Error: '+(d.error||r.status);return 'Saved. Live at '+d.url}
    if(name==='delete_file'){if(!chat.project)return 'Error: the project is empty.';await api('/api/projects/'+chat.project+'/files?path='+encodeURIComponent(a.path),{method:'DELETE'});return 'Deleted '+a.path}
    return 'Error: unknown tool '+name;
  }catch(e){return 'Error: '+e.message}
}
function system(){const u=chat.project?location.origin+'/s/'+chat.project+'/':'(created on the first write)';return `You are Vermora, an AI agent that builds and ships web projects. Today is ${new Date().toDateString()}.
You work inside one web project whose files are served live at ${u} as soon as you write them.
Rules:
- Use the tools to create and edit files. Always make index.html the entry page. Write complete, working files: never leave placeholders or "rest of code here".
- Static sites only: HTML, CSS and JavaScript that run in the browser. No server code, no build step, no npm. You may load libraries from cdnjs.cloudflare.com, cdn.jsdelivr.net or unpkg.com, and fonts from Google Fonts.
- The live page runs in a sandbox: localStorage works only for the current visit and cookies don't persist. Don't depend on them for important data.
- Make it look designed: a clear visual direction, good typography, responsive on phones, accessible contrast.
- Before editing an existing file you haven't seen in this conversation, read it.
- When done, reply briefly: what you built, the live link, and one suggestion. Answer in the user's language.`}
function forModel(){
  // keep context small: older write_file bodies are replaced by a short note
  const msgs=chat.messages;const lastUser=msgs.map(m=>m.role).lastIndexOf('user');
  return [{role:'system',content:system()},...msgs.map((m,i)=>{if(i>=lastUser||m.role!=='assistant'||!m.tool_calls)return m;return {...m,tool_calls:m.tool_calls.map(t=>{if(t.function.name!=='write_file')return t;let a={};try{a=JSON.parse(t.function.arguments)}catch(e){}return {...t,function:{name:'write_file',arguments:JSON.stringify({path:a.path,content:`[${(a.content||'').length} chars written earlier; read the file to see it]`})}}})}})];
}

// ---------- the loop ----------
async function step(){
  abort=new AbortController();
  const own=sel.value.startsWith('own:');
  const url=own?'https://openrouter.ai/api/v1/chat/completions':'/v1/chat/completions';
  const headers=own?{'content-type':'application/json',authorization:'Bearer '+KEY.get(),'HTTP-Referer':location.origin,'X-Title':VM.name||'Vermora'}:{'content-type':'application/json','x-vermora-client':'web'};
  if(!sel.value||sel.value==='__addkey')throw Object.assign(new Error('Pick a model first, or add your own OpenRouter key.'),{status:0});
  const r=await fetch(url,{method:'POST',credentials:own?'omit':'same-origin',signal:abort.signal,headers,body:JSON.stringify({model:own?sel.value.slice(4):sel.value,stream:true,messages:forModel(),tools:TOOLS})});
  if(!r.ok){let d={};try{d=await r.json()}catch(e){}const e=new Error(d.error?.message||d.error||('Request failed ('+r.status+')'));e.status=r.status;throw e}
  const reader=r.body.getReader(),dec=new TextDecoder();let buf='',text='',calls=[],el=null,cost=0;
  for(;;){const {done,value}=await reader.read();if(done)break;buf+=dec.decode(value,{stream:true});let i;
    while((i=buf.indexOf('\n'))>=0){const line=buf.slice(0,i).trim();buf=buf.slice(i+1);if(!line.startsWith('data:'))continue;const p=line.slice(5).trim();if(p==='[DONE]')continue;let d;try{d=JSON.parse(p)}catch(e){continue}
      if(d.error)throw new Error(d.error.message||'Model error');
      if(d.usage&&d.usage.cost)cost+=d.usage.cost;
      const ch=d.choices&&d.choices[0];if(!ch)continue;const dl=ch.delta||{};
      if(dl.content){text+=dl.content;if(!el)el=add('ma','');el.innerHTML=md(text);scroll()}
      (dl.tool_calls||[]).forEach(t=>{const k=t.index||0;calls[k]=calls[k]||{id:t.id||'call_'+rid(),type:'function',function:{name:'',arguments:''}};if(t.id)calls[k].id=t.id;if(t.function?.name)calls[k].function.name+=t.function.name;if(t.function?.arguments)calls[k].function.arguments+=t.function.arguments})}}
  calls=calls.filter(Boolean);
  const msg={role:'assistant',content:text||null};if(calls.length)msg.tool_calls=calls;chat.messages.push(msg);
  return {calls,cost};
}
async function send(){
  if(busy){abort&&abort.abort();return}
  const v=$('inp').value.trim();if(!v)return;$('inp').value='';fit();
  if(!chat)newChat();if(!chat.messages.length){feed.innerHTML='';chat.title=v.slice(0,60)}
  chat.model=sel.value;chat.messages.push({role:'user',content:v});add('mu',esc(v));
  busy=true;$('send').classList.add('stop');$('send').innerHTML='■';let spent=0;let wrote=false;
  try{
    for(let n=0;n<30;n++){
      const think=add('mt run','<i></i>Thinking…');let res;try{res=await step()}finally{think.remove()}
      spent+=res.cost||0;if(!res.calls.length)break;
      for(const c of res.calls){let a={};try{a=JSON.parse(c.function.arguments||'{}')}catch(e){}
        const line=toolLine(c.function.name,a,'run','');const out=await runTool(c.function.name,a);
        line.className='mt '+(/^Error/.test(out)?'bad':'');line.querySelector('em').textContent=summ(c.function.name,a,out);
        chat.messages.push({role:'tool',tool_call_id:c.id,content:out.length>20000?out.slice(0,20000)+'\n[truncated]':out});
        if(c.function.name==='write_file'&&!/^Error/.test(out))wrote=true}
      if(wrote&&!grid.classList.contains('nopv'))loadPreview();
    }
  }catch(e){
    if(e.name==='AbortError')add('merr','Stopped.');
    else if(e.status===402){$('gate').classList.add('on');add('merr',esc(e.message))}
    else if(e.status===429){const d=add('merr',esc(e.message)+(KEY.get()?'':' <button class="cbtn" style="margin-left:8px;padding:6px 10px">Add my key</button>'));const b=d.querySelector('button');if(b)b.onclick=openKey}
    else add('merr',esc(e.message));
  }
  busy=false;$('send').classList.remove('stop');$('send').innerHTML='<svg width="14" height="14" viewBox="0 0 14 14"><path d="M7 12V2M2.5 6.5 7 2l4.5 4.5" stroke="currentColor" stroke-width="1.6" fill="none"/></svg>';
  if(wrote){liveCard();if(innerWidth>=1000)showPreview(true)}
  if(spent)$('cost').textContent='last run ≈ '+usd(spent*(sel.value.startsWith('own:')||!VM.credit?1:(VM.markup||1)));else if(sel.value==='vermora/free'||/:free$|openrouter\/free/.test(sel.value))$('cost').textContent='last run: free';
  save();VW.me().then(setBal);
}
async function save(){if(!chat||!chat.messages.length)return;await api('/api/chats/'+chat.id,{method:'PUT',body:JSON.stringify(chat)}).catch(()=>{});loadChats()}

// ---------- sessions ----------
function newChat(){chat={id:rid(),title:'New session',model:sel.value,project:'',messages:[]};$('proj').textContent='';welcome();showPreview(false);markActive()}
async function openChat(id){const c=await api('/api/chats/'+id);chat={id:c.id,title:c.title,model:c.model,project:c.project,messages:c.messages||[]};if(chat.model&&[...sel.options].some(o=>o.value===chat.model))sel.value=chat.model;$('proj').textContent=chat.project?'Project /s/'+chat.project+'/':'';renderAll();markActive();if(chat.project&&innerWidth>=1000)showPreview(true);else showPreview(false)}
function markActive(){document.querySelectorAll('#chats a').forEach(a=>a.classList.toggle('on',chat&&a.dataset.id===chat.id))}
async function loadChats(){const {chats}=await api('/api/chats');const el=$('chats');el.innerHTML=chats.map(c=>`<a data-id="${c.id}"><span>${esc(c.title)}</span><button title="Delete" data-del="${c.id}">×</button></a>`).join('')||'<p style="padding:8px;opacity:.5;font-size:12px">No sessions yet.</p>';
  el.querySelectorAll('a').forEach(a=>a.onclick=e=>{if(e.target.dataset.del)return;if(!busy)openChat(a.dataset.id)});
  el.querySelectorAll('[data-del]').forEach(b=>b.onclick=async()=>{await api('/api/chats/'+b.dataset.del,{method:'DELETE'});if(chat&&chat.id===b.dataset.del)newChat();loadChats()});markActive()}
$('new').onclick=()=>{if(!busy)newChat()};

// ---------- composer ----------
const inp=$('inp');const fit=()=>{inp.style.height='auto';inp.style.height=Math.min(200,inp.scrollHeight)+'px'};
inp.addEventListener('input',fit);inp.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();send()}});
$('send').onclick=send;
newChat();loadChats();inp.focus();
})();
;(function(){try{const q=new URLSearchParams(location.search).get('q');const i=document.getElementById('inp');if(q&&i){i.value=q;i.dispatchEvent(new Event('input'));i.focus()}}catch(e){}})();
