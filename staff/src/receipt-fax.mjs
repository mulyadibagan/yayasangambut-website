// ITU T.4 terminating (0..63) and makeup (64..2560) codes for T.6 horizontal mode.
import jpeg from 'jpeg-js';
const runs=["00110101 000111 0111 1000 1011 1100 1110 1111 10011 10100 00111 01000 001000 000011 110100 110101 101010 101011 0100111 0001100 0001000 0010111 0000011 0000100 0101000 0101011 0010011 0100100 0011000 00000010 00000011 00011010 00011011 00010010 00010011 00010100 00010101 00010110 00010111 00101000 00101001 00101010 00101011 00101100 00101101 00000100 00000101 00001010 00001011 01010010 01010011 01010100 01010101 00100100 00100101 01011000 01011001 01011010 01011011 01001010 01001011 00110010 00110011 00110100 11011 10010 010111 0110111 00110110 00110111 01100100 01100101 01101000 01100111 011001100 011001101 011010010 011010011 011010100 011010101 011010110 011010111 011011000 011011001 011011010 011011011 010011000 010011001 010011010 011000 010011011 00000001000 00000001100 00000001101 000000010010 000000010011 000000010100 000000010101 000000010110 000000010111 000000011100 000000011101 000000011110 000000011111","0000110111 010 11 10 011 0011 0010 00011 000101 000100 0000100 0000101 0000111 00000100 00000111 000011000 0000010111 0000011000 0000001000 00001100111 00001101000 00001101100 00000110111 00000101000 00000010111 00000011000 000011001010 000011001011 000011001100 000011001101 000001101000 000001101001 000001101010 000001101011 000011010010 000011010011 000011010100 000011010101 000011010110 000011010111 000001101100 000001101101 000011011010 000011011011 000001010100 000001010101 000001010110 000001010111 000001100100 000001100101 000001010010 000001010011 000000100100 000000110111 000000111000 000000100111 000000101000 000001011000 000001011001 000000101011 000000101100 000001011010 000001100110 000001100111 0000001111 000011001000 000011001001 000001011011 000000110011 000000110100 000000110101 0000001101100 0000001101101 0000001001010 0000001001011 0000001001100 0000001001101 0000001110010 0000001110011 0000001110100 0000001110101 0000001110110 0000001110111 0000001010010 0000001010011 0000001010100 0000001010101 0000001011010 0000001011011 0000001100100 0000001100101 00000001000 00000001100 00000001101 000000010010 000000010011 000000010100 000000010101 000000010110 000000010111 000000011100 000000011101 000000011110 000000011111"].map(list=>new Map(list.split(' ').map((bits,i)=>[bits,i<64?i:(i-63)*64])));
const modes=new Map([['1',0],['011',1],['010',-1],['000011',2],['000010',-2],['0000011',3],['0000010',-3],['001','horizontal'],['0001','pass']]);
function invalid(){throw Error('Invalid or unsupported G4 scan');}
export function decodeG4(bytes,width,height,blackIs1){
 if(!Number.isSafeInteger(width)||!Number.isSafeInteger(height)||width<1||height<1||width>6000||height>6000||width*height>6000000)invalid();
 let bit=0;
 function read(table){
  let s='';
  for(let k=0;k<13;k++){
   if(bit>=bytes.length*8)invalid();
   s+=(bytes[bit>>3]>>(7-(bit++&7)))&1;
   if(table.has(s))return table.get(s);
  }
  invalid();
 }
 function run(color){
  let n=0,v;
  do{v=read(runs[color]);n+=v;if(n>width)invalid();}while(v>=64);
  return n;
 }
 const out=new Uint8Array(width*height);
 let prior=[];
 for(let y=0;y<height;y++){
  let x=0,color=0,idx=0;
  const changes=[];
  function emit(end,flip){
   if(end<x||end>width||changes.length>width+2)invalid();
   if(color===Number(blackIs1))out.fill(255,y*width+x,y*width+end);
   x=end;
   if(flip){changes.push(x);color^=1;}
  }
  while(x<width){
   while(idx<prior.length&&prior[idx]<=x&&(x||changes.length))idx++;
   const b=idx+((idx&1)===color?0:1);
   const mode=read(modes);
   if(mode==='pass')emit(prior[b+1]??width,false);
   else if(mode==='horizontal'){
    emit(x+run(color),true);emit(x+run(color),true);
   }else emit((prior[b]??width)+mode,true);
  }
  prior=changes;
 }
 return out;
}
export function faxJPEG(scan){
 const {bytes,width:w,height:h,blackIs1}=scan;
 const gray=decodeG4(bytes,w,h,blackIs1);
 // Focus OCR on ink clusters. Keep both copies and retain the original PDF for review.
 let left=w,right=-1,top=h,bottom=-1;
 const xs=new Uint16Array(w),ys=new Uint16Array(h);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(!gray[y*w+x]){xs[x]++;ys[y]++;}
 for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(!gray[y*w+x]&&xs[x]>=8&&ys[y]>=12){
  left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=y;
 }
 if(right<left)invalid();
 left=Math.max(0,left-45);top=Math.max(0,top-45);
 const width=Math.min(w,right+46)-left,height=Math.min(h,bottom+46)-top;
 const data=new Uint8Array(width*height*4);
 for(let i=0;i<width*height;i++){
  const v=gray[(top+Math.floor(i/width))*w+left+i%width];
  data[4*i]=data[4*i+1]=data[4*i+2]=v;data[4*i+3]=255;
 }
 return jpeg.encode({data,width,height},90).data;
}
