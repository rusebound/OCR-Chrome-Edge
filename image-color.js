"use strict";
// Local color separation and impulse rejection. No learned guesses or external services.
globalThis.OCRColor=(()=>{
 const LIMIT=1000000;
 function median(a){a.sort((x,y)=>x-y);return a[a.length>>1];}
 function channels(rgba,w,h){
   const n=w*h,planes=[new Uint8Array(n),new Uint8Array(n),new Uint8Array(n)];
   for(let i=0;i<n;i++)for(let c=0;c<3;c++)planes[c][i]=Math.round(rgba[i*4+c]*rgba[i*4+3]/255+255*(1-rgba[i*4+3]/255));
   return planes;
 }
 function background(planes,w,h){
   const values=planes.map(()=>[]);
   const step=Math.max(1,Math.floor(Math.sqrt(w*h/20000)));
   for(let y=0;y<h;y+=step)for(let x=0;x<w;x+=step)if(x<Math.max(3,w*.08)||x>=w*.92||y<h*.12||y>=h*.88)
     for(let c=0;c<3;c++)values[c].push(planes[c][y*w+x]);
   const center=values.map(v=>median(v.slice()));
   const mad=values.map((v,c)=>median(v.map(x=>Math.abs(x-center[c]))));
   return {center,mad};
 }
 function separation(planes,bg,w,h){
   const n=w*h,dist=new Uint8Array(n);
   for(let i=0;i<n;i++){
     // Maximum channel difference also separates equal-luminance colors.
     dist[i]=Math.max(...planes.map((p,c)=>Math.abs(p[i]-bg.center[c])));
   }
   return dist;
 }
 function removeImpulses(src,w,h,noise){
   const out=src.slice(),cut=Math.max(18,noise*2.8),tmp=new Uint8Array(8);
   for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){
     const i=y*w+x;let k=0;
     for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++)if(dx||dy)tmp[k++]=src[i+dy*w+dx];
     tmp.sort();const mid=(tmp[3]+tmp[4])/2;
     // Isolated bright residuals are impulse noise; preserve supported thin strokes and dots.
     if(src[i]>mid+cut && tmp[6]<Math.max(cut,src[i]*.45))out[i]=Math.round(mid);
   }
   return out;
 }
 function mask(dist,w,h,noise){
   const clean=removeImpulses(dist,w,h,noise);
   const hist=OCRPreprocess.histogram(clean),n=clean.length;
   const base=OCRPreprocess.quantile(hist,n,.5),upper=OCRPreprocess.quantile(hist,n,.995);
   const floor=Math.max(7,base+Math.max(5,noise*2.5));
   const ceiling=Math.max(floor+12,upper);
   const out=new Uint8Array(n);
   for(let i=0;i<n;i++){
     const v=Math.max(0,(clean[i]-floor)/(ceiling-floor));
     out[i]=255-Math.round(255*Math.min(1,v));
   }
   return {gray:out,clean,base,upper,floor};
 }
 function analyze(rgba,w,h){
   const planes=channels(rgba,w,h),bg=background(planes,w,h);
   const noise=Math.max(...bg.mad),dist=separation(planes,bg,w,h);
   const m=mask(dist,w,h,noise);
   // A widely varying border implies local illumination; keep previous recovery path.
   const chroma=Math.max(...bg.center)-Math.min(...bg.center);
   let colored=0,impulses=0;
   for(let i=0;i<dist.length;i++){
     const d=dist[i];if(d>18){
       const delta=planes.map((p,c)=>p[i]-bg.center[c]);
       if(Math.max(...delta)-Math.min(...delta)>20)colored++;
     }
     if(d-m.clean[i]>35)impulses++;
   }
   const fraction=colored/dist.length,impulseFraction=impulses/dist.length;
   return {...m,bg,noise,chroma,fraction,impulseFraction,eligible:noise<=24 && (noise>=4||fraction>.002||chroma>25||impulseFraction>.0008)};
 }
 function encode(c){return new Promise(resolve=>c.toBlob(resolve,"image/png"));}
 async function* candidates(blob){
   let bitmap,base,rot,crop;
   try{
     bitmap=await createImageBitmap(blob);const w=bitmap.width,h=bitmap.height;if(w*h>LIMIT||w<8||h<8)return;
     base=document.createElement("canvas");base.width=w;base.height=h;
     const ctx=base.getContext("2d",{willReadFrequently:true});ctx.drawImage(bitmap,0,0);bitmap.close();bitmap=null;
     const image=ctx.getImageData(0,0,w,h),a=analyze(image.data,w,h);
     if(!a.eligible)return;
     for(let i=0;i<a.gray.length;i++){let j=i*4;image.data[j]=image.data[j+1]=image.data[j+2]=a.gray[i];image.data[j+3]=255;}
     ctx.putImageData(image,0,0);
     const angle=OCRRecovery.skew(a.gray,w,h);
     let src=base,sw=w,sh=h;
     if(angle){
       const t=-angle*Math.PI/180,nw=Math.ceil(w*Math.cos(t)+h*Math.abs(Math.sin(t))),nh=Math.ceil(h*Math.cos(t)+w*Math.abs(Math.sin(t)));
       if(nw*nh<=LIMIT*1.5){rot=document.createElement("canvas");rot.width=sw=nw;rot.height=sh=nh;const c=rot.getContext("2d",{willReadFrequently:true});c.fillStyle="white";c.fillRect(0,0,sw,sh);c.translate(sw/2,sh/2);c.rotate(t);c.drawImage(base,-w/2,-h/2);src=rot;}
     }
     const d=src.getContext("2d",{willReadFrequently:true}).getImageData(0,0,sw,sh).data,g=new Uint8Array(sw*sh);for(let i=0;i<g.length;i++)g[i]=d[i*4];
     const b=OCRRecovery.bounds(g,sw,sh);
     if(!b)return;
     const single=b.bands===1&&b.inkWidth/b.inkHeight>2.2;
     const pad=Math.max(8,Math.round(b.inkHeight*.2)),x=Math.max(0,b.left-pad),y=Math.max(0,b.top-pad),cw=Math.min(sw,b.right+pad+1)-x,ch=Math.min(sh,b.bottom+pad+1)-y;
     const scale=Math.max(1,Math.min(3,single?42/b.inkHeight:1.5,Math.sqrt(LIMIT/(cw*ch))));
     crop=document.createElement("canvas");crop.width=Math.ceil(cw*scale)+24;crop.height=Math.ceil(ch*scale)+24;
     const c=crop.getContext("2d");c.fillStyle="white";c.fillRect(0,0,crop.width,crop.height);c.imageSmoothingEnabled=true;c.imageSmoothingQuality="high";c.drawImage(src,x,y,cw,ch,12,12,cw*scale,ch*scale);
     yield {blob:await encode(crop),psm:single?"7":"6",single,noise:a.noise,impulseFraction:a.impulseFraction};
     if(single)yield {blob:await encode(crop),psm:"13",single,noise:a.noise,impulseFraction:a.impulseFraction};
   }finally{bitmap?.close();for(const c of [base,rot,crop])if(c){c.width=1;c.height=1;}}
 }
 return {channels,background,separation,removeImpulses,mask,analyze,candidates};
})();
