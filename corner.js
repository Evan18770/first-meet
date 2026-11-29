'use strict';
(() => {
  const DEFAULTS = {formEndpoint:'',endDate:'2026-12-31',travelStart:'2026-12-12',travelEnd:'2026-12-17',memories:[]};
  const config = Object.assign({}, DEFAULTS, typeof window !== 'undefined' ? window.CORNER_CONFIG || {} : {});
  const STORAGE_KEY = 'jieNingCorner:v2';
  const VIEWS = ['welcome','reflection','availability','activity','note','goodbye','sent','home','message'];
  const ACTIVITIES = [
    {id:'coffee',icon:'☕',title:'Coffee & dessert',description:'Somewhere cosy. A little more time to talk.',reply:'Another coffee with u sounds pretty lovely to me.'},
    {id:'makan',icon:'🍽️',title:'Another makan date',description:'Good food, and getting to know u a little better.',reply:'Good food and your company. I’m quite happy with that plan haha.'},
    {id:'craft',icon:'🧵',title:'A tiny craft adventure',description:'Beginner friendly. Hopefully teacher friendly too haha.',reply:'Let’s try to graduate together, rather than get remembered by the teacher haha.'},
    {id:'christmas',icon:'✨',title:'A Christmas wander',description:'A few lights, a little walk, maybe a coffee.',reply:'A little Christmas sparkle and some time with u. That sounds nice ☺️'},
    {id:'you-decide',icon:'🎲',title:'U decide, I’ll show up',description:'Pick your favourites too, if u like. I’ll sort out the little details.',reply:'Okay, I’ll plan something nice. U just bring yourself ☺️'}
  ];
  const SLOTS = {
    morning:'Morning', lunch:'Lunch', afternoon:'Afternoon', early:'Before 4 pm',
    evening:'Evening · after 7 pm', later:'Evening · after 8 pm', countdown:'Count down to 2027 together · after 9 pm', flexible:'Flexible', tbc:'Time to confirm'
  };
  const SPECIAL_DATES = {
    '2026-12-24': {
      label:'Christmas Eve',icon:'🎄',dayOff:false,
      note:'A little Christmas Eve dinner with u? I’d be quite happy spending some of it together ☺️',
      slots:{evening:'Christmas Eve dinner · after 7 pm'}
    },
    '2026-12-25': {
      label:'Christmas Day',icon:'🎁',dayOff:true,
      note:'A slow Christmas morning, a cosy lunch, or a little evening sparkle — any of those with u sounds lovely.',
      slots:{morning:'A slow Christmas morning',lunch:'Christmas lunch',afternoon:'A cosy Christmas afternoon',evening:'Christmas dinner & lights'}
    },
    '2026-12-31': {
      label:'New Year’s Eve',icon:'✨',dayOff:false,
      note:'One last little date of 2026? Dinner, or maybe a countdown together. Whichever feels nice for u.',
      slots:{evening:'New Year’s Eve dinner · after 7 pm'}
    }
  };
  function activitySelection(ids) {
    return Array.isArray(ids) ? [...new Set(ids)].filter(id=>ACTIVITIES.some(a=>a.id===id)) : [];
  }
  function toggleActivity(ids,id) {
    const selected=activitySelection(ids);
    if(!ACTIVITIES.some(a=>a.id===id))return selected;
    return selected.includes(id)?selected.filter(value=>value!==id):[...selected,id];
  }
  function activityReply(ids) {
    const selected=activitySelection(ids),delegated=selected.includes('you-decide');
    const favourites=ACTIVITIES.filter(a=>a.id!=='you-decide'&&selected.includes(a.id));
    const key=favourites.map(a=>a.id).join('+');
    if(selected.length===ACTIVITIES.length)return 'All of them, and u’re leaving the planning to me too? Wah, now I have a little wish list of things to try with u. We’ll start with one lovely date, haha ☺️';
    if(!favourites.length)return delegated?ACTIVITIES.find(a=>a.id==='you-decide').reply:'';
    const combinations={
      'coffee+makan':'A meal, then coffee? That sounds like a very nice excuse to spend a little longer with u haha.',
      'coffee+craft':'Make something slightly questionable, then reward ourselves with coffee? I like this plan already haha.',
      'coffee+christmas':'Christmas lights, coffee, and u. That’s quite a lovely combination ☺️',
      'makan+craft':'A little making, a little makan. Hopefully we’re better at eating than crafting haha.',
      'makan+christmas':'Good food and a little Christmas sparkle? I’ll find somewhere nice for us.',
      'craft+christmas':'A handmade little something and a Christmas wander? This one feels extra cute.',
      'coffee+makan+craft':'Three little favourites? Make something, makan something, sip something… u’ve given me a very cute shortlist haha.',
      'coffee+makan+christmas':'Food, coffee, and Christmas lights. Wah, u’ve picked a very cosy little adventure ☺️',
      'coffee+craft+christmas':'Something handmade, something sweet, a little Christmas sparkle. I’m already quite fond of this idea.',
      'makan+craft+christmas':'Makan, making things, and a little festive wandering? Plenty of little possibilities for a lovely date.',
      'coffee+makan+craft+christmas':'All four little adventures? Wah, now I have a tiny wish list of things to try with u. We’ll start with one lovely date, haha.'
    };
    const text=combinations[key]||favourites[0].reply;
    return text+(delegated?' And the little details? Leave those to me ☺️':'');
  }
  function slotLabel(iso,id) {return SPECIAL_DATES[iso]?.slots[id]||SLOTS[id];}
  function occasionLabel(iso) {return dateLabel(iso)+(SPECIAL_DATES[iso]?' · '+SPECIAL_DATES[iso].label:'');}
  function needsTripCheck(iso) {return iso>config.travelEnd&&iso<'2026-12-21';}
  function createMusicController(audio,options={}) {
    let enabled=options.enabled!==false,pending=null;
    audio.volume=.2;audio.loop=true;audio.preload='auto';audio.autoplay=enabled;
    const sync=()=>options.onChange?.({enabled,playing:!audio.paused&&!audio.ended,pending:Boolean(pending)});
    const remember=()=>options.onPreference?.(enabled);
    function start(){
      if(!enabled){sync();return Promise.resolve(false);}
      if(pending)return pending;
      let result;
      try{result=audio.play();}catch{sync();return Promise.resolve(false);}
      pending=Promise.resolve(result).then(()=>{if(!enabled)audio.pause();return enabled&&!audio.paused;},()=>false).finally(()=>{pending=null;sync();});
      sync();return pending;
    }
    function stop(){enabled=false;audio.autoplay=false;audio.pause();remember();sync();}
    function toggle(){
      if(enabled&&(!audio.paused||pending)){stop();return Promise.resolve(false);}
      enabled=true;audio.autoplay=true;remember();return start();
    }
    return {start,stop,toggle,sync,resumeOnGesture:()=>enabled&&audio.paused?start():Promise.resolve(!audio.paused)};
  }
  function validISO(value) {
    if(typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const date = new Date(value + 'T00:00:00Z');
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0,10) === value;
  }
  function malaysiaToday(now = new Date()) {
    const parts = new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Kuala_Lumpur',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now);
    const get = name => parts.find(part => part.type === name).value;
    return `${get('year')}-${get('month')}-${get('day')}`;
  }
  function datePolicy(iso, now = new Date(), settings = config) {
    if(!validISO(iso)) return {allowed:false,reason:'Invalid date'};
    const day = new Date(iso+'T00:00:00Z').getUTCDay();
    const weekend = day === 0 || day === 6;
    const special = SPECIAL_DATES[iso]||null;
    const travel = iso >= settings.travelStart && iso <= settings.travelEnd;
    const past = iso <= malaysiaToday(now);
    return {weekend,special,daytimeAllowed:weekend||Boolean(special?.dayOff),travel,past,afterTrip:iso>settings.travelEnd,
      allowed:!past && !travel && iso <= settings.endDate,
      reason:travel?'Kept aside for your trip':past?'This date has passed or is today':iso>settings.endDate?'Outside this little calendar':''};
  }
  function slotsFor(iso) {
    const day = new Date(iso+'T00:00:00Z').getUTCDay();
    if(iso === '2026-12-06') return ['morning','lunch','early','evening','flexible','tbc'];
    if(iso === '2026-12-17') return [];
    if(iso === '2026-12-24') return ['evening','tbc'];
    if(iso === '2026-12-31') return ['evening','countdown','tbc'];
    if(SPECIAL_DATES[iso]?.dayOff)return ['morning','lunch','afternoon','evening','flexible','tbc'];
    return day === 0 || day === 6
      ? ['morning','lunch','afternoon','evening','flexible','tbc']
      : ['evening','later','tbc'];
  }
  function dateLabel(iso) {
    return new Intl.DateTimeFormat('en-GB',{timeZone:'UTC',weekday:'short',day:'numeric',month:'short',year:'numeric'}).format(new Date(iso+'T00:00:00Z'));
  }
  function blankState() {
    return {version:2,view:'welcome',firstDate:null,intent:null,dates:{},later:null,activities:[],idea:'',message:'',goodbyeMessage:'',quickMessage:'',sentAt:null,sentKind:null,noteContext:'letter',noteReturn:'welcome'};
  }
  function cleanString(value,max) { return typeof value === 'string' ? value.slice(0,max) : ''; }
  function sanitizeDraft(raw, now = new Date()) {
    const clean = blankState();
    if(!raw || typeof raw !== 'object' || Array.isArray(raw) || raw.version !== 2) return clean;
    clean.view = VIEWS.includes(raw.view) ? raw.view : 'welcome';
    clean.firstDate = ['nice','not-great'].includes(raw.firstDate) ? raw.firstDate : null;
    clean.intent = ['again','try','stop'].includes(raw.intent) ? raw.intent : null;
    clean.later = ['not-sure','after-trip'].includes(raw.later) ? raw.later : null;
    clean.activities = activitySelection(raw.activities);
    for(const field of ['idea','message','goodbyeMessage','quickMessage']) clean[field] = cleanString(raw[field],field==='idea'?300:3000);
    if(raw.dates && typeof raw.dates === 'object' && !Array.isArray(raw.dates)) {
      for(const iso of Object.keys(raw.dates).sort()) {
        if(!datePolicy(iso,now).allowed) continue;
        const values = Array.isArray(raw.dates[iso]) ? [...new Set(raw.dates[iso])].filter(id=>slotsFor(iso).includes(id)) : [];
        clean.dates[iso] = values.length ? values : ['tbc'];
        if(clean.dates[iso].some(id=>id==='tbc'||id==='flexible')) clean.dates[iso] = [clean.dates[iso].includes('flexible')?'flexible':'tbc'];
      }
    }
    if(Object.keys(clean.dates).length) clean.later = null;
    if(typeof raw.sentAt === 'string' && Number.isFinite(Date.parse(raw.sentAt))) clean.sentAt=raw.sentAt;
    clean.sentKind = ['plan','note','goodbye','message'].includes(raw.sentKind) ? raw.sentKind : null;
    clean.noteContext = raw.noteContext==='plan' ? 'plan' : 'letter';
    clean.noteReturn = VIEWS.includes(raw.noteReturn) && raw.noteReturn!=='note' ? raw.noteReturn : 'welcome';
    if(clean.sentAt && clean.view==='sent') clean.view = clean.sentKind==='goodbye'?'goodbye':'home';
    return clean;
  }
  function hasDate(state) { return Object.keys(state.dates).length>0 || Boolean(state.later); }
  function hasActivity(state) { return state.activities.length>0 || Boolean(state.idea.trim()); }
  function hasPlan(state) { return ['again','try'].includes(state.intent) && hasDate(state) && hasActivity(state); }
  function planText(state) {
    const dates=Object.keys(state.dates).sort().map(iso=>`${occasionLabel(iso)} — ${state.dates[iso].map(id=>slotLabel(iso,id)).join(' / ')}${needsTripCheck(iso)?' (after-trip availability to confirm)':''}`);
    const when=dates.length ? dates.join('\n') : state.later==='after-trip'?'After my trip — check dates together':state.later==='not-sure'?'Not sure yet — I’ll let u know':'To be decided together';
    const activities=state.activities.map(id=>ACTIVITIES.find(a=>a.id===id)?.title).filter(Boolean);
    return `Possible dates (Malaysia time):\n${when}\n\nSounds nice:\n${activities.join(' + ')||'To be decided together'}${state.idea.trim()?'\nMy own idea: '+state.idea.trim():''}\n\nThese are possibilities. We’ll confirm the actual plan together.`;
  }
  function buildPayload(state,kind) {
    const text = kind==='goodbye' ? state.goodbyeMessage.trim() : kind==='message' ? state.quickMessage.trim() : state.message.trim();
    const first = state.firstDate==='nice'?'Pretty nice — happy to meet again':state.firstDate==='not-great'?'First date could have been better':'Not answered';
    const body = kind==='plan'
      ? `Our next little date ♡\n\nFirst date: ${first}\nNext step: ${state.intent==='try'?'Give it another little try':'Happy to meet again'}\n\n${planText(state)}\n\nA note for 艺丰:\n${text||'(No extra note)'} `
      : kind==='goodbye'
      ? `First-date feedback\n\nFirst date: ${first}\nNext step: I’d rather leave it here.\n\nA note for 艺丰:\n${text||'(No extra note)'}`
      : `A little note for 艺丰 ♡\n\n${text}`;
    return {
      subject:kind==='plan'?'Our next little date ♡':kind==='goodbye'?'A little first-date update':'A little note from this corner 💌',
      message:body.trim(),kind,
      ...(kind==='plan'?{first_date:first,possible_dates:JSON.stringify(Object.keys(state.dates).sort().map(date=>({date,timeZone:'Asia/Kuala_Lumpur',times:state.dates[date].map(id=>slotLabel(date,id)),...(SPECIAL_DATES[date]?{occasion:SPECIAL_DATES[date].label}:{})}))),date_flexibility:state.later||'',activities:state.activities.map(id=>ACTIVITIES.find(a=>a.id===id)?.title).join(' + '),own_idea:state.idea.trim()}:{}),
      page_version:'jie-ning-corner-v2-music'
    };
  }
  function validEndpoint(endpoint) { return typeof endpoint==='string' && /^https:\/\/formspree\.io\/f\/[a-zA-Z0-9]+$/.test(endpoint); }
  async function postSubmission(endpoint,payload,fetcher) {
    if(!validEndpoint(endpoint)) throw new Error('not-configured');
    const controller = new AbortController();
    const timeout = setTimeout(()=>controller.abort(),20000);
    try {
      const response=await fetcher(endpoint,{method:'POST',headers:{'Accept':'application/json','Content-Type':'application/json'},body:JSON.stringify(payload),signal:controller.signal});
      let result={};
      try {result=await response.json();} catch {}
      if(!response.ok || result.ok===false || Array.isArray(result.errors)&&result.errors.length) {
        const error=new Error(response.status===429?'rate-limited':'delivery-failed'); error.status=response.status; throw error;
      }
      return true;
    } finally {clearTimeout(timeout);}
  }
  if(typeof document==='undefined') {
    if(typeof module!=='undefined') module.exports={validISO,malaysiaToday,datePolicy,slotsFor,slotLabel,dateLabel,occasionLabel,needsTripCheck,createMusicController,blankState,sanitizeDraft,hasPlan,planText,buildPayload,validEndpoint,postSubmission,ACTIVITIES,SPECIAL_DATES,activitySelection,toggleActivity,activityReply};
    return;
  }
  const $ = id=>document.getElementById(id);
  const storage = {read(){try{return JSON.parse(localStorage.getItem(STORAGE_KEY)||'null');}catch{return null;}},write(value){try{localStorage.setItem(STORAGE_KEY,JSON.stringify(value));}catch{}},remove(){try{localStorage.removeItem(STORAGE_KEY);}catch{}}};
  let state=sanitizeDraft(storage.read());
  let displayedMonth='2026-12';
  let sending=false,resetFocus=null;
  const endpoint=typeof config.formEndpoint==='string'?config.formEndpoint.trim():'';
  const deliveryReady=validEndpoint(endpoint);
  const save=()=>storage.write(state);
  function node(tag,className,text) {const element=document.createElement(tag);if(className)element.className=className;if(text!==undefined)element.textContent=text;return element;}
  function svgDrawing(symbol,className) {
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('class',className);svg.setAttribute('aria-hidden','true');
    const use=document.createElementNS('http://www.w3.org/2000/svg','use');use.setAttribute('href','#'+symbol);svg.appendChild(use);return svg;
  }
  function reply(id,text,error=false) {const el=$(id);el.textContent=text||'';el.hidden=!text;el.classList.toggle('error',error);}
  function saveAndRefresh(){save();renderWelcome();renderDates();renderActivities();renderSummary();}
  function pruneDates() {
    const before=Object.keys(state.dates).length;
    for(const iso of Object.keys(state.dates)) if(!datePolicy(iso).allowed)delete state.dates[iso];
    if(before!==Object.keys(state.dates).length)save();
    return before!==Object.keys(state.dates).length;
  }
  function show(view,focus=true) {
    if(!VIEWS.includes(view))view='welcome';
    const expired=pruneDates();
    if(view==='activity'&&!hasDate(state))view='availability';
    if(view==='note'&&state.noteContext==='plan'&&!hasPlan(state))view=!hasDate(state)?'availability':'activity';
    state.view=view;
    document.querySelectorAll('.screen').forEach(el=>{el.hidden=el.id!=='screen-'+view;});
    const step={welcome:0,reflection:0,availability:1,activity:2,note:3,sent:3}[view];
    $('progress').hidden=step===undefined;
    document.querySelectorAll('[data-step]').forEach(el=>{const n=Number(el.dataset.step);el.classList.toggle('active',n===step);el.classList.toggle('done',n<step);if(n===step)el.setAttribute('aria-current','step');else el.removeAttribute('aria-current');});
    renderWelcome();renderCalendar();renderDates();renderActivities();renderSummary();
    $('message').value=state.message;$('goodbyeMessage').value=state.goodbyeMessage;$('quickMessage').value=state.quickMessage;$('activityIdea').value=state.idea;
    $('messageCount').textContent=`${state.message.length} / 3000`;
    if(state.sentAt){$('lastSent').hidden=false;$('lastSent').textContent='Last submitted '+new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Kuala_Lumpur',day:'numeric',month:'short',hour:'numeric',minute:'2-digit'}).format(new Date(state.sentAt))+' · Malaysia time';}
    if(expired&&view==='availability')reply('dateReply','A little date refresh: past dates have been cleared. Pick another, or we can check later.');
    save();
    if(focus){const screen=$('screen-'+view);screen.focus({preventScroll:true});if(window.scrollY>180)document.querySelector('.main-column').scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'start'});}
  }
  function renderWelcome(){const selected=state.firstDate==='nice'&&state.intent==='again';$('niceButton').classList.toggle('selected',selected);$('niceButton').setAttribute('aria-pressed',String(selected));$('welcomeReply').hidden=!selected;$('welcomeNext').disabled=!selected;}
  function renderMemories(){
    const list=$('memoryList');list.replaceChildren();
    const memories=Array.isArray(config.memories)?config.memories:[];
    for(const memory of memories){
      const card=node('article','memory-card');const time=node('time','memory-date',memory.dateLabel||memory.date);if(validISO(memory.date))time.dateTime=memory.date;
      card.append(time,svgDrawing('drawing-coffee','memory-drawing'),node('h3','',memory.title||'A little moment'),node('p','',memory.description||''));
      if(memory.caption)card.append(node('p','memory-caption',memory.caption));list.append(card);
    }
  }
  function renderCalendar(){
    const [year,month]=displayedMonth.split('-').map(Number);const date=new Date(Date.UTC(year,month-1,1));
    $('calendarTitle').textContent=date.toLocaleDateString('en-GB',{timeZone:'UTC',month:'long',year:'numeric'});
    document.querySelectorAll('[data-month]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.month===displayedMonth)));
    const grid=$('calendarGrid');grid.replaceChildren();grid.setAttribute('aria-label',$('calendarTitle').textContent+' dates');
    const offset=(date.getUTCDay()+6)%7;for(let i=0;i<offset;i++){const blank=node('span');blank.setAttribute('aria-hidden','true');grid.append(blank);}
    const length=new Date(Date.UTC(year,month,0)).getUTCDate();
    for(let day=1;day<=length;day++){
      const iso=`${displayedMonth}-${String(day).padStart(2,'0')}`;const policy=datePolicy(iso);const button=node('button','day',String(day));button.type='button';button.dataset.date=iso;button.disabled=!policy.allowed;
      button.classList.toggle('travel',policy.travel&&!policy.past);button.classList.toggle('weekend',policy.weekend);button.classList.toggle('special',Boolean(policy.special));button.setAttribute('aria-pressed',String(Boolean(state.dates[iso])));
      if(policy.special){const icon=node('span','day-special-icon',policy.special.icon);icon.setAttribute('aria-hidden','true');button.append(icon);button.title=policy.special.label;}
      button.setAttribute('aria-label',`${occasionLabel(iso)}${policy.reason?' — '+policy.reason:policy.special?.dayOff?' — public holiday, daytime or evening':policy.weekend?' — weekend':' — after work'}${needsTripCheck(iso)&&policy.allowed?' — after-trip availability to confirm':''}`);if(policy.reason)button.title=policy.reason;
      grid.append(button);
    }
    const festive=$('festiveDates');festive.replaceChildren();festive.hidden=displayedMonth!=='2026-12';
    for(const [iso,special] of Object.entries(SPECIAL_DATES)){
      const button=node('button','festive-date');button.type='button';button.dataset.date=iso;button.disabled=!datePolicy(iso).allowed;
      button.setAttribute('aria-pressed',String(Boolean(state.dates[iso])));button.setAttribute('aria-label',`Choose ${occasionLabel(iso)}`);
      const icon=node('span','festive-icon',special.icon);icon.setAttribute('aria-hidden','true');
      button.append(icon,node('strong','',iso.slice(-2)+' Dec'),node('span','festive-label',special.label));festive.append(button);
    }
  }
  function renderDates(){
    const list=$('selectedDates');list.replaceChildren();const selected=Object.keys(state.dates).sort();
    for(const iso of selected){
      const card=node('div','date-card'),header=node('div','date-card-header');header.append(node('span','',occasionLabel(iso)));
      if(SPECIAL_DATES[iso])card.classList.add('festive-card');
      const remove=node('button','remove-date','×');remove.type='button';remove.dataset.removeDate=iso;remove.setAttribute('aria-label','Remove '+dateLabel(iso));header.append(remove);card.append(header);
      const chips=node('div','time-chips');chips.setAttribute('role','group');chips.setAttribute('aria-label','Possible times for '+dateLabel(iso));
      for(const slot of slotsFor(iso)){const chip=node('button','time-chip',slotLabel(iso,slot));chip.type='button';chip.dataset.slot=slot;chip.dataset.forDate=iso;chip.setAttribute('aria-pressed',String(state.dates[iso].includes(slot)));chips.append(chip);}card.append(chips);
      if(SPECIAL_DATES[iso])card.append(node('p','date-note festive-note',SPECIAL_DATES[iso].note));
      if(iso==='2026-12-06')card.append(node('p','date-note','I have a sewing class from 4–6 pm. Before that, or an evening together, would be lovely.'));
      if(needsTripCheck(iso))card.append(node('p','date-note','After your trip, if u’re back by then — we’ll check together.'));
      if(!datePolicy(iso).daytimeAllowed)card.append(node('p','date-note','After work only. We can settle the exact time together.'));
      list.append(card);
    }
    document.querySelectorAll('[data-later]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.later===state.later)));
    $('availabilityNext').disabled=!hasDate(state);
    const festiveCount=selected.filter(iso=>SPECIAL_DATES[iso]).length;
    reply('dateReply',state.later==='after-trip'?'Go enjoy your trip first. We’ll find a little slot when u’re back ☺️':state.later==='not-sure'?'No rush. This question can wait — the next one is more fun haha.':festiveCount>1?'A few extra-special possibilities ☺️ Let’s see which one works for both of us.':selected.length===1&&festiveCount?SPECIAL_DATES[selected[0]].note:selected.length>1?'Wah, suddenly I have options haha.':selected.length===1?'A little possibility found ☺️ We’ll confirm together.':'');
  }
  function renderActivities(){
    const group=$('activityChoices');group.replaceChildren();
    for(const activity of ACTIVITIES){
      const button=node('button','choice');button.type='button';button.dataset.activity=activity.id;button.classList.toggle('selected',state.activities.includes(activity.id));button.setAttribute('aria-pressed',String(state.activities.includes(activity.id)));
      const row=node('span','choice-row'),icon=node('span','choice-icon',activity.icon),text=node('span');icon.setAttribute('aria-hidden','true');text.append(node('strong','',activity.title),node('small','',activity.description));const check=node('span','choice-check','✓');check.setAttribute('aria-hidden','true');row.append(icon,text,check);button.append(row);group.append(button);
    }
    $('activityNext').disabled=!hasActivity(state);
    const all=state.activities.length===ACTIVITIES.length;
    $('selectAllActivities').textContent=all?'Clear my choices':'All of them sound nice';$('selectAllActivities').setAttribute('aria-pressed',String(all));
    $('activityCount').textContent=state.activities.length?`${state.activities.length} ${state.activities.length===1?'choice':'choices'} picked`:'';
    reply('activityReply',activityReply(state.activities));
  }
  function renderSummary(){
    const plan=state.noteContext==='plan';$('summaryDetails').hidden=!plan;if(plan)$('summaryContent').textContent=planText(state);
    $('noteBack').textContent=plan?'Back to our little plan':'Back to where we were';
  }
  function openNote(){state.noteReturn=state.view==='note'?state.noteReturn:state.view;state.noteContext=hasPlan(state)?'plan':'letter';show('note');}
  function updateTimes(iso,slot){
    if(!datePolicy(iso).allowed||!slotsFor(iso).includes(slot)||!state.dates[iso])return;
    let slots=state.dates[iso];
    if(slot==='tbc'||slot==='flexible')slots=[slot];
    else{slots=slots.filter(id=>id!=='tbc'&&id!=='flexible');slots=slots.includes(slot)?slots.filter(id=>id!==slot):[...slots,slot];if(!slots.length)slots=['tbc'];}
    state.dates[iso]=slots;save();renderDates();
    const focused=[...document.querySelectorAll('[data-slot]')].find(el=>el.dataset.forDate===iso&&el.dataset.slot===slot);focused?.focus({preventScroll:true});
  }
  document.querySelectorAll('[data-show]').forEach(button=>button.addEventListener('click',()=>show(button.dataset.show)));
  document.querySelectorAll('[data-open-note]').forEach(button=>button.addEventListener('click',openNote));
  $('niceButton').addEventListener('click',()=>{state.firstDate='nice';state.intent='again';save();renderWelcome();});
  $('notGreatButton').addEventListener('click',()=>{state.firstDate='not-great';state.intent=null;show('reflection');});
  $('welcomeNext').addEventListener('click',()=>{if(state.firstDate==='nice'&&state.intent==='again')show('availability');});
  $('tryAgainButton').addEventListener('click',()=>{state.intent='try';show('availability');});
  $('stopButton').addEventListener('click',()=>{state.intent='stop';show('goodbye');});
  $('availabilityBack').addEventListener('click',()=>show(state.firstDate==='not-great'?'reflection':'welcome'));
  $('availabilityNext').addEventListener('click',()=>{pruneDates();if(hasDate(state))show('activity');else{renderCalendar();renderDates();}});
  document.querySelectorAll('[data-month]').forEach(button=>button.addEventListener('click',()=>{displayedMonth=button.dataset.month;renderCalendar();}));
  function selectCalendarDate(event){
    const button=event.target.closest('[data-date]');if(!button||button.disabled)return;const iso=button.dataset.date;if(!datePolicy(iso).allowed)return;
    if(state.dates[iso])delete state.dates[iso];else state.dates[iso]=['tbc'];state.later=null;save();renderCalendar();renderDates();
    $('calendarGrid').querySelector(`[data-date="${iso}"]`)?.focus({preventScroll:true});
  }
  $('calendarGrid').addEventListener('click',selectCalendarDate);
  $('festiveDates').addEventListener('click',selectCalendarDate);
  $('selectedDates').addEventListener('click',event=>{
    const remove=event.target.closest('[data-remove-date]');if(remove){delete state.dates[remove.dataset.removeDate];save();renderCalendar();renderDates();return;}
    const chip=event.target.closest('[data-slot]');if(chip)updateTimes(chip.dataset.forDate,chip.dataset.slot);
  });
  document.querySelectorAll('[data-later]').forEach(button=>button.addEventListener('click',()=>{state.later=state.later===button.dataset.later?null:button.dataset.later;if(state.later)state.dates={};save();renderCalendar();renderDates();}));
  $('activityChoices').addEventListener('click',event=>{
    const button=event.target.closest('[data-activity]');if(!button)return;const id=button.dataset.activity;
    state.activities=toggleActivity(state.activities,id);
    save();renderActivities();[...document.querySelectorAll('[data-activity]')].find(el=>el.dataset.activity===id)?.focus({preventScroll:true});
  });
  $('selectAllActivities').addEventListener('click',()=>{state.activities=state.activities.length===ACTIVITIES.length?[]:ACTIVITIES.map(a=>a.id);save();renderActivities();});
  $('activityIdea').addEventListener('input',event=>{state.idea=event.target.value.slice(0,300);save();$('activityNext').disabled=!hasActivity(state);});
  $('activityNext').addEventListener('click',()=>{if(hasActivity(state)){state.noteContext='plan';state.noteReturn='activity';show('note');$('summaryDetails').open=true;}});
  $('editPlanButton').addEventListener('click',()=>show('availability'));
  $('noteBack').addEventListener('click',()=>show(state.noteContext==='plan'?'activity':state.noteReturn));
  $('homePlan').addEventListener('click',()=>{state.intent=state.firstDate==='not-great'?'try':'again';show('availability');});
  $('homeMessage').addEventListener('click',()=>show('message'));
  for(const [id,field] of [['message','message'],['goodbyeMessage','goodbyeMessage'],['quickMessage','quickMessage']])$(id).addEventListener('input',event=>{state[field]=event.target.value.slice(0,3000);save();if(id==='message')$('messageCount').textContent=`${state.message.length} / 3000`;});
  function statusId(kind){return kind==='goodbye'?'goodbyeStatus':kind==='message'?'quickStatus':'sendStatus';}
  function canSubmit(kind){
    const expired=pruneDates();
    if(kind==='plan'&&!hasPlan(state)){show(!hasDate(state)?'availability':'activity');if(expired)reply('dateReply','Those dates have passed. Pick a fresh little possibility, or choose “Not sure yet”.');return false;}
    if(kind==='goodbye'&&state.intent!=='stop')return false;
    if((kind==='note'&&!state.message.trim())||(kind==='message'&&!state.quickMessage.trim())){reply(statusId(kind),'A tiny message first? Even just “hi” is lovely ☺️');$(kind==='message'?'quickMessage':'message').focus();return false;}
    return true;
  }
  async function copy(kind){
    if(!canSubmit(kind))return;
    const text=buildPayload(state,kind).message;
    let copied=false;
    try{if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(text);copied=true;}}catch{}
    if(!copied){
      const textarea=node('textarea');textarea.value=text;textarea.setAttribute('readonly','');textarea.style.cssText='position:fixed;top:0;left:0;width:1px;height:1px;opacity:.01';document.body.append(textarea);textarea.select();
      try{copied=document.execCommand('copy');}catch{}textarea.remove();
    }
    if(copied){reply(statusId(kind),'Copied ♡ Now paste it into our Instagram chat. Nothing has been emailed.');}
    else{
      const box=$(statusId(kind));box.hidden=false;box.classList.remove('error');box.replaceChildren(node('p','','Copy didn’t work here. Long-press the text below and copy it into our chat.'));
      const field=node('textarea','input');field.value=text;field.readOnly=true;field.rows=7;field.setAttribute('aria-label','Your message to copy');box.append(field);field.focus();field.select();
    }
    save();
  }
  async function send(kind){
    if(sending||!canSubmit(kind))return;
    if(!deliveryReady){await copy(kind);return;}
    const honey=$('noteForm').elements.namedItem('_gotcha');if(honey?.value){reply(statusId(kind),'Please leave the extra field empty, then try again.',true);return;}
    sending=true;const buttons=[$('sendButton'),$('goodbyeSend'),$('quickSend')];const labels=buttons.map(el=>el.textContent);
    buttons.forEach(el=>{el.disabled=true;el.textContent='Sending…';});reply(statusId(kind),'Sending your little message…');
    const payload=buildPayload(state,kind);payload.submitted_at=new Date().toISOString();payload.submission_id=typeof crypto.randomUUID==='function'?crypto.randomUUID():Date.now().toString(36)+Math.random().toString(36).slice(2);payload._gotcha='';
    try{
      await postSubmission(endpoint,payload,window.fetch.bind(window));
      state.sentAt=new Date().toISOString();state.sentKind=kind;
      if(kind==='goodbye'){
        reply('goodbyeStatus','Your message has been submitted. Thank u for telling me.');save();
      }else{
        $('sentDescription').textContent=kind==='plan'?'Your choices and note have been submitted. I’ll take it from here, 大头虾小姐 haha.':'Your little message has been submitted. Thank u for leaving it here ♡';show('sent');
      }
    }catch(error){
      const text=error.message==='rate-limited'?'A little delivery pause. Please try again later, or copy it into our chat. Your draft is still here.':error.name==='AbortError'?'Delivery took too long to confirm. It may have arrived, so check with me before trying again. Your draft is still here.':'I couldn’t confirm delivery. Your draft is still here — try again, or copy it into our chat.';
      reply(statusId(kind),text,true);save();
    }finally{sending=false;buttons.forEach((el,index)=>{el.disabled=false;el.textContent=labels[index];});}
  }
  $('noteForm').addEventListener('submit',event=>{event.preventDefault();send(state.noteContext==='plan'?'plan':'note');});
  document.querySelectorAll('[data-copy]').forEach(button=>button.addEventListener('click',()=>copy(state.noteContext==='plan'?'plan':'note')));
  $('goodbyeSend').addEventListener('click',()=>send('goodbye'));$('goodbyeCopy').addEventListener('click',()=>copy('goodbye'));
  $('quickSend').addEventListener('click',()=>send('message'));$('quickCopy').addEventListener('click',()=>copy('message'));
  if(!deliveryReady){
    $('sendButton').textContent='Copy for our Instagram chat 💌';$('goodbyeSend').textContent='Copy for our Instagram chat';$('quickSend').textContent='Copy for our Instagram chat 💌';
    document.querySelectorAll('[data-copy]').forEach(button=>button.hidden=true);$('goodbyeCopy').hidden=true;$('quickCopy').hidden=true;
    for(const id of ['deliveryNote','goodbyeDelivery','quickDelivery']){const label=$(id);if(label)label.textContent='For now, copy your choices or note and paste them into our Instagram chat.';}
  }
  function scrollMemories(){$('memories').scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'start'});}
  $('momentsButton').addEventListener('click',scrollMemories);$('mobileMoments').addEventListener('click',scrollMemories);
  const audio=$('bgm'),musicButton=$('musicButton');let musicUnavailable=false,musicEnabled=true;
  try{musicEnabled=localStorage.getItem('jieNingCorner:music')!=='off';}catch{}
  const music=createMusicController(audio,{
    enabled:musicEnabled,
    onPreference:enabled=>{try{localStorage.setItem('jieNingCorner:music',enabled?'on':'off');}catch{}},
    onChange:({enabled,playing,pending})=>{
      musicButton.setAttribute('aria-pressed',String(playing));
      musicButton.textContent=musicUnavailable?'♫ unavailable':playing?'♫ music on':!enabled?'♫ music off':pending?'♫ starting…':'♫ tap for music';
    }
  });
  musicButton.addEventListener('click',()=>music.toggle());
  for(const eventName of ['pointerup','click','keydown'])document.addEventListener(eventName,event=>{
    if(!event.isTrusted||event.target.closest?.('#musicButton')||musicUnavailable)return;
    music.resumeOnGesture();
  },{capture:true,passive:true});
  for(const eventName of ['play','pause','ended'])audio.addEventListener(eventName,music.sync);
  audio.addEventListener('error',()=>{musicUnavailable=true;music.sync();});
  music.start();
  function closeReset(){$('resetPanel').hidden=true;document.querySelector('.site-header').inert=false;document.querySelector('main').inert=false;document.querySelector('.site-footer').inert=false;resetFocus?.focus();}
  document.querySelectorAll('[data-reset]').forEach(button=>button.addEventListener('click',()=>{resetFocus=button;$('resetPanel').hidden=false;document.querySelector('.site-header').inert=true;document.querySelector('main').inert=true;document.querySelector('.site-footer').inert=true;$('cancelReset').focus();}));
  $('cancelReset').addEventListener('click',closeReset);
  $('confirmReset').addEventListener('click',()=>{if(sending)return;const sentAt=state.sentAt,sentKind=state.sentKind;storage.remove();state=blankState();state.sentAt=sentAt;state.sentKind=sentKind;for(const id of ['sendStatus','goodbyeStatus','quickStatus'])reply(id,'');closeReset();show('welcome');});
  $('resetPanel').addEventListener('keydown',event=>{if(event.key==='Escape'){event.preventDefault();closeReset();}if(event.key==='Tab'){const first=$('cancelReset'),last=$('confirmReset');if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus();}else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}}});
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'){const expired=pruneDates();if(expired&&['availability','activity'].includes(state.view))show('availability',false);}});
  renderMemories();show(state.view,false);
})();
