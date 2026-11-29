const {test}=require('node:test');
const assert=require('node:assert/strict');
const c=require('../corner.js');
const now=new Date('2026-11-29T07:00:00Z');
const base=()=>({...c.blankState(),firstDate:'nice',intent:'again',dates:{'2026-12-06':['lunch'],'2026-12-31':['evening']},activities:['craft','coffee'],message:'A small note, with 中文 & <plain text>.'});

test('Malaysian date changes at local midnight, independently of device timezone',()=>{
 assert.equal(c.malaysiaToday(new Date('2026-11-29T15:59:59Z')),'2026-11-29');
 assert.equal(c.malaysiaToday(new Date('2026-11-29T16:00:00Z')),'2026-11-30');
});
test('calendar excludes today, past dates and dates after year-end',()=>{
 for(const d of ['2026-11-28','2026-11-29','2027-01-01','2026-02-30','bad'])assert.equal(c.datePolicy(d,now).allowed,false,d);
 for(const d of ['2026-11-30','2026-12-05','2026-12-06','2026-12-31'])assert.equal(c.datePolicy(d,now).allowed,true,d);
});
test('provisional travel block includes 12–17 December; later dates remain tentative',()=>{
 for(let d=12;d<=17;d++)assert.equal(c.datePolicy(`2026-12-${d}`,now).allowed,false);
 assert.equal(c.datePolicy('2026-12-18',now).allowed,true);
 assert.equal(c.datePolicy('2026-12-18',now).afterTrip,true);
});
test('weekday choices contain no daytime slots; weekends offer daytime',()=>{
 for(const d of ['2026-11-30','2026-12-01','2026-12-24'])for(const slot of c.slotsFor(d))assert(['evening','later','tbc'].includes(slot));
 assert(c.slotsFor('2026-12-05').includes('afternoon'));
});
test('6 December protects the 4–6 pm class and 17 December has no evening slots',()=>{
 assert(c.slotsFor('2026-12-06').includes('early'));
 assert(!c.slotsFor('2026-12-06').includes('afternoon'));
 assert(c.slotsFor('2026-12-06').includes('evening'));
 assert.deepEqual(c.slotsFor('2026-12-17'),[]);
});
test('old, damaged or incompatible drafts cannot break the new flow',()=>{
 for(const value of [null,[],false,{},'bad',{version:1,view:'sent'}])assert.deepEqual(c.sanitizeDraft(value,now),c.blankState());
 const s=c.sanitizeDraft({...base(),view:'unknown',message:42,activities:['coffee','coffee','unknown']},now);
 assert.equal(s.view,'welcome');assert.equal(s.message,'');assert.deepEqual(s.activities,['coffee']);
});
test('restoring a draft removes invalid days and incompatible times without losing the note',()=>{
 const s=c.sanitizeDraft({...base(),dates:{'2026-11-28':['morning'],'2026-12-12':['lunch'],'2026-12-06':['afternoon','lunch'],'2026-12-31':['morning']}},now);
 assert.deepEqual(s.dates,{'2026-12-06':['lunch'],'2026-12-31':['tbc']});assert.equal(s.message,base().message);
});
test('flexible time is exclusive while delegation can accompany favourite activities',()=>{
 const s=c.sanitizeDraft({...base(),dates:{'2026-12-06':['lunch','flexible']},activities:['coffee','you-decide']},now);
 assert.deepEqual(s.dates['2026-12-06'],['flexible']);assert.deepEqual(s.activities,['coffee','you-decide']);
 assert.equal(c.hasPlan(base()),true);
});
test('not-sure and after-trip replies can advance without specific dates',()=>{
 for(const later of ['not-sure','after-trip'])assert.equal(c.hasPlan({...base(),dates:{},later}),true);
 assert.equal(c.hasPlan({...base(),dates:{},later:null}),false);
});
test('submitted visitors return to the little corner; rejection stays on its respectful page',()=>{
 const sentAt='2026-11-29T07:00:00Z';
 assert.equal(c.sanitizeDraft({...base(),sentAt,sentKind:'plan',view:'sent'},now).view,'home');
 assert.equal(c.sanitizeDraft({...base(),sentAt,sentKind:'goodbye',view:'sent'},now).view,'goodbye');
});
test('summary preserves each date-time pair and marks post-trip dates as tentative',()=>{
 const payload=c.buildPayload(base(),'plan');const dates=JSON.parse(payload.possible_dates);
 assert.deepEqual(dates.map(d=>[d.date,d.times]),[['2026-12-06',['Lunch']],['2026-12-31',['New Year’s Eve dinner · after 7 pm']]]);
 assert(!payload.message.includes('after-trip availability to confirm'));
 assert(payload.message.includes('A tiny craft adventure + Coffee & dessert'));
 assert(payload.message.includes(base().message));
});
test('rejection and message-only replies exclude old scheduling choices',()=>{
 const goodbye=c.buildPayload({...base(),intent:'stop',goodbyeMessage:'Thank u.'},'goodbye');
 const note=c.buildPayload(base(),'note');
 assert(!goodbye.message.includes('2026'));assert(!goodbye.possible_dates);assert(goodbye.message.includes('I’d rather leave it here'));
 assert(!note.message.includes('Possible dates'));assert(!note.possible_dates);
});
test('only a real HTTPS Formspree form endpoint is accepted',()=>{
 assert(c.validEndpoint('https://formspree.io/f/abc123xy'));
 for(const value of ['',null,'https://formspree.io.evil.test/f/abc','http://formspree.io/f/abc','https://formspree.io/f/','https://formspree.io/f/abc?redirect=x'])assert(!c.validEndpoint(value));
});
test('successful transport sends structured JSON and requires a positive response',async()=>{
 let request;
 await c.postSubmission('https://formspree.io/f/test123',c.buildPayload(base(),'plan'),async(url,options)=>{request={url,...options};return{ok:true,status:200,json:async()=>({ok:true})};});
 assert.equal(request.method,'POST');assert.equal(request.headers.Accept,'application/json');
 assert.equal(JSON.parse(request.body).kind,'plan');
});
test('missing endpoint makes no network request',async()=>{
 let called=false;await assert.rejects(c.postSubmission('',{},async()=>{called=true;}),/not-configured/);assert.equal(called,false);
});
test('validation errors, quota errors and network failures cannot count as sent',async()=>{
 for(const [status,body,message] of [[400,{errors:[{message:'Invalid form'}]},'delivery-failed'],[429,{},'rate-limited'],[200,{ok:false},'delivery-failed']]){
  await assert.rejects(c.postSubmission('https://formspree.io/f/test123',{},async()=>({ok:status<400,status,json:async()=>body})),new RegExp(message));
 }
 await assert.rejects(c.postSubmission('https://formspree.io/f/test123',{},async()=>{throw new Error('network offline');}),/network offline/);
});


test('Christmas Day opens daytime while Christmas Eve and New Year’s Eve remain after work',()=>{
 assert.equal(c.datePolicy('2026-12-25',now).weekend,false);
 assert.equal(c.datePolicy('2026-12-25',now).daytimeAllowed,true);
 for(const id of ['morning','lunch','afternoon','evening'])assert(c.slotsFor('2026-12-25').includes(id));
 for(const iso of ['2026-12-24','2026-12-31']){
  assert.equal(c.datePolicy(iso,now).daytimeAllowed,false);
  assert(!c.slotsFor(iso).includes('lunch'));
 }
 assert(c.slotsFor('2026-12-31').includes('countdown'));
 assert(!c.slotsFor('2026-12-24').includes('countdown'));
});
test('festive date summaries carry the event and its chosen time, including the countdown',()=>{
 const s={...base(),dates:{'2026-12-24':['evening'],'2026-12-25':['lunch'],'2026-12-31':['countdown']}};
 const payload=c.buildPayload(s,'plan'),dates=JSON.parse(payload.possible_dates);
 assert.deepEqual(dates.map(d=>d.occasion),['Christmas Eve','Christmas Day','New Year’s Eve']);
 assert.equal(dates[0].times[0],'Christmas Eve dinner · after 7 pm');
 assert.equal(dates[1].times[0],'Christmas lunch');
 assert.equal(dates[2].times[0],'Count down to 2027 together · after 9 pm');
 for(const date of dates){assert(payload.message.includes(date.occasion));assert(payload.message.includes(date.times[0]));}
});
test('three, four and all five activity choices survive toggling, reload and submission',()=>{
 let selected=[];
 for(const activity of c.ACTIVITIES){
  selected=c.toggleActivity(selected,activity.id);
  assert.equal(c.activitySelection(selected).length,selected.length);
 }
 assert.equal(selected.length,5);
 const s=c.sanitizeDraft({...base(),activities:[...selected,'coffee','unknown']},now);
 assert.deepEqual(s.activities,selected);assert(c.hasPlan(s));
 const payload=c.buildPayload(s,'plan');
 for(const activity of c.ACTIVITIES)assert(payload.activities.includes(activity.title));
 assert.equal(c.toggleActivity(selected,'coffee').length,4);
 assert.equal(c.toggleActivity(c.toggleActivity(selected,'coffee'),'craft').length,3);
});
test('replies adapt to both the number of choices and their combination, independently of click order',()=>{
 const groups=[['coffee'],['coffee','craft'],['coffee','makan','craft'],['coffee','makan','craft','christmas'],c.ACTIVITIES.map(a=>a.id)];
 const replies=groups.map(c.activityReply);
 assert(replies.every(Boolean));assert.equal(new Set(replies).size,groups.length);
 assert.equal(c.activityReply(['coffee','craft']),c.activityReply(['craft','coffee']));
 assert.notEqual(c.activityReply(['coffee','craft']),c.activityReply(['coffee','makan']));
 assert.notEqual(c.activityReply(['coffee','craft']),c.activityReply(['coffee','craft','you-decide']));
});


test('24 and 31 December remove 8 pm without removing other weekdays’ 8 pm option',()=>{
 for(const date of ['2026-12-24','2026-12-31'])assert(!c.slotsFor(date).includes('later'));
 assert(c.slotsFor('2026-12-23').includes('later'));
 assert(c.slotsFor('2026-12-31').includes('countdown'));
 const s=c.sanitizeDraft({...base(),dates:{'2026-12-24':['later'],'2026-12-31':['later','countdown']}},now);
 assert.deepEqual(s.dates,{'2026-12-24':['tbc'],'2026-12-31':['countdown']});
 assert(!c.buildPayload(s,'plan').message.includes('after 8 pm'));
});
test('trip reminders end at 20 December in candidate dates and their summaries',()=>{
 assert(c.needsTripCheck('2026-12-18'));assert(c.needsTripCheck('2026-12-20'));
 for(const date of ['2026-12-21','2026-12-24','2026-12-31'])assert(!c.needsTripCheck(date));
 const s={...base(),dates:{'2026-12-20':['lunch'],'2026-12-21':['evening'],'2026-12-31':['countdown']}};
 const lines=c.planText(s).split('\n');
 assert(lines.find(line=>line.includes('20 Dec')).includes('after-trip'));
 assert(!lines.find(line=>line.includes('21 Dec')).includes('after-trip'));
 assert(!lines.find(line=>line.includes('31 Dec')).includes('after-trip'));
});
function fakeAudio(blocked=false){
 return {paused:true,ended:false,attempts:0,blocked,
  play(){this.attempts++;if(this.blocked)return Promise.reject(new Error('NotAllowedError'));this.paused=false;return Promise.resolve();},
  pause(){this.paused=true;}
 };
}
test('music defaults on at a quiet volume and starts automatically when permitted',async()=>{
 const audio=fakeAudio(),updates=[];const music=c.createMusicController(audio,{onChange:s=>updates.push(s)});
 assert.equal(audio.autoplay,true);assert.equal(audio.volume,.2);assert.equal(audio.loop,true);
 assert.equal(await music.start(),true);assert.equal(audio.paused,false);assert.equal(updates.at(-1).playing,true);
});
test('blocked autoplay stays ready to resume on the first permitted user interaction',async()=>{
 const audio=fakeAudio(true),updates=[];const music=c.createMusicController(audio,{onChange:s=>updates.push(s)});
 assert.equal(await music.start(),false);assert.equal(updates.at(-1).enabled,true);assert.equal(audio.paused,true);
 audio.blocked=false;assert.equal(await music.resumeOnGesture(),true);assert.equal(audio.paused,false);
});
test('explicitly switching music off prevents unrelated clicks from restarting it',async()=>{
 const audio=fakeAudio(),preferences=[];const music=c.createMusicController(audio,{onPreference:on=>preferences.push(on)});
 await music.start();await music.toggle();const attempts=audio.attempts;
 assert.equal(audio.paused,true);assert.equal(audio.autoplay,false);
 await music.resumeOnGesture();assert.equal(audio.attempts,attempts);assert.deepEqual(preferences,[false]);
});
test('a remembered off preference is respected until the visitor switches music on',async()=>{
 const audio=fakeAudio(),preferences=[];const music=c.createMusicController(audio,{enabled:false,onPreference:on=>preferences.push(on)});
 await music.start();await music.resumeOnGesture();assert.equal(audio.attempts,0);
 await music.toggle();assert.equal(audio.paused,false);assert.deepEqual(preferences,[true]);
});
test('switching off during a pending play request does not allow delayed playback',async()=>{
 let resolvePlay;const audio=fakeAudio();audio.play=function(){this.attempts++;return new Promise(resolve=>{resolvePlay=()=>{this.paused=false;resolve();};});};
 const music=c.createMusicController(audio);const pending=music.start();await music.toggle();resolvePlay();await pending;
 assert.equal(audio.paused,true);assert.equal(audio.autoplay,false);
});
