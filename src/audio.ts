export type FX={vol:number;mon:number;mute:boolean;echoOn:boolean;delay:number;fb:number;echoWet:number;revOn:boolean;revWet:number;revDecay:number;bass:number;mid:number;treble:number};
export const DEF:FX={vol:1,mon:1,mute:false,echoOn:false,delay:350,fb:.35,echoWet:.4,revOn:false,revWet:.3,revDecay:2,bass:0,mid:0,treble:0};
export const PRESETS:Record<string,Partial<FX>>={
'Clean Voice':{echoOn:false,revOn:false,bass:0,mid:0,treble:0},
'Light Echo':{echoOn:true,revOn:false,delay:250,fb:.15,echoWet:.25},
'Karaoke Echo':{echoOn:true,revOn:true,delay:380,fb:.4,echoWet:.4,revWet:.2,revDecay:1.5},
'Deep Echo':{echoOn:true,delay:650,fb:.6,echoWet:.5},
'Slapback Echo':{echoOn:true,delay:110,fb:.05,echoWet:.45},
'Concert Reverb':{echoOn:false,revOn:true,revWet:.5,revDecay:3.5},
'Studio Voice':{echoOn:true,revOn:true,delay:200,fb:.2,echoWet:.2,revWet:.25,revDecay:1.8,bass:2,treble:2},
'Warm Voice':{echoOn:false,revOn:true,revWet:.2,revDecay:1.5,bass:4,mid:1,treble:-2}};
export const MAX_FB=.85; // hard clamp keeps the delay loop stable
const irCache=new Map<string,AudioBuffer>();
function impulse(ctx:AudioContext,sec:number){const k=sec.toFixed(1);let b=irCache.get(k);if(b)return b;
 const n=Math.floor(ctx.sampleRate*sec);b=ctx.createBuffer(2,n,ctx.sampleRate);
 for(let c=0;c<2;c++){const d=b.getChannelData(c);for(let i=0;i<n;i++)d[i]=(Math.random()*2-1)*Math.pow(1-i/n,3)}irCache.set(k,b);return b}
const PLAYER_WORKLET=`
class PcmIn extends AudioWorkletProcessor{
 constructor(){super();this.b=new Float32Array(8192);this.w=0;this.r=0;this.inRate=sampleRate;this.on=false;
  this.port.onmessage=e=>{
   if(e.data&&e.data.rate){this.inRate=e.data.rate;return}
   const s=new Int16Array(e.data),len=this.b.length;
   for(let i=0;i<s.length;i++){this.b[this.w]=s[i]/32768;this.w=(this.w+1)%len}
   const avail=(this.w-this.r+len)%len,max=Math.round(this.inRate*.025),tgt=Math.round(this.inRate*.01);
   if(avail>max)this.r=(this.w-tgt+len)%len;
  }}
 process(_,outputs){
  const chs=outputs[0],out=chs[0],len=this.b.length,tgt=Math.round(this.inRate*.01);
  let avail=(this.w-this.r+len)%len;
  if(!this.on){if(avail<tgt)return true;this.on=true}
  const adj=Math.max(-.004,Math.min(.004,(avail-tgt)/(this.inRate*.5))),step=(this.inRate/sampleRate)*(1+adj);
  for(let i=0;i<out.length;i++){
   avail=(this.w-this.r+len)%len;
   if(avail<2){this.on=false;for(;i<out.length;i++)out[i]=0;break}
   const idx=Math.floor(this.r),f=this.r-idx,a=this.b[idx%len],b=this.b[(idx+1)%len];
   out[i]=a+(b-a)*f;this.r=(this.r+step)%len;
  }
  for(let c=1;c<chs.length;c++)chs[c].set(out);
  return true;
 }
}
registerProcessor('pcm-in',PcmIn);`;

class Channel{
 src:AudioNode;inG;lo;mid;hi;dry;dl;fbG;eWet;conv;rWet;out;echoOut;an;buf:Float32Array<ArrayBuffer>;decay=0;cleanup:()=>void;
 constructor(public ctx:AudioContext,dryDest:AudioNode,echoDest:AudioNode,src:AudioNode,cleanup:()=>void){
  this.src=src;this.cleanup=cleanup;const c=ctx;this.inG=c.createGain();
  this.lo=c.createBiquadFilter();this.lo.type='lowshelf';this.lo.frequency.value=200;
  this.mid=c.createBiquadFilter();this.mid.type='peaking';this.mid.frequency.value=1500;this.mid.Q.value=.8;
  this.hi=c.createBiquadFilter();this.hi.type='highshelf';this.hi.frequency.value=4000;
  this.dry=c.createGain();this.dl=c.createDelay(2);this.fbG=c.createGain();this.eWet=c.createGain();this.eWet.gain.value=0;this.fbG.gain.value=0;
  this.conv=c.createConvolver();this.rWet=c.createGain();this.rWet.gain.value=0;this.out=c.createGain();this.echoOut=c.createGain();this.an=c.createAnalyser();this.an.fftSize=512;this.buf=new Float32Array(new ArrayBuffer(2048));
  this.src.connect(this.inG).connect(this.lo).connect(this.mid).connect(this.hi);
  this.hi.connect(this.dry).connect(this.out);
  this.hi.connect(this.conv);this.conv.connect(this.rWet).connect(this.out);
  this.hi.connect(this.dl);this.dl.connect(this.fbG).connect(this.dl);this.dl.connect(this.eWet).connect(this.echoOut);
  this.out.connect(this.an);this.out.connect(dryDest);
  this.echoOut.connect(this.an);this.echoOut.connect(echoDest)}
 apply(f:FX){const t=this.ctx.currentTime,s=(p:AudioParam,v:number)=>p.setTargetAtTime(v,t,.02);
  s(this.inG.gain,f.vol);s(this.out.gain,f.mute?0:f.mon);s(this.echoOut.gain,f.mute?0:1);s(this.lo.gain,f.bass);s(this.mid.gain,f.mid);s(this.hi.gain,f.treble);
  s(this.dl.delayTime,f.delay/1000);s(this.fbG.gain,f.echoOn?Math.min(f.fb,MAX_FB):0);s(this.eWet.gain,f.echoOn?f.echoWet:0);s(this.rWet.gain,f.revOn?f.revWet:0);
  if(f.revOn&&this.decay!==f.revDecay){this.decay=f.revDecay;this.conv.buffer=impulse(this.ctx,f.revDecay)}}
 level(){this.an.getFloatTimeDomainData(this.buf);let s=0;for(const x of this.buf)s+=x*x;return Math.min(1,Math.sqrt(s/this.buf.length)*4)}
 destroy(){try{this.src.disconnect();this.out.disconnect();this.echoOut.disconnect();this.dl.disconnect();this.fbG.disconnect();this.conv.disconnect();this.an.disconnect()}catch{}
  this.cleanup()}}
export class Mixer{
 ctx=new AudioContext({latencyHint:0.01});master=this.ctx.createGain();echoMaster=this.ctx.createGain();monitor=this.ctx.createGain();ch=new Map<string,Channel>();mAn=this.ctx.createAnalyser();bus=this.ctx.createGain();echoBus=this.ctx.createGain();micRec=this.ctx.createGain();echoRec=this.ctx.createGain();rec=this.ctx.createMediaStreamDestination();
 private wl?:Promise<void>;private tabSrc:MediaStreamAudioSourceNode|null=null;private tabMs:MediaStream|null=null;private monOn=true;private mMute=false;
 constructor(){this.bus.connect(this.master);this.bus.connect(this.micRec).connect(this.rec);this.master.connect(this.monitor).connect(this.ctx.destination);this.master.connect(this.mAn);
  this.echoBus.connect(this.echoMaster).connect(this.ctx.destination);this.echoBus.connect(this.echoRec).connect(this.rec);this.echoMaster.connect(this.mAn);
  this.ensureWl().catch(()=>{})}
 private syncRec(){const tabHasEcho=!!this.tabSrc&&!this.mMute,tabHasMic=tabHasEcho&&this.monOn,t=this.ctx.currentTime;
  this.micRec.gain.setTargetAtTime(tabHasMic?0:1,t,.02);this.echoRec.gain.setTargetAtTime(tabHasEcho?0:1,t,.02)}
 setTabAudio(ms:MediaStream|null,onEnd?:()=>void){try{this.tabSrc?.disconnect()}catch{}this.tabSrc=null;this.tabMs?.getTracks().forEach(t=>{t.onended=null;t.stop()});this.tabMs=null;
  if(ms&&ms.getAudioTracks().length){this.tabMs=ms;const a=ms.getAudioTracks()[0];
   const end=()=>{this.setTabAudio(null);onEnd?.()};
   ms.getTracks().forEach(t=>{t.onended=end});
   this.tabSrc=this.ctx.createMediaStreamSource(new MediaStream([a]));this.tabSrc.connect(this.rec)}
  this.syncRec()}
 resume(){if(this.ctx.state!=='running')return this.ctx.resume()}
 private ensureWl(){if(!this.wl){const u=URL.createObjectURL(new Blob([PLAYER_WORKLET],{type:'application/javascript'}));this.wl=this.ctx.audioWorklet.addModule(u).finally(()=>URL.revokeObjectURL(u))}return this.wl}
 add(id:string,s:MediaStream,fx:FX,remote:boolean){this.remove(id);
  let el:HTMLAudioElement|null=null;
  if(remote){el=new Audio();el.srcObject=s;el.muted=true;el.play().catch(()=>{})}
  const c=new Channel(this.ctx,this.bus,this.echoBus,this.ctx.createMediaStreamSource(s),()=>{if(el)el.srcObject=null;s.getTracks().forEach(t=>t.stop())});
  c.apply(fx);this.ch.set(id,c)}
 async addDataChannel(id:string,dc:RTCDataChannel,fx:FX){
  let rate=0;
  dc.onmessage=e=>{if(typeof e.data==='string'){try{const j=JSON.parse(e.data);if(j.rate)rate=j.rate}catch{}}};
  await this.ensureWl();this.remove(id);
  const node=new AudioWorkletNode(this.ctx,'pcm-in',{numberOfInputs:0,numberOfOutputs:1,outputChannelCount:[1]});
  if(rate)node.port.postMessage({rate});
  dc.onmessage=e=>{if(typeof e.data==='string'){try{const j=JSON.parse(e.data);if(j.rate)node.port.postMessage({rate:j.rate})}catch{}}
   else if(e.data instanceof ArrayBuffer){node.port.postMessage(e.data,[e.data])}};
  const c=new Channel(this.ctx,this.bus,this.echoBus,node,()=>{dc.onmessage=null;try{dc.close()}catch{}});
  c.apply(fx);this.ch.set(id,c)}
 remove(id:string){this.ch.get(id)?.destroy();this.ch.delete(id)}
 setFx(id:string,f:FX){try{this.ch.get(id)?.apply(f)}catch(e){console.warn('effect failed, bypassing',e)}}
 level(id:string){return this.ch.get(id)?.level()??0}
 setMaster(v:number,mute:boolean){this.mMute=mute;const t=this.ctx.currentTime,g=mute?0:v;this.master.gain.setTargetAtTime(g,t,.02);this.echoMaster.gain.setTargetAtTime(g,t,.02);this.syncRec()}
 setMonitoring(on:boolean){this.monOn=on;this.monitor.gain.setTargetAtTime(on?1:0,this.ctx.currentTime,.02);this.syncRec()}
 async setOutput(id:string){const c=this.ctx as any;if(!c.setSinkId)throw new Error('Output selection unsupported in this browser');await c.setSinkId(id)}}
