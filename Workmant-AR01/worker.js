'use strict';
chrome.action.onClicked.addListener(async()=>{
  const url=chrome.runtime.getURL('index.html');
  const opened=(await chrome.tabs.query({})).find(t=>t.url===url);
  if(opened){
    await chrome.windows.update(opened.windowId,{focused:true});
    await chrome.tabs.update(opened.id,{active:true});
  }else await chrome.tabs.create({url});
});
