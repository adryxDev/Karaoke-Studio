import {useEffect,useRef,useState} from 'react';import {sb,RTC_OPTS} from './rt';import type {RealtimeChannel} from '@supabase/supabase-js';import {useWakeLock} from './wake';import QRCode from 'qrcode';import {QrCode,Share2,Mic,MicOff,LogOut} from 'lucide-react';
const CAPTURE_WORKLET=`
class PcmOut extends AudioWorkletProcessor{
 constructor(){super();this.b=new Int16Array(384);this.n=0}
 process(inputs){
  const ch=inputs[0]&&inputs[0][0];if(!ch)return true;
  for(let i=0;i<ch.length;i++){
   const s=Math.max(-1,Math.min(1,ch[i]));
   this.b[this.n++]=s<0?s*32768:s*32767;
   if(this.n===this.b.length){const out=this.b;this.b=new Int16Array(384);this.n=0;this.port.postMessage(out.buffer,[out.buffer])}
  }
  return true;
 }
}
registerProcessor('pcm-out',PcmOut);`;
export default function Phone(){
 useWakeLock(true);
 const q=new URLSearchParams(location.search);const [code,setCode]=useState(q.get('code')||'');const [name,setName]=useState(localStorage.getItem('ks-name')||'');
 const [st,setSt]=useState<'idle'|'connecting'|'live'|'error'>('idle');const [msg,setMsg]=useState('');const [muted,setMuted]=useState(false);const [raw,setRaw]=useState(true);const [mics,setMics]=useState<MediaDeviceInfo[]>([]);const [micId,setMicId]=useState('');const [lvl,setLvl]=useState(0);const [rec,setRec]=useState(false);const [showQr,setShowQr]=useState(false);const [qr,setQr]=useState('');const [copied,setCopied]=useState(false);
 const joinUrl=`${location.origin}/phone?code=${code}`;
 useEffect(()=>{if(showQr&&code)QRCode.toDataURL(joinUrl,{width:320,margin:2}).then(setQr)},[showQr,joinUrl]);
 const share=async()=>{try{if(navigator.share)await navigator.share({title:'Join my karaoke room',url:joinUrl});else{await navigator.clipboard.writeText(joinUrl);setCopied(true);setTimeout(()=>setCopied(false),2000)}}catch{}};
 const R=useRef<{ch?:RealtimeChannel;pc?:RTCPeerConnection;dc?:RTCDataChannel;ms?:MediaStream;ac?:AudioContext;src?:MediaStreamAudioSourceNode;node?:AudioWorkletNode;an?:AnalyserNode;id?:string;code?:string;ice?:RTCIceServer[];tm?:number}>({});
 const refreshMics=async()=>{try{setMics((await navigator.mediaDevices.enumerateDevices()).filter(d=>d.kind==='audioinput'))}catch{}};
 const audioConstraints=(r:boolean,id=micId):MediaTrackConstraints=>({deviceId:id?{exact:id}:undefined,echoCancellation:!r,noiseSuppression:!r,autoGainControl:false,channelCount:1,sampleRate:48000,latency:{ideal:0}} as MediaTrackConstraints);
 const applyMic=async(nextRaw:boolean,nextId:string)=>{setRaw(nextRaw);setMicId(nextId);const r=R.current;if(!r.ms)return;
  try{const ms=await navigator.mediaDevices.getUserMedia({audio:audioConstraints(nextRaw,nextId)});
   const track=ms.getAudioTracks()[0];track.enabled=!muted;
   r.src?.disconnect();r.ms.getTracks().forEach(t=>t.stop());r.ms=ms;
   if(r.ac){r.src=r.ac.createMediaStreamSource(ms);if(r.node)r.src.connect(r.node);if(r.an)r.src.connect(r.an)}
   refreshMics()}catch(e:any){setMsg(e.message||'Could not switch microphone')}};
 const negotiate=async()=>{const r=R.current;r.dc?.close();r.pc?.close();const pc=new RTCPeerConnection({iceServers:r.ice,...RTC_OPTS});r.pc=pc;
  const send=(data:any)=>r.ch!.send({type:'broadcast',event:'signal',payload:{from:r.id,to:'host',data}});
  const dc=pc.createDataChannel('mic',{ordered:false,maxRetransmits:0});dc.binaryType='arraybuffer';r.dc=dc;
  dc.onopen=()=>{dc.send(JSON.stringify({rate:r.ac?.sampleRate||48000}))};
  pc.onicecandidate=e=>e.candidate&&send({ice:e.candidate});
  pc.onconnectionstatechange=()=>{if(pc.connectionState==='connected'){setSt('live');setMsg('')}if(pc.connectionState==='failed'){setMsg('Connection lost — retrying…');negotiate()}};
  await pc.setLocalDescription(await pc.createOffer());send({sdp:pc.localDescription})};
 const join=async()=>{setSt('connecting');setMsg('');localStorage.setItem('ks-name',name);const r=R.current;
  try{const [ice,ms,res]=await Promise.all([
    fetch('/api/ice').then(x=>x.json()),
    navigator.mediaDevices.getUserMedia({audio:audioConstraints(raw)}),
    fetch('/api/join',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({code,name,deviceId:sessionStorage.getItem('ks-dev')})})
   ]);
   r.ice=ice;r.ms=ms;const a=await res.json();
   if(!res.ok){r.ms.getTracks().forEach(t=>t.stop());r.ms=undefined;setSt('error');setMsg(a.error||'Could not join');return}
   refreshMics();
   const ac=new AudioContext({latencyHint:0});ac.resume().catch(()=>{});
   const u=URL.createObjectURL(new Blob([CAPTURE_WORKLET],{type:'application/javascript'}));
   await ac.audioWorklet.addModule(u).finally(()=>URL.revokeObjectURL(u));
   const node=new AudioWorkletNode(ac,'pcm-out'),sil=ac.createGain();sil.gain.value=0;
   node.port.onmessage=e=>{const dc=R.current.dc;if(dc?.readyState==='open'&&dc.bufferedAmount<16384)dc.send(e.data)};
   const src=ac.createMediaStreamSource(r.ms),an=ac.createAnalyser(),b=new Float32Array(512);
   src.connect(node).connect(sil).connect(ac.destination);src.connect(an);
   r.ac=ac;r.src=src;r.node=node;r.an=an;
   r.tm=window.setInterval(()=>{an.getFloatTimeDomainData(b);let s=0;for(const x of b)s+=x*x;setLvl(Math.min(1,Math.sqrt(s/512)*4))},60);
   r.id=a.deviceId;r.code=code;sessionStorage.setItem('ks-dev',a.deviceId);
   const ch=sb.channel('room:'+a.channel,{config:{presence:{key:a.deviceId}}});r.ch=ch;
   ch.on('presence',{event:'join'},({key}:any)=>{if(key==='host')negotiate()}) // (re)offer whenever the host appears
    .on('broadcast',{event:'signal'},async({payload}:any)=>{if(payload.to!==a.deviceId)return;const pc=r.pc,d=payload.data;if(!pc)return;if(d.sdp)await pc.setRemoteDescription(d.sdp);if(d.ice)await pc.addIceCandidate(d.ice).catch(()=>{})})
    .on('broadcast',{event:'rec'},({payload}:any)=>setRec(!!payload.on))
    .on('broadcast',{event:'kick'},({payload}:any)=>{if(payload.to===a.deviceId){leave();setMsg('Removed by host')}})
    .subscribe(s=>{if(s==='SUBSCRIBED')ch.track({name:a.name});if(s==='CHANNEL_ERROR'||s==='TIMED_OUT')setMsg('Reconnecting…')});
  }catch(e:any){setSt('error');setMsg(e.name==='NotAllowedError'?'Microphone permission denied. Allow it in browser settings and retry.':e.name==='NotFoundError'?'No microphone found.':e.message)}};
 const leave=()=>{const r=R.current;const id=r.id,c=r.code;r.id=undefined;r.code=undefined;
  if(id&&c)fetch('/api/leave',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({code:c,deviceId:id}),keepalive:true}).catch(()=>{});
  if(r.ch)sb.removeChannel(r.ch);r.ch=undefined;clearInterval(r.tm);r.dc?.close();r.dc=undefined;r.pc?.close();r.pc=undefined;r.src?.disconnect();r.src=undefined;r.node?.disconnect();r.node=undefined;r.ms?.getTracks().forEach(t=>t.stop());r.ms=undefined;r.ac?.close().catch(()=>{});r.ac=undefined;r.an=undefined;sessionStorage.removeItem('ks-dev');setRec(false);setSt('idle')};
 const mute=()=>{const m=!muted;R.current.ms?.getAudioTracks().forEach(t=>t.enabled=!m);setMuted(m)};
 useEffect(()=>{const h=(e:BeforeUnloadEvent)=>{if(R.current.ch)e.preventDefault()};const ph=()=>{const r=R.current;if(r.id&&r.code)navigator.sendBeacon('/api/leave',new Blob([JSON.stringify({code:r.code,deviceId:r.id})],{type:'application/json'}))};addEventListener('beforeunload',h);addEventListener('pagehide',ph);navigator.mediaDevices?.addEventListener?.('devicechange',refreshMics);return()=>{removeEventListener('beforeunload',h);removeEventListener('pagehide',ph);navigator.mediaDevices?.removeEventListener?.('devicechange',refreshMics)}},[]);
 return <div className="min-h-[100dvh] px-5 pt-[max(1.25rem,env(safe-area-inset-top))] pb-[max(1.25rem,env(safe-area-inset-bottom))] flex flex-col gap-4 max-w-md mx-auto">
  <div className="flex items-center justify-between gap-2"><h1 className="text-xl font-bold text-fuchsia-400">Karaoke Studio · Mic</h1>
   {code&&<button onClick={()=>setShowQr(!showQr)} className="px-3 py-2 rounded bg-fuchsia-600 text-sm flex gap-1 items-center"><QrCode size={16}/>{showQr?'Hide QR':'Show QR'}</button>}</div>
  {showQr&&code&&<div className="bg-zinc-900 rounded p-4 flex flex-col items-center gap-3">
   {qr&&<img src={qr} alt="QR code to join this room" className="rounded bg-white w-56 h-56"/>}
   <div className="text-sm text-center">Friends can scan this to join room <b>{code}</b></div>
   <button onClick={share} className="px-3 py-2 rounded bg-zinc-700 text-sm flex gap-1 items-center"><Share2 size={16}/>{copied?'Link copied':'Share link'}</button></div>}
  {(st==='idle'||st==='error')?<>
   <input className="p-4 text-base rounded bg-zinc-800" placeholder="Room code" inputMode="numeric" value={code} onChange={e=>setCode(e.target.value)}/>
   <input className="p-4 text-base rounded bg-zinc-800" placeholder="Your name (optional)" value={name} onChange={e=>setName(e.target.value)}/>
   <label className="text-xs text-zinc-300 flex items-center gap-2"><input type="checkbox" checked={raw} onChange={e=>applyMic(e.target.checked,micId)}/>Raw main mic — lowest delay &amp; stops call-mic switching (use headphones)</label>
   <button onClick={join} disabled={!code} className="p-4 rounded bg-fuchsia-600 font-semibold disabled:opacity-40">Allow mic &amp; join</button>
   <p className="text-xs text-zinc-400">Use headphones if the host plays monitoring through speakers near you.</p></>:<>
   <div className="text-sm">Room <b>{code}</b> · {st==='live'?<span className="text-emerald-400">● Connected — mic active</span>:<span className="text-amber-400">Connecting… (is the host page open?)</span>}</div>
   <div className="h-4 bg-zinc-800 rounded-full overflow-hidden"><div className="h-full bg-emerald-500" style={{width:lvl*100+'%'}}/></div>
   <label className="text-xs text-zinc-300 flex items-center gap-2"><input type="checkbox" checked={raw} onChange={e=>applyMic(e.target.checked,micId)}/>Raw main mic (prevents top/call mic switching)</label>
   <button onClick={mute} className={'flex-1 min-h-[40dvh] rounded-3xl text-2xl font-bold flex flex-col items-center justify-center gap-3 '+(muted?'bg-red-700':'bg-emerald-700')}>
    {muted?<MicOff size={64}/>:<Mic size={64}/>}{muted?'MUTED — tap to unmute':'LIVE — tap to mute'}</button>
   <select aria-label="Microphone" className="p-3 text-sm rounded bg-zinc-800" value={micId} onFocus={refreshMics} onClick={refreshMics} onChange={e=>applyMic(raw,e.target.value)}><option value="">Default mic</option>{mics.map((m,i)=><option key={m.deviceId} value={m.deviceId}>{m.label||`Microphone ${i+1}`}</option>)}</select>
   <button onClick={leave} className="p-3 rounded bg-zinc-800 flex gap-2 justify-center"><LogOut size={18}/>Disconnect</button></>}
  {rec&&<div className="bg-red-900 p-2 rounded text-sm">● The host is recording this session, including your voice.</div>}
  {msg&&<p className="text-amber-400 text-sm">{msg}</p>}</div>}
