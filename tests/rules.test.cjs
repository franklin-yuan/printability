const test = require('node:test');
const assert = require('node:assert/strict');
require('../extension/logic.js');
const rules = globalThis.FarmLightsLogic;
const printer = (overrides = {}) => ({
  id:'1', name:'Crane', state:'idle', slotsKnown:true,
  slots:[{material:'PLA Basic',color:'Blue'}, {material:'PETG',color:'Black'}],
  config:{light:6}, jobs:[], ...overrides
});

test('material and color must be on the same spool', () => {
  assert.equal(rules.matchesFilament(printer(),'PLA','Blue'),true);
  assert.equal(rules.matchesFilament(printer(),'PLA','Black'),false);
  assert.equal(rules.matchesFilament(printer(),'PETG','Blue'),false);
  assert.equal(rules.matchesFilament(printer(),'PLA-CF','Blue'),false);
  const manual={material:'PLA',color:'Blue'};
  assert.equal(rules.matchesFilament(printer({slots:[],config:manual}),'PLA','Blue'),false);
  assert.equal(rules.matchesFilament(printer({slotsKnown:false,config:manual}),'PLA','Blue'),true);
});

test('status and swatch parsing',()=>{
  assert.equal(rules.status('Print error'),'error');
  assert.equal(rules.status('Printing error'),'error');
  for (const [rgb,name] of [['255,0,0','Red'],['255,165,0','Orange'],['255,128,0','Orange'],['255,225,0','Yellow'],['20,90,235','Blue']])
    assert.equal(rules.colorName('rgb('+rgb+')'),name);
});

test('only idle machines with no active job are available',()=>{
  const busy=printer({jobs:[{current:true}]});
  for(const row of [busy,printer({state:'printing',minutes:0}),printer({ambiguous:true}),printer({hardwareUnknown:true}),printer({state:'finished'})]){
    assert.notEqual(rules.waitEstimate(row,0).minutes,0);
    assert.notEqual(rules.statusInfo(row).kind,'idle');
    assert.equal(rules.recommend([row],'','',()=>false).length,0);
  }
  assert.equal(rules.nextPrinter([printer({state:'printing',minutes:0}),printer()],'','').next.row.state,'idle');
});

test('reported wait includes the selected collection buffer only for known times',()=>{
  assert.equal(rules.waitEstimate(printer({state:'printing',minutes:9}),5).minutes,14);
  assert.equal(rules.waitEstimate(printer({state:'printing',minutes:9}),0).minutes,9);
  assert.equal(rules.waitEstimate(printer({state:'printing',minutes:null}),5).minutes,null);
  assert.equal(rules.waitEstimate(printer({state:'paused',minutes:9}),5).minutes,null);
  assert.equal(rules.waitEstimate(printer(),5).minutes,0);
});

test('all six channels support location and physical switch overrides',()=>{
  const row=printer();
  const lights=rules.lightCommands([row],6,row.id);
  assert.equal(lights.length,6);
  assert.equal(lights[5].flash,1);
  assert.deepEqual(lights[5].rgb,[0,200,40]);
  const switched=rules.hardwareRow(row,{connected:true,modules:[{id:6,online:true,broken:true}]},true);
  assert.deepEqual(rules.lightCommands([switched],6)[5].rgb,[255,0,0]);
  assert.equal(rules.nextPrinter([switched],'','').next,null);
  assert.equal(rules.matchingPrinters([switched,printer({state:'offline'}),printer({state:'error'})],'','').length,0);
  assert.equal(rules.waitEstimate(rules.hardwareRow(row,{connected:false},false)).minutes,null);
});
