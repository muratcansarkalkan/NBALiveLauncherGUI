/* EA NBA Live PC skinned EBO renderer for the Animation/Scripter Editor.
 * Supports the verified PLAYER_NORMAL EBO v17 descriptor used by the supplied
 * player and coach models, plus ToolLib skeleton .o files.
 * Exposes window.EAModel.
 */
(() => {
  'use strict';
  const td = new TextDecoder('latin1');
  const state = { gl:null, canvas:null, program:null, models:{}, errors:[], jerseyTexture:null, letterTexture:null, flipU:true, flipV:false, morphAssets:null };
  const u8 = b => b instanceof Uint8Array ? b : new Uint8Array(b);
  const dv = b => new DataView(b.buffer,b.byteOffset,b.byteLength);
  const U16=(b,o)=>dv(b).getUint16(o,true), I32=(b,o)=>dv(b).getInt32(o,true), U32=(b,o)=>dv(b).getUint32(o,true), F32=(b,o)=>dv(b).getFloat32(o,true);
  const cstr=(b,o,n=1e9)=>{let e=o,m=Math.min(b.length,o+n);while(e<m&&b[e])e++;return td.decode(b.subarray(o,e));};

  function parseElfSkeleton(buf){
    const b=u8(buf), d=dv(b);
    if(b.length<52||b[0]!==0x7f||td.decode(b.subarray(1,4))!=='ELF'||b[4]!==1||b[5]!==1) throw new Error('Skeleton is not ELF32 little-endian.');
    const shoff=d.getUint32(0x20,true), shentsz=d.getUint16(0x2e,true), shnum=d.getUint16(0x30,true), shstr=d.getUint16(0x32,true), secs=[];
    for(let i=0;i<shnum;i++){const o=shoff+i*shentsz;secs.push({nameOff:d.getUint32(o,true),type:d.getUint32(o+4,true),off:d.getUint32(o+16,true),size:d.getUint32(o+20,true),link:d.getUint32(o+24,true),entsize:d.getUint32(o+36,true)});}
    const sst=secs[shstr], sn=b.subarray(sst.off,sst.off+sst.size); secs.forEach(s=>s.name=cstr(sn,s.nameOff));
    const ds=secs.find(s=>s.name==='.data'), sy=secs.find(s=>s.name==='.symtab'); if(!ds||!sy) throw new Error('Skeleton ELF has no .data/.symtab.');
    const str=secs[sy.link], strs=b.subarray(str.off,str.off+str.size), data=b.subarray(ds.off,ds.off+ds.size), symbols=[]; const es=sy.entsize||16;
    for(let o=sy.off;o<sy.off+sy.size;o+=es) symbols.push({name:cstr(strs,U32(b,o)),value:U32(b,o+4),info:b[o+12],shndx:U16(b,o+14)});
    const ss=symbols.find(s=>s.name==='__Skeleton:::Hips'); if(!ss) throw new Error('No __Skeleton:::Hips symbol.');
    const boneSymbols=symbols.filter(s=>s.name.startsWith('__Bone:::Hips.'));
    let count=0; for(const s of boneSymbols) count=Math.max(count,Math.floor(s.value/0x10)+1);
    const names=Array(count).fill(null); for(const s of boneSymbols){const i=Math.floor(s.value/0x10); if(i<count) names[i]=s.name.slice('__Bone:::Hips.'.length);}
    const base=ss.value+0x10; if(base+count*0x70>data.length) throw new Error('Skeleton BoneData array exceeds .data.');
    const parent=[], q=[], t=[], inv=[];
    for(let i=0;i<count;i++){
      const o=base+i*0x70; parent.push(I32(data,o+0x0c)); q.push([F32(data,o+0x10),F32(data,o+0x14),F32(data,o+0x18),F32(data,o+0x1c)]); t.push([F32(data,o+0x20),F32(data,o+0x24),F32(data,o+0x28)]);
      const raw=[];for(let j=0;j<16;j++)raw.push(F32(data,o+0x30+j*4));
      // ToolLib stores MATRIX4 transposed relative to the row-major math used here.
      const m=Array.from({length:4},(_,r)=>Array.from({length:4},(_,c)=>raw[c*4+r])); inv.push(m);
    }
    const byName=new Map(names.map((n,i)=>[n,i]));
    return {names,parent,q,t,inv,byName,count};
  }

  function validBuffer(b,o,stride){return o>0&&o+12<=b.length&&U32(b,o+4)===stride&&U32(b,o)>0&&U32(b,o)%stride===0&&U32(b,o+8)<=b.length-U32(b,o);}
  function unpackWeightBone(word){
    const bone=word&255, tmp=new ArrayBuffer(4), x=new DataView(tmp); x.setUint32(0,word&0xffffff00,true); return [x.getFloat32(0,true),bone];
  }
  function stripTriangles(strip,vc){const out=[];for(let i=2;i<strip.length;i++){let a=strip[i-2],bb=strip[i-1],c=strip[i];if(a===bb||bb===c||a===c||a>=vc||bb>=vc||c>=vc)continue;if(i&1){const x=a;a=bb;bb=x;}out.push(a,bb,c);}return new Uint16Array(out);}
  function materialColor(mesh,mat,kind){
    const s=(mesh+' '+mat).toLowerCase();
    if(s.includes('head')||s.includes('hand')||s.includes('arm')||s.includes('leg')||s.includes('bhnd')) return [0.72,0.52,0.40,1];
    if(s.includes('shoe')) return [0.16,0.17,0.19,1];
    if(kind==='coach'||s.includes('suit')) return [0.34,0.36,0.39,1];
    if(s.includes('jersey')||s.includes('short')||s.includes('buni')) return [0.28,0.32,0.58,1];
    return [0.56,0.58,0.62,1];
  }
  function visibleMesh(name){
    const n=name.toLowerCase();
    if(n.includes('hifive')||n.includes('palm')||n.includes('point')) return false;
    if(n.includes('historicshorts')) return false;
    return true;
  }
  function findBackMap(b,vc,dataPtr,bufferHeader){
    for(let o=0;o+24<=b.length;o+=4){
      if(U32(b,o+4)!==1||U32(b,o+8)!==vc||U32(b,o+12)!==dataPtr||U32(b,o+20)!==bufferHeader) continue;
      const sourceLength=U32(b,o), mapPtr=U32(b,o+16);
      if(sourceLength<1||sourceLength>10000||mapPtr<=0||mapPtr+vc*2>b.length) continue;
      const map=new Uint16Array(vc);let ok=true;
      for(let i=0;i<vc;i++){map[i]=U16(b,mapPtr+i*2);if(map[i]>=sourceLength){ok=false;break;}}
      if(ok)return {sourceLength,map};
    }
    const map=new Uint16Array(vc);for(let i=0;i<vc;i++)map[i]=i;
    return {sourceLength:vc,map};
  }
  function parseEbo(buf,kind='player'){
    const b=u8(buf); if(b.length<0x60||td.decode(b.subarray(0,4))!=='EBO\0'||U32(b,4)!==17) throw new Error('Expected NBA Live PC EBO v17.');
    const meshTable=U32(b,28), stringTable=U32(b,32), meshCount=U16(b,42), batches=[];
    for(let mi=0;mi<meshCount;mi++){
      const e=meshTable+mi*12, nameOff=U32(b,e+4), rel=I32(b,e+8), mo=e+8+rel, mesh=cstr(b,stringTable+nameOff); if(!visibleMesh(mesh)) continue;
      const bc=U32(b,mo+12), bt=U32(b,mo+16);
      for(let bi=0;bi<bc;bi++){
        const desc=U32(b,bt+bi*48+12); if(desc+68>b.length) continue; const x=Array.from({length:17},(_,i)=>U32(b,desc+i*4));
        // Verified PLAYER_NORMAL layout A.
        if(!validBuffer(b,x[4],12)||!validBuffer(b,x[5],12)||!validBuffer(b,x[7],8)||!validBuffer(b,x[8],2)) continue;
        const posSize=U32(b,x[4]), vc=posSize/12, pp=U32(b,x[4]+8), np=U32(b,x[5]+8), ip=U32(b,x[8]+8), ic=U32(b,x[8])/2;
        const palCount=x[2], palPtr=x[3], selPtr=x[6]; if(!(palCount>0&&palCount<2048&&palPtr+palCount*16<=b.length&&selPtr+vc*2<=b.length)) continue;
        const pos=new Float32Array(vc*3), nor=new Float32Array(vc*3), uv=new Float32Array(vc*2), sel=new Uint16Array(vc);
        const uvp=U32(b,x[7]+8);for(let i=0;i<vc*3;i++){pos[i]=F32(b,pp+i*4);nor[i]=F32(b,np+i*4);}for(let i=0;i<vc*2;i++)uv[i]=F32(b,uvp+i*4);for(let i=0;i<vc;i++)sel[i]=U16(b,selPtr+i*2);
        const palette=[]; for(let p=0;p<palCount;p++){const inf=[];for(let j=0;j<4;j++){const [w,bone]=unpackWeightBone(U32(b,palPtr+p*16+j*4));if(Math.abs(w)>1e-6)inf.push([w,bone]);}palette.push(inf);}
        const strip=new Uint16Array(ic);for(let i=0;i<ic;i++)strip[i]=U16(b,ip+i*2); const indices=stripTriangles(strip,vc);
        let mat=''; try{const ro=U32(b,desc+64); if(ro%2===0)mat=cstr(b,stringTable+ro,64);}catch(_e){}
        const coordMap=findBackMap(b,vc,pp,x[4]),uvMap=findBackMap(b,vc,uvp,x[7]);
        const ml=mat.toLowerCase(),mn=mesh.toLowerCase();
        const textureKind=(ml==='buni'||mn.includes('jersey')||mn.includes('shorts'))?'jersey':(ml==='blet'||mn.includes('names'))?'letters':'';
        batches.push({mesh,batch:bi,material:mat,basePos:new Float32Array(pos),origPos:new Float32Array(pos),baseNor:nor,uv:new Float32Array(uv),origUV:new Float32Array(uv),coordMap,uvMap,selectors:sel,palette,indices,color:materialColor(mesh,mat,kind),textureKind,workPos:new Float32Array(pos.length),workNor:new Float32Array(nor.length),gpu:null});
      }
    }
    if(!batches.length) throw new Error('No supported skinned PLAYER_NORMAL Geometry found in EBO.');
    return {kind,batches,vertexCount:batches.reduce((n,x)=>n+x.basePos.length/3,0),triangleCount:batches.reduce((n,x)=>n+x.indices.length/3,0)};
  }


  function parseMorphEbo(buf){
    const b=u8(buf);if(b.length<0x60||td.decode(b.subarray(0,4))!=='EBO\0'||U32(b,4)!==17)throw new Error('Expected morph EBO v17.');
    const meshTable=U32(b,28),stringTable=U32(b,32),meshCount=U16(b,42),out={};
    function decodeStream(sh,nm){
      const fixed=b[sh+11],len=U32(b,sh+12),ptr=U32(b,sh+16),run=U32(b,sh+20);
      if(fixed!==0||ptr<=0||ptr+len>b.length||len%4)return null;
      const vals=new Float32Array(len/4);for(let i=0;i<vals.length;i++)vals[i]=F32(b,ptr+i*4);
      if(!run)return {components:(nm==='uv'?2:3),data:vals};
      if(run<4||run>b.length)return null;const rlen=U32(b,run-4);if(run+rlen>b.length)return null;
      const dense=[],a=vals;let pi=0;
      for(let k=0;k<rlen;k++){
        const ins=b[run+k];
        if(ins&0x80){const n=(ins&0x7f)+1;for(let j=0;j<n&&pi<a.length;j++)dense.push(a[pi++]);}
        else{for(let j=0;j<ins;j++)dense.push(0);if(pi<a.length)dense.push(a[pi++]);}
      }
      if(pi!==a.length)throw new Error(`Morph ${nm} sparse stream consumed ${pi}/${a.length} values.`);
      return {components:(nm==='uv'?2:3),data:new Float32Array(dense)};
    }
    for(let mi=0;mi<meshCount;mi++){
      const e=meshTable+mi*12,nameOff=U32(b,e+4),rel=I32(b,e+8),mo=e+8+rel,raw=cstr(b,stringTable+nameOff),target=raw.endsWith('_morphs')?raw.slice(0,-7):raw;
      const n=U32(b,mo+8),streams={};
      for(let si=0;si<n;si++){const sh=U32(b,mo+12+si*4);if(sh<=0||sh+40>b.length)continue;const nm=cstr(b,stringTable+U32(b,sh));if(!['coord','normal','uv'].includes(nm))continue;const st=decodeStream(sh,nm);if(st)streams[nm]=st;}
      if(Object.keys(streams).length)out[target]=streams;
    }
    return out;
  }
  function loadMorphAssets(assets){
    const parsed={necks:{},letterU:{},letterV:{}};
    if(!assets){state.morphAssets=parsed;return parsed;}
    for(const [k,v] of Object.entries(assets.necks||{}))parsed.necks[k]=parseMorphEbo(fromB64(v));
    for(const [k,v] of Object.entries(assets.letterU||{}))parsed.letterU[k]=parseMorphEbo(fromB64(v));
    for(const [k,v] of Object.entries(assets.letterV||{}))parsed.letterV[k]=parseMorphEbo(fromB64(v));
    state.morphAssets=parsed;return parsed;
  }
  function applyOneMorph(model,asset,weight,meshFilter=null){
    if(!asset||Math.abs(weight)<1e-8)return;
    for(const [mesh,streams] of Object.entries(asset)){
      if(meshFilter&&mesh!==meshFilter)continue;
      for(const batch of model.mesh.batches){
        if(batch.mesh!==mesh)continue;
        const cs=streams.coord;if(cs){
          const d=cs.data,m=batch.coordMap.map,src=batch.coordMap.sourceLength;
          if(d.length>=src*3)for(let i=0;i<m.length;i++){const q=m[i]*3,o=i*3;batch.basePos[o]+=d[q]*weight;batch.basePos[o+1]+=d[q+1]*weight;batch.basePos[o+2]+=d[q+2]*weight;}
        }
        const us=streams.uv;if(us){
          const d=us.data,m=batch.uvMap.map,src=batch.uvMap.sourceLength;
          if(d.length>=src*2)for(let i=0;i<m.length;i++){const q=m[i]*2,o=i*2;batch.uv[o]+=d[q]*weight;batch.uv[o+1]+=d[q+1]*weight;}
        }
      }
    }
  }
  // blet is a 15-column x 2-row glyph atlas:
  // row 0: A..O
  // row 1: P..Z, -, ., ', blank
  const BLET_COLUMNS=15;
  const BLET_ROWS=2;
  const BLET_CHARS=[
    'A','B','C','D','E','F','G','H','I','J','K','L','M','N','O',
    'P','Q','R','S','T','U','V','W','X','Y','Z','-','.','\'',' '
  ];
  function glyphIndex(ch){
    ch=String(ch||' ').toUpperCase();
    const i=BLET_CHARS.indexOf(ch);
    return i>=0?i:29;
  }
  function nameSetup(name,style){
    name=String(name||'').toUpperCase().replace(/[^A-Z .'\-]/g,'').slice(0,12);
    if(!name)return {mesh:'',slots:[]};
    const even=(name.length%2)===0,max=even?12:11,kind=even?'zeven':'zodd',shape=(String(style||'curved').toLowerCase()==='straight')?'Straight':'Curved';
    const mesh=`${kind}Names${shape}Shape`,chars=Array(max).fill(' '),start=Math.max(0,Math.floor((max-name.length)/2));
    // EA's name slots run right-to-left when the back of the jersey is viewed.
    // Reverse the typed text while assigning slots so the rendered name reads
    // normally from left to right.
    for(let i=0;i<name.length&&start+i<max;i++)chars[start+i]=name[name.length-1-i];
    return {mesh,slots:chars};
  }
  function prepareMorphs(model,opt){
    for(const b of model.mesh.batches){b.basePos.set(b.origPos);b.uv.set(b.origUV);}
    const ma=state.morphAssets;if(!ma)return '';
    const neck=String(opt.neck||'default').toLowerCase();if(neck!=='default'&&ma.necks[neck])applyOneMorph(model,ma.necks[neck],1);
    const ns=nameSetup(opt.playerName||'',opt.nameStyle||'curved');
    if(ns.mesh){
      for(let i=0;i<ns.slots.length;i++){
        const gi=glyphIndex(ns.slots[i]);
        const u=(gi%BLET_COLUMNS)/BLET_COLUMNS;
        const v=-(Math.floor(gi/BLET_COLUMNS)/BLET_ROWS);
        if(ma.letterU[String(i)])applyOneMorph(model,ma.letterU[String(i)],u,ns.mesh);
        if(ma.letterV[String(i)])applyOneMorph(model,ma.letterV[String(i)],v,ns.mesh);
      }
    }
    return ns.mesh;
  }

  function qmat(q){const [x,y,z,w]=q,xx=x*x,yy=y*y,zz=z*z,xy=x*y,xz=x*z,yz=y*z,wx=w*x,wy=w*y,wz=w*z;return [[1-2*(yy+zz),2*(xy-wz),2*(xz+wy),0],[2*(xy+wz),1-2*(xx+zz),2*(yz-wx),0],[2*(xz-wy),2*(yz+wx),1-2*(xx+yy),0],[0,0,0,1]];}
  function T(v){return [[1,0,0,v[0]],[0,1,0,v[1]],[0,0,1,v[2]],[0,0,0,1]];}
  function mm(a,b){const r=Array.from({length:4},()=>[0,0,0,0]);for(let i=0;i<4;i++)for(let j=0;j<4;j++)r[i][j]=a[i][0]*b[0][j]+a[i][1]*b[1][j]+a[i][2]*b[2][j]+a[i][3]*b[3][j];return r;}
  function mvp(m,p){return [m[0][0]*p[0]+m[0][1]*p[1]+m[0][2]*p[2]+m[0][3],m[1][0]*p[0]+m[1][1]*p[1]+m[1][2]*p[2]+m[1][3],m[2][0]*p[0]+m[2][1]*p[1]+m[2][2]*p[2]+m[2][3]];}
  function mvn(m,p){return [m[0][0]*p[0]+m[0][1]*p[1]+m[0][2]*p[2],m[1][0]*p[0]+m[1][1]*p[1]+m[1][2]*p[2],m[2][0]*p[0]+m[2][1]*p[1]+m[2][2]*p[2]];}
  function norm(v){const n=Math.hypot(v[0],v[1],v[2])||1;return [v[0]/n,v[1]/n,v[2]/n];}
  function trackVec(track,frame,width){if(!track||!track.v)return null;const f=Math.min(Math.max(0,frame|0),(track.frames||1)-1),o=f*width;return Array.from(track.v.slice(o,o+width));}
  function currentMatrices(model,cur,frame,viewerNames,off){
    const s=model.skeleton, lq=s.q.map(q=>q.slice()), lt=s.t.map(t=>t.slice());
    if(cur&&cur.rot) for(const tr of cur.rot){const ff=Math.min(frame,tr.frames-1),nb=tr.bones.length;for(let i=0;i<nb;i++){const vn=viewerNames[tr.bones[i]];const bi=s.byName.get(vn);if(bi===undefined)continue;const o=(ff*nb+i)*4;lq[bi]=[tr.q[o],tr.q[o+1],tr.q[o+2],tr.q[o+3]];}}
    const rv=trackVec(cur&&cur.root,frame,3)||[0,0,s.t[0][1]||3.773]; lt[0]=[0,0,rv[2]];
    const g=[];for(let i=0;i<s.count;i++){const loc=mm(T(lt[i]),qmat(lq[i]));g[i]=s.parent[i]<0?loc:mm(g[s.parent[i]],loc);}
    const skin=g.map((x,i)=>mm(x,s.inv[i]));
    const fv=trackVec(cur&&cur.facing,frame,1), h=(off&&off.h||0), a=((fv?fv[0]:0)+h)*Math.PI/180, ca=Math.cos(a),sa=Math.sin(a),hr=h*Math.PI/180,hc=Math.cos(hr),hs=Math.sin(hr);
    const ox=(off&&off.x||0)+hc*rv[0]-hs*rv[1], oy=(off&&off.y||0)+hs*rv[0]+hc*rv[1];
    return {skin,ca,sa,ox,oy};
  }
  function skinBatch(batch,mats){
    const bp=batch.basePos,bn=batch.baseNor,wp=batch.workPos,wn=batch.workNor;
    for(let i=0;i<batch.selectors.length;i++){
      const inf=batch.palette[batch.selectors[i]]||[], p=[bp[i*3],bp[i*3+1],bp[i*3+2]], n=[bn[i*3],bn[i*3+1],bn[i*3+2]]; let x=0,y=0,z=0,nx=0,ny=0,nz=0,sw=0;
      for(const [w,bone] of inf){const m=mats.skin[bone];if(!m)continue;const v=mvp(m,p),q=mvn(m,n);x+=v[0]*w;y+=v[1]*w;z+=v[2]*w;nx+=q[0]*w;ny+=q[1]*w;nz+=q[2]*w;sw+=w;}
      if(sw<1e-5){x=p[0];y=p[1];z=p[2];nx=n[0];ny=n[1];nz=n[2];}
      const X=mats.ca*x-mats.sa*y+mats.ox, Y=mats.sa*x+mats.ca*y+mats.oy, NX=mats.ca*nx-mats.sa*ny, NY=mats.sa*nx+mats.ca*ny, nn=norm([NX,NY,nz]);
      wp[i*3]=X;wp[i*3+1]=Y;wp[i*3+2]=z;wn[i*3]=nn[0];wn[i*3+1]=nn[1];wn[i*3+2]=nn[2];
    }
  }

  function shader(gl,type,src){const s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw new Error(gl.getShaderInfoLog(s));return s;}
  function init(canvas){
    const gl=canvas.getContext('webgl',{alpha:true,antialias:true,premultipliedAlpha:false});if(!gl)throw new Error('WebGL is unavailable.');
    const vs=`attribute vec3 aPos;attribute vec3 aNormal;attribute vec2 aUV;
uniform float uYaw,uPitch,uDist,uW,uH,uFocal,uUseAuth,uAuthFocal;
uniform vec2 uCam;
uniform vec3 uEye,uRight,uUp,uForward;
varying float vL;varying vec2 vUV;
void main(){
  float x1,y2,z2;
  vec3 nn;
  if(uUseAuth>0.5){
    vec3 rel=aPos-uEye;
    x1=dot(rel,uRight);y2=dot(rel,uUp);z2=dot(rel,uForward);
    nn=vec3(dot(aNormal,uRight),dot(aNormal,uUp),dot(aNormal,uForward));
  }else{
    float cy=cos(uYaw),sy=sin(uYaw),cp=cos(uPitch),sp=sin(uPitch);
    float x=aPos.x-uCam.x,y=aPos.z-3.0,z=-(aPos.y-uCam.y);
    x1=cy*x-sy*z;float z1=sy*x+cy*z;
    y2=cp*y-sp*z1;z2=sp*y+cp*z1+uDist;
    float nx=cy*aNormal.x+sy*aNormal.y;
    float nz=-sy*aNormal.x+cy*aNormal.y;
    float ny=cp*aNormal.z+sp*nz;
    nn=vec3(nx,ny,nz);
  }
  z2=max(z2,0.05);
  vec3 nnn=normalize(nn);
  vL=0.42+0.58*max(0.0,nnn.z*0.45+nnn.y*0.75+0.35);
  float focal=(uUseAuth>0.5?uAuthFocal:uFocal);
  float ndcx=x1/z2*(2.0*focal/uW);
  float ndcy=y2/z2*(2.0*focal/uH)+(uUseAuth>0.5?0.0:-0.04);
  float ndcz=clamp((z2-0.1)/80.0*2.0-1.0,-1.0,1.0);
  vUV=aUV;gl_Position=vec4(ndcx,ndcy,ndcz,1.0);
}`;
    const fs=`precision mediump float;
uniform vec4 uColor;
uniform sampler2D uTex;
uniform float uUseTex,uFlipU,uFlipV,uTexKind;
varying float vL;
varying vec2 vUV;
void main(){
  vec4 base=uColor;
  if(uUseTex>0.5){
    vec2 uv=vUV;
    if(uFlipU>0.5 && uTexKind<1.5){
      // buni: mirror U inside each 0.5-wide half. This fixes EA's U
      // orientation without swapping the front and back atlas regions.
      uv.x=(vUV.x<0.5)?(0.5-vUV.x):(1.5-vUV.x);
    }
    if(uTexKind>1.5){
      // blet: 15 columns x 2 rows. The letter morph has already moved the
      // slot into the selected character cell. Mirror only inside that cell;
      // never mirror the whole atlas or it would select another character.
      float cellX=floor(uv.x*15.0);
      float localU=fract(uv.x*15.0);
      uv.x=(cellX+(1.0-localU))/15.0;
    }
    if(uFlipV>0.5) uv.y=1.0-vUV.y;
    base=texture2D(uTex,uv);
  }
  if(base.a<0.01) discard;
  gl_FragColor=vec4(base.rgb*vL,base.a);
}`;
    const p=gl.createProgram();gl.attachShader(p,shader(gl,gl.VERTEX_SHADER,vs));gl.attachShader(p,shader(gl,gl.FRAGMENT_SHADER,fs));gl.linkProgram(p);if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw new Error(gl.getProgramInfoLog(p));
    state.gl=gl;state.canvas=canvas;state.program=p;state.loc={pos:gl.getAttribLocation(p,'aPos'),nor:gl.getAttribLocation(p,'aNormal'),uv:gl.getAttribLocation(p,'aUV'),yaw:gl.getUniformLocation(p,'uYaw'),pitch:gl.getUniformLocation(p,'uPitch'),dist:gl.getUniformLocation(p,'uDist'),w:gl.getUniformLocation(p,'uW'),h:gl.getUniformLocation(p,'uH'),focal:gl.getUniformLocation(p,'uFocal'),cam:gl.getUniformLocation(p,'uCam'),useAuth:gl.getUniformLocation(p,'uUseAuth'),authFocal:gl.getUniformLocation(p,'uAuthFocal'),eye:gl.getUniformLocation(p,'uEye'),right:gl.getUniformLocation(p,'uRight'),up:gl.getUniformLocation(p,'uUp'),forward:gl.getUniformLocation(p,'uForward'),color:gl.getUniformLocation(p,'uColor'),tex:gl.getUniformLocation(p,'uTex'),useTex:gl.getUniformLocation(p,'uUseTex'),flipU:gl.getUniformLocation(p,'uFlipU'),flipV:gl.getUniformLocation(p,'uFlipV'),texKind:gl.getUniformLocation(p,'uTexKind')};state.jerseyTexture=null;state.letterTexture=null;state.flipU=true;state.flipV=false;
    gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);gl.disable(gl.CULL_FACE);gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);return true;
  }
  function releaseGpu(model){if(!state.gl||!model)return;for(const b of model.mesh.batches)if(b.gpu){state.gl.deleteBuffer(b.gpu.pos);state.gl.deleteBuffer(b.gpu.nor);state.gl.deleteBuffer(b.gpu.uv);state.gl.deleteBuffer(b.gpu.idx);b.gpu=null;}}
  function loadPair(kind,eboBuf,skelBuf){const old=state.models[kind];if(old)releaseGpu(old);const mesh=parseEbo(eboBuf,kind),skeleton=parseElfSkeleton(skelBuf);let maxBone=-1;for(const b of mesh.batches)for(const p of b.palette)for(const x of p)maxBone=Math.max(maxBone,x[1]);if(maxBone>=skeleton.count)throw new Error(`${kind} EBO references bone ${maxBone}, skeleton has ${skeleton.count} bones.`);const model={kind,mesh,skeleton};state.models[kind]=model;return {kind,bones:skeleton.count,vertices:mesh.vertexCount,triangles:mesh.triangleCount,batches:mesh.batches.length};}
  function fromB64(s){const bin=atob(s),a=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)a[i]=bin.charCodeAt(i);return a.buffer;}
  function loadEmbedded(assets){const out={};if(!assets)return out;for(const kind of ['player','coach'])if(assets[kind])out[kind]=loadPair(kind,fromB64(assets[kind].ebo),fromB64(assets[kind].skeleton));return out;}
  function gpuBatch(b){const gl=state.gl;if(b.gpu)return b.gpu;const g={pos:gl.createBuffer(),nor:gl.createBuffer(),uv:gl.createBuffer(),idx:gl.createBuffer()};gl.bindBuffer(gl.ARRAY_BUFFER,g.uv);gl.bufferData(gl.ARRAY_BUFFER,b.uv,gl.DYNAMIC_DRAW);gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,g.idx);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,b.indices,gl.STATIC_DRAW);b.gpu=g;return g;}
  function kindFor(name){return String(name||'').toLowerCase().includes('coach')?'coach':'player';}
  function makeTexture(img,old){const gl=state.gl;if(!gl)return null;if(old)gl.deleteTexture(old);const t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,img);return t;}
  function setJerseyImage(img){state.jerseyTexture=makeTexture(img,state.jerseyTexture);return !!state.jerseyTexture;}
  function setLetterImage(img){state.letterTexture=makeTexture(img,state.letterTexture);return !!state.letterTexture;}
  function setFlipU(v){state.flipU=!!v;}
  function setFlipV(v){state.flipV=!!v;}
  function render(actors,opt){
    if(!state.gl||!state.canvas)return false;const gl=state.gl,cv=state.canvas,dpr=devicePixelRatio||1,W=cv.clientWidth,H=cv.clientHeight;if(W<=1||H<=1)return false;const ww=Math.round(W*dpr),hh=Math.round(H*dpr);if(cv.width!==ww||cv.height!==hh){cv.width=ww;cv.height=hh;}gl.viewport(0,0,ww,hh);gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.useProgram(state.program);
    gl.uniform1f(state.loc.yaw,opt.yaw);gl.uniform1f(state.loc.pitch,opt.pitch);gl.uniform1f(state.loc.dist,opt.dist);gl.uniform1f(state.loc.w,W);gl.uniform1f(state.loc.h,H);gl.uniform1f(state.loc.focal,Math.min(W,H)*1.35);gl.uniform2f(state.loc.cam,opt.cam[0],opt.cam[1]);
    const ac=opt.authoredCamera||null;gl.uniform1f(state.loc.useAuth,ac?1:0);gl.uniform1f(state.loc.authFocal,ac?ac.focal:Math.min(W,H)*1.35);
    if(ac){gl.uniform3fv(state.loc.eye,ac.eye);gl.uniform3fv(state.loc.right,ac.right);gl.uniform3fv(state.loc.up,ac.up);gl.uniform3fv(state.loc.forward,ac.forward);}
    let drawn=0;for(const a of actors){const model=state.models[kindFor(a.name)];if(!model)continue;const nameMesh=prepareMorphs(model,opt||{});const mats=currentMatrices(model,a.cur,Math.min(opt.frame,a.cur.frames-1),opt.viewerNames,a.off||{x:0,y:0,h:0});for(const b of model.mesh.batches){const isName=/Names(?:Curved|Straight)Shape$/i.test(b.mesh);if(isName&&b.mesh!==nameMesh)continue;skinBatch(b,mats);const g=gpuBatch(b);gl.bindBuffer(gl.ARRAY_BUFFER,g.pos);gl.bufferData(gl.ARRAY_BUFFER,b.workPos,gl.DYNAMIC_DRAW);gl.enableVertexAttribArray(state.loc.pos);gl.vertexAttribPointer(state.loc.pos,3,gl.FLOAT,false,0,0);gl.bindBuffer(gl.ARRAY_BUFFER,g.nor);gl.bufferData(gl.ARRAY_BUFFER,b.workNor,gl.DYNAMIC_DRAW);gl.enableVertexAttribArray(state.loc.nor);gl.vertexAttribPointer(state.loc.nor,3,gl.FLOAT,false,0,0);gl.bindBuffer(gl.ARRAY_BUFFER,g.uv);gl.bufferData(gl.ARRAY_BUFFER,b.uv,gl.DYNAMIC_DRAW);gl.enableVertexAttribArray(state.loc.uv);gl.vertexAttribPointer(state.loc.uv,2,gl.FLOAT,false,0,0);gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,g.idx);gl.uniform4fv(state.loc.color,b.color);const tex=b.textureKind==='jersey'?state.jerseyTexture:b.textureKind==='letters'?state.letterTexture:null;const useTex=!!tex;gl.uniform1f(state.loc.useTex,useTex?1:0);gl.uniform1f(state.loc.flipU,state.flipU?1:0);gl.uniform1f(state.loc.flipV,state.flipV?1:0);gl.uniform1f(state.loc.texKind,b.textureKind==='jersey'?1:(b.textureKind==='letters'?2:0));if(useTex){gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,tex);gl.uniform1i(state.loc.tex,0);}gl.drawElements(gl.TRIANGLES,b.indices.length,gl.UNSIGNED_SHORT,0);drawn+=b.indices.length/3;}}
    return drawn>0;
  }
  function ready(){return !!state.gl&&!!state.models.player;}
  function info(){const o={};for(const [k,m] of Object.entries(state.models))o[k]={bones:m.skeleton.count,vertices:m.mesh.vertexCount,triangles:m.mesh.triangleCount,batches:m.mesh.batches.length};return o;}
  window.EAModel={init,loadPair,loadEmbedded,loadMorphAssets,render,ready,info,parseEbo,parseElfSkeleton,parseMorphEbo,setJerseyImage,setLetterImage,setFlipU,setFlipV};
})();
