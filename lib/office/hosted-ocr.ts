import 'server-only';
import {join} from 'node:path';
import {createCanvas,loadImage,DOMMatrix as NativeMatrix,Path2D as NativePath,ImageData as NativeImageData,type Canvas,type Image} from '@napi-rs/canvas';
import {createWorker,OEM,PSM,type Worker} from 'tesseract.js';
import {getResolvedPDFJS} from 'unpdf';

const installed=(relative:string)=>join(process.cwd(),'node_modules',relative);
const maxPixels=9_000_000;
type Surface={canvas:Canvas|null;context:ReturnType<Canvas['getContext']>|null};
class BoundedCanvasFactory {
 getNoAlphaContext(canvas:Canvas){return canvas.getContext("2d",{alpha:false});}
 create(width:number,height:number):Surface{
  if(width<1||height<1||width*height>maxPixels)throw Error('PDF canvas exceeds limit');
  const canvas=createCanvas(width,height);return {canvas,context:canvas.getContext('2d')};
 }
 reset(surface:Surface,width:number,height:number){
  if(!surface.canvas||width<1||height<1||width*height>maxPixels)throw Error('PDF canvas exceeds limit');
  surface.canvas.width=width;surface.canvas.height=height;
 }
 destroy(surface:Surface){
  if(surface.canvas){surface.canvas.width=1;surface.canvas.height=1;}
  surface.canvas=null;surface.context=null;
 }
}
async function rasterize(bytes:Buffer,pdf:boolean):Promise<Buffer[]>{
 if(!pdf){
  const image:Image=await loadImage(bytes);
  if(!image.width||!image.height||image.width*image.height>maxPixels)return [];
  const canvas=createCanvas(image.width,image.height),ctx=canvas.getContext('2d');
  ctx.fillStyle='#fff';ctx.fillRect(0,0,image.width,image.height);
  ctx.drawImage(image,0,0);
  return [canvas.toBuffer('image/png')];
 }
 const runtime=globalThis as unknown as Record<string,unknown>;
 for(const [key,value] of Object.entries({DOMMatrix:NativeMatrix,Path2D:NativePath,ImageData:NativeImageData})){if(!runtime[key])runtime[key]=value;}
 const {getDocument}=await getResolvedPDFJS();
 const task=getDocument({data:Uint8Array.from(bytes),useWasm:false,stopAtErrors:true,disableFontFace:true,CanvasFactory:BoundedCanvasFactory});
 try{
  const file=await task.promise;if(file.numPages>3)return [];
  const rasters:Buffer[]=[];
  for(let n=1;n<=file.numPages;n++){
   const page=await file.getPage(n);
   const viewport=page.getViewport({scale:2});
   const width=Math.ceil(viewport.width),height=Math.ceil(viewport.height);
   if(width<1||height<1||width*height>maxPixels)return [];
   const canvas=createCanvas(width,height);
   const render={canvas,canvasContext:canvas.getContext('2d'),viewport} as unknown as Parameters<typeof page.render>[0];
   await page.render(render).promise;
   rasters.push(canvas.toBuffer('image/png'));
   page.cleanup();
  }
  return rasters;
 }finally{await task.destroy();}
}
export async function hostedInvoiceOcr(bytes:Buffer,pdf:boolean):Promise<string>{
 const images=await rasterize(bytes,pdf);if(!images.length)return '';
 const worker:Worker=await createWorker('eng',OEM.LSTM_ONLY,{
  workerPath:installed('tesseract.js/src/worker-script/node/index.js'),
  corePath:installed('tesseract.js-core/tesseract-core-lstm.wasm.js'),
  langPath:installed('@tesseract.js-data/eng/4.0.0_best_int'),
  cacheMethod:'none',
 });
 let timeout:ReturnType<typeof setTimeout>|undefined;
 try{
  const read=async()=>{
   await worker.setParameters({tessedit_pageseg_mode:PSM.AUTO,preserve_interword_spaces:'1'});
   const pages:string[]=[];
   for(const image of images){
    const {data}=await worker.recognize(image);
    if(data.confidence<82||data.text.length>25_000)return '';
    pages.push(data.text);
   }
   return pages.join('\n');
  };
  return await Promise.race([read(),new Promise<string>(r=>{timeout=setTimeout(()=>r(''),14_000);})]);
 }finally{if(timeout)clearTimeout(timeout);await worker.terminate();}
}
