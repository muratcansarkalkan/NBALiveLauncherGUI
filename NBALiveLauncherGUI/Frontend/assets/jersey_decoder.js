/* NBA Live 2005/06 and 07/08 uniform VIV decoding, adapted from
   NBA Jersey Editor v0.7.9 (jersey_core.py, fsh_archive.py).
   Read-only: no changes to original VIV or FSH bytes. No Python required. */
'use strict';
window.NBAJerseyDecoder=(()=>{
 const ascii=(a,from,to)=>{let s='';for(let i=from;i<to;i++)s+=String.fromCharCode(a[i]);return s};
 const u16=(a,i)=>a[i]|(a[i+1]<<8), u32=(a,i)=>(a[i]|(a[i+1]<<8)|(a[i+2]<<16)|(a[i+3]<<24))>>>0;
 const be32=(a,i)=>((a[i]*0x1000000)+(a[i+1]<<16)+(a[i+2]<<8)+a[i+3])>>>0;
 const ensure=(c,msg)=>{if(!c)throw Error('Invalid jersey archive: '+msg)};
 function fromBase64(s){const b=atob(s),out=new Uint8Array(b.length);for(let i=0;i<b.length;i++)out[i]=b.charCodeAt(i);return out}
 function refpack(input){
  if(input.length<5||!((input[0]===0x10||input[0]===0x90)&&input[1]===0xfb))return input;
  const expected=(input[2]<<16)|(input[3]<<8)|input[4];ensure(expected<=32*1024*1024,'RefPack exceeds 32 MiB');
  const out=new Uint8Array(expected);let p=5,q=0;
  const lit=n=>{ensure(p+n<=input.length&&q+n<=expected,'RefPack literal overflow');out.set(input.subarray(p,p+n),q);p+=n;q+=n};
  const copy=(n,offset)=>{ensure(offset>=1&&offset<=q&&q+n<=expected,'RefPack back-reference');for(let j=0;j<n;j++){out[q]=out[q-offset];q++}};
  while(p<input.length&&q<expected){const c=input[p++];let n,len,offset;
   if(c<0x80){ensure(p<input.length,'short RefPack token');const c2=input[p++];n=c&3;len=((c&0x1c)>>2)+3;offset=((c&0x60)<<3)+c2+1;lit(n);copy(len,offset)}
   else if(c<0xc0){ensure(p+2<=input.length,'short RefPack token');const c2=input[p++],c3=input[p++];n=c2>>6;len=(c&63)+4;offset=((c2&63)<<8)+c3+1;lit(n);copy(len,offset)}
   else if(c<0xe0){ensure(p+3<=input.length,'short RefPack token');const c2=input[p++],c3=input[p++],c4=input[p++];n=c&3;len=((c&12)<<6)+c4+5;offset=((c&16)<<12)+(c2<<8)+c3+1;lit(n);copy(len,offset)}
   else if(c<0xfc)lit(((c&31)<<2)+4);
   else{lit(c&3);break}
  }
  ensure(q===expected,`RefPack output ${q} differs from ${expected}`);return out;
 }
 function readBig(bytes){
  ensure(bytes.length>=16&&['BIGF','BIG4'].includes(ascii(bytes,0,4)),'expected EA BIGF/BIG4 VIV');
  const count=be32(bytes,8);ensure(count<1024,'too many files');let p=16;const files=[];
  for(let i=0;i<count;i++){ensure(p+9<=bytes.length,'BIG directory truncated');const off=be32(bytes,p),len=be32(bytes,p+4);let end=p+8;
   while(end<bytes.length&&bytes[end]!==0)end++;ensure(end<bytes.length,'BIG filename truncated');
   const name=ascii(bytes,p+8,end);p=end+1;ensure(off+len<=bytes.length,'BIG entry out of range');
   if(len>=4){const raw=refpack(bytes.subarray(off,off+len));if(ascii(raw,0,4)==='ShpF')files.push({name,bytes:raw})}
  }
  ensure(files.length>=3,'jersey package has fewer than three FSH files');return files;
 }
 function readFsh(bytes){
  ensure(bytes.length>=16&&ascii(bytes,0,4)==='ShpF','expected ShpF');
  // Some 2005/06 FSHs (verified: milwc83a.fsh) contain 16 extra
  // decompressed bytes beyond their declared ShpF length. The last
  // directory entry ends at the declared boundary, so tolerate up to
  // 64 trailing bytes while keeping every image bound to the header size.
  const declared=u32(bytes,4);
  ensure(declared>=16&&declared<=bytes.length&&bytes.length-declared<=64,
   `FSH length mismatch (header ${declared}, decoded ${bytes.length})`);
  const n=be32(bytes,8);ensure(n<512,'too many FSH textures');
  const entries=[];let p=16;
  for(let i=0;i<n;i++){ensure(p+9<=bytes.length,'FSH directory truncated');const off=be32(bytes,p),len=be32(bytes,p+4);let end=p+8;
   while(end<bytes.length&&bytes[end]!==0)end++;ensure(end<bytes.length,'FSH filename truncated');
   const name=ascii(bytes,p+8,end),w=u32(bytes,off+24),h=u32(bytes,off+28);p=end+1;
   ensure(off+32<=declared&&off+len<=declared&&w>0&&h>0&&w<=4096&&h<=4096,'invalid FSH image bounds');
   entries.push({name,format:u16(bytes,off)&127,flags:u16(bytes,off+2),w,h,off,len,bytes});
  }
  return entries;
 }
 const findTexture=(arr,suffix)=>arr.find(t=>t.name.toLowerCase().endsWith(':'+suffix.toLowerCase())||t.name.toLowerCase()===suffix.toLowerCase());
 const rgb565=x=>{const r=(x>>11)&31,g=(x>>5)&63,b=x&31;return [(r<<3)|(r>>2),(g<<2)|(g>>4),(b<<3)|(b>>2)]};
 function colorBlock(a,p,dxt1){const c0=u16(a,p),c1=u16(a,p+2),bits=u32(a,p+4),r0=rgb565(c0),r1=rgb565(c1);
  let pal=[r0.concat(255),r1.concat(255)];
  if(dxt1&&c0<=c1){pal.push(r0.map((v,i)=>Math.floor((v+r1[i])/2)).concat(255),[0,0,0,0])}
  else{pal.push(r0.map((v,i)=>Math.floor((2*v+r1[i])/3)).concat(255),r0.map((v,i)=>Math.floor((v+2*r1[i])/3)).concat(255))}
  const out=[];for(let i=0;i<16;i++)out.push(pal[(bits>>>(i*2))&3]);return out;
 }
 const topLevelSize=(fmt,w,h)=> fmt===0x60?Math.ceil(w/4)*Math.ceil(h/4)*8:[0x61,0x62].includes(fmt)?Math.ceil(w/4)*Math.ceil(h/4)*16:([0x7D].includes(fmt)?w*h*4:fmt===0x7F?w*h*3:[0x78,0x7E,0x6D].includes(fmt)?w*h*2:0);
 function fullMipSize(t){let sum=0,w=t.w,h=t.h,count=((t.flags>>12)&15)+1;for(let i=0;i<count;i++){const s=topLevelSize(t.format,w,h);ensure(s>0,`unsupported FSH format ${t.format.toString(16)}`);sum+=s;w=Math.max(1,w>>1);h=Math.max(1,h>>1)}return sum}
 function decodeTexture(t){
  const {bytes:a,format:fmt,w,h}=t,size=topLevelSize(fmt,w,h),out=new Uint8ClampedArray(w*h*4);
  ensure(size&&t.off+32+size<=t.off+t.len,'truncated FSH image');const p=t.off+32;
  if([0x60,0x61,0x62].includes(fmt)){
   let cur=p;
   for(let by=0;by<h;by+=4)for(let bx=0;bx<w;bx+=4){let alphas=null;
    if(fmt===0x61){alphas=[];for(let j=0;j<16;j++){const nibble=(a[cur+(j>>1)]>>((j&1)*4))&15;alphas.push(nibble*17)}cur+=8}
    else if(fmt===0x62){const a0=a[cur],a1=a[cur+1],ap=a0>a1?
     [a0,a1,...[6,5,4,3,2,1].map(k=>Math.floor((k*a0+(7-k)*a1)/7))]:
     [a0,a1,...[4,3,2,1].map(k=>Math.floor((k*a0+(5-k)*a1)/5)),0,255];
     let alphaBits=0n;for(let k=0;k<6;k++)alphaBits|=BigInt(a[cur+2+k])<<BigInt(8*k);
     alphas=[];for(let j=0;j<16;j++)alphas.push(ap[Number((alphaBits>>BigInt(3*j))&7n)]);cur+=8;
    }
    const colors=colorBlock(a,cur,fmt===0x60);cur+=8;
    for(let j=0;j<16;j++){const x=bx+(j&3),y=by+(j>>2);if(x>=w||y>=h)continue;
     const o=(y*w+x)*4;out.set(colors[j],o);if(alphas)out[o+3]=alphas[j]}
   }
  }else for(let i=0;i<w*h;i++){let r,g,b,alpha=255,val;
   if(fmt===0x7d){b=a[p+i*4];g=a[p+i*4+1];r=a[p+i*4+2];alpha=a[p+i*4+3]}
   else if(fmt===0x7f){b=a[p+i*3];g=a[p+i*3+1];r=a[p+i*3+2]}
   else {val=u16(a,p+i*2);
    if(fmt===0x78){[r,g,b]=rgb565(val)}
    else if(fmt===0x7e){alpha=val&0x8000?255:0;r=((val>>10)&31)*255/31|0;g=((val>>5)&31)*255/31|0;b=(val&31)*255/31|0}
    else if(fmt===0x6d){alpha=((val>>12)&15)*17;r=((val>>8)&15)*17;g=((val>>4)&15)*17;b=(val&15)*17}
    else throw Error(`Unsupported EA FSH texture format 0x${fmt.toString(16)}`);
   }
   out.set([r,g,b,alpha],i*4);
  }
  return {w,h,rgba:out};
 }
 const cv=(w,h)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return c};
 function asCanvas(image){const c=cv(image.w,image.h);c.getContext('2d').putImageData(new ImageData(image.rgba,image.w,image.h),0,0);return c}
 function rect(a,i){return {x:a[i],y:a[i+1],w:a[i+2],h:a[i+3]}}
 function placement(t){const off=t.off+32+fullMipSize(t),n=44;ensure(off+n*4<=t.off+t.len,'missing legacy number placement');
  const vals=Array.from({length:n},(_,i)=>u32(t.bytes,off+4*i));
  return {bl:rect(vals,16),bc:rect(vals,20),br:rect(vals,12),fl:rect(vals,32),fc:rect(vals,36),fr:rect(vals,28)};
 }
 // NBA Live 07/08 stores number UV registration in the linked 0x7C
 // metadata chunk of the base texture0:buni resource. It is not a
 // flat 32-dword array following the image mipmaps (that was a preview hack).
 function latePlacement(t){
  const bytes=t.bytes, limit=t.off+t.len;
  const signed32=o=>u32(bytes,o)|0;
  const pair=o=>{ensure(o>=t.off&&o+8<=limit,'number metadata pair out of range');return [signed32(o),signed32(o+4)]};
  let chunk=t.off,visited=new Set(),metadata=-1,chunkLength=0;
  for(let i=0;i<64;i++){
   ensure(chunk>=t.off&&chunk+8<=limit,'invalid linked FSH chunk');
   ensure(!visited.has(chunk),'cyclic FSH chunk chain');visited.add(chunk);
   const kind=u32(bytes,chunk),next=u32(bytes,chunk+4);
   if((kind&255)===0x7c){metadata=chunk;chunkLength=next||limit-chunk;break;}
   if(next===0)break;
   ensure(next>=8&&chunk+next>chunk&&chunk+next<limit,'invalid FSH chunk offset');
   chunk+=next;
  }
  ensure(metadata>=0,'NBA Live 07/08 buni 0x7C number metadata not found');
  ensure(chunkLength>=0x20&&metadata+chunkLength<=limit,'invalid number metadata chunk length');
  const d=u32(bytes,metadata+8),index=u32(bytes,metadata+0x18);
  // The documented native accessors were verified for I=2. Do not
  // silently interpret unknown record indexes as the same layout.
  ensure(index===2,'unsupported number metadata index '+index+' (expected 2)');
  const get=offset=>{
   const rel=d+index*offset;
   ensure(Number.isSafeInteger(rel)&&rel>=0&&rel+8<=chunkLength,'number metadata record exceeds chunk');
   return pair(metadata+rel);
  };
  const [bw,bh]=get(4),[fw,fh]=get(28),[fx,fy]=get(32),[bx,by]=get(8);
  ensure([bx,by,fx,fy,bw,bh,fw,fh].every(Number.isFinite),'invalid number position');
  ensure(bw>0&&bh>0&&fw>0&&fh>0&&bw<=4096&&bh<=4096&&fw<=4096&&fh<=4096,
   'invalid jersey number reference dimensions');
  const W=t.w,H=t.h,special=(bytes[t.off+3]&1)!==0;
  const effectiveH=special?H*2/3:H;
  const backScaleX=W/128,backScaleY=special?2*H/192:H/64;
  const frontScaleX=backScaleX*(bw/fw),frontScaleY=backScaleY*(bh/fh);
  const backOffsetX=-bx/W*backScaleX,backOffsetY=-by/effectiveH*backScaleY;
  const frontOffsetX=-fx/W*frontScaleX,frontOffsetY=-fy/effectiveH*frontScaleY;
  return {back:{x:bx,y:by,w:W/backScaleX,h:effectiveH/backScaleY},
   front:{x:fx,y:fy,w:W/frontScaleX,h:effectiveH/frontScaleY},
   uv:{frontScaleX,frontScaleY,frontOffsetX,frontOffsetY,
       backScaleX,backScaleY,backOffsetX,backOffsetY},special,index};
 }
 function compose(viv64,number,frontUsesBack=false,looseFshFiles=[]){
  // VIV provides the complete base resource set. Override only FSH members
  // whose exact filenames also exist as loose files in game/nba or game/sgsm.
  const files=readBig(fromBase64(viv64));
  const basename=s=>String(s).replace(/\\/g,'/').split('/').pop().toLowerCase();
  const memberNames=new Set(files.map(f=>basename(f.name)));
  const overrides=new Map();
  ensure(Array.isArray(looseFshFiles),'invalid loose FSH list');
  for(const file of looseFshFiles){
   const key=basename(file.name);
   ensure(memberNames.has(key),`loose FSH is not in the VIV: ${file.name}`);
   ensure(!overrides.has(key),`duplicate loose FSH override: ${file.name}`);
   const bytes=refpack(fromBase64(file.fshBase64));
   ensure(bytes.length>=16&&ascii(bytes,0,4)==='ShpF',`invalid loose FSH: ${file.name}`);
   overrides.set(key,bytes);
  }
  const parsed=files.map(f=>({name:f.name,entries:readFsh(overrides.get(basename(f.name))||f.bytes)}));
  const all=parsed.flatMap(f=>f.entries);const main=all.find(t=>t.name.toLowerCase().endsWith(':buni'));
  ensure(main,'missing buni texture');const unif=decodeTexture(main),canvas=asCanvas(unif),ctx=canvas.getContext('2d');
  const blet=all.find(t=>t.name.toLowerCase().endsWith(':blet'));
  const late=!parsed.some(f=>/_num\.fsh$/i.test(f.name))&&parsed.some(f=>/nbk(?:00?|[1-9]\d?)\.fsh$/i.test(f.name));
  const pos=late?latePlacement(main):placement(main),num=String(number??'0').replace(/\D/g,'').slice(0,2)||'0';
  if(late){ // NBA Live 07/08: number textures nbk0, nbk00, nbk1..99, not per-digit glyphs
   // The game's buni appears transparent in raw FSH, but is opaque on the player mesh.
   const data=ctx.getImageData(0,0,canvas.width,canvas.height);
   for(let i=3;i<data.data.length;i+=4)data.data[i]=255;ctx.putImageData(data,0,0);
   const key=num==='00'?'00':String(Number(num));
   const numbered=parsed.find(f=>f.name.toLowerCase().endsWith('nbk'+key+'.fsh'));
   const texture=numbered?.entries.find(t=>t.name.toLowerCase().endsWith(':back'));
   ensure(texture,`missing complete number ${key}`);const glyph=asCanvas(decodeTexture(texture));
   // Project the complete native 128x64 atlas using the inverse UV
   // transform. This preserves transparent padding and distinct 00 art.
   // The back rectangle's visible size comes from the atlas artwork, NOT
   // from Bw/Bh (which are reference values used in the front ratio).
   for(const dest of [pos.back,pos.front]){
    ensure([dest.x,dest.y,dest.w,dest.h].every(Number.isFinite)&&dest.w>0&&dest.h>0,
     'invalid computed 07/08 number projection');
    ctx.drawImage(glyph,0,0,glyph.width,glyph.height,dest.x,dest.y,dest.w,dest.h);
   }
  }else{ // NBA Live 05/06: independent nbk / nfr glyphs in *_num.fsh
   const digits=parsed.find(f=>f.name.toLowerCase().endsWith('_num.fsh'));
   ensure(digits,'missing *_num.fsh');
   const apply=(front)=>{
    const rects=num.length===1?[front?pos.fc:pos.bc]:front?[pos.fl,pos.fr]:[pos.bl,pos.br];
    for(let i=0;i<rects.length;i++){
     const d=num.length===1?num:num[i],prefix=front&&!frontUsesBack?'nfr':'nbk';
     // Live 06 content can still include nfr textures. Use those if present,
     // with a fallback to nbk for its supported front-uses-back behavior.
     const tex=findTexture(digits.entries,prefix+d)||findTexture(digits.entries,'nbk'+d);
     ensure(tex,`missing jersey digit ${prefix}${d}`);
     const glyph=asCanvas(decodeTexture(tex)),r=rects[i];
     // EA's legacy glyphs are already authored at their native sizes.
     ctx.drawImage(glyph,r.x,r.y,front&&frontUsesBack?r.w:glyph.width,front&&frontUsesBack?r.h:glyph.height);
    }
   };
   apply(false);apply(true);
  }
  return {jersey:canvas,letters:blet?asCanvas(decodeTexture(blet)):null,style:late?'2007/08':'2005/06'};
 }
 return {compose,readBig,readFsh,decodeTexture,fromBase64,latePlacement};
})();
