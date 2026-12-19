"use strict";
// Independent, bounded image transforms. The original OCR pass is retained.
globalThis.OCRPreprocess = (() => {
  const MAX_PIXELS = 1500000;
  function histogram(gray) {
    const hist = new Uint32Array(256);
    for (const v of gray) hist[v]++;
    return hist;
  }
  function quantile(hist, n, q) {
    let count = 0;
    for (let i = 0; i < 256; i++) { count += hist[i]; if (count >= Math.max(1,n*q)) return i; }
    return 255;
  }
  function otsu(hist, n) {
    let total=0; for(let i=0;i<256;i++) total+=i*hist[i];
    let left=0, sum=0, score=-1, cut=127;
    for(let i=0;i<255;i++){
      left+=hist[i]; sum+=i*hist[i]; const right=n-left;
      if(!left || !right) continue;
      const delta=sum/left-(total-sum)/right, value=left*right*delta*delta;
      if(value>score){score=value;cut=i;}
    }
    return cut;
  }
  function sauvola(gray,w,h,r=14,k=.22) {
    const stride=w+1, size=stride*(h+1);
    const sums=new Float64Array(size), squares=new Float64Array(size);
    for(let y=1;y<=h;y++){
      let row=0, rowSq=0;
      for(let x=1;x<=w;x++){
        const v=gray[(y-1)*w+x-1];row+=v;rowSq+=v*v;
        const i=y*stride+x;sums[i]=sums[i-stride]+row;squares[i]=squares[i-stride]+rowSq;
      }
    }
    const out=new Uint8Array(w*h);
    for(let y=0;y<h;y++) for(let x=0;x<w;x++){
      const x0=Math.max(0,x-r),x1=Math.min(w,x+r+1),y0=Math.max(0,y-r),y1=Math.min(h,y+r+1);
      const a=y0*stride+x0,b=y0*stride+x1,c=y1*stride+x0,d=y1*stride+x1,n=(x1-x0)*(y1-y0);
      const mean=(sums[d]-sums[b]-sums[c]+sums[a])/n;
      const variance=Math.max(0,(squares[d]-squares[b]-squares[c]+squares[a])/n-mean*mean);
      const threshold=mean*(1+k*(Math.sqrt(variance)/128-1));
      out[y*w+x]=gray[y*w+x]<=threshold?0:255;
    }
    return out;
  }
  function prepare(rgba,w,h) {
    const gray=new Uint8Array(w*h);let edge=0, count=0;
    for(let y=0;y<h;y++) for(let x=0;x<w;x++){
      const i=y*w+x,j=i*4,a=rgba[j+3]/255;
      gray[i]=Math.round((.2126*rgba[j]+.7152*rgba[j+1]+.0722*rgba[j+2])*a+255*(1-a));
      if(x<3||x>=w-3||y<3||y>=h-3){edge+=gray[i];count++;}
    }
    const hist=histogram(gray), dark= edge/Math.max(1,count)<112 && quantile(hist,gray.length,.5)<128;
    if(dark) for(let i=0;i<gray.length;i++)gray[i]=255-gray[i];
    const normalizedHist=histogram(gray),lo=quantile(normalizedHist,gray.length,.01),hi=quantile(normalizedHist,gray.length,.99);
    return {gray,dark,lo,hi,contrast:hi-lo};
  }
  function contrastStretch(gray,lo,hi){
    if(hi-lo<8)return gray.slice();
    const out=new Uint8Array(gray.length),factor=255/(hi-lo);
    for(let i=0;i<gray.length;i++)out[i]=Math.round(Math.max(0,Math.min(255,(gray[i]-lo)*factor)));
    return out;
  }
  async function* candidates(blob) {
    let bitmap,canvas;
    try{
      bitmap=await createImageBitmap(blob);
      if(bitmap.width*bitmap.height>MAX_PIXELS || bitmap.width<8 || bitmap.height<8)return;
      const scale=Math.max(1,Math.min(bitmap.height<160?2:1.5,Math.sqrt(MAX_PIXELS/(bitmap.width*bitmap.height))));
      const w=Math.floor(bitmap.width*scale),h=Math.floor(bitmap.height*scale);
      canvas=document.createElement("canvas");canvas.width=w;canvas.height=h;
      const ctx=canvas.getContext("2d",{willReadFrequently:true});
      ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality="high";
      ctx.drawImage(bitmap,0,0,w,h);bitmap.close();bitmap=null;
      const data=ctx.getImageData(0,0,w,h), info=prepare(data.data,w,h);
      const stretched=contrastStretch(info.gray,info.lo,info.hi);
      const encode=async pixels=>{
        for(let i=0;i<pixels.length;i++){const j=i*4;data.data[j]=data.data[j+1]=data.data[j+2]=pixels[i];data.data[j+3]=255;}
        ctx.putImageData(data,0,0);
        return new Promise(resolve=>canvas.toBlob(resolve,"image/png"));
      };
      // Prioritize reversible-ish contrast; threshold candidates are only used on uncertainty.
      yield {name:info.dark?"inverse-contrast":"gray-contrast",blob:await encode(stretched)};
      const threshold=otsu(histogram(stretched),stretched.length);
      const binary=stretched.map(v=>v<=threshold?0:255);
      yield {name:"otsu",blob:await encode(binary)};
      yield {name:"sauvola",blob:await encode(sauvola(stretched,w,h,Math.max(7,Math.min(24,Math.round(h/5)))))};
    }finally{bitmap?.close();if(canvas){canvas.width=1;canvas.height=1;}}
  }
  return {histogram,quantile,otsu,sauvola,prepare,contrastStretch,candidates};
})();
