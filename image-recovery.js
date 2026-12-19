"use strict";
globalThis.OCRRecovery=(()=>{
  const LIMIT=1200000;
  // Separable sliding extrema, O(width*height) regardless of radius.
  function extrema(a,w,h,r,max,vertical){
    const out=new Uint8Array(a.length),n=vertical?h:w,lines=vertical?w:h,q=new Int32Array(n);
    const idx=(line,i)=>vertical?i*w+line:line*w+i;
    for(let l=0;l<lines;l++){
      let head=0,tail=0,next=0;
      for(let i=0;i<n;i++){
        const end=Math.min(n-1,i+r);
        while(next<=end){const v=a[idx(l,next)];while(tail>head&&(max?a[idx(l,q[tail-1])]<=v:a[idx(l,q[tail-1])]>=v))tail--;q[tail++]=next++;}
        while(tail>head&&q[head]<i-r)head++;
        out[idx(l,i)]=a[idx(l,q[head])];
      }
    }
    return out;
  }
  function flatten(gray,w,h,r){
    let bg=extrema(gray,w,h,r,true,false);bg=extrema(bg,w,h,r,true,true);
    bg=extrema(bg,w,h,r,false,false);bg=extrema(bg,w,h,r,false,true);
    const residual=new Uint8Array(gray.length);
    for(let i=0;i<gray.length;i++)residual[i]=Math.max(0,bg[i]-gray[i]);
    const hist=OCRPreprocess.histogram(residual);
    const floor=Math.min(12,OCRPreprocess.quantile(hist,residual.length,.5)+4);
    const ceiling=Math.max(floor+18,OCRPreprocess.quantile(hist,residual.length,.985));
    const out=new Uint8Array(gray.length);
    for(let i=0;i<gray.length;i++)out[i]=255-Math.min(255,Math.round(255*Math.max(0,residual[i]-floor)/(ceiling-floor)));
    return out;
  }
  function median(gray,w,h){
    const out=gray.slice(),v=new Uint8Array(9);
    for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){let k=0;for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++)v[k++]=gray[(y+dy)*w+x+dx];v.sort();const i=y*w+x; // replace isolated impulses, not normal stroke edges
      if(Math.abs(gray[i]-v[4])>65 && (v[1]===v[7]||v[7]-v[1]<35))out[i]=v[4];
    }
    return out;
  }
  function sharpen(gray,w,h){
    const out=gray.slice();
    for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){const i=y*w+x,v=gray[i],blur=(gray[i-1]+gray[i+1]+gray[i-w]+gray[i+w]+4*v)/8;
      out[i]=Math.max(0,Math.min(255,Math.round(v+1.1*(v-blur))));
    }return out;
  }
  function skew(gray,w,h){
    const pts=[],step=Math.max(1,Math.floor(Math.sqrt(w*h/100000)));
    for(let y=0;y<h;y+=step)for(let x=0;x<w;x+=step)if(gray[y*w+x]<110)pts.push([x-w/2,y-h/2]);
    if(pts.length<35||pts.length>w*h/step/step*.28)return 0;
    function score(deg){const t=Math.tan(deg*Math.PI/180),bins=new Uint32Array(h+w+8),offset=Math.floor((h+w)/2)+3;
      for(const [x,y] of pts){const i=Math.round(y-x*t)+offset;if(i>=0&&i<bins.length)bins[i]++;}
      let total=0;for(const n of bins)total+=n*n;return total;
    }
    const zero=score(0);let best=zero,angle=0;
    for(let a=-15;a<=15;a+=1){const s=score(a);if(s>best){best=s;angle=a;}}
    if(Math.abs(angle)<2||Math.abs(angle)>=15||best<zero*1.13)return 0;
    return angle;
  }
  function bounds(gray,w,h){
    const rows=new Uint32Array(h),cols=new Uint32Array(w);
    for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(gray[y*w+x]<145){rows[y]++;cols[x]++;}
    let top=h,bottom=-1,left=w,right=-1;
    for(let y=0;y<h;y++)if(rows[y]>=Math.max(2,w*.004)){top=Math.min(top,y);bottom=y;}
    for(let x=0;x<w;x++)if(cols[x]>=2){left=Math.min(left,x);right=x;}
    if(bottom-top<5||right-left<5)return null;
    let bands=0,gap=99;
    for(let y=top;y<=bottom;y++){if(rows[y]>=Math.max(2,w*.004)){if(gap>=5)bands++;gap=0;}else gap++;}
    return {left,right,top,bottom,bands,inkHeight:bottom-top+1,inkWidth:right-left+1};
  }
  function toBlob(canvas){return new Promise(resolve=>canvas.toBlob(resolve,"image/png"));}
  async function* candidates(blob){
    let bitmap,canvas,rot,crop;
    try{
      bitmap=await createImageBitmap(blob);if(bitmap.width*bitmap.height>LIMIT)return;
      const w=bitmap.width,h=bitmap.height;
      canvas=document.createElement("canvas");canvas.width=w;canvas.height=h;
      const ctx=canvas.getContext("2d",{willReadFrequently:true});ctx.drawImage(bitmap,0,0);bitmap.close();bitmap=null;
      const img=ctx.getImageData(0,0,w,h),info=OCRPreprocess.prepare(img.data,w,h);
      const r=Math.max(8,Math.min(26,Math.round(h/5)));
      const flat=flatten(info.gray,w,h,r);
      const smooth=median(flat,w,h),sharp=sharpen(smooth,w,h);
      for(let i=0;i<sharp.length;i++){const j=i*4;img.data[j]=img.data[j+1]=img.data[j+2]=sharp[i];img.data[j+3]=255;}
      ctx.putImageData(img,0,0);
      const a=skew(sharp,w,h);let source=canvas,sw=w,sh=h;
      if(a){
        rot=document.createElement("canvas");const t=-a*Math.PI/180;
        sw=Math.ceil(w*Math.cos(t)+h*Math.abs(Math.sin(t)));sh=Math.ceil(h*Math.cos(t)+w*Math.abs(Math.sin(t)));
        if(sw*sh<=LIMIT*1.5){rot.width=sw;rot.height=sh;const c=rot.getContext("2d",{willReadFrequently:true});c.fillStyle="white";c.fillRect(0,0,sw,sh);c.translate(sw/2,sh/2);c.rotate(t);c.drawImage(canvas,-w/2,-h/2);source=rot;}else{sw=w;sh=h;}
      }
      const sctx=source.getContext("2d",{willReadFrequently:true}),data=sctx.getImageData(0,0,sw,sh).data;
      const g=new Uint8Array(sw*sh);for(let i=0;i<g.length;i++)g[i]=data[i*4];
      const b=bounds(g,sw,sh);
      if(b){
        const single=b.bands===1&&b.inkWidth/b.inkHeight>2.2;
        const pad=Math.max(6,Math.round(b.inkHeight*.17)),x=Math.max(0,b.left-pad),y=Math.max(0,b.top-pad),cw=Math.min(sw,b.right+pad+1)-x,ch=Math.min(sh,b.bottom+pad+1)-y;
        const scale=Math.max(1,Math.min(3, single?38/Math.max(1,b.inkHeight):1.5,Math.sqrt(LIMIT/(cw*ch))));
        crop=document.createElement("canvas");crop.width=Math.ceil(cw*scale)+20;crop.height=Math.ceil(ch*scale)+20;
        const c=crop.getContext("2d");c.fillStyle="white";c.fillRect(0,0,crop.width,crop.height);c.imageSmoothingEnabled=true;c.imageSmoothingQuality="high";c.drawImage(source,x,y,cw,ch,10,10,cw*scale,ch*scale);
        yield {blob:await toBlob(crop),name:"flatten-deskew-crop",psm:single?"7":"6",single,angle:a};
      }
      yield {blob:await toBlob(source),name:"flatten-deskew-full",psm:"6",single:false,angle:a};
    }finally{bitmap?.close();for(const c of [canvas,rot,crop])if(c){c.width=1;c.height=1;}}
  }
  return {extrema,flatten,median,sharpen,skew,bounds,candidates};
})();
