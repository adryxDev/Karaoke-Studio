import {Mp3Encoder} from '@breezystack/lamejs';
const to16=(f:Float32Array)=>{const o=new Int16Array(f.length);for(let i=0;i<f.length;i++){const v=Math.max(-1,Math.min(1,f[i]));o[i]=v<0?v*0x8000:v*0x7fff}return o};
export async function toMp3(blob:Blob):Promise<Blob>{
 const ac=new AudioContext();const buf=await ac.decodeAudioData(await blob.arrayBuffer());ac.close();
 const ch=Math.min(2,buf.numberOfChannels),enc=new Mp3Encoder(ch,buf.sampleRate,128);
 const L=to16(buf.getChannelData(0)),R=ch>1?to16(buf.getChannelData(1)):undefined,out:BlobPart[]=[];
 for(let i=0;i<L.length;i+=1152){const a=enc.encodeBuffer(L.subarray(i,i+1152),R?R.subarray(i,i+1152):undefined);if(a.length)out.push(new Uint8Array(a))}
 const e=enc.flush();if(e.length)out.push(new Uint8Array(e));return new Blob(out,{type:'audio/mpeg'})}
