const normalize=value=>String(value??'').trim().toLocaleLowerCase('id').replace(/[_\s]+/g,' ');

const rules=[
 [['callcenter'],'Agent',[
  'Agent_Corporate','Agent_MKios','Agent_Postpaid_NonTechnical','Agent_Postpaid_Technical',
  'Agent_Prepaid_NonTechnical','Agent_Prepaid_Technical','Agent_Priority','Agent_Video_Call','Agent_Webservice',
  'Agent_Hpriority_Low','Agent_Outbound_Call'
 ]],
 [['callcenter'],'Non Agent',['CHO_Ecare','Complaint_Handling_Officer','Quality_Assurance','Team_Support','Trainer','QAO_KP','Back_Office','Administrasi','Koordinator_CHO','Koordinator_TL','BE_Support','TL_DESK']],
 [['callcenter'],'FOS',['Front_Office_Support_HVC']],
 [['callcenter'],'SPV',['SPV_INBOUND']],
 [['callcenter'],'SPV Non Agent',['SPV_CHOSPV_CHO','SPV_CHO','SPV_QA','SPV_QIA']],
 [['callcenter'],'TL',['Team_Leader','TL_Inbound','Team_Leader_CC']],
 [['callcenter'],'TL Non Agent',['TL_CHO','TL_QA']],
 [['callcenter'],'CS',['Buffer_CSR']],
 [['gerai','grapari','grapari_lite'],'CS',['CS_Reguler','Frontliner','Frontliner_Plasa','Frontliner_Reguler','Buffer_CSR']],
 [['gerai','grapari','grapari_lite'],'FOS',['Front_Office_Support']],
 [['gerai','grapari','grapari_lite'],'FOS',['Front_Office_Support_HVC']],
 [['gerai','grapari','grapari_lite'],'CS SAR',['Sales_Representatif']],
 [['gerai','grapari','grapari_lite'],'TL',['Team_Leader','Team_Leader_Gerai']],
 [['gerai','grapari','grapari_lite'],'Non Agent',['Quality_Assurance','PIC_Pengelola_GraPARI_Mitra','Administrasi','Koordinator_CHO','Koordinator_TL','BE_Support']],
 [['headquarter'],'Agent',['Agent C4_Salam_Simpatik','Agent_BES_Fixed','Agent_C4_Helpdesk']],
 [['headquarter'],'Non Agent',['BE_Support_HeadOffice','Technical_Support','Administrasi','Koordinator_CHO','Koordinator_TL','BE_Support']],
 [['headquarter'],'SPV',['SPV_BEST_Fixed','SPV_C4_Helpdesk']],
 [['headquarter'],'SPV Non Agent',['SPV_QA','SPV_QIA']],
 [['headquarter'],'TL',['Team Leader C4_Salam_Simpatik','Team_Leader_BES_Fixed','Team_Leader_C4_Helpdesk','Team_Leader_CC','Team_Leader_Gerai']],
 [['headquarter'],'TL Non Agent',['TL_QA']],
 [['qao_kp'],'Non Agent',['BE_Support_HeadOffice']],
 [['online_care'],'Agent',['Agent_Outbound_Sales']],
 [['webservice'],'Agent',['Agent_Priority','Agent_Video_Call','Agent_Webservice']],
 [['webservice'],'Non Agent',['CHO_Ecare','Complaint_Handling_Officer','Quality_Assurance','Trainer','QAO_KP','Support','Administrasi','Koordinator_CHO','Koordinator_TL','TL_DESK','Rooster','Document_Controller']],
 [['webservice'],'SPV',['Supervisor_BO','Supervisor_E_Care']],
 [['webservice'],'SPV Non Agent',['SPV_CHOSPV_CHO','SPV_CHO','SPV_QA','SPV_QIA']],
 [['webservice'],'TL',['Team_Leader','Team_Leader_CC','Team_Leader_Gerai']],
 [['webservice'],'TL Non Agent',['TL_CHO','TL_QA']]
];

const expectedJobByKey=new Map();
for(const [unitTypes,job,names] of rules)for(const unitType of unitTypes)for(const name of names){
 const key=`${normalize(unitType)}|${normalize(name)}`;
 if(expectedJobByKey.has(key))throw new Error(`Duplicate ASK JOB mapping: ${key}`);
 expectedJobByKey.set(key,job);
}

export function askJobMapping(unitType,jobName,job){
 const expectedJob=expectedJobByKey.get(`${normalize(unitType)}|${normalize(jobName)}`)||'';
 return {expectedJob,matches:expectedJob?normalize(expectedJob)===normalize(job):null};
}
