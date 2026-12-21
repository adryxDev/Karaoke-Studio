import {API} from './config';
import {useCallback,useEffect,useRef,useState} from 'react';import {sb,RTC_OPTS,setLowLatencyLocalDesc,tuneReceiverLatency} from './rt';import Recordings from './Recordings';import type {User} from '@supabase/supabase-js';import type {RealtimeChannel} from '@supabase/supabase-js';import QRCode from 'qrcode';
import {useWakeLock} from './wake';import {ListMusic,SlidersHorizontal,Circle,Mic,MicOff,Plus,Trash2,SkipForward,ArrowUp,ArrowDown,Search,Smartphone,ChevronDown,X,Headphones} from 'lucide-react';
import {Mixer,DEF,PRESETS,FX,MAX_FB} from './audio';
type Song={id:string;title:string;thumb:string;channel:string};
type Dev={id:string;name:string;online:boolean;fx:FX;local?:boolean};
const S=({l,v,min=0,max=1,step=.01,on}:{l:string;v:number;min?:number;max?:number;step?:number;on:(n:number)=>void})=>
 <label className="block text-xs text-zinc-400">{l}<input type="range" className="w-full accent-fuchsia-500" min={min} max={max} step={step} value={v} onChange={e=>on(+e.target.value)}/></label>;
const Meter=({get}:{get:()=>number})=>{const [v,setV]=useState(0);useEffect(()=>{const i=setInterval(()=>setV(get()),60);return()=>clearInterval(i)},[get]);
 return <div className="h-2 bg-zinc-800 rounded overflow-hidden"><div className="h-full bg-emerald-500" style={{width:v*100+'%'}}/></div>};
export default function App({user}:{user:User}){
 const mx=useRef<Mixer>();const mixer=()=>mx.current??(mx.current=new Mixer());
 const so=useRef<RealtimeChannel>();const pcs=useRef(new Map<string,RTCPeerConnection>());const ice=useRef<RTCIceServer[]>([]);
 const [room,setRoom]=useState<{roomId:string;code:string;token:string;channel:string}>();const [qr,setQr]=useState('');const [err,setErr]=useState('');
 const [devs,setDevs]=useState<Dev[]>([]);const devsR=useRef<Dev[]>([]);devsR.current=devs;
 const [st,setSt]=useState<{current:Song|null;queue:Song[]}>({current:null,queue:[]});const [yt,setYt]=useState<any>();
 const [term,setTerm]=useState('');const [res,setRes]=useState<Song[]>([]);const [busy,setBusy]=useState(false);
 const [mic,setMic]=useState<MediaDeviceInfo[]>([]);const [micId,setMicId]=useState('');const [opt,setOpt]=useState({ec:true,ns:true,agc:false});
 const [preset,setPreset]=useState(()=>localStorage.getItem('ks-preset')||'Clean Voice');const presetR=useRef(preset);presetR.current=preset;
 const presetFx=():FX=>({...DEF,...(PRESETS[presetR.current]||{})});
 const [tab,setTab]=useState<'queue'|'search'|'mixer'|'rec'>('queue');const show=(t:string)=>tab===t?'':'hidden lg:block';useWakeLock(true);
 const [mm,setMm]=useState({v:1,mute:false,mon:true});const [open,setOpen]=useState<string|null>(null);const [showQr,setShowQr]=useState(false);
 const setFx=(id:string,p:Partial<FX>)=>{const d=devsR.current.find(x=>x.id===id);if(!d)return;const fx={...d.fx,...p};mixer().setFx(id,fx);setDevs(a=>a.map(x=>x.id===id?{...x,fx}:x))};
 const applyPreset=(name:string)=>{setPreset(name);presetR.current=name;localStorage.setItem('ks-preset',name);devsR.current.forEach(d=>setFx(d.id,{...DEF,vol:d.fx.vol,mon:d.fx.mon,mute:d.fx.mute,...PRESETS[name]}))};
 // --- YouTube player
 useEffect(()=>{const w=window as any;const init=()=>setYt(new w.YT.Player('yt',{width:'100%',height:'100%',playerVars:{rel:0,playsinline:1},events:{
   onStateChange:(e:any)=>{if(e.data===0)next()},onError:()=>{setErr('That video is unavailable or can’t be embedded — skipping.');next()}}}));
  if(w.YT?.Player)init();else{w.onYouTubeIframeAPIReady=init;const s=document.createElement('script');s.src='https://www.youtube.com/iframe_api';document.head.appendChild(s)}},[]);
 const next=useCallback(()=>setSt(s=>({current:s.queue[0]??null,queue:s.queue.slice(1)})),[]);
 useEffect(()=>{if(!yt?.loadVideoById)return;st.current?yt.loadVideoById(st.current.id):yt.stopVideo?.();},[st.current?.id,yt]);
 const loaded=useRef(false),stR=useRef(st),recOn=useRef(false);stR.current=st;
 const saveState=()=>room&&loaded.current&&fetch(API+'/api/state',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({roomId:room.roomId,token:room.token,state:stR.current})}).catch(()=>{});
 useEffect(()=>{saveState()},[st,room]);
 useEffect(()=>{const i=setInterval(saveState,5*60e3);return()=>clearInterval(i)},[room]); // keep-alive: extends room expiry while the host page is open
 const announceRec=(on:boolean)=>{recOn.current=on;so.current?.send({type:'broadcast',event:'rec',payload:{on}})};
 const add=(s:Song)=>setSt(x=>x.current?{...x,queue:[...x.queue,s]}:{current:s,queue:x.queue});
 const move=(i:number,d:number)=>setSt(x=>{const q=[...x.queue],j=i+d;if(j<0||j>=q.length)return x;[q[i],q[j]]=[q[j],q[i]];return{...x,queue:q}});
 // --- search

 const search=async()=>{if(!term.trim())return;setBusy(true);setErr('');try{const r=await fetch(API+'/api/search?'+new URLSearchParams({q:term})),j=await r.json();if(!r.ok)throw new Error(j.error);setRes(j)}catch(e:any){setErr(e.message)}setBusy(false)};
 // --- room + signaling
 const dropPc=(id:string)=>{pcs.current.get(id)?.close();pcs.current.delete(id);mixer().remove(id)};
 useEffect(()=>{let ch:RealtimeChannel|undefined;(async()=>{
  ice.current=await fetch(API+'/api/ice').then(r=>r.json()).catch(()=>[]);
  let r=JSON.parse(localStorage.getItem('ks-room')||'null');
  let a:any=r&&await fetch(API+`/api/state?roomId=${r.roomId}&token=${r.token}`).then(x=>x.ok?x.json():null).catch(()=>null);
  if(!a){r=await fetch(API+'/api/rooms',{method:'POST'}).then(x=>x.json()).catch(()=>null);if(!r?.channel){setErr('Could not create a room — check server env vars');return}
   localStorage.setItem('ks-room',JSON.stringify(r));a={state:{current:null,queue:[]},channel:r.channel}}
  r={...r,channel:a.channel};setRoom(r);setSt(a.state);loaded.current=true;
  const send=(to:string,data:any)=>ch!.send({type:'broadcast',event:'signal',payload:{from:'host',to,data}});const pend=new Map<string,any[]>();
  ch=sb.channel('room:'+r.channel,{config:{presence:{key:'host'}}});so.current=ch;
  ch.on('presence',{event:'join'},({key,newPresences}:any)=>{if(key==='host')return;const name=newPresences[0]?.name||'Guest';if(recOn.current)setTimeout(()=>announceRec(true),800);
    setDevs(d=>d.some(x=>x.id===key)?d.map(x=>x.id===key?{...x,online:true}:x):[...d,{id:key,name,online:true,fx:presetFx()}])})
  .on('presence',{event:'leave'},({key}:any)=>{if(key==='host')return;dropPc(key);setDevs(d=>d.filter(x=>x.id!==key));fetch(API+'/api/leave',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({roomId:r.roomId,token:r.token,deviceId:key})}).catch(()=>{})})
  .on('broadcast',{event:'signal'},async({payload}:any)=>{const {from,to,data}=payload;if(to!=='host')return;let pc=pcs.current.get(from);
    if(data.sdp){pc?.close();pc=new RTCPeerConnection({iceServers:ice.current,...RTC_OPTS});pcs.current.set(from,pc);const p=pc;
     p.onicecandidate=e=>e.candidate&&send(from,{ice:e.candidate});
     p.ondatachannel=e=>{e.channel.binaryType='arraybuffer';mixer().resume();const d=devsR.current.find(x=>x.id===from);mixer().addDataChannel(from,e.channel,d?.fx??presetFx())};
     p.ontrack=e=>{tuneReceiverLatency(e.receiver);mixer().resume();const d=devsR.current.find(x=>x.id===from);mixer().add(from,new MediaStream([e.track]),d?.fx??presetFx(),true)};
     p.onconnectionstatechange=()=>{if(p.connectionState==='failed')setErr('A phone’s connection failed; it will retry when it reconnects.')};
     await p.setRemoteDescription(data.sdp);for(const c of pend.get(from)||[])p.addIceCandidate(c).catch(()=>{});pend.delete(from);
     await setLowLatencyLocalDesc(p,await p.createAnswer());send(from,{sdp:p.localDescription})}
    else if(data.ice){pc?pc.addIceCandidate(data.ice).catch(()=>{}):pend.set(from,[...(pend.get(from)||[]),data.ice])}})
  .subscribe(st=>{if(st==='SUBSCRIBED')ch!.track({role:'host'});if(st==='CHANNEL_ERROR'||st==='TIMED_OUT')setErr('Realtime connection lost — retrying…')});
 })();return()=>{ch&&sb.removeChannel(ch)}},[]);
 const joinUrl=room?`${location.origin}/phone?code=${room.code}`:'';
 useEffect(()=>{if(showQr&&joinUrl)QRCode.toDataURL(joinUrl,{width:240}).then(setQr)},[showQr,joinUrl]);
 // --- local mic
 const refreshMics=async()=>setMic((await navigator.mediaDevices.enumerateDevices()).filter(d=>d.kind==='audioinput'));
 const startLocal=async(id=micId)=>{try{mixer().resume();const ms=await navigator.mediaDevices.getUserMedia({audio:{deviceId:id?{exact:id}:undefined,echoCancellation:opt.ec,noiseSuppression:opt.ns,autoGainControl:opt.agc}});
  const fx=devsR.current.find(x=>x.id==='local')?.fx??presetFx();mixer().add('local',ms,fx,false);setDevs(d=>d.some(x=>x.id==='local')?d:[{id:'local',name:'Computer Mic',online:true,fx:presetFx(),local:true},...d]);refreshMics()}
  catch(e:any){setErr(e.name==='NotAllowedError'?'Microphone permission denied.':e.name==='NotFoundError'?'No microphone detected.':e.message)}};
 const stopLocal=()=>{mixer().remove('local');setDevs(d=>d.filter(x=>x.id!=='local'))};
 useEffect(()=>{const f=()=>mx.current?.resume();addEventListener('click',f);return()=>removeEventListener('click',f)},[]);
 useEffect(()=>{mx.current?.setMaster(mm.v,mm.mute);mx.current?.setMonitoring(mm.mon)},[mm]);
 const kick=(id:string)=>{so.current?.send({type:'broadcast',event:'kick',payload:{to:id}});dropPc(id);setDevs(d=>d.filter(x=>x.id!==id));if(room)fetch(API+'/api/leave',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({roomId:room.roomId,token:room.token,deviceId:id})}).catch(()=>{})};
 const rename=(id:string,name:string)=>setDevs(d=>d.map(x=>x.id===id?{...x,name}:x));
 const online=devs.filter(d=>d.online&&!d.local).length;
 return <div className="max-w-7xl mx-auto p-3 sm:p-4 pb-28 lg:pb-4 space-y-3 sm:space-y-4">
  <header className="flex flex-wrap items-center justify-between gap-2 pt-[env(safe-area-inset-top)]"><h1 className="text-2xl font-bold text-fuchsia-400">🎤 Karaoke Studio</h1>
   <div className="text-sm text-zinc-400 flex flex-wrap gap-2 sm:gap-3 items-center">Room <b className="text-white">{room?.code}</b><span>{online} phone{online!==1&&'s'}</span>
    <button onClick={()=>sb.auth.signOut().then(()=>location.reload())} className="px-2 py-1.5 rounded bg-zinc-800 text-xs" title={user.email||""}>Sign out</button><button onClick={()=>setShowQr(!showQr)} className="px-3 py-1.5 rounded bg-fuchsia-600 text-white flex gap-1 items-center"><Smartphone size={16}/>Connect phone</button></div></header>
  {err&&<div className="bg-red-950 border border-red-800 p-2 rounded text-sm flex justify-between">{err}<button onClick={()=>setErr('')}><X size={16}/></button></div>}
  {showQr&&<div className="bg-zinc-900 p-4 rounded flex gap-4 items-center flex-wrap">{qr&&<img src={qr} className="rounded bg-white" width={160}/>}
   <div className="text-sm space-y-1"><div>Scan with each phone, or open <code className="text-fuchsia-300">{joinUrl}</code></div><div>Code: <b className="text-xl">{room?.code}</b> (expires in 12h)</div>
   <div className="text-zinc-400">Phones need HTTPS for mic access. Use headphones to avoid feedback when monitoring.</div></div></div>}
  <div className="grid lg:grid-cols-3 gap-3 sm:gap-4 items-start">
   <div className="sticky top-0 z-30 -mx-3 px-3 sm:-mx-4 sm:px-4 lg:mx-0 lg:px-0 lg:static lg:col-span-2 space-y-2 bg-[#0b0b10] pt-[max(env(safe-area-inset-top),0.25rem)] pb-1 lg:p-0">
    <div className="aspect-video w-full max-h-[32vh] lg:max-h-none mx-auto bg-black rounded overflow-hidden"><div id="yt"/></div>
    <div className="text-sm text-zinc-300 flex justify-between gap-2 items-center"><span className="truncate">Now playing: <b className="text-white">{st.current?.title??'—'}</b></span><button onClick={next} className="flex gap-1 items-center px-3 py-1.5 rounded bg-zinc-800 shrink-0"><SkipForward size={16}/>Skip</button></div></div>
   <section className={'bg-zinc-900 rounded p-3 space-y-2 lg:col-span-2 '+show('search')}>
     <form className="flex gap-2" onSubmit={e=>{e.preventDefault();search()}}><input className="flex-1 p-2 rounded bg-zinc-800" placeholder="Song title or artist" value={term} onChange={e=>setTerm(e.target.value)}/>
      <button className="px-3 rounded bg-zinc-700 flex items-center gap-1"><Search size={16}/>{busy?'…':'Search'}</button></form>
     <div className="grid sm:grid-cols-2 gap-2 lg:max-h-72 lg:overflow-auto">{res.map(s=><div key={s.id} className="flex gap-2 bg-zinc-800 rounded p-1.5 items-center">
      <img src={s.thumb} className="w-20 rounded"/><div className="flex-1 min-w-0 text-xs"><div className="truncate" title={s.title} dangerouslySetInnerHTML={{__html:s.title}}/><div className="text-zinc-500">{s.channel}</div></div>
      <button onClick={()=>add(s)} title="Add to queue" className="p-1.5 rounded bg-fuchsia-600"><Plus size={16}/></button></div>)}
      {!busy&&res.length===0&&<p className="text-xs text-zinc-500">Search results appear here.</p>}</div></section>
   <section className={'bg-zinc-900 rounded p-3 space-y-2 lg:col-start-3 lg:row-start-1 lg:row-span-2 '+show('queue')}><h2 className="font-semibold">Queue ({st.queue.length})</h2>
    {st.queue.length===0&&<p className="text-sm text-zinc-500">Queue is empty — add a song.</p>}
    {st.queue.map((s,i)=><div key={s.id+i} className="flex gap-2 items-center text-xs bg-zinc-800 rounded p-1.5"><img src={s.thumb} className="w-14 rounded"/>
     <span className="flex-1 truncate" dangerouslySetInnerHTML={{__html:s.title}}/>
     <button className="p-2 rounded bg-zinc-700" onClick={()=>move(i,-1)}><ArrowUp size={16}/></button><button className="p-2 rounded bg-zinc-700" onClick={()=>move(i,1)}><ArrowDown size={16}/></button>
     <button className="p-2 rounded bg-zinc-700" onClick={()=>setSt(x=>({...x,queue:x.queue.filter((_,k)=>k!==i)}))}><Trash2 size={16}/></button></div>)}</section>
  <section className={'bg-zinc-900 rounded p-3 space-y-3 lg:col-span-3 '+show('mixer')}><div className="flex flex-wrap gap-3 items-center justify-between">
   <h2 className="font-semibold flex gap-2 items-center"><Headphones size={18}/>Microphone mixer</h2>
   <div className="flex flex-wrap gap-3 items-end text-xs">
    <select className="bg-zinc-800 p-1.5 rounded" value={micId} onFocus={refreshMics} onChange={e=>{setMicId(e.target.value);if(devs.some(d=>d.local))startLocal(e.target.value)}}><option value="">Default mic</option>{mic.map(m=><option key={m.deviceId} value={m.deviceId}>{m.label||'Microphone'}</option>)}</select>
    <select className="bg-zinc-800 p-1.5 rounded" value={preset} onChange={e=>applyPreset(e.target.value)} title="Voice preset for all microphones">{Object.keys(PRESETS).map(p=><option key={p}>{p}</option>)}</select>
    {(['ec','ns','agc'] as const).map(k=><label key={k}><input type="checkbox" checked={opt[k]} onChange={e=>setOpt({...opt,[k]:e.target.checked})}/> {{ec:'Echo cancel',ns:'Noise supp.',agc:'Auto gain'}[k]}</label>)}
    {devs.some(d=>d.local)?<button onClick={stopLocal} className="px-2 py-1.5 rounded bg-zinc-700">Stop local mic</button>:<button onClick={()=>startLocal()} className="px-2 py-1.5 rounded bg-fuchsia-600">Start local mic</button>}</div></div>
   <div className="flex flex-wrap gap-4 items-center bg-zinc-800 rounded p-2 text-xs"><div className="w-48"><S l="Master volume" v={mm.v} max={1.5} on={v=>setMm({...mm,v})}/></div>
    <button onClick={()=>setMm({...mm,mute:!mm.mute})} className={'px-2 py-1 rounded '+(mm.mute?'bg-red-700':'bg-zinc-700')}>{mm.mute?'Master muted':'Master mute'}</button>
    <label><input type="checkbox" checked={mm.mon} onChange={e=>setMm({...mm,mon:e.target.checked})}/> Voice monitoring</label>
    <span className="text-amber-400">Use headphones — speakers + mic will feed back. Wireless mics add latency.</span></div>
   {devs.length===0&&<p className="text-sm text-zinc-500">No microphones yet. Start the local mic or connect a phone.</p>}
   <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-3">{devs.map(d=><div key={d.id} className={'bg-zinc-800 rounded p-3 space-y-2 '+(d.online?'':'opacity-50')}>
    <div className="flex gap-2 items-center"><span className={'w-2 h-2 rounded-full '+(d.online?'bg-emerald-500':'bg-zinc-500')}/><input className="flex-1 bg-transparent font-medium" value={d.name} onChange={e=>rename(d.id,e.target.value)}/>
     <span className="text-xs text-zinc-400">{d.online?'connected':'offline'}</span>{!d.local&&<button onClick={()=>kick(d.id)} title="Disconnect"><X size={16}/></button>}</div>
    <Meter get={()=>mixer().level(d.id)}/>
    <S l="Input volume" v={d.fx.vol} max={2} on={v=>setFx(d.id,{vol:v})}/><S l="Monitor volume" v={d.fx.mon} max={1.5} on={v=>setFx(d.id,{mon:v})}/>
    <div className="flex gap-2"><button onClick={()=>setFx(d.id,{mute:!d.fx.mute})} className={'flex-1 py-2.5 rounded flex justify-center gap-1 text-sm '+(d.fx.mute?'bg-red-700':'bg-zinc-700')}>{d.fx.mute?<MicOff size={16}/>:<Mic size={16}/>}{d.fx.mute?'Muted':'Mute'}</button>
     <button onClick={()=>setOpen(open===d.id?null:d.id)}><ChevronDown size={18}/></button></div>
    {open===d.id&&<div className="grid grid-cols-2 gap-2 pt-1 border-t border-zinc-700">
     <label className="col-span-2 text-xs"><input type="checkbox" checked={d.fx.echoOn} onChange={e=>setFx(d.id,{echoOn:e.target.checked})}/> Echo</label>
     <S l={`Delay ${d.fx.delay}ms`} v={d.fx.delay} min={30} max={1200} step={10} on={v=>setFx(d.id,{delay:v})}/><S l="Feedback" v={d.fx.fb} max={MAX_FB} on={v=>setFx(d.id,{fb:v})}/><S l="Echo wet" v={d.fx.echoWet} on={v=>setFx(d.id,{echoWet:v})}/><div/>
     <label className="col-span-2 text-xs"><input type="checkbox" checked={d.fx.revOn} onChange={e=>setFx(d.id,{revOn:e.target.checked})}/> Reverb</label>
     <S l="Reverb wet" v={d.fx.revWet} on={v=>setFx(d.id,{revWet:v})}/><S l={`Decay ${d.fx.revDecay}s`} v={d.fx.revDecay} min={.3} max={5} step={.1} on={v=>setFx(d.id,{revDecay:v})}/>
     <S l="Bass" v={d.fx.bass} min={-12} max={12} step={1} on={v=>setFx(d.id,{bass:v})}/><S l="Mid" v={d.fx.mid} min={-12} max={12} step={1} on={v=>setFx(d.id,{mid:v})}/><S l="Treble" v={d.fx.treble} min={-12} max={12} step={1} on={v=>setFx(d.id,{treble:v})}/></div>}</div>)}</div></section>
  <div className={'lg:col-span-3 '+show('rec')}><Recordings mixer={mixer} uid={user.id} onRec={announceRec} onErr={setErr}/></div></div>
  <nav className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-zinc-900/95 border-t border-zinc-800 grid grid-cols-4 pb-[env(safe-area-inset-bottom)]">
   {([['queue','Queue',ListMusic],['search','Songs',Search],['mixer','Mixer',SlidersHorizontal],['rec','Record',Circle]] as const).map(([k,l,I])=><button key={k} onClick={()=>setTab(k)} className={'py-2 flex flex-col items-center gap-0.5 text-xs '+(tab===k?'text-fuchsia-400':'text-zinc-400')}><I size={20}/>{l}</button>)}</nav></div>}
