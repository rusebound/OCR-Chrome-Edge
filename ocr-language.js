"use strict";
// Conservative language routing. Never edits recognized characters.
globalThis.OCRLanguage=(()=>{
 const english=new Set("the and or with for from into of on in is are was were be been this that these those your you our we have has can will please thank thanks hello world invoice total amount due date payment paid order number reference account balance customer service description quantity price unit tax shipping delivery report summary status complete failed success error file name document page read write download upload settings save cancel open close search results access denied available required current english language version software update user password email address phone website project meeting team manager invoice receipt currency dollar pounds euro payment information details bank statement credit debit net gross code serial model check confirm review approved pending issued expiry valid country city street first last company business contract value received sent time hours minutes seconds january february march april may june july august september october november december monday tuesday wednesday thursday friday saturday sunday".split(" "));
 const turkish=new Set("ve ile için bir bu şu o olan olarak değil var yok tarih tutar belge numarası ödeme dosya kayıtları kayıt sıra no toplam durum açıklaması işlem bedeli ayı yılı sonu hizmeti sağlık başarı sonucu çözüm ölçüm türkiye cumhuriyeti günler yazı metin türkçe ingilizce müşteri hesap fatura rapor teslim ücret vergi değer gün ay yıl".split(" "));
 const marks=s=>(s.match(/[çğıöşüÇĞİÖŞÜ]/gu)||[]).length;
 const tokens=s=>(s.normalize("NFC").match(/\p{L}+/gu)||[]);
 const evidence=s=>{const t=tokens(s);let en=0,tr=0;for(const w of t){if(english.has(w.toLowerCase()))en++;if(turkish.has(w.toLocaleLowerCase("tr-TR")))tr++;}return {en,tr,marks:marks(s),words:t.length};};
 const digits=s=>(s.match(/\d+/g)||[]).join("|");
 const numeric=s=>(s.match(/\d[\d.,:/-]*/g)||[]).join("|");
 const score=r=>Number.isFinite(r?.data?.confidence)?r.data.confidence:-1;
 const value=r=>(r?.data?.text||"").trim();
 function route(r){
   const t=value(r),e=evidence(t),c=score(r);
   if(!t)return true;
   if(e.en>=1&&e.en>=e.tr)return true;
   if(e.en>=1&&e.en+1>=e.tr&&e.words>=3)return true;
   // An uncertain Latin-only phrase may be English; skip clear Turkish/numeric cases.
   return e.en===0&&e.tr===0&&e.marks===0&&e.words>=2&&c<85;
 }
 function prefer(old,next){
   const a=value(old),b=value(next),x=evidence(a),y=evidence(b),c=score(old),d=score(next);
   if(!b)return false;if(!a)return d>=60;
   if(a===b)return false;
   // Protect digits, number separators and Turkish diacritics in credible existing text.
   if(digits(a)!==digits(b)&&c>=75)return false;
   if(numeric(a)!==numeric(b)&&c>=85)return false;
   if(x.marks>y.marks&&x.tr>=y.tr&&c>=75){
     const aa=tokens(a),bb=tokens(b);
     const safeEnglishCorrection=aa.length===bb.length&&aa.every((w,i)=>marks(w)<=marks(bb[i])||(
       !turkish.has(w.toLocaleLowerCase("tr-TR"))&&english.has(bb[i].toLowerCase())&&
       w.replace(/[ıİ]/gu,ch=>ch==="ı"?"i":"I").toLowerCase()===bb[i].toLowerCase()));
     if(!safeEnglishCorrection)return false;
   }
   if(b.length<a.length*.72||b.length>a.length*1.35+5)return false;
   const gain=y.en-x.en;
   return (d>=c+4 && (gain>=0) && (y.tr>=x.tr-1)) ||
          (gain>=1 && y.en>=1 && d>=Math.max(83,c-3) && y.marks>=x.marks && y.tr>=x.tr-1);
 }
 return {evidence,route,prefer,digits,numeric};
})();