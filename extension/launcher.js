(() => {
  globalThis.einerLauncherCleanup?.();
  const id = "einer-page-launcher-" + chrome.runtime.id;
  document.getElementById(id)?.remove();
  const host = document.createElement("div");
  host.id = id;
  host.style.cssText = "all:initial!important;position:fixed!important;top:16px!important;right:16px!important;z-index:2147483647!important;display:none!important;";
  const root = host.attachShadow({mode:"closed"});
  const style = document.createElement("style");
  style.textContent = `
    *{box-sizing:border-box} [hidden]{display:none!important}
    .launch{display:flex;align-items:center;justify-content:center;gap:10px;width:44px;height:44px;margin-left:auto;border:0;border-radius:50%;padding:0;background:#205443;color:white;touch-action:none;user-select:none;cursor:pointer;box-shadow:0 2px 8px #0003;transition:width .25s ease,border-radius .25s ease;font:600 13px/1.3 system-ui;overflow:hidden;white-space:nowrap}
    .launch.expanded{width:min(300px,calc(100vw - 32px));border-radius:16px;padding:0 14px}
    .plus{display:grid;place-items:center;width:18px;height:18px;flex:none}
    .plus::before,.plus::after{content:"";grid-area:1/1;width:18px;height:2px;border-radius:1px;background:currentColor;pointer-events:none}
    .plus::after{transform:rotate(90deg)}
    .launch.saved .plus{transform:rotate(45deg)}
    .launch:disabled{cursor:wait;opacity:.65}
    .label:empty{display:none}
    .history{width:min(300px,calc(100vw - 32px));margin-top:8px;padding:12px;border:1px solid #d6ded4;border-radius:12px;background:#fafbf6;color:#172922;box-shadow:0 3px 15px #0002;font:13px/1.4 system-ui;max-height:min(320px,60vh);overflow:auto}
    summary{cursor:pointer;font-weight:650}ol{margin:8px 0 0;padding:0;list-style:none}li{padding:9px 0;border-top:1px solid #d6ded4;overflow-wrap:anywhere}a{color:#205443}small{display:block;color:#53645b;font-size:11px;margin-top:3px}
    .feedback{position:absolute;right:0;top:48px;width:max-content;max-width:250px;background:#172922;color:white;border-radius:6px;padding:6px 9px;font:13px/1.4 system-ui;z-index:1}
    @media(prefers-reduced-motion:reduce){.launch{transition:none}}
  `;
  const button = document.createElement("button");
  button.type="button";button.className="launch";button.title="Save this link to Notion";button.setAttribute("aria-label",button.title);
  const plus=document.createElement("span"), label=document.createElement("span");
  plus.className="plus";plus.setAttribute("aria-hidden","true");label.className="label";button.append(plus,label);
  const panel=document.createElement("details"), heading=document.createElement("summary"), list=document.createElement("ol"), basis=document.createElement("small");
  panel.className="history";panel.hidden=true;panel.open=true;panel.append(heading,basis,list);
  const feedback=document.createElement("span");feedback.className="feedback";feedback.setAttribute("role","status");feedback.hidden=true;
  let press, position, timer, debounce;
  let dragged=false, interacted=false, disposed=false, generation=0, lastContext="", lastLookup=0, inFlight=false;
  let saved=null,statusUrl='',statusVersion=0,statusTime=0,statusFlight=false,mutating=false;
  function paintAction(){
    button.classList.toggle('saved',saved===true);
    button.disabled=mutating||saved===null;
    button.title=saved===true?'Remove this job row from Notion':saved===false?'Save this link to Notion':'Checking Notion…';
    button.setAttribute('aria-label',button.title+(label.textContent?'. '+label.textContent:''));
  }
  async function checkStatus(force=false){
    if(disposed||document.visibilityState!=='visible')return;
    const url=location.href;
    if(url!==statusUrl){statusUrl=url;statusVersion++;statusTime=0;saved=null;paintAction();}
    if(mutating||statusFlight||(!force&&Date.now()-statusTime<30000))return;
    statusFlight=true;statusTime=Date.now();const version=statusVersion;
    try{
      const response=await chrome.runtime.sendMessage({type:'einer-notion-job',action:'status',url});
      if(disposed||version!==statusVersion||location.href!==url)return;
      if(!response?.ok)throw Error(response?.text||'Could not check Notion.');
      if(typeof response.data?.saved!=='boolean')throw Error('Could not check Notion.');
      saved=response.data.saved;paintAction();
    }catch(error){if(version===statusVersion){saved=null;paintAction();button.title=error.message;button.setAttribute('aria-label',error.message);}}
    finally{statusFlight=false;}
  }
  function place(x,y) {
    position={x,y};const rect=host.getBoundingClientRect();
    const width=rect.width||44,height=rect.height||44;
    host.style.setProperty("left",`${x*Math.max(0,document.documentElement.clientWidth-width)}px`,"important");
    host.style.setProperty("top",`${y*Math.max(0,document.documentElement.clientHeight-height)}px`,"important");
    host.style.setProperty("right","auto","important");
  }
  const resize=new ResizeObserver(()=>{if(position)place(position.x,position.y)});
  resize.observe(host);
  button.onpointerdown=event=>{
    if(!event.isTrusted||!event.isPrimary||event.button!==0)return;
    interacted=true;dragged=false;const rect=host.getBoundingClientRect();
    press={id:event.pointerId,x:event.clientX,y:event.clientY,offsetX:event.clientX-rect.left,offsetY:event.clientY-rect.top};button.setPointerCapture(event.pointerId);
  };
  button.onpointermove=event=>{
    if(press?.id!==event.pointerId)return;
    if(!dragged&&Math.hypot(event.clientX-press.x,event.clientY-press.y)<5)return;
    dragged=true;const rect=host.getBoundingClientRect(),view=document.documentElement;
    const fraction=(pixel,extent)=>Math.max(0,Math.min(1,pixel/Math.max(1,extent)));
    place(fraction(event.clientX-press.offsetX,view.clientWidth-rect.width),fraction(event.clientY-press.offsetY,view.clientHeight-rect.height));
  };
  button.onpointerup=event=>{if(press?.id!==event.pointerId)return;press=null;if(dragged)chrome.storage.local.set({launcherPosition:position}).catch(()=>{})};
  button.onlostpointercapture=button.onpointercancel=()=>{press=null};
  button.onclick=async event=>{
    if(!event.isTrusted||(dragged&&event.detail!==0)||button.disabled)return;
    const url=location.href;
    if(statusUrl!==url){void checkStatus(true);return;}
    const action=saved?'remove':'add';mutating=true;statusVersion++;paintAction();clearTimeout(timer);feedback.hidden=false;feedback.textContent=saved?'Removing…':'Saving…';
    try{
      const result=await chrome.runtime.sendMessage({type:'einer-notion-job',action,url});
      if(disposed||location.href!==url)return;
      if(!result?.ok||typeof result.data?.saved!=='boolean')throw Error(result?.text||'Could not confirm the change.');
      saved=result.data.saved;statusTime=Date.now();feedback.textContent=result.data.message;
      generation++;lastLookup=0;clearHistory();void checkHistory(true);
    }catch(error){if(location.href===url){feedback.textContent=error.message||'Could not reach Einer. Reload and retry.';saved=null;}}
    finally{mutating=false;paintAction();if(saved===null||location.href!==url)void checkStatus(true);timer=setTimeout(()=>{feedback.hidden=true},5000)}
  };

  function clearHistory(){button.classList.remove("expanded");label.textContent="";panel.hidden=true;list.replaceChildren();paintAction();}
  function renderHistory(data){
    clearHistory();if(!data?.results?.length)return;
    label.textContent=`${data.results.length} past application${data.results.length===1?"":"s"}`;
    button.classList.add("expanded");paintAction();
    heading.textContent=`Applied · ${data.company}`;basis.textContent=`Since ${data.since} · Date added in Notion`;
    for(const item of data.results){
      const li=document.createElement("li"),title=document.createElement("a"),profile=document.createElement("div"),date=document.createElement("small");
      title.textContent=item.position;const url=item.notionUrl||item.jobUrl;
      if(/^https?:\/\//i.test(url)){title.href=url;title.target="_blank";title.rel="noopener noreferrer";}
      profile.textContent=`Profile: ${item.profile||"Not recorded"}`;date.textContent=`Added · ${item.date||"Date not recorded"}`;
      li.append(title,profile,date);list.append(li);
    }
    panel.hidden=false;panel.open=true;
  }
  async function checkHistory(force=false){
    if(disposed||document.visibilityState!=="visible")return;
    const context=globalThis.einerJobContext?.();if(!context)return;
    const key=JSON.stringify(context);
    if(key!==lastContext){generation++;lastContext=key;lastLookup=0;clearHistory();}
    if(!context.isJob||inFlight||(!force&&Date.now()-lastLookup<60000))return;
    inFlight=true;lastLookup=Date.now();const version=generation;
    try{
      const response=await chrome.runtime.sendMessage({type:"einer-application-history",context});
      if(disposed||version!==generation||location.href!==context.url)return;
      if(response?.ok)renderHistory(response.data);
      else{clearHistory();button.title=response?.text||"Application history unavailable. Open Einer to retry.";}
    }catch{if(version===generation){clearHistory();button.title="Application history unavailable. Open Einer to retry.";}}
    finally{inFlight=false;}
  }
  let visibilityUpdated=false;
  function onMessage(message){
    if(message?.type==="einer-popup-visibility"){
      visibilityUpdated=true;host.style.setProperty("display",message.open?"none":"block","important");
      if(!message.open){void checkHistory(true);void checkStatus(true);}
    }
    if(message?.type==="einer-job-changed"&&message.url===location.href){statusVersion++;statusTime=0;generation++;lastLookup=0;clearHistory();void checkStatus(true);void checkHistory(true);}
    if(message?.type==="einer-history-reset"){generation++;lastLookup=0;statusVersion++;statusTime=0;saved=null;paintAction();clearHistory();void checkHistory(true);void checkStatus(true);}
  }
  chrome.runtime.onMessage.addListener(onMessage);
  chrome.runtime.sendMessage({type:"einer-popup-state"}).then(state=>{if(!visibilityUpdated)host.style.setProperty("display",state?.open?"none":"block","important")}).catch(()=>{});
  const observer=new MutationObserver(()=>{clearTimeout(debounce);debounce=setTimeout(()=>void checkHistory(),400)});
  observer.observe(document.documentElement,{childList:true,subtree:true});
  const polling=setInterval(()=>{void checkHistory();void checkStatus();},2000);
  const onVisible=()=>{void checkHistory();void checkStatus();};document.addEventListener("visibilitychange",onVisible);
  globalThis.einerLauncherCleanup=()=>{
    disposed=true;generation++;chrome.runtime.onMessage.removeListener(onMessage);clearTimeout(timer);clearTimeout(debounce);clearInterval(polling);observer.disconnect();resize.disconnect();document.removeEventListener("visibilitychange",onVisible);host.remove();
  };
  root.append(style,button,panel,feedback);document.documentElement.append(host);
  chrome.storage.local.get("launcherPosition").then(({launcherPosition:p})=>{if(!interacted&&p&&[p.x,p.y].every(n=>Number.isFinite(n)&&n>=0&&n<=1))place(p.x,p.y)}).catch(()=>{});
  paintAction();void checkHistory();void checkStatus();
})();
