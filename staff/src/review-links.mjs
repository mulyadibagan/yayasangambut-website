import {createHash} from 'node:crypto';

// Only the eight bank/document pairs checked against the review register.
// Resolve at read time. Never rewrite historical notes or grant approval.
const reviewed=new Set([
  'a41500eb52e358ef30291d7f8caeec8970cad79408cd3f25c92e70f29a3649b1',
  '0bd240ae5f4304fb250df2077923bce88639d9895a0f52623a7c12f99f65e8c1',
  '648cd6e465cd08585d30a8999f1546d15b980cacba95cddcccae5d04bddea16c',
  '2a9e17f49b3f67c5a8dbf3e6dd91436f9303530a41a74c204025bd95af2b26ad',
  '2eec534d8d4610e49927b3e03dba4edc3b634d299588450658b9682c805fec8b',
  'aeeb2d942c404c87f5e3d93ebc804689b4ffba5ce080542cf6075e60aae905f4',
  'efdbc4633540953ed5cb332950b11d887b42c94307c31b93ffbb9ada69dc45f9',
  'c87a724d8707f6a86623e472aaa0f845ec086a54e3a05eda8a542a8948bd7b2f',
]);
export function reviewedMail(bankId,id,allowed=reviewed){
  return /^[a-f0-9]{16}$/.test(id)&&allowed.has(createHash('sha256').update(bankId+'|'+id).digest('hex'));
}
export function reviewLinks(note,signature,owner,allowed=reviewed){
  const {text,bankId}=note;
  if(!owner||!signature||signature!==note.signature||!note.at||typeof text!=='string')return {text};
  const known=id=>allowed.has(createHash('sha256').update(bankId+'|'+id).digest('hex'));
  if(text.startsWith('Telaah bukti 24 Des 2026 · ')){
    return {text:text.replace(/(^|\s)https:\/\/drive\.google\.com\/file\/d\/([a-f0-9]{16})\/view(?=\s|$)/g,
      (all,space,id)=>reviewedMail(bankId,id,allowed)?space+'https://mail.google.com/mail/u/0/#all/'+id:all)};
  }
  if(text.startsWith('SPM-CLS 03/YG_SPMCLS/08/2026.')){
    for(const [,id] of text.matchAll(/(?:^|\s)https:\/\/docs\.google\.com\/spreadsheets\/d\/([\w-]{20,100})\/edit(?=\s|$)/g)){
      if(known(id))return {text,sheet:'https://docs.google.com/spreadsheets/d/'+id+'/edit'};
    }
  }
  return {text};
}
