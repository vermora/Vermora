/* Vermora desktop — renderer: chat UI and the agent loop. Tools run in the main process. */
(async function(){
const $=id=>document.getElementById(id);
const esc=s=>String(s==null?'':s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const rid=()=>Math.random().toString(36).slice(2,10)+Date.now().toString(36);
const usd=n=>'$'+(Math.abs(n)<1?(+n).toFixed(4):(+n).toFixed(2));
let S=await vm.settings();let session=null,busy=false,abort=null,mode=S.auto?'auto':'ask';

// ---------- connection ----------
const conn=()=>S.mode==='vermora'?{url:S.baseUrl.replace(/\/+$/,'')+'/v1',key:S.apiKey,h:{'x-vermora-client':'desktop'}}:{url:'https://openrouter.ai/api/v1',key:S.orKey,h:{'HTTP-Referer':'https://vermora.xyz','X-Title':'Vermora Desktop'}};
const ready=()=>S.mode==='vermora'?!!(S.baseUrl&&S.apiKey):!!S.orKey;
async function badge(){const b=$('badge');if(!ready()){b.textContent='Not connected';return}
  if(S.mode==='openrouter'){b.innerHTML='Own key · <b>OpenRouter</b>';return}
  try{const r=await fetch(S.baseUrl.replace(/\/+$/,'')+'/api/me',{headers:{authorization:'Bearer '+S.apiKey}});const d=await r.json();b.innerHTML=!r.ok?'Key problem: '+esc(d.error||r.status):d.creditEnabled?'Credit <b>'+usd(d.credit)+'</b>':'Free today <b>'+Math.max(0,(d.free?.limit||0)-(d.free?.used||0))+' / '+(d.free?.limit||0)+'</b>'}catch(e){b.textContent='Offline'}}
async function loadModels(){const sel=$('model');if(!ready()){sel.innerHTML='<option>Connect in Settings</option>';return}
  try{const c=conn();const r=await fetch(c.url+'/models',{headers:{authorization:'Bearer '+c.key}});const d=await r.json();let list=(d.data||[]);
    const isFree=m=>m.pricing&&+m.pricing.prompt===0&&+m.pricing.completion===0;
    if(S.mode==='openrouter'){list=list.filter(m=>(m.supported_parameters||[]).includes('tools')).sort((a,b)=>(isFree(b)?1:0)-(isFree(a)?1:0));list.unshift({id:'openrouter/free',name:'Free models router'})}
    sel.innerHTML=list.map(m=>`<option value="${esc(m.id)}">${esc(m.name||m.id)}${isFree(m)||m.id==='openrouter/free'?' · FREE':''}</option>`).join('');
    sel.value=[...sel.options].some(o=>o.value===S.model)?S.model:sel.options[0].value;
  }catch(e){sel.innerHTML=`<option value="${esc(S.model)}">${esc(S.model)}</option>`}}
$('model').onchange=()=>{S.model=$('model').value;vm.setSettings({model:S.model})};

// ---------- folder ----------
function showFolder(){$('fpath').textContent=S.workspace||'Open a folder…';$('wsinfo').textContent=S.workspace?'Working in '+S.workspace.split(/[\\/]/).pop():'No folder open'}
$('folder').onclick=async()=>{const p=await vm.pickFolder();if(p){S.workspace=p;showFolder()}};
$('openfolder').onclick=()=>S.workspace&&vm.openFolder(S.workspace);
$('openmem').onclick=()=>vm.openFolder(S.home);

// ---------- settings ----------
function openSettings(first){$('settings').classList.add('on');$('firstrun').hidden=!first;document.querySelector(`input[name=mode][value=${S.mode}]`).checked=true;$('base').value=S.baseUrl;$('key').value=S.apiKey;$('orkey').value=S.orKey;$('mempath').textContent=S.memoryPath;$('ver').textContent=S.version;syncFields()}
function syncFields(){const m=document.querySelector('input[name=mode]:checked').value;$('vfields').hidden=m!=='vermora';$('ofields').hidden=m!=='openrouter'}
document.querySelectorAll('input[name=mode]').forEach(r=>r.onchange=syncFields);
const formVals=()=>({mode:document.querySelector('input[name=mode]:checked').value,baseUrl:$('base').value.trim().replace(/\/+$/,''),apiKey:$('key').value.trim(),orKey:$('orkey').value.trim()});
$('test').onclick=async()=>{const v=formVals(),n=$('snote');n.className='note';n.textContent='Testing…';try{
  if(v.mode==='vermora'){const r=await fetch(v.baseUrl+'/api/me',{headers:{authorization:'Bearer '+v.apiKey}});const d=await r.json();if(!r.ok)throw new Error(d.error||r.status);n.className='note ok';n.textContent='Connected · credit '+usd(d.credit)}
  else{const r=await fetch('https://openrouter.ai/api/v1/key',{headers:{authorization:'Bearer '+v.orKey}});if(!r.ok)throw new Error('Key rejected ('+r.status+')');n.className='note ok';n.textContent='OpenRouter key works.'}
}catch(e){n.className='note bad';n.textContent=e.message}};
$('ssave').onclick=async()=>{S={...S,...await vm.setSettings(formVals())};$('settings').classList.remove('on');badge();loadModels()};
$('sclose').onclick=()=>$('settings').classList.remove('on');$('setbtn').onclick=()=>openSettings(false);

// ---------- markdown ----------
function md(src){const blocks=[];src=String(src||'').replace(/```(\w*)\n([\s\S]*?)```/g,(_,l,c)=>{blocks.push('<pre><code>'+esc(c)+'</code></pre>');return '\u0000'+(blocks.length-1)+'\u0000'});
  let h=esc(src).replace(/`([^`\n]+)`/g,'<code>$1</code>').replace(/\*\*([^*]+)\*\*/g,'<b>$1</b>').replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g,'<a href="$2" target="_blank">$1</a>').replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g,'$1<a href="$2" target="_blank">$2</a>');
  h=h.split(/\n{2,}/).map(p=>{if(/^\s*([-*]|\d+\.)\s/.test(p)){const ol=/^\s*\d+\./.test(p);return(ol?'<ol>':'<ul>')+p.split(/\n/).filter(Boolean).map(l=>'<li>'+l.replace(/^\s*([-*]|\d+\.)\s/,'')+'</li>').join('')+(ol?'</ol>':'</ul>')}if(/^#{1,4}\s/.test(p))return '<p><b>'+p.replace(/^#+\s/,'')+'</b></p>';return '<p>'+p.replace(/\n/g,'<br>')+'</p>'}).join('');
  return h.replace(/\u0000(\d+)\u0000/g,(_,i)=>blocks[+i]).replace(/<p>(<pre>[\s\S]*?<\/pre>)<\/p>/g,'$1')}

// ---------- feed ----------
const feed=$('feed'),fw=$('feedwrap');const scroll=()=>{fw.scrollTop=fw.scrollHeight};
function add(cls,html){const d=document.createElement('div');d.className=cls;d.innerHTML=html;feed.appendChild(d);scroll();return d}
const LABEL={list_dir:'List',read_file:'Read',write_file:'Write',edit_file:'Edit',run_command:'Run',web_fetch:'Fetch',remember:'Remember',publish_folder:'Publish'};
function toolEl(name,a,state){const t=a.command||a.path||a.url||a.note||'.';const d=add('mt '+state,`<div class="l"><i></i><span>${LABEL[name]||esc(name)} <code>${esc(String(t).slice(0,140))}</code></span><em></em></div><pre></pre>`);d.querySelector('.l').onclick=()=>d.classList.toggle('open');return d}
function welcome(){feed.innerHTML=`<div class="welcome"><h2>What should we do?</h2><p>${S.workspace?'Vermora works inside <b>'+esc(S.workspace)+'</b>.':'Open a folder first, then ask.'}</p><div class="sugg">${['Explain what this folder contains','Build a landing page in this folder and publish it','Find and fix the bug that makes the tests fail','Rename all photos here by their date'].map(s=>`<button>${esc(s)}</button>`).join('')}</div></div>`;feed.querySelectorAll('.sugg button').forEach(b=>b.onclick=()=>{$('inp').value=b.textContent;send()})}
function render(){feed.innerHTML='';if(!session.messages.length)return welcome();const res={};session.messages.forEach(m=>{if(m.role==='tool')res[m.tool_call_id]=m.content});
  for(const m of session.messages){if(m.role==='user')add('mu',esc(m.content));else if(m.role==='assistant'){if(m.content)add('ma',md(m.content));(m.tool_calls||[]).forEach(t=>{let a={};try{a=JSON.parse(t.function.arguments||'{}')}catch(e){}const r=res[t.id]||'';const el=toolEl(t.function.name,a,/^Error|^Denied/.test(r)?'bad':'');el.querySelector('pre').textContent=r.slice(0,4000)})}}}

// ---------- tools ----------
const T=(name,description,props,req)=>({type:'function',function:{name,description,parameters:{type:'object',properties:props,required:req||[]}}});
const TOOLS=[
 T('list_dir','List files and folders (relative to the open folder).',{path:{type:'string'},depth:{type:'integer',description:'1-4, default 2'}}),
 T('read_file','Read a text file.',{path:{type:'string'}},['path']),
 T('write_file','Create or overwrite a file with complete content.',{path:{type:'string'},content:{type:'string'}},['path','content']),
 T('edit_file','Replace one exact snippet in a file. old_text must appear exactly once.',{path:{type:'string'},old_text:{type:'string'},new_text:{type:'string'}},['path','old_text','new_text']),
 T('run_command','Run a shell command in the open folder (PowerShell on Windows). Use for builds, tests, git, installs.',{command:{type:'string'},timeout:{type:'integer',description:'seconds, default 120'}},['command']),
 T('web_fetch','Fetch a web page or API as text.',{url:{type:'string'}},['url']),
 T('remember','Save a short durable note to memory (preferences, project facts). Only when useful in future sessions.',{note:{type:'string'}},['note']),
 T('publish_folder','Upload a folder of static files (must contain index.html) to a live link on the user\'s Vermora account.',{path:{type:'string',description:'folder relative to the open folder, default "."'},name:{type:'string'}}),
];
async function needsApproval(name,a){if(['write_file','edit_file','run_command','publish_folder'].includes(name))return mode!=='auto'||(a.path&&!(await vm.inside(a.path)));if(['read_file','list_dir'].includes(name)&&a.path)return !(await vm.inside(a.path));return false}
function ask(el,name,a){return new Promise(res=>{const pre=el.querySelector('pre');pre.textContent=name==='write_file'?(a.content||'').slice(0,3000):name==='edit_file'?'- '+(a.old_text||'').slice(0,1500)+'\n+ '+(a.new_text||'').slice(0,1500):name==='run_command'?'> '+a.command:JSON.stringify(a,null,1);
  const box=document.createElement('div');box.className='ask';box.innerHTML='<span>Allow this?</span><button class="y">Allow</button><button class="a">Allow all</button><button class="n">Deny</button>';el.appendChild(box);el.classList.add('wait');scroll();
  box.querySelector('.y').onclick=()=>{box.remove();el.classList.remove('wait');res(true)};box.querySelector('.a').onclick=()=>{setMode('auto');box.remove();el.classList.remove('wait');res(true)};box.querySelector('.n').onclick=()=>{box.remove();el.classList.remove('wait');res(false)}})}
let curTool=null;vm.onOutput(d=>{if(curTool&&curTool.id===d.id){const p=curTool.el.querySelector('pre');p.textContent+=d.chunk;p.scrollTop=p.scrollHeight;curTool.el.classList.add('open')}});

// ---------- loop ----------
async function system(){const mem=await vm.memory();return `You are Vermora, an AI agent working on the user's computer (${S.platform==='win32'?'Windows, commands run in PowerShell':S.platform}). Today is ${new Date().toDateString()}.
Open folder: ${S.workspace||'(none: ask the user to open one before touching files)'}. Paths are relative to it.
- Look before you act: list and read files before changing them. Prefer edit_file for small changes; write_file for new files.
- Run commands to build, test and verify your work. Keep commands non-interactive.
- Never delete or overwrite the user's files unless asked. Explain risky actions first.
- To put a static site online, write it into a folder with index.html and call publish_folder.
- When finished, give a short summary of what changed. Answer in the user's language.
${mem?'\nMemory (notes from earlier sessions):\n'+mem.slice(-6000):''}`}
async function step(){abort=new AbortController();const c=conn();
  const r=await fetch(c.url+'/chat/completions',{method:'POST',signal:abort.signal,headers:{'content-type':'application/json',authorization:'Bearer '+c.key,...c.h},body:JSON.stringify({model:$('model').value||(S.mode==='vermora'?'vermora/free':'openrouter/free'),stream:true,tools:TOOLS,messages:[{role:'system',content:await system()},...session.messages]})});
  if(!r.ok){let d={};try{d=await r.json()}catch(e){}throw new Error(d.error?.message||d.error||('Request failed ('+r.status+')'))}
  const rd=r.body.getReader(),dec=new TextDecoder();let buf='',text='',calls=[],el=null,cost=0;
  for(;;){const {done,value}=await rd.read();if(done)break;buf+=dec.decode(value,{stream:true});let i;
    while((i=buf.indexOf('\n'))>=0){const line=buf.slice(0,i).trim();buf=buf.slice(i+1);if(!line.startsWith('data:'))continue;const p=line.slice(5).trim();if(p==='[DONE]')continue;let d;try{d=JSON.parse(p)}catch(e){continue}
      if(d.error)throw new Error(d.error.message||'Model error');if(d.usage&&d.usage.cost)cost+=d.usage.cost;const ch=d.choices&&d.choices[0];if(!ch)continue;const dl=ch.delta||{};
      if(dl.content){text+=dl.content;if(!el)el=add('ma','');el.innerHTML=md(text);scroll()}
      (dl.tool_calls||[]).forEach(t=>{const k=t.index||0;calls[k]=calls[k]||{id:t.id||'call_'+rid(),type:'function',function:{name:'',arguments:''}};if(t.id)calls[k].id=t.id;if(t.function?.name)calls[k].function.name+=t.function.name;if(t.function?.arguments)calls[k].function.arguments+=t.function.arguments})}}
  calls=calls.filter(Boolean);const msg={role:'assistant',content:text||null};if(calls.length)msg.tool_calls=calls;session.messages.push(msg);return {calls,cost}}
async function send(){
  if(busy){abort&&abort.abort();if(curTool)vm.kill(curTool.id);return}
  if(!ready()){openSettings(true);return}
  const v=$('inp').value.trim();if(!v)return;$('inp').value='';fit();
  if(!session.messages.length){feed.innerHTML='';session.title=v.slice(0,60)}
  session.messages.push({role:'user',content:v});add('mu',esc(v));busy=true;$('send').classList.add('stop');$('send').textContent='■';let spent=0;
  try{for(let n=0;n<40;n++){const th=add('mt run','<div class="l"><i></i><span>Thinking…</span></div>');let r;try{r=await step()}finally{th.remove()}spent+=r.cost;if(!r.calls.length)break;
    for(const c of r.calls){let a={};try{a=JSON.parse(c.function.arguments||'{}')}catch(e){}const name=c.function.name;const el=toolEl(name,a,'run');let out;
      if(await needsApproval(name,a)){el.classList.remove('run');const ok=await ask(el,name,a);if(!ok){out='Denied by the user.';el.classList.add('bad');session.messages.push({role:'tool',tool_call_id:c.id,content:out});continue}el.classList.add('run')}
      const id=rid();curTool={id,el};out=await vm.tool(name,a,id);curTool=null;
      el.className='mt '+(/^Error/.test(out)?'bad':'');el.querySelector('pre').textContent=out.slice(0,6000);el.querySelector('em').textContent=out.length+' chars';
      session.messages.push({role:'tool',tool_call_id:c.id,content:out.length>30000?out.slice(0,30000)+'\n[truncated]':out})}}
  }catch(e){add('merr',esc(e.name==='AbortError'?'Stopped.':e.message))}
  busy=false;$('send').classList.remove('stop');$('send').textContent='↑';if(spent)$('cost').textContent='last run ≈ '+usd(spent);await vm.saveSession(session);loadSessions();badge()}

// ---------- sessions ----------
function newSession(){session={id:rid(),title:'New session',messages:[]};welcome();mark()}
async function loadSessions(){const list=await vm.sessions();const el=$('sess');el.innerHTML=list.map(s=>`<a data-id="${s.id}"><span>${esc(s.title)}</span><button data-del="${s.id}">×</button></a>`).join('')||'<p class="dim small" style="padding:8px">No sessions yet.</p>';
  el.querySelectorAll('a').forEach(a=>a.onclick=async e=>{if(e.target.dataset.del||busy)return;session=await vm.getSession(a.dataset.id);render();mark()});
  el.querySelectorAll('[data-del]').forEach(b=>b.onclick=async()=>{await vm.deleteSession(b.dataset.del);if(session.id===b.dataset.del)newSession();loadSessions()});mark()}
function mark(){document.querySelectorAll('#sess a').forEach(a=>a.classList.toggle('on',session&&a.dataset.id===session.id))}
$('new').onclick=()=>{if(!busy)newSession()};
function setMode(m){mode=m;vm.setSettings({auto:m==='auto'});document.querySelectorAll('.modes button').forEach(b=>b.classList.toggle('on',b.dataset.m===m))}
document.querySelectorAll('.modes button').forEach(b=>b.onclick=()=>setMode(b.dataset.m));setMode(mode);
const inp=$('inp');const fit=()=>{inp.style.height='auto';inp.style.height=Math.min(200,inp.scrollHeight)+'px'};inp.oninput=fit;inp.onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();send()}};$('send').onclick=send;
showFolder();newSession();loadSessions();badge();loadModels();if(!ready())openSettings(true);
})();
