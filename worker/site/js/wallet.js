/* Vermora wallet helpers — sign-in with an injected EVM wallet, chain switching (Elysium), credit top-ups. */
(function(){
const VM=window.VM||{chainId:99901};
const CHAIN_HEX='0x'+(+VM.chainId).toString(16);
const api=async(path,opt={})=>{const r=await fetch(path,{credentials:'same-origin',...opt,headers:{'content-type':'application/json',...(opt.headers||{})}});let d={};try{d=await r.json()}catch(e){}if(!r.ok){const e=new Error(d.error||('Request failed ('+r.status+')'));e.status=r.status;throw e}return d};
function eth(){if(!window.ethereum)throw new Error('No wallet found. Install MetaMask or Rabby, or open this page in your wallet app\'s browser.');return window.ethereum}
async function account(){const a=await eth().request({method:'eth_requestAccounts'});if(!a||!a[0])throw new Error('No account selected');return a[0]}
async function ensureChain(){
  const e=eth();const cur=await e.request({method:'eth_chainId'});if(cur===CHAIN_HEX)return;
  try{await e.request({method:'wallet_switchEthereumChain',params:[{chainId:CHAIN_HEX}]})}
  catch(x){if(x&&(x.code===4902||/Unrecognized|not been added/i.test(x.message||''))){await e.request({method:'wallet_addEthereumChain',params:[{chainId:CHAIN_HEX,chainName:VM.chainName||'Elysium',nativeCurrency:{name:'HYPE',symbol:VM.gas||'HYPE',decimals:18},rpcUrls:[VM.rpc||'https://rpc.elysium.kinetiq.xyz'],blockExplorerUrls:[VM.explorer||'https://elysium.kinetiq.xyz/explorer']}]})}else throw x}
}
async function signIn(){
  const address=await account();
  const {message}=await api('/api/auth/nonce',{method:'POST',body:JSON.stringify({address})});
  const hexMsg='0x'+[...new TextEncoder().encode(message)].map(b=>b.toString(16).padStart(2,'0')).join('');
  const signature=await eth().request({method:'personal_sign',params:[hexMsg,address]});
  return api('/api/auth/verify',{method:'POST',body:JSON.stringify({message,signature})});
}
async function me(){try{return await api('/api/me')}catch(e){if(e.status===401)return null;throw e}}
async function logout(){await api('/api/auth/logout',{method:'POST'})}
async function sendTopup(amountEth){
  if(!VM.treasury)throw new Error('Top-ups are not configured on this server yet.');
  await ensureChain();const from=await account();
  const wei=BigInt(Math.round(amountEth*1e9))*10n**9n;
  return eth().request({method:'eth_sendTransaction',params:[{from,to:VM.treasury,value:'0x'+wei.toString(16)}]});
}
async function creditTx(tx,tries=8){for(let i=0;i<tries;i++){try{return await api('/api/topup',{method:'POST',body:JSON.stringify({tx})})}catch(e){if(/not found yet/i.test(e.message)&&i<tries-1){await new Promise(r=>setTimeout(r,2500));continue}throw e}}}
const short=a=>a?a.slice(0,6)+'…'+a.slice(-4):'';
const usd=n=>'$'+(Math.abs(n)<1?(+n).toFixed(4):(+n).toFixed(2));
window.VW={api,signIn,me,logout,sendTopup,creditTx,ensureChain,short,usd,account};
})();
