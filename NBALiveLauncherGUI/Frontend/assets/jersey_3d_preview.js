
'use strict';
const sceneCanvas=document.getElementById('jerseyCanvas');
const statusNode=document.getElementById('status');
const side=new URLSearchParams(location.search).get('side')==='right'?'right':'left';
const fromB64=s=>{const bin=atob(s),a=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)a[i]=bin.charCodeAt(i);return a.buffer};
const EAGL=(()=>{
 const concat=(a,b)=>{const u=new Uint8Array(a.byteLength+b.byteLength);u.set(new Uint8Array(a),0);u.set(new Uint8Array(b),a.byteLength);return u.buffer};
 function parseElf(buf){const d=new DataView(buf),u8=new Uint8Array(buf);if(d.getUint32(0,false)!==0x7f454c46)throw Error('Animation .ord is not ELF.');const shoff=d.getUint32(0x20,true),shnum=d.getUint16(0x30,true),shstr=d.getUint16(0x32,true),secs=[];for(let i=0;i<shnum;i++){let o=shoff+i*40;secs.push({name:d.getUint32(o,true),off:d.getUint32(o+16,true),size:d.getUint32(o+20,true),link:d.getUint32(o+24,true)})}const str=(s,o)=>{let x='',p=s.off+o;while(u8[p])x+=String.fromCharCode(u8[p++]);return x};secs.forEach(s=>s.nm=str(secs[shstr],s.name));const by=n=>secs.find(s=>s.nm===n),data=by('.data'),sym=by('.symtab'),st=secs[sym.link],sy=[];for(let o=sym.off;o<sym.off+sym.size;o+=16)sy.push({name:str(st,d.getUint32(o,true)),value:d.getUint32(o+4,true)});return{data:new DataView(buf,data.off,data.size),bytes:new Uint8Array(buf,data.off,data.size),syms:sy}}
 const K=1/32767.5;
 function decodeRot(d,b,so){const frames=d.getUint16(so+4,true),nb=b[so+6],per=1<<b[so+0x10],bl=d.getUint32(so+0xc,true),bones=Array.from(b.subarray(bl,bl+nb)),hdr=so+0x12,keys=hdr+16*nb,stride=((per+1)*nb*3+1)&~1,nblk=Math.ceil(frames/per),mn=[],rg=[];for(let i=0;i<nb;i++){let o=hdr+16*i;mn.push([0,1,2].map(j=>d.getUint16(o+2*j,true)*K-1));rg.push([4,5,6].map(j=>d.getUint16(o+2*j,true)*K/255))}const xyz=new Float32Array(frames*nb*3),aw=new Float32Array(frames*nb),ks=(blk,i)=>((d.getUint16(keys+stride*blk+6*i,true)&8)?1:-1);for(let blk=0;blk<nblk;blk++){let base=keys+stride*blk;for(let i=0;i<nb;i++){let x=d.getUint16(base+6*i,true)*K-1,y=d.getUint16(base+6*i+2,true)*K-1,z=d.getUint16(base+6*i+4,true)*K-1;for(let j=0;j<per;j++){let f=blk*per+j;if(f>=frames)break;if(j){let p=base+6*nb+3*nb*(j-1)+3*i;x+=b[p]*rg[i][0]+mn[i][0];y+=b[p+1]*rg[i][1]+mn[i][1];z+=b[p+2]*rg[i][2]+mn[i][2]}let o=f*nb+i;xyz[3*o]=x;xyz[3*o+1]=y;xyz[3*o+2]=z;aw[o]=Math.sqrt(Math.max(0,1-x*x-y*y-z*z))}}}const q=new Float32Array(frames*nb*4);for(let i=0;i<nb;i++)for(let blk=0;blk<nblk;blk++){let f0=blk*per,f1=Math.min(frames,f0+per),s0=ks(blk,i),s1=blk+1<nblk?ks(blk+1,i):s0,flip=f1;if(s0!==s1){let best=Infinity;for(let f=f0;f<Math.min(frames,f1+1);f++)if(aw[f*nb+i]<best){best=aw[f*nb+i];flip=f}}for(let f=f0;f<f1;f++){let o=f*nb+i,sg=f<flip?s0:s1,x=xyz[3*o],y=xyz[3*o+1],z=xyz[3*o+2],w=aw[o]*sg,n=Math.hypot(x,y,z,w)||1;q[4*o]=x/n;q[4*o+1]=y/n;q[4*o+2]=z/n;q[4*o+3]=w/n}}return{frames,bones,q}}
 function decodeVec(d,b,so){const frames=d.getUint16(so+0xc,true),per=1<<b[so+0x10],mn=[0,1,2].map(i=>d.getFloat32(so+0x14+4*i,true)),rg=[0,1,2].map(i=>d.getFloat32(so+0x20+4*i,true)),dmn=[0,1,2].map(i=>d.getUint16(so+0x2c+2*i,true)*K-1),drg=[0,1,2].map(i=>d.getUint16(so+0x32+2*i,true)*K/255),base0=so+0x38,stride=((per+1)*3+1)&~1,out=new Float32Array(frames*3);for(let blk=0;blk*per<frames;blk++){let bb=base0+stride*blk,v=[0,1,2].map(i=>d.getUint16(bb+2*i,true)/65535);for(let j=0;j<per;j++){let f=blk*per+j;if(f>=frames)break;if(j)for(let i=0;i<3;i++)v[i]+=b[bb+6+3*(j-1)+i]*drg[i]+dmn[i];for(let i=0;i<3;i++)out[f*3+i]=mn[i]+v[i]*rg[i]}}return{frames,v:out}}
 function loadBank(ord,orl){const e=parseElf(concat(ord,orl)),d=e.data,b=e.bytes,bank=e.syms.find(s=>s.name.startsWith('__AnimationBank'));if(!bank)throw Error('No animation bank symbol.');const h=bank.value,N=d.getUint32(h+4,true),O=d.getUint32(h+16,true),NM=d.getUint32(h+20,true),cs=o=>{let s='';while(b[o])s+=String.fromCharCode(b[o++]);return s},objs={};for(let k=0;k<N;k++)objs[cs(d.getUint32(NM+4*k,true))]=d.getUint32(O+4*k,true);const subs=(ob,type)=>{if((d.getUint32(ob,true)&0xffff)!==0x0f)return[];const n=d.getUint32(ob+8,true)&0xffff,out=[];for(let i=0;i<n;i++){let so=d.getUint32(ob+12+4*i,true);if((d.getUint32(so,true)&0xffff)===type)out.push(so)}return out};const anims=Object.keys(objs).filter(n=>n.endsWith('_t')).map(n=>n.slice(0,-2)).sort();return{anims,tracks(anim){const rot=[];let root=null;for(const ch of ['r','l','t']){const ob=objs[anim+'_'+ch];if(ob===undefined)continue;for(const so of subs(ob,0x12))if(b[so+6])rot.push(decodeRot(d,b,so));if(ch==='r')for(const so of subs(ob,0x14))root=decodeVec(d,b,so)}return{rot,root,frames:Math.max(1,...rot.map(t=>t.frames),root?root.frames:1)}}}}
 return{loadBank}
})();

// Match the Jersey Editor defaults more closely: use the same baseline
// orbit orientation and a slightly tighter framing for Play Now preview.
let bank,clip,failed=false,initializationError='',active=false,neck='uneck',name='',nameStyle='curved',yaw=-0.25-Math.PI/2,pitch=0.03,dist=11.75;
let lastFrame=-1,drag=null;
function status(message,shown=true){statusNode.textContent=message;statusNode.hidden=!shown;}
function draw(){
 if(!active||!clip||failed||document.hidden)return;
 const frame=Math.floor(performance.now()/42)%clip.frames;
 try{EAModel.render([{name:'player',cur:clip,off:{x:0,y:0,h:0}}],{frame,yaw,pitch,dist,cam:[0,0],viewerNames:JERSEY_ANIM_ASSETS.viewerNames,authoredCamera:null,neck,playerName:name,nameStyle});}
 catch(e){failed=true;initializationError=e.message||String(e);status('3D render error: '+initializationError);window.parent.postMessage({type:'jerseyPreviewRenderError',side,error:initializationError},location.origin==='null'?'*':location.origin);console.error(e);}
}
function tick(){draw();requestAnimationFrame(tick)}
function activate(msg){
 if(msg.side!==side)return;
 active=false;sceneCanvas.style.opacity='0';
 if(msg.error){status(msg.error);return}
 window.parent.postMessage({type:'jerseyPreviewPayloadReceived',side,requestId:msg.requestId},location.origin==='null'?'*':location.origin);
 status('Decoding '+(msg.source||'jersey')+' with '+(msg.overridesApplied||0)+' loose FSH override(s)…');
 try{
  const result=NBAJerseyDecoder.compose(msg.vivBase64,msg.playerNumber,msg.game==='2006',msg.looseFshFiles||[]);
  EAModel.setJerseyImage(result.jersey);
  // The lettering morph uses the actual blet FSH texture, never a flat text overlay.
  if(result.letters)EAModel.setLetterImage(result.letters);
  neck=({0:'uneck',1:'vneck',2:'tneck',3:'vneckwide',4:'vnecktab'})[msg.neckType]||'uneck';
  name=(msg.playerName||'').toUpperCase().slice(0,12);
  nameStyle=msg.nameType===1?'straight':'curved';
  active=true;sceneCanvas.style.opacity='1';status('',false);draw();
  if(failed)return; // draw() already signaled the actual WebGL error.
  window.parent.postMessage({type:'jerseyPreviewDecodeSuccess',side,requestId:msg.requestId,format:result.style},location.origin==='null'?'*':location.origin);
 }catch(e){status('Cannot decode '+(msg.source||'VIV')+': '+e.message);
  window.parent.postMessage({type:'jerseyPreviewDecodeError',side,requestId:msg.requestId,error:e.message||String(e)},location.origin==='null'?'*':location.origin);
  console.error('Jersey preview:',e)}
}
window.addEventListener('message',e=>{
 if(e.origin!==location.origin||e.source!==window.parent)return;
 const d=e.data;
 if(d?.type==='jerseyPreviewProbe'){
  window.parent.postMessage(failed
   ?{type:'jerseyPreviewInitError',side,error:initializationError||'Renderer is unavailable'}
   :{type:'jerseyPreviewReady',side},e.origin==='null'?'*':e.origin);
 }else if(d?.type==='jerseyPreviewData'&&!failed)activate(d);
});
try{
 EAModel.init(sceneCanvas);EAModel.loadEmbedded(EA_MODEL_ASSETS);EAModel.loadMorphAssets(JERSEY_MORPH_ASSETS);
 EAModel.setFlipU(true);EAModel.setFlipV(false);
 bank=EAGL.loadBank(fromB64(JERSEY_ANIM_ASSETS.ord),fromB64(JERSEY_ANIM_ASSETS.orl));
 // Use the same default animation choice as the Jersey Editor: the first
 // animation in the bank, rather than forcing a specific clip that may have
 // a different authored pose/orientation.
 const chosen=bank.anims[0];
 clip=bank.tracks(chosen);requestAnimationFrame(tick);window.parent.postMessage({type:'jerseyPreviewReady',side},'*');
}catch(e){failed=true;initializationError=e.message||String(e);status('3D preview unavailable: '+initializationError);window.parent.postMessage({type:'jerseyPreviewInitError',side,error:initializationError},location.origin==='null'?'*':location.origin);console.error(e)}
sceneCanvas.addEventListener('pointerdown',e=>{drag=[e.clientX,e.clientY];sceneCanvas.setPointerCapture(e.pointerId)});
sceneCanvas.addEventListener('pointermove',e=>{if(!drag)return;yaw+=(e.clientX-drag[0])*.01;pitch=Math.max(-1.2,Math.min(1.2,pitch+(e.clientY-drag[1])*.01));drag=[e.clientX,e.clientY]});
sceneCanvas.addEventListener('pointerup',()=>drag=null);
sceneCanvas.addEventListener('pointercancel',()=>drag=null);
sceneCanvas.addEventListener('wheel',e=>{e.preventDefault();dist=Math.max(7,Math.min(24,dist*(1+e.deltaY*.001)))},{passive:false});
