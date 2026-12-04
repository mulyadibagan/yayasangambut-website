import {cleanDocument, plainDocument, para} from './letter-content.js';

export function decreeDocument(data, number) {
  const source = data.bodyFormat === 'rich-v1' ? cleanDocument(data.bodyDoc) : plainDocument(data.body);
  const blocks = [];
  const title = 'SURAT KEPUTUSAN DIREKTUR YAYASAN GAMBUT';
  const centered = (text, bold = false, space = 6) => para(text, {align:'center', space, runs:[{text, bold}]});
  const paragraphText = block => block.type === 'paragraph' ? block.runs.map(run => run.text).join('').trim() : '';
  const body = source.blocks.filter(block => block.type !== 'paragraph' || paragraphText(block));
  if (/^(SURAT )?KEPUTUSAN DIREKTUR YAYASAN GAMBUT$/i.test(paragraphText(body[0] || {}))) {
    body.shift();
    if (/^tentang$/i.test(paragraphText(body[0] || {}))) body.shift();
    if (paragraphText(body[0] || {}).toLowerCase() === data.subject.toLowerCase()) body.shift();
  }
  blocks.push(centered(title, true, 0), centered('Nomor: ' + (number || 'Belum dialokasikan')), centered('Tentang', false, 0), centered(data.subject, true, 12));
  let roster = false;
  let table;
  for (const block of body) {
    const text = paragraphText(block);
    if (/^Nama\s+Jabatan atau bidang keahlian$/i.test(text)) { roster = true; continue; }
    if (roster && /^[ABC]\. /.test(text)) {
      table = {type:'table', border:'grid', widths:[44,56], rows:[[[para('Nama', {space:0})],[para('Jabatan atau bidang keahlian', {space:0})]]]};
      blocks.push(para(text,{runs:[{text,bold:true}]}),table);
      continue;
    }
    if (roster && table && text) {
      const match = text.match(/^(.+?)\s+(Pembina\b|Pengawas\b|Direktur\b|Staf\b|Program\b|Manajer\b|Support\b|GIS\b|Field\b|Manajemen\b|Agroforestri\b|Penelitian\b)(.*)$/);
      if (match) { table.rows.push([[para(match[1], {space:0})],[para(match[2]+match[3], {space:0})]]); continue; }
    }
    if (text) { roster = false; table = undefined; }
    if (/^(MEMUTUSKAN|Dengan Rahmat Tuhan Yang Maha Esa)$/i.test(text)) blocks.push(centered(text, text === 'MEMUTUSKAN'));
    else if (block.type === 'paragraph') {
      const clause = text.match(/^(Menimbang|Mengingat|Menetapkan|Kesatu|Pertama|Kedua|Ketiga|Keempat|Kelima)\s*:\s*(.+)$/i);
      if (clause && block.runs.length === 1 && !block.runs[0].text.includes('\n')) {
        const content = {...block, align:'left', indent:0, space:6, runs:[{...block.runs[0], text:clause[2]}]};
        blocks.push({type:'table', border:'none', widths:[21,3,76], rows:[[
          [para(clause[1], {space:6})], [para(':', {space:6})], [content]
        ]]});
      } else {
        blocks.push({...block, space:6});
      }
    } else blocks.push(block);
  }
  return {version:1,blocks};
}
