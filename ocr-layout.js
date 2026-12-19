"use strict";
// Bounded screen-image geometry. Text is taken only from OCR words.
globalThis.OCRLayout=(()=>{
 const LIMIT=1500000;
 const med=a=>{const b=a.slice().sort((x,y)=>x-y);return b[Math.floor(b.length/2)]||0;};
 function parseTSV(tsv){
   return String(tsv||"").split(/\r?\n/).slice(1).map(s=>s.split("\t")).filter(a=>a[0]==="5"&&a.length>=12).map(a=>({x:+a[6],y:+a[7],w:+a[8],h:+a[9],confidence:+a[10],text:a.slice(11).join("\t").trim()})).filter(w=>w.text&&[w.x,w.y,w.w,w.h,w.confidence].every(Number.isFinite)&&w.w>0&&w.h>0&&w.confidence>=0);
 }
 function lineGroups(a,min){
   const groups=[];for(let i=0;i<a.length;i++){if(a[i]<min)continue;const start=i;while(i+1<a.length&&a[i+1]>=min)i++;groups.push({lo:start,hi:i,pos:Math.round((start+i)/2)});}
   return groups.filter(g=>g.hi-g.lo<=8);
 }
 function detect(gray,w,h){
   const cols=new Uint32Array(w),rows=new Uint32Array(h);
   for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(gray[y*w+x]<95){cols[x]++;rows[y]++;}
   const xs=lineGroups(cols,h*.36),ys=lineGroups(rows,w*.36);
   const X=xs.map(g=>g.pos),Y=ys.map(g=>g.pos);
   const spacing=v=>v.length>=3&&v.length<=31&&v.every((x,i)=>!i||x-v[i-1]>=12);
   const grid=spacing(X)&&spacing(Y)&&X.at(-1)-X[0]>=w*.45&&Y.at(-1)-Y[0]>=h*.35;
   // Exclude single line and sparse/noisy backgrounds before extra recognition.
   let bands=0,gap=99;const threshold=Math.max(3,w*.012);
   for(const n of rows){if(n>=threshold&&n<w*.8){if(gap>=5)bands++;gap=0;}else gap++;}
   const ink=rows.reduce((a,b)=>a+b,0)/(w*h);
   return {xs,ys,X,Y,grid,bands,eligible:grid||(bands>=3&&bands<=30&&ink>.0035&&ink<.34)};
 }
 function boundary(gray,w,h,x0,y0,x1,y1){
   const vertical=x0===x1;let hit=0,n=0;
   const start=vertical?y0:x0,end=vertical?y1:x1;
   for(let v=start+3;v<end-2;v++){n++;for(let d=-2;d<=2;d++){const x=vertical?x0+d:v,y=vertical?v:y0+d;if(x>=0&&x<w&&y>=0&&y<h&&gray[y*w+x]<110){hit++;break;}}}
   return n>0&&hit/n>.53;
 }
 function gridLayout(words,g,gray,w,h){
   const {X,Y}=g,R=Y.length-1,C=X.length-1;if(R*C>240)return null;
   const parent=Array.from({length:R*C},(_,i)=>i),find=i=>{while(parent[i]!==i){parent[i]=parent[parent[i]];i=parent[i];}return i;};
   const join=(a,b)=>{a=find(a);b=find(b);if(a!==b)parent[Math.max(a,b)]=Math.min(a,b);};
   for(let r=0;r<R;r++)for(let c=0;c<C-1;c++)if(!boundary(gray,w,h,X[c+1],Y[r],X[c+1],Y[r+1]))join(r*C+c,r*C+c+1);
   for(let r=0;r<R-1;r++)for(let c=0;c<C;c++)if(!boundary(gray,w,h,X[c],Y[r+1],X[c+1],Y[r+1]))join(r*C+c,(r+1)*C+c);
   const groups=new Map();for(let i=0;i<R*C;i++){const k=find(i);if(!groups.has(k))groups.set(k,[]);groups.get(k).push(i);}
   // Nonrectangular unions are ambiguous; keep them unmerged.
   for(const ids of groups.values()){const rr=ids.map(i=>Math.floor(i/C)),cc=ids.map(i=>i%C);if((Math.max(...rr)-Math.min(...rr)+1)*(Math.max(...cc)-Math.min(...cc)+1)!==ids.length)for(const i of ids)parent[i]=i;}
   const lists=Array.from({length:R*C},()=>[]);let assigned=0;
   for(const word of words){const x=word.x+word.w/2,y=word.y+word.h/2,c=X.findIndex((v,i)=>i>0&&x>=X[i-1]&&x<v)-1,r=Y.findIndex((v,i)=>i>0&&y>=Y[i-1]&&y<v)-1;if(r>=0&&c>=0){lists[find(r*C+c)].push(word);assigned++;}}
   if(assigned<4||assigned<words.length*.8)return null;
   const matrix=Array.from({length:R},(_,r)=>Array.from({length:C},(_,c)=>joinWords(lists[r*C+c])));
   const spans=[];for(let i=0;i<R*C;i++)if(find(i)===i){const ids=parent.map((_,j)=>find(j)===i?j:-1).filter(j=>j>=0);if(ids.length>1)spans.push({row:Math.floor(i/C),col:i%C,rowSpan:Math.max(...ids.map(j=>Math.floor(j/C)))-Math.floor(i/C)+1,colSpan:Math.max(...ids.map(j=>j%C))-i%C+1});}
   return finish(matrix,spans,"grid",words);
 }
 function rowGroups(words){
   const rows=[],height=med(words.map(w=>w.h));
   for(const w of words.slice().sort((a,b)=>(a.y+a.h/2)-(b.y+b.h/2))){const y=w.y+w.h/2;let r=rows.find(r=>Math.abs(r.y-y)<=Math.max(4,height*.65));if(!r){r={y,words:[]};rows.push(r);}r.words.push(w);r.y=r.words.reduce((s,w)=>s+w.y+w.h/2,0)/r.words.length;}
   return rows.sort((a,b)=>a.y-b.y).map(r=>r.words.sort((a,b)=>a.x-b.x));
 }
 function joinWords(words){return rowGroups(words).map(r=>r.map(w=>w.text).join(" ")).join(" ").trim();}
 function borderless(words){
   const rows=rowGroups(words),height=med(words.map(w=>w.h));if(rows.length<3||rows.length>40||height<5)return null;
   const chunks=rows.map(r=>{const parts=[];let prev;for(const w of r){if(!prev||w.x-(prev.x+prev.w)>Math.max(15,height*1.15))parts.push([]);parts.at(-1).push(w);prev=w;}return parts;});
   const starts=[];for(const r of chunks)for(const c of r){const x=c[0].x;let a=starts.find(v=>Math.abs(v.x-x)<=Math.max(8,height*.85));if(!a){a={x,values:[]};starts.push(a);}a.values.push(x);a.x=med(a.values);}
   const anchors=starts.filter(a=>a.values.length>=Math.max(2,Math.ceil(rows.length*.5))).sort((a,b)=>a.x-b.x);if(anchors.length<2||anchors.length>12||anchors.some((a,i)=>i&&a.x-anchors[i-1].x<height*2))return null;
   const matrix=[];let complete=0;
   for(const r of chunks){const cells=anchors.map(()=>[]);for(const c of r){let best=0;for(let i=1;i<anchors.length;i++)if(c[0].x>=anchors[i].x-height*.85)best=i;if(Math.abs(c[0].x-anchors[best].x)>height*1.4)return null;cells[best].push(...c);}if(cells.filter(c=>c.length).length>=2)complete++;matrix.push(cells.map(joinWords));}
   if(complete<Math.ceil(rows.length*.66))return null;
   return finish(matrix,[],"columns",words);
 }
 function finish(matrix,spans,kind,words){
   if(matrix.flat().filter(Boolean).length<3)return null;
   return {kind,rows:matrix.length,cols:matrix[0].length,spans,tsv:matrix.map(r=>r.map(x=>x.replace(/[\r\n\t]/g," ")).join("\t")).join("\n"),words:words.length};
 }
 async function recognize(blob,getWorker){
   let bitmap,canvas;
   try{
     bitmap=await createImageBitmap(blob);const w=bitmap.width,h=bitmap.height;if(w*h>LIMIT||h<65||w<90)return null;
     canvas=document.createElement("canvas");canvas.width=w;canvas.height=h;const ctx=canvas.getContext("2d",{willReadFrequently:true});ctx.drawImage(bitmap,0,0);bitmap.close();bitmap=null;
     const img=ctx.getImageData(0,0,w,h),gray=OCRPreprocess.prepare(img.data,w,h).gray,g=detect(gray,w,h);if(!g.eligible)return null;
     const worker=await getWorker();
     if(g.grid){
       // Remove detected ruling strips only; retain a pristine geometry buffer for spans.
       const px=new Uint8Array(gray);
       // Erase only confirmed border segments, not text across absent merged-cell dividers.
       for(const s of g.xs)for(let r=0;r<g.Y.length-1;r++){
         if(!boundary(gray,w,h,s.pos,g.Y[r],s.pos,g.Y[r+1]))continue;
         for(let y=g.Y[r];y<=g.Y[r+1];y++)for(let x=s.lo;x<=s.hi;x++)px[y*w+x]=255;
       }
       for(const s of g.ys)for(let c=0;c<g.X.length-1;c++){
         if(!boundary(gray,w,h,g.X[c],s.pos,g.X[c+1],s.pos))continue;
         for(let y=s.lo;y<=s.hi;y++)px.fill(255,y*w+g.X[c],y*w+g.X[c+1]+1);
       }
       for(let i=0;i<px.length;i++){img.data[4*i]=img.data[4*i+1]=img.data[4*i+2]=px[i];img.data[4*i+3]=255;}ctx.putImageData(img,0,0);
     }
     const input=g.grid?await new Promise(r=>canvas.toBlob(r,"image/png")):blob;
     const result=await worker.recognize(input,{tessedit_pageseg_mode:"11"},{text:true,tsv:true});
     const words=parseTSV(result.data?.tsv);if(words.length<4||words.length>2000)return null;
     return g.grid?gridLayout(words,g,gray,w,h):borderless(words);
   }finally{bitmap?.close();if(canvas){canvas.width=1;canvas.height=1;}}
 }
 return {parseTSV,detect,boundary,gridLayout,borderless,rowGroups,recognize};
})();
