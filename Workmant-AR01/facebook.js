'use strict';
// This content script is inert until the extension's own dashboard sends a command.
// Each document accepts at most one preparation and one submission.
(()=>{
  const group=atDestination(location.href);
  if(window!==window.top||!group)return;
  const key=crypto.randomUUID();
  let prepared=null,consumed=false,started=false;
  const all=(node,sel)=>Array.from(node.querySelectorAll(sel));
  const shown=e=>!!e&&e.isConnected&&e.getClientRects().length>0&&getComputedStyle(e).visibility!=='hidden';
  const text=e=>clean(e?.innerText);
  const label=e=>clean(e?.getAttribute('aria-label')||e?.innerText);
  const enabled=b=>shown(b)&&b.getAttribute('aria-disabled')!=='true'&&!b.disabled&&!b.closest('[inert]');
  const buttons=node=>all(node,'[role="button"],button').filter(shown);
  const exact=(node,regex)=>buttons(node).filter(b=>regex.test(label(b)));
  const fail=(s,kind='pause')=>{throw Object.assign(Error(s),{kind})};
  const pathIs=wanted=>{if(route(location.href,group)!==wanted)fail('The selected Facebook destination changed.')};
  const signals=()=>all(document,'[role="alert"],[role="status"],[role="alertdialog"]').filter(shown);
  const warning=/temporarily blocked|reached (?:the |your )?(?:daily |posting |group )?limit|approaching (?:the |your )?(?:posting )?limit|slow down|we limit how often|too many posts|account restricted|you.re temporarily restricted|חרגת מהמגבלה|הגבלנו|لقد وصلت إلى الحد|عدد كبير جدا|try again later|you can.t post|you are restricted|we restrict certain activity|posting is paused|you.ve been suspended|verify your identity|confirm your identity|security check|تم حظرك مؤقت|محاولة مرة أخرى لاحق|نحد من عدد المرات|التحقق من هويتك|لا يمكنك النشر|تم تقييد|נחסמת זמנית|לא ניתן לפרסם/iu;
  const ban=/\bno (?:self[ -]?)?promotions?\b|\bno (?:advertis(?:ing|ements?)|ads|external links|links)\b|(?:promotions?|advertisements?|advertising|ads|links) (?:are |is )?(?:not allowed|forbidden|prohibited|banned)|do not (?:promote|advertise|post links)|(?:يمنع|ممنوع|غير مسموح|عدم نشر|حظر).{0,40}(?:ترويج|إعلانات|اعلانات|الإعلان|الاعلان|روابط|اعلان|إعلان)|(?:نشر الروابط|الإعلانات|الاعلانات|الترويج).{0,15}(?:ممنوع|غير مسموح)|(?:אסור|אין|ללא).{0,24}(?:פרסום|פרסומות|לפרסם|קישורים)/iu;
  const conditional=/(?:ads|advertising|promotions?|self[ -]promotion|links) (?:are )?(?:only|require|must|once)|(?:one|1) (?:ad|post) (?:a|per) (?:week|day|month)|(?:إعلانات|اعلانات|الإعلان|الاعلان).{0,20}(?:فقط|بإذن|بموافقة)|פרסום.{0,22}(?:בלבד|באישור|פעם)/iu;
  function checkRules(body,source='About'){
    const s=clean(body);
    if(ban.test(s))fail(source+' shows a promotion or link restriction. Review the group rules.','excluded');
    if(conditional.test(s))fail(source+' shows a possible advertising condition or frequency limit. Review it manually.','excluded');
  }
  function checkBarriers(){
    const alerts=[...signals(),...all(document,'[role="dialog"] h2,[role="dialog"] [role="heading"],h1')].filter(shown);
    if(alerts.some(e=>warning.test(text(e)))||all(document,'iframe[title*="captcha" i],iframe[src*="captcha" i]').some(shown))
      fail('Facebook displayed a restriction or a verification request. Check Facebook manually.');
  }
  async function waitUntil(get,ms,why){
    const until=Date.now()+ms;
    do{checkBarriers();const x=get();if(x)return x;await sleepFor(200)}while(Date.now()<until);
    fail(typeof why==='function'?why():why);
  }
  function pageHref(link){
    try{
      const u=new URL(link.href);
      return u.origin==='https://www.facebook.com'&&(
        (u.pathname==='/profile.php'&&u.searchParams.get('id')===group.pageId)||
        u.pathname.replace(/\/$/,'')==='/groups/'+group.id+'/user/'+group.pageId||
        u.pathname.replace(/\/$/,'')==='/'+group.pageId);
    }catch{return false}
  }
  function groupTitle(){
    const norm=s=>clean(s).toLowerCase().replace(/&/g,'and').replace(/[^\p{L}\p{N}]/gu,'');
    return all(document,'h1,[role="heading"][aria-level="1"]').filter(shown).some(h=>norm(text(h))===norm(group.name));
  }
  async function inspectRules(){
    pathIs('rules');
    await waitUntil(()=>groupTitle()&&all(document,'h2,[role="heading"]').some(h=>shown(h)&&/^(?:About this group|حول هذه المجموعة|حول المجموعة|אודות קבוצה זו)$/iu.test(text(h))),26000,'Cannot verify the group About page. Check your login and Facebook language.');
    await sleepFor(600);
    checkBarriers();
    checkRules(document.body.innerText);
    pathIs('rules');return {checked:true};
  }
  const writerLabel=/^(?:write something|(?:write|create) (?:a )?(?:public )?post|اكتب ش(?:يئ|يء)(?:ا|ً)*|كتابة (?:شيء|منشور)|إنشاء منشور|כתבו משהו|כתוב משהו|לכתוב משהו|יצירת פוסט)[.…\s]*$/iu;
  const writerButtons=()=>buttons(document).filter(b=>!b.closest('[role="dialog"],article,[role="article"],[contenteditable="true"]')&&
    (writerLabel.test(label(b))||writerLabel.test(text(b))));
  function pageIdentity(a){
    if(!pageHref(a))return false;
    const names=[label(a),text(a),a.getAttribute('title'),a.querySelector('img[alt]')?.getAttribute('alt')];
    return names.some(name=>clean(name).includes(clean(group.page)));
  }
  function otherProfile(a){
    if(pageHref(a))return false;
    try{
      const u=new URL(a.href);
      return u.origin==='https://www.facebook.com'&&(
        /^\/(?:groups\/[^/]+\/user\/\d+|\d+)\/?$/.test(u.pathname)||
        (u.pathname==='/profile.php'&&u.searchParams.has('id')));
    }catch{return false}
  }
  function besidePage(b){
    // Facebook sometimes inserts layout wrappers between the Page avatar
    // and the writing prompt. Stop before reaching unrelated feed content.
    let parent=b;
    for(let i=0;i<6&&parent.parentElement;i++){
      parent=parent.parentElement;
      if(parent.matches('main,[role="main"],[role="feed"],body')||text(parent).length>900||
         parent.querySelector('[role="feed"],[role="article"],article'))break;
      const links=all(parent,'a[href]').filter(shown);
      if(links.some(otherProfile))return false;
      if(links.some(pageIdentity))return true;
    }
    return false;
  }
  function writer(){
    const verified=writerButtons().filter(besidePage);
    return verified.length===1?verified[0]:null;
  }
  function writerProblem(){
    if(!groupTitle())return 'The group title could not be verified. Open the group and confirm the name and access.';
    const buttons=writerButtons();
    if(!buttons.length)return 'Facebook did not show a recognized posting box. Open the group and check whether your Page can create posts.';
    if(buttons.filter(besidePage).length>1)return 'More than one posting box was visible. Open the group and check the composer.';
    return 'Could not verify the Workment Page next to the posting box. Open the group and confirm which Page is selected.';
  }
  const digits=s=>s.replace(/[٠-٩]/g,n=>String('٠١٢٣٤٥٦٧٨٩'.indexOf(n)));
  function countPending(){
    const manage=all(document,'a[href]').find(a=>shown(a)&&route(a.href,group)==='pending');
    if(!manage)return null;
    let e=manage;
    for(let i=0;i<6&&e?.parentElement;i++){
      e=e.parentElement;
      const s=digits(text(e));
      if(s.length>800)break;
      let m=s.match(/(?:Pending admin approval|في انتظار موافقة المسؤول|بانتظار موافقة المسؤول)\s*([0-9]+)/i)||s.match(/(\d+)\s*(?:posts?|منشورات|منشور)/i);
      if(m)return Number(m[1]);
    }
    // The link is present but a count could not be read. Inspect the queue itself.
    return -1;
  }
  // A participant review applies to this group only. A post pending admin
  // approval is a different notice. Never click "Cancel review".
  function participantReview(){
    const outsidePosts=el=>shown(el)&&!el.closest('[role="article"],article,[role="feed"],[contenteditable="true"]');
    const title=/^(?:your review is still pending|لا تزال مراجعتك (?:معلقة|قيد الانتظار)|المراجعة لا تزال معلقة|הבדיקה שלך עדיין בהמתנה)[.!]?$/iu;
    if(all(document,'h1,h2,h3,h4,[role="heading"],strong').some(el=>outsidePosts(el)&&title.test(text(el))))return true;
    // Some versions render the whole participant notice as plain text.
    if(route(location.href,group)==='pending'&&/your review is still pending.{0,100}admins review new participants.{0,140}cancel review/iu.test(text(document.body).slice(0,1600)))return true;
    return exact(document,/^(?:cancel review|إلغاء المراجعة|ביטול הבדיקה)$/iu).some(b=>{
      if(!outsidePosts(b))return false;
      let parent=b;
      for(let i=0;i<10&&parent.parentElement;i++){
        parent=parent.parentElement;
        if(text(parent).length>750)break;
        if(/your review is still pending|admins review new participants|لا تزال مراجعتك معلقة|הבדיקה שלך עדיין בהמתנה/iu.test(text(parent)))return true;
      }
      return false;
    });
  }
  function checkReview(){
    if(participantReview())fail('This group is still reviewing your Page. Wait for approval before posting here.','groupReview');
  }
  async function scanGroup(){
    pathIs('group');
    await waitUntil(()=>{checkReview();return groupTitle()&&writer()},26000,writerProblem);
    await sleepFor(350);
    pathIs('group');checkBarriers();
    const top=writer()?.parentElement?.parentElement;
    if(!top||warning.test(text(top)))fail('The group composer is unavailable or restricted.');
    checkReview();
    // Inspect rule text in visible pinned notices, leaving unrelated feed posts alone.
    for(const article of all(document,'[role="article"],article').filter(shown)){
      const headline=text(article).slice(0,180);
      if(/pinned (?:by|post|announcement)|منشور مثبت|تم تثبيت|פוסט נעוץ|פוסט מוצמד/iu.test(headline))
        checkRules(text(article),'A pinned post');
    }
    return {pending:countPending()};
  }
  function pendingCards(){
    const cards=new Map();
    for(const a of all(document,'a[href]')){
      if(!shown(a)||!pageHref(a)||text(a)!==clean(group.page))continue;
      const heading=a.closest('h2,h3,h4,[role="heading"]');
      if(!heading)continue;
      const article=a.closest('[role="article"],article');
      const root=article||heading;
      const url=article&&directLink(article);
      // Count one card even if its avatar, byline and menu repeat the Page link.
      cards.set(url&&url.includes('/pending_posts/')?url:root,{anchor:a,article});
    }
    return Array.from(cards.values());
  }
  function pendingTotal(){
    const totals=all(document,'h1,h2,h3,h4,[role="heading"]').filter(shown).map(h=>
      digits(text(h)).match(/^(?:pending|قيد الانتظار|معلقة|בהמתנה)\s*[·:•(]?\s*(\d+)\)?$/iu));
    return Math.max(-1,...totals.filter(Boolean).map(m=>Number(m[1])));
  }
  async function scanPending(msg){
    pathIs('pending');
    const empty=()=>/(?:you (?:have no|don.t have any) (?:pending posts|posts pending|posts awaiting)|no posts (?:are )?(?:pending|awaiting) (?:admin )?approval|لا توجد (?:أي )?منشورات (?:معلقة|قيد الانتظار)|אין (?:לך )?פוסטים שממתינים לאישור)/iu.test(clean(document.body.innerText));
    const snippet=opening(msg.text);
    const startedAt=Date.now();
    let expected=msg.expected,seen=0,stable=false,foundList=false,firstRead=0;
    for(;;){
      pathIs('pending');checkBarriers();checkReview();
      const total=pendingTotal();
      expected=Math.max(expected,total);
      const cards=pendingCards();
      const main=cards[0]?.anchor.closest('[role="main"],main')||document.querySelector('[role="main"],main')||document.body;
      const loading=all(main,'[role="progressbar"],[aria-busy="true"]').some(shown);
      const roots=new Set([main,...cards.map(c=>c.article||c.anchor.closest('[role="main"],main')||main)]);
      if(snippet&&[...roots].some(root=>text(root).includes(snippet)))
        fail('A pending post already has this opening text. Check Manage posts before starting a new submission.','excluded');
      for(const {article} of cards){
        if(!article)continue;
        const clipped=cleanMarks(article.innerText).split('\n').flatMap(line=>{
          const m=line.match(/(.+?)(?:…|\.\.\.)\s*(?:see more|عرض المزيد|הצג עוד)?\s*$/iu);
          return m?[clean(m[1]).replace(/^[^\p{L}\p{N}]+/u,'')]:[];
        });
        if(clipped.some(line=>line.length>=8&&snippet.startsWith(line)))
          fail('A pending post has a similar shortened caption. Check it in Manage posts.','pendingList');
      }
      if(!loading&&!cards.length&&expected<=0&&empty())return {seen:0};
      if(cards.length||total>=0||empty())foundList=true;
      if(foundList&&!firstRead)firstRead=Date.now();
      seen=cards.length;
      // Require the full set to be readable at once, even on a virtualized list.
      const complete=expected>0&&seen===expected&&!loading&&cards.every(({article,anchor})=>{
        const body=text(article||anchor.closest('[role="main"],main')||main);
        return body.replace(clean(group.page),'').trim().length>0;
      });
      if(complete&&stable)return {seen};
      stable=complete;
      if(Date.now()-startedAt>=18000||(firstRead&&Date.now()-firstRead>=9000))break;
      if(!complete)cards.at(-1)?.anchor.scrollIntoView({block:'start'});
      await sleepFor(complete?400:600);
    }
    if(!foundList)fail('Could not verify the pending page. Check your Facebook login and access to this group.');
    const count=expected>0&&seen<expected?' Read '+seen+' of '+expected+'.':'';
    fail('Could not verify all earlier pending posts.'+count+' Review them in Manage posts.','pendingList');
  }
  const postRE=/^(?:Post|نشر|פרסום|פרסם)$/iu;
  const composerRE=/^(?:Create (?:a )?post|إنشاء منشور|انشاء منشور|יצירת פוסט)$/iu;
  function activeDialog(){
    const editors=all(document,'[role="dialog"] [role="textbox"][contenteditable="true"]').filter(shown);
    if(editors.length!==1)return null;
    const editor=editors[0],box=editor.closest('[role="dialog"]');
    if(!all(box,'h2,[role="heading"]').some(h=>shown(h)&&composerRE.test(text(h))))return null;
    const links=all(box,'a[href]').filter(a=>shown(a)&&!editor.contains(a));
    if(!links.some(pageIdentity))return null;
    const post=exact(box,postRE);
    if(post.length!==1)return null;
    return {box,editor,post:post[0]};
  }
  function checkDialog(d){
    pathIs('group');checkBarriers();
    if(!d||!shown(d.box)||!shown(d.editor))fail('Cannot verify the Page and post composer. Nothing was sent.');
    const head=clean(d.box.innerText.split(d.editor.innerText.trim()||'\u0000')[0]);
    if(warning.test(head)||ban.test(head))fail('Facebook shows a restriction in the composer.');
    if(!head.includes(clean(group.page))||!/(?:public group|مجموعة عامة|קבוצה ציבורית)/i.test(head))
      fail('Could not verify the Page name and public group audience.');
    if(/(?:\d+\s+(?:more )?groups|مجموعات أخرى|קבוצות נוספות)/i.test(head))fail('Multiple destinations detected.');
  }
  const previews=box=>all(box,'img').filter(im=>shown(im)&&im.complete&&im.naturalWidth>0&&im.naturalHeight>0&&
    (im.src.startsWith('blob:')||im.src.startsWith('data:image/')||im.getBoundingClientRect().width>=90)&&
    Math.max(im.getBoundingClientRect().width,im.getBoundingClientRect().height)>=75);
  async function openEmpty(m){
    const info=await scanGroup();
    if(!m.check&&info.pending!==m.previous)fail('The pending list changed during the check. Review it before posting here.','pendingList');
    const b=writer();
    if(!b||!enabled(b)||all(document,'[role="dialog"]').some(shown))fail('Close any other Facebook dialog and check the posting identity.');
    b.click();
    const d=await waitUntil(activeDialog,19000,'Unable to verify the Create post dialog and Workment author. Check the open tab.');
    checkDialog(d);
    if(text(d.editor)||enabled(d.post)||previews(d.box).length||d.box.querySelector('video'))
      fail('There is already a draft or attachment in the composer. It was left untouched.');
    const inputs=all(d.box,'input[type="file"]').filter(i=>!i.disabled&&(!i.accept||/image/i.test(i.accept)));
    if(inputs.length!==1)fail('No single photo input found. Facebook may have changed the composer.');
    return {...d,photo:inputs[0],previous:info.pending};
  }
  function mediaFile(pic){
    const m=/^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(pic?.data||'');
    if(!m)fail('Unsupported image. Choose a JPEG, WebP or PNG.');
    const raw=atob(m[2]), bytes=new Uint8Array(raw.length);
    for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);
    const f=new File([bytes],pic.name,{type:m[1]});
    if(!fileOK(f))fail('Invalid photo or file over the 12 MB limit.');
    return f;
  }
  function readyMedia(d){
    if(!d||!enabled(d.post)||previews(d.box).length!==1)return false;
    if(all(d.box,'[role="progressbar"],[aria-busy="true"],video').some(shown))return false;
    const outside=clean(d.box.innerText.replace(d.editor.innerText,''));
    if(/upload failed|couldn.t upload|uploading|processing photo|try again|فشل التحميل|جار[ٍي] التحميل|تعذر التحميل|שגיאה בהעלאה/i.test(outside))return false;
    return true;
  }
  async function prepare(m){
    if(started)fail('This tab has already been used.');
    started=true;
    if(!m.check)checkCaption(m.text,group.lang);
    if(!m.check&&ownVisiblePost(m.text))fail('This Page already has a visible post with the same opening. Review the group.','excluded');
    const d=await openEmpty(m);
    if(m.check){
      const close=exact(d.box,/^(?:Close composer dialog|إغلاق مربع حوار إنشاء المنشور|סגירת חלון יצירת הפוסט)$/i);
      if(close.length===1&&!text(d.editor)&&!enabled(d.post))close[0].click();
      return {tested:true,previous:d.previous};
    }
    const f=mediaFile(m.image);
    if(await fingerprint(m.text,await f.arrayBuffer(),group)!==m.fingerprint)fail('The chosen file or caption changed.');
    checkDialog(activeDialog());
    if(text(d.editor)||!d.photo.isConnected)fail('The composer changed before filling.');
    const photos=new DataTransfer();photos.items.add(f);
    d.photo.files=photos.files;
    d.photo.dispatchEvent(new Event('input',{bubbles:true}));
    d.photo.dispatchEvent(new Event('change',{bubbles:true}));
    await waitUntil(()=>{const box=activeDialog()?.box;return box&&previews(box).length===1},45000,'Photo preview was not confirmed. The draft was not posted.');
    const current=activeDialog();checkDialog(current);
    if(text(current.editor))fail('A caption already exists. Inspect the open draft.');
    current.editor.focus();
    const dt=new DataTransfer();dt.setData('text/plain',m.text);
    current.editor.dispatchEvent(new ClipboardEvent('paste',{clipboardData:dt,bubbles:true,cancelable:true,composed:true}));
    await sleepFor(450);
    if(!text(current.editor)&&current.editor===document.activeElement&&current.editor.isConnected)
      document.execCommand('insertText',false,m.text);
    await waitUntil(()=>text(activeDialog()?.editor)===clean(m.text),5500,'The draft text differs from the caption. No Post click was made.');
    const ready=()=>{const a=activeDialog();return readyMedia(a)&&text(a.editor)===clean(m.text)&&a};
    await waitUntil(ready,45000,'Upload incomplete or Post is unavailable. Inspect the group.');
    await sleepFor(1100);
    const final=ready();checkDialog(final);
    prepared={box:final.box,value:m.text,photo:previews(final.box)[0].src,run:m.run,previous:d.previous};
    return {prepared:true};
  }

  function directLink(root){
    return all(root,'a[href]').map(a=>postLink(a.href,group)).find(Boolean)||'';
  }
  // The approval notice may be below the photo, outside any alert role.
  // Count the paired title and reason before and after the single Post click.
  function pendingBanners(){
    const copy=clean(document.body.innerText);
    return (copy.match(/your post is pending[.! ]+your post is (?:awaiting|waiting for) (?:admin|moderator) approval\b|منشورك (?:قيد الانتظار|معلق).{0,40}(?:بانتظار|في انتظار) موافقة المسؤول|הפוסט שלך ממתין.{0,40}לאישור (?:מנהל|המנהל)/giu)||[]).length;
  }
  const postingProblem=/failed|couldn.t (?:share|post|publish|submit)|could not (?:share|post|publish|submit)|not (?:posted|published|submitted)|wasn.t (?:posted|published|submitted)|something went wrong|try again|unable to post|error (?:sharing|publishing|posting)|post (?:has been |was )?(?:removed|declined|rejected)|against (?:our |the )?(?:community standards|rules)|تعذر (?:النشر|نشر|إرسال)|لم يتم (?:نشر|إرسال)|حدث خطأ|فشل النشر|حاول مرة أخرى|לא (?:ניתן היה לפרסם|פורסם|נשלח)|משהו השתבש|אירעה שגיאה|הפרסום נכשל/iu;
  const noticeSelector='[role="alert"],[role="alertdialog"],[role="status"],[aria-live="assertive"],[aria-live="polite"]';
  const announcements=()=>[...new Set([...signals(),...all(document,'[aria-live="assertive"],[aria-live="polite"]').filter(el=>
    shown(el)&&!el.closest('[role="feed"],[role="article"],article,[contenteditable="true"]')&&text(el).length<=650)])];
  function readNotices(earlier){
    const latest=announcements().map(el=>({el,s:text(el)})).filter(({s})=>s&&!earlier.has(s));
    if(latest.some(({s})=>warning.test(s)||postingProblem.test(s)))
      return {state:'inspect',halt:true,note:'Facebook reported a problem after the click. Check the group and account before continuing.',link:''};
    for(const {el,s} of latest){
      const link=directLink(el);
      if(link.includes('/pending_posts/'))return {state:'pending',link,note:'Facebook provided a pending post link.'};
      if(/(?:^your post is pending(?:[.! ]|$)|pending (?:admin |moderator )?approval|awaiting (?:admin )?approval|submitted (?:your post )?for (?:admin )?(?:approval|review)|sent (?:to .*? )?for (?:approval|review)|needs? (?:to be approved|admin approval)|بانتظار الموافقة|في انتظار موافقة|قيد المراجعة|للمراجعة من قبل|للموافقة عليه|(?:تم )?إرسال منشورك (?:للمراجعة|للموافقة)|ממתין לאישור|נשלח (?:לאישור|לבדיקה)|הפוסט שלך ממתין לבדיקה)/iu.test(s))
        return {state:'pending',note:'Facebook reported a new submission for review.',link};
      if(/(?:your post (?:is (?:now )?(?:live|published)|has been (?:published|posted to the group)|was (?:published|posted to the group))|post (?:has been )?published|^posted (?:to (?:the |this )?group|successfully)[.! ]*(?:view post)?$|تم نشر منشورك|تم نشر المنشور|تم النشر بنجاح|הפוסט שלך פורסם|הפוסט פורסם בהצלחה)/iu.test(s))
        return {state:'live',note:'Facebook confirmed publication.',link};
    }
  }
  // Remember short-lived notifications even when a background timer fires late.
  function watchNotices(earlier){
    let remembered,observer;
    function read(){
      if(remembered?.halt)return remembered;
      const next=readNotices(earlier);
      if(next&&(!remembered||next.halt||next.link))remembered=next;
      return remembered;
    }
    if(typeof MutationObserver==='function'){
      observer=new MutationObserver(changes=>{
        if(changes.some(({target,addedNodes})=>{
          const host=target.nodeType===1?target:target.parentElement;
          return host?.closest(noticeSelector)||Array.from(addedNodes).some(n=>
            n.nodeType===1&&(n.matches(noticeSelector)||n.querySelector(noticeSelector)));
        }))read();
      });
      observer.observe(document.body,{childList:true,subtree:true,characterData:true});
    }
    return {read,stop:()=>observer?.disconnect()};
  }
  function pendingResult(initial,oldBanners){
    if(!activeDialog()){
      if(route(location.href,group)==='group'&&pendingBanners()>oldBanners)
        return {state:'pending',note:'Facebook displayed “Your post is pending” and confirmed admin review.',link:''};
      const after=countPending();
      if(initial!==null&&initial>=0&&after!==null&&after===initial+1)
        return {state:'pending',note:'The Page’s pending count increased from '+initial+' to '+after+'.',link:''};
    }
  }
  function ownVisiblePost(value,verify=false){
    const prefix=verify?clean(bodyOnly(value)):opening(value);
    if(!prefix)return '';
    const anchors=all(document,'a[href]').filter(a=>shown(a)&&pageHref(a)&&text(a)===clean(group.page)&&a.closest('h2,h3,h4,[role="heading"]'));
    for(const a of anchors){
      let el=a;
      for(let n=0;n<11&&el.parentElement;n++){
        el=el.parentElement;
        if(el.matches('main,[role="main"],[role="feed"],body'))break;
        if(all(el,'h2,h3,h4,[role="heading"]').length>4)break;
        if(text(el).includes(prefix)){
          if(verify&&!STORES.every(u=>text(el).includes(u)))continue;
          const urls=[...new Set(all(el,'a[href]').map(a=>postLink(a.href,group)).filter(Boolean))];
          if(urls.length>1)break;
          if(urls.length===1)return urls[0];
        }
      }
    }
    return '';
  }
  // One isolated card, one Page byline and one destination-specific URL.
  // Truncated text and collapsed store URLs can still leave a long, unique
  // caption excerpt. Never promote an opaque share token to evidence.
  const words=s=>clean(s).normalize('NFKC').replace(/[^\p{L}\p{N}]/gu,'').toLowerCase();
  function matchedCard(value,pending,exclude=[]){
    const prefix=words(bodyOnly(value)).slice(0,72);
    if(prefix.length<38)return '';
    const hits=new Set();
    const authors=all(document,'a[href]').filter(a=>shown(a)&&pageHref(a)&&
      words(label(a)).includes(words(group.page))&&a.closest('h2,h3,h4,[role="heading"],strong'));
    for(const a of authors){
      const card=a.closest('[role="article"],article,[data-pagelet^="FeedUnit_"]');
      if(!card||!shown(card)||card.closest('[role="dialog"],[contenteditable="true"]'))continue;
      const headings=all(card,'h2 a[href],h3 a[href],h4 a[href],[role="heading"] a[href]');
      if(headings.length&&!pageHref(headings[0]))continue;
      const copy=text(card);
      const message=card.querySelector('[data-ad-preview="message"],[data-ad-comet-preview="message"]');
      if(!words(message?text(message):copy).includes(prefix))continue;
      if(!pending&&/pending (?:admin )?approval|your post is pending|awaiting (?:admin )?approval|بانتظار الموافقة|قيد المراجعة|ממתין לאישור/iu.test(copy))continue;
      const links=[...new Set(all(card,'a[href]').filter(shown).map(l=>postLink(l.href,group)).filter(Boolean))];
      if(links.length!==1||links[0].includes('/pending_posts/')!==pending||exclude.includes(links[0]))continue;
      hits.add(links[0]);
    }
    return hits.size===1?[...hits][0]:'';
  }
  async function findPost(m){
    const pending=m.where==='pending',until=Date.now()+6500;
    do{
      pathIs(pending?'pending':'group');checkBarriers();
      if(!pending&&participantReview())fail('Facebook is reviewing this Page. Check the group before continuing.');
      const link=matchedCard(m.text,pending,m.exclude||[]);
      if(link)return {link};
      await sleepFor(400);
    }while(Date.now()<until);
    pathIs(pending?'pending':'group');checkBarriers();
    return {link:'',manage:!pending&&countPending()!==null};
  }
  async function lookup(m){
    pathIs('pending');
    const until=Date.now()+7500;
    do{
      pathIs('pending');checkBarriers();
      const candidate=matchedCard(m.text,true)||ownVisiblePost(m.text,m.verify===true);
      if(candidate.includes('/pending_posts/'))return {link:candidate};
      await sleepFor(400);
    }while(Date.now()<until);
    pathIs('pending');checkBarriers();
    return {link:''};
  }
  async function submit(m){
    if(!prepared||prepared.run!==m.run||consumed)fail('There is no matching unsubmitted draft.');
    const d=activeDialog();checkDialog(d);
    if(participantReview())fail('A participant review notice appeared while composing. Check the draft before continuing.');
    const p=prepared;
    if(d.box!==p.box||!readyMedia(d)||text(d.editor)!==clean(p.value)||previews(d.box)[0].src!==p.photo)
      fail('The prepared draft changed. No Post click was made.');
    if(ownVisiblePost(p.value))fail('A matching post by the Page is already visible. Check Facebook.');
    if(matchedCard(p.value,false))fail('A matching post by the Page is already visible. Check Facebook.');
    p.previousLinks=[...new Set(all(document,'a[href]').map(a=>postLink(a.href,group)).filter(Boolean))];
    const earlier=new Set(announcements().map(text));
    const oldBanners=pendingBanners();
    const notices=watchNotices(earlier);
    try{
      consumed=true;
      d.post.click(); // The only submission click. Never retried, including after errors.
      return await awaitResult(p,notices,oldBanners);
    }finally{notices.stop()}
  }
  async function awaitResult(p,notices,oldBanners){
    const until=Date.now()+33000;
    for(;;){
      pathIs('group');checkBarriers();
      const result=notices.read()||pendingResult(p.previous,oldBanners);
      if(result){
        if(result.state!=='inspect'&&!result.link){
          // Facebook may render the matching card slightly after the success alert.
          for(let i=0;i<(result.state==='live'?8:2);i++){
            if(route(location.href,group)!=='group')break;
            const url=!activeDialog()&&ownVisiblePost(p.value);
            if(url&&url.includes('/pending_posts/')===(result.state==='pending')){result.link=url;break}
            if(notices.read()?.halt||signals().some(e=>warning.test(text(e)))){
              result.halt=true;result.note+=' Facebook also displayed a restriction. Check the account.';break;
            }
            await sleepFor(400);
          }
        }
        if(result.state!=='inspect'&&notices.read()?.halt&&!result.halt){
          result.halt=true;result.note+=' Facebook also reported a problem. Review the account.';
        }
        return result;
      }
      if(!activeDialog()&&!shown(p.box)){
        const link=matchedCard(p.value,true,p.previousLinks)||matchedCard(p.value,false,p.previousLinks);
        if(link&&p.previousLinks.includes(link)){
          if(Date.now()>=until)break;
          await sleepFor(300);continue;
        }
        if(link.includes('/pending_posts/'))return {state:'pending',link,note:'Facebook assigned a pending link to the Page’s new submission.'};
        if(link)return {state:'live',link,note:'Found the Page’s matching new post with a group permalink.'};
      }
      if(Date.now()>=until)break;
      await sleepFor(300);
    }
    // A closed composer is never proof of publication. Only advance if this
    // is still the same group, the same Page and a usable, unobstructed writer.
    const b=writer(),area=b?.parentElement?.parentElement;
    const clear=!shown(p.box)&&!all(document,'[role="dialog"],[role="alertdialog"],dialog[open]').some(shown)&&
      !activeDialog()&&groupTitle()&&!!area&&enabled(b)&&!warning.test(text(area))&&!postingProblem.test(text(area));
    const note=clear?'One click. Facebook closed the composer without confirming. Check pending and published posts. No automatic retry.':
      'One click. The composer may still be open or the group or Page changed. Check Facebook before continuing. No automatic retry.';
    return {state:'inspect',link:'',note,previousLinks:p.previousLinks,closedWithoutReceipt:clear,canLookUp:clear&&countPending()!==null,halt:!clear};
  }
  let working=false;
  chrome.runtime.onMessage.addListener((m,sender,respond)=>{
    if(sender.id!==chrome.runtime.id||sender.url!==chrome.runtime.getURL('index.html'))return;
    if(m.cmd==='ping'){respond({route:route(location.href,group),code:group.code,key});return}
    if(working||m.code!==group.code||key!==m.key||!route(location.href,group)){respond({ok:false,clicked:consumed,error:'Tab or destination changed.'});return}
    const jobs={rules:inspectRules,scan:scanGroup,pending:scanPending,lookup,findPost,prepare,submit};
    if(!Object.hasOwn(jobs,m.cmd))return;
    working=true;
    (async()=>{
      try{const value=await jobs[m.cmd](m);respond({ok:true,value})}
      catch(e){respond({ok:false,kind:e.kind||'pause',error:e.message||'Could not read the Facebook controls.',clicked:consumed})}
      finally{working=false}
    })();
    return true;
  });
})();
