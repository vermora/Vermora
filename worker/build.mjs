import fs from 'fs'; import path from 'path'; import { build } from 'esbuild';
const SITE='site'; const T={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.svg':'image/svg+xml','.txt':'text/plain; charset=utf-8','.png':'image/png','.jpg':'image/jpeg'};const BIN={'.png':1,'.jpg':1};
const out={};
(function walk(d){for(const f of fs.readdirSync(d)){const p=path.join(d,f);if(fs.statSync(p).isDirectory())walk(p);else{const ext=path.extname(f);if(!T[ext])continue;out['/'+path.relative(SITE,p).replace(/\\/g,'/')]=BIN[ext]?{type:T[ext],b64:1,body:fs.readFileSync(p).toString('base64')}:{type:T[ext],body:fs.readFileSync(p,'utf8')}}}})(SITE);
fs.writeFileSync('src/assets.js','export default '+JSON.stringify(out)+';\n');
await build({entryPoints:['src/worker.js'],bundle:true,format:'esm',minify:true,outfile:'dist/worker.js',target:'es2022',legalComments:'none',banner:{js:'// Vermora worker — paste this whole file into Cloudflare "Edit code". Built '+new Date().toISOString().slice(0,10)}});
console.log('assets',Object.keys(out).length,'size',fs.statSync('dist/worker.js').size);
