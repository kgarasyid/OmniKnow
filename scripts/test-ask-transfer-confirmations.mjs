import assert from 'node:assert/strict';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {readTransferConfirmations,saveTransferConfirmation,validateTransferConfirmation} from './ask-transfer-confirmations.mjs';
const directory=await mkdtemp(join(tmpdir(),'ask-transfer-test-'));
const path=pathToFileURL(join(directory,'decisions.json'));
const events=[{nik:'SYN-001',previousMonth:'2026-01',month:'2026-03'}];
try{
 assert.equal(validateTransferConfirmation({nik:'SYN-001',month:'2025-12',decision:'include',confirmedBy:'Fictional Reviewer',reason:'Fictional reason'},events),null);
 assert.equal(validateTransferConfirmation({nik:'SYN-001',month:'2026-02',decision:'include',confirmedBy:'',reason:'Fictional reason'},events),null);
 assert.equal(validateTransferConfirmation({nik:'SYN-001',month:'2026-12',decision:'include',confirmedBy:'Fictional Reviewer',reason:'Fictional reason'},events),null);
 const saved=await saveTransferConfirmation({nik:'SYN-001',month:'2026-11',decision:'include',confirmedBy:'Fictional Reviewer',reason:'Fictional assessment period'},events,path);
 assert.equal(saved.decision,'include');
 assert.equal(saved.month,'2026-11');
 const records=await readTransferConfirmations(path);
 assert.equal(records['SYN-001|2026-11'].confirmedBy,'Fictional Reviewer');
 assert.ok(records['SYN-001|2026-11'].confirmedAt);
 await writeFile(path,JSON.stringify({...records,'SYN-001|2026-02':{nik:'SYN-001',month:'2026-02',decision:'reopened'}}));
 await saveTransferConfirmation({nik:'SYN-001',month:'2026-03',decision:'exclude',confirmedBy:'Fictional Reviewer',reason:'Fictional reopened transfer'},events,path);
 const reopened=await readTransferConfirmations(path);
 assert.equal(reopened['SYN-001|2026-02'],undefined);
 assert.equal(reopened['SYN-001|2026-03'].decision,'exclude');
 assert.equal(reopened['SYN-001|2026-11'].decision,'include');
}finally{await rm(directory,{recursive:true,force:true})}
console.log('PASS: local ASK transfer confirmation validation and persistence.');
