"use strict";
let ocrWorkerPromise = null;
let bilingualWorkerPromise = null;
let layoutWorkerPromise = null;
let processing = Promise.resolve();
let activeTabId = null;
let lastProgress = -1;

async function obtainWorker() {
  if (ocrWorkerPromise) return ocrWorkerPromise;
  const base = chrome.runtime.getURL("vendor/");
  ocrWorkerPromise = Tesseract.createWorker("tur", 1, {
    workerPath: base + "worker.min.js",
    corePath: base + "core",
    langPath: base + "lang",
    workerBlobURL: false,
    gzip: true,
    cacheMethod: "write",
    logger: status => {
      if (status?.status === "recognizing text") {
        const percent = Math.round((status.progress || 0) * 100);
        if (activeTabId != null && percent >= lastProgress + 20) {
          lastProgress = percent;
          void chrome.runtime.sendMessage({
            type: "OCR_PROGRESS", tabId:activeTabId, percent
          }).catch(() => {});
        }
      }
    }
  });
  try { return await ocrWorkerPromise; }
  catch (error) { ocrWorkerPromise = null; throw error; }
}

async function obtainBilingualWorker() {
  if (bilingualWorkerPromise) return bilingualWorkerPromise;
  const base = chrome.runtime.getURL("vendor/");
  bilingualWorkerPromise = Tesseract.createWorker("tur+eng", 1, {
    workerPath:base+"worker.min.js",corePath:base+"core",langPath:base+"lang",
    workerBlobURL:false,gzip:true,cacheMethod:"write"
  });
  try{return await bilingualWorkerPromise;}
  catch(error){bilingualWorkerPromise=null;throw error;}
}

async function obtainLayoutWorker() {
  if (layoutWorkerPromise) return layoutWorkerPromise;
  const base = chrome.runtime.getURL("vendor/");
  layoutWorkerPromise = Tesseract.createWorker("tur+eng", 1, {
    workerPath:base+"worker.min.js",corePath:base+"core",langPath:base+"lang",
    workerBlobURL:false,gzip:true,cacheMethod:"write"
  });
  try{return await layoutWorkerPromise;}
  catch(error){layoutWorkerPromise=null;throw error;}
}
function copyLocal(text) {
  const element = document.getElementById("clipboard");
  element.value = text;
  element.focus();
  element.select();
  let copied = false;
  try { copied = document.execCommand("copy"); }
  catch (_error) { copied = false; }
  return copied;
}

async function cropVisibleRegion(imageUrl, rect, viewport) {
  const response = await fetch(imageUrl);
  const bitmap = await createImageBitmap(await response.blob());
  const scaleX = bitmap.width / viewport.width;
  const scaleY = bitmap.height / viewport.height;
  const left = Math.max(0, Math.min(bitmap.width, Math.floor(rect.x * scaleX)));
  const top = Math.max(0, Math.min(bitmap.height, Math.floor(rect.y * scaleY)));
  const right = Math.max(left, Math.min(bitmap.width, Math.ceil((rect.x + rect.width) * scaleX)));
  const bottom = Math.max(top, Math.min(bitmap.height, Math.ceil((rect.y + rect.height) * scaleY)));
  const width = right-left;
  const height = bottom-top;
  if (width < 8 || height < 8 || width * height > 36000000) {
    bitmap.close();
    throw new Error("Görüntü alanı çok küçük veya çok büyük.");
  }
  const canvas = document.createElement("canvas");
  canvas.width = width; canvas.height = height;
  const ctx = canvas.getContext("2d", {willReadFrequently: true});
  ctx.drawImage(bitmap, left, top, width, height, 0, 0, width, height);
  bitmap.close();
  return new Promise((resolve, reject) => canvas.toBlob(
    blob => blob ? resolve(blob) : reject(new Error("Görüntü kırpılamadı.")),
    "image/png"
  ));
}

async function process(message) {
  const tabId = message.tabId;
  activeTabId = tabId;
  lastProgress = -1;
  try {
    const blob = await cropVisibleRegion(message.screenshot, message.rect, message.viewport);
    const worker = await obtainWorker();
    let result = await worker.recognize(blob, {}, {text: true});
    let bestInput=blob, bestOptions={};
    // Preserve the original image pass; only retry uncertain small regions.
    if (!(result.data?.text || "").trim() || (Number.isFinite(result.data?.confidence) && result.data.confidence < 75)) {
      let bitmap;
      try {
        bitmap = await createImageBitmap(blob);
        if (bitmap.width * bitmap.height <= 2000000 && bitmap.height <= 700) {
          const canvas = document.createElement("canvas");
          canvas.width = bitmap.width * 2; canvas.height = bitmap.height * 2;
          const ctx = canvas.getContext("2d");
          ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = "high";
          ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
          const enlarged = await new Promise(resolve=>canvas.toBlob(resolve,"image/png"));
          if (enlarged) {
            const retry = await worker.recognize(enlarged, {}, {text:true});
            if ((retry.data?.text || "").trim() && (!(result.data?.text || "").trim() || retry.data.confidence > result.data.confidence + 3)) {result=retry;bestInput=enlarged;bestOptions={};}
          }
        }
      } catch (error) { console.warn("OCR: retry unavailable", String(error)); }
      finally { bitmap?.close(); }
    }
    // Only try extra transforms after the unchanged baseline path is uncertain.
    const score = r => Number.isFinite(r?.data?.confidence) ? r.data.confidence : -1;
    const value = r => (r?.data?.text || "").trim();
    // Recover low-confidence text with background removal and geometry-aware OCR.
    // Strong evidence can supersede a long, corrupted baseline; no dictionary guessing.
    if (!value(result) || score(result) < 85) {
      try {
        for await (const candidate of OCRRecovery.candidates(blob)) {
          if (!candidate.blob) continue;
          const retry = await worker.recognize(candidate.blob, {tessedit_pageseg_mode:candidate.psm}, {text:true});
          const text = value(retry), old = value(result);
          const lengthOK = !old || (text.length >= old.length*.7 && text.length <= old.length*1.5+8);
          const structuralEvidence = candidate.single && text.length >= 4 && score(retry) >= 91;
          if (text && (!old || ((lengthOK || structuralEvidence) && score(retry)>score(result)+5))) {result=retry;bestInput=candidate.blob;bestOptions={tessedit_pageseg_mode:candidate.psm};}
          if (value(result) && score(result)>=91) break;
        }
      } catch(error) { console.warn("OCR: geometry recovery unavailable",String(error)); }
    }
    if (!value(result) || score(result) < 85) {
      const baseline = result;
      try {
        for await (const candidate of OCRPreprocess.candidates(blob)) {
          if (!candidate.blob) continue;
          const retry = await worker.recognize(candidate.blob, {}, {text:true});
          const originalLength = value(baseline).length;
          const len = value(retry).length;
          const plausible = !originalLength || (len >= originalLength * .75 && len <= originalLength * 1.45 + 5);
          if (len && plausible && (!value(result) || score(retry) > score(result) + 5)) {result=retry;bestInput=candidate.blob;bestOptions={};}
          if (value(result) && score(result) >= 90) break;
        }
      } catch (error) { console.warn("OCR: preprocessing unavailable", String(error)); }
    }
    // Preserve the complete v1.2.3 result, then try bounded color/noise recovery.
    if (!value(result) || score(result) < 88) {
      try {
        for await (const candidate of OCRColor.candidates(blob)) {
          if (!candidate.blob) continue;
          const retry = await worker.recognize(candidate.blob, {tessedit_pageseg_mode:candidate.psm}, {text:true});
          const text = value(retry), old = value(result);
          const lengthOK = !old || (text.length >= old.length*.7 && text.length <= old.length*1.5+8);
          const strong = candidate.single && text.length >= 4 && score(retry)>=90;
          if (text && (!old || ((lengthOK || strong) && score(retry)>score(result)+4))) {result=retry;bestInput=candidate.blob;bestOptions={tessedit_pageseg_mode:candidate.psm};}
          if (value(result) && score(result)>=93) break;
        }
      } catch(error) { console.warn("OCR: color recovery unavailable",String(error)); }
    }
    // Preserve the Turkish-only recognition path and compare a local mixed-language pass.
    if (OCRLanguage.route(result)) {
      try {
        const mixed = await obtainBilingualWorker();
        const retry = await mixed.recognize(bestInput,bestOptions,{text:true});
        if (OCRLanguage.prefer(result,retry)) result=retry;
      } catch(error) { console.warn("OCR: bilingual recognition unavailable",String(error)); }
    }
    let layout=null;
    try { layout=await OCRLayout.recognize(blob,obtainLayoutWorker); } catch(error) { console.warn("OCR: layout unavailable",String(error)); }
    if(!layout){
      try { const verified=await OCRVerify.verify(blob,result,obtainLayoutWorker); if(verified)result=verified; }
      catch(error){ console.warn("OCR: evidence verification unavailable",String(error)); }
    }
    const text = (result.data?.text || "").replace(/\r\n/g, "\n").trim();
    if (!text && !layout?.tsv) throw new Error("Seçili alanda okunabilir metin bulunamadı.");
    const output=text||layout.tsv;
    const copied = copyLocal(output);
    await chrome.runtime.sendMessage({type: "OCR_FINISHED", tabId, text:output, copied, layout});
  } catch (error) {
    await chrome.runtime.sendMessage({
      type: "OCR_FAILED", tabId, error: String(error?.message || error)
    }).catch(() => {});
  } finally { activeTabId = null; }
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!message || message.target !== "offscreen" || message.type !== "OCR_PROCESS") return;
  sendResponse({accepted:true});
  processing = processing.then(() => process(message));
});
