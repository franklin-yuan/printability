/* Search the files already rendered by 3DPrinterOS. Never hide or reparent native controls. */
globalThis.PrintyGrid = (() => {
  let dialog, list, search, count, browse, currentRows, options, signature;
  const el=(tag,text,cls)=>{
    const node=document.createElement(tag);
    if(text!==undefined)node.textContent=text;
    if(cls)node.className=cls;
    return node;
  };
  const button=(text,action)=>{
    const node=el('button',text);
    node.type='button';
    node.onclick=action;
    return node;
  };

  function close(){
    if(dialog?.open)dialog.close();
  }

  function open(shadow,rows,settings,showPrinter){
    if(dialog?.open)return;
    browse=showPrinter;
    dialog=el('dialog');
    dialog.className='printability-files';
    dialog.setAttribute('aria-labelledby','printability-files-title');
    const style=el('style');
    style.textContent=`
      dialog.printability-files{padding:0;border:1px solid #a9bdcd;border-radius:12px;width:min(900px,94vw);max-height:88dvh;background:#eff4fa;color:#122334;box-shadow:0 15px 60px #08121e45}
      .printability-files[open]{display:flex;flex-direction:column}
      .printability-files::backdrop{background:#09182bac}
      .printability-files header{gap:14px;padding:18px}
      .file-filters{display:flex;align-items:center;flex-wrap:wrap;gap:8px;padding:14px 18px;background:white}
      .file-filters input{flex:1 1 260px;min-width:0}
      .file-filters span{font-size:13px;color:#476077}
      .file-grid{overflow:auto;display:grid;grid-template-columns:repeat(auto-fit,minmax(min(320px,100%),1fr));align-items:start;gap:14px;padding:18px;overscroll-behavior:contain}
      .file-grid article{border:1px solid #d2dfec;border-radius:8px;background:white;padding:16px;min-width:0}
      .file-grid .row{align-items:baseline;flex-wrap:wrap;gap:6px}
      .file-grid .tag{font-size:13px;font-weight:600;color:#1b5676}
      .file-grid .job{padding:12px 0 0;margin-top:12px;border-top:1px solid #dce5ee;display:flex;align-items:center;gap:10px;justify-content:space-between}
      .file-grid button{font-size:13px;padding:6px 10px}
      .file-grid .job button{flex:none}
      .file-grid .job p{margin:2px 0}
      .file-grid img{width:56px;height:56px;object-fit:contain}
      .file-grid .job>div{flex:1;min-width:0}
      .file-grid .more{margin-top:12px;width:100%}
      @media(max-width:440px){.file-grid{padding:9px}.file-grid .job{flex-wrap:wrap}.file-grid img{display:none}.file-grid article{padding:12px}}
    `;
    const header=el('header');
    const title=el('h2','Printer files');
    title.id='printability-files-title';
    header.append(title,button('Close',close));
    const filters=el('div',undefined,'file-filters');
    search=el('input');
    search.type='search';
    search.autofocus=true;
    search.placeholder='Search by file or printer name';
    search.setAttribute('aria-label',search.placeholder);
    count=el('span');
    count.setAttribute('role','status');
    filters.append(search,count);
    list=el('div',undefined,'file-grid');
    dialog.append(style,header,filters,list);
    shadow.append(dialog);
    const instance=dialog;
    instance.addEventListener('close',()=>{
      instance.remove();
      if(instance===dialog)dialog=null;
    },{once:true});
    search.oninput=()=>{list.scrollTop=0;render();};
    dialog.showModal();
    signature='';
    sync(rows,settings);
  }

  function sync(rows,settings){
    if(!dialog?.open)return;
    currentRows=rows;
    options=settings;
    const next=JSON.stringify([settings.recentMinutes,settings.collectionMinutes,
      rows.map(r=>[r.id,r.name,r.state,r.minutes,r.config,r.slots,r.jobs.map(({element,...job})=>job)])]);
    if(next===signature)return;
    signature=next;
    render();
  }

  function render(){
    const query=search.value.trim().toLowerCase();
    const top=list.scrollTop;
    list.replaceChildren();
    let total=0;
    for(const row of currentRows){
      const groups=FarmLightsLogic.groupJobs(row.jobs,options.recentMinutes);
      const jobs=[...groups.current,...groups.recent,...groups.older].filter(job=>
        row.name.toLowerCase().includes(query)||job.name.toLowerCase().includes(query));
      if(query&&!jobs.length&&!row.name.toLowerCase().includes(query))continue;
      total+=jobs.length;
      const article=el('article');
      const title=el('div',undefined,'row');
      const info=FarmLightsLogic.statusInfo(row);
      const wait=FarmLightsLogic.waitEstimate(row,options.collectionMinutes);
      title.append(el('h3',row.name),el('span',info.label+(wait.minutes?' · '+wait.label:''),'tag'));
      article.append(title);
      const spools=row.slotsKnown?row.slots:[row.config];
      article.append(el('p',spools.map(s=>[s.color,s.material].filter(Boolean).join(' ')).join(' / ')||'No filament reported','muted'));
      const current=()=>currentRows.find(item=>item.id===row.id);
      const actions=el('div',undefined,'row');
      actions.append(button('Show printer',()=>{if(current())browse(current());}));
      const camera=()=>current()?.card.querySelector('button[aria-label="Open live view"]');
      if(camera()&&!camera().disabled)actions.append(button('Live camera',()=>{close();camera()?.click();}));
      article.append(actions);
      let shown=0;
      const more=button('Show more files',appendBatch);
      more.className='more';
      function appendBatch(){
        more.remove();
        for(const job of jobs.slice(shown,shown+4)){
          const line=el('div',undefined,'job');
          const state=groups.current.includes(job)?'Current job':groups.recent.includes(job)?'Recent upload':job.state;
          const copy=el('div');
          copy.append(el('b',job.name||'Unnamed file'),el('p',state+(job.estimatedMinutes!=null?' · '+job.estimatedMinutes+' min total':''),'muted'));
          const src=job.element?.querySelector('img')?.src;
          if(src?.startsWith('https://')){
            const img=el('img');
            img.loading='lazy';img.alt='';img.src=src;
            img.onerror=()=>img.remove();
            line.append(img);
          }
          line.append(copy);
          if(job.element?.querySelector('.file-details-title')){
            const details=button('Details',()=>{
              const matches=current()?.jobs.filter(item=>item.id===job.id&&item.name===job.name);
              const control=matches?.length===1&&matches[0].element.querySelector('.file-details-title');
              if(!control?.isConnected){
                count.textContent='File changed. Check the original dashboard.';
                return;
              }
              browse(current());
              control.click();
            });
            details.setAttribute('aria-label','Details for '+job.name+' on '+row.name);
            line.append(details);
          }
          article.append(line);
          shown++;
        }
        if(shown<jobs.length){
          more.textContent='Show more files ('+(jobs.length-shown)+' left)';
          article.append(more);
        }
      }
      appendBatch();
      if(!jobs.length)article.append(el('p','No files listed.','muted'));
      list.append(article);
    }
    count.textContent=total+' file'+(total===1?'':'s')+' · '+list.childElementCount+' printer'+(list.childElementCount===1?'':'s');
    if(!list.childElementCount)list.append(el('p','No matches. Try a different name or clear the search.'));
    list.scrollTop=top;
  }
  return {open,close,sync};
})();
