(() => {
  if (window.top !== window || document.getElementById('farm-lights-panel')) return;
  const key='farm-lights:3dprinteros:v1';
  const materials=['PLA','PETG','ABS','ASA','TPU','Other'];
  const colors=['Black','White','Gray','Red','Orange','Yellow','Green','Blue','Other'];
  let settings={printers:{},hardwareEnabled:false,recentMinutes:15,collectionMinutes:5};
  let rows=[], material='', color='', view='overview', collapsed=false;
  let hardware={connected:false,modules:[]}, hardwareAt=0, hardwareError='', hardwareBusy=false;
  const hardwareOwner=crypto.randomUUID();
  const isDashboard=()=>location.hash.startsWith('#/printers');
  const isWall=()=>location.hash.startsWith('#/live-wall');
  const available=()=>rows.filter(r=>FarmLightsLogic.statusInfo(r).kind==='idle').length;
  let signature='', selectedPrinter=null, assistantFocus='', selectedCard=null, flashUntil=0;
  let saveQueue=Promise.resolve(), voiceOpening=false;
  const detailCache=new Map(), logCache=new Map(), mounted=new Map(), settingsOpen=new Set();
  const host=document.createElement('div');
  host.id='farm-lights-panel';
  const shadow=host.attachShadow({mode:'open'});
  const css=document.createElement('style');
  css.textContent=`
    :host{all:initial;font:14px/1.45 "Segoe UI",system-ui,sans-serif;color:#122334;position:fixed;right:16px;top:80px;z-index:2147483000;width:358px;max-width:calc(100vw - 32px);color-scheme:light}
    :host([hidden]){display:none}
    :host([data-folded]){width:auto}
    *{box-sizing:border-box;overflow-wrap:anywhere}
    .panel{background:white;border:1px solid #bacddc;border-radius:12px;box-shadow:0 12px 42px #12233424;overflow:hidden;display:flex;flex-direction:column;max-height:calc(100dvh - 100px)}
    header,.row,.tabs,.fields,.foot{display:flex;align-items:center;gap:10px;justify-content:space-between}
    header{background:#122334;color:white;padding:14px 16px}
    :host([data-folded]) header{padding:7px 10px}
    h2,h3,h4,p{margin:0}
    p{margin:7px 0}
    h2{font-size:19px;font-weight:600;letter-spacing:-.5px}
    h3{font-size:17px;letter-spacing:-.3px}
    h4{font-size:15px;border-top:1px solid #dce5ee;padding-top:16px;margin:18px 0 8px}
    button,select,input{font:inherit;color:#163f5e;border-radius:6px;background:white;border:1px solid #b7c8d7;padding:8px 10px;max-width:100%}
    button,select,summary{cursor:pointer}
    button{font-weight:600}
    button:hover{background:#e8f3fc}
    a{color:#1b5686;text-underline-offset:3px}
    :focus-visible{outline:3px solid #499ad5;outline-offset:2px}
    header button{background:transparent;color:white;border:1px solid #ffffff55;font-size:13px;padding:5px 9px}
    header button:hover{background:#ffffff21}
    .tabs{gap:0;padding:0 12px;border-bottom:1px solid #d5e0ea}
    .tabs button{flex:1 0 auto;padding:12px 3px;font-size:13px;border:none;border-bottom:3px solid transparent;border-radius:0;color:#526476}
    .tabs button[aria-pressed=true]{border-color:#1c5786;color:#143c5c}
    .body{padding:18px;overflow:auto;overscroll-behavior:contain}
    .fields{align-items:flex-end;margin:12px 0 16px}
    .fields label{flex:1;min-width:0;margin:0}
    label{display:block;color:#344f66;font-size:13px;font-weight:600;margin:12px 0}
    select,input[type=number]{display:block;width:100%;margin-top:5px;font-size:14px;font-weight:400}
    input[type=checkbox]{width:16px;height:16px;margin:0 7px 0 0;vertical-align:middle;accent-color:#163f5e}
    .result{border:1px solid #d1dfe9;border-radius:8px;background:#eef5fb;padding:16px;margin:12px 0}
    .result h3{font-size:25px;line-height:1.2;margin:5px 0}
    .result small{font:600 13px/1.4 Consolas,monospace;color:#274f76}
    .result .ready{color:#126449}
    .muted{color:#496074;font-size:13px}
    .bad{color:#9c321f}
    .wide,.result button{display:block;width:100%;margin-top:12px}
    .result button{background:#163f5e;color:white;border:none}
    .result button:hover{background:#225676}
    .text{border:0;background:transparent;text-decoration:underline;text-underline-offset:3px;font-size:13px;padding:4px 0}
    .item,details,.match-item{border:1px solid #d5e0ea;padding:12px;margin:10px 0;border-radius:7px}
    .match-item{border-left:4px solid}
    .match-item button{font-size:13px;padding:6px 10px}
    summary{font-weight:600}
    .foot{border-top:1px solid #d5e0ea;padding:12px 16px;background:#f5f8fb;flex-wrap:wrap;gap:6px}
    .foot button{font-size:13px;flex:1 1 auto}
    .selection{background:#e7f5f4;color:#12574e;padding:6px 14px;font-size:13px}
    .connection-error{background:#fff2df;color:#694011;padding:12px;border-radius:8px}
    @media(max-height:550px){:host{top:8px}.panel{max-height:calc(100dvh - 16px)}.body{padding:12px}header,.foot{padding:6px 12px}}
    @media(max-width:380px){.tabs button{font-size:12px}.body{padding:12px}:host{right:8px;max-width:calc(100vw - 16px)}}
  `;
  const panel=document.createElement('section');
  panel.setAttribute('aria-label','Printability');
  panel.className='panel';
  shadow.append(css,panel);
  host.hidden=true;
  document.documentElement.append(host);
  const selectionStyle=document.createElement('style');
  selectionStyle.textContent='[data-printability-selected]{outline:4px solid #1475c1!important;outline-offset:3px!important;scroll-margin-block:90px}';
  document.head.append(selectionStyle);
  let savedScroll={overview:0,match:0,settings:0},renderedView='overview',pendingRender=false;
  shadow.addEventListener('focusout',()=>setTimeout(()=>{if(pendingRender)render();},0));

  async function syncHardware(){
    if(!settings.hardwareEnabled || !rows.length || !(isDashboard()||isWall()) || hardwareBusy || !globalThis.chrome?.runtime?.id)return;
    hardwareBusy=true;
    try{
      const target=Date.now()<flashUntil?selectedPrinter:'';
      const lights=FarmLightsLogic.lightCommands(rows,hardware.maxLights||6,target);
      const reply=await chrome.runtime.sendMessage({type:'hardware',payload:{owner:hardwareOwner,lights}});
      if(!reply?.ok||!reply.hardware)throw Error(reply?.error||'Helper unavailable.');
      hardware=reply.hardware;
      hardwareAt=Date.now();
      hardwareError=hardware.error||'';
    }catch(error){
      hardwareError=error.message;
      hardwareAt=0;
      hardware={connected:false,modules:[]};
    }finally{
      hardwareBusy=false;
    }
    // A response can change switch state. Scanning never sends another request.
    scan();
  }

  function paintSelection(){
    const row=rows.find(r=>String(r.id||r.name)===selectedPrinter);
    if(selectedCard!==row?.card)selectedCard?.removeAttribute('data-printability-selected');
    selectedCard=row?.card;
    if(selectedCard)selectedCard.setAttribute('data-printability-selected','');
    else {selectedPrinter=null;assistantFocus='';flashUntil=0;}
  }

  function highlightPrinter(row){
    selectedPrinter=String(row.id||row.name);
    assistantFocus=row.name;
    flashUntil=Date.now()+12000;
    paintSelection();
    render(true);
    void syncHardware();
  }

  function clearSelection(){
    selectedPrinter=null;
    paintSelection();
    render(true);
    void syncHardware();
  }

  function showPrinter(row){
    PrintyGrid.close();
    collapsed=true;
    highlightPrinter(row);
    row.card.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth',block:'center'});
  }

  function el(tag,text,cls){
    const node=document.createElement(tag);
    if(text!==undefined)node.textContent=text;
    if(cls)node.className=cls;
    return node;
  }

  function button(label,action,cls){
    const node=el('button',label,cls);
    node.type='button';
    node.onclick=action;
    return node;
  }

  function select(label,values,value,change,empty='Any'){
    const field=el('label',label),input=el('select');
    input.setAttribute('aria-label',label);
    input.add(new Option(empty,''));
    values.forEach(v=>input.add(new Option(v,v)));
    input.value=String(value||'');
    input.onchange=()=>change(input.value);
    field.append(input);
    return field;
  }

  function save(){
    const value=JSON.parse(JSON.stringify(settings));
    saveQueue=saveQueue.then(async()=>{
      const reply=await chrome.runtime.sendMessage({type:'save-settings',key,value});
      if(!reply?.ok)throw Error(reply?.error||'Could not save printer settings.');
    }).catch(showPanelError);
  }

  function config(name){
    if(!Object.hasOwn(settings.printers,name))Object.defineProperty(settings.printers,name,{
      enumerable:true,writable:true,configurable:true,value:{material:'',color:'',broken:false,light:0}
    });
    return settings.printers[name];
  }
  const broken=r=>r.config.broken===true;
  async function openVoice(){
    if(voiceOpening)return;
    voiceOpening=true;
    try{
      const result=await chrome.runtime.sendMessage({type:'open-voice'});
      if(!result?.ok)throw Error(result?.error||'Could not open Printability Voice. Refresh this page.');
      shadow.querySelector('.connection-error')?.remove();
    }catch(error){showPanelError(error);}finally{voiceOpening=false;}
  }
  function showPanelError(error){
    host.hidden=false;
    let note=shadow.querySelector('.connection-error');
    if(!note){
      note=el('div',undefined,'connection-error');
      note.setAttribute('role','alert');
      shadow.append(note);
    }
    note.replaceChildren(el('p',error?.message||'Reconnect the extension.'),button('Refresh dashboard',()=>location.reload()),button('Dismiss',()=>note.remove()));
  }
  const changed=()=>{signature='';scan(true);};
  const fresh=job=>job&&Date.now()-job.observedAt<300000;
  const tones={broken:'#96304f',error:'#bb3427',paused:'#9a6000',offline:'#66578c',unknown:'#526478',finished:'#23753b',idle:'#137558',working:'#3065a5'};

  function remainingMinutes(row){
    const active=row.jobs.find(FarmLightsLogic.isCurrentJob);
    const job=fresh(row.log)?row.log:null;
    if(job?.currentJobVerified && active && active.name===job.file &&
      (!job.jobId||String(active.id)===String(job.jobId)) && row.state===job.phase &&
      Number.isFinite(job.availabilityMinutes))return job.availabilityMinutes;
    return null;
  }

  function scan(force=false){
    host.hidden=!isDashboard()&&!isWall();
    let found=[];
    if(isDashboard()){
      found=PrintySource.printers(document);
      found.forEach(row=>detailCache.set(row.name,{...row,observedAt:Date.now()}));
    }else if(isWall()){
      found=[...document.querySelectorAll('.live-view-wall-camera')].map(card=>{
        const name=card.querySelector('.live-view-wall-printer-name strong')?.textContent.trim();
        if(!name)return null;
        const cached=detailCache.get(name);
        const usable=cached&&Date.now()-cached.observedAt<120000;
        return {name,id:usable?cached.id:name,card,raw:PrintySource.badge(card),
          jobs:usable?cached.jobs:[],slotsKnown:usable&&cached.slotsKnown,slots:usable?cached.slots:[]};
      }).filter(Boolean);
    }
    rows=found.map(row=>({...row,config:config(row.name),state:FarmLightsLogic.status(row.raw)}));
    if(settings.hardwareEnabled)rows=rows.map(row=>FarmLightsLogic.hardwareRow(row,hardware,Date.now()-hardwareAt<5000));
    const counts=new Map();
    rows.forEach(r=>counts.set(r.name,(counts.get(r.name)||0)+1));
    rows.forEach(r=>{r.ambiguous=counts.get(r.name)>1;if(r.ambiguous)r.state='unknown';});
    const captured=rows.length&&PrintyJobs.capture(document,rows.map(r=>r.name));
    if(captured)logCache.set(captured.printer,captured);
    rows.forEach(r=>{r.log=logCache.get(r.name);r.minutes=remainingMinutes(r);});
    for(const [card,node] of mounted)if(!rows.some(r=>r.card===card)){node.remove();mounted.delete(card);}
    if(!isDashboard())PrintyGrid.close();
    else PrintyGrid.sync(rows,settings);
    paintSelection();
    const sig=JSON.stringify([settings,material,color,isDashboard(),selectedPrinter,
      settings.hardwareEnabled?[hardwareError,hardware.connected,hardware.modules]:null,
      rows.map(({card,jobs,log,...r})=>({...r,jobs:jobs.map(({element,...j})=>j)}))]);
    if(!force&&sig===signature)return;
    signature=sig;
    if(isWall())rows.forEach(updateCard);
    render(force);
  }

  function slotDescription(r){return r.slotsKnown?(r.slots.length?r.slots.map(s=>`${s.material} · ${s.color||'color unknown'} (slot ${s.slot})`).join('; '):'No loaded filament reported'):[r.config.material,r.config.color].filter(Boolean).join(' · ')||'Filament not read yet';}

  function updateCard(r){

    let node=mounted.get(r.card);if(!node||!node.isConnected){node=el('div');node.dataset.farmLightsOverlay='true';node.attachShadow({mode:'open'});r.card.append(node);mounted.set(r.card,node);}

    const root=node.shadowRoot,expanded=[...root.querySelectorAll('details')].map(d=>d.open);root.replaceChildren();const style=el('style');style.textContent=':host{display:block;flex-basis:100%;font:12px system-ui;color:#243f56}.line{padding:8px 12px;background:#edf5fc;border-top:1px solid #dce8df}.bad{color:#a22f2f}details{margin-top:5px}summary{cursor:pointer}p{margin:5px 0;line-height:1.4}.muted{font-size:11px;color:#456078}';root.append(style);

    const box=el('div',undefined,'line');root.append(box);

    const info=FarmLightsLogic.statusInfo(r);
    box.append(el('b',broken(r)?'Out of service':`Printability · ${info.label}`,broken(r)?'bad':''),el('p',slotDescription(r),'muted'));
    box.style.borderLeft=`5px solid ${tones[info.kind]}`;
    box.append(el('p',info.hint,'muted'));

    if(r.minutes!=null&&r.state==='printing')box.append(el('p',`About ${r.minutes} min left`,'muted'));

    const details=el('details');details.append(el('summary',`Files (${r.jobs.length})`));

    const groups=FarmLightsLogic.groupJobs(r.jobs,settings.recentMinutes);

    details.append(el('p',`Current: ${groups.current.map(j=>j.name).join(', ')||'none'}`));

    details.append(el('p',`Recent (${settings.recentMinutes} min): ${groups.recent.map(j=>j.name).join(', ')||'none'}`));

    {const a=el('a','Open Printers page');a.href='#/printers';details.append(a);}

    box.append(details);

    root.querySelectorAll('details').forEach((d,i)=>{if(expanded[i]!==undefined)d.open=expanded[i];});

  }

  function render(force=false){
    const active=shadow.activeElement;
    const pickerOpen=CSS.supports('selector(select:open)')&&active?.matches('select:open');
    if(!force&&panel.contains(active)&&(pickerOpen||active?.matches('input[type=number],textarea'))){
      pendingRender=true;
      return;
    }
    pendingRender=false;
    const previousBody=panel.querySelector('.body');
    if(previousBody)savedScroll[renderedView]=previousBody.scrollTop;
    const focusName=active?.getAttribute('aria-label')||active?.textContent;
    renderedView=view;
    panel.replaceChildren();
    host.toggleAttribute('data-folded',collapsed);
    const header=el('header');
    const fold=button(collapsed?'Open':'Minimize',()=>{
      collapsed=!collapsed;
      render(true);
      panel.querySelector('header button')?.focus({preventScroll:true});
    });
    fold.setAttribute('aria-expanded',String(!collapsed));
    header.append(el('h2','Printability'),fold);
    panel.append(header);
    if(collapsed)return;

    const tabs=el('nav',undefined,'tabs');
    tabs.setAttribute('aria-label','Printability sections');
    for(const [id,label] of Object.entries({overview:'Find a printer',match:'Matching',settings:'Settings'})){
      const tab=button(label,()=>{view=id;render(true);});
      tab.setAttribute('aria-pressed',String(view===id));
      tabs.append(tab);
    }
    panel.append(tabs);
    if(assistantFocus){
      const selection=el('div',undefined,'row selection');
      selection.append(el('span','Selected · '+assistantFocus),button('Clear',clearSelection,'text'));
      panel.append(selection);
    }
    const body=el('div',undefined,'body');
    panel.append(body);
    if(view==='settings')renderSettings(body);
    else if(view==='match')renderMatch(body);
    else renderStart(body);
    const footer=el('div',undefined,'foot');
    if(isDashboard()){
      if(rows.length)footer.append(button('Browse files',()=>PrintyGrid.open(shadow,rows,settings,showPrinter)));
      footer.append(button('Open voice panel',openVoice));
    }else{
      const link=el('a','Open printer dashboard →');
      link.href='#/printers';
      footer.append(link);
    }
    panel.append(footer);
    body.scrollTop=savedScroll[view]||0;
    if(focusName){
      const replacement=[...panel.querySelectorAll('button,select,input,summary')].find(n=>
        (n.getAttribute('aria-label')||n.textContent)===focusName);
      replacement?.focus({preventScroll:true});
    }
  }

  function filters(body){
    const title=el('div',undefined,'row');
    title.append(el('h3','Filament'));
    if(material||color)title.append(button('Clear filters',()=>{
      material=color='';
      savedScroll.match=0;
      changed();
    },'text'));
    const fields=el('div',undefined,'fields');
    const loaded=rows.flatMap(r=>r.slotsKnown?r.slots.map(slot=>FarmLightsLogic.materialFamily(slot.material)):[]);
    const choices=[...new Set([...materials,...loaded.filter(Boolean)])];
    fields.append(select('Material',choices,material,v=>{material=v;changed();}),
      select('Color',colors,color,v=>{color=v;changed();}));
    body.append(title,fields);
    return FarmLightsLogic.matchingPrinters(rows,material,color,settings.collectionMinutes);
  }

  function noRows(body){
    body.append(el('h3','Waiting for printers'),
      el('p','Sign in to 3DPrinterOS and load the printer list. Shared queues are skipped.','muted'),
      button('Refresh dashboard',()=>location.reload(),'wide'));
  }

  function filament(row){
    if(!row.slotsKnown)return [row.config.color,row.config.material].filter(Boolean).join(' ') ?
      'Manual entry · '+[row.config.color,row.config.material].filter(Boolean).join(' ') : 'Filament unknown';
    return row.slots.filter(s=>FarmLightsLogic.matchesFilament({slotsKnown:true,slots:[s]},material,color))
      .map(s=>[s.color,s.material].filter(Boolean).join(' ')+' · slot '+s.slot).join(' / ')||'No filament reported';
  }

  function locate(row){
    const flash=settings.hardwareEnabled&&hardware.connected&&row.config.light&&!row.hardwareUnknown;
    return button(flash?'Show printer and flash light '+row.config.light:'Show printer',()=>showPrinter(row));
  }

  function renderStart(body){
    if(!rows.length)return noRows(body);
    const matches=filters(body);
    const {next,unknown}=FarmLightsLogic.nextPrinter(rows,material,color,settings.collectionMinutes);
    const result=el('section',undefined,'result');
    result.setAttribute('aria-live','polite');
    if(next){
      const printer=next.row;
      result.append(el('small',next.label,next.minutes===0?'ready':''),
        el('h3',printer.name),el('p',filament(printer)));
      if(next.note)result.append(el('p',next.note,'muted'));
      if(next.minutes===0)result.append(el('p','Check the bed and nozzle before starting in 3DPrinterOS.','muted'));
      if(unknown&&next.minutes>0)result.append(el('p','Some matching printers have no time estimate.','muted'));
      result.append(locate(printer));
    }else if(matches.length){
      result.append(el('h3','No known wait'),
        el('p','Check matching printers for paused jobs and parts awaiting collection. Open Job Details for a running print to check its remaining time.'));
    }else{
      result.append(el('h3','No match'),
        el('p',material||color?'Try a different material or color. Offline and out-of-service machines are skipped.':'No eligible printers are reporting right now. Check the dashboard or Settings.'));
    }
    body.append(result,el('p',available()+' of '+rows.length+' printers free across the lab','muted'));
    if(matches.length)body.append(button('View '+matches.length+' matching printer'+(matches.length===1?'':'s'),()=>{
      view='match';render(true);
      panel.querySelector('[aria-pressed=true]').focus();
    },'wide'));
    if(settings.hardwareEnabled&&hardwareError)body.append(el('p',hardwareError,'bad'));
  }

  function renderMatch(body){
    if(!rows.length)return noRows(body);
    const matches=filters(body);
    body.append(el('p',matches.length?'Available printers first. Offline and out-of-service machines are skipped.':'No eligible printers match. Try clearing the filters or check Settings.','muted'));
    for(const item of matches){
      const r=item.row,box=el('div',undefined,'match-item');
      box.style.borderColor=tones[item.kind]||tones.unknown;
      box.append(el('b',r.name+' · '+item.label),el('p',filament(r),'muted'));
      if(item.note||item.hint)box.append(el('p',item.note||item.hint,'muted'));
      else if(item.kind==='working')box.append(el('p','Open Job Details to check the time left.','muted'));
      box.append(locate(r));
      body.append(box);
    }
  }

  function renderSettings(body){
    function numberSetting(label,key,min,max){
      const field=el('label',label),input=el('input');
      input.type='number';
      input.setAttribute('aria-label',label);
      input.min=min;input.max=max;input.step=1;input.value=settings[key];
      input.onchange=()=>{
        const value=input.valueAsNumber;
        if(!Number.isInteger(value)||value<min||value>max){input.value=settings[key];return;}
        settings[key]=value;save();changed();
      };
      field.append(input);body.append(field);
    }
    function check(label,checked,action,disabled=false){
      const field=el('label'),input=el('input');
      input.type='checkbox';input.checked=checked;input.disabled=disabled;
      input.setAttribute('aria-label',label);
      input.onchange=()=>action(input.checked);
      field.append(input,document.createTextNode(label));
      return field;
    }
    body.append(el('h3','Status lights'),
      el('p','Connect the USB gateway in the helper, then assign each light to one printer.','muted'),
      button('Helper connection settings',async()=>{
        try{
          const reply=await chrome.runtime.sendMessage({type:'open-options'});
          if(!reply?.ok)throw Error(reply?.error||'Could not open settings.');
        }catch(error){showPanelError(error);}
      },'wide'),
      check('Use status lights',settings.hardwareEnabled,enabled=>{
        settings.hardwareEnabled=enabled;
        save();changed();void syncHardware();
      }));
    if(settings.hardwareEnabled){
      const maxLights=hardware.maxLights||6;
      if(hardwareError)body.append(el('p',hardwareError,'bad'));
      const online=hardware.modules.filter(m=>m.online).length;
      body.append(el('p',!rows.length?'Load printers to connect the lights.':hardware.connected?
        online+' online · up to '+maxLights+' lights supported':'Waiting for the USB gateway…','muted'));
      for(let id=1;id<=maxLights;id++){
        const module=hardware.modules.find(m=>m.id===id);
        const row=el('div',undefined,'item');
        const state=module?.conflict?'ID conflict':!module?.online?'Offline':module.broken?'Out of service':'Connected';
        row.append(el('b','Light '+id+' · '+state));
        const assigned=Object.entries(settings.printers).find(([,cfg])=>Number(cfg.light)===id)?.[0]||'';
        const names=[...new Set([...rows.filter(r=>!r.ambiguous).map(r=>r.name),...(assigned?[assigned]:[])])];
        row.append(select('Printer for light '+id,names,assigned,name=>{
          for(const cfg of Object.values(settings.printers))if(Number(cfg.light)===id)cfg.light=0;
          if(name)config(name).light=id;
          save();changed();void syncHardware();
        },'Unassigned'));
        body.append(row);
      }
    }
    body.append(el('h4','Time estimates'));
    numberSetting('Minutes to collect a finished print','collectionMinutes',0,60);
    numberSetting('Minutes to keep a file marked recent','recentMinutes',1,120);
    body.append(el('h4','Printers'),el('p','Set a manual filament only if the dashboard cannot read the spool. Mark damaged machines out of service here.','muted'));
    rows.forEach(r=>{
      const details=el('details');
      details.open=settingsOpen.has(r.name);
      details.ontoggle=()=>{
        if(!details.isConnected)return;
        if(details.open)settingsOpen.add(r.name);else settingsOpen.delete(r.name);
      };
      details.append(el('summary',r.name+(broken(r)?' · Out of service':'')),el('p',slotDescription(r),'muted'));
      if(r.ambiguous){
        details.append(el('p','Two printers share this name. Check the dashboard before assigning a light.','bad'));
      }else{
        const change=(key,value)=>{config(r.name)[key]=value;save();changed();};
        details.append(select(r.name+' fallback material',materials,r.config.material,v=>change('material',v),'Unknown'),
          select(r.name+' fallback color',colors,r.config.color,v=>change('color',v),'Unknown'),
          check(r.name+' is out of service',config(r.name).broken===true,v=>change('broken',v)));
        if(r.physicalBroken)details.append(el('p','The physical switch is on. Flip it off on the module to clear.','bad'));
        if(r.hardwareUnknown)details.append(el('p','Light module offline. Check the switch in person.','muted'));
      }
      body.append(details);
    });
  }

  function showActionBlocker(message){
    shadow.querySelector('.action-blocker')?.remove();
    const box=el('aside',undefined,'action-blocker');box.setAttribute('role','alert');box.style.cssText='position:fixed;bottom:22px;left:22px;width:min(400px,calc(100vw - 44px));padding:18px;background:#fff8ed;color:#633b15;border:1px solid #e7c597;border-left:5px solid #c67b27;border-radius:14px;box-shadow:0 8px 32px #32241925;z-index:2147483647';
    box.append(el('b','Could not prepare that print'),el('p',message),el('p','Nothing was started.','muted'),button('Dismiss',()=>box.remove()));shadow.append(box);
  }
  let printProposal=null;
  const fileRequirements=new Map();
  function readFileRequirements(r,j){
    const key=String(r.id)+':'+String(j.id)+':'+j.name;
    const visible=PrintySource.fileDialogs(j.name);
    const labels=[...(j.element?.querySelectorAll('*')||[])].filter(n=>!n.children.length&&!n.closest('.file-details-title')).map(n=>n.textContent.trim());
    const parsed=PrintySource.requirements([j.element?.innerText||'',...labels,...visible.map(n=>PrintySource.fileText(n,j.name))].join('\n'));
    const known=fileRequirements.get(key)||{};
    for(const [k,v] of Object.entries(parsed))if(v&&(k!=='source'||parsed.material))known[k]=v;
    const detailsText=visible.map(n=>PrintySource.fileText(n,j.name)).join('\n');
    if(detailsText){known.views||=[];if(!known.views.includes(detailsText))known.views=[...known.views.slice(-2),detailsText];known.detailsText=known.views.join('\n\n').slice(0,16000);}
    fileRequirements.set(key,known);return known;
  }
  function voiceSnapshot(){
    scan();
    const snapshot=buildSnapshot();
    snapshot.printers.forEach(p=>{const r=rows.find(r=>String(r.id||r.name)===p.id);p.model=r?.model;p.slotsKnown=!!r?.slotsKnown;p.hardwareUnknown=!!r?.hardwareUnknown;p.ambiguous=!!r?.ambiguous;p.files=(r?.jobs||[]).map(j=>({id:String(j.id),name:j.name,state:j.state,current:!!j.current,requirements:readFileRequirements(r,j),estimatedMinutes:j.estimatedMinutes,uploadedAt:j.uploadedAt,detailsAvailable:!!detailsControl(j),startAvailable:!!startButton(j)}));});
    return snapshot;
  }
  function detailsControl(job){return job?.element?.querySelector('.file-details-title')||null;}
  function startButton(job){const buttons=[...(job?.element?.querySelectorAll('button')||[])].filter(b=>b.textContent.trim()==='Start'&&!b.disabled&&b.getAttribute('aria-disabled')!=='true');return buttons.length===1?buttons[0]:null;}
  // Review-only target: any visible file with a Details control. Start/queue/idle are not required.
  function printTarget(printerId,fileId){
    scan();if(!isDashboard())throw Error('Open the Printers page first.');
    const matches=rows.filter(r=>String(r.id||r.name)===printerId);if(matches.length!==1)throw Error('Printer missing or ambiguous.');const r=matches[0];
    if(r.ambiguous||broken(r))throw Error(r.name+': '+(broken(r)?'out of service':'printer name ambiguous')+'. Choose another printer before preparing this file.');
    const jobs=r.jobs.filter(j=>String(j.id)===fileId);if(jobs.length!==1)throw Error('File not found on this printer.');
    if(!detailsControl(jobs[0]))throw Error('File details control unavailable for this file.');
    return {r,j:jobs[0]};
  }
  if(globalThis.chrome?.runtime?.onMessage)chrome.runtime.onMessage.addListener((message,sender,respond)=>{
    if(sender.id===chrome.runtime.id&&message.type==='panel-status'){respond({ok:true,count:rows.length,free:available()});return;}
    if(sender.id!==chrome.runtime.id||!['voice-snapshot','voice-find','voice-prepare','voice-commit','voice-review-read','voice-review-open','voice-file-info','voice-show'].includes(message.type))return;
    try{
      if(message.type==='voice-show'){
        PrintyGrid.close();
        if(message.view&&['overview','match','settings'].includes(message.view)){view=message.view;collapsed=false;render();}
        // Legacy next tab → matching list
        if(message.view==='next'){view='match';collapsed=false;render();}
        if(message.material!==undefined)material=String(message.material||'');if(message.color!==undefined)color=String(message.color||'');
        changed();
        const r=rows.find(r=>String(r.id||r.name)===String(message.printerId));
        if(message.printerId&&!r)throw Error('Printer no longer visible. Refresh the dashboard.');
        if(r){showPrinter(r);
          if(message.fileId){const j=r.jobs.find(j=>String(j.id)===String(message.fileId));if(!j)throw Error('File not found on this printer.');const details=detailsControl(j);if(!details)throw Error('File details control unavailable.');details.click();collapsed=true;assistantFocus=r.name+' · '+j.name;}
        }
        render();respond({ok:true,showing:assistantFocus||view,message:'Screen navigation only. No printer command issued.'});return;
      }
      if(message.type==='voice-commit'){respond({ok:false,error:'Print execution is disabled. Review only.'});return;}
      if(['voice-review-read','voice-review-open'].includes(message.type)){
        if(!printProposal||message.nonce!==printProposal.nonce)throw Error('Prepare a review for this file first.');
        scan();
        const r=rows.find(row=>String(row.id||row.name)===printProposal.printerId),j=r?.jobs.find(job=>String(job.id)===printProposal.fileId);
        if(!r||!j||j.name!==printProposal.file)throw Error('The reviewed file changed. Prepare a new review.');
        const dialogs=PrintySource.fileDialogs(j.name);
        if(message.type==='voice-review-open'){
          PrintyGrid.close();
          const viewer=dialogs.flatMap(n=>[...n.querySelectorAll('button,a')]).find(n=>/^Open in toolpath viewer$/i.test(n.textContent.trim())&&!n.disabled);
          if(viewer)viewer.click();
          else if(!dialogs.length){const details=detailsControl(j);if(!details)throw Error('File viewer control was not found. Open the file manually.');details.click();}
          collapsed=true;render();
          respond({ok:true,message:viewer?'Toolpath viewer opened. Inspect View layers, Info and Slice Info.':'File details opened. If this is Job Details, click Open model / details again to open the toolpath viewer.'});return;
        }
        const review={...printProposal.review,status:r.state,slots:r.slotsKnown?r.slots:[],filamentKnown:!!r.slotsKnown,printerDetails:r.card.innerText||r.card.textContent||'',fileDetails:j.element?.innerText||j.element?.textContent||'',remainingMinutes:r.minutes??null,readAt:new Date().toISOString(),viewerText:dialogs.map(n=>n.innerText).join('\n')||'Open this file’s viewer to read its displayed information.'};
        printProposal.review=review;respond({ok:true,review});return;
      }
      if(message.type==='voice-file-info'){
        (async()=>{
          scan();const r=rows.find(r=>String(r.id||r.name)===String(message.printerId)),j=r?.jobs.find(j=>String(j.id)===String(message.fileId));
          if(!r||!j)throw Error('File no longer found. Refresh the printer list.');
          const matching=()=>PrintySource.fileDialogs(j.name);
          if(message.openDetails===true){
            PrintyGrid.close();
            if(!matching().length){const control=detailsControl(j);if(!control)throw Error('File details control unavailable. Open this file manually.');control.click();}
            collapsed=true;render();
            const clicked=new Set();
            for(let attempt=0;attempt<60;attempt++){
              const dialogs=matching();
              // Save Job Details metadata BEFORE the toolpath viewer replaces the dialog.
              const captured=readFileRequirements(r,j);
              const controls=dialogs.flatMap(n=>[...n.querySelectorAll('button,a,[role="tab"]')]);
              // Details populates asynchronously. Do not navigate away while its data loads.
              if(captured.material)break;
              const next=controls.find(n=>/^(Open in toolpath viewer|Slice Info)$/i.test(n.textContent.trim())&&!n.disabled&&!clicked.has(n.textContent.trim()));
              const isViewer=next&&/^Open in toolpath viewer$/i.test(next.textContent.trim());
              if(next&&(!isViewer||attempt>=35)){clicked.add(next.textContent.trim());next.click();}
              await new Promise(resolve=>setTimeout(resolve,200));
            }
          }
          const requirements=readFileRequirements(r,j),viewerText=matching().map(n=>PrintySource.fileText(n,j.name)).join('\n')||requirements.detailsText||'';
          respond({ok:true,requirements,file:j.name,printer:r.name,printerInfo:r.card.innerText||r.card.textContent||'',fileInfo:j.element?.innerText||j.element?.textContent||'',viewerText,complete:!!requirements.material,detailsAvailable:!!detailsControl(j),startAvailable:!!startButton(j),readState:requirements.material?'ready':matching().length?'reader_unparsed':'details_not_observed',note:requirements.material?'File requirements read from 3DPrinterOS Details. Use these values and the captured detailsText for preparation. Start/queue state does not block preparation.':'The reader could not extract the material from this view. This does not mean the file lacks slice data. Report the reader limitation without guessing.'});
        })().catch(e=>{showActionBlocker(e.message);respond({ok:false,error:e.message});});return true;
      }
      if(message.type==='voice-snapshot'){respond({ok:true,snapshot:voiceSnapshot()});return;}
      if(message.type==='voice-find'){
        const snapshot=voiceSnapshot(),wantedMaterial=String(message.material||'').trim(),rawColor=String(message.color||'').trim(),wantedColor=/^(any|any color)$/i.test(rawColor)?'':rawColor.charAt(0).toUpperCase()+rawColor.slice(1).toLowerCase();
        const candidates=rows.filter(r=>r.slotsKnown&&!r.hardwareUnknown&&!r.ambiguous&&!broken(r));
        const available=FarmLightsLogic.recommend(candidates,wantedMaterial,wantedColor,broken);
        const pick=available[0],wait=FarmLightsLogic.nextPrinter(candidates,wantedMaterial,wantedColor,settings.collectionMinutes).next;
        if(pick)showPrinter(pick);
        respond({ok:true,request:{material:wantedMaterial,color:wantedColor},selected:pick?snapshot.printers.find(p=>p.id===String(pick.id||pick.name)):null,matchingAvailableCount:available.length,nextWait:!pick&&wait?{printer:wait.row.name,minutes:wait.minutes}:null,missingFilamentData:rows.filter(r=>!r.slotsKnown).map(r=>r.name),note:'Only verified loaded filament is used. Ask for a file if not yet specified; do not ask the user to identify matching printers.'});return;
      }
      if(message.type==='voice-prepare'){
        const {r,j}=printTarget(String(message.printerId),String(message.fileId));
        const requirements=readFileRequirements(r,j);
        if(!requirements.material)throw Error('Sliced material is not verified. Use get_file_info to inspect the file details before preparing a review.');
        if(message.material&&FarmLightsLogic.materialFamily(message.material)!==FarmLightsLogic.materialFamily(requirements.material))throw Error('Requested material conflicts with the sliced file material '+requirements.material+'. Choose the correct file or re-slice; do not change the requirement.');
        const required=requirements.material;
        if(!r.slotsKnown||!FarmLightsLogic.matchesFilament(r,required,message.color||'')){
          const alternatives=FarmLightsLogic.recommend(rows.filter(x=>x.slotsKnown&&!x.hardwareUnknown),required,message.color||'',broken);
          showActionBlocker(r.name+' does not have verified '+required+'. '+(alternatives[0]?'Try '+alternatives[0].name+'; the same file must be available there.':'No compatible free printer was found.'));
          respond({ok:false,error:'This file requires '+required+'. Review blocked: selected printer has no verified matching filament.',requiredMaterial:required,alternative:alternatives[0]?{id:String(alternatives[0].id),name:alternatives[0].name}:null});return;
        }
        message.material=required;
        printProposal={material:message.material||'',color:message.color||'',nonce:crypto.randomUUID(),printerId:String(r.id||r.name),fileId:String(j.id),printer:r.name,file:j.name,expires:Date.now()+60000};
        printProposal.review={requirements,printer:r.name,model:r.model||'Not reported',status:r.state,file:j.name,estimatedMinutes:j.estimatedMinutes??null,requestedMaterial:message.material||'Not specified',requestedColor:message.color||'Any',slots:r.slotsKnown?r.slots:[],filamentKnown:!!r.slotsKnown,fileDetails:j.element?.innerText||j.element?.textContent||'',remainingMinutes:r.minutes??null,readAt:new Date().toISOString(),startAvailable:!!startButton(j),unavailable:['Native Start stays on the printer dashboard for the human after this review.','Slicing profile, plate selection, calibration options and AMS mapping require verification in 3DPrinterOS.'],executionEnabled:false};
        highlightPrinter(r);
        respond({ok:true,proposal:printProposal,note:'Review card prepared. Printing stays disabled. Start/queue state does not block this review.'});return;
      }
    }catch(e){showActionBlocker(e.message);respond({ok:false,error:e.message});}
  });
  function buildSnapshot(capturedAt=Date.now()){

    return {source:'3dprinteros',capturedAt:new Date(capturedAt).toISOString(),request:{material,color},printers:rows.map(r=>{

        const groups=FarmLightsLogic.groupJobs(r.jobs,settings.recentMinutes),info=FarmLightsLogic.statusInfo(r);

        return {id:String(r.id||r.name),name:r.name,state:r.state,broken:broken(r),status:info,eligible:FarmLightsLogic.recommend([r],material,color,broken).length===1,slots:r.slotsKnown?r.slots:[{material:r.config.material,color:r.config.color,source:'manual fallback'}],currentFiles:groups.current.map(x=>x.name),recentFiles:groups.recent.map(x=>x.name),currentEstimatedMinutes:groups.current[0]?.estimatedMinutes??null,remainingMinutes:r.state==='printing'?r.minutes??null:null};})};

  }

  (async()=>{try{const stored=globalThis.chrome?.runtime?.id?(await chrome.runtime.sendMessage({type:'get-settings',key})).value:JSON.parse(localStorage.getItem(key)||'null');if(stored?.printers)settings={...settings,...stored};}catch{}scan();void syncHardware();const scanTimer=setInterval(()=>{if(!chrome.runtime?.id){clearInterval(scanTimer);clearInterval(hardwareTimer);showPanelError(Error('Printability was updated. Refresh this dashboard to reconnect.'));return;}try{scan();}catch(e){showPanelError(e);}},1500);const hardwareTimer=setInterval(syncHardware,2000);window.addEventListener('hashchange',changed);})().catch(showPanelError);

})();
