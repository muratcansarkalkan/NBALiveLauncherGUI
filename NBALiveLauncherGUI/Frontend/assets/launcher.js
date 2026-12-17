

'use strict';
// Self-contained UI prototype. Team and roster records below are illustrative placeholders.
let TEAMS=[
 {id:'BOS',city:'Boston',name:'Celtics',c1:'#007a33',c2:'#ba9653',short:'BOSTON', roster:[['PG','J. Holiday',86],['SG','D. White',85],['SF','J. Brown',89],['PF','J. Tatum',95],['C','K. Porzingis',87]]},
 {id:'LAL',city:'Los Angeles',name:'Lakers',c1:'#552583',c2:'#fdb927',short:'LAKERS',roster:[['PG','L. Doncic',96],['SG','A. Reaves',85],['SF','R. Hachimura',79],['PF','L. James',94],['C','D. Ayton',82]]},
 {id:'NYK',city:'New York',name:'Knicks',c1:'#006bb6',c2:'#f58426',short:'NEW YORK',roster:[['PG','J. Brunson',93],['SG','M. Bridges',85],['SF','O. Anunoby',86],['PF','J. Hart',84],['C','K. Towns',91]]},
 {id:'SAS',city:'San Antonio',name:'Spurs',c1:'#7a878d',c2:'#101820',short:'SPURS',roster:[['PG','D. Fox',89],['SG','S. Castle',83],['SF','D. Vassell',83],['PF','H. Barnes',78],['C','V. Wembanyama',95]]},
 {id:'CHI',city:'Chicago',name:'Bulls',c1:'#ce1141',c2:'#151515',short:'BULLS',roster:[['PG','J. Giddey',84],['SG','C. White',85],['SF','I. Okoro',78],['PF','P. Williams',77],['C','N. Vucevic',84]]},
 {id:'OKC',city:'Oklahoma City',name:'Thunder',c1:'#007ac1',c2:'#ef3b24',short:'THUNDER',roster:[['PG','S. Gilgeous-Alexander',97],['SG','L. Dort',83],['SF','J. Williams',90],['PF','C. Holmgren',88],['C','I. Hartenstein',84]]},
 {id:'MIA',city:'Miami',name:'Heat',c1:'#98002e',c2:'#f9a01b',short:'MIAMI',roster:[['PG','T. Rozier',79],['SG','T. Herro',87],['SF','A. Wiggins',82],['PF','N. Jovic',78],['C','B. Adebayo',89]]},
 {id:'DET',city:'Detroit',name:'Pistons',c1:'#c8102e',c2:'#1d42ba',short:'DETROIT',roster:[['PG','C. Cunningham',91],['SG','J. Ivey',82],['SF','A. Thompson',84],['PF','T. Harris',80],['C','J. Duren',84]]}
];
const $=id=>document.getElementById(id);
const byTeam=id=>TEAMS.find(t=>t.id===id)||TEAMS[0];
const fullName=t=>t.displayName||[t.city,t.name].filter(Boolean).join(' ');
const POS=['C','PF','SF','SG','PG']; // players.dbf ROSTERPOS 0..4
const GAME_LABELS={'2005':'NBA LIVE 2005','2006':'NBA LIVE 06','2007':'NBA LIVE 07','2008':'NBA LIVE 08'};
const ZONES=['away','neutral','home'];
let nativeConnected=false;
let VENUES=[
  {id:'BOS',label:'Boston — Home Arena'},
  {id:'LAL',label:'Los Angeles — Home Arena'},
  {id:'NYK',label:'New York — Madison Square Garden'},
  {id:'SAS',label:'San Antonio — Home Arena'},
  {id:'CHI',label:'Chicago — United Center'},
  {id:'OKC',label:'Oklahoma City — Home Arena'},
  {id:'MIA',label:'Miami — Home Arena'},
  {id:'DET',label:'Detroit — Home Arena'}
];
const state={theme:'edition',screen:'title',game:null,assignment:{keyboard:'away',gamepad:'neutral'},selected:{left:0,right:0},rosters:{}};
const nativeCatalog={game:null,loaded:false,teams:[],jerseys:[],players:[],locations:[],error:''};
// Installed presentation directories are enumerated natively per game. Empty
// selection deliberately disables [OVERLAY] CUSTOM_OVERLAY at launch.
let presentationCatalogGame=null;
let transitionRequestSerial=0;
const transitionTheme={game:null,name:'',enabled:true,exists:false,expected:'missing',busy:false,ticket:0};
function resetThemeTransitionUi(){
 const sel=$('themeTransitions'),save=$('saveThemeTransitions'),status=$('themeTransitionStatus');
 if(sel){sel.disabled=true;sel.value='1';}
 if(save)save.disabled=true;
 if(status)status.textContent='Select a custom package to inspect its transition.ini.';
 transitionTheme.game=state.game;transitionTheme.name='';transitionTheme.exists=false;
 transitionTheme.expected='missing';transitionTheme.enabled=true;transitionTheme.busy=false;
 transitionTheme.ticket=++transitionRequestSerial;
 if($('themeTransitionOptionsBtn'))$('themeTransitionOptionsBtn').disabled=!$('presentationPackage')?.value;
}
function updateGlobalTransitionHint(){
 const hint=$('globalTransitionStatus');if(!hint)return;
 const raw=gfxIni.game===state.game&&gfxIni.dirty.has('DISABLE_TRANSITIONS')?gfxIni.draft.DISABLE_TRANSITIONS:
    (nativeIniGame===state.game?nativeIniSections?.OVERLAY?.DISABLE_TRANSITIONS:undefined);
 const disabled=raw==='1';
 hint.textContent=disabled?'Global transitions: disabled in main.ini. Theme settings cannot override this.':
    'Global transitions: enabled (default). Edit [OVERLAY] DISABLE_TRANSITIONS in Settings → In-Game.';
}
function requestThemeTransitions(){
 resetThemeTransitionUi();
 const name=$('presentationPackage')?.value||'';
 if(!name)return;
 const status=$('themeTransitionStatus');
 if(!nativeConnected){if(status)status.textContent='Theme transition settings require the Windows launcher.';return;}
 transitionTheme.name=name;
 if(status)status.textContent='Reading theme transition.ini…';
 sendNative({type:'playNowTransitionConfigRead',game:state.game,theme:name,ticket:transitionTheme.ticket});
}
function receiveThemeTransitions(msg){
 if(!msg||msg.game!==state.game||msg.theme!==$('presentationPackage')?.value||
  msg.theme!==transitionTheme.name||msg.ticket!==transitionTheme.ticket)return;
 const sel=$('themeTransitions'),save=$('saveThemeTransitions'),status=$('themeTransitionStatus');
 transitionTheme.busy=false;
 if(msg.error){if(status)status.textContent='Unable to read theme transitions: '+msg.error;if(sel)sel.disabled=true;if(save)save.disabled=true;return;}
 transitionTheme.enabled=msg.enabled!==false;
 transitionTheme.exists=msg.exists===true;
 transitionTheme.expected=msg.rawValue??'missing';
 if(sel){sel.disabled=false;sel.value=transitionTheme.enabled?'1':'0';}
 if(save)save.disabled=true;
 if(status)status.textContent=msg.notice||(
   transitionTheme.exists?'Theme transition.ini loaded.':'No transition.ini: transitions enabled by default.');
 updateGlobalTransitionHint();
}
function saveThemeTransitions(){
 const name=$('presentationPackage')?.value||'';
 if(!nativeConnected||!name||transitionTheme.busy||name!==transitionTheme.name)return;
 const enabled=$('themeTransitions').value==='1';
 const status=$('themeTransitionStatus');
 transitionTheme.busy=true;$('saveThemeTransitions').disabled=true;
 if(status)status.textContent='Saving theme transition.ini…';
 sendNative({type:'playNowTransitionConfigSave',game:state.game,theme:name,
   enabled,expected:transitionTheme.expected,ticket:transitionTheme.ticket});
}
function populatePresentationPackages(packages, configured=''){
 const sel=$('presentationPackage');
 const available=(Array.isArray(packages)?packages:[]).filter(name=>/^[A-Za-z0-9_-]{1,80}$/.test(name));
 const previous=presentationCatalogGame===state.game&&!sel.disabled?sel.value:null;
 presentationCatalogGame=state.game;sel.replaceChildren();
 const choice=document.createElement('option');choice.value='';choice.textContent=available.length?'EA default (no custom presentation)':'No packages found — EA default';sel.append(choice);
 for(const name of available){const option=document.createElement('option');option.value=name;option.textContent=name;sel.append(option)}
 sel.disabled=available.length===0;
 const match=available.find(name=>name.toLowerCase()===(previous??configured).toLowerCase());
 sel.value=match||'';
 requestThemeTransitions();
}

// Independent home/away VIV loading. A late native reply may never overwrite a
// different jersey selection (or a different game edition).
let jerseyRequestSeq=0;
const jerseyPreview={
 left:{latest:0,data:null,ready:false,initError:'',request:null,timer:null,initTimer:null,lastStage:'',transfer:null},
 right:{latest:0,data:null,ready:false,initError:'',request:null,timer:null,initTimer:null,lastStage:'',transfer:null}
};
function showJerseyHostError(side,message){
 const node=$(side+'JerseyHostError');
 if(node){node.textContent=message;node.hidden=!message;}
}
function deliverJerseyPreview(side){
 const slot=jerseyPreview[side];if(!slot||!slot.ready||!slot.data)return;
 const frame=$(side+'JerseyFrame');if(frame?.contentWindow)
  frame.contentWindow.postMessage({...slot.data,type:'jerseyPreviewData',side},location.origin==='null'?'*':location.origin);
}
function probeJerseyPreview(side){
 const frame=$(side+'JerseyFrame');
 if(frame?.contentWindow)frame.contentWindow.postMessage({type:'jerseyPreviewProbe',side},location.origin==='null'?'*':location.origin);
}
function startJerseyInitTimer(side){
 const slot=jerseyPreview[side];
 if(!slot||slot.ready||slot.initError||slot.initTimer)return;
 slot.initTimer=setTimeout(()=>{
  slot.initTimer=null;
  if(slot.ready||slot.initError)return;
  slot.initError='The 3D renderer did not initialize. Check that Frontend/assets/model_renderer.js and the model assets were copied to the launcher output.';
  showJerseyHostError(side,slot.initError);
 },12000);
}
function clearJerseyInitTimer(side){
 const slot=jerseyPreview[side];if(slot?.initTimer){clearTimeout(slot.initTimer);slot.initTimer=null;}
}
function clearJerseyTimer(side){
 const slot=jerseyPreview[side];if(slot?.timer){clearTimeout(slot.timer);slot.timer=null;}
}
function reportJerseyDiagnostic(side,stage,detail){
 sendNative({type:'playNowJerseyPreviewDiagnostic',game:state.game,side,requestId:jerseyPreview[side]?.latest??-1,stage,detail:String(detail||'')});
}
function startJerseyTimer(side,id){
 const slot=jerseyPreview[side];clearJerseyTimer(side);
 slot.timer=setTimeout(()=>{
  if(slot.latest!==id)return;
  slot.request=null;slot.transfer=null;
  const detail=slot.lastStage?` Last step: ${slot.lastStage}.`:'';
  const message='Jersey preview timed out waiting for transfer or renderer acknowledgement.'+detail+' Check the launcher log.';
  reportJerseyDiagnostic(side,'timeout',message);
  slot.data={error:message};showJerseyHostError(side,slot.ready?'':message);deliverJerseyPreview(side);
 },20000);
}
function dispatchJerseyPreview(side){
 const slot=jerseyPreview[side];
 if(!slot||!slot.ready||slot.initError||!slot.request)return;
 const request=slot.request;
 slot.request=null;
 slot.lastStage='Request submitted';
 startJerseyTimer(side,request.requestId);
 sendNative(request);
}
for(const side of ['left','right'])$(side+'JerseyFrame')?.addEventListener('load',()=>{
 // iframe load means HTML loaded, NOT that WebGL initialized. Never
 // overwrite a renderer error with the synthetic loading placeholder.
 jerseyPreview[side].ready=false;
 startJerseyInitTimer(side);
 probeJerseyPreview(side);
});
function requestJerseyPreview(side){
 const slot=jerseyPreview[side];if(!slot||!nativeCatalog.loaded||!nativeConnected)return;
 const teamNum=Number($(side+'Team').value),jerseyId=Number($(side+'Jersey').value);
 const requestId=++jerseyRequestSeq;slot.latest=requestId;
 clearJerseyTimer(side);
 if(!Number.isInteger(teamNum)||!Number.isInteger(jerseyId))return;
 if(jerseyId<0){
  slot.request=null;slot.data={error:'Select a jersey record to preview its VIV.'};
  if(!slot.initError)showJerseyHostError(side,'');
  deliverJerseyPreview(side);return;
 }
 slot.transfer=null;
 slot.request={type:'playNowJerseyPreviewRequest',game:state.game,side,requestId,teamNum,jerseyId};
 slot.data={error:'Loading selected jersey…'};
 if(slot.initError){showJerseyHostError(side,slot.initError);return;}
 showJerseyHostError(side,'');
 if(slot.ready)dispatchJerseyPreview(side);
 else {startJerseyInitTimer(side);probeJerseyPreview(side);}
}
function receiveJerseyProgress(data){
 if(data.game!==state.game)return;
 const slot=jerseyPreview[data.side];if(!slot||data.requestId!==slot.latest)return;
 slot.lastStage=data.step||data.message||'Processing';
 slot.data={error:'Loading jersey: '+(data.message||slot.lastStage)+'…'};
 if(slot.ready){startJerseyTimer(data.side,data.requestId);deliverJerseyPreview(data.side);}
}
function receiveJerseyPreview(data){
 if(data.game!==state.game)return;
 const slot=jerseyPreview[data.side];if(!slot||data.requestId!==slot.latest)return;
 clearJerseyTimer(data.side);slot.transfer=null;
 slot.request=null;slot.data=data;
 if(data.error && !slot.ready)showJerseyHostError(data.side,data.error);
 else if(!slot.initError)showJerseyHostError(data.side,'');
 deliverJerseyPreview(data.side);
}
// Reliable WebView2 transfer: the native side sends small numbered JSON chunks
// instead of one oversized VIV + loose-FSH payload. Reject stale, duplicate,
// malformed and incomplete transfers without displaying a wrong-team jersey.
function jerseyTransferFail(side,message){
 const slot=jerseyPreview[side];if(!slot)return;
 slot.transfer=null;
 receiveJerseyPreview({game:state.game,side,requestId:slot.latest,error:'Jersey transfer failed: '+message});
}
function receiveJerseyTransferStart(msg){
 if(msg.game!==state.game)return;
 const slot=jerseyPreview[msg.side];if(!slot||slot.latest!==msg.requestId)return;
 try{
  const valid=n=>Number.isSafeInteger(n)&&n>0&&n<=2048;
  if(!valid(msg.vivChunks)||!valid(msg.totalChunks)||!Array.isArray(msg.files)||msg.files.length>2048)throw Error('invalid transfer header');
  const fileData=msg.files.map(f=>{
   if(typeof f.name!=='string'||!valid(f.chunks))throw Error('invalid override file header');
   return {...f,parts:Array(f.chunks).fill(null)};
  });
  if(msg.vivChunks+fileData.reduce((n,f)=>n+f.chunks,0)!==msg.totalChunks)throw Error('chunk count mismatch');
  slot.transfer={meta:msg,viv:Array(msg.vivChunks).fill(null),files:fileData,received:0,total:msg.totalChunks};
  slot.lastStage='Receiving jersey package';
  startJerseyTimer(msg.side,msg.requestId);
 }catch(e){jerseyTransferFail(msg.side,e.message)}
}
function receiveJerseyTransferChunk(msg){
 if(msg.game!==state.game)return;
 const slot=jerseyPreview[msg.side];if(!slot||msg.requestId!==slot.latest||!slot.transfer)return;
 const transfer=slot.transfer;
 const parts=msg.kind==='viv'?transfer.viv:msg.kind==='fsh'?transfer.files[msg.fileIndex]?.parts:null;
 if(!parts||!Number.isInteger(msg.index)||msg.index<0||msg.index>=parts.length||parts[msg.index]!==null||typeof msg.data!=='string'||msg.data.length>49152||!/^[A-Za-z0-9+/=]*$/.test(msg.data)){
  jerseyTransferFail(msg.side,'invalid or repeated asset chunk');return;
 }
 parts[msg.index]=msg.data;transfer.received++;
 if(transfer.received===1||transfer.received%16===0||transfer.received===transfer.total){
  slot.lastStage=`Receiving jersey data (${transfer.received}/${transfer.total} chunks)`;
  slot.data={error:slot.lastStage+'…'};
  deliverJerseyPreview(msg.side);
 }
 startJerseyTimer(msg.side,msg.requestId);
}
function receiveJerseyTransferEnd(msg){
 if(msg.game!==state.game)return;
 const slot=jerseyPreview[msg.side];if(!slot||slot.latest!==msg.requestId||!slot.transfer)return;
 const transfer=slot.transfer;slot.transfer=null;
 if(transfer.received!==transfer.total||transfer.viv.some(s=>s===null)||transfer.files.some(f=>f.parts.some(s=>s===null))){
  jerseyTransferFail(msg.side,`incomplete data: ${transfer.received}/${transfer.total} chunks`);return;
 }
 const {meta}=transfer;
 const data={...meta,type:'playNowJerseyPreviewState',vivBase64:transfer.viv.join(''),looseFshFiles:transfer.files.map(f=>({name:f.name,folder:f.folder,fshBase64:f.parts.join('')}))};
 slot.lastStage='Full VIV package received; awaiting renderer';
 sendNative({type:'playNowJerseyPreviewTransferAck',game:state.game,side:msg.side,requestId:msg.requestId,totalChunks:transfer.total});
 receiveJerseyPreview(data);
 // The native reply arrived, but the iframe may still fail to receive/decode it.
 startJerseyTimer(msg.side,msg.requestId);
}
window.addEventListener('message',event=>{
 if(event.origin!==location.origin)return;
 const message=event.data;
 if(!['jerseyPreviewReady','jerseyPreviewInitError','jerseyPreviewRenderError','jerseyPreviewPayloadReceived','jerseyPreviewDecodeSuccess','jerseyPreviewDecodeError'].includes(message?.type))return;
 const side=message.side,slot=jerseyPreview[side],frame=$(side+'JerseyFrame');
 if(!slot||event.source!==frame?.contentWindow)return;
 clearJerseyInitTimer(side);
 if(message.type==='jerseyPreviewPayloadReceived'){
  if(message.requestId!==slot.latest)return;
  slot.lastStage='3D renderer received jersey data; decoding textures';
  startJerseyTimer(side,slot.latest);
  return;
 }
 if(message.type==='jerseyPreviewDecodeSuccess'){
  if(message.requestId!==slot.latest)return;
  clearJerseyTimer(side);slot.lastStage='3D jersey rendered';showJerseyHostError(side,'');
  sendNative({type:'playNowJerseyPreviewRenderAck',game:state.game,side,requestId:slot.latest,format:message.format||''});
  return;
 }
 if(message.type==='jerseyPreviewDecodeError'){
  if(message.requestId!==slot.latest)return;
  clearJerseyTimer(side);slot.lastStage='3D texture decoding failed';
  showJerseyHostError(side,'Jersey decoder: '+(message.error||'Unknown error'));
  reportJerseyDiagnostic(side,'decode-error',message.error||'Unknown error');
  console.error('Jersey decoder '+side+':',message.error);return;
 }
 if(message.type==='jerseyPreviewReady'){
  slot.ready=true;slot.initError='';showJerseyHostError(side,'');
  if(slot.request)dispatchJerseyPreview(side);
  else deliverJerseyPreview(side);
 }else{
  clearJerseyTimer(side);slot.ready=false;
  slot.initError=(message.type==='jerseyPreviewInitError'?'3D renderer initialization failed: ':'3D renderer failed: ')+(message.error||'Unknown error');
  showJerseyHostError(side,slot.initError);
  reportJerseyDiagnostic(side,message.type,slot.initError);
  console.error('Jersey preview '+side+':',slot.initError);
 }
});
let launchPending=null;

// Native Playoff.cpp expects a series game of 0 when no series override is
// requested. Nonzero games require a valid pre-game record (wins sum to game-1).
const playoffSeries={game:0,length:7,homeWins:-1,awayWins:-1};
function syncPlayoffButton(){
 const enabled=$('atmosphere').value!=='OFF';
 $('playoffOptionsBtn').hidden=!enabled;
 if(!enabled)$('playoffDialog').hidden=true;
}
function populateSeriesSelect(select,values,selected,labeler){
 select.replaceChildren();
 for(const n of values){const option=document.createElement('option');option.value=String(n);option.textContent=labeler?labeler(n):String(n);select.append(option)}
 select.value=String(selected);
}
function seriesGameOptions(){
 const length=Number($('seriesLength').value);
 const old=Number($('seriesGame').value);
 populateSeriesSelect($('seriesGame'),Array.from({length:length+1},(_,i)=>i),old>length?0:old,n=>n===0?'No override (0)':`Game ${n}`);
 updateSeriesWins(true);
}
function updateSeriesWins(reset=false){
 const game=Number($('seriesGame').value),length=Number($('seriesLength').value);
 const home=$('seriesHomeWins'),away=$('seriesAwayWins');
 const oldHome=Number(home.value),oldAway=Number(away.value);
 const cap=Math.floor(length/2),wins=game-1;
 const suggestedHome=Math.min(wins,cap),suggestedAway=Math.max(0,wins-suggestedHome);
 const values=game===0?[-1]:Array.from({length:cap+1},(_,i)=>i);
 const preserve=!reset && values.includes(oldHome) && values.includes(oldAway) && oldHome+oldAway===wins;
 populateSeriesSelect(home,values,game===0?-1:preserve?oldHome:suggestedHome);
 populateSeriesSelect(away,values,game===0?-1:preserve?oldAway:suggestedAway);
 home.disabled=away.disabled=game===0;
 validatePlayoffDialog();
}
function readSeriesDialog(){return {game:Number($('seriesGame').value),length:Number($('seriesLength').value),homeWins:Number($('seriesHomeWins').value),awayWins:Number($('seriesAwayWins').value)}}
function validateSeries(s){
 if(![1,3,5,7].includes(s.length))return 'Series length must be 1, 3, 5, or 7.';
 if(!Number.isInteger(s.game)||s.game<0||s.game>s.length)return 'Invalid series game.';
 if(s.game===0)return '';
 if(!Number.isInteger(s.homeWins)||!Number.isInteger(s.awayWins)||s.homeWins<0||s.awayWins<0)return 'Wins must be zero or greater.';
 if(s.homeWins+s.awayWins!==s.game-1)return `For Game ${s.game}, home and away wins must total ${s.game-1}.`;
 const clinch=Math.floor(s.length/2)+1;
 if(s.homeWins>=clinch||s.awayWins>=clinch)return 'A team has already won this series.';
 return '';
}
function validatePlayoffDialog(){
 const error=validateSeries(readSeriesDialog());
 $('playoffValidation').textContent=error||'Valid series configuration.';
 $('playoffValidation').dataset.valid=error?'false':'true';
 $('playoffSaveBtn').disabled=!!error;
 return !error;
}
function openPlayoffDialog(){
 if($('atmosphere').value==='OFF')return;
 $('seriesLength').value=String(playoffSeries.length);
 seriesGameOptions();
 $('seriesGame').value=String(playoffSeries.game);
 updateSeriesWins();
 $('seriesHomeWins').value=String(playoffSeries.homeWins);
 $('seriesAwayWins').value=String(playoffSeries.awayWins);
 validatePlayoffDialog();
 $('playoffDialog').hidden=false;
 $('seriesGame').focus();
}
function closePlayoffDialog(){ $('playoffDialog').hidden=true;$('playoffOptionsBtn').focus(); }
$('atmosphere').addEventListener('change',syncPlayoffButton);
$('playoffOptionsBtn').addEventListener('click',openPlayoffDialog);
$('playoffCloseBtn').addEventListener('click',closePlayoffDialog);
$('playoffCancelBtn').addEventListener('click',closePlayoffDialog);
$('seriesLength').addEventListener('change',seriesGameOptions);
$('seriesGame').addEventListener('change',()=>updateSeriesWins(true));
$('seriesHomeWins').addEventListener('change',validatePlayoffDialog);
$('seriesAwayWins').addEventListener('change',validatePlayoffDialog);
$('playoffSaveBtn').addEventListener('click',()=>{
 if(!validatePlayoffDialog())return;
 Object.assign(playoffSeries,readSeriesDialog());
 if(playoffSeries.game===0){playoffSeries.homeWins=-1;playoffSeries.awayWins=-1;}
 $('playoffOptionsBtn').textContent=playoffSeries.game===0?'Configure playoff series…':`Series: Game ${playoffSeries.game} · ${playoffSeries.homeWins}-${playoffSeries.awayWins}`;
 closePlayoffDialog();
});
$('playoffDialog').addEventListener('click',e=>{if(e.target===$('playoffDialog'))closePlayoffDialog()});
syncPlayoffButton();

function readPref(key){try{return localStorage.getItem(key)}catch(e){return null}}
function writePref(key,v){try{localStorage.setItem(key,v)}catch(e){}}
function setTheme(v){state.theme=v;$('app').dataset.theme=v;writePref('nba-ui-theme',v)}
$('themeSelect').addEventListener('change',e=>setTheme(e.target.value));
const storedTheme=readPref('nba-ui-theme');
if(['edition','xp','modern','silver','olive','dark'].includes(storedTheme)){$('themeSelect').value=storedTheme;setTheme(storedTheme)}
else {$('themeSelect').value='edition';setTheme('edition')}
function populateTeams(){
 for(const side of ['left','right']){
  const sel=$(side+'Team');for(const t of TEAMS){const opt=document.createElement('option');opt.value=t.id;opt.textContent=fullName(t);sel.append(opt)}
  sel.value=side==='left'?'BOS':'LAL';sel.addEventListener('change',()=>{updateTeam(side);populateJerseys(side,true);requestJerseyPreview(side)});
 }
}
function populateVenues(){
 const venue=$('venue'),auto=document.createElement('option');auto.value='auto';auto.textContent='Home team arena (Auto)';venue.append(auto);
 for(const v of VENUES){const opt=document.createElement('option');opt.value=v.id;opt.textContent=v.label;venue.append(opt)}
 venue.value='auto';
}
function populateJerseys(side,forceRecommended=false){
 const select=$(side+'Jersey');if(!select)return;
 const previous=select.value, id=Number($(side+'Team').value);
 select.replaceChildren();const defaultOption=document.createElement('option');defaultOption.value='-1';defaultOption.textContent='Default jersey (EA)';select.append(defaultOption);
 const jerseys=nativeCatalog.loaded?nativeCatalog.jerseys.filter(j=>j.teamNum===id):[];
 jerseys.forEach(j=>{const opt=document.createElement('option');opt.value=String(j.id);opt.textContent=j.name;select.append(opt)});
 if(!forceRecommended&&[...select.options].some(o=>o.value===previous))select.value=previous;
 else if(jerseys.length){const preferred=jerseys.find(j=>j.type===(side==='left'?1:0))||jerseys[0];select.value=String(preferred.id)}
 else select.value='-1';
}
for(const side of ['left','right'])$(side+'Jersey')?.addEventListener('change',()=>requestJerseyPreview(side));
function applyTeamCatalog(message){
 if(!message||message.game!==state.game)return;
 if(message.error){nativeCatalog.loaded=false;nativeCatalog.error=message.error;console.warn('Team database:',message.error);return}
 if(!Array.isArray(message.teams)||!message.teams.length)return;
 nativeCatalog.game=state.game;nativeCatalog.loaded=true;nativeCatalog.error='';
 nativeCatalog.teams=message.teams;nativeCatalog.jerseys=message.jerseys||[];nativeCatalog.players=message.players||[];
 nativeCatalog.locations=Array.isArray(message.locations)?message.locations:[];
 populatePresentationPackages(message.presentationPackages||[],message.configuredOverlay||'');
 updateGlobalTransitionHint();
 const locationById=new Map(nativeCatalog.locations.map(loc=>[Number(loc.locationId),loc]));
 TEAMS=message.teams.map(t=>({id:String(t.teamNum),teamNum:t.teamNum,teamCode:t.teamCode,locationId:t.locationId,city:t.city||'',name:t.name||'',displayName:t.displayName||'',
  teamAbr2:(t.teamAbr2||'').trim().toLowerCase(),short:(t.name||t.city||'TEAM').toUpperCase().slice(0,14),c1:'#32577d',c2:'#7d95ae',
  abbr:(t.name||t.city||'NBA').substring(0,3).toUpperCase(),roster:[]}));
 VENUES=TEAMS.map(t=>{
  const loc=t.locationId===null||t.locationId===undefined?null:locationById.get(Number(t.locationId));
  const official=(loc?.stadium||loc?.loLocation||'').trim();
  // LOLOCATION may distinguish two arenas with the same official STADIUM,
  // e.g. Staples Center - LA Lakers versus Staples Center - LA Clippers.
  const alternate=(loc?.loLocation||'').trim();
  const suffix=official&&alternate.toLowerCase().startsWith(official.toLowerCase())
   ?alternate.slice(official.length).replace(/^[\s\-–—:]+/,'').trim():'';
  return {id:t.id,label:official?(suffix?official+' — '+suffix:official):fullName(t)+' — Home Arena'};
 });
 const current={left:$('leftTeam').value,right:$('rightTeam').value};
 const lastAway=nativeIniSections?.STARTUP?.AWAY_TEAMNUM;
 const lastHome=nativeIniSections?.STARTUP?.HOME_TEAMNUM;
 for(const side of ['left','right']){
  const sel=$(side+'Team');sel.replaceChildren();
  TEAMS.forEach(t=>{const option=document.createElement('option');option.value=t.id;option.textContent=fullName(t);sel.append(option)});
  const saved=side==='left'?lastAway:lastHome;
  sel.value=TEAMS.some(t=>t.id===saved)?saved:TEAMS.some(t=>t.id===current[side])?current[side]:(side==='left'?TEAMS[0]:TEAMS[Math.min(1,TEAMS.length-1)]).id;
 }
 const v=$('venue'),old=v.value;v.replaceChildren();populateVenues();
 const storedVenue=nativeIniSections?.STARTUP?.ARENA_TEAMNUM;
 const storedForce=nativeIniSections?.STARTUP?.ARENA_FORCE;
 if(storedVenue!==undefined){
  if([...v.options].some(o=>o.value===String(storedVenue)))v.value=String(storedVenue);
  else if(Number(storedVenue)>=0&&Number(storedVenue)===Number($('rightTeam').value))v.value='auto';
  $('arenaMode').value=Number(storedVenue)<0?'default':storedForce==='1'?'force':'fallback';
 }else if([...v.options].some(o=>o.value===old))v.value=old;
 v.disabled=$('arenaMode').value==='default';
 state.rosters={};
 for(const side of ['left','right']){
  updateTeam(side);populateJerseys(side,true);
  const oldJersey=nativeIniSections?.STARTUP?.[side==='left'?'AWAY_JERSEY_ID':'HOME_JERSEY_ID'];
  if([...$(side+'Jersey').options].some(o=>o.value===oldJersey))$(side+'Jersey').value=oldJersey;
 }
 for(const side of ['left','right'])requestJerseyPreview(side);
 if(state.screen==='lineups'){initLineup('left');initLineup('right')}
}

// NBA Live 2005–08 saved roster importer. Native bridge owns all file operations.
const rosterImportState={items:[],busy:false};
function rosterImportStatus(message){$('rosterImportDetails').textContent=message||'';}
function rosterImportRender(){
 const select=$('rosterImportSelect');const previous=select.value;select.replaceChildren();
 rosterImportState.items.forEach(item=>{const o=document.createElement('option');o.value=item.folder;o.textContent=item.name+' — '+item.kind;select.appendChild(o)});
 if(rosterImportState.items.some(i=>i.folder===previous))select.value=previous;
 rosterImportSelectionChanged();
}
function rosterImportSelectionChanged(){
 const item=rosterImportState.items.find(i=>i.folder===$('rosterImportSelect').value);
 $('rosterImportApply').disabled=rosterImportState.busy||!item||item.kind!=='Roster';
 rosterImportStatus(item?item.kind==='Roster'?`${item.count} DBF files · ${item.folder}`:`${item.kind} is not a roster save. Select a Roster entry.`:'No supported roster saves found in the saves folder.');
}
$('rosterImportOpen').addEventListener('click',()=>{
 $('rosterImportDialog').hidden=false;rosterImportState.busy=false;
 $('rosterImportLocation').textContent=`Select a roster from Documents\\NBA LIVE ${state.game==='2005'?'2005':state.game.slice(-2)}\\saves. Only roster saves can be imported.`;
 rosterImportStatus('Searching saved roster folders…');
 sendNative({type:'rosterImportList',game:state.game});
});
function rosterImportClose(){$('rosterImportDialog').hidden=true;}
$('rosterImportClose').addEventListener('click',rosterImportClose);
$('rosterImportCancel').addEventListener('click',rosterImportClose);
$('rosterImportSelect').addEventListener('change',rosterImportSelectionChanged);
$('rosterImportApply').addEventListener('click',()=>{
 const item=rosterImportState.items.find(i=>i.folder===$('rosterImportSelect').value);
 if(!item||item.kind!=='Roster'||rosterImportState.busy)return;
 if(!confirm(`Replace the active ${GAME_LABELS[state.game]} database files with roster "${item.name}"? Existing files will be backed up.`))return;
 rosterImportState.busy=true;$('rosterImportApply').disabled=true;
 rosterImportStatus('Copying roster DBFs and backing up existing files…');
 sendNative({type:'rosterImportApply',game:state.game,folder:item.folder});
});
function rosterImportResult(msg){
 if(msg.game!==state.game)return;
 if(msg.type==='rosterImportListResult'){
  rosterImportState.busy=false;
  rosterImportState.items=Array.isArray(msg.items)?msg.items:[];
  rosterImportRender();if(msg.error)rosterImportStatus(msg.error);
 } else if(msg.type==='rosterImportApplyResult'){
  rosterImportState.busy=false;rosterImportSelectionChanged();
  if(msg.error){rosterImportStatus('Import failed: '+msg.error);return;}
  rosterImportStatus(`Loaded ${msg.count} DBF files. Backup: ${msg.backup}. Restart NBA Live to use the roster.`);
  requestNativeCatalog();
 }
}

function requestNativeCatalog(){if(nativeConnected&&state.game)sendNative({type:'playNowCatalogRequest',game:state.game})}
function resolvedVenue(){
 const mode=$('arenaMode').value;
 if(mode==='default')return {mode:'default',id:-1,name:'EA default arena'};
 const raw=$('venue').value,team=byTeam($('rightTeam').value),id=raw==='auto'?team.id:raw,match=VENUES.find(v=>v.id===id);
 return {mode,id,name:(mode==='force'?'Forced: ':'Selected: ')+(match?.label||'Unknown arena')};
}
$('arenaMode').addEventListener('change',()=>{$('venue').disabled=$('arenaMode').value==='default'});
$('presentationPackage').addEventListener('change',requestThemeTransitions);
$('themeTransitions').addEventListener('change',()=>{
 const save=$('saveThemeTransitions');if(save)save.disabled=transitionTheme.busy||
  String(transitionTheme.enabled?1:0)===$('themeTransitions').value;
});
$('saveThemeTransitions').addEventListener('click',saveThemeTransitions);
$('themeTransitionOptionsBtn').addEventListener('click',()=>{$('themeTransitionDialog').hidden=false;$('themeTransitionClose').focus();});
function closeThemeTransitions(){$('themeTransitionDialog').hidden=true;$('themeTransitionOptionsBtn').focus();}
$('themeTransitionClose').addEventListener('click',closeThemeTransitions);
$('themeTransitionCancel').addEventListener('click',closeThemeTransitions);
$('themeTransitionDialog').addEventListener('click',e=>{if(e.target===$('themeTransitionDialog'))closeThemeTransitions();});

// Rendered native BIG/APT/EBO/FSH logo data, never a stretched raw FSH image.
const mediumLogoRequest={left:null,right:null};
const portraitRequest={left:null,right:null};
const lineupLogoRequest={left:null,right:null};
function logoDiagnostic(side,stage,detail){
 if(nativeConnected&&state.game)sendNative({type:'playNowMediumLogoDiagnostic',game:state.game,side,stage,detail:String(detail||'')});
}
function ensureMediumLogoImage(side){
 const badge=$(side+'Badge');
 if(!badge)return null;
 let image=$(side+'TeamLogo');
 if(image)return image;
 // Older Play Now HTML has only the legacy three-letter badge.
 // Attach the image to that same badge so the bridge works without a stale HTML update.
 image=document.createElement('img');
 image.id=side+'TeamLogo';
 image.className='team-logo-image';
 image.alt='';
 image.hidden=true;
 image.style.cssText='position:relative;z-index:1;display:block;width:88%;height:88%;object-fit:contain;object-position:center;filter:drop-shadow(0 2px 3px #0003)';
 badge.insertBefore(image,badge.firstChild);
 logoDiagnostic(side,'DOM repaired','Created missing '+image.id+' inside '+badge.id);
 return image;
}
function requestMediumLogo(side){
 const select=$(side+'Team'),badge=$(side+'Badge'),image=ensureMediumLogoImage(side);
 if(!select||!image||!badge){
  logoDiagnostic(side,'DOM missing','Team selector='+!!select+', image='+!!image+', badge='+!!badge);
  return;
 }
 const team=byTeam(select.value),id=Number(team.teamNum??team.id);
 const span=badge.querySelector('span');
 image.hidden=true;image.removeAttribute('src');if(span)span.hidden=false;
 badge.title='Loading team logo…';
 mediumLogoRequest[side]={game:state.game,teamNum:id};
 if(!nativeConnected||!nativeCatalog.loaded||!team.teamAbr2){
  const reason=!nativeConnected?'Native logo loading requires the Windows launcher':!nativeCatalog.loaded?'Waiting for team database':'TEAMABR2 missing from teams.dbf';
  badge.title=reason;
  logoDiagnostic(side,'Skipped',reason+'; team='+id+'; code='+(team.teamAbr2||''));
  return;
 }
 logoDiagnostic(side,'Request sent','TEAMNUM='+id+', TEAMABR2='+team.teamAbr2);
 sendNative({type:'playNowMediumLogoRequest',game:state.game,side,teamNum:id});
}
function receiveMediumLogo(message){
 if(!message||!['left','right'].includes(message.side))return;
 const side=message.side,requested=mediumLogoRequest[side],image=ensureMediumLogoImage(side);
 if(message.game!==state.game||!requested||requested.game!==message.game||requested.teamNum!==message.teamNum||!image){
  logoDiagnostic(side,'Stale reply ignored','reply game='+message.game+', team='+message.teamNum+', current game='+state.game+', current team='+(requested?.teamNum??'none')+', image='+!!image);
  return;
 }
 const badge=$(side+'Badge'),span=badge?.querySelector('span');
 if(!badge){logoDiagnostic(side,'DOM missing','Badge absent on response');return;}
 if(!message.dataUri){
  badge.title='Logo unavailable ('+(message.code||'unknown')+'): '+(message.error||'No image returned');
  logoDiagnostic(side,'No image',message.error||'Empty image returned');
  return;
 }
 logoDiagnostic(side,'Image received','source='+(message.source||'unknown')+', dimensions='+message.width+'x'+message.height);
 image.onload=()=>{
  if(mediumLogoRequest[side]===requested){
   image.hidden=false;if(span)span.hidden=true;badge.title='Logo: '+(message.source||message.code||'game asset');
   logoDiagnostic(side,'Displayed','image natural size='+image.naturalWidth+'x'+image.naturalHeight);
  }else logoDiagnostic(side,'Stale image ignored','Selection changed before image decoded');
 };
 image.onerror=()=>{
  image.hidden=true;if(span)span.hidden=false;badge.title='Logo image could not be decoded by WebView2';
  logoDiagnostic(side,'Image decode failed','WebView2 rejected PNG data URI');
 };
 image.src=message.dataUri;
 image.title=message.source||'';
}
// Lineup header logos have independent request identities from the team-selection badges.
function requestLineupLogo(side,team){
 const image=$(side+'LineupLogo'),missing=$(side+'LineupLogoMissing'),badge=$(side+'SmallBadge');
 if(!image||!missing||!badge)return;
 image.hidden=true;image.removeAttribute('src');missing.hidden=true;badge.title='';
 const teamNum=Number(team.teamNum??team.id);
 const request={game:state.game,teamNum};lineupLogoRequest[side]=request;
 if(!nativeConnected||!nativeCatalog.loaded){return}
 if(!team.teamAbr2){missing.hidden=false;badge.title='TEAMABR2 missing in teams.dbf';return}
 sendNative({type:'playNowMediumLogoRequest',game:state.game,side:side==='left'?'lineupLeft':'lineupRight',teamNum});
}
function receiveLineupLogo(message){
 if(message?.side!=='lineupLeft'&&message?.side!=='lineupRight')return;
 const side=message.side==='lineupLeft'?'left':'right';
 const request=lineupLogoRequest[side],image=$(side+'LineupLogo'),missing=$(side+'LineupLogoMissing'),badge=$(side+'SmallBadge');
 if(!request||!image||!missing||!badge||state.screen!=='lineups'||message.game!==state.game||request.game!==message.game||request.teamNum!==message.teamNum)return;
 if(!message.dataUri){image.hidden=true;missing.hidden=false;badge.title=message.error||'No logo found';return}
 image.onload=()=>{if(lineupLogoRequest[side]===request&&state.screen==='lineups'){
   image.hidden=false;missing.hidden=true;badge.title=message.source||'Team logo';
 }};
 image.onerror=()=>{if(lineupLogoRequest[side]===request){image.hidden=true;missing.hidden=false;badge.title='Team logo image failed to load'}};
 image.src=message.dataUri;
}
function requestPlayerPortrait(side,player){
 const root=$(side+'Focus'),image=root?.querySelector('.player-portrait'),frame=root?.querySelector('.portrait-holder');
 if(!frame||!image)return;
 image.hidden=true;image.removeAttribute('src');frame.title='';
 const playerId=Number(player?.playerId);
 const request={game:state.game,playerId};portraitRequest[side]=request;
 if(!nativeConnected||!nativeCatalog.loaded||!Number.isInteger(playerId))return;
 sendNative({type:'playNowPortraitRequest',game:state.game,side,playerId});
}
function receivePlayerPortrait(message){
 if(!message||message.game!==state.game||!['left','right'].includes(message.side))return;
 const side=message.side,request=portraitRequest[side],root=$(side+'Focus');
 if(!request||request.game!==message.game||request.playerId!==message.playerId||!root)return;
 const frame=root.querySelector('.portrait-holder'),image=frame?.querySelector('.player-portrait');
 if(!frame||!image)return;
 if(!message.dataUri){frame.title=message.error||'Portrait unavailable';return}
 image.onload=()=>{if(portraitRequest[side]===request){image.hidden=false;frame.title=message.source||'Player portrait'}};
 image.onerror=()=>{if(portraitRequest[side]===request){image.hidden=true;frame.title='Portrait image could not be decoded'}};
 image.src=message.dataUri;
}
function updateTeam(side){
 const t=byTeam($(side+'Team').value);
 $(side+'TeamName').textContent=fullName(t);
 const badge=$(side+'Badge');badge.style.setProperty('--team-primary',t.c1);badge.style.setProperty('--team-secondary',t.c2);badge.querySelector('span').textContent=t.abbr||t.id;
 const model=$(side+'ModelPanel');model.style.setProperty('--jersey-primary',t.c1);model.style.setProperty('--jersey-secondary',t.c2);
 if($(side+'JerseyWord'))$(side+'JerseyWord').textContent=t.short;
 $('venue').options[0].textContent='Home arena — '+(VENUES.find(v=>v.id===$('rightTeam').value)?.label||fullName(byTeam($('rightTeam').value)));
 requestMediumLogo(side);
}
populateTeams();populateVenues();updateTeam('left');updateTeam('right');$('venue').disabled=true;
// Native DirectInput detection is authoritative for launch compatibility.
// Browser Gamepad API is only a navigation fallback in standalone previews.
const controllerUi={devices:[], selections:new Map(), configs:{documents:{keyboard:[],joystick:[]},installed:{keyboard:[],joystick:[]}},
 configSource:'documents',keyboardConfig:'',keyboardPlayerLock:-1,dialogKind:null,dialogIndex:-1,loadedGame:null,diagnostic:''};
function requestControllerCatalog(){
 if(nativeConnected&&state.game)sendNative({type:'playNowControllerCatalogRequest',game:state.game});
 else if(!nativeConnected){
  const pads=[...(navigator.getGamepads?.()||[])].filter(p=>p&&p.connected!==false);
  receiveControllerCatalog({game:state.game, devices:pads.slice(0,4).map((gp,i)=>({id:'browser-'+i,name:gp.id||'Browser gamepad',api:'Browser',xinputBacked:false,detail:'Browser API only; Windows API not established'}))});
 }
}
function validPlayerLock(value){return Number.isInteger(value)&&value>=-1&&value<=4}
function receiveControllerCatalog(data){
 if(!data||data.game!==state.game||data.error)return;
 controllerUi.diagnostic=data.diagnostic||'';
 if(data.configs){controllerUi.configs=data.configs;if(controllerUi.dialogKind){const selected=$('controllerProfile').value;fillControllerProfiles();if([...$('controllerProfile').options].some(o=>o.value===selected))$('controllerProfile').value=selected;}}
 if(controllerUi.loadedGame!==data.game){
  controllerUi.loadedGame=data.game; controllerUi.selections.clear();
  controllerUi.configSource=data.configSource||'documents';
  controllerUi.keyboardConfig=data.keyboardConfig||'';
  controllerUi.keyboardPlayerLock=validPlayerLock(data.keyboardPlayerLock)?data.keyboardPlayerLock:-1;
 }
 const fresh=Array.isArray(data.devices)?data.devices.slice(0,4):[];
 const existingIds=new Set(fresh.map(d=>d.id));
 for(const id of [...controllerUi.selections.keys()])if(!existingIds.has(id))controllerUi.selections.delete(id);
 controllerUi.devices=fresh;
 for(const [i,d] of fresh.entries())if(!controllerUi.selections.has(d.id)){
  const saved=data.joystickConfigs?.[i]||{};
  controllerUi.selections.set(d.id,{side:'neutral',config:saved.config||'',nativeSlot:Number.isInteger(saved.nativeSlot)?saved.nativeSlot:-1,playerLock:validPlayerLock(saved.playerLock)?saved.playerLock:-1});
 }
 if(controllerUi.dialogKind==='device'&&!existingIds.has(controllerUi.devices[controllerUi.dialogIndex]?.id))closeControllerDialog();
 updateAssignment();
}
function assignmentFor(kind){
 if(kind==='keyboard')return state.assignment.keyboard;
 const d=controllerUi.devices[Number(kind.slice(8))];
 return controllerUi.selections.get(d?.id)?.side||'neutral';
}
function setAssignment(kind,zone){
 if(kind==='keyboard')state.assignment.keyboard=zone;
 else {
  const d=controllerUi.devices[Number(kind.slice(8))];
  if(!d)return;
  if(zone!=='neutral' && (d.api!=='DirectInput'||d.xinputBacked)){
   $('assignText').textContent='XInput-backed device: legacy DirectInput mapping not verified';return;
  }
  controllerUi.selections.get(d.id).side=zone;
  if(Number(kind.slice(8))===0)state.assignment.gamepad=zone;
 }
 updateAssignment();
}
function updateAssignment(){
 const at={away:'17%',neutral:'50%',home:'83%'};
 const track=$('assignTrack');
 const keyboard=$('keyboardChip');
 keyboard.style.left=at[state.assignment.keyboard];
 keyboard.setAttribute('aria-label','Keyboard assigned to '+state.assignment.keyboard+'. Click to choose configuration, drag to assign.');
 for(const chip of [...track.querySelectorAll('[data-joystick-chip]')])chip.remove();
 const first=$('gamepadChip');first.hidden=controllerUi.devices.length===0;
 track.style.minHeight=controllerUi.devices.length>2?'127px':'92px';
 controllerUi.devices.forEach((d,i)=>{
  const kind='joystick'+i;
  const chip=i===0?first:document.createElement('button');
  if(i>0){chip.type='button';chip.className='input-chip gamepad-chip';chip.dataset.joystickChip='1';track.appendChild(chip)}
  chip.id=i===0?'gamepadChip':'gamepadChip'+(i+1);
  chip.textContent='🎮';chip.dataset.controllerIndex=String(i);
  const side=assignmentFor(kind);
  chip.style.left=at[side];chip.style.bottom=(9+Math.floor(i/2)*38)+'px';
  chip.style.marginLeft=controllerUi.devices.length>1?(i%2?'18px':'-18px'):'0';
  chip.title=d.name+' · '+(d.xinputBacked?'XInput-backed':'DirectInput detected')+' · click for config';
  chip.setAttribute('aria-label',d.name+' assigned to '+side);
  chip.classList.toggle('controller-incompatible',d.xinputBacked||d.api!=='DirectInput');
  if(i>0)makeChipInteractive(chip,kind);
 });
 $('gamepadStatus').textContent=controllerUi.devices.length
  ?controllerUi.devices.map(d=>d.name+' ('+(d.xinputBacked?'XInput-backed':d.api)+')').join(' · ')
  :nativeConnected?(controllerUi.diagnostic||'No gamepads connected'):'No browser gamepads detected';
 // The status is ellipsized in compact Play Now layouts; expose the full
 // native diagnostic on hover instead of hiding the actual error text.
 $('gamepadStatus').title=$('gamepadStatus').textContent;
 $('assignText').textContent='Drag or focus icon + ←/→ to assign · click to configure';
}
function shiftAssignment(kind,delta){
 const old=ZONES.indexOf(assignmentFor(kind));
 setAssignment(kind,ZONES[Math.max(0,Math.min(2,old+delta))]);
}
function assignmentFromX(clientX){
 const r=$('assignTrack').getBoundingClientRect(),f=(clientX-r.left)/r.width;
 return f<1/3?'away':f<2/3?'neutral':'home';
}
function makeChipInteractive(chip,kind){
 let dragging=false,moved=false,startX=0,suppressClick=false;
 chip.addEventListener('pointerdown',e=>{
  if(e.button!==0)return;dragging=true;moved=false;startX=e.clientX;chip.setPointerCapture(e.pointerId);
 });
 chip.addEventListener('pointermove',e=>{
  if(!dragging)return;if(Math.abs(e.clientX-startX)>5)moved=true;
  if(moved){chip.classList.add('dragging');const r=$('assignTrack').getBoundingClientRect();chip.style.left=Math.max(9,Math.min(91,(e.clientX-r.left)/r.width*100))+'%'}
 });
 chip.addEventListener('pointerup',e=>{
  if(!dragging)return;dragging=false;chip.classList.remove('dragging');
  if(moved){setAssignment(kind,assignmentFromX(e.clientX));suppressClick=true}
 });
 chip.addEventListener('pointercancel',()=>{dragging=false;chip.classList.remove('dragging');updateAssignment()});
 chip.addEventListener('click',()=>{if(suppressClick){suppressClick=false;return}openControllerDialog(kind)});
 chip.addEventListener('keydown',e=>{
  if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();e.stopPropagation();shiftAssignment(kind,e.key==='ArrowLeft'?-1:1)}
  else if(e.key==='Home'||e.key==='End'){e.preventDefault();e.stopPropagation();setAssignment(kind,e.key==='Home'?'away':'home')}
 });
}
// The track itself can receive keyboard focus. Without picking a device icon,
// left/right moves the keyboard assignment; focused icons move their own device.
$('assignTrack').addEventListener('keydown',e=>{
 if(e.target!==e.currentTarget)return;
 if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();e.stopPropagation();shiftAssignment('keyboard',e.key==='ArrowLeft'?-1:1)}
});
function controllerProfiles(){
 const pendingSource=$('controllerDialog').hidden?controllerUi.configSource:$('controllerSource').value;
 const source=controllerUi.configs[pendingSource]||{keyboard:[],joystick:[]};
 return controllerUi.dialogKind==='keyboard'?(source.keyboard||[]):(source.joystick||[]);
}
function fillControllerProfiles(){
 const c=$('controllerProfile');c.replaceChildren();
 const def=document.createElement('option');def.value='';def.textContent='Game default (no profile override)';c.append(def);
 controllerProfiles().forEach(name=>{const opt=document.createElement('option');opt.value=name;opt.textContent=name;c.append(opt)});
 const d=controllerUi.devices[controllerUi.dialogIndex];
 const existing=controllerUi.dialogKind==='keyboard'?controllerUi.keyboardConfig:controllerUi.selections.get(d?.id)?.config;
 c.value=[...c.options].some(o=>o.value===existing)?existing:'';
}
function openControllerDialog(kind){
 const keyboard=kind==='keyboard',idx=keyboard?-1:Number(kind.slice(8)),device=controllerUi.devices[idx];
 if(!keyboard&&!device)return;
 controllerUi.dialogKind=keyboard?'keyboard':'device';controllerUi.dialogIndex=idx;
 $('controllerDialogTitle').textContent=keyboard?'Keyboard configuration':device.name+' — controller configuration';
 $('controllerApiInfo').textContent=keyboard?'Keyboard · native .kfg':
  device.xinputBacked?'XInput-backed — NBA Live DirectInput compatibility is NOT confirmed.':
  device.api==='DirectInput'?'Detected through DirectInput8. Native game slot still requires verification.':'Browser-only detection; native compatibility is unknown.';
 $('controllerSource').value=controllerUi.configSource;
 $('controllerSlotLabel').hidden=keyboard;
 if(!keyboard)$('controllerNativeSlot').value=String(controllerUi.selections.get(device.id)?.nativeSlot??-1);
 const lock=keyboard?controllerUi.keyboardPlayerLock:controllerUi.selections.get(device.id)?.playerLock;
 $('controllerPlayerLock').value=String(validPlayerLock(lock)?lock:-1);
 $('controllerConfigHint').textContent=keyboard?'Select a .kfg profile. Leave default if you want EA controls unchanged.':
 'Select a .jfg profile and the native user slot from the C++ controller setup. Device detection does NOT establish that slot.';
 fillControllerProfiles();$('controllerDialog').hidden=false;
}
function closeControllerDialog(){controllerUi.dialogKind=null;controllerUi.dialogIndex=-1;$('controllerDialog').hidden=true}

// Offline .kfg/.jfg editor; the WebView never writes to the filesystem itself.
const profileEditor={source:'',kind:'',original:'',fingerprint:'',bom:false,lines:[],newline:'\r\n',trailing:true,rawOpen:false};
function editorMessage(text){$('controllerEditorStatus').textContent=text||''}
function editorParse(content){
 profileEditor.newline=content.includes('\r\n')?'\r\n':'\n';
 profileEditor.trailing=content.endsWith('\n');
 profileEditor.lines=content.split(/\r?\n/);
 if(profileEditor.trailing)profileEditor.lines.pop();
}
function editorText(){return profileEditor.lines.join(profileEditor.newline)+(profileEditor.trailing?profileEditor.newline:'')}
const controllerBindRegex=/^(\s*bind\s+)(\S+)(\s+)(\S+)(.*)$/;
const reservedControllerKeys=new Set('K_ESC K_LWIN K_RWIN K_APPS K_SYSRQ K_SCROLLLOCK K_NUMLOCK K_PAUSE K_CAPLOCK K_F12 K_LBRACKET K_RBRACKET K_TILDE K_GRAVE'.split(' '));
// Keyboard scancodes represented by KeyboardEvent.code, independent of typed text.
const editorKeyCodes={Escape:'K_ESC',Space:'K_SPACE',Enter:'K_ENTER',NumpadEnter:'K_NUMPADENTER',Tab:'K_TAB',Backspace:'K_BACK',Delete:'K_DELETE',Insert:'K_INSERT',Home:'K_HOME',End:'K_END',PageUp:'K_PAGEUP',PageDown:'K_PAGEDOWN',ArrowUp:'K_UP',ArrowDown:'K_DOWN',ArrowLeft:'K_LEFT',ArrowRight:'K_RIGHT',ShiftLeft:'K_LSHIFT',ShiftRight:'K_RSHIFT',ControlLeft:'K_LCTRL',ControlRight:'K_RCTRL',AltLeft:'K_LALT',AltRight:'K_RALT',Minus:'K_MINUS',Equal:'K_EQUAL',BracketLeft:'K_LBRACKET',BracketRight:'K_RBRACKET',Backslash:'K_BACKSLASH',Semicolon:'K_SEMICOLON',Quote:'K_APOSTROPHE',Backquote:'K_GRAVE',Comma:'K_COMMA',Period:'K_PERIOD',Slash:'K_SLASH',NumpadAdd:'K_ADD',NumpadSubtract:'K_SUBTRACT',NumpadMultiply:'K_MULTIPLY',NumpadDivide:'K_DIVIDE',NumpadDecimal:'K_DECIMAL',CapsLock:'K_CAPLOCK',NumLock:'K_NUMLOCK',ScrollLock:'K_SCROLLLOCK',Pause:'K_PAUSE',ContextMenu:'K_APPS',MetaLeft:'K_LWIN',MetaRight:'K_RWIN'};
function editorKeyboardToken(code){
 if(/^(Key[A-Z])$/.test(code))return 'K_'+code.slice(3);
 if(/^Digit[0-9]$/.test(code))return 'K_'+code.slice(5);
 if(/^Numpad[0-9]$/.test(code))return 'K_NUMPAD'+code.slice(6);
 if(/^F([1-9]|1[0-5])$/.test(code))return 'K_'+code;
 return editorKeyCodes[code]||null;
}
const editorCapture={index:-1,poll:null,ready:false};
function editorStopCapture(message){
 if(editorCapture.poll!==null){clearInterval(editorCapture.poll);editorCapture.poll=null;}
 if(editorCapture.index>=0&&profileEditor.kind==='joystick'&&nativeConnected)
  sendNative({type:'controllerCaptureStop',game:state.game});
 editorCapture.index=-1;editorCapture.ready=false;
 document.querySelectorAll('.controller-editor-row.capturing').forEach(row=>{
  row.classList.remove('capturing');
  const button=row.querySelector('.controller-capture-btn');
  if(button){button.textContent='Capture';button.setAttribute('aria-pressed','false');}
 });
 const hint=$('controllerEditorCaptureHint');
 if(hint){hint.hidden=true;hint.textContent='';}
 if(message)editorMessage(message);
}
function editorApplyInput(index,token){
 const line=profileEditor.lines[index],match=controllerBindRegex.exec(line||'');
 if(!match){editorStopCapture('Binding is no longer available.');return;}
 if(reservedControllerKeys.has(match[2])){editorStopCapture('Existing system bindings are protected.');return;}
 if(reservedControllerKeys.has(token)){editorMessage(token+' is reserved by the game. Press another key or Escape to cancel.');return;}
 if(!nba06ControllerCatalog.inputs.includes(token)){
  editorMessage('Unverified input '+token+'. Choose a supported input.');return;
 }
 const conflict=profileEditor.lines.some((other,j)=>j!==index&&controllerBindRegex.exec(other)?.[2]===token);
 if(conflict&&!confirm(token+' is already assigned in this profile. Assign it again anyway?')){
  editorStopCapture('Rebinding cancelled due to duplicate input.');return;
 }
 profileEditor.lines[index]=match[1]+token+match[3]+match[4]+match[5];
 editorStopCapture();editorRender();editorMessage('Assigned '+token+'. Unsaved changes.');
}
function editorStartCapture(index){
 editorStopCapture();
 const match=controllerBindRegex.exec(profileEditor.lines[index]||'');
 if(!match||reservedControllerKeys.has(match[2]))return;
 const row=$('controllerEditorRows').querySelector('[data-editor-line="'+index+'"]');
 if(!row)return;
 editorCapture.index=index;
 row.classList.add('capturing');
 const button=row.querySelector('.controller-capture-btn');
 if(button){
  button.textContent='Press input…';button.setAttribute('aria-pressed','true');
  // Keep WebView2 keyboard focus on an existing control. Never redraw/remove
  // the just-clicked input while entering capture mode.
  button.focus({preventScroll:true});
 }
 const hint=$('controllerEditorCaptureHint');
 const instruction=profileEditor.kind==='keyboard'
  ? 'Capturing '+match[4]+' ('+match[2]+'): press a replacement key now. Escape cancels.'
  : 'Capturing '+match[4]+' ('+match[2]+'): press a DirectInput button or POV direction. Escape cancels.';
 if(hint){hint.hidden=false;hint.textContent=instruction;}
 editorMessage(instruction);
 if(profileEditor.kind==='joystick'){
  const device=controllerUi.devices[controllerUi.dialogIndex];
  if(!nativeConnected||!device||device.api!=='DirectInput'){
   editorStopCapture('Native DirectInput device unavailable. Select a listed input instead.');return;
  }
  sendNative({type:'controllerCaptureStart',game:state.game,deviceId:device.id});
 }
}
// Capture in the document phase so focused textboxes cannot type the new key.
document.addEventListener('keydown',e=>{
 if(editorCapture.index<0||profileEditor.kind!=='keyboard'||$('controllerEditorDialog').hidden)return;
 e.preventDefault();e.stopImmediatePropagation();
 if(e.code==='Escape'){editorStopCapture('Capture cancelled.');return;}
 if(e.repeat)return;
 const token=editorKeyboardToken(e.code);
 if(token)editorApplyInput(editorCapture.index,token);
 else editorMessage('Unrecognized key '+e.code+'. Choose a listed key instead.');
},true);
function editorAvailableInputs(){
 const root=$('controllerEditorAvailable'),query=$('controllerEditorKeySearch').value.trim().toUpperCase();
 root.replaceChildren();
 const kind=profileEditor.kind;
 const tokens=[...new Set([...nba06ControllerCatalog.inputs,...(kind==='keyboard'?[...reservedControllerKeys]:[])])].filter(t=>kind==='keyboard'?t.startsWith('K_'):!t.startsWith('K_')).sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}));
 for(const token of tokens.filter(t=>t.includes(query))){
  const button=document.createElement('button');button.type='button';button.className='controller-token';
  button.textContent=token;button.disabled=reservedControllerKeys.has(token);
  button.title=button.disabled?'Reserved in native binding interface':'Assign '+token+' to a selected binding';
  button.addEventListener('click',()=>{
   if(editorCapture.index<0){editorMessage('First click an input binding to select its row.');return;}
   editorApplyInput(editorCapture.index,token);
  });
  root.appendChild(button);
 }
}
$('controllerEditorKeySearch').addEventListener('input',editorAvailableInputs);
function editorRender(){
 for(const [id,tokens] of [['controllerInputTokens',nba06ControllerCatalog.inputs],['controllerActionTokens',nba06ControllerCatalog.actions]]){
  const list=$(id);if(!list.childElementCount)for(const token of tokens){const option=document.createElement('option');option.value=token;list.append(option)}
 }
 const list=$('controllerEditorRows');list.replaceChildren();
 profileEditor.lines.forEach((line,index)=>{
  const match=controllerBindRegex.exec(line);if(!match)return;
  const row=document.createElement('div');row.className='controller-editor-row';
  const input=document.createElement('input'),action=document.createElement('input'),remove=document.createElement('button');
  input.value=match[2];input.setAttribute('list','controllerInputTokens');input.setAttribute('aria-label','Input on line '+(index+1));
  action.value=match[4];action.setAttribute('list','controllerActionTokens');action.setAttribute('aria-label','Action on line '+(index+1));
  const reserved=reservedControllerKeys.has(match[2]);
  row.classList.toggle('reserved',reserved);row.dataset.editorLine=String(index);
  input.readOnly=reserved;action.readOnly=reserved;
  input.title=reserved?'Reserved native binding; preserved unchanged':'Game input token (K_*, button*, axis*, pov*)';
  action.title=reserved?'Reserved binding':'Game action token';
  const capture=document.createElement('button');capture.type='button';capture.textContent='Capture';capture.disabled=reserved;
  capture.className='controller-capture-btn';capture.setAttribute('aria-pressed','false');
  capture.title='Select binding, then press the replacement key or button';
  capture.addEventListener('click',()=>editorStartCapture(index));
  input.addEventListener('click',()=>{if(!reserved)editorStartCapture(index)});
  remove.type='button';remove.textContent='Remove';remove.disabled=reserved;
  const apply=()=>{
   if(!input.value.trim()||!action.value.trim()||/\s/.test(input.value.trim())||/\s/.test(action.value.trim())){editorMessage('Input and action must be single tokens.');return}
   if(reservedControllerKeys.has(input.value.trim())){editorMessage('Cannot assign a new reserved input.');return}
   profileEditor.lines[index]=match[1]+input.value.trim()+match[3]+action.value.trim()+match[5];
   editorMessage('Unsaved changes');
   // Do not redraw during typing; preserve focus/caret.
  };
  input.addEventListener('change',apply);action.addEventListener('change',apply);
  remove.addEventListener('click',()=>{profileEditor.lines.splice(index,1);editorRender();editorMessage('Unsaved changes')});
  row.append(input,action,capture,remove);list.appendChild(row);
 });
 $('controllerEditorRaw').value=editorText();
 editorAvailableInputs();
}
function editorOpen(){
 if(!nativeConnected){alert('Profile editing requires the Windows launcher.');return}
 if(!['2006'].includes(state.game)){alert('Binding editing is currently enabled only for NBA Live 06.');return}
 const name=$('controllerProfile').value;
 if(!name){alert('Select an existing .kfg/.jfg profile first.');return}
 const kind=controllerUi.dialogKind==='keyboard'?'keyboard':'joystick',source=$('controllerSource').value;
 editorMessage('Reading profile…');
 sendNative({type:'controllerEditorOpen',game:state.game,source,kind,name});
}
function editorLoaded(data){
 editorStopCapture();
 Object.assign(profileEditor,{source:data.source,kind:data.kind,original:data.name,fingerprint:data.fingerprint,bom:data.bom});
 editorParse(data.content);$('controllerEditorFilename').value=data.name;
 $('controllerEditorTitle').textContent='Edit '+data.name;
 $('controllerEditorDialog').hidden=false;
 editorRender();editorMessage('Loaded. Existing reserved bindings are protected.');
}
function editorSave(overwrite){
 editorStopCapture();
 if(!nativeConnected)return;
 const saveName=$('controllerEditorFilename').value.trim();
 const ext=profileEditor.kind==='keyboard'?'.kfg':'.jfg';
 if(!saveName.toLowerCase().endsWith(ext)||!/^[A-Za-z0-9][A-Za-z0-9 _().-]{0,90}$/.test(saveName.slice(0,-ext.length))){
  editorMessage('Invalid filename. Use a '+ext+' profile name without path separators.');return;
 }
 if(overwrite&&saveName.toLowerCase()!==profileEditor.original.toLowerCase()){
  editorMessage('Overwrite requires the original filename. Use Save As instead.');return;
 }
 if(!overwrite&&saveName.toLowerCase()===profileEditor.original.toLowerCase()){
  editorMessage('Enter a new filename for Save As.');return;
 }
 if(overwrite&&!confirm('Replace '+saveName+' and maintain a .bak backup?'))return;
 if($('controllerEditorDialog').querySelector('details').open)editorParse($('controllerEditorRaw').value);
 const content=editorText();
 const bindings=content.split(/\r?\n/).map(line=>controllerBindRegex.exec(line)).filter(Boolean);
 const counts=new Map();for(const m of bindings)counts.set(m[2],(counts.get(m[2])||0)+1);
 const repeated=[...counts].filter(([,count])=>count>1).map(([input])=>input);
 const unknownActions=[...new Set(bindings.map(m=>m[4]).filter(action=>!nba06ControllerCatalog.actions.includes(action)))];
 const warnings=[];
 if(repeated.length)warnings.push('Inputs assigned more than once: '+repeated.join(', '));
 if(unknownActions.length)warnings.push('Unverified actions: '+unknownActions.join(', '));
 if(warnings.length&&!confirm(warnings.join('\n')+'\n\nSave anyway?')){editorMessage('Save cancelled. '+warnings.join('; '));return}
 sendNative({type:'controllerEditorSave',game:state.game,source:profileEditor.source,kind:profileEditor.kind,
  name:profileEditor.original,saveName,content,bom:profileEditor.bom,overwrite,fingerprint:profileEditor.fingerprint});
 editorMessage('Saving…');
}
$('controllerEditProfileBtn').addEventListener('click',editorOpen);
$('controllerEditorCloseBtn').addEventListener('click',()=>{editorStopCapture();$('controllerEditorDialog').hidden=true});
$('controllerEditorCancelBtn').addEventListener('click',()=>{editorStopCapture();$('controllerEditorDialog').hidden=true});
$('controllerEditorAddBtn').addEventListener('click',()=>{
 editorStopCapture();
 if($('controllerEditorDialog').querySelector('details').open)editorParse($('controllerEditorRaw').value);
 profileEditor.lines.push('bind button0 PASS');profileEditor.trailing=true;editorRender();editorMessage('New binding added; edit both tokens before saving.');
});
$('controllerEditorSaveAsBtn').addEventListener('click',()=>editorSave(false));
$('controllerEditorOverwriteBtn').addEventListener('click',()=>editorSave(true));
$('controllerEditorRaw').addEventListener('input',()=>editorMessage('Unsaved raw configuration changes'));
$('controllerEditorDialog').querySelector('details').addEventListener('toggle',e=>{
 editorStopCapture();
 if(e.target.open)$('controllerEditorRaw').value=editorText();
 else {editorParse($('controllerEditorRaw').value);editorRender()}
});
function editorSaved(data){
 profileEditor.original=data.name;profileEditor.fingerprint=data.fingerprint;profileEditor.bom=data.bom;
 editorParse(data.content);editorRender();
 $('controllerEditorFilename').value=data.name;
 editorMessage('Saved '+data.name+'.');
 fillControllerProfiles();if([...$('controllerProfile').options].some(o=>o.value===data.name))$('controllerProfile').value=data.name;
}

$('controllerSource').addEventListener('change',fillControllerProfiles);
$('controllerApplyBtn').addEventListener('click',()=>{
 const source=$('controllerSource').value;
 if(source!==controllerUi.configSource){
  // The native controller loader has one global config directory switch.
  // Changing sources invalidates selections from the previous directory.
  controllerUi.keyboardConfig='';for(const sel of controllerUi.selections.values())sel.config='';
  controllerUi.configSource=source;
 }
 const config=$('controllerProfile').value;
 const playerLock=Number($('controllerPlayerLock').value);
 if(!validPlayerLock(playerLock)){alert('Invalid player lock mode.');return}
 if(controllerUi.dialogKind==='keyboard'){controllerUi.keyboardConfig=config;controllerUi.keyboardPlayerLock=playerLock;}
 else {const device=controllerUi.devices[controllerUi.dialogIndex];if(device){const sel=controllerUi.selections.get(device.id);sel.config=config;sel.nativeSlot=Number($('controllerNativeSlot').value);sel.playerLock=playerLock;}}
 closeControllerDialog();updateAssignment();
});
$('controllerCancelBtn').addEventListener('click',closeControllerDialog);
$('controllerCloseBtn').addEventListener('click',closeControllerDialog);
$('controllerDialog').addEventListener('click',e=>{if(e.target===$('controllerDialog'))closeControllerDialog()});
$('refreshControllersBtn').addEventListener('click',requestControllerCatalog);
makeChipInteractive($('keyboardChip'),'keyboard');makeChipInteractive($('gamepadChip'),'joystick0');updateAssignment();
function rosterFor(t,side){
 const key=side+':'+t.id;
 if(nativeCatalog.loaded && !state.rosters[key]){
  // The game-facing roster slots are players.dbf ROSTERPOS (0..11).
  // Never use sorted array positions or PLAYERID as the STARTING5 value.
  // 12..14 are inactive reserves, not selectable bench players.
  const members=nativeCatalog.players.filter(p=>p.teamNum===Number(t.id) &&
   Number.isInteger(p.rosterPos) && p.rosterPos>=0 && p.rosterPos<=11);
  const slotMap=new Map();let duplicate=false;
  for(const p of members){
   if(slotMap.has(p.rosterPos)){duplicate=true;continue}
   slotMap.set(p.rosterPos,{id:p.rosterPos,rosterPos:p.rosterPos,
    playerId:p.playerId,name:p.name,ovr:Number.isInteger(p.overallRtg)?p.overallRtg:'—'});
  }
  const valid=!duplicate && [0,1,2,3,4].every(pos=>slotMap.has(pos));
  if(valid){
   state.rosters[key]={starters:[0,1,2,3,4],
    players:Array.from({length:12},(_,pos)=>slotMap.get(pos)||null),valid:true};
  }else{
   // Show an informative UI without ever constructing a launchable fake lineup.
   state.rosters[key]={starters:[0,1,2,3,4],valid:false,
    error:duplicate?'Duplicate ROSTERPOS in players.dbf':'Missing one or more starting roster positions 0–4',
    players:Array.from({length:12},(_,pos)=>slotMap.get(pos)||
     (pos<5?{id:pos,name:'Unavailable roster position '+pos,ovr:'—',unavailable:true}:null))};
  }
 }
 if(!state.rosters[key]){
  // Browser preview fallback only, never accepted by the native launch bridge.
  state.rosters[key]={starters:[0,1,2,3,4],valid:false,players:[
   ...t.roster.map((p,i)=>({id:i,name:p[1],ovr:p[2]})),
   ...Array.from({length:7},(_,i)=>({id:i+5,name:'Reserve '+(i+1),ovr:77-i}))
  ]};
 }
 return state.rosters[key];
}
function startingFiveForLaunch(side){
 const t=byTeam($(side+'Team').value),r=rosterFor(t,side);
 if(!r.valid)throw new Error(fullName(t)+': '+(r.error||'the players.dbf roster was not loaded'));
 if(!Array.isArray(r.starters)||r.starters.length!==5||new Set(r.starters).size!==5)
  throw new Error(fullName(t)+': select five different starters');
 if(r.starters.some(pos=>!Number.isInteger(pos)||pos<0||pos>11||!r.players[pos]||r.players[pos].unavailable))
  throw new Error(fullName(t)+': only valid active roster positions 0–11 may start');
 return {
  positions:r.starters.slice(),
  playerIds:r.starters.map(pos=>r.players[pos].playerId)
 };
}

function makePortrait(side,player){
 const frame=document.createElement('div');frame.className='portrait-holder';
 const img=document.createElement('img');img.className='player-portrait';img.hidden=true;img.alt='';
 frame.append(img);return frame;
}
function selectedInfo(side){
 const t=byTeam($(side+'Team').value),r=rosterFor(t,side),i=state.selected[side];return {t,r,i,p:r.players[r.starters[i]]};
}
function focusPlayer(side){
 const {t,i,p}=selectedInfo(side),root=$(side+'Focus');root.replaceChildren();
 const frame=makePortrait(side,p),copy=document.createElement('div');copy.className='focus-copy';
 const eyebrow=document.createElement('span');eyebrow.className='focus-eyebrow';eyebrow.textContent='Selected player · '+POS[i];
 const title=document.createElement('h3');title.textContent=p.name;
 const overall=document.createElement('div');overall.className='focus-ovr';overall.textContent='Overall  '+p.ovr;
 copy.append(eyebrow,title,overall);root.append(frame,copy);
 requestPlayerPortrait(side,p);
}
function renderLineup(side){
 const t=byTeam($(side+'Team').value),r=rosterFor(t,side),root=$(side+'Roster');root.replaceChildren();
 for(let i=0;i<5;i++){
  const playerId=r.starters[i],player=r.players[playerId];
  const row=document.createElement('div');row.className='roster-row'+(state.selected[side]===i?' selected':'');
  const pos=document.createElement('span');pos.className='roster-pos';pos.textContent=POS[i];
  const picker=document.createElement('select');picker.className='glossy-select roster-pick';picker.dataset.side=side;picker.dataset.slot=String(i);picker.setAttribute('aria-label',fullName(t)+' '+POS[i]+' starter');
  for(let j=0;j<r.players.length;j++){
   const p=r.players[j];if(!p||p.unavailable)continue;const opt=document.createElement('option');opt.value=j;opt.textContent=p.name;opt.disabled=r.starters.includes(j)&&j!==playerId;picker.append(opt);
  }
  picker.value=playerId;
  const ovr=document.createElement('span');ovr.className='roster-ovr';ovr.textContent=player.ovr;
  const selectFocus=()=>{state.selected[side]=i;for(const [k,el] of [...root.children].entries())el.classList.toggle('selected',k===i);focusPlayer(side)};
  row.addEventListener('click',selectFocus);picker.addEventListener('focus',selectFocus);
  picker.addEventListener('change',()=>{
   r.starters[i]=Number(picker.value);selectFocus();renderLineup(side);
   const next=$(side+'Roster').children[i]?.querySelector('select');if(next)next.focus();
  });
  row.append(pos,picker,ovr);root.append(row);
 }
 focusPlayer(side);
}
function initLineup(side){
 const t=byTeam($(side+'Team').value),badge=$(side+'SmallBadge');
 $(side+'LineupTitle').textContent=fullName(t);
 requestLineupLogo(side,t);renderLineup(side);
}

// Artwork slots: provide assets/05.png, 06.png, 07.png, 08.png (640 x 480).
// A missing image leaves the legacy card/hero visible, instead of an empty region.
const EDITION_ART={'2005':'05','2006':'06','2007':'07','2008':'08'};
for(const picture of document.querySelectorAll('.edition-artwork')){
 const card=picture.closest('.edition-card');
 picture.addEventListener('load',()=>card.classList.add('has-artwork'));
 picture.addEventListener('error',()=>card.classList.remove('has-artwork'));
 if(picture.complete&&picture.naturalWidth>0)card.classList.add('has-artwork');
}
const menuArtwork=$('menuArtwork');
menuArtwork.addEventListener('load',()=>{if(menuArtwork.naturalWidth>0)$('menuHero').classList.add('has-artwork')});
menuArtwork.addEventListener('error',()=>$('menuHero').classList.remove('has-artwork'));
function updateMenuArtwork(year){
 $('menuHero').classList.remove('has-artwork');
 menuArtwork.src='assets/'+EDITION_ART[year]+'.png';
 menuArtwork.alt=GAME_LABELS[year]+' artwork';
 if(menuArtwork.complete&&menuArtwork.naturalWidth>0)$('menuHero').classList.add('has-artwork');
}

const BREADCRUMBS={settings:['Game Settings','NBA LIVE','SETTINGS'],title:['Select a Game','NBA LIVE','CHOOSE EDITION'],menu:['Main Menu','NBA LIVE','MAIN MENU'],select:['Team Selection','PLAY NOW','SELECT TEAMS'],lineups:['Starting Lineups','PLAY NOW','STARTING FIVE']};
function showScreen(next){
 state.screen=next;
 for(const s of ['title','menu','settings','select','lineups'])$(s+'View').classList.toggle('active',s===next);
 const [name,root,end]=BREADCRUMBS[next];$('pageName').textContent=name;$('breadcrumbRoot').textContent=root;$('breadcrumbEnd').textContent=end;
 if(next==='menu'){$('menuGameTitle').textContent=GAME_LABELS[state.game];$('activeEditionStatus').textContent=GAME_LABELS[state.game]+' selected'}
 clearGamepadFocus();
}
function chooseGame(year){
 if(!GAME_LABELS[year])return;
 if(state.game&&state.game!==year&&!confirmSettingsDiscard())return;
 state.game=year;$('app').dataset.edition=year;updateMenuArtwork(year);if(gfxIni.game!==year)gfxIni.game=null;writePref('nba-ui-game',year);
 nativeCatalog.loaded=false;nativeCatalog.game=null;nativeCatalog.error='';
 controllerUi.loadedGame=null;controllerUi.devices=[];controllerUi.selections.clear();updateAssignment();
 presentationCatalogGame=null;populatePresentationPackages([]);
 for(const side of ['left','right']){jerseyPreview[side].data=null;jerseyPreview[side].latest=++jerseyRequestSeq;}
 if(settingsUi.game!==year){settingsUi.game=year;resetSettingsReference()}
 sendNative({type:'selectGame',game:year});
 // The host changes the game asynchronously; native state will request fresh DBF/settings later.
 document.querySelectorAll('.edition-card').forEach(el=>el.classList.toggle('last-picked',el.dataset.game===year));
 $('previousGameHint').textContent='Last selected: '+GAME_LABELS[year]+' · Select any edition to continue.';
 showScreen('menu');
}
const previousGame=readPref('nba-ui-game');
if(GAME_LABELS[previousGame]){
 document.querySelector('[data-game="'+previousGame+'"]').classList.add('last-picked');
 $('previousGameHint').textContent='Last selected: '+GAME_LABELS[previousGame]+' · Select an edition to continue.';
}
document.querySelectorAll('.edition-card').forEach(btn=>btn.addEventListener('click',()=>chooseGame(btn.dataset.game)));
$('changeGameBtn').addEventListener('click',()=>showScreen('title'));
$('playNowBtn').addEventListener('click',()=>{showScreen('select');updateGlobalTransitionHint();requestNativeCatalog();requestControllerCatalog();if(nativeConnected)sendNative({type:'settingsDatRequest',game:state.game});});
// Normal launch intentionally skips Play Now state and does not stage/save
// settings.dat, main.ini graphics, overlay, lineup, or controller UI edits.
$('launchDefaultBtn').addEventListener('click',()=>{
 if(!nativeConnected){alert('This option requires the Windows WebView2 launcher.');return;}
 if(!state.game)return;
 if(hasSettingsEdits()&&!confirm('Launch with the last SAVED main.ini and settings.dat values? Unsaved Settings changes will not be applied.'))return;
 $('launchDefaultBtn').disabled=true;
 $('nativeIniStatus').textContent='Starting the game normally…';
 sendNative({type:'launchDefaultGame',game:state.game});
});

$('selectBackBtn').addEventListener('click',()=>showScreen('menu'));
function advance(){
 state.selected.left=0;state.selected.right=0;
 initLineup('left');initLineup('right');
 const left=byTeam($('leftTeam').value),right=byTeam($('rightTeam').value);
 $('matchupText').textContent=left.id+' vs '+right.id;
 $('settingsSummary').textContent=[$('quarter').value,$('skill').value,$('atmosphere').selectedOptions[0]?.textContent||'Normal',$('atmosphere').value!=='OFF'&&playoffSeries.game>0?`Game ${playoffSeries.game} (${playoffSeries.homeWins}-${playoffSeries.awayWins})`:null,$('style').value,resolvedVenue().name].filter(Boolean).join(' · ')+' · Starting five ready to apply';
 showScreen('lineups');
}
$('advanceBtn').addEventListener('click',advance);
$('backBtn').addEventListener('click',()=>showScreen('select'));
function sendLaunchRequest(){
 if(!launchPending)return;
 const payload=launchPending;launchPending=null;
 sendNative({type:'launchGame',...payload});
 $('startBtn').disabled=true;
 $('settingsSummary').textContent='Requesting native launch…';
}
function beginNativeLaunch(){
 if(!nativeConnected){alert('Browser preview only. Use the Windows WebView2 launcher to start the game.');return}
 if(!nativeCatalog.loaded||nativeCatalog.game!==state.game){alert(nativeCatalog.error||'Teams have not loaded from teams.dbf yet. Return to Play Now and reload.');return}
 if(!settingsUi.draft||!settingsUi.path||!['Documents settings.dat','Installed settings.dat','Selected settings.dat'].includes(settingsUi.source)){
  alert('A real settings.dat has not been loaded. Open Documents / NBA LIVE XX / settings / settings.dat before launching.');return;
 }
 if(!stagePlayNowSettings()){alert('Unable to map Play Now controls to this edition’s settings.dat.');return}
 if($('atmosphere').value!=='OFF'&&validateSeries(playoffSeries)){alert('Invalid playoff series setup. Open Configure playoff series and correct the record.');return}
 const away=byTeam($('leftTeam').value),home=byTeam($('rightTeam').value);
 let awayFive,homeFive;
 try{awayFive=startingFiveForLaunch('left');homeFive=startingFiveForLaunch('right')}
 catch(e){alert(e.message);return}
 const payload={game:state.game,awayTeamNum:Number(away.id),homeTeamNum:Number(home.id),
  awayJerseyId:Number($('leftJersey').value),homeJerseyId:Number($('rightJersey').value),
  venueTeamNum:$('arenaMode').value==='default'?-1:($('venue').value==='auto'?Number($('rightTeam').value):Number($('venue').value)),
  arenaMode:$('arenaMode').value,
  awayStarting5:awayFive.positions,homeStarting5:homeFive.positions,
  awayStartingPlayerIds:awayFive.playerIds,homeStartingPlayerIds:homeFive.playerIds,
  atmosphere:$('atmosphere').value,presentationPackage:$('presentationPackage').disabled?'':$('presentationPackage').value,
  series:{...playoffSeries},assignment:{keyboard:state.assignment.keyboard,
   configSource:controllerUi.configSource,keyboardConfig:controllerUi.keyboardConfig,keyboardPlayerLock:controllerUi.keyboardPlayerLock,
   controllers:controllerUi.devices.map(d=>({id:d.id,side:controllerUi.selections.get(d.id)?.side||'neutral',
    config:controllerUi.selections.get(d.id)?.config||'',nativeSlot:controllerUi.selections.get(d.id)?.nativeSlot??-1,playerLock:controllerUi.selections.get(d.id)?.playerLock??-1}))}};
 if(!Number.isInteger(payload.awayTeamNum)||!Number.isInteger(payload.homeTeamNum))return;
 launchPending=payload;
 if(hasSettingsEdits()){
  if(gfxIni.dirty.size&&gfxIni.source!=='installed'){launchPending=null;alert('Connect main.ini before launching.');return}
  saveAllSettings();
  if(!saveQueue.active){launchPending=null;return}
 }else sendLaunchRequest();
}
$('startBtn').addEventListener('click',beginNativeLaunch);
function backOne(){
 if(state.screen==='settings')showScreen('menu');
 else if(state.screen==='lineups')showScreen('select');
 else if(state.screen==='select')showScreen('menu');
 else if(state.screen==='menu')showScreen('title');
}
document.addEventListener('keydown',e=>{
 // Shift + left/right moves the keyboard icon from anywhere in Play Now,
 // except when an editing dialog is open. Plain arrows remain native to inputs.
 if(state.screen==='select'&&e.shiftKey&&!e.altKey&&!e.ctrlKey&&!e.metaKey&&
    (e.key==='ArrowLeft'||e.key==='ArrowRight')&&
    $('controllerDialog').hidden&&$('playoffDialog').hidden){
  e.preventDefault();shiftAssignment('keyboard',e.key==='ArrowLeft'?-1:1);return;
 }
 if(e.key==='Escape'){
  if(!$('themeTransitionDialog').hidden){closeThemeTransitions();e.preventDefault()}
  else if(!$('playoffDialog').hidden){closePlayoffDialog();e.preventDefault()}
  else if(editing){pressB();e.preventDefault()}else if(document.activeElement?.tagName!=='SELECT'){backOne();e.preventDefault()}
 }
});
/* Browser Gamepad API. Navigate screens with D-pad/left stick, A select, B back.
   On controller icon focus, D-pad left/right moves that device through away/neutral/home. */
let focused=null,editing=null,prevB=[],lastNav=0,lastBtnAt=0,wasConnected=false;
function controlList(){
 const view=$(state.screen+'View');
 return [$('themeSelect'),...view.querySelectorAll('select,button,input[type=range]')].filter(el=>!el.disabled&&el.getClientRects().length>0);
}
function clearGamepadFocus(){
 if(focused)focused.classList.remove('gp-focus');
 if(editing?.node)editing.node.classList.remove('gp-edit');
 focused=null;editing=null;
}
function setGamepadFocus(el){
 if(!el)return;
 if(focused)focused.classList.remove('gp-focus');
 focused=el;focused.classList.add('gp-focus');focused.focus({preventScroll:true});
}
function moveFocus(delta){
 const arr=controlList();if(!arr.length)return;
 const idx=arr.indexOf(focused);setGamepadFocus(arr[idx<0?(delta<0?arr.length-1:0):(idx+delta+arr.length)%arr.length]);
}
function changeSelect(sel,dir){
 let next=sel.selectedIndex;const len=sel.options.length;
 for(let j=0;j<len;j++){
  next=(next+dir+len)%len;
  if(!sel.options[next].disabled){
   sel.selectedIndex=next;sel.dispatchEvent(new Event('change',{bubbles:true}));
   if(!sel.isConnected&&sel.dataset.side){
    const fresh=$(sel.dataset.side+'Roster').children[Number(sel.dataset.slot)]?.querySelector('select');
    if(fresh){setGamepadFocus(fresh);if(editing){editing.node=fresh;fresh.classList.add('gp-edit')}}
   }
   break;
  }
 }
}
function pressA(){
 if(editing){editing.node.classList.remove('gp-edit');editing=null;return}
 if(!focused){moveFocus(1);return}
 if(focused.tagName==='SELECT'||(focused.tagName==='INPUT'&&focused.type==='range')){editing={node:focused,value:focused.value};focused.classList.add('gp-edit');return}
 focused.click();
}
function pressB(){
 if(editing){
  const {node,value}=editing;editing=null;node.classList.remove('gp-edit');
  if(node.value!==value){node.value=value;node.dispatchEvent(new Event(node.type==='range'?'input':'change',{bubbles:true}));
   if(!node.isConnected&&node.dataset.side){const fresh=$(node.dataset.side+'Roster').children[Number(node.dataset.slot)]?.querySelector('select');if(fresh)setGamepadFocus(fresh)}
  }
  return;
 }
 backOne();
}
function nav(dir){
 if(editing){if(editing.node.tagName==='INPUT'&&editing.node.type==='range'){const r=editing.node;let n=Number(r.value)+(dir==='up'||dir==='left'?-1:1);r.value=String(Math.max(Number(r.min||0),Math.min(Number(r.max||100),n)));r.dispatchEvent(new Event('input',{bubbles:true}));}else changeSelect(editing.node,dir==='up'||dir==='left'?-1:1);return}
 if(focused=== $('keyboardChip')||focused?.dataset?.controllerIndex!==undefined){
  if(dir==='left'||dir==='right'){
   shiftAssignment(focused===$('keyboardChip')?'keyboard':'joystick'+focused.dataset.controllerIndex,dir==='left'?-1:1);return;
  }
 }
 moveFocus(dir==='up'||dir==='left'?-1:1);
}
function readPad(){
 try{
  const pads=navigator.getGamepads?.()||[];const gp=[...pads].find(Boolean);
  if(Boolean(gp)!==wasConnected){
   wasConnected=Boolean(gp);
   if(!nativeConnected)requestControllerCatalog();
  }
  if(gp){
   const buttons=gp.buttons.map(b=>b.pressed),now=performance.now(),hit=n=>buttons[n]&&!prevB[n];
   if(hit(0)&&now-lastBtnAt>140){pressA();lastBtnAt=now}
   if(hit(1)&&now-lastBtnAt>140){pressB();lastBtnAt=now}
   const y=gp.axes[1]||0,x=gp.axes[0]||0;
   const dir=(buttons[12]||y<-.65)?'up':(buttons[13]||y>.65)?'down':(buttons[14]||x<-.65)?'left':(buttons[15]||x>.65)?'right':null;
   if(dir&&now-lastNav>175){nav(dir);lastNav=now}
   prevB=buttons;
  }else prevB=[];
 }catch(e){/* Unsupported host: mouse/keyboard still work. */}
 requestAnimationFrame(readPad);
}
requestAnimationFrame(readPad);

/* ----- GAME SETTINGS · per-game settings.dat schemas (bundled, reference only) ----- */
// SETTINGS_CATALOG is defined in settings-catalog.js.

const DETAIL_NAMES=['PC_INGAME_RESOLUTION','PC_TEXTURE_FILTER','PC_PRESET_DEFAULTS','PC_PLAYERS_DETAIL','PC_BENCH_PLAYERS','PC_ENVIRONMENT','PC_LIGHTING','PC_REFLECTIONS','PC_TEXTURE_DETAIL','PC_BRIGHTNESS'];
const DETAIL_BOOL_NAMES=['PC_TRIPLE_BUFFER','PC_VSYNC','PC_CROWD_ANIMATIONS','PC_SHADOWS'];

// Exact menu value arrays decoded from NBA Live 06 dtlstngs.apt / dtlstngs.const.
// The same labels are tentatively presented for 2005/07/08, pending those games' menu assets.
const DETAIL_ENUMS={
 'SETTINGS_PC_TEXTURE_FILTER': [[0,'Bilinear'],[1,'Trilinear'],[2,'Anisotropic']],
 'SETTINGS_PC_PRESET_DEFAULTS': [[0,'Low'],[1,'Medium'],[2,'High'],[3,'Max'],[4,'Custom']],
 'SETTINGS_PC_PLAYERS_DETAIL': [[1,'Low'],[2,'High']],
 'SETTINGS_PC_BENCH_PLAYERS': [[0,'Off'],[1,'Low'],[2,'Medium'],[3,'High']],
 'SETTINGS_PC_ENVIRONMENT': [[0,'Low'],[1,'Medium'],[2,'High'],[3,'Max']],
 'SETTINGS_PC_LIGHTING': [[0,'Off'],[1,'On']],
 'SETTINGS_PC_REFLECTIONS': [[0,'Off'],[1,'Low'],[2,'Medium'],[3,'High']],
 'SETTINGS_PC_TEXTURE_DETAIL': [[0,'Low'],[1,'Medium'],[2,'High'],[3,'Maximum']]
};

// Field groups are opt-in and constrained by each game's independent settings.dat schema.
const RULE_FIELDS=['FOUL_OUT','BACK_COURT','GOAL_TENDING','HALF_COURT_CLOCK','HAS_3_POINT_LINE','ILLEGAL_DEFENSE','INBOUND_CLOCK','INBOUND_AT_FULL_COURT','OUT_OF_BOUNDS','SHOT_CLOCK','THREE_IN_KEY','TRAVELING'];
// Live 06 original menu grouping reconstructed from prefs.const / ingmset.const.
// Additional schema fields remain available, but are explicitly separated from menu controls.
const PREFERENCE_SECTIONS={
 'Original Preferences menu':['AUDIO_MODE','INDICATOR_PLAYERS','VOLUME_MUSIC_FE','VOLUME_MUSIC_IN_GAME','VOLUME_SPEECH','VOLUME_ON_COURT_SPEECH','VOLUME_SFX','VOLUME_ARENA','VOLUME_AMBIENT_SFX'],
 'Additional interface settings':['DISPLAY_MOMENTUM','SCORE_OVERLAY','PLAY_BY_PLAY','INJURY_NOTIFICATIONS'],
 'Additional audio settings':['VOLUME_NETWORK_SPEECH']
};
const INGAME_SECTIONS={
 'Original In-Game Settings menu':['SKILL_LEVEL','PERIOD_LENGTH','CPU_ASSISTANCE','USER_SHOT_CONTROL','DISPLAY_STAMINA','FREESTYLE_OVERLAY'],
 'Additional gameplay settings':['GAMEPLAY_STYLE','USE_GAME_SKILL_LEVEL','INJURIES','FATIGUE_EFFECT','ONE_TOUCH_PASS'],
 'Additional game timing':['PERIOD_LENGTH_OVERTIME','PERIOD_LENGTH_SIM_GAME','PERIOD_LENGTH_IN_SECONDS'],
 'Additional camera & presentation':['AUTO_REPLAY']
};
// The labels below come from the *original NBA Live 06 menu assets* and from
// locale.eng's English text pool, not humanization of internal enum names.
// Use the same names provisionally for other NBA Live releases until their menus are inspected.
// Shared canonical-name dictionary: identical SETTINGS_* identifiers use the
// same Live 06/localized display label in 2005, 06, 07 and 08. Do NOT share
// schema offsets, field widths or unknown numeric directions across games.
const SHARED_NATIVE_LABELS={
 SETTINGS_GAMEPLAY_STYLE:'Game Style',
 SETTINGS_SKILL_LEVEL:'Skill Level',
 SETTINGS_PERIOD_LENGTH:'Quarter Length',
 SETTINGS_CPU_ASSISTANCE:'Keep Scores Close',
 SETTINGS_USER_SHOT_CONTROL:'Shot Control',
 SETTINGS_DISPLAY_STAMINA:'Stamina Bar',
 SETTINGS_CURRENT_CAMERA:'Camera View',
  SETTINGS_3P_COMP_CAMERA:'3-Point Contest Camera',
 SETTINGS_FREESTYLE_OVERLAY:'Freestyle Overlays',
 SETTINGS_AUDIO_MODE:'Audio Mode',
 SETTINGS_INDICATOR_PLAYERS:'Player Indicator',
 SETTINGS_VOLUME_MUSIC_FE:'Menu Music Volume',
 SETTINGS_VOLUME_MUSIC_IN_GAME:'In-Game Music Volume',
 SETTINGS_VOLUME_SPEECH:'Commentary Volume',
 SETTINGS_VOLUME_ON_COURT_SPEECH:'On-Court Speech Volume',
 SETTINGS_VOLUME_SFX:'Sound F/X Volume',
 SETTINGS_VOLUME_ARENA:'Arena Volume',
 SETTINGS_VOLUME_AMBIENT_SFX:'Ambient SF/X Volume',
 SETTINGS_VOLUME_EA_SPORTS_TALK:'EA Sports Talk Volume',
 SETTINGS_BACK_COURT:'Back Court Violation',
 SETTINGS_HALF_COURT_CLOCK:'8 Second Half Court',
 SETTINGS_GOAL_TENDING:'Goaltending',
 SETTINGS_ILLEGAL_DEFENSE:'Defensive 3 Seconds',
 SETTINGS_INBOUND_CLOCK:'5 Second Inbounding',
 SETTINGS_SHOT_CLOCK:'Shot Clock',
 SETTINGS_THREE_IN_KEY:'3 In The Key',
 SETTINGS_OUT_OF_BOUNDS:'Out Of Bounds',
 SETTINGS_TRAVELING:'Traveling'
};
// Fixed legal values backed by the original menu, the user-supplied
// configuration tables or the byte/boolean types. The executable can query
// SETTINGS_MIN / SETTINGS_MAX dynamically; don't guess those limits here.
// Each row uses a canonical SETTINGS_* name, independent of game version.
const FIXED_VALUE_RANGES={
 'SETTINGS_GAMEPLAY_STYLE': [0,1],
 'SETTINGS_FOUL_OUT': [0,9],
 'SETTINGS_PC_TEXTURE_FILTER': [0,2],
 'SETTINGS_PC_PRESET_DEFAULTS': [0,4],
 'SETTINGS_PC_PLAYERS_DETAIL': [1,2],
 'SETTINGS_PC_BENCH_PLAYERS': [0,3],
 'SETTINGS_PC_ENVIRONMENT': [0,3],
 'SETTINGS_PC_LIGHTING': [0,1],
 'SETTINGS_PC_REFLECTIONS': [0,3],
 'SETTINGS_PC_TEXTURE_DETAIL': [0,3],
 // Live 06 in-game menu available choices. Range transferred by canonical ID;
 // 05/07/08 game-side behavior has not yet been independently confirmed.
 'SETTINGS_SKILL_LEVEL': [0,3],
 'SETTINGS_PERIOD_LENGTH': [2,12],
 'SETTINGS_PC_BRIGHTNESS': [0,100]
};
// User-confirmed volume range. Each channel is independent; preserve unusual raw
// reference values (notably EA_SPORTS_TALK=100) until the user explicitly edits it.
function isVolumeField(field){return field.name.startsWith('SETTINGS_VOLUME_')}
// Executable camera-name tables (Live 2005, Live 06, Live 07).
// Suffix N in SETTINGS_CAMERA_AUTO_ZOOM_N / ZOOM_LEVEL_N refers to camera ID N.
// Live 05 has the identities, but no per-camera zoom/auto-zoom settings.dat array.
// Live 08 currently has only the original GUI's seven verified main camera labels;
// IDs 7-15 are deliberately left unidentified, never assigned another edition's names.
const CAMERA_NAMES_0506=[
 'Sideline','Baseline Low','Press Box','Baseline High','Center Court',
 'Overhead','Side Overhead','Dunk Contest Camera','Head to Head',
 '1st Person','3rd Person Close','3rd Person Far',
 'TV Close','TV Far','Dynamic','Blackout'
];
const CAMERA_NAMES_07=[
 'Baseline Low','Baseline Mid','Baseline High','Press Box',
 'Overhead','Side Overhead','Dunk Contest Camera','Head to Head',
 '1st Person','3rd Person Close','3rd Person Far',
 'TV Close','TV Far','Dynamic','Blackout'
];
const CAMERA_NAMES_08=[
 'Baseline Low','Baseline Mid','Baseline High',
 'Broadcast','On Court','Skybox','Lower Bowl'
];
const CAMERA_NAMES={
 '2005':CAMERA_NAMES_0506,
 '2006':CAMERA_NAMES_0506,
 '2007':CAMERA_NAMES_07,
 '2008':CAMERA_NAMES_08
};
// Only names recovered in the executable (05/06/07) or original GUI (08)
// are offered to CURRENT_CAMERA. Named camera IDs outside the original 5v5
// dropdown are experimental and could fail in the chosen game mode.
function cameraName(slot){return CAMERA_NAMES[state.game]?.[slot]||null;}
function cameraSlotLabel(slot){
 const name=cameraName(slot);
 return name?`${slot} · ${name}`:`${slot} · Unidentified camera (experimental)`;
}
function activeCameraOptions(){
 return (CAMERA_NAMES[state.game]||[]).map((name,id)=>[id,`${id} · ${name}${id>=(state.game==='2007'?4:state.game==='2008'?7:5)?' (experimental)':''}`]);
}
// Per-camera profile slots form ONE shared array. They are NOT contiguous
// 5v5/Dunk/3-Point blocks. The mode tabs select which active-camera field is
// shown, but every profile can be inspected from any tab.
const CAMERA_ZOOM_PROVISIONAL_MAX=16;
function cameraModeIndices(mode){
 if(state.game==='2005')return []; // 05 has no per-camera arrays
 const available=settingsFields().filter(f=>/^SETTINGS_CAMERA_ZOOM_LEVEL_\d+$/.test(f.name))
   .map(f=>Number(f.name.match(/_(\d+)$/)[1]));
 return available.sort((a,b)=>a-b);
}
function selectedCameraSlot(){
 const opts=cameraModeIndices(settingsUi.cameraMode);
 if(!opts.length)return -1;
 // 5v5 and 3-point use their actual saved selected camera as the profile.
 // Only Dunk Contest has no independently verified active-camera field, so
 // its single selector chooses which zoom profile is being inspected.
 const activeName=settingsUi.cameraMode==='5v5'?'SETTINGS_CURRENT_CAMERA':
   settingsUi.cameraMode==='3point'?'SETTINGS_3P_COMP_CAMERA':null;
 const field=activeName&&settingsFields().find(f=>f.name===activeName);
 if(field && settingsUi.draft){
   const active=getUnsigned(settingsUi.draft,field.offset,field.width);
   if(opts.includes(active))return active;
 }
 if(settingsUi.cameraMode==='dunk'){
   const picked=settingsUi.cameraPick[state.game+'@dunk'];
   if(opts.includes(picked))return picked;
   const dunkId=(CAMERA_NAMES[state.game]||[]).indexOf('Dunk Contest Camera');
   if(opts.includes(dunkId))return dunkId;
 }
 return opts[0];
}
function settingLabel(field){if(/^SETTINGS_CAMERA_AUTO_ZOOM_\d+$/.test(field.name))return 'Auto Zoom';if(/^SETTINGS_CAMERA_ZOOM_LEVEL_\d+$/.test(field.name))return 'Zoom Level';return SHARED_NATIVE_LABELS[field.name]||field.label;}
function settingValueBounds(field){
 if(field.kind==='ai')return [0,100];
 if(field.kind==='boolean')return [0,1];
 if(field.name==='SETTINGS_PC_INGAME_RESOLUTION')return [0,state.game==='2008'?15:9];
 if(field.name==='SETTINGS_CURRENT_CAMERA')return [0,(CAMERA_NAMES[state.game]||[]).length-1];
 if(/^SETTINGS_CAMERA_ZOOM_LEVEL_\d+$/.test(field.name))return [0,CAMERA_ZOOM_PROVISIONAL_MAX];
 if(field.name==='SETTINGS_3P_COMP_CAMERA')return [0,15];
 if(isVolumeField(field))return [0,16];
 return FIXED_VALUE_RANGES[field.name]||null;
}
// Fixed choices in the original Live 06 In-Game Settings menu. The menu's
// skill option names and quarter lengths are confirmed, and the displayed
// numeric mapping follows the selected enum sequence; only 06 assets inspected.
const INGAME_ENUMS={
 'SETTINGS_SKILL_LEVEL':[[0,'Rookie'],[1,'Starter'],[2,'All-Star'],[3,'Superstar']],
 'SETTINGS_PERIOD_LENGTH':Array.from({length:11},(_,i)=>[i+2,`${i+2} Minutes`])
};
const RESOLUTIONS_0507=[[640,480],[800,600],[1024,768],[1280,720],[1280,1024],[1366,768],[1440,900],[1600,900],[1920,1080],[2560,1440]];
const RESOLUTIONS_08=[[640,480],[800,600],[1024,768],[1280,720],[1280,1024],[1366,768],[1440,900],[1600,900],[1600,1200],[1680,1050],[1920,1080],[2560,1440],[3440,1440],[3840,1080],[3840,1200],[3840,1600]];
function resolutionBase(){return state.game==='2008'?RESOLUTIONS_08:RESOLUTIONS_0507;}
function currentMenuResolution(){
 if(gfxIni.game!==state.game)ensureGraphicsSource();
 const w=Number(gfxIni.draft.RES_X),h=Number(gfxIni.draft.RES_Y);
 return Number.isInteger(w)&&Number.isInteger(h)&&w>0&&h>0?[w,h]:null;
}
function resolutionInfoForMenu(menu){
 const base=resolutionBase();
 const modes=base.map(([w,h])=>({w,h}));
 const found=menu?base.findIndex(([w,h])=>w===menu[0]&&h===menu[1]):-1;
 const versionSwap=(state.game==='2007'||state.game==='2008');
 // GameLive07/08.cpp swaps a known startup mode into *physical* slot 1;
 // custom startup dimensions match no slot and do not cause a swap.
 if(versionSwap&&found>=0&&found!==1){const t=modes[1];modes[1]=modes[found];modes[found]=t;}
 const options=base.map(([w,h])=>[modes.findIndex(m=>m.w===w&&m.h===h),`${w} × ${h}`]);
 return {options,configuredIndex:found,custom:found<0,hasMapping:!!menu,
   verified:nativeIniGame===state.game&&nativeIniSource==='installed'&&
     gfxIni.dirty.has('RES_X')===false&&gfxIni.dirty.has('RES_Y')===false};
}
function resolutionInfo(){
 const menu=currentMenuResolution();
 if(menu)return resolutionInfoForMenu(menu);
 const base=resolutionBase();
 const fallback=Number.isInteger(settingsUi.manualStartup[state.game])?base[settingsUi.manualStartup[state.game]]:null;
 return resolutionInfoForMenu(fallback);
}
function inGameResolutionDimensions(){
 const f=settingsFields().find(f=>f.name==='SETTINGS_PC_INGAME_RESOLUTION');
 if(!f||!settingsUi.draft)return null;
 const physical=getUnsigned(settingsUi.draft,f.offset,f.width);
 const opts=resolutionInfo().options;
 const index=opts.findIndex(([id])=>id===physical);
 return index<0?null:resolutionBase()[index];
}
function stageInGameResolution(physical){
 const f=settingsFields().find(f=>f.name==='SETTINGS_PC_INGAME_RESOLUTION');
 if(!f||!settingsUi.draft||!Number.isInteger(physical)||physical<0||physical>=resolutionBase().length)return false;
 setUnsigned(settingsUi.draft,f.offset,f.width,physical);
 const key=f.name+'@arcade';
 if(physical===getUnsigned(settingsUi.original,f.offset,f.width))settingsUi.dirty.delete(key);
 else settingsUi.dirty.set(key,{name:f.name,bank:'arcade',value:physical});
 return true;
}
function validMenuResolution(w,h){
 return Number.isInteger(w)&&w>=320&&w<=8192&&Number.isInteger(h)&&h>=240&&h<=4320;
}
function stageMenuResolution(w,h){
 if(!validMenuResolution(w,h))return false;
 if(!gfxIni.original.RES_X||!gfxIni.original.RES_Y)return false;
 // Preserve the *logical* in-game display resolution when Live 07/08
 // remaps the physical settings.dat ID after the startup resolution changes.
 const existingInGame=inGameResolutionDimensions();
 if(!markGraphicsEdit('RES_X',w)||!markGraphicsEdit('RES_Y',h))return false;
 if(existingInGame){
   const base=resolutionBase();
   const logical=base.findIndex(([x,y])=>x===existingInGame[0]&&y===existingInGame[1]);
   if(logical>=0)stageInGameResolution(resolutionInfo().options[logical][0]);
 }
 refreshSettingsView();
 return true;
}
function activeSettingsSections(){
 const group=settingsUi.category;
 const fields=settingsFields();
 const lookup=names=>names.map(n=>fields.find(f=>f.name==='SETTINGS_'+n)).filter(Boolean);
 if(group==='gameplay')return [{'title':'',fields:fields.filter(r=>r.kind==='ai'&&r.group===settingsUi.group)}];
 if(group==='detail')return [{'title':'',fields:lookup([...DETAIL_NAMES,...DETAIL_BOOL_NAMES].filter(n=>n!=='PC_INGAME_RESOLUTION'))}];
 if(group==='rules')return [{'title':'',fields:lookup(RULE_FIELDS)}];
 if(group==='camera'){
   const base=settingsUi.cameraMode==='5v5'?['CURRENT_CAMERA','CAMERA_CUTS']:settingsUi.cameraMode==='3point'?['3P_COMP_CAMERA']:[];
   const slot=selectedCameraSlot();
   const profile=slot<0?[]:[`CAMERA_AUTO_ZOOM_${slot}`,`CAMERA_ZOOM_LEVEL_${slot}`];
   return [
     {title:settingsUi.cameraMode==='5v5'?'Game Camera':settingsUi.cameraMode==='3point'?'3-Point Camera':'Dunk Camera',fields:lookup(base)},
     {title:slot<0?'No editable camera profiles':`Auto Zoom & Zoom Level · ${cameraSlotLabel(slot)}`,fields:lookup(profile)}
   ].filter(section=>section.fields.length);
 }
 if(group==='raw'){
   const term=settingsUi.rawSearch.toLowerCase().trim();
   const filtered=fields.filter(f=>(settingsUi.rawGroup==='all'||f.kind===settingsUi.rawGroup)&&(!term||f.name.toLowerCase().includes(term)||String(f.id)===term));
   return [{title:`All mapped fields · ${filtered.length} of ${fields.length}`,fields:filtered.flatMap(f=>f.kind==='ai'?[{...f,rawBank:'arcade'},{...f,rawBank:'simulation'}]:[f])}];
 }
 const cfg=group==='preferences'?PREFERENCE_SECTIONS:INGAME_SECTIONS;
 return Object.entries(cfg).map(([title,names])=>({title,fields:lookup(names)})).filter(s=>s.fields.length);
}
function fieldOptions(field){
 if(field.name==='SETTINGS_PC_INGAME_RESOLUTION')return resolutionInfo().options;
 if(field.name==='SETTINGS_FOUL_OUT')return Array.from({length:10},(_,i)=>[i,String(i)]);
 if(field.name==='SETTINGS_CURRENT_CAMERA')return activeCameraOptions();
 if(field.name==='SETTINGS_3P_COMP_CAMERA' && state.game!=='2005')return cameraModeIndices('3point').map(i=>[i,cameraSlotLabel(i)]);
 if(isVolumeField(field))return Array.from({length:17},(_,i)=>[i,`${i}${i===16?' · Maximum':''}`]);
 return DETAIL_ENUMS[field.name]||INGAME_ENUMS[field.name]||null;
}
function settingHelp(field){
 if(field.name==='SETTINGS_PC_INGAME_RESOLUTION'){
   if(state.game==='2007'||state.game==='2008'){
     const map=resolutionInfo();
     return map.verified?'07/08 physical slot 1 follows the installed main.ini startup resolution. These IDs are mapped to current native slots.':map.hasMapping?'Slot mapping based on the selected/reference startup resolution. Verify it matches the game directory whose settings.dat you are editing.':'07/08 uses a startup-dependent slot swap. Set the main.ini startup resolution above before writing resolution changes.';
   }
   return 'The menu values reflect the ten patched video modes; the renderer may still filter unsupported modes.';
 }
 if(field.name==='SETTINGS_PC_BRIGHTNESS')return 'Brightness: 0–100 (user-confirmed).';
 if(field.name==='SETTINGS_PC_PRESET_DEFAULTS')return 'Selecting a preset here changes only the stored preset ID; the original game also changes associated graphics fields.';
 if(field.name==='SETTINGS_PC_TEXTURE_FILTER')return 'Trilinear/anisotropic availability is hardware-dependent.';
 if(field.name==='SETTINGS_FOUL_OUT')return 'Allowed integer values: 0–9.';
 if(field.name==='SETTINGS_GAMEPLAY_STYLE')return 'Confirmed: 0 = Arcade, 1 = Simulation.';
 if(field.name==='SETTINGS_CPU_ASSISTANCE')return 'Original menu label: Keep Scores Close. Stored field: SETTINGS_CPU_ASSISTANCE.';
 if(field.name==='SETTINGS_USER_SHOT_CONTROL')return 'User-confirmed: 0 / False = CPU; 1 / True = User.';
 if(field.name==='SETTINGS_AUDIO_MODE')return 'Original choices are Stereo, Mono, and Dolby Surround. Their stored integer order still needs verification.';
 if(field.name==='SETTINGS_CURRENT_CAMERA')return 'Select any named camera from this edition, including experimental cameras not in the original 5v5 menu. Some may show a blank view or may not work in 5v5; test on a backed-up settings.dat.';
 if(field.name==='SETTINGS_3P_COMP_CAMERA')return '3-Point Contest camera ID. Uses the same per-camera identity table as 5v5. Identities unavailable from the Live 08 executable remain unidentified.';
 if(field.name.startsWith('SETTINGS_CAMERA_ZOOM_LEVEL_'))return 'Zoom 0–16: provisional cap based on saved samples (including 16). Native maximum not independently confirmed.';
 if(field.name.startsWith('SETTINGS_CAMERA_AUTO_ZOOM_'))return 'Enable or disable automatic zoom for this individual camera profile.';
 if(field.name==='SETTINGS_SKILL_LEVEL')return 'Original menu names reused across 2005–08 by SETTINGS_SKILL_LEVEL. The values 0–3 are based on the Live 06 menu.';
 if(field.name==='SETTINGS_PERIOD_LENGTH')return 'Original menu name reused by SETTINGS_PERIOD_LENGTH. Live 06 offers 2–12 minutes; values on other games still need in-game validation.';
 if(isVolumeField(field))return 'Audio volume: 0–16, where 16 is maximum. Unusual values in existing reference files remain untouched until edited.';
 if(['SETTINGS_PERIOD_LENGTH_OVERTIME','SETTINGS_PERIOD_LENGTH_SIM_GAME','SETTINGS_PERIOD_LENGTH_IN_SECONDS','SETTINGS_AUTO_REPLAY','SETTINGS_CUT_SCENES','SETTINGS_INDICATOR_PLAYERS'].includes(field.name))return 'Stored numeric value retained. The executable/menu-specific allowed range has not been confirmed.';
 return '';
}
const settingsUi={game:null,category:'ingame',group:'general',bank:'arcade',draft:null,source:'',path:'',original:null,dirty:new Map(),nativePending:false,manualStartup:{},cameraMode:'5v5',cameraPick:{},developerMode:false,rawSearch:'',rawGroup:'all'};
function decodeBytes(b64){const s=atob(b64),b=new Uint8Array(s.length);for(let i=0;i<s.length;i++)b[i]=s.charCodeAt(i);return b}
function getUnsigned(bytes,offset,width){if(width===1)return bytes[offset];return new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength).getUint32(offset,true)}
function setUnsigned(bytes,offset,width,val){if(width===1)bytes[offset]=val;else new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength).setUint32(offset,val,true)}
function readPlayNowField(name){
 const f=settingsFields().find(x=>x.name===name);return f&&settingsUi.draft?getUnsigned(settingsUi.draft,f.offset,f.width):null;
}
function writePlayNowField(name,value){
 const f=settingsFields().find(x=>x.name===name);if(!f||!settingsUi.draft||!Number.isInteger(value))return false;
 if(f.width===1&&(value<0||value>255))return false;
 setUnsigned(settingsUi.draft,f.offset,f.width,value);
 const key=name+':arcade', original=getUnsigned(settingsUi.original,f.offset,f.width);
 if(original===value)settingsUi.dirty.delete(key);else settingsUi.dirty.set(key,{name,bank:'arcade',value});
 updateCombinedSaveStatus();return true;
}
function syncPlayNowControls(){
 const period=readPlayNowField('SETTINGS_PERIOD_LENGTH');if(period>=2&&period<=12){
  const q=$('quarter');if(![...q.options].some(o=>parseInt(o.value)===period)){const opt=document.createElement('option');opt.value=String(period)+' minutes';opt.textContent=opt.value;q.append(opt)}
  q.value=String(period)+' minutes';
 }
 const skill=readPlayNowField('SETTINGS_SKILL_LEVEL');if(skill>=0&&skill<=3)$('skill').selectedIndex=skill;
 const style=readPlayNowField('SETTINGS_GAMEPLAY_STYLE');if(style===0||style===1)$('style').value=style===0?'Arcade':'Simulation';
}
function stagePlayNowSettings(){
 const minutes=parseInt($('quarter').value,10),skill=$('skill').selectedIndex,style=$('style').value==='Arcade'?0:1;
 if(!Number.isInteger(minutes)||minutes<2||minutes>12||skill<0||skill>3)return false;
 return writePlayNowField('SETTINGS_PERIOD_LENGTH',minutes)&&writePlayNowField('SETTINGS_SKILL_LEVEL',skill)&&writePlayNowField('SETTINGS_GAMEPLAY_STYLE',style);
}
function settingsFields(){return SETTINGS_CATALOG[state.game]?.fields||[]}
function settingsSize(){return SETTINGS_CATALOG[state.game]?.size||0}
function resetSettingsReference(){
 const entry=SETTINGS_CATALOG[state.game];if(!entry)return;
 settingsUi.original=decodeBytes(entry.fileBase64);settingsUi.draft=settingsUi.original.slice();settingsUi.dirty.clear();
 settingsUi.path='';settingsUi.source='Bundled reference (not factory defaults)';
 settingsUi.nativePending=false;refreshSettingsView();
}
function settingsSourceText(){return settingsUi.source||'No settings file loaded'}
function refreshSettingsView(){
  $('settingsSource').textContent=settingsUi.category==='debug'?'Launcher diagnostics · main.ini + DeviceNavigation.ini':settingsSourceText();
  for(const id of ['settingsOpen','settingsReload'])$(id).hidden=settingsUi.category==='debug';
 $('settingsSaveStatus').textContent=settingsUi.path||'Choose Open .dat to select a save file';
 updateCombinedSaveStatus();
 const meta={gameplay:['Gameplay Settings','General / User / CPU · Arcade / Simulation'],detail:['Display Settings','Graphics · resolutions · 3D quality'],rules:['Rules','Foul-out and on-court rule toggles'],preferences:['Preferences','Display elements · audio levels'],ingame:['In-Game Settings','Gameplay · duration · presentation'],camera:['Camera Settings','Profiles · auto zoom · zoom level'],debug:['Debug Console','Launcher diagnostics · tracing · file loading'],raw:['Raw Settings · Developer Mode','Complete settings.dat schema · unsigned values']};
 const [heading,subtitle]=meta[settingsUi.category];
 $('settingsTitle').textContent=heading;
 $('settingsSubtitle').textContent=subtitle;
 for(const [id,cat] of [['navGameplay','gameplay'],['navDetail','detail'],['navRules','rules'],['navPreferences','preferences'],['navInGame','ingame'],['navCamera','camera'],['navRaw','raw'],['navDebug','debug']]){
  $(id).classList.toggle('selected',settingsUi.category===cat);
  $(id).setAttribute('aria-pressed',String(settingsUi.category===cat));
 }
 $('settingsAiTabs').style.display=settingsUi.category==='gameplay'?'flex':'none';
 $('settingsCameraTabs').style.display=settingsUi.category==='camera'?'flex':'none';
 $('settingsRawFilters').style.display=settingsUi.category==='raw'?'flex':'none';
 $('navRaw').hidden=!settingsUi.developerMode;
  $('navDebug').hidden=!settingsUi.developerMode;
 $('devModeToggle').textContent='Developer Mode: '+(settingsUi.developerMode?'On':'Off');
 $('devModeToggle').setAttribute('aria-pressed',String(settingsUi.developerMode));
 document.querySelectorAll('[data-camera-mode]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.cameraMode===settingsUi.cameraMode)));
 document.querySelectorAll('[data-settings-group]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.settingsGroup===settingsUi.group)));
 document.querySelectorAll('[data-settings-bank]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.settingsBank===settingsUi.bank)));
  const sections=settingsUi.category==='debug'?[]:activeSettingsSections();
 const count=sections.reduce((n,s)=>n+s.fields.length,0);
 $('settingsAiCount').textContent=`${count} sliders`;
 $('rawCount').textContent=settingsUi.category==='raw'?`${count} values`:'';
 const info={
   gameplay:`${settingsUi.group.toUpperCase()} · ${settingsUi.bank.toUpperCase()} bank. Sliders are 0–100. Only changed offsets are saved.`,
    detail:`In-Game Resolution uses settings.dat; Menu Resolution (including experimental custom sizes) uses main.ini. Match In-Game stages both files separately. Bench Players: Off/Low/Medium/High.`,
   rules:'Foul Out is 0–9. Other rules are Boolean (Off/On). Only fields present in this game version are shown.',
   preferences:'Audio volumes: 0–16 (16 maximum). Camera IDs are version-specific. Audio Mode numeric ordering remains unverified.',
   ingame:'Game Style: 0 Arcade / 1 Simulation. All editions support quarter lengths of 2–12 minutes.',
    camera:state.game==='2005'?'Live 2005 has named camera choices, but its settings.dat has no individual Auto Zoom/Zoom Level fields.':'Changing Game Camera or 3-Point Camera immediately selects that camera’s Zoom / Auto Zoom profile. Dunk Contest has a single profile picker because its active-camera setting is not verified. Zoom maximum 16 remains provisional.',
     raw:'Developer Mode · all schema fields including hidden mode, state and experimental values. Only change fields you understand; Save backs up existing files.',
     debug:'Developer Mode · diagnostic log switches and fast loading. Device Navigation uses its own DeviceNavigation.ini file; all other switches below use main.ini.'
 };
 const rootContainer=$('settingsRows');rootContainer.replaceChildren();
 rootContainer.classList.toggle('settings-detail-list',settingsUi.category!=='gameplay');
 const panelHtml=window.__settingsPanels?.[settingsUi.category]||'';
 if(panelHtml)rootContainer.insertAdjacentHTML('beforeend',panelHtml);
 $('settingsInfo').textContent=rootContainer.querySelector('[data-panel-help]')?.getAttribute('data-panel-help')||info[settingsUi.category];
 const root=rootContainer.querySelector('[data-settings-fields]')||rootContainer;
   if(settingsUi.category==='detail'){renderDisplayResolutionPair(root);renderGraphicsIniEditor(root,'display');}
  if(settingsUi.category==='debug')renderGraphicsIniEditor(root,'debug');
 if(settingsUi.category==='preferences'&&state.game==='2006')renderGraphicsIniEditor(root,'audio');
 if(settingsUi.category==='ingame')renderGraphicsIniEditor(root,'presentation');
  if(settingsUi.category==='raw')renderRawDeveloperCrowdInfo(root);
 if(settingsUi.category==='camera' && settingsUi.cameraMode==='dunk'){
   const picker=document.createElement('div');picker.className='resolution-override camera-profile-picker';
   const label=document.createElement('label');label.textContent='Dunk camera profile';
   const select=document.createElement('select');select.className='settings-enum-select';select.id='cameraProfilePicker';select.setAttribute('aria-label','Camera profile to edit');
   const slots=cameraModeIndices(settingsUi.cameraMode);
   for(const i of slots){const option=document.createElement('option');option.value=i;option.textContent=cameraSlotLabel(i);select.append(option)}
   if(slots.length){select.value=String(selectedCameraSlot());select.addEventListener('change',()=>{settingsUi.cameraPick[state.game+'@'+settingsUi.cameraMode]=Number(select.value);refreshSettingsView()})}
   else{select.disabled=true;const o=document.createElement('option');o.textContent='No per-camera zoom fields in settings.dat';select.append(o)}
   const note=document.createElement('p');note.textContent='No verified independent Dunk Contest camera selector was found in settings.dat. This chooses one profile to edit; it does not change the active 5v5 camera.';
   picker.append(label,select,note);root.append(picker);
 }
  if(settingsUi.category==='debug')return;
  if(!settingsUi.draft){root.textContent='No settings.dat reference is available.';return}
 for(const section of sections){
  if(section.title){const heading=document.createElement('h3');heading.className='settings-section-heading';heading.textContent=section.title;root.append(heading);}
  for(const f of section.fields){
   const secondary=(settingsUi.category==='gameplay'&&settingsUi.bank==='simulation')||(settingsUi.category==='raw'&&f.rawBank==='simulation');
    const isRaw=settingsUi.category==='raw';
   const offset=secondary?f.secondOffset:f.offset;if(offset==null)continue;
   const row=document.createElement('div');row.className='settings-row';row.dataset.field=f.name;row.dataset.game=state.game;
   const fieldMeta=document.createElement('div');
   const name=document.createElement('div');name.className='field-name';name.textContent=isRaw?f.name+(f.kind==='ai'?' · '+(secondary?'Simulation':'Arcade'):''):settingLabel(f);name.title=f.name;
   const details=document.createElement('div');details.className='field-meta';const bounds=isRaw?null:settingValueBounds(f);details.textContent=`ID ${f.id} · 0x${offset.toString(16).toUpperCase().padStart(3,'0')} · ${f.width===1?'byte':'uint32'}${isRaw?' · raw storage':bounds?' · '+bounds[0]+'–'+bounds[1]:''}`;
   fieldMeta.append(name,details);
   const help=isRaw?(f.kind==='ai'?'Raw AI bank value (0–100).':f.kind==='boolean'?'Raw Boolean value (0 or 1).':'Raw unsigned integer; the normal menu may apply a stricter limit.'):settingHelp(f);
   if(help){const hint=document.createElement('div');hint.className='field-help';hint.textContent=help;fieldMeta.append(hint);}
   const options=isRaw?null:fieldOptions(f);
   const knownBounds=isRaw?(f.kind==='ai'?[0,100]:f.kind==='boolean'?[0,1]:null):settingValueBounds(f);const min=knownBounds?knownBounds[0]:0;const max=knownBounds?knownBounds[1]:(f.width===1?255:4294967295);
   const current=()=>getUnsigned(settingsUi.draft,offset,f.width);
   const num=document.createElement('input');num.type='number';num.min=String(min);num.max=String(max);num.step='1';num.dataset.field=f.name;num.dataset.bank=secondary?'simulation':'arcade';
   num.setAttribute('aria-label',settingLabel(f)+(f.kind==='ai'?' '+settingsUi.bank:''));
   num.value=current();num.className=f.kind!=='ai'?'detail-num':'';
   const markChange=raw=>{
     if(!isRaw&&f.name==='SETTINGS_PC_INGAME_RESOLUTION' && (state.game==='2007'||state.game==='2008') && !resolutionInfo().hasMapping)return false;
     if(!/^\d+$/.test(String(raw)))return false;
     const v=Number(raw);if(!Number.isSafeInteger(v)||v<min||v>max)return false;
     if(!isRaw&&options && !options.some(([code])=>code===v) && v!==getUnsigned(settingsUi.original,offset,f.width))return false;
     setUnsigned(settingsUi.draft,offset,f.width,v);
     const key=f.name+'@'+(secondary?'simulation':'arcade');
     if(v===getUnsigned(settingsUi.original,offset,f.width))settingsUi.dirty.delete(key);
     else settingsUi.dirty.set(key,{name:f.name,bank:secondary?'simulation':'arcade',value:v});
     updateCombinedSaveStatus();
     return true;
   };
   if(!isRaw && (f.kind==='ai' || ((isVolumeField(f)||f.name==='SETTINGS_PC_BRIGHTNESS'||/^SETTINGS_CAMERA_ZOOM_LEVEL_\d+$/.test(f.name)) && current()>=min && current()<=max))){
     if(f.kind!=='ai')row.classList.add('has-scale');
     const range=document.createElement('input');range.type='range';range.min=String(min);range.max=String(max);range.step='1';range.value=num.value;range.setAttribute('aria-label',num.getAttribute('aria-label')+' slider');
     range.addEventListener('input',()=>{num.value=range.value;markChange(range.value)});
     num.addEventListener('change',()=>{if(markChange(num.value))range.value=num.value;else num.value=String(current())});
     row.append(fieldMeta,range,num);
   }else if(!isRaw&&(f.kind==='boolean'||options)){
     const sel=document.createElement('select');sel.className=f.kind==='boolean'?'settings-bool-toggle':'settings-enum-select';sel.setAttribute('aria-label',settingLabel(f));sel.dataset.field=f.name;sel.dataset.bank=secondary?'simulation':'arcade';
     const allowed=f.kind==='boolean'?(f.name==='SETTINGS_GAMEPLAY_STYLE'?[[0,'Arcade'],[1,'Simulation']]:f.name==='SETTINGS_USER_SHOT_CONTROL'?[[0,'CPU'],[1,'User']]:[[0,'Off'],[1,'On']]):options;
     for(const [v,label] of allowed){const item=document.createElement('option');item.value=String(v);item.textContent=String(label);sel.append(item);}
     const original=current();
     if(f.name==='SETTINGS_PC_INGAME_RESOLUTION' && (state.game==='2007'||state.game==='2008') && !resolutionInfo().hasMapping)sel.disabled=true;
     if(!allowed.some(([v])=>v===original)){const unknown=document.createElement('option');unknown.value=String(original);unknown.textContent=`Existing raw ${original} (preserved)`;sel.append(unknown);}
     sel.value=String(original);
     sel.addEventListener('change',()=>{
       if(markChange(sel.value)){
         if(settingsUi.category==='camera' && ['SETTINGS_CURRENT_CAMERA','SETTINGS_3P_COMP_CAMERA'].includes(f.name))refreshSettingsView();
       }else sel.value=String(current());
     });
     row.append(fieldMeta,sel);
   }else{
     num.addEventListener('change',()=>{if(!markChange(num.value))num.value=String(current())});
     row.append(fieldMeta,num);
   }
   root.append(row);
  }
 }
 root.scrollTop=0;
}
function hasSettingsEdits(){return settingsUi.dirty.size>0||graphicsDirtyCount()>0||devIni.dirty}
function confirmSettingsDiscard(){return !hasSettingsEdits()||confirm('Discard unsaved settings.dat and/or main.ini changes?')}
function viewSettings(){if(!state.game)return;settingsUi.category='ingame';settingsUi.group='general';settingsUi.bank='arcade';const gameChanged=settingsUi.game!==state.game;if(gameChanged){settingsUi.game=state.game;if(devIni.game!==state.game)resetDeviceNavigationIni();resetSettingsReference();}else refreshSettingsView();showScreen('settings');if(window.chrome?.webview&&(gameChanged||settingsUi.dirty.size===0))sendNative({type:'settingsDatRequest',game:state.game,refresh:true});}
function showSettingsCategory(cat){if((cat==='raw'||cat==='debug')&&!settingsUi.developerMode)return;settingsUi.category=cat;refreshSettingsView();}
$('openSettingsBtn').addEventListener('click',viewSettings);
$('navGameplay').addEventListener('click',()=>showSettingsCategory('gameplay'));
$('navDetail').addEventListener('click',()=>showSettingsCategory('detail'));
for(const [id,cat] of [['navRules','rules'],['navPreferences','preferences'],['navInGame','ingame'],['navCamera','camera'],['navRaw','raw'],['navDebug','debug']])$(id).addEventListener('click',()=>{if(cat==='raw'&&!settingsUi.developerMode)return;showSettingsCategory(cat)});
document.querySelectorAll('[data-camera-mode]').forEach(b=>b.addEventListener('click',()=>{settingsUi.cameraMode=b.dataset.cameraMode;refreshSettingsView()}));
$('rawSettingsSearch').addEventListener('input',e=>{settingsUi.rawSearch=e.target.value;refreshSettingsView()});
$('rawSettingsGroup').addEventListener('change',e=>{settingsUi.rawGroup=e.target.value;refreshSettingsView()});
$('devModeToggle').addEventListener('click',()=>{
  if(settingsUi.developerMode){
    const rawChanged=[...settingsUi.dirty.values()].some(c=>{const f=settingsFields().find(x=>x.name===c.name);const bounds=f&&settingValueBounds(f);return !isRegularSettingsField(c.name)||(bounds&&(c.value<bounds[0]||c.value>bounds[1]));});
 if(rawChanged){alert('Save or Reset raw-only changes before disabling Developer Mode.');return;}
     if([...gfxIni.dirty.keys()].some(k=>INI_FIELD_GROUPS.debug.includes(k))||devIni.dirty){alert('Save or reset Debug Console or DeviceNavigation.ini changes before disabling Developer Mode.');return;}
  }
  settingsUi.developerMode=!settingsUi.developerMode;
 if(!settingsUi.developerMode&&(settingsUi.category==='raw'||settingsUi.category==='debug'))settingsUi.category='ingame';
  refreshSettingsView();
});
function isRegularSettingsField(name){
  return settingsFields().some(f=>f.name===name&&(f.kind==='ai'||[...DETAIL_NAMES,...DETAIL_BOOL_NAMES,...RULE_FIELDS].some(x=>name==='SETTINGS_'+x)||Object.values(PREFERENCE_SECTIONS).some(a=>a.some(x=>name==='SETTINGS_'+x))||Object.values(INGAME_SECTIONS).some(a=>a.some(x=>name==='SETTINGS_'+x))||name==='SETTINGS_CURRENT_CAMERA'||name==='SETTINGS_CAMERA_CUTS'||name==='SETTINGS_3P_COMP_CAMERA'||/^SETTINGS_CAMERA_(AUTO_ZOOM|ZOOM_LEVEL)_\d+$/.test(name)));
}
document.querySelectorAll('[data-settings-group]').forEach(b=>b.addEventListener('click',()=>{settingsUi.group=b.dataset.settingsGroup;refreshSettingsView()}));
document.querySelectorAll('[data-settings-bank]').forEach(b=>b.addEventListener('click',()=>{settingsUi.bank=b.dataset.settingsBank;refreshSettingsView()}));
$('settingsBack').addEventListener('click',()=>showScreen('menu'));
$('settingsReload').addEventListener('click',()=>{if(!confirmSettingsDiscard())return;gfxIni.game=null;ensureGraphicsSource();if(nativeConnected){sendNative({type:'settingsDatReset',game:state.game});sendNative({type:'graphicsIniReload',game:state.game})}else resetSettingsReference();if(settingsUi.category==='detail')refreshSettingsView()});
$('settingsOpen').addEventListener('click',()=>{if(settingsUi.dirty.size&&!confirm('Discard unsaved settings.dat edits?'))return;if(nativeConnected)sendNative({type:'settingsDatOpen',game:state.game});else $('settingsBrowserFile').click()});
$('settingsBrowserFile').addEventListener('change',async e=>{
 const file=e.target.files?.[0];e.target.value='';if(!file)return;
 const b=new Uint8Array(await file.arrayBuffer());
 if(b.length!==settingsSize()){alert(`Wrong file size: expected ${settingsSize()} bytes for ${GAME_LABELS[state.game]}, received ${b.length}.`);return}
 settingsUi.original=b;settingsUi.draft=b.slice();settingsUi.path=file.name;settingsUi.source='Browser: user-selected settings.dat';settingsUi.dirty.clear();refreshSettingsView();
});
function prepareSettingsSave(asNew){
 if(!settingsUi.draft||!state.game)return false;
 // Validate visible numeric inputs before any save; prevent accidentally writing an uncommitted string.
 const nums=[...$('settingsRows').querySelectorAll('input[type=number]')];
 for(const n of nums){n.dispatchEvent(new Event('change'));if(!n.checkValidity()){
  n.focus();alert('Fix the out-of-range setting before saving.');return false}
 }
 if(nativeConnected){sendNative({type:'settingsDatSave',game:state.game,saveAs:asNew,developerMode:settingsUi.developerMode,changes:[...settingsUi.dirty.values()]});return true}
 const bytes=settingsUi.draft,blob=new Blob([bytes],{type:'application/octet-stream'});
 const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='settings.dat';a.click();setTimeout(()=>URL.revokeObjectURL(url),1500);
 // A browser download does not write back to the original opened file.
 $('settingsSaveStatus').textContent='Downloaded settings.dat · copy it to the desired game folder manually';
 return true;
}
// v0.18: unified, sequential save flow. Never signal success for a failed/canceled file.
// In WebView2, wait for each native completion before saving the next file.
const saveQueue={active:false,steps:[],current:null,done:[]};
function updateCombinedSaveStatus(message){
 const count=settingsUi.dirty.size+gfxIni.dirty.size+(devIni.dirty?1:0);
 const el=$('settingsDirty');if(el)el.textContent=message||(count?`${count} unsaved change${count===1?'':'s'} across configuration files`:'All changes saved');
 const btn=$('settingsSave');if(btn)btn.disabled=saveQueue.active;
 const specific=$('saveSpecificToggle');if(specific)specific.disabled=saveQueue.active;
}
function validatePendingNumbers(){
 const screenshot=$('screenshotDirectory');
 if(screenshot&&!screenshot.checkValidity()){
  screenshot.focus();alert('Correct the screenshot output directory before saving.');return false;
 }
 for(const input of $('settingsRows').querySelectorAll('input[type=number]')){
   input.dispatchEvent(new Event('change'));
   if(!input.checkValidity()){input.focus();alert('Correct the out-of-range value before saving.');return false;}
 }
 return true;
}
function saveAllSettings(){
 if(saveQueue.active)return;
 if(!validatePendingNumbers())return;
 const steps=[];
 if(settingsUi.dirty.size)steps.push('dat');
 if(gfxIni.dirty.size)steps.push('ini');
 if(devIni.dirty)steps.push('device');
 if(!steps.length){updateCombinedSaveStatus('Everything is already saved.');return;}
 if(nativeConnected){
  if(steps.includes('ini')&&gfxIni.source!=='installed'){alert('main.ini is not connected to an installed game. Configure the game folder first. Nothing was saved.');return;}
  if(steps.includes('device')&&devIni.source!=='installed'){alert('DeviceNavigation.ini must be opened from the installed game before Save All. Nothing was saved.');return;}
 }
 saveQueue.active=true;saveQueue.steps=steps;saveQueue.done=[];saveQueue.current=null;
 updateCombinedSaveStatus(`Saving ${steps.join(', ')}…`);
 runNextSaveStep();
}
function runNextSaveStep(){
 if(!saveQueue.active)return;
 const step=saveQueue.steps.shift();
 if(!step){
  const completed=saveQueue.done.join(', ');
  saveQueue.active=false;saveQueue.current=null;
  updateCombinedSaveStatus(nativeConnected?`Saved ${completed}.`:`Exported ${completed}; place downloaded files in their game folders.`);
  if(launchPending&&nativeConnected)sendLaunchRequest();
  return;
 }
 saveQueue.current=step;
 let started=false;
 if(step==='dat')started=prepareSettingsSave(false);
 if(step==='ini')started=saveGraphicsIni();
 if(step==='device')started=saveDeviceNavigationIni();
 if(!started){advanceSaveQueue(step,false,'could not start save; check the file status');return;}
 // Browser downloads do not modify opened local files; do not clear dirty state.
 if(!nativeConnected){saveQueue.done.push(step);runNextSaveStep();}
}
function advanceSaveQueue(step,success,reason=''){
 if(!saveQueue.active||saveQueue.current!==step)return;
 if(!success){
   const completed=saveQueue.done.length?`Already saved: ${saveQueue.done.join(', ')}. `:'';
   saveQueue.active=false;saveQueue.current=null;saveQueue.steps=[];launchPending=null;
   updateCombinedSaveStatus(`${completed}Save stopped at ${step}: ${reason||'operation canceled'}`);
   return;
 }
 saveQueue.done.push(step);saveQueue.current=null;
 runNextSaveStep();
}
function closeSaveSpecific(){
 const menu=$('saveSpecificMenu');menu.hidden=true;
 $('saveSpecificToggle').setAttribute('aria-expanded','false');
}
$('saveSpecificToggle').addEventListener('click',()=>{
 const menu=$('saveSpecificMenu');menu.hidden=!menu.hidden;
 $('saveSpecificToggle').setAttribute('aria-expanded',String(!menu.hidden));
});
document.querySelectorAll('[data-save-specific]').forEach(button=>button.addEventListener('click',()=>{
 if(saveQueue.active)return;
 closeSaveSpecific();
 if(button.dataset.saveSpecific==='dat')prepareSettingsSave(false);
 else if(button.dataset.saveSpecific==='ini'){
  if(gfxIni.dirty.size)saveGraphicsIni();
  else updateCombinedSaveStatus('No main.ini changes to save.');
 }
}));
document.addEventListener('click',event=>{if(!$('saveSpecificWrap').contains(event.target))closeSaveSpecific()});
document.addEventListener('keydown',event=>{
 if((event.ctrlKey||event.metaKey)&&!event.altKey&&event.key.toLowerCase()==='s'&&state.screen==='settings'){
   event.preventDefault();saveAllSettings();
 }
 if(event.key==='Escape'&&!$('saveSpecificMenu').hidden){closeSaveSpecific();event.preventDefault();event.stopImmediatePropagation();}
},true);
$('settingsSave').addEventListener('click',saveAllSettings);
$('settingsSaveAs').addEventListener('click',()=>prepareSettingsSave(true));
function onNativeSettingsData(msg){
 if(msg.game!==state.game)return;
 if(msg.error){const coordinated=saveQueue.active;advanceSaveQueue('dat',false,msg.error);if(!coordinated)alert(msg.error);return}
 if(msg.bytesBase64){const bytes=decodeBytes(msg.bytesBase64);
  if(bytes.length!==settingsSize()){alert('Native settings.dat size mismatch. File was not loaded.');return}
  settingsUi.original=bytes;settingsUi.draft=bytes.slice();settingsUi.dirty.clear();
  settingsUi.source=msg.source==='documents'?'Documents settings.dat':msg.source==='installed'?'Installed settings.dat':msg.source==='selected'?'Selected settings.dat':'Bundled reference (not EA defaults)';
  settingsUi.path=msg.path||'';refreshSettingsView();syncPlayNowControls();if(msg.notice)$('settingsSaveStatus').textContent=msg.notice+' '+(settingsUi.path||'');}
 if(msg.saved===true)advanceSaveQueue('dat',true);
 if(msg.saved===false)advanceSaveQueue('dat',false,msg.notice||'settings.dat save canceled');
}

const GRAPHICS_INI_REFERENCE={"2005":"; ============================================================================\n; NBA Live 2005 - game-specific main.ini\n; Source: NBALiveLauncher_1106.zip; version-gated settings filtered\n;\n; Includes main.ini settings applicable to this game/build.\n; Values are set to the launcher's code defaults wherever a true default exists.\n; INI section/key order does not affect GetPrivateProfile* lookups; this order is\n; organized for end users: boot/display -> presentation -> game setup -> input ->\n; loading/diagnostics.\n;\n; NOTE: DeviceNavigation.cpp uses DeviceNavigation.ini, NOT main.ini.\n; [DEVICE_NAVIGATION] and [FE_BINDINGS] therefore do not belong in this file.\n; ============================================================================\n\n[BOOTUP]\n; 1 = retain the game's normal intro path. 0 = use the launcher's no-intro path.\nINTRO=1\n\n\n[DISPLAY]\n; Requested startup resolution. Code fallback: 640x480.\nRES_X=640\nRES_Y=480\n\n; 1 = force windowed mode, 0 = native/default behavior.\nWINDOWED=0\n\n; MSAA. Supported sample requests: 2, 4, 8, 16. Invalid values fall back to 4.\nANTI_ALIASING=0\nMSAA_SAMPLES=4\n\n; Spatial supersampling. When enabled, current code disables MSAA for that run.\nSUPERSAMPLING=0\n\n; Supported active percentages: 125, 150, 175, 200.\n; 0 invokes the legacy SUPERSAMPLE_SCALE compatibility path.\nSUPERSAMPLE_PERCENT=0\n\n; Legacy compatibility key. Read only when SUPERSAMPLE_PERCENT=0.\nSUPERSAMPLE_SCALE=2\n\n; 1 = force high-quality LOD B body models for bench players.\nFORCE_BENCH_LOD_B=1\n\n; Dedicated graphics-hook diagnostic logging switch.\nANTI_ALIAS_DEBUGGING=0\n\n\n[SCREENSHOT]\n; Empty = Documents\\<NBA LIVE game>\\Screenshots.\n; Relative paths are resolved under Documents. Environment variables are expanded.\nDIRECTORY=\n\n; Supported: png, tga. Unsupported strings fall back to png.\nFORMAT=png\n\n\n[OVERLAY]\n; 0 = transitions enabled globally (default); 1 = disable transitions for every custom theme.\n; An optional theme-specific assets\\popups\\<name>\\transition\\transition.ini can disable its own transitions.\nDISABLE_TRANSITIONS=0\n; 1 = enable custom scoreboard/popup overlay package.\nCUSTOM_OVERLAY=1\n\n; Safe package name: letters, numbers, underscore and hyphen only.\n; Resolves assets\\popups\\<name>\\scoreboard\\scoreboard.json.\nCUSTOM_OVERLAY_NAME=TEST\n\n\n[STARTUP]\n; Initial teams. -1 = leave the game's normal selection unchanged.\nHOME_TEAMNUM=-1\nAWAY_TEAMNUM=-1\n\n; Initial jersey record IDs. -1 = EA/default jersey selection.\nHOME_JERSEY_ID=-1\nAWAY_JERSEY_ID=-1\n\n; Optional comma-separated five distinct indexes from 0..11.\n; Example: HOME_STARTING5=0,1,2,3,4\n; Empty = do not override. These indexes are the native default 12-player array;\n; the code explicitly does NOT assume they always equal DBF ROSTERPOS.\nHOME_STARTING5=\nAWAY_STARTING5=\nSTARTING5_TRACE=0\n\n; Arena/venue team selection. -1 = no arena override.\n; ARENA_FORCE=0 only replaces an unselected/default venue; 1 can force replacement.\nARENA_TEAMNUM=-1\nARENA_FORCE=0\nARENA_TRACE=0\n\n\n\n\n; Automatic game start (enabled for this per-game configuration).\nAUTO_START_GAME=1\n; Delay before automatic game start, in milliseconds. 0 = no configured delay.\nAUTO_START_DELAY_MS=0\n\n\n\n[GAME_MODE]\n; Supported: OFF, ALLSTAR / ALL_STAR, ROOKIE / ROOKIE_CHALLENGE.\nFORCE_MODE=OFF\n\n\n[PLAYOFF]\n; Supported: OFF, PLAYOFF, ECR1, WCR1, ECSF, WCSF, ECF, WCF, FINALS.\nFORCE_STAGE=OFF\n\n; 1 = force the native/global game mode along with the presentation stage.\nGLOBAL_GAME_MODE=0\n\n; Forced series state. It becomes active only when all values form a valid\n; pre-game series state. Length must be 1, 3, 5, or 7 and wins must total game-1.\nFORCE_SERIES_GAME=0\nFORCE_SERIES_LENGTH=7\nFORCE_HOME_WINS=-1\nFORCE_AWAY_WINS=-1\n\n; Postseason state diagnostics.\nLOG_STATE=0\n\n\n[CONTROLLERS]\n; Master controller override switch.\nENABLED=0\n\n; 1 = load configs from Documents\\<NBA LIVE game>\\configs.\n; 0 = use .\\interface\\configs\\.\nUSE_DOCUMENTS_CONFIGS=1\n; Enable ControllerSetup.log when tracing controller setup.\nLOG_TO_FILE=0\n\n\n[KEYBOARD]\n; Preferred keyboard configuration section.\nENABLED=0\n\n; .kfg filename only. Empty = do not override the native profile.\nCONFIG=\n\n; AUTO/empty resolves to native loader index 1. Explicit numeric value must be 1.\nCONFIG_DEVICE_INDEX=AUTO\n\n; -1 = EA default; native modes 0..4 are accepted.\nPLAYER_LOCK=-1\n\n; HOME, AWAY, NEUTRAL, or UNCHANGED.\nSIDE=UNCHANGED\n\n\n[JOYSTICK_1]\nENABLED=0\n; Required for side assignment: unique native user slot 0..6.\nNATIVE_SLOT=-1\nPLAYER_LOCK=-1\n; .jfg filename only.\nCONFIG=\n; AUTO/empty derives loader index as NATIVE_SLOT+3 for verified slots 0..3.\nCONFIG_DEVICE_INDEX=AUTO\n; CONFIG_DEVICEINDEX is intentionally NOT a valid spelling. The code reads it\n; only to warn about the typo, so it is documented but not activated here.\n; CONFIG_DEVICEINDEX=\nSIDE=UNCHANGED\n\n[JOYSTICK_2]\nENABLED=0\nNATIVE_SLOT=-1\nPLAYER_LOCK=-1\nCONFIG=\nCONFIG_DEVICE_INDEX=AUTO\n; CONFIG_DEVICEINDEX=\nSIDE=UNCHANGED\n\n[JOYSTICK_3]\nENABLED=0\nNATIVE_SLOT=-1\nPLAYER_LOCK=-1\nCONFIG=\nCONFIG_DEVICE_INDEX=AUTO\n; CONFIG_DEVICEINDEX=\nSIDE=UNCHANGED\n\n[JOYSTICK_4]\nENABLED=0\nNATIVE_SLOT=-1\nPLAYER_LOCK=-1\nCONFIG=\nCONFIG_DEVICE_INDEX=AUTO\n; CONFIG_DEVICEINDEX=\nSIDE=UNCHANGED\n\n\n; ---------------------------------------------------------------------------\n; Legacy/general eight-slot parser.\n; [KEYBOARD] and [JOYSTICK_1..4] are the current preferred/native application\n; path. CONTROLLER_8 remains a keyboard fallback when [KEYBOARD] is disabled.\n; These sections are retained because the current source still reads them.\n; ---------------------------------------------------------------------------\n\n[CONTROLLER_1]\nENABLED=0\n; AUTO, KEYBOARD, or GAMEPAD.\nDEVICE=AUTO\n; HOME, AWAY, NEUTRAL, or UNCHANGED.\nSIDE=UNCHANGED\nPLAYER_LOCK=-1\n; -1 = auto; otherwise 0..3.\nGAMEPAD_INDEX=-1\n; .kfg/.jfg filename according to DEVICE.\nCONFIG=\n\n[CONTROLLER_2]\nENABLED=0\nDEVICE=AUTO\nSIDE=UNCHANGED\nPLAYER_LOCK=-1\nGAMEPAD_INDEX=-1\nCONFIG=\n\n[CONTROLLER_3]\nENABLED=0\nDEVICE=AUTO\nSIDE=UNCHANGED\nPLAYER_LOCK=-1\nGAMEPAD_INDEX=-1\nCONFIG=\n\n[CONTROLLER_4]\nENABLED=0\nDEVICE=AUTO\nSIDE=UNCHANGED\nPLAYER_LOCK=-1\nGAMEPAD_INDEX=-1\nCONFIG=\n\n[CONTROLLER_5]\nENABLED=0\nDEVICE=AUTO\nSIDE=UNCHANGED\nPLAYER_LOCK=-1\nGAMEPAD_INDEX=-1\nCONFIG=\n\n[CONTROLLER_6]\nENABLED=0\nDEVICE=AUTO\nSIDE=UNCHANGED\nPLAYER_LOCK=-1\nGAMEPAD_INDEX=-1\nCONFIG=\n\n[CONTROLLER_7]\nENABLED=0\nDEVICE=AUTO\nSIDE=UNCHANGED\nPLAYER_LOCK=-1\nGAMEPAD_INDEX=-1\nCONFIG=\n\n[CONTROLLER_8]\nENABLED=0\nDEVICE=AUTO\nSIDE=UNCHANGED\nPLAYER_LOCK=-1\nGAMEPAD_INDEX=-1\nCONFIG=\n\n\n[LOADING]\n; Optional file-completion wait optimization/diagnostic path.\nFAST_FILE_WAIT=1\n; Independent diagnostic logging. Optimization remains enabled when this is 0.\nFILE_WAIT_LOG=0\n\n\n[DEBUG]\n; Master debug-console switch. Also controls logging used by several subsystems.\nCONSOLE=0\n; Bench identity logs, including the Windows temp directory copy.\nBENCH_IDENTITY_LOG=0\n\n; Win32 CreateFile/CloseHandle tracing (restricted on newer game builds by code).\nFILES=1\nFAILED_FILES=1\nFILE_CALLERS=1\n\n; Install crash handler when the debug console is active.\nCRASHES=1\n\n; Higher-level FileSystem::OpenResolved asset tracking.\nASSET_FILES=1\n\n; Animation-bank pair tracing.\nANIMBANK=0\n\n; NBA Live 07 stale-cleanup guard switch, used when debug-console initialization runs.\n\n\n[JERSEY]\n; Log which body models the game loads for players and jerseys.\nJERSEY_LOG=1\n","2006":"; ============================================================================\n; NBA Live 06 - game-specific main.ini\n; Source: NBALiveLauncher_1106.zip; version-gated settings filtered\n;\n; Includes main.ini settings applicable to this game/build.\n; Values are set to the launcher's code defaults wherever a true default exists.\n; INI section/key order does not affect GetPrivateProfile* lookups; this order is\n; organized for end users: boot/display -> presentation -> game setup -> input ->\n; loading/diagnostics.\n;\n; NOTE: DeviceNavigation.cpp uses DeviceNavigation.ini, NOT main.ini.\n; [DEVICE_NAVIGATION] and [FE_BINDINGS] therefore do not belong in this file.\n; ============================================================================\n\n[BOOTUP]\n; 1 = retain the game's normal intro path. 0 = use the launcher's no-intro path.\nINTRO=1\n\n\n[DISPLAY]\n; Requested startup resolution. Code fallback: 640x480.\nRES_X=640\nRES_Y=480\n\n; 1 = force windowed mode, 0 = native/default behavior.\nWINDOWED=0\n\n; MSAA. Supported sample requests: 2, 4, 8, 16. Invalid values fall back to 4.\nANTI_ALIASING=0\nMSAA_SAMPLES=4\n\n; Spatial supersampling. When enabled, current code disables MSAA for that run.\nSUPERSAMPLING=0\n\n; Supported active percentages: 125, 150, 175, 200.\n; 0 invokes the legacy SUPERSAMPLE_SCALE compatibility path.\nSUPERSAMPLE_PERCENT=0\n\n; Legacy compatibility key. Read only when SUPERSAMPLE_PERCENT=0.\nSUPERSAMPLE_SCALE=2\n\n; 1 = force high-quality LOD B body models for bench players.\nFORCE_BENCH_LOD_B=1\n\n; Dedicated graphics-hook diagnostic logging switch.\nANTI_ALIAS_DEBUGGING=0\n\n\n[SCREENSHOT]\n; Empty = Documents\\<NBA LIVE game>\\Screenshots.\n; Relative paths are resolved under Documents. Environment variables are expanded.\nDIRECTORY=\n\n; Supported: png, tga. Unsupported strings fall back to png.\nFORMAT=png\n\n\n[OVERLAY]\n; 0 = transitions enabled globally (default); 1 = disable transitions for every custom theme.\n; An optional theme-specific assets\\popups\\<name>\\transition\\transition.ini can disable its own transitions.\nDISABLE_TRANSITIONS=0\n; 1 = enable custom scoreboard/popup overlay package.\nCUSTOM_OVERLAY=1\n\n; Safe package name: letters, numbers, underscore and hyphen only.\n; Resolves assets\\popups\\<name>\\scoreboard\\scoreboard.json.\nCUSTOM_OVERLAY_NAME=TEST\n\n\n[STARTUP]\n; Initial teams. -1 = leave the game's normal selection unchanged.\nHOME_TEAMNUM=-1\nAWAY_TEAMNUM=-1\n\n; Initial jersey record IDs. -1 = EA/default jersey selection.\nHOME_JERSEY_ID=-1\nAWAY_JERSEY_ID=-1\n\n; Optional comma-separated five distinct indexes from 0..11.\n; Example: HOME_STARTING5=0,1,2,3,4\n; Empty = do not override. These indexes are the native default 12-player array;\n; the code explicitly does NOT assume they always equal DBF ROSTERPOS.\nHOME_STARTING5=\nAWAY_STARTING5=\nSTARTING5_TRACE=0\n\n; Arena/venue team selection. -1 = no arena override.\n; ARENA_FORCE=0 only replaces an unselected/default venue; 1 can force replacement.\nARENA_TEAMNUM=-1\nARENA_FORCE=0\nARENA_TRACE=0\n\n; Automatic game start (enabled for this per-game configuration).\n; BOOT_STRAIGHT_TO_TITLE is obsolete/ignored by current source and intentionally omitted.\nAUTO_START_GAME=1\n\n; Delay before automatic game start, in milliseconds. 0 = no configured delay.\n; The launcher code fallback may differ from this explicit setting.\nAUTO_START_DELAY_MS=0\n\n; Auto-start boot-selector diagnostics.\nBOOT_SELECTOR_TRACE=0\n\n\n[GAME_MODE]\n; Supported: OFF, ALLSTAR / ALL_STAR, ROOKIE / ROOKIE_CHALLENGE.\nFORCE_MODE=OFF\n\n\n[PLAYOFF]\n; Supported: OFF, PLAYOFF, ECR1, WCR1, ECSF, WCSF, ECF, WCF, FINALS.\nFORCE_STAGE=OFF\n\n; 1 = force the native/global game mode along with the presentation stage.\nGLOBAL_GAME_MODE=0\n\n; Forced series state. It becomes active only when all values form a valid\n; pre-game series state. Length must be 1, 3, 5, or 7 and wins must total game-1.\nFORCE_SERIES_GAME=0\nFORCE_SERIES_LENGTH=7\nFORCE_HOME_WINS=-1\nFORCE_AWAY_WINS=-1\n\n; Postseason state diagnostics.\nLOG_STATE=0\n\n\n[PRACTICE]\n; NBA Live 06 experimental/native Practice profile.\nPROFILE_ENABLED=0\n\n; Current implementation accepts KIND=0 only when the profile is enabled.\nKIND=-1\n\n; Database player ID. Must be >= 0 when PROFILE_ENABLED=1.\nPLAYER_DB_ID=-1\n\n; -1 = keep EA default jersey; otherwise valid accepted range is 0..32767.\nJERSEY_ID=-1\n\nUSE_KEYBOARD=0\n\n; Experimental FE initial-mode selection; does not itself guarantee direct gameplay entry.\nAUTO_SELECT_MODE=0\n\n\n[CONTROLLERS]\n; Master controller override switch.\nENABLED=0\n\n; 1 = load configs from Documents\\<NBA LIVE game>\\configs.\n; 0 = use .\\interface\\configs\\.\nUSE_DOCUMENTS_CONFIGS=1\n; Enable ControllerSetup.log when tracing controller setup.\nLOG_TO_FILE=0\n\n\n[KEYBOARD]\n; Preferred keyboard configuration section.\nENABLED=0\n\n; .kfg filename only. Empty = do not override the native profile.\nCONFIG=\n\n; AUTO/empty resolves to native loader index 1. Explicit numeric value must be 1.\nCONFIG_DEVICE_INDEX=AUTO\n\n; -1 = EA default; native modes 0..4 are accepted.\nPLAYER_LOCK=-1\n\n; HOME, AWAY, NEUTRAL, or UNCHANGED.\nSIDE=UNCHANGED\n\n\n[JOYSTICK_1]\nENABLED=0\n; Required for side assignment: unique native user slot 0..6.\nNATIVE_SLOT=-1\nPLAYER_LOCK=-1\n; .jfg filename only.\nCONFIG=\n; AUTO/empty derives loader index as NATIVE_SLOT+3 for verified slots 0..3.\nCONFIG_DEVICE_INDEX=AUTO\n; CONFIG_DEVICEINDEX is intentionally NOT a valid spelling. The code reads it\n; only to warn about the typo, so it is documented but not activated here.\n; CONFIG_DEVICEINDEX=\nSIDE=UNCHANGED\n\n[JOYSTICK_2]\nENABLED=0\nNATIVE_SLOT=-1\nPLAYER_LOCK=-1\nCONFIG=\nCONFIG_DEVICE_INDEX=AUTO\n; CONFIG_DEVICEINDEX=\nSIDE=UNCHANGED\n\n[JOYSTICK_3]\nENABLED=0\nNATIVE_SLOT=-1\nPLAYER_LOCK=-1\nCONFIG=\nCONFIG_DEVICE_INDEX=AUTO\n; CONFIG_DEVICEINDEX=\nSIDE=UNCHANGED\n\n[JOYSTICK_4]\nENABLED=0\nNATIVE_SLOT=-1\nPLAYER_LOCK=-1\nCONFIG=\nCONFIG_DEVICE_INDEX=AUTO\n; CONFIG_DEVICEINDEX=\nSIDE=UNCHANGED\n\n\n; ---------------------------------------------------------------------------\n; Legacy/general eight-slot parser.\n; [KEYBOARD] and [JOYSTICK_1..4] are the current preferred/native application\n; path. CONTROLLER_8 remains a keyboard fallback when [KEYBOARD] is disabled.\n; These sections are retained because the current source still reads them.\n; ---------------------------------------------------------------------------\n\n[CONTROLLER_1]\nENABLED=0\n; AUTO, KEYBOARD, or GAMEPAD.\nDEVICE=AUTO\n; HOME, AWAY, NEUTRAL, or UNCHANGED.\nSIDE=UNCHANGED\nPLAYER_LOCK=-1\n; -1 = auto; otherwise 0..3.\nGAMEPAD_INDEX=-1\n; .kfg/.jfg filename according to DEVICE.\nCONFIG=\n\n[CONTROLLER_2]\nENABLED=0\nDEVICE=AUTO\nSIDE=UNCHANGED\nPLAYER_LOCK=-1\nGAMEPAD_INDEX=-1\nCONFIG=\n\n[CONTROLLER_3]\nENABLED=0\nDEVICE=AUTO\nSIDE=UNCHANGED\nPLAYER_LOCK=-1\nGAMEPAD_INDEX=-1\nCONFIG=\n\n[CONTROLLER_4]\nENABLED=0\nDEVICE=AUTO\nSIDE=UNCHANGED\nPLAYER_LOCK=-1\nGAMEPAD_INDEX=-1\nCONFIG=\n\n[CONTROLLER_5]\nENABLED=0\nDEVICE=AUTO\nSIDE=UNCHANGED\nPLAYER_LOCK=-1\nGAMEPAD_INDEX=-1\nCONFIG=\n\n[CONTROLLER_6]\nENABLED=0\nDEVICE=AUTO\nSIDE=UNCHANGED\nPLAYER_LOCK=-1\nGAMEPAD_INDEX=-1\nCONFIG=\n\n[CONTROLLER_7]\nENABLED=0\nDEVICE=AUTO\nSIDE=UNCHANGED\nPLAYER_LOCK=-1\nGAMEPAD_INDEX=-1\nCONFIG=\n\n[CONTROLLER_8]\nENABLED=0\nDEVICE=AUTO\nSIDE=UNCHANGED\nPLAYER_LOCK=-1\nGAMEPAD_INDEX=-1\nCONFIG=\n\n\n[LOADING]\n; Optional file-completion wait optimization/diagnostic path.\nFAST_FILE_WAIT=1\n; Independent diagnostic logging. Optimization remains enabled when this is 0.\nFILE_WAIT_LOG=0\n\n\n[LOADING_PROFILE]\n; NBA Live 06 loading profiler.\nENABLED=0\n\n; Accepted range: 4096..262144. Outside that range retains internal default 65536.\nMAX_EVENTS=65536\n\n; 1 = install automatic intro-boundary capture behavior.\nAUTO_CAPTURE=1\n\n; Accepted range: 10..600 seconds. Outside that range retains internal default 120.\nMAX_SECONDS=120\n\n; 1 = automatically start the capture worker.\nAUTO_START=0\n\n\n[DEBUG]\n; Master debug-console switch. Also controls logging used by several subsystems.\nCONSOLE=0\n; Bench identity logs, including the Windows temp directory copy.\nBENCH_IDENTITY_LOG=0\n\n; Win32 CreateFile/CloseHandle tracing (restricted on newer game builds by code).\nFILES=1\nFAILED_FILES=1\nFILE_CALLERS=1\n\n; Install crash handler when the debug console is active.\nCRASHES=1\n\n; Higher-level FileSystem::OpenResolved asset tracking.\nASSET_FILES=1\n\n; Animation-bank pair tracing.\nANIMBANK=0\n\n; NBA Live 07 stale-cleanup guard switch, used when debug-console initialization runs.\n\n\n[JERSEY]\n; Log which body models the game loads for players and jerseys.\nJERSEY_LOG=1\n\n[AUDIO]\n; Enable NBA Live 07 arena sounds; requires x07tties.abk and x07tties.ast.\n07_DITTIES=1\n; Enable NBA Live 07 team-specific chants. Requires the corresponding\n; .abk and .ast files for each team, identified by its four-letter abbreviation.\n07_TEAMCHANTS=1\n\n[PRESENTATION]\n; Enable NBA Live 07 cutscenes.\n07_CUTSCENES=1\n; Enable starting-lineup and outro overlays in NBA Live 06.\n; Recommended alongside 07_CUTSCENES.\n07_OVERLAYS=1\n","2007":"; ============================================================================\n; NBA Live 07 - game-specific main.ini\n; Source: NBALiveLauncher_1106.zip; version-gated settings filtered\n;\n; Includes main.ini settings applicable to this game/build.\n; Values are set to the launcher's code defaults wherever a true default exists.\n; INI section/key order does not affect GetPrivateProfile* lookups; this order is\n; organized for end users: boot/display -> presentation -> game setup -> input ->\n; loading/diagnostics.\n;\n; NOTE: DeviceNavigation.cpp uses DeviceNavigation.ini, NOT main.ini.\n; [DEVICE_NAVIGATION] and [FE_BINDINGS] therefore do not belong in this file.\n; ============================================================================\n\n[BOOTUP]\n; 1 = retain the game's normal intro path. 0 = use the launcher's no-intro path.\nINTRO=1\n\n\n[DISPLAY]\n; Requested startup resolution. Code fallback: 640x480.\nRES_X=640\nRES_Y=480\n\n; 1 = force windowed mode, 0 = native/default behavior.\nWINDOWED=0\n\n; MSAA. Supported sample requests: 2, 4, 8, 16. Invalid values fall back to 4.\nANTI_ALIASING=0\nMSAA_SAMPLES=4\n\n; Spatial supersampling. When enabled, current code disables MSAA for that run.\nSUPERSAMPLING=0\n\n; Supported active percentages: 125, 150, 175, 200.\n; 0 invokes the legacy SUPERSAMPLE_SCALE compatibility path.\nSUPERSAMPLE_PERCENT=0\n\n; Legacy compatibility key. Read only when SUPERSAMPLE_PERCENT=0.\nSUPERSAMPLE_SCALE=2\n\n; Dedicated graphics-hook diagnostic logging switch.\nANTI_ALIAS_DEBUGGING=0\n\n\n[SCREENSHOT]\n; Empty = Documents\\<NBA LIVE game>\\Screenshots.\n; Relative paths are resolved under Documents. Environment variables are expanded.\nDIRECTORY=\n\n; Supported: png, tga. Unsupported strings fall back to png.\nFORMAT=png\n\n\n[OVERLAY]\n; 0 = transitions enabled globally (default); 1 = disable transitions for every custom theme.\n; An optional theme-specific assets\\popups\\<name>\\transition\\transition.ini can disable its own transitions.\nDISABLE_TRANSITIONS=0\n; 1 = enable custom scoreboard/popup overlay package.\nCUSTOM_OVERLAY=1\n\n; Safe package name: letters, numbers, underscore and hyphen only.\n; Resolves assets\\popups\\<name>\\scoreboard\\scoreboard.json.\nCUSTOM_OVERLAY_NAME=TEST\n\n\n[STARTUP]\n; Initial teams. -1 = leave the game's normal selection unchanged.\nHOME_TEAMNUM=-1\nAWAY_TEAMNUM=-1\n\n; Initial jersey record IDs. -1 = EA/default jersey selection.\nHOME_JERSEY_ID=-1\nAWAY_JERSEY_ID=-1\n\n; Optional comma-separated five distinct indexes from 0..11.\n; Example: HOME_STARTING5=0,1,2,3,4\n; Empty = do not override. These indexes are the native default 12-player array;\n; the code explicitly does NOT assume they always equal DBF ROSTERPOS.\nHOME_STARTING5=\nAWAY_STARTING5=\nSTARTING5_TRACE=0\n\n; Arena/venue team selection. -1 = no arena override.\n; ARENA_FORCE=0 only replaces an unselected/default venue; 1 can force replacement.\nARENA_TEAMNUM=-1\nARENA_FORCE=0\nARENA_TRACE=0\n\n\n\n\n; Automatic game start (enabled for this per-game configuration).\nAUTO_START_GAME=1\n; Delay before automatic game start, in milliseconds. 0 = no configured delay.\nAUTO_START_DELAY_MS=0\n\n\n\n[GAME_MODE]\n; Supported: OFF, ALLSTAR / ALL_STAR, ROOKIE / ROOKIE_CHALLENGE.\nFORCE_MODE=OFF\n\n\n[PLAYOFF]\n; Supported: OFF, PLAYOFF, ECR1, WCR1, ECSF, WCSF, ECF, WCF, FINALS.\nFORCE_STAGE=OFF\n\n; 1 = force the native/global game mode along with the presentation stage.\nGLOBAL_GAME_MODE=0\n\n; Forced series state. It becomes active only when all values form a valid\n; pre-game series state. Length must be 1, 3, 5, or 7 and wins must total game-1.\nFORCE_SERIES_GAME=0\nFORCE_SERIES_LENGTH=7\nFORCE_HOME_WINS=-1\nFORCE_AWAY_WINS=-1\n\n; Postseason state diagnostics.\nLOG_STATE=0\n\n\n[CONTROLLERS]\n; Master controller override switch.\nENABLED=0\n\n; 1 = load configs from Documents\\<NBA LIVE game>\\configs.\n; 0 = use .\\interface\\configs\\.\nUSE_DOCUMENTS_CONFIGS=1\n; Enable ControllerSetup.log when tracing controller setup.\nLOG_TO_FILE=0\n\n\n[KEYBOARD]\n; Preferred keyboard configuration section.\nENABLED=0\n\n; .kfg filename only. Empty = do not override the native profile.\nCONFIG=\n\n; AUTO/empty resolves to native loader index 1. Explicit numeric value must be 1.\nCONFIG_DEVICE_INDEX=AUTO\n\n; -1 = EA default; native modes 0..4 are accepted.\nPLAYER_LOCK=-1\n\n; HOME, AWAY, NEUTRAL, or UNCHANGED.\nSIDE=UNCHANGED\n\n\n[JOYSTICK_1]\nENABLED=0\n; Required for side assignment: unique native user slot 0..6.\nNATIVE_SLOT=-1\nPLAYER_LOCK=-1\n; .jfg filename only.\nCONFIG=\n; AUTO/empty derives loader index as NATIVE_SLOT+3 for verified slots 0..3.\nCONFIG_DEVICE_INDEX=AUTO\n; CONFIG_DEVICEINDEX is intentionally NOT a valid spelling. The code reads it\n; only to warn about the typo, so it is documented but not activated here.\n; CONFIG_DEVICEINDEX=\nSIDE=UNCHANGED\n\n[JOYSTICK_2]\nENABLED=0\nNATIVE_SLOT=-1\nPLAYER_LOCK=-1\nCONFIG=\nCONFIG_DEVICE_INDEX=AUTO\n; CONFIG_DEVICEINDEX=\nSIDE=UNCHANGED\n\n[JOYSTICK_3]\nENABLED=0\nNATIVE_SLOT=-1\nPLAYER_LOCK=-1\nCONFIG=\nCONFIG_DEVICE_INDEX=AUTO\n; CONFIG_DEVICEINDEX=\nSIDE=UNCHANGED\n\n[JOYSTICK_4]\nENABLED=0\nNATIVE_SLOT=-1\nPLAYER_LOCK=-1\nCONFIG=\nCONFIG_DEVICE_INDEX=AUTO\n; CONFIG_DEVICEINDEX=\nSIDE=UNCHANGED\n\n\n; ---------------------------------------------------------------------------\n; Legacy/general eight-slot parser.\n; [KEYBOARD] and [JOYSTICK_1..4] are the current preferred/native application\n; path. CONTROLLER_8 remains a keyboard fallback when [KEYBOARD] is disabled.\n; These sections are retained because the current source still reads them.\n; ---------------------------------------------------------------------------\n\n[CONTROLLER_1]\nENABLED=0\n; AUTO, KEYBOARD, or GAMEPAD.\nDEVICE=AUTO\n; HOME, AWAY, NEUTRAL, or UNCHANGED.\nSIDE=UNCHANGED\nPLAYER_LOCK=-1\n; -1 = auto; otherwise 0..3.\nGAMEPAD_INDEX=-1\n; .kfg/.jfg filename according to DEVICE.\nCONFIG=\n\n[CONTROLLER_2]\nENABLED=0\nDEVICE=AUTO\nSIDE=UNCHANGED\nPLAYER_LOCK=-1\nGAMEPAD_INDEX=-1\nCONFIG=\n\n[CONTROLLER_3]\nENABLED=0\nDEVICE=AUTO\nSIDE=UNCHANGED\nPLAYER_LOCK=-1\nGAMEPAD_INDEX=-1\nCONFIG=\n\n[CONTROLLER_4]\nENABLED=0\nDEVICE=AUTO\nSIDE=UNCHANGED\nPLAYER_LOCK=-1\nGAMEPAD_INDEX=-1\nCONFIG=\n\n[CONTROLLER_5]\nENABLED=0\nDEVICE=AUTO\nSIDE=UNCHANGED\nPLAYER_LOCK=-1\nGAMEPAD_INDEX=-1\nCONFIG=\n\n[CONTROLLER_6]\nENABLED=0\nDEVICE=AUTO\nSIDE=UNCHANGED\nPLAYER_LOCK=-1\nGAMEPAD_INDEX=-1\nCONFIG=\n\n[CONTROLLER_7]\nENABLED=0\nDEVICE=AUTO\nSIDE=UNCHANGED\nPLAYER_LOCK=-1\nGAMEPAD_INDEX=-1\nCONFIG=\n\n[CONTROLLER_8]\nENABLED=0\nDEVICE=AUTO\nSIDE=UNCHANGED\nPLAYER_LOCK=-1\nGAMEPAD_INDEX=-1\nCONFIG=\n\n\n[LOADING]\n; Optional file-completion wait optimization/diagnostic path.\nFAST_FILE_WAIT=1\n; Independent diagnostic logging. Optimization remains enabled when this is 0.\nFILE_WAIT_LOG=0\n\n\n[DEBUG]\n; Master debug-console switch. Also controls logging used by several subsystems.\nCONSOLE=0\n; Bench identity logs, including the Windows temp directory copy.\nBENCH_IDENTITY_LOG=0\n\n\n; Install crash handler when the debug console is active.\nCRASHES=1\n\n; Higher-level FileSystem::OpenResolved asset tracking (no low-level CreateFile hooks).\nASSET_FILES=1\n\n; Animation-bank pair tracing.\nANIMBANK=0\n\n; NBA Live 07 stale-cleanup guard switch, used when debug-console initialization runs.\nLIVE07_CLEANUP_FIX=1\n","2008":"; ============================================================================\n; NBA Live 08 - game-specific main.ini\n; Source: NBALiveLauncher_1106.zip; version-gated settings filtered\n;\n; Includes main.ini settings applicable to this game/build.\n; Values are set to the launcher's code defaults wherever a true default exists.\n; INI section/key order does not affect GetPrivateProfile* lookups; this order is\n; organized for end users: boot/display -> presentation -> game setup -> input ->\n; loading/diagnostics.\n;\n; NOTE: DeviceNavigation.cpp uses DeviceNavigation.ini, NOT main.ini.\n; [DEVICE_NAVIGATION] and [FE_BINDINGS] therefore do not belong in this file.\n; ============================================================================\n\n[BOOTUP]\n; 1 = retain the game's normal intro path. 0 = use the launcher's no-intro path.\nINTRO=1\n\n\n[DISPLAY]\n; Requested startup resolution. Code fallback: 640x480.\nRES_X=640\nRES_Y=480\n\n; 1 = force windowed mode, 0 = native/default behavior.\nWINDOWED=0\n\n; MSAA. Supported sample requests: 2, 4, 8, 16. Invalid values fall back to 4.\nANTI_ALIASING=0\nMSAA_SAMPLES=4\n\n; Spatial supersampling. When enabled, current code disables MSAA for that run.\nSUPERSAMPLING=0\n\n; Supported active percentages: 125, 150, 175, 200.\n; 0 invokes the legacy SUPERSAMPLE_SCALE compatibility path.\nSUPERSAMPLE_PERCENT=0\n\n; Legacy compatibility key. Read only when SUPERSAMPLE_PERCENT=0.\nSUPERSAMPLE_SCALE=2\n\n; Dedicated graphics-hook diagnostic logging switch.\nANTI_ALIAS_DEBUGGING=0\n\n\n[SCREENSHOT]\n; Empty = Documents\\<NBA LIVE game>\\Screenshots.\n; Relative paths are resolved under Documents. Environment variables are expanded.\nDIRECTORY=\n\n; Supported: png, tga. Unsupported strings fall back to png.\nFORMAT=png\n\n\n[OVERLAY]\n; 0 = transitions enabled globally (default); 1 = disable transitions for every custom theme.\n; An optional theme-specific assets\\popups\\<name>\\transition\\transition.ini can disable its own transitions.\nDISABLE_TRANSITIONS=0\n; 1 = enable custom scoreboard/popup overlay package.\nCUSTOM_OVERLAY=1\n\n; Safe package name: letters, numbers, underscore and hyphen only.\n; Resolves assets\\popups\\<name>\\scoreboard\\scoreboard.json.\nCUSTOM_OVERLAY_NAME=TEST\n\n\n[STARTUP]\n; Initial teams. -1 = leave the game's normal selection unchanged.\nHOME_TEAMNUM=-1\nAWAY_TEAMNUM=-1\n\n; Initial jersey record IDs. -1 = EA/default jersey selection.\nHOME_JERSEY_ID=-1\nAWAY_JERSEY_ID=-1\n\n; Optional comma-separated five distinct indexes from 0..11.\n; Example: HOME_STARTING5=0,1,2,3,4\n; Empty = do not override. These indexes are the native default 12-player array;\n; the code explicitly does NOT assume they always equal DBF ROSTERPOS.\nHOME_STARTING5=\nAWAY_STARTING5=\nSTARTING5_TRACE=0\n\n; Arena/venue team selection. -1 = no arena override.\n; ARENA_FORCE=0 only replaces an unselected/default venue; 1 can force replacement.\nARENA_TEAMNUM=-1\nARENA_FORCE=0\nARENA_TRACE=0\n\n\n\n\n; Automatic game start (enabled for this per-game configuration).\nAUTO_START_GAME=1\n; Delay before automatic game start, in milliseconds. 0 = no configured delay.\nAUTO_START_DELAY_MS=0\n\n\n\n[GAME_MODE]\n; Supported: OFF, ALLSTAR / ALL_STAR, ROOKIE / ROOKIE_CHALLENGE.\nFORCE_MODE=OFF\n\n\n[PLAYOFF]\n; Supported: OFF, PLAYOFF, ECR1, WCR1, ECSF, WCSF, ECF, WCF, FINALS.\nFORCE_STAGE=OFF\n\n; 1 = force the native/global game mode along with the presentation stage.\nGLOBAL_GAME_MODE=0\n\n; Forced series state. It becomes active only when all values form a valid\n; pre-game series state. Length must be 1, 3, 5, or 7 and wins must total game-1.\nFORCE_SERIES_GAME=0\nFORCE_SERIES_LENGTH=7\nFORCE_HOME_WINS=-1\nFORCE_AWAY_WINS=-1\n\n; Postseason state diagnostics.\nLOG_STATE=0\n\n\n[CONTROLLERS]\n; Master controller override switch.\nENABLED=0\n\n; 1 = load configs from Documents\\<NBA LIVE game>\\configs.\n; 0 = use .\\interface\\configs\\.\nUSE_DOCUMENTS_CONFIGS=1\n; Enable ControllerSetup.log when tracing controller setup.\nLOG_TO_FILE=0\n\n\n[KEYBOARD]\n; Preferred keyboard configuration section.\nENABLED=0\n\n; .kfg filename only. Empty = do not override the native profile.\nCONFIG=\n\n; AUTO/empty resolves to native loader index 1. Explicit numeric value must be 1.\nCONFIG_DEVICE_INDEX=AUTO\n\n; -1 = EA default; native modes 0..4 are accepted.\nPLAYER_LOCK=-1\n\n; HOME, AWAY, NEUTRAL, or UNCHANGED.\nSIDE=UNCHANGED\n\n\n[JOYSTICK_1]\nENABLED=0\n; Required for side assignment: unique native user slot 0..6.\nNATIVE_SLOT=-1\nPLAYER_LOCK=-1\n; .jfg filename only.\nCONFIG=\n; AUTO/empty derives loader index as NATIVE_SLOT+3 for verified slots 0..3.\nCONFIG_DEVICE_INDEX=AUTO\n; CONFIG_DEVICEINDEX is intentionally NOT a valid spelling. The code reads it\n; only to warn about the typo, so it is documented but not activated here.\n; CONFIG_DEVICEINDEX=\nSIDE=UNCHANGED\n\n[JOYSTICK_2]\nENABLED=0\nNATIVE_SLOT=-1\nPLAYER_LOCK=-1\nCONFIG=\nCONFIG_DEVICE_INDEX=AUTO\n; CONFIG_DEVICEINDEX=\nSIDE=UNCHANGED\n\n[JOYSTICK_3]\nENABLED=0\nNATIVE_SLOT=-1\nPLAYER_LOCK=-1\nCONFIG=\nCONFIG_DEVICE_INDEX=AUTO\n; CONFIG_DEVICEINDEX=\nSIDE=UNCHANGED\n\n[JOYSTICK_4]\nENABLED=0\nNATIVE_SLOT=-1\nPLAYER_LOCK=-1\nCONFIG=\nCONFIG_DEVICE_INDEX=AUTO\n; CONFIG_DEVICEINDEX=\nSIDE=UNCHANGED\n\n\n; ---------------------------------------------------------------------------\n; Legacy/general eight-slot parser.\n; [KEYBOARD] and [JOYSTICK_1..4] are the current preferred/native application\n; path. CONTROLLER_8 remains a keyboard fallback when [KEYBOARD] is disabled.\n; These sections are retained because the current source still reads them.\n; ---------------------------------------------------------------------------\n\n[CONTROLLER_1]\nENABLED=0\n; AUTO, KEYBOARD, or GAMEPAD.\nDEVICE=AUTO\n; HOME, AWAY, NEUTRAL, or UNCHANGED.\nSIDE=UNCHANGED\nPLAYER_LOCK=-1\n; -1 = auto; otherwise 0..3.\nGAMEPAD_INDEX=-1\n; .kfg/.jfg filename according to DEVICE.\nCONFIG=\n\n[CONTROLLER_2]\nENABLED=0\nDEVICE=AUTO\nSIDE=UNCHANGED\nPLAYER_LOCK=-1\nGAMEPAD_INDEX=-1\nCONFIG=\n\n[CONTROLLER_3]\nENABLED=0\nDEVICE=AUTO\nSIDE=UNCHANGED\nPLAYER_LOCK=-1\nGAMEPAD_INDEX=-1\nCONFIG=\n\n[CONTROLLER_4]\nENABLED=0\nDEVICE=AUTO\nSIDE=UNCHANGED\nPLAYER_LOCK=-1\nGAMEPAD_INDEX=-1\nCONFIG=\n\n[CONTROLLER_5]\nENABLED=0\nDEVICE=AUTO\nSIDE=UNCHANGED\nPLAYER_LOCK=-1\nGAMEPAD_INDEX=-1\nCONFIG=\n\n[CONTROLLER_6]\nENABLED=0\nDEVICE=AUTO\nSIDE=UNCHANGED\nPLAYER_LOCK=-1\nGAMEPAD_INDEX=-1\nCONFIG=\n\n[CONTROLLER_7]\nENABLED=0\nDEVICE=AUTO\nSIDE=UNCHANGED\nPLAYER_LOCK=-1\nGAMEPAD_INDEX=-1\nCONFIG=\n\n[CONTROLLER_8]\nENABLED=0\nDEVICE=AUTO\nSIDE=UNCHANGED\nPLAYER_LOCK=-1\nGAMEPAD_INDEX=-1\nCONFIG=\n\n\n[LOADING]\n; Optional file-completion wait optimization/diagnostic path.\nFAST_FILE_WAIT=1\n; Independent diagnostic logging. Optimization remains enabled when this is 0.\nFILE_WAIT_LOG=0\n\n\n[DEBUG]\n; Master debug-console switch. Also controls logging used by several subsystems.\nCONSOLE=0\n; Bench identity logs, including the Windows temp directory copy.\nBENCH_IDENTITY_LOG=0\n\n\n; Install crash handler when the debug console is active.\nCRASHES=1\n\n; Higher-level FileSystem::OpenResolved asset tracking (no low-level CreateFile hooks).\nASSET_FILES=1\n\n; Animation-bank pair tracing.\nANIMBANK=0\n\n; NBA Live 07 stale-cleanup guard switch, used when debug-console initialization runs.\n"};

// v0.12: allowlisted, section-aware launcher INI editor. Never mixes with settings.dat.
const INI_FIELD_GROUPS={
 display:['WINDOWED','ANTI_ALIASING','MSAA_SAMPLES','SUPERSAMPLING','SUPERSAMPLE_PERCENT','FORCE_BENCH_LOD_B'],
 audio:['07_DITTIES','07_TEAMCHANTS'],
 presentation:['DISABLE_TRANSITIONS','07_CUTSCENES','07_OVERLAYS'],
 debug:['FAST_FILE_WAIT','FILE_WAIT_LOG','STARTING5_TRACE','CONTROLLER_SETUP_LOG','BENCH_IDENTITY_LOG','CONSOLE','FILES','FAILED_FILES','FILE_CALLERS','ASSET_FILES','ANIMBANK','CRASHES','LIVE07_CLEANUP_FIX','ANTI_ALIAS_DEBUGGING','ARENA_TRACE','BOOT_SELECTOR_TRACE','LOG_STATE','JERSEY_LOG']
};
const INI_SPEC={
 RES_X:['DISPLAY',[],'Menu Width','Startup/menu width in pixels; custom values are experimental.'],
 RES_Y:['DISPLAY',[],'Menu Height','Startup/menu height in pixels; custom values are experimental.'],
 WINDOWED:['DISPLAY',[[0,'Fullscreen / Native'],[1,'Windowed']],'Windowed Mode','1 forces windowed mode; 0 retains the native/default fullscreen behavior.'],
 ANTI_ALIASING:['DISPLAY',[[0,'Off'],[1,'On']],'Anti-Aliasing (MSAA)','Separate from texture filtering in settings.dat.'],
 MSAA_SAMPLES:['DISPLAY',[[2,'2× MSAA'],[4,'4× MSAA'],[8,'8× MSAA'],[16,'16× MSAA']],'MSAA Samples','Native requested sample counts; unsupported values fall back to 4.'],
 SUPERSAMPLING:['DISPLAY',[[0,'Off'],[1,'On']],'Supersampling','When enabled, the runtime currently disables MSAA.'],
 SUPERSAMPLE_PERCENT:['DISPLAY',[[0,'Legacy scaling'],[125,'125% · 1.25×'],[150,'150% · 1.50×'],[175,'175% · 1.75×'],[200,'200% · 2.00×']],'Supersampling Quality','0 reads SUPERSAMPLE_SCALE, which is not changed here.'],
 FORCE_BENCH_LOD_B:['DISPLAY',[[0,'Off'],[1,'On']],'High-Quality Bench Models','Force bench players to use LOD B (higher-quality body models). NBA Live 2005 and 06 only.'],
 SCREENSHOT_FORMAT:['SCREENSHOT',[['png','PNG'],['tga','TGA']],'Screenshot format','Image format used by the game screenshot hook.','FORMAT'],
 SCREENSHOT_DIRECTORY:['SCREENSHOT',[],'Screenshot directory','Empty = Documents / NBA LIVE XX / Screenshots. Relative paths resolve under Documents.','DIRECTORY'],
 '07_DITTIES':['AUDIO',[[0,'Off'],[1,'On']],'NBA Live 07 Arena Sounds','Enable NBA Live 07 arena sounds in NBA Live 06. Requires x07tties.abk and x07tties.ast.'],
 '07_TEAMCHANTS':['AUDIO',[[0,'Off'],[1,'On']],'NBA Live 07 Team Chants','Enable NBA Live 07 team-specific chants. Requires the corresponding .abk and .ast files for each team, identified by its four-letter team abbreviation.'],
 DISABLE_TRANSITIONS:['OVERLAY',[[0,'Enabled (default)'],[1,'Disabled globally']],'Custom Overlay Transitions','0 allows transitions, subject to the selected theme transition.ini. 1 disables transitions globally for every custom theme.'],
 '07_CUTSCENES':['PRESENTATION',[[0,'Off'],[1,'On']],'NBA Live 07 Cutscenes','Enable NBA Live 07 cutscenes in NBA Live 06.'],
 '07_OVERLAYS':['PRESENTATION',[[0,'Off'],[1,'On']],'Starting Lineup and Outro Overlays','Enable starting-lineup and outro overlays in NBA Live 06; recommended together with NBA Live 07 Cutscenes.'],
 FAST_FILE_WAIT:['LOADING',[[0,'Disabled'],[1,'Enabled']],'Fast File Loading','Controls the optimization only; leave enabled for normal play. Independent from file-wait logging.'],
 FILE_WAIT_LOG:['LOADING',[[0,'Off'],[1,'On']],'Loading Wait Log','Produces loading_wait_06.log when the runtime supports it. Logging is independent of FAST_FILE_WAIT.'],
 CONTROLLER_SETUP_LOG:['CONTROLLERS',[[0,'Off'],[1,'On']],'Controller Setup Log','Produces ControllerSetup.log without changing controller assignment behavior.','LOG_TO_FILE'],
 JERSEY_LOG:['JERSEY',[[0,'Off'],[1,'On']],'Jersey / Body Model Log','Log which player body models are used, especially when jerseys are loaded. NBA Live 2005 and 06 only.'],
 BENCH_IDENTITY_LOG:['DEBUG',[[0,'Off'],[1,'On']],'Bench Identity Log','Controls bench_identity_trace.log and the NBALive06_Bench_Identity.log file in the Windows temp folder.'],
 CONSOLE:['DEBUG',[[0,'Off'],[1,'On']],'Debug Console','Master runtime console and related logging switch.'],
 FILES:['DEBUG',[[0,'Off'],[1,'On']],'File Logging','Low-level file logging; available only when this game INI includes the key.'],
 FAILED_FILES:['DEBUG',[[0,'Off'],[1,'On']],'Failed File Logging','Log failed file resolutions.'],
 FILE_CALLERS:['DEBUG',[[0,'Off'],[1,'On']],'File Callers','Trace callers of file operations.'],
 ASSET_FILES:['DEBUG',[[0,'Off'],[1,'On']],'Asset File Tracking','Higher-level asset tracking.'],
 ANIMBANK:['DEBUG',[[0,'Off'],[1,'On']],'Animation Bank Trace','Animation bank pair diagnostics.'],
 CRASHES:['DEBUG',[[0,'Off'],[1,'On']],'Crash Diagnostics','Crash handling is tied to debug initialization.'],
 LIVE07_CLEANUP_FIX:['DEBUG',[[0,'Off'],[1,'On']],'Live 07 Cleanup Fix','Runtime cleanup safeguard, not merely a log switch. Keep enabled unless diagnosing this hook.'],
 ANTI_ALIAS_DEBUGGING:['DISPLAY',[[0,'Off'],[1,'On']],'Anti-Aliasing Debugging','Diagnostic output from the anti-aliasing hook.'],
 STARTING5_TRACE:['STARTUP',[[0,'Off'],[1,'On']],'Starting Five Trace','Produces StartupTeams.log, including forced startup messages.'],
 ARENA_TRACE:['STARTUP',[[0,'Off'],[1,'On']],'Venue Trace','Trace arena override selection.'],
 BOOT_SELECTOR_TRACE:['STARTUP',[[0,'Off'],[1,'On']],'Boot Selector Trace','NBA Live 06 startup selector diagnostics.'],
 LOG_STATE:['PLAYOFF',[[0,'Off'],[1,'On']],'Playoff State Logging','Trace forced playoff series state.']
};
const gfxIni={game:null,text:'',source:'',path:'',original:{},draft:{},presentKeys:new Set(),dirty:new Map(),pending:false,status:''};
function parseIniGraphics(text){
 const sections={};let section='';
 for(const line of text.split(/\r?\n/)){
  const trimmed=line.trim();if(!trimmed||trimmed.startsWith(';')||trimmed.startsWith('#'))continue;
  const header=trimmed.match(/^\[([^\]]+)\]$/);if(header){section=header[1].trim().toUpperCase();sections[section]??={};continue;}
  const index=line.indexOf('=');if(index<0||!section)continue;
  sections[section][line.slice(0,index).trim().toUpperCase()]=line.slice(index+1).trim();
 }
 return sections;
}
function cloneGraphicsData(sections){
 const values={};for(const [key,spec] of Object.entries(INI_SPEC))values[key]=String(sections?.[spec[0]]?.[spec[4]||key]??'');
 return values;
}
function setGraphicsSource(game,source,sections,path,text=''){
 gfxIni.game=game;gfxIni.source=source;gfxIni.path=path||'';gfxIni.text=text;
 gfxIni.original=cloneGraphicsData(sections);gfxIni.draft={...gfxIni.original};
 gfxIni.presentKeys=new Set(Object.entries(INI_SPEC).filter(([key,spec])=>Object.prototype.hasOwnProperty.call(sections?.[spec[0]]||{},spec[4]||key)).map(([key])=>key));
 gfxIni.dirty.clear();gfxIni.pending=false;gfxIni.status='';
}
function ensureGraphicsSource(force=false){
 if(!state.game||(!force&&gfxIni.game===state.game))return;
 if(nativeIniGame===state.game&&nativeIniSections){setGraphicsSource(state.game,nativeIniSource||'none',nativeIniSections,'');return;}
 const text=GRAPHICS_INI_REFERENCE[state.game]||'';
 setGraphicsSource(state.game,'reference',parseIniGraphics(text),'',text);
}
function graphicsDirtyCount(){return gfxIni.dirty.size;}
function graphicsDirtyWarning(){return graphicsDirtyCount()?` ${graphicsDirtyCount()} unsaved main.ini edit(s).`:'';}
function patchIniGraphicsText(input,changes){
 let section='',found=new Set();const lines=input.split(/\r?\n/),eol=input.includes('\r\n')?'\r\n':'\n';
 const edits=new Map(changes.map(c=>[`${c.section}:${c.key}`,c.value]));
 const output=lines.map(line=>{
  const head=line.trim().match(/^\[([^\]]+)\]$/);if(head){section=head[1].trim().toUpperCase();return line;}
  const m=line.match(/^(\s*)([\w]+)(\s*=\s*)([^\r\n]*?)\s*$/);
  if(m){const id=`${section}:${m[2].toUpperCase()}`;if(edits.has(id)){found.add(id);return m[1]+m[2]+m[3]+edits.get(id);}}
  return line;
 });
 for(const id of edits.keys())if(!found.has(id)){
  if(id!=='OVERLAY:DISABLE_TRANSITIONS')throw Error(`main.ini is missing ${id}; no new keys were added.`);
  const overlay=output.findIndex(line=>/^\s*\[OVERLAY\]\s*$/i.test(line));
  if(overlay>=0)output.splice(overlay+1,0,'DISABLE_TRANSITIONS='+edits.get(id));
  else output.push('','[OVERLAY]','DISABLE_TRANSITIONS='+edits.get(id));
 }
 return output.join(eol);
}
function markGraphicsEdit(key,raw){
 const spec=INI_SPEC[key];if(!spec||(!gfxIni.presentKeys.has(key) && gfxIni.original[key]==='' && key!=='DISABLE_TRANSITIONS'))return false;
 if(key==='SCREENSHOT_FORMAT'||key==='SCREENSHOT_DIRECTORY'){
  const value=String(raw);
  if(key==='SCREENSHOT_FORMAT'&&!['png','tga'].includes(value))return false;
  if(key==='SCREENSHOT_DIRECTORY'&&(value.length>512||/[\x00-\x1f<>"|?*]/.test(value)||
      (value.includes(':')&&!/^[A-Za-z]:[^:]*$/.test(value))))return false;
  gfxIni.draft[key]=value;
  if(gfxIni.original[key]===value)gfxIni.dirty.delete(key);
  else gfxIni.dirty.set(key,{section:spec[0],key:spec[4]||key,value,expected:gfxIni.original[key]});
  gfxIni.status='';updateGraphicsStatus();updateCombinedSaveStatus();return true;
 }
 const n=Number(raw);
 if(key==='RES_X'){if(!Number.isInteger(n)||n<320||n>8192)return false;}
 else if(key==='RES_Y'){if(!Number.isInteger(n)||n<240||n>4320)return false;}
 else if(!spec[1].some(([v])=>v===n))return false;
 gfxIni.draft[key]=String(n);
 if(gfxIni.original[key]===String(n))gfxIni.dirty.delete(key);
 else gfxIni.dirty.set(key,{section:spec[0],key:spec[4]||key,value:String(n),expected:gfxIni.original[key]});
 gfxIni.status='';updateGraphicsStatus();updateCombinedSaveStatus();return true;
}
function updateGraphicsStatus(){
 const status=$('graphicsIniStatus'),source=$('graphicsIniSource');if(!status||!source)return;
 const installed=gfxIni.source==='installed';
 source.textContent=installed?'Installed main.ini · '+gfxIni.path:gfxIni.source==='opened'?'Opened local main.ini · export an edited copy':nativeConnected?'Reference only · configure game folder before saving':'Bundled reference · export an edited copy';
 const message=gfxIni.status||(gfxIni.dirty.size?`${gfxIni.dirty.size} pending main.ini change(s)`:'No unsaved main.ini changes');
 status.textContent=message;status.classList.toggle('pending',gfxIni.dirty.size>0);
 const open=$('openGraphicsIni');if(open)open.hidden=nativeConnected;
 updateCombinedSaveStatus();
}
function saveGraphicsIni(){
 if(!gfxIni.dirty.size||gfxIni.pending)return false;
 if(nativeConnected){
  if(gfxIni.source!=='installed'){gfxIni.status='Configure a valid installed main.ini first.';updateGraphicsStatus();return false;}
  gfxIni.pending=true;updateGraphicsStatus();sendNative({type:'graphicsIniSave',game:state.game,changes:[...gfxIni.dirty.values()]});return true;
 }
 try{
  const updated=patchIniGraphicsText(gfxIni.text,[...gfxIni.dirty.values()]);
  const blob=new Blob([updated],{type:'text/plain'}),url=URL.createObjectURL(blob),a=document.createElement('a');
  a.href=url;a.download='main.ini';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  gfxIni.status='Exported an edited main.ini copy; the source file was not modified.';
  updateGraphicsStatus();return true;
 }catch(err){gfxIni.status=err.message;updateGraphicsStatus();return false;}
}
// Display-resolution editor: settings.dat in-game mode beside main.ini startup/menu size.
// Live 07/08 IDs are re-encoded when the menu selection changes because the
// native renderer swaps the configured resolution into physical slot 1.
function renderDisplayResolutionPair(root){
 ensureGraphicsSource();
 const wrapper=document.createElement('section');wrapper.className='resolution-pair-wrap';
 const heading=document.createElement('h3');heading.className='settings-section-heading';heading.textContent='Resolutions';wrapper.append(heading);
 const pair=document.createElement('div');pair.className='resolution-pair';
 const gameCard=document.createElement('div');gameCard.className='resolution-card';
 const gameTitle=document.createElement('div');gameTitle.className='resolution-card-title';gameTitle.textContent='In-Game Resolution';
 const gameMeta=document.createElement('div');gameMeta.className='resolution-card-meta';gameMeta.textContent='settings.dat · SETTINGS_PC_INGAME_RESOLUTION';
 const gameSelect=document.createElement('select');gameSelect.id='displayIngameResolution';gameSelect.className='settings-enum-select';gameSelect.setAttribute('aria-label','In-Game Resolution');
 const field=settingsFields().find(f=>f.name==='SETTINGS_PC_INGAME_RESOLUTION');
 const info=resolutionInfo();
 const raw=field&&settingsUi.draft?getUnsigned(settingsUi.draft,field.offset,field.width):null;
 for(const [value,text] of info.options){const opt=document.createElement('option');opt.value=String(value);opt.textContent=text;gameSelect.append(opt);}
 if(raw!==null&&!info.options.some(([v])=>v===raw)){
   const opt=document.createElement('option');opt.value=String(raw);opt.textContent=`Unknown ID ${raw} (preserved)`;gameSelect.append(opt);
 }
 gameSelect.value=String(raw??'');gameSelect.disabled=!field||!settingsUi.draft||!info.hasMapping;
 gameSelect.addEventListener('change',()=>{
   if(!stageInGameResolution(Number(gameSelect.value))){gameSelect.value=String(raw);return;}
   refreshSettingsView();
 });
 const gameHint=document.createElement('p');gameHint.className='resolution-description';
 gameHint.textContent='Choose a game-supported mode. These are physical IDs in settings.dat; Live 07/08 slot remapping is applied automatically.';
 gameCard.append(gameTitle,gameMeta,gameSelect,gameHint);
 const menuCard=document.createElement('div');menuCard.className='resolution-card';
 const menuTitle=document.createElement('div');menuTitle.className='resolution-card-title';menuTitle.textContent='Menu Resolution';
 const menuMeta=document.createElement('div');menuMeta.className='resolution-card-meta';menuMeta.textContent='main.ini · [DISPLAY] RES_X / RES_Y';
 const menuSelect=document.createElement('select');menuSelect.id='displayMenuResolution';menuSelect.className='settings-enum-select';menuSelect.setAttribute('aria-label','Menu Resolution');
 const base=resolutionBase(), menu=currentMenuResolution();
 for(let i=0;i<base.length;i++){
   const [w,h]=base[i],opt=document.createElement('option');opt.value=String(i);opt.textContent=`${w} × ${h}`;menuSelect.append(opt);
 }
 const customOption=document.createElement('option');customOption.value='custom';customOption.textContent='Custom resolution… (experimental)';menuSelect.append(customOption);
 const currentIndex=menu?base.findIndex(([w,h])=>w===menu[0]&&h===menu[1]):-1;
 menuSelect.value=currentIndex>=0?String(currentIndex):'custom';
 menuSelect.disabled=!gfxIni.original.RES_X||!gfxIni.original.RES_Y;
 const customRow=document.createElement('div');customRow.className='resolution-custom-row';customRow.id='customMenuResolutionRow';
 const x=document.createElement('input');x.type='number';x.id='customMenuResX';x.min=320;x.max=8192;x.value=String(menu?.[0]??1024);x.placeholder='Width';x.setAttribute('aria-label','Custom menu width');
 const times=document.createElement('span');times.textContent='×';
 const y=document.createElement('input');y.type='number';y.id='customMenuResY';y.min=240;y.max=4320;y.value=String(menu?.[1]??768);y.placeholder='Height';y.setAttribute('aria-label','Custom menu height');
 const apply=document.createElement('button');apply.type='button';apply.className='btn';apply.id='applyCustomMenuResolution';apply.textContent='Apply';
 const error=document.createElement('div');error.className='resolution-error';error.setAttribute('role','status');
 function applyCustom(){const w=Number(x.value),h=Number(y.value);if(!validMenuResolution(w,h)){error.textContent='Enter width 320–8192 and height 240–4320.';return;}if(!stageMenuResolution(w,h))error.textContent='The loaded main.ini does not contain RES_X / RES_Y.';}
 apply.addEventListener('click',applyCustom);for(const input of [x,y])input.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();applyCustom()}});
 customRow.append(x,times,y,apply);
 customRow.hidden=currentIndex>=0;
 menuSelect.addEventListener('change',()=>{
   if(menuSelect.value==='custom'){customRow.hidden=false;x.focus();return;}
   const pair=base[Number(menuSelect.value)];if(pair)stageMenuResolution(pair[0],pair[1]);
 });
 const match=document.createElement('button');match.type='button';match.id='matchMenuToGameResolution';match.className='btn resolution-match';match.textContent='Match In-Game';
 match.disabled=!inGameResolutionDimensions()||menuSelect.disabled;
 match.addEventListener('click',()=>{
   const dims=inGameResolutionDimensions();if(dims)stageMenuResolution(dims[0],dims[1]);
 });
 const menuHint=document.createElement('p');menuHint.className='resolution-description';
 menuHint.textContent='Startup/menu size. Custom values are experimental and are not added to the in-game preset list.';
 const dims=inGameResolutionDimensions(),matched=menu&&dims&&menu[0]===dims[0]&&menu[1]===dims[1];
 const matchState=document.createElement('span');matchState.className='resolution-match-state';
 matchState.textContent=matched?'Menu and in-game sizes match.':'Menu and in-game resolutions are independent.';
 menuCard.append(menuTitle,menuMeta,menuSelect,customRow,error,match,menuHint,matchState);
 pair.append(gameCard,menuCard);wrapper.append(pair);
 const notice=document.createElement('p');notice.className='resolution-footnote';
 notice.textContent=(state.game==='2007'||state.game==='2008')
   ?'Live 07/08: changing startup resolution also changes physical resolution-slot numbering. The editor preserves the selected in-game dimensions by staging the corrected settings.dat ID. Save both files before testing. A custom menu size does not add a custom game mode.'
   :'In-Game Resolution is saved to settings.dat. Menu Resolution is saved separately to main.ini. Save both files to apply both changes.';
 wrapper.append(notice);root.append(wrapper);
}
// DeviceNavigation.ini is independent of main.ini and is intentionally saved separately.
// The native host may discover a file beside the game executable; Browse locates other copies.
const devIni={game:null,source:'',path:'',text:'',original:'',value:'',dirty:false,pending:false,status:''};
function resetDeviceNavigationIni(){devIni.game=state.game;devIni.source='';devIni.path='';devIni.text='';devIni.original='';devIni.value='';devIni.dirty=false;devIni.pending=false;devIni.status='';}
function loadDeviceNavigationIni(game,source,path,text,force=false){
 if(!force&&devIni.dirty&&devIni.game===game)return;
 const sections=parseIniGraphics(text||'');const value=sections?.DEVICE_NAVIGATION?.LOG_TO_FILE;
 devIni.game=game;devIni.source=source;devIni.path=path||'';devIni.text=text||'';
 devIni.original=value==='0'||value==='1'?value:'';devIni.value=devIni.original;
 devIni.dirty=false;devIni.pending=false;devIni.status=value===undefined?'No [DEVICE_NAVIGATION] LOG_TO_FILE key in this file.':'Loaded DeviceNavigation.ini';
}
function saveDeviceNavigationIni(){
 if(!devIni.dirty||devIni.pending)return false;
 if(nativeConnected){
  if(devIni.source!=='installed'){devIni.status='Select an existing DeviceNavigation.ini using Browse first.';refreshSettingsView();return false;}
  devIni.pending=true;sendNative({type:'deviceNavigationIniSave',game:state.game,value:devIni.value,expected:devIni.original});refreshSettingsView();return true;
 }
 try{
  const text=patchIniGraphicsText(devIni.text,[{section:'DEVICE_NAVIGATION',key:'LOG_TO_FILE',value:devIni.value}]);
  const a=document.createElement('a'),url=URL.createObjectURL(new Blob([text],{type:'text/plain'}));a.href=url;a.download='DeviceNavigation.ini';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  devIni.status='Exported DeviceNavigation.ini. Replace the active runtime file manually.';
  refreshSettingsView();return true;
 }catch(e){devIni.status=e.message;refreshSettingsView();return false;}
}
function onNativeDeviceNavigationIniState(msg){
 if(msg.game!==state.game)return;
 if(msg.error){devIni.pending=false;devIni.status=msg.error;refreshSettingsView();advanceSaveQueue('device',false,msg.error);return;}
 loadDeviceNavigationIni(msg.game,msg.source||'none',msg.path||'',msg.text||'',true);
 if(msg.notice)devIni.status=msg.notice;
 if(settingsUi.category==='debug')refreshSettingsView();
 advanceSaveQueue('device', !msg.error);
}
function renderDeviceNavigationIniEditor(root){
 const block=document.createElement('section');block.className='ini-graphics-block';block.id='deviceNavigationEditor';
 const title=document.createElement('h3');title.className='settings-section-heading';title.textContent='Frontend Navigation · DeviceNavigation.ini';block.append(title);
 const desc=document.createElement('p');desc.className='ini-graphics-caption';desc.textContent='Independent configuration file, not main.ini. Controls DeviceNavigation.log without disabling frontend navigation.';block.append(desc);
 const row=document.createElement('div');row.className='settings-row';row.dataset.iniKey='DEVICE_NAVIGATION:LOG_TO_FILE';
 const left=document.createElement('div'),label=document.createElement('div');label.className='field-name';label.textContent='Device Navigation Log';
 const meta=document.createElement('div');meta.className='field-meta';meta.textContent='[DEVICE_NAVIGATION] LOG_TO_FILE';
 const help=document.createElement('div');help.className='field-help';help.textContent=devIni.original!==''?'File logging only; navigation stays enabled.':'Open the actual DeviceNavigation.ini to edit this switch.';
 left.append(label,meta,help);
 const sel=document.createElement('select');sel.className='settings-enum-select';sel.setAttribute('aria-label','Device Navigation Log');
 for(const [v,txt] of [['0','Off'],['1','On']]){const opt=document.createElement('option');opt.value=v;opt.textContent=txt;sel.append(opt);}
 if(devIni.original==='')sel.value='0';else sel.value=devIni.value;
 sel.disabled=devIni.original===''||devIni.pending;
 sel.addEventListener('change',()=>{devIni.value=sel.value;devIni.dirty=devIni.value!==devIni.original;updateCombinedSaveStatus();const status=block.querySelector('.ini-graphics-status');if(status)status.textContent=devIni.dirty?'Unsaved DeviceNavigation.ini change':devIni.status;const save=block.querySelector('[data-save-device]');if(save)save.disabled=!devIni.dirty;});
 row.append(left,sel);block.append(row);
 const tools=document.createElement('div');tools.className='ini-graphics-toolbar';
 const open=document.createElement('button');open.className='btn';open.type='button';open.textContent='Open DeviceNavigation.ini';
 const input=document.createElement('input');input.type='file';input.accept='.ini,text/plain';input.hidden=true;
 input.addEventListener('change',async()=>{const file=input.files?.[0];input.value='';if(!file)return;if(devIni.dirty&&!confirm('Discard unsaved DeviceNavigation.ini edits?'))return;const t=await file.text();loadDeviceNavigationIni(state.game,'opened',file.name,t,true);refreshSettingsView();});
 open.addEventListener('click',()=>{if(devIni.dirty&&!confirm('Discard unsaved DeviceNavigation.ini edits?'))return;if(nativeConnected)sendNative({type:'deviceNavigationIniOpen',game:state.game});else input.click();});
 const save=document.createElement('button');save.className='btn';save.type='button';save.textContent=nativeConnected?'Save DeviceNavigation.ini':'Export DeviceNavigation.ini';save.dataset.saveDevice='1';save.disabled=!devIni.dirty||devIni.pending;save.addEventListener('click',saveDeviceNavigationIni);
 const status=document.createElement('div');status.className='ini-graphics-status';status.textContent=(devIni.path?devIni.path+' · ':'')+(devIni.status||'Choose the file used by the game.');
 tools.append(open,input,save,status);block.append(tools);root.append(block);
}
function renderScreenshotIniEditor(root){
 const heading=document.createElement('h3');heading.className='settings-section-heading';heading.textContent='Screenshots · main.ini';root.append(heading);
 const note=document.createElement('p');note.className='ini-graphics-caption';note.textContent='The screenshot hook uses [SCREENSHOT] FORMAT and DIRECTORY. Empty directory uses the game Documents / Screenshots folder.';root.append(note);
 const formatRow=document.createElement('div');formatRow.className='settings-row';formatRow.dataset.iniKey='SCREENSHOT_FORMAT';
 const fLeft=document.createElement('div');fLeft.innerHTML='<div class="field-name">Screenshot format</div><div class="field-meta">[SCREENSHOT] FORMAT</div><div class="field-help">Choose PNG or TGA.</div>';
 const fmt=document.createElement('select');fmt.className='settings-enum-select';fmt.setAttribute('aria-label','Screenshot format');
 for(const [value,label] of [['png','PNG'],['tga','TGA']]){const opt=document.createElement('option');opt.value=value;opt.textContent=label;fmt.append(opt)}
 const stored=gfxIni.draft.SCREENSHOT_FORMAT;
 if(!['png','tga'].includes(stored)){const opt=document.createElement('option');opt.value=stored;opt.textContent='Existing format: '+(stored||'(missing)');fmt.append(opt)}
 fmt.value=stored;fmt.disabled=!gfxIni.presentKeys.has('SCREENSHOT_FORMAT');
 fmt.addEventListener('change',()=>{if(!markGraphicsEdit('SCREENSHOT_FORMAT',fmt.value))fmt.value=gfxIni.draft.SCREENSHOT_FORMAT});
 formatRow.append(fLeft,fmt);root.append(formatRow);
 const dirRow=document.createElement('div');dirRow.className='settings-row screenshot-directory-row';dirRow.dataset.iniKey='SCREENSHOT_DIRECTORY';
 const dLeft=document.createElement('div');dLeft.innerHTML='<div class="field-name">Screenshot directory</div><div class="field-meta">[SCREENSHOT] DIRECTORY</div><div class="field-help">Blank = EA Documents Screenshots; supports absolute or relative Windows paths.</div>';
 const controls=document.createElement('div');controls.className='screenshot-path-controls';
 const input=document.createElement('input');input.type='text';input.className='screenshot-path-input';input.id='screenshotDirectory';input.maxLength=512;input.setAttribute('aria-label','Screenshot output directory');input.placeholder='Default Documents / Screenshots';input.value=gfxIni.draft.SCREENSHOT_DIRECTORY||'';input.disabled=!gfxIni.presentKeys.has('SCREENSHOT_DIRECTORY');
 input.addEventListener('input',()=>{
  const valid=markGraphicsEdit('SCREENSHOT_DIRECTORY',input.value);
  input.setCustomValidity(valid?'':'Enter a valid Windows path (maximum 512 characters).');
 });
 input.addEventListener('change',()=>{
  if(!input.checkValidity()){alert('Enter a valid Windows directory path (max 512 characters).');input.value=gfxIni.draft.SCREENSHOT_DIRECTORY;input.setCustomValidity('');}
 });
 const browse=document.createElement('button');browse.type='button';browse.className='btn';browse.textContent='Browse…';browse.disabled=input.disabled;
 browse.addEventListener('click',()=>{if(nativeConnected)sendNative({type:'screenshotDirectoryBrowse',game:state.game});else input.focus()});
 const reset=document.createElement('button');reset.type='button';reset.className='btn';reset.textContent='Default';reset.disabled=input.disabled;
 reset.addEventListener('click',()=>{if(markGraphicsEdit('SCREENSHOT_DIRECTORY',''))input.value=''});
 controls.append(input,browse,reset);dirRow.append(dLeft,controls);root.append(dirRow);
}
function renderRawDeveloperCrowdInfo(root){
 const block=document.createElement('section');block.className='ini-graphics-block';
 const heading=document.createElement('h3');heading.className='settings-section-heading';heading.textContent='Developer · main.ini (read-only)';block.append(heading);
 const row=document.createElement('div');row.className='settings-row';row.dataset.iniKey='FORCE_3D_CROWD_VISIBLE';
 const left=document.createElement('div'),name=document.createElement('div'),meta=document.createElement('div'),help=document.createElement('div');
 name.className='field-name';name.textContent='FORCE_3D_CROWD_VISIBLE';meta.className='field-meta';
 help.className='field-help';help.textContent='Developer-only inspection of main.ini; this is not an editable settings.dat control.';
 left.append(name,meta,help);
 const value=document.createElement('output');value.className='field-name';
 const sections=nativeIniGame===state.game?nativeIniSections:parseIniGraphics(GRAPHICS_INI_REFERENCE[state.game]||'');
 const displayEntry=Object.entries(sections||{}).find(([name])=>name.toUpperCase()==='DISPLAY');
 const fields=displayEntry?.[1]||{};
 const key=Object.keys(fields).find(k=>k.toUpperCase()==='FORCE_3D_CROWD_VISIBLE');
 meta.textContent='[DISPLAY] main.ini';
 value.textContent=key===undefined?'Not found':String(fields[key]);
 row.append(left,value);block.append(row);root.prepend(block);
}
const LEGACY_INI_SETTINGS=new Set(['FORCE_BENCH_LOD_B','JERSEY_LOG']);
const LIVE06_INI_SETTINGS=new Set(['07_DITTIES','07_TEAMCHANTS','07_CUTSCENES','07_OVERLAYS']);
function supportedIniKey(key){
 if(LEGACY_INI_SETTINGS.has(key))return state.game==='2005'||state.game==='2006';
 if(LIVE06_INI_SETTINGS.has(key))return state.game==='2006';
 return true;
}
function renderGraphicsIniEditor(root,group='display'){
 ensureGraphicsSource();
 const keys=(INI_FIELD_GROUPS[group]||[]).filter(supportedIniKey);
 if(!keys.length)return;
 const section=document.createElement('section');section.className='ini-graphics-block';section.id='graphicsIniEditor';
 const heading=document.createElement('h3');heading.className='settings-section-heading';
 heading.textContent={debug:'Launcher Diagnostics · main.ini',display:'Launcher Display · main.ini',audio:'NBA Live 07 Arena Audio · main.ini',presentation:'Custom Overlay Transitions · main.ini'}[group]||'Launcher · main.ini';section.append(heading);
 const note=document.createElement('p');note.className='ini-graphics-caption';
 note.textContent={debug:'Developer only. Diagnostic logging switches use main.ini.',display:'These display options are stored in main.ini.',audio:'NBA Live 06 only. Arena audio requires the corresponding sound-bank files to be installed.',presentation:'Global transition control for custom overlays. A theme can also disable its own transitions in assets\\popups\\<theme>\\transition\\transition.ini. Missing settings mean enabled.'}[group]||'Options are stored in main.ini.';
 section.append(note);
 const subsectionNames={FAST_FILE_WAIT:'File Loading',STARTING5_TRACE:'Dedicated Log Files',CONSOLE:'Runtime Console & Diagnostics',ANTI_ALIAS_DEBUGGING:'Additional Tracing'};
 for(const key of keys){
  const spec=INI_SPEC[key];if(!spec)continue;
  if(subsectionNames[key]){const h=document.createElement('h4');h.className='settings-section-heading';h.textContent=subsectionNames[key];section.append(h);}
  const [sourceSection,options,label,help]=spec;
  const available=gfxIni.original[key]!==''||key==='DISABLE_TRANSITIONS';
  const row=document.createElement('div');row.className='settings-row';row.dataset.iniKey=key;
  const left=document.createElement('div'),name=document.createElement('div');name.className='field-name';name.textContent=label;
  const meta=document.createElement('div');meta.className='field-meta';meta.textContent=`[${sourceSection}] ${spec[4]||key}`;
  const hint=document.createElement('div');hint.className='field-help';hint.textContent=available?help+(key==='DISABLE_TRANSITIONS'&&gfxIni.original[key]===''?' Missing key defaults to 0; disabling transitions will add it on explicit Save.':''):'Not defined for this game in the loaded main.ini. No key will be added.';
  left.append(name,meta,hint);
  const sel=document.createElement('select');sel.className='settings-enum-select';sel.dataset.iniField=key;sel.setAttribute('aria-label',label);
  for(const [value,text] of options){const op=document.createElement('option');op.value=String(value);op.textContent=text;sel.append(op);}
  const stored=key==='DISABLE_TRANSITIONS'&&gfxIni.draft[key]===''?'0':gfxIni.draft[key];
  if(!options.some(([v])=>String(v)===stored)){const op=document.createElement('option');op.value=stored;op.textContent=stored?`Existing value ${stored} (preserved)`:'Unavailable';sel.append(op);}
  sel.value=stored;sel.disabled=!available;
  sel.addEventListener('change',()=>{if(!markGraphicsEdit(key,sel.value))sel.value=gfxIni.draft[key];});
  row.append(left,sel);section.append(row);
 }
 if(group==='display')renderScreenshotIniEditor(section);
 if(group==='debug'){
  const note=document.createElement('p');note.className='ini-graphics-caption';
  note.textContent='Turning logging Off stops future file writes; it does not delete existing logs or disable OutputDebugStringA diagnostic output.';
  section.append(note);
  renderDeviceNavigationIniEditor(section);
 }
 const toolbar=document.createElement('div');toolbar.className='ini-graphics-toolbar';
 const source=document.createElement('span');source.id='graphicsIniSource';source.className='ini-graphics-source';
 const open=document.createElement('button');open.type='button';open.className='btn';open.id='openGraphicsIni';open.textContent='Open main.ini';open.addEventListener('click',()=>$('graphicsIniFile').click());
 const file=document.createElement('input');file.type='file';file.accept='.ini,text/plain';file.hidden=true;file.id='graphicsIniFile';
 file.addEventListener('change',async e=>{
  const chosen=e.target.files?.[0];e.target.value='';if(!chosen)return;
  if(graphicsDirtyCount()&&!confirm('Discard unsaved main.ini edits?'))return;
  const t=await chosen.text(),sections=parseIniGraphics(t);
  if(!sections.DISPLAY){gfxIni.status='This file has no [DISPLAY] section.';updateGraphicsStatus();return;}
  setGraphicsSource(state.game,'opened',sections,chosen.name,t);refreshSettingsView();
 });
 const status=document.createElement('div');status.id='graphicsIniStatus';status.className='ini-graphics-status';
 toolbar.append(source,open,file,status);section.append(toolbar);root.append(section);updateGraphicsStatus();
}
function onNativeGraphicsIniState(msg){
 if(msg.game!==state.game)return;
 gfxIni.pending=false;
 if(msg.error){const coordinated=saveQueue.active;gfxIni.pending=false;gfxIni.status=msg.error;updateGraphicsStatus();advanceSaveQueue('ini',false,msg.error);if(!coordinated)alert(msg.error);return;}
 if(msg.sections){setGraphicsSource(state.game,'installed',msg.sections,msg.path||'');gfxIni.status=msg.notice||'Saved installed main.ini (single rolling .bak).';}
 else gfxIni.status=msg.notice||'Saved main.ini.';
 if(['ingame','detail','debug','preferences'].includes(settingsUi.category))refreshSettingsView();
 updateGlobalTransitionHint();
 advanceSaveQueue('ini', !msg.error);
}

// Milestone 1 native bridge. Browser-only use continues to work without WebView2.
let nativeIniSections=null;
 let nativeIniGame=null, nativeIniSource=null;
function sendNative(message){
 try{window.chrome?.webview?.postMessage(message)}catch(error){console.warn('Native message rejected',error)}
}
function applyNativeState(message){
 if(!message || !GAME_LABELS[message.game])return;
 nativeConnected=true;
 nativeIniSections=message.ini?.sections||null; // Raw main.ini keys from disk/reference, never GUI defaults.
  nativeIniGame=message.game;nativeIniSource=message.ini?.source||null;
  if(gfxIni.game!==message.game||!gfxIni.dirty.size)updateGlobalTransitionHint();
  if(!gfxIni.dirty.size && gfxIni.game===message.game)gfxIni.game=null;
  if(message.deviceNavigationIni && !devIni.dirty){loadDeviceNavigationIni(message.game,message.deviceNavigationIni.source||'none',message.deviceNavigationIni.path||'',message.deviceNavigationIni.text||'');}
  if(state.screen==='settings' && ['detail','debug'].includes(settingsUi.category))refreshSettingsView();
 $('nativeBridgeStatus').textContent='NBA LIVE FRONTEND · WEBVIEW2 CONNECTED';
 const installed=message.ini?.source==='installed';
 const reference=message.ini?.source==='reference';
 const iniText=installed?'Installed main.ini loaded · Launcher Graphics editable':reference?'Reference main.ini loaded (not writable)':'main.ini not found';
 $('nativeIniStatus').textContent=iniText;
 const nativeSelected=message.game;
 // If the user changes the game using the original WinForms dropdown,
 // don't leave another game's team-selection/lineup screen visible.
 if(state.game && state.game!==nativeSelected){resetDeviceNavigationIni();if(state.screen==='settings'&&hasSettingsEdits())alert('Game changed in native launcher. Unsaved settings.dat/main.ini changes were discarded.');state.game=null;showScreen('title')}
 document.querySelectorAll('.edition-card').forEach(el=>el.classList.toggle('last-picked',el.dataset.game===nativeSelected));
 $('previousGameHint').textContent='Current launcher game: '+GAME_LABELS[nativeSelected]+' · '+iniText+'.';
 if(state.game===nativeSelected && state.screen==='select'){requestNativeCatalog();requestControllerCatalog();sendNative({type:'settingsDatRequest',game:state.game});}
}
// After a successful game launch, leave the game selection intact but
// return to the selected edition's main menu for the next time the launcher
// is restored. Do not reset on failed launch or while saving settings.
function returnToGameMenuAfterLaunch(game){
 if(!GAME_LABELS[game])return;
 launchPending=null;
 $('startBtn').disabled=false;
 $('launchDefaultBtn').disabled=false;
 if(state.game!==game){
  state.game=game;
  $('app').dataset.edition=game;
  updateMenuArtwork(game);
 }
 showScreen('menu');
}
if(window.chrome?.webview){
 window.chrome.webview.addEventListener('message',e=>{
  if(e.data?.type==='hostState')applyNativeState(e.data);
  if(e.data?.type==='settingsDatState')onNativeSettingsData(e.data);
  if(e.data?.type==='graphicsIniState')onNativeGraphicsIniState(e.data);
  if(e.data?.type==='screenshotDirectorySelected' && e.data.game===state.game && !e.data.canceled &&
     settingsUi.category==='detail'){
    const input=$('screenshotDirectory');
    if(input && markGraphicsEdit('SCREENSHOT_DIRECTORY',e.data.directory||''))input.value=gfxIni.draft.SCREENSHOT_DIRECTORY;
  }
  if(e.data?.type==='deviceNavigationIniState')onNativeDeviceNavigationIniState(e.data);
  if(e.data?.type==='rosterImportListResult'||e.data?.type==='rosterImportApplyResult')rosterImportResult(e.data);
  if(e.data?.type==='playNowCatalogState')applyTeamCatalog(e.data);
  if(e.data?.type==='playNowTransitionConfigState')receiveThemeTransitions(e.data);
  if(e.data?.type==='playNowMediumLogoResult'){
   if(e.data.side==='lineupLeft'||e.data.side==='lineupRight')receiveLineupLogo(e.data);
   else receiveMediumLogo(e.data);
  }
  if(e.data?.type==='playNowPortraitResult')receivePlayerPortrait(e.data);
  if(e.data?.type==='playNowControllerCatalog')receiveControllerCatalog(e.data);
  if(e.data?.type==='controllerCaptureReady'&&e.data.game===state.game&&editorCapture.index>=0){
   editorCapture.ready=true;
   editorCapture.poll=setInterval(()=>{
    if(editorCapture.index>=0&&!$('controllerEditorDialog').hidden)
     sendNative({type:'controllerCapturePoll',game:state.game});
    else editorStopCapture();
   },75);
  }
  if(e.data?.type==='controllerCaptureInput'&&e.data.game===state.game&&editorCapture.index>=0)
   editorApplyInput(editorCapture.index,e.data.token);
  if(e.data?.type==='controllerCaptureError'&&e.data.game===state.game)editorStopCapture('DirectInput capture failed: '+e.data.error);
  if(e.data?.type==='controllerEditorLoaded'&&e.data.game===state.game)editorLoaded(e.data);
  if(e.data?.type==='controllerEditorSaved'&&e.data.game===state.game)editorSaved(e.data);
  if(e.data?.type==='controllerEditorError'&&e.data.game===state.game)editorMessage(e.data.error);
  if(e.data?.type==='playNowJerseyPreviewProgress')receiveJerseyProgress(e.data);
  if(e.data?.type==='playNowJerseyPreviewState')receiveJerseyPreview(e.data);
  if(e.data?.type==='playNowJerseyPreviewTransferStart')receiveJerseyTransferStart(e.data);
  if(e.data?.type==='playNowJerseyPreviewTransferChunk')receiveJerseyTransferChunk(e.data);
  if(e.data?.type==='playNowJerseyPreviewTransferEnd')receiveJerseyTransferEnd(e.data);
  if(e.data?.type==='defaultLaunchState'){
    $('launchDefaultBtn').disabled=false;
    if(e.data.error){
      $('nativeIniStatus').textContent='Normal launch failed: '+e.data.error;
      alert(e.data.error);
    }else{
      $('nativeIniStatus').textContent=e.data.notice||'Game launched normally.';
      if(Number.isInteger(e.data.processId))returnToGameMenuAfterLaunch(e.data.game);
    }
  }
  if(e.data?.type==='launchState'){
    $('startBtn').disabled=false;
    $('settingsSummary').textContent=e.data.error?('Launch failed: '+e.data.error):(e.data.notice||('Game process started: '+(e.data.exe||'NBA Live')));
    if(e.data.error)alert(e.data.error);
    else if(Number.isInteger(e.data.processId))returnToGameMenuAfterLaunch(e.data.game);
  }
  // Also handles games launched from the old native WinForms Launch button.
  if(e.data?.type==='launcherGameStarted')returnToGameMenuAfterLaunch(e.data.game);
 });
 sendNative({type:'ready'});
}




// Refresh only while Play Now is visible; hot-unplugged pads disappear.
setInterval(()=>{if(state.screen==='select'||state.screen==='lineups')requestControllerCatalog()},5000);
