"use strict";
// Local neural OCR re-verification: candidate strings must be observed twice.
// No generative model, dictionary substitution, or remote inference.
globalThis.OCRVerify=(()=>{
 const LIMIT=1000000;
 const norm=s=>String(s||"").normalize("NFC").replace(/\s+/gu," ").trim();
 const score=r=>Number.isFinite(r?.data?.confidence)?r.data.confidence:-1;
 const value=r=>norm(r?.data?.text);
 const nums=s=>(s.match(/\d[\d.,:/-]*/g)||[]).join("|");
 function inspect(gray,w,h){
   const edge=[];for(let y=0;y<h;y+=2)for(let x=0;x<w;x+=2)if(x<6||y<6||x>=w-6||y>=h-6)edge.push(gray[y*w+x]);
   if(!edge.length)return null;edge.sort((a,b)=>a-b);
   const bg=edge[edge.length>>1],spread=edge[Math.floor(edge.length*.85)]-edge[Math.floor(edge.length*.15)];
   if(bg<125||spread>48)return null;
   const cut=Math.max(25,spread+12),n=w*h,mask=new Uint8Array(n),seen=new Uint8Array(n),keep=new Uint8Array(n),queue=new Int32Array(n);
   for(let i=0;i<n;i++)mask[i]=bg-gray[i]>=cut?1:0;
   let small=0,ink=0;const components=[];
   for(let i=0;i<n;i++){if(!mask[i]||seen[i])continue;let head=0,tail=1;queue[0]=i;seen[i]=1;let l=w,r=-1,t=h,b=-1;
     while(head<tail){const q=queue[head++],x=q%w,y=Math.floor(q/w);l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y);
       for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){const xx=x+dx,yy=y+dy;if(xx<0||xx>=w||yy<0||yy>=h)continue;const j=yy*w+xx;if(mask[j]&&!seen[j]){seen[j]=1;queue[tail++]=j;}}}
     ink+=tail;
     if(tail<=2)small+=tail;
     else if(tail>=5&&b-t>=2&&r-l>=1){for(let j=0;j<tail;j++)keep[queue[j]]=1;components.push({l,r,t,b,n:tail});}
   }
   if(small<12||small/n<.0003||components.length<4||components.length>300||ink/n>.32)return null;
   const left=Math.min(...components.map(c=>c.l)),right=Math.max(...components.map(c=>c.r)),top=Math.min(...components.map(c=>c.t)),bottom=Math.max(...components.map(c=>c.b));
   if(right-left<35||bottom-top<5||bottom-top>h*.82)return null;
   const heights=components.map(c=>c.b-c.t+1).sort((a,b)=>a-b),height=heights[heights.length>>1];
   // Retain punctuation/dots supported by neighboring glyphs, but not isolated background.
   for(let y=Math.max(0,top-height);y<=Math.min(h-1,bottom+height);y++)for(let x=Math.max(0,left-4);x<=Math.min(w-1,right+4);x++){
     const i=y*w+x;if(!mask[i]||keep[i])continue;
     if(components.some(c=>x>=c.l-3&&x<=c.r+3&&y>=c.t-Math.max(3,height*.55)&&y<=c.b+Math.max(3,height*.4)))keep[i]=1;
   }
   const binary=new Uint8Array(n).fill(255),soft=new Uint8Array(n).fill(255);
   for(let i=0;i<n;i++)if(keep[i]){binary[i]=0;soft[i]=Math.max(0,255-Math.round((bg-gray[i])*255/Math.max(35,bg-45)));}
   return {binary,soft,left,right,top,bottom,height,small};
 }
 function accept(old,a,b){
   const before=value(old),x=value(a),y=value(b),c=score(old);
   if(!x||x!==y||Math.min(score(a),score(b))<86||x===before)return false;
   if(x.length<4||x.length<before.length*.28||x.length>before.length*1.15+5)return false;
   if(c>=75&&nums(before)!==nums(x))return false;
   if(c>=90)return false;
   return Math.min(score(a),score(b))>=c+5;
 }
 async function verify(blob,old,getWorker){
   let bitmap,canvas,rot,out;
   try{
     if(score(old)>=90)return null;
     bitmap=await createImageBitmap(blob);const w=bitmap.width,h=bitmap.height;if(w*h>LIMIT||w<90||h<30)return null;
     canvas=document.createElement("canvas");canvas.width=w;canvas.height=h;const ctx=canvas.getContext("2d",{willReadFrequently:true});ctx.drawImage(bitmap,0,0);bitmap.close();bitmap=null;
     const image=ctx.getImageData(0,0,w,h),gray=OCRPreprocess.prepare(image.data,w,h).gray;
     const q=inspect(gray,w,h);if(!q)return null;
     const angle=OCRRecovery.skew(q.binary,w,h);
     const worker=await getWorker(),answers=[];
     for(const [pixels,scale] of [[q.binary,2],[q.soft,3]]){
       for(let i=0;i<pixels.length;i++){image.data[i*4]=image.data[i*4+1]=image.data[i*4+2]=pixels[i];image.data[i*4+3]=255;}ctx.putImageData(image,0,0);
       let src=canvas,sw=w,sh=h;
       if(angle){const t=-angle*Math.PI/180;sw=Math.ceil(w*Math.cos(t)+h*Math.abs(Math.sin(t)));sh=Math.ceil(h*Math.cos(t)+w*Math.abs(Math.sin(t)));if(sw*sh>LIMIT*1.5)return null;
         rot=document.createElement("canvas");rot.width=sw;rot.height=sh;const c=rot.getContext("2d",{willReadFrequently:true});c.fillStyle="white";c.fillRect(0,0,sw,sh);c.translate(sw/2,sh/2);c.rotate(t);c.drawImage(canvas,-w/2,-h/2);src=rot;}
       const d=src.getContext("2d",{willReadFrequently:true}).getImageData(0,0,sw,sh).data;
       let l=sw,r=-1,t=sh,b=-1;for(let y=0;y<sh;y++)for(let x=0;x<sw;x++)if(d[(y*sw+x)*4]<140){l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y);}
       if(r-l<20||b-t<4)return null;const pad=Math.max(5,Math.ceil(q.height*.5));l=Math.max(0,l-pad);t=Math.max(0,t-pad);r=Math.min(sw-1,r+pad);b=Math.min(sh-1,b+pad);
       const cw=r-l+1,ch=b-t+1,k=Math.max(1,Math.min(scale,Math.sqrt(LIMIT/(cw*ch))));out=document.createElement("canvas");out.width=Math.ceil(cw*k)+24;out.height=Math.ceil(ch*k)+24;
       const c=out.getContext("2d");c.fillStyle="white";c.fillRect(0,0,out.width,out.height);c.imageSmoothingEnabled=true;c.imageSmoothingQuality="high";c.drawImage(src,l,t,cw,ch,12,12,cw*k,ch*k);
       const png=await new Promise(r=>out.toBlob(r,"image/png"));if(!png)return null;
       answers.push(await worker.recognize(png,{tessedit_pageseg_mode:"7"},{text:true}));
       out.width=1;out.height=1;if(rot){rot.width=1;rot.height=1;rot=null;}
     }
     return accept(old,answers[0],answers[1])?answers[0]:null;
   }finally{bitmap?.close();for(const c of [canvas,rot,out])if(c){c.width=1;c.height=1;}}
 }
 return {inspect,accept,verify};
})();
