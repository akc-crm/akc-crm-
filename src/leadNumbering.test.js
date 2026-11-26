import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {transform} from 'rolldown/experimental';

const app=readFileSync(new URL('./App.jsx',import.meta.url),'utf8');
const start=app.indexOf('function Lead({');
const source=app.slice(start,app.indexOf('\nfunction Pipeline(',start));
const output=await transform('Lead.jsx',source,{jsx:{runtime:'classic'}});
assert.deepEqual(output.errors,[]);
const makeLead=(query='')=>new Function('React','useState','bname','uname','money',output.code+';return Lead;')(
 React,()=>[query,()=>{}],()=> 'Cơ sở mẫu',()=> 'Sale mẫu',n=>String(n)
);
const fixtures=[
 {id:'a',name:'Khách Alpha',phone:'090001',status:'Lead mới',note:'Ghi chú 1'},
 {id:'b',name:'Khách Beta',phone:'090002',status:'Đã gọi',note:'Ghi chú 2'},
 {id:'c',name:'Khách Gamma',phone:'090003',status:'Lead mới',note:'Ghi chú 3'},
];
function render(leads,query='',isAdmin=false){return renderToStaticMarkup(React.createElement(makeLead(query),{leads,branches:[],users:[],edit:()=>{},del:()=>{},isAdmin}));}
const numbers=html=>[...html.matchAll(/<td class="lead-stt">(\d+)<\/td>/g)].map(x=>Number(x[1]));

test('STT is the first column and follows displayed order without mutating customer data',()=>{
 const snapshot=JSON.stringify(fixtures);
 const html=render(fixtures);
 assert.match(html,/<th scope="col" class="lead-stt">STT<\/th><th>Khách<\/th>/);
 assert.deepEqual(numbers(html),[1,2,3]);
 assert.match(html,/Đang hiển thị 3 khách hàng/);
 assert.equal(JSON.stringify(fixtures),snapshot);
 assert.equal((html.match(/>Sửa<\/button>/g)||[]).length,3);
 assert.doesNotMatch(html,/>Xóa<\/button>/);
});

test('monthly-filtered input restarts STT at one; local search reindexes visible matches',()=>{
 assert.deepEqual(numbers(render([fixtures[2],fixtures[0]])),[1,2]);
 const html=render(fixtures,'beta');
 assert.deepEqual(numbers(html),[1]);
 assert.match(html,/Khách Beta/);
 assert.doesNotMatch(html,/Khách Alpha/);
 assert.match(html,/Đang hiển thị 1 khách hàng/);
 assert.deepEqual(numbers(render(fixtures,'090003')),[1]);
});

test('empty and no-match results show zero and a nine-column empty state',()=>{
 for(const html of [render([]),render(fixtures,'nonexistent')]){
  assert.deepEqual(numbers(html),[]);
  assert.match(html,/Đang hiển thị 0 khách hàng/);
  assert.match(html,/<td colSpan="9">Không có khách hàng/);
 }
});

test('admin edit/delete controls remain available with STT',()=>{
 const html=render(fixtures,'',true);
 assert.equal((html.match(/>Sửa<\/button>/g)||[]).length,3);
 assert.equal((html.match(/>Xóa<\/button>/g)||[]).length,3);
});
