import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {showBranchesForProfile, findShowBranchByKiotId, selectShowKiotBranch, validatedShowBranch, changeShowPt} from './showBranchMapping.js';

const mappings = [
 ['03e6d373-98cb-4911-8af5-e28abe27979a','53187','Air Fitness Private'],
 ['38cc32de-de2b-4a66-ba0d-90929363ab68','14975','AKC Fitness Ba Đình'],
 ['d3d71faf-5ea1-4b5e-a5a5-8098a27de59e','14976','AKC Fitness Cầu Giấy'],
 ['45f0885b-0fdf-4724-a059-5ae02730e9f3','53189','AKC Fitness Đống Đa'],
 ['9a48d9ac-afa5-4bca-94c2-35fe8867dedf','53186','AKC Fitness Hai Bà Trưng'],
 ['1cb8ed26-3f80-461a-9a6c-cdc83c553233','53193','AKC Fitness Long Biên'],
 ['d44339dd-a44e-43ab-b35d-6f3edd0da3b2','53191','AKC Fitness Plus Bãi Cháy'],
 ['1454da64-8a5e-4074-85d8-b23bb58231df','53188','AKC Fitness Plus Đại Thanh'],
 ['0dff0d13-c9b8-42e0-810e-b5962eb38b23','53194','AKC Fitness Thanh Xuân'],
 ['2b68230e-4bd2-437a-ac35-83cdac60a5ab','53190','AKC Fitness Xuân La'],
];
const branches = mappings.map(([id,kiot_branch_id,kiot_branch_name])=>({id,kiot_branch_id,kiot_branch_name}));
const admin={id:'admin',role:'admin',branch_id:branches[0].id};

test('all ten exact IDs resolve and selecting Kiot atomically replaces the trio',()=>{
 for (const b of branches) {
  for (const id of [b.kiot_branch_id, Number(b.kiot_branch_id)]) {
   assert.equal(findShowBranchByKiotId(branches,id),b);
   const f=selectShowKiotBranch({branch_id:branches[0].id,customer_name:'UNCHANGED'},id,branches,admin);
   assert.deepEqual(validatedShowBranch(f,branches,admin),{branch_id:b.id,kiot_branch_id:b.kiot_branch_id,branch_name:b.kiot_branch_name});
   assert.equal(f.customer_name,'UNCHANGED');
  }
 }
});

test('unknown, missing, duplicate, and incomplete mapping fail closed',()=>{
 for(const id of ['',null,'53192','999'])assert.equal(findShowBranchByKiotId(branches,id),null);
 assert.equal(findShowBranchByKiotId([branches[0],branches[0]],53187),null);
 assert.equal(findShowBranchByKiotId([{...branches[0],kiot_branch_name:''}],53187),null);
 assert.throws(()=>selectShowKiotBranch({},53192,branches,admin));
});

test('admin changing PT never overwrites the branch explicitly selected for Show',()=>{
 const f=selectShowKiotBranch({pt_id:'old',kiot_employee_id:'old-code'},14975,branches,admin);
 const next=changeShowPt(f,{id:'other-pt',branch_id:branches[3].id,kiot_employee_id:'113090'});
 assert.deepEqual(validatedShowBranch(next,branches,admin),validatedShowBranch(f,branches,admin));
 assert.equal(next.pt_id,'other-pt');
 assert.equal(next.kiot_employee_id,'113090');
 assert.equal(changeShowPt(next,{id:'no-code'}).kiot_employee_id,'');
});

test('PT stays on primary branch even with stale extra_branch_ids',()=>{
 const pt={id:'pt',role:'pt',branch_id:branches[3].id,extra_branch_ids:[branches[1].id]};
 assert.deepEqual(showBranchesForProfile(branches,pt),[branches[3]]);
 assert.throws(()=>selectShowKiotBranch({},14975,branches,pt));
 assert.equal(selectShowKiotBranch({},53189,branches,pt).branch_id,pt.branch_id);
});

test('manager can select primary plus extra but not unrelated branches',()=>{
 const manager={role:'manager',branch_id:branches[1].id,extra_branch_ids:[branches[2].id]};
 assert.deepEqual(showBranchesForProfile(branches,manager),[branches[1],branches[2]]);
 assert.equal(selectShowKiotBranch({},14976,branches,manager).branch_id,branches[2].id);
 assert.throws(()=>selectShowKiotBranch({},53186,branches,manager));
});

test('unscoped PT/manager and unrelated roles have no branch fallback',()=>{
 for(const role of ['pt','manager','sale','reception','pending']){
  assert.deepEqual(showBranchesForProfile(branches,{role}),[]);
  assert.throws(()=>selectShowKiotBranch({},14975,branches,{role}));
 }
});

test('validation detects legacy mismatch without mutating the Show',()=>{
 const old={branch_id:branches[0].id,kiot_branch_id:'14975',branch_name:'AKC Fitness Ba Đình',show_status:'approved'};
 const snapshot=JSON.stringify(old);
 assert.throws(()=>validatedShowBranch(old,branches,admin),/UUID/);
 assert.equal(JSON.stringify(old),snapshot);
 const selected=selectShowKiotBranch(old,14975,branches,admin);
 assert.equal(selected.branch_id,branches[1].id);
 assert.equal(JSON.stringify(old),snapshot);
});

test('historical same-ID Tương Mai label stays Hai Bà Trưng, never affects Thanh Xuân',()=>{
 const old={branch_id:branches[4].id,kiot_branch_id:'53186',branch_name:'AKC Tương Mai'};
 assert.equal(validatedShowBranch(old,branches,admin).branch_name,'AKC Fitness Hai Bà Trưng');
 assert.throws(()=>validatedShowBranch({...old,branch_id:branches[8].id},branches,admin));
});

test('Show modal and save path use canonical helper; completion uses persisted RPC row',()=>{
 const app=readFileSync(new URL('./App.jsx',import.meta.url),'utf8');
 assert.match(app,/onChange=\{e=>changeBranch\(e\.target\.value\)\}/);
 assert.match(app,/branchFields=validatedShowBranch\(f,branches,profile\)/);
 assert.match(app,/setF\(prev=>changeShowPt\(prev,pt\)\)/);
 assert.doesNotMatch(app,/branch_id:profile\.role==='admin'\?\(pt\.branch_id/);
 assert.match(app,/const show=Array\.isArray\(data\)\?data\[0\]:data;/);
 assert.match(app,/async function reloadPtShows\(/);
 assert.doesNotMatch(app,/const reloadPtShows=/);
});
