import {createClient} from '@supabase/supabase-js';
// Anon key is public by design; the tables are locked by RLS, so this client can only use Realtime channels.
export const sb=createClient(import.meta.env.VITE_SUPABASE_URL,import.meta.env.VITE_SUPABASE_ANON_KEY);

export const RTC_OPTS:RTCConfiguration={bundlePolicy:'max-bundle',rtcpMuxPolicy:'require',iceCandidatePoolSize:2};

export function tuneOpusSdp(sdp:string):string{
 const m=sdp.match(/a=rtpmap:(\d+) opus\/48000/i);
 if(!m)return sdp;
 const pt=m[1],drop=/^(minptime|maxptime|ptime|useinbandfec|stereo|sprop-stereo)=/;
 const add=['minptime=10','maxptime=10','useinbandfec=0','stereo=0','sprop-stereo=0'];
 const fmtpRe=new RegExp(`^(a=fmtp:${pt} )(.*)$`,'m');
 let out=fmtpRe.test(sdp)
  ?sdp.replace(fmtpRe,(_,p,params)=>p+[...params.trim().split(';').filter((x:string)=>x&&!drop.test(x)),...add].join(';'))
  :sdp.replace(new RegExp(`^(a=rtpmap:${pt} .*)$`,'m'),`$1\r\na=fmtp:${pt} ${add.join(';')}`);
 return /^a=ptime:\d+/m.test(out)?out.replace(/^a=ptime:\d+/m,'a=ptime:10'):out.replace(new RegExp(`^(a=fmtp:${pt} .*)$`,'m'),'$1\r\na=ptime:10');
}

export async function setLowLatencyLocalDesc(pc:RTCPeerConnection,desc:RTCSessionDescriptionInit){
 try{if(desc.sdp){await pc.setLocalDescription({type:desc.type,sdp:tuneOpusSdp(desc.sdp)});return}}catch{}
 await pc.setLocalDescription(desc);
}

export function tuneReceiverLatency(r:RTCRtpReceiver){
 const rx=r as any;
 try{if('playoutDelayHint'in rx)rx.playoutDelayHint=0;if('jitterBufferTarget'in rx)rx.jitterBufferTarget=0}catch{}
}
