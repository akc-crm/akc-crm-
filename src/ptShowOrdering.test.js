import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {transform} from 'rolldown/experimental';
import {orderPtShowQuery,sortPtShowsNewestFirst,upsertPtShowNewestFirst} from './ptShowOrdering.js';
import {showBranchesForProfile} from './showBranchMapping.js';

const old={id:'a',customer_name:'OLD FUTURE LESSON',created_at:'2026-11-26T10:00:00+00:00',show_date:'2026-12-31',start_time:'23:00',pt_id:'pt1',branch_id:'b1',show_status:'registered'};
const recent={id:'b',customer_name:'RECENT SHOW',created_at:'2026-11-28T10:00:00+00:00',show_date:'2026-11-28',start_time:'22:00',pt_id:'pt1',branch_id:'b1',show_status:'registered'};
const newest={id:'c',customer_name:'JUST CREATED',created_at:'2026-11-28T11:00:00+00:00',show_date:'2026-11-20',start_time:'07:00',pt_id:'pt1',branch_id:'b1',show_status:'registered'};
const ids=shows=>shows.map(s=>s.id);
const app=readFileSync(new URL('./App.jsx',import.meta.url),'utf8');

test('newest creation comes first even for a backdated lesson; input is not mutated',()=>{
 const input=[old,recent,newest],snapshot=JSON.stringify(input);
 assert.deepEqual(ids(sortPtShowsNewestFirst(input)),['c','b','a']);
 assert.equal(JSON.stringify(input),snapshot);
});

test('status/approval/invoice updates and rescheduled lessons do not move old Shows to top',()=>{
 const changed={...old,updated_at:'2027-01-01T00:00:00Z',show_status:'kiot_invoice_created',show_date:'2027-12-31',kiot_invoice_code:'MOCK'};
 assert.deepEqual(ids(sortPtShowsNewestFirst([changed,recent,newest])),['c','b','a']);
});

test('same creation timestamps have a stable UUID tie-break and missing timestamps go last',()=>{
 const time='2026-11-28T11:00:00Z';
 const a={id:'a',created_at:time},b={id:'b',created_at:time};
 assert.deepEqual(ids(sortPtShowsNewestFirst([a,{id:'z',created_at:null},b,{id:'y',created_at:'invalid'}])),['b','a','z','y']);
 assert.deepEqual(ids(sortPtShowsNewestFirst([b,a])),['b','a']);
});

test('timezone offsets and PostgreSQL sub-millisecond precision preserve chronological order',()=>{
 const a={id:'z',created_at:'2026-11-28T18:00:00.123100+07:00'};
 const b={id:'a',created_at:'2026-11-28T11:00:00.123900+00:00'};
 assert.deepEqual(ids(sortPtShowsNewestFirst([a,b])),['a','z']);
 assert.deepEqual(ids(sortPtShowsNewestFirst([{id:'a',created_at:'2026-11-28T18:00:01+07:00'},{id:'b',created_at:'2026-11-28T11:00:00Z'}])),['a','b']);
});

test('optimistic save deduplicates a realtime insert, keeps newest top, and edits retain creation position',()=>{
 assert.deepEqual(ids(upsertPtShowNewestFirst([old,newest,recent],newest)),['c','b','a']);
 assert.equal(upsertPtShowNewestFirst([newest,recent,old],{...old,description:'edited'}).length,3);
 assert.deepEqual(ids(upsertPtShowNewestFirst([newest,recent,old],{...old,description:'edited'})),['c','b','a']);
});

test('both initial and realtime query paths order creation time before LIMIT, never lesson date',()=>{
 const calls=[];
 const query={order:(...args)=>{calls.push(args);return query;}};
 assert.equal(orderPtShowQuery(query),query);
 assert.deepEqual(calls,[['created_at',{ascending:false,nullsFirst:false}],['id',{ascending:false}]]);
 assert.equal((app.match(/orderPtShowQuery\(supabase\.from\('pt_checklists'\)/g)||[]).length,2);
 assert.doesNotMatch(app,/order\('show_date',\{ascending:false\}\)/);
 assert.match(app,/setPtShows\(prev=>upsertPtShowNewestFirst\(prev,saved\)\)/);
});

const start=app.indexOf('function TeachingShows(');
const component=app.slice(start,app.indexOf('\nfunction PtShowModal(',start));
const compiled=await transform('TeachingShows.jsx',component,{jsx:{runtime:'classic'}});
assert.deepEqual(compiled.errors,[]);
const TeachingShows=new Function('React','showBranchesForProfile','sortPtShowsNewestFirst','uname','bname','money',compiled.code+';return TeachingShows;')(
 React,showBranchesForProfile,sortPtShowsNewestFirst,()=> 'Mock PT',()=> 'Mock branch',n=>String(n||0)
);
function render(shows,profile){return renderToStaticMarkup(React.createElement(TeachingShows,{shows,profile,branches:[{id:'b1'},{id:'b2'}],users:[],edit:()=>{},complete:()=>{},approve:()=>{},reject:()=>{},markInvoice:()=>{},deleteShow:()=>{}}));}

test('actual table renders new Show first and keeps PT/manager branch permissions and complete button',()=>{
 for(const profile of [{id:'pt1',role:'pt',branch_id:'b1'},{id:'m1',role:'manager',branch_id:'b1'},{id:'admin',role:'admin'}]){
  const html=render([old,recent,newest],profile);
  assert.ok(html.indexOf('JUST CREATED')<html.indexOf('RECENT SHOW'));
  assert.ok(html.indexOf('RECENT SHOW')<html.indexOf('OLD FUTURE LESSON'));
  assert.equal((html.match(/>Hoàn thành<\/button>/g)||[]).length,3);
 }
 const other={...newest,id:'other',customer_name:'OTHER PT BRANCH',pt_id:'pt2',branch_id:'b2'};
 assert.doesNotMatch(render([old,newest,other],{id:'pt1',role:'pt',branch_id:'b1'}),/OTHER PT BRANCH/);
 assert.doesNotMatch(render([old,newest,other],{id:'manager',role:'manager',branch_id:'b1'}),/OTHER PT BRANCH/);
});

function reloadFixture(){
 const deferred=[],updates=[],version={current:0};
 const supabase={from:()=>{
  let resolve;
  const promise=new Promise(r=>{resolve=r});
  deferred.push({resolve});
  const query={select:()=>query,eq:()=>query,in:()=>query,order:()=>query,limit:()=>query,then:promise.then.bind(promise)};
  return query;
 }};
 const a=app.indexOf('async function reloadPtShows(){');
 const body=app.slice(a,app.indexOf(' async function loadBoard(',a));
 const reload=new Function('supabase','orderPtShowQuery','sortPtShowsNewestFirst','profile','PT_SHOW_FIELDS','ptShowLoadVersion','setPtShows',body+';return reloadPtShows;')(
  supabase,orderPtShowQuery,sortPtShowsNewestFirst,{id:'pt1',role:'pt'},'id,created_at',version,data=>updates.push(data)
 );
 return {reload,deferred,updates,version};
}

test('actual realtime loader ignores an older response completing after the latest request',async()=>{
 const f=reloadFixture();
 const first=f.reload(),second=f.reload();
 f.deferred[1].resolve({data:[old,newest,recent],error:null});await second;
 f.deferred[0].resolve({data:[old],error:null});await first;
 assert.equal(f.updates.length,1);
 assert.deepEqual(ids(f.updates[0]),['c','b','a']);
});

test('an in-flight pre-save query cannot hide the newly saved Show',async()=>{
 const f=reloadFixture();
 const loading=f.reload();
 ++f.version.current;
 f.deferred[0].resolve({data:[old],error:null});await loading;
 assert.equal(f.updates.length,0);
});
