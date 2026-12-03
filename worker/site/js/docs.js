/* Vermora guide — content + hash router */
const GUIDE=[
 ['Getting started',[
  ['getting-started','Getting started','Sign in with your wallet and build your first live site, free.',`
<p>Vermora is an AI agent that builds things and puts them online. You can use it in the browser or as a Windows app.</p>
<h3>1. Sign in</h3><p>Open <a href="/login">Sign in</a> and connect an EVM wallet such as MetaMask or Rabby. You sign a short message; it costs nothing and sends no transaction. Your wallet address is your account.</p>
<h3>2. Use it for free</h3><p>Every wallet gets free agent requests each day; the <a href="/dashboard">dashboard</a> shows how many are left. For more, add your own OpenRouter key in the app with the <b>My key</b> button.</p>
<h3>3. Ask for something</h3><p>Open the <a href="/app">app</a>, pick a model and describe what you want: "a landing page for my furniture studio with a gallery and a WhatsApp button". The agent writes the files one by one and the site is online at its own link while you watch.</p>
<h3>4. Keep going</h3><p>Ask for changes in the same session: "make the header darker", "add a price list". Every session is saved, so you can come back to it later.</p>`]]],
 ['Using Vermora',[
  ['web-app','The web app','Sessions, models, the preview panel and what the agent can do in the browser.',`
<p>The app has three parts: your sessions on the left, the chat in the middle and a live preview on the right.</p>
<h3>Models</h3><p><b>Vermora Free</b> needs nothing: it uses your daily free quota. With your own OpenRouter key, the menu also lists hundreds of models with their price per million tokens; those marked FREE cost $0. Stronger models build bigger sites with fewer mistakes. Your choice is remembered.</p>
<h3>What the agent can do</h3><ul><li><b>Write</b> a file: the change is online immediately.</li><li><b>Read</b> a file before editing it.</li><li><b>List</b> and <b>delete</b> files in the project.</li></ul><p>Sites are static: HTML, CSS and JavaScript running in the visitor's browser, plus any library from a public CDN.</p>
<h3>Stopping</h3><p>Press the square button to stop a run. Every request on Vermora Free is listed in the dashboard.</p>`],
  ['live-links','Live links','How projects are hosted, and how to take them down.',`
<p>Each session that writes files gets a project with an address like <code>/s/abc123/</code> on this site. It's online as soon as the first file is written.</p>
<h3>Managing them</h3><p>In the dashboard under <b>Projects &amp; live links</b> you can take a site offline, bring it back or delete it. Deleting removes every file.</p>
<h3>Limits</h3><ul><li>Up to 300 files per project, 1.5 MB per file.</li><li>Sites run in a sandbox, so browser storage lasts for one visit only.</li></ul>`],
  ['desktop','The desktop app','Vermora on Windows: working in your own folders, running commands, and signing it in.',`
<p>The desktop app runs the same agent on your computer. It can read and write files in a folder you pick and run commands, asking you before anything that changes your machine.</p>
<h3>Install</h3><ol><li>Download the Windows <code>.zip</code> from the <a href="/#platforms">platforms</a> section.</li><li>Unzip it anywhere and run <code>Vermora.exe</code>. Windows may warn about an unknown publisher the first time: choose <b>More info → Run anyway</b>.</li></ol>
<h3>Sign it in</h3><p>Choose one in the app's settings: a <b>Vermora key</b> from your dashboard (uses your free daily quota) or <b>your own OpenRouter key</b> (free models, or paid ones billed to you by OpenRouter).</p>
<h3>Approvals</h3><p>Reading files is automatic. Writing files and running commands show a card first; switch to <b>Auto</b> mode when you trust the task.</p>
<h3>Memory</h3><p>The app keeps notes in <code>%USERPROFILE%\\.vermora\\memory.md</code>, a plain-text file loaded into every session. Edit or delete it like any other file.</p>
<h3>Publishing from the desktop</h3><p>Ask "publish this folder" and the app uploads it to a live link on your account.</p>`],
  ['api','API and keys','Use Vermora from any OpenAI-compatible tool.',`
<p>Every account has an OpenAI-compatible endpoint. The model <code>vermora/free</code> uses your free daily quota.</p><pre>Base URL:  https://YOUR-SITE/v1
API key:   vm_… (create one in the dashboard)

curl https://YOUR-SITE/v1/chat/completions \\
  -H "Authorization: Bearer vm_..." \\
  -H "Content-Type: application/json" \\
  -d '{"model":"vermora/free","messages":[{"role":"user","content":"Hello"}]}'</pre>
<p>Revoke a key in the dashboard at any time.</p>`]]],
 ['Free and token',[
  ['credit','Free quota and your own key','What is free, the daily limit, and how to go further.',`
<h3>Vermora Free</h3><p>Every wallet gets a number of free agent requests each day on an open model hosted by Cloudflare. The count resets at 00:00 UTC and is shown in your dashboard. If the whole site uses up its daily capacity early, you'll see a message; it comes back the next day.</p>
<h3>Your own OpenRouter key</h3><ol><li>Sign up at <a href="https://openrouter.ai" target="_blank">openrouter.ai</a> and create a key at <a href="https://openrouter.ai/keys" target="_blank">openrouter.ai/keys</a>.</li><li>In the app press <b>My key</b> and paste it. It is stored in your browser only and calls go straight to OpenRouter.</li><li>Pick a model marked FREE, or any other model you've funded on OpenRouter.</li></ol>
<p>OpenRouter's free models allow about 50 requests a day per OpenRouter account.</p>`],
  ['verm','VERM',"The token: what it's for and where it launches.",`<p>$VERM is Vermora's token on Robinhood Chain, launched on Pons.</p><h3>Holder access</h3><p>Wallets that hold enough $VERM get a larger free quota every day. Hold the amount shown on the <a href="/tokenomics">token page</a> in the wallet you sign in with. Vermora reads your balance on Robinhood Chain and checks it again every 10 minutes. There is nothing to stake or claim. Your status shows in the dashboard as "Free today · Holder".</p><h3>Contract address</h3><p>The contract address appears on the site at launch. Only trust the address shown on vermora.xyz or on our X account, @Vermora_ai.</p><h3>Planned</h3><p>Paying for paid models with $VERM and more holder perks are planned. They are not live yet.</p>`]]],
 ['Help',[
  ['troubleshooting','Troubleshooting','Common problems and what to do.',`
<h3>"No wallet found"</h3><p>Install MetaMask or Rabby in your browser, or open the site inside your wallet app's browser on a phone.</p>
<h3>"You've used today's free requests"</h3><p>Wait until 00:00 UTC, or add your own OpenRouter key with the <b>My key</b> button and pick a FREE model.</p>
<h3>The agent made a mistake</h3><p>Tell it what's wrong in plain words, or switch to a stronger model for the next message.</p>`],
  ['data','Your data and cookies','What is stored and where.',`<p>Your sessions, projects and usage are stored with your wallet address. Messages go to the model you choose through OpenRouter. This site uses one cookie to keep you signed in.</p>`],
  ['terms','Terms of Service','The terms for using Vermora.',`<p>Write your terms of service here.</p>`],
  ['refunds','Refund Policy','When credit can be refunded.',`<p>Write your refund policy here.</p>`],
  ['changelog','Changelog','What changed in each release.',`<h3>1.0</h3><ul><li>Web app with live links.</li><li>Wallet sign-in, a free daily quota, and your own OpenRouter key.</li><li>Windows desktop app and API keys.</li></ul>`]]]
];
(function(){
const nav=document.getElementById('gnav'),body=document.getElementById('gbody'),toc=document.getElementById('toc'),q=document.getElementById('gq');
const all=[];GUIDE.forEach(([sec,items])=>items.forEach(it=>all.push({sec,id:it[0],t:it[1],d:it[2],b:it[3]})));
nav.innerHTML=GUIDE.map(([sec,items])=>`<h5>${sec}</h5>`+items.map(i=>`<a href="#${i[0]}" data-id="${i[0]}">${i[1]}</a>`).join('')).join('');
function index(filter){const f=(filter||'').toLowerCase();return `<span class="eyebrow">Guide</span><h1 class="h2">How to use Vermora</h1><p class="sub">From your first sign-in to the desktop app. New here? Start with <a href="#getting-started" style="color:inherit">Getting started</a>.</p>`+
 GUIDE.map(([sec,items])=>{const its=items.filter(i=>(i[1]+i[2]).toLowerCase().includes(f));if(!its.length)return'';return `<h5 class="sec">${sec}</h5>`+its.map(i=>`<a class="it" href="#${i[0]}"><b>${i[1]}</b><span>${i[2]}</span></a>`).join('')}).join('')}
function show(){const id=location.hash.slice(1);const a=all.find(x=>x.id===id);nav.querySelectorAll('a').forEach(l=>l.classList.toggle('on',l.dataset.id===id));
 if(!a){body.innerHTML=index(q.value);toc.innerHTML='';document.title='Guide — Vermora';return}
 const i=all.indexOf(a),prev=all[i-1],next=all[i+1];
 body.innerHTML=`<span class="eyebrow">${a.sec}</span><h1 class="h2">${a.t}</h1><p class="sub">${a.d}</p><div class="art-body">${a.b||`<p>${a.d}</p><h3>Overview</h3><p>This page is a placeholder in the guide. Write the full article for <b>${a.t}</b> here.</p>`}</div>
 <div class="pn">${prev?`<a href="#${prev.id}"><small>← Previous</small>${prev.t}</a>`:'<span></span>'}${next?`<a href="#${next.id}" style="text-align:right"><small>Next →</small>${next.t}</a>`:''}</div>`;
 const hs=[...body.querySelectorAll('h3')];hs.forEach((h,k)=>h.id=a.id+'-'+k);
 toc.innerHTML=hs.length?'<h5>On this page</h5>'+hs.map(h=>`<a href="#${a.id}" data-to="${h.id}">${h.textContent}</a>`).join(''):'';
 toc.querySelectorAll('a').forEach(l=>l.addEventListener('click',e=>{e.preventDefault();document.getElementById(l.dataset.to).scrollIntoView({behavior:'smooth',block:'start'})}));
 document.title=a.t+' — Vermora guide';scrollTo(0,0)}
addEventListener('hashchange',show);q.addEventListener('input',()=>{if(location.hash.length>1){location.hash='';return}show()});show();
})();
