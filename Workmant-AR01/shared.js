'use strict';
const PAGE=Object.freeze({pageId:'00000',page:'Workment - إدارة الأعمال'});
const destinations=GROUPS.map(g=>Object.freeze({...g,code:g.id,id:new URL(g.url).pathname.split('/')[2],...PAGE}));
function destination(code){
  const d=destinations.find(g=>g.code===code);
  if(!d)throw Error('Unknown destination. No submission allowed.');
  return d;
}
function atDestination(href){
  try{
    const url=new URL(href);
    const id=url.pathname.split('/')[2];
    return destinations.find(g=>g.allowed&&g.id===id&&route(href,g));
  }catch{return null}
}
const STORES=['https://play.google.com/store/apps/details?id=com.mebbro.workmant','https://apps.apple.com/il/app/workmant/id6743938777'];
const clean=s=>String(s||'').normalize('NFC').replace(/[\u200B\u200E\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g,'').replace(/\s+/g,' ').trim();
const route=(s,g)=>{
  try{
    const u=new URL(s);
    if(u.origin!=='https://www.facebook.com'||u.username||u.password)return '';
    const x=u.pathname.replace(/\/+$/,'')+'/';
    const home='/groups/'+g.id+'/';
    return x===home?'group':x===home+'about/'?'rules':x===home+'my_pending_content/'?'pending':'';
  }catch{return ''}
};
const linksFor=g=>({group:g.url,rules:g.url+'about/',pending:g.url+'my_pending_content/'});
function facebookURL(value){
  const u=new URL(value);
  if(u.protocol!=='https:'||u.username||u.password||u.port||
    !['www.facebook.com','facebook.com','m.facebook.com','web.facebook.com'].includes(u.hostname))return null;
  return u;
}
// Share tokens are user references only. They cannot prove group membership.
function shareLink(value){
  try{
    const match=facebookURL(value)?.pathname.match(/^\/share\/p\/([A-Za-z0-9_-]{4,120})\/?$/);
    return match?'https://www.facebook.com/share/p/'+match[1]+'/':'';
  }catch{return ''}
}
function postLink(url,g){
  try {
    const u=facebookURL(url);
    if(!u)return '';
    const p=u.pathname.split('/').filter(Boolean);
    if(p[0]!=='groups'||p[1]!==g.id)return '';
    if(p.length===2&&u.searchParams.getAll('multi_permalinks').length===1&&/^\d+$/.test(u.searchParams.get('multi_permalinks')))
      return g.url+'posts/'+u.searchParams.get('multi_permalinks')+'/';
    if(p.length!==4||!['posts','permalink','pending_posts'].includes(p[2])||!/^[a-zA-Z0-9]+$/.test(p[3]))return '';
    return 'https://www.facebook.com/'+p.join('/')+'/';
  }catch{return ''}
}
// Retain the v2 formatter for duplicate matching on campaigns that used
// the country-independent Apple URL, including older double-link posts.
const storeVariants=raw=>String(raw||'').replace(/https:\/\/apps\.apple\.com\/(?:[a-z]{2}\/)?app\/(?:workmant\/)?id6743938777\/?(?=$|[\s?&#)<>\]])/gi,STORES[1]);
function oldBody(raw) {
  let t=raw;
  for(const url of STORES){
    const part=url.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
    t=t.replace(new RegExp('\\[([^\\]\\n]*)\\]\\('+part+'\\)','gi'),'').replace(new RegExp(part+'(?:[&?][^\\s<>)]*)?','gi'),'');
  }
  return t.split(/\r?\n/).filter(row=>!/^\s*(?:[📲📱⬇️👉•🔗-]+\s*)?(?:android|iphone|ios|google play|app store|أندرويد|اندرويد|آيفون|ايفون|אנדרואיד|אייפון)\s*[-–—:]*\s*$/iu.test(row))
    .map(row=>row.trimEnd()).join('\n').replace(/\n{3,}/g,'\n\n').trim();
}

// Remove standalone store headings when rebuilding a caption with repeated or missing URLs.
const storeHeading=/^(?:(?:android|iphone|ios|google\s*play(?:\s*store)?|app\s*store|أندرويد|اندرويد|آيفون|ايفون|אנדרואיד|אייפון)[\p{P}\p{S}\s\uFE0F]*)+$/iu;
function oldCleanBody(raw){
  return oldBody(cleanMarks(raw)).split('\n').filter(line=>{
    const s=line.replace(/^[\p{P}\p{S}\s\uFE0F]+/u,'');
    return !storeHeading.test(s);
  }).join('\n').replace(/\n{3,}/g,'\n\n').trim();
}
function bodyOnly(raw){return oldCleanBody(storeVariants(raw))}
function cleanMarks(s){return String(s||'').replace(/[\u200B\u200E\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g,'')}
function appendLinks(body){
  return body?[body,'','Android — '+STORES[0],'iPhone — '+STORES[1]].join('\n'):'';
}
function v2Caption(raw){
  const text=String(raw||'').trim();
  const body=oldCleanBody(text);
  if(!body)return '';
  // Keep original wording and link placement when both bare URLs are already correct.
  if(STORES.every(u=>text.split(u).length===2&&!text.includes(']('+u)&&
    !/^[&?a-zA-Z0-9_/]/.test(text.split(u)[1])))return text;
  return appendLinks(body);
}
function makeCaption(raw){return v2Caption(storeVariants(raw))}
function checkCaption(text,lang){
  if(!text||STORES.some(u=>text.split(u).length!==2)||makeCaption(text)!==text)
    throw Error('Add a caption and check both download links.');
  const body=bodyOnly(text);
  if(lang==='Arabic'&&!/[\u0621-\u064A]/u.test(body))throw Error('Add the Arabic caption to the Arabic post.');
  if(lang==='Hebrew'&&!/[\u05D0-\u05EA]/u.test(body))throw Error('Add the Hebrew caption to the Hebrew post.');
}
function fileOK(f){
  return f&&['image/png','image/jpeg','image/webp'].includes(f.type)&&f.size>0&&f.size<=12*1024*1024;
}
const sleepFor=ms=>new Promise(done=>setTimeout(done,ms));
const historyKey='workmant.ar01.history.1';
const states=Object.freeze({pending:'Awaiting admin approval',live:'Live',skip:'Not submitted',inspect:'Check Facebook',waiting:'Remaining',tested:'Setup passed'});
const localTime=at=>new Date(at).toLocaleString('en-GB',{timeZone:'Asia/Jerusalem',hour12:false});
function rowCSV(rows){
  const quote=v=>{let s=String(v||'');if(/^\s*[=+@-]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"'};
  const list=[['Jerusalem time','Run','Page','Code','Language','Market','Group','Group URL','Result','Post URL','Details','Caption excerpt','Image name','Fingerprint','Manual share URL']];
  for(const r of rows){
    const g=destination(r.code||'AR01');
    list.push([r.at?localTime(r.at):'',r.batch||'Pilot',g.page,g.code,g.lang,g.market,g.name,g.url,states[r.state],postLink(r.link,g),r.note,r.snippet,r.file,r.key,shareLink(r.share)]);
  }
  return '\uFEFF'+list.map(row=>row.map(quote).join(',')).join('\r\n');
}
// Preserve the version 1 SHA-256 format for the same Page, group, text and image bytes.
async function fingerprint(text,bytes,g){
  const data=new TextEncoder().encode([g.id,g.pageId,clean(text),''].join('\n'));
  const both=new Uint8Array(data.length+bytes.byteLength);
  both.set(data);both.set(new Uint8Array(bytes),data.length);
  const hash=await crypto.subtle.digest('SHA-256',both);
  return [...new Uint8Array(hash)].map(x=>x.toString(16).padStart(2,'0')).join('');
}
function opening(text){
  return clean(bodyOnly(text)).replace(/^[^\p{L}\p{N}]+/u,'').slice(0,44);
}
const pilotText='منشور اختباري لإدارة الحسابات والمشاريع';
const pilotLink=destination('AR01').url+'pending_posts/00000/';
function isPilot(text){
  const norm=t=>clean(t).replace(/[^\p{L}\p{N}]/gu,'');
  return norm(text).startsWith(norm(pilotText));
}
function duplicate(rows,g,input){
  const keys=[input.fingerprint,input.normal,input.legacy,...(input.previous||[])].filter(Boolean);
  return rows.find(r=>(r.code||'AR01')===g.code&&r.state!=='skip'&&
    (keys.includes(r.key)||keys.includes(r.normal)||((r.pilot||r.link===pilotLink)&&isPilot(input.text))));
}
function visibleGroups(lang,market,search){
  const q=clean(search).toLowerCase();
  return destinations.filter(g=>(!lang||g.lang===lang)&&(!market||g.market===market)&&
    clean([g.name,g.code,g.market,g.id].join(' ')).toLowerCase().includes(q));
}
function uniqueSelection(codes){
  const s=new Set(codes);
  for(const code of s)if(!destination(code).allowed)throw Error(code+' prohibits self-promotion.');
  const groups=destinations.filter(g=>s.has(g.code));
  if(!groups.length)throw Error('Choose at least one eligible group.');
  return groups;
}
