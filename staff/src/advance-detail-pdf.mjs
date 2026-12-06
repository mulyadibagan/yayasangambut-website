import {PDFDocument, StandardFonts, breakTextIntoLines, rgb} from 'pdf-lib';

const money = new Intl.NumberFormat('id-ID');
const clean = value => String(value ?? '').replace(/[^\x20-\x7E\xA0-\xFF\n]/gu, '?');

export async function advanceDetailPdf({kind, number, project, activity, items, total, source}) {
 const pdf = await PDFDocument.create();
 const normal = await pdf.embedFont(StandardFonts.Helvetica);
 const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
 const green = rgb(0.12, 0.34, 0.26);
 const widths = [28, 265, 125, 105];
 const wrap = (value, width, font) => breakTextIntoLines(clean(value), [' ', '-'], width, line => font.widthOfTextAtSize(line, 9));
 let page, y;
 function row(values, header = false) {
  const font = header ? bold : normal;
  const lines = values.map((value, index) =>
   wrap(value, widths[index] - 12, font));
  const height = Math.max(...lines.map(column => column.length), 1) * 12 + 12;
  if(y - height < 42) startPage();
  let x = 36;
  for(const [index, width] of widths.entries()) {
   page.drawRectangle({x, y:y-height, width, height, borderWidth:.5, borderColor:rgb(.8,.84,.82),
    ...(header ? {color:rgb(.92,.96,.94)} : {})});
   for(const [n, line] of lines[index].entries())
    page.drawText(line, {x:x+6, y:y-14-n*12, font, size:9});
   x += width;
  }
  y -= height;
 }
 function startPage() {
  page = pdf.addPage([595.28, 841.89]);
  y = 804;
  page.drawText('YAYASAN GAMBUT', {x:36,y,font:bold,size:11,color:green});
  page.drawText('Rincian '+kind, {x:36,y:y-25,font:bold,size:17,color:green});
  y -= 45;
  for(const text of [number, project, activity, source]) {
   for(const line of wrap(text, 523, normal)) {
    page.drawText(line, {x:36,y,font:normal,size:9});
    y -= 12;
   }
  }
  y -= 8;
  row(['No.','Rincian','Perhitungan','Jumlah (Rp)'], true);
 }
 pdf.setTitle('Rincian '+kind+' '+clean(number));
 startPage();
 for(const [index,item] of items.entries()) {
  const factors = [item.quantity, item.times, item.days, item.rate].filter(value => value != null);
  const description = [item.activity_code, item.description, item.date, item.receipt_no && 'Kuitansi '+item.receipt_no].filter(Boolean).join(' | ');
  row([index+1,description,factors.map(value=>money.format(value)).join(' x '),money.format(item.subtotal)]);
 }
 row(['','Total','',money.format(total)],true);
 return pdf.save();
}
