import assert from 'node:assert/strict';
import {resolveXmlVehicle,prepareBuiltInXml} from '../lib/builtinXml.js';
import {describeXmlFeatures} from '../lib/xmlForge.js';
import {parseProfile} from '../lib/tanksgg.js';
import {encodeModDetails} from '../lib/modMeta.js';

const cases=[
  ['Hurricane','hurricane',10,'Poland','medium','Pl21_CS_63_OSP3'],
  ['Monkey King','monkey-king',10,'China','medium','Ch25_121_mod_1971B_MK'],
  ['First Warrior','first-warrior',8,'China','medium','Ch65_Type59_IC4_3DSt'],
  ['Peregrine','peregrine',8,'USSR','heavy','R115_IS-3_auto_S'],
  ['Alembic','alembic',8,'USA','medium','A140_ASTRON_REX_105mm_SPD'],
  ['Project ION','project-ion',8,'Czechoslovakia','heavy','Cz14_Skoda_T-56_WT24_3Dst'],
  ['Miel','miel',8,'France','medium','F116_Bat_Chatillon_Bourrasque_DV'],
  ['Forest Spirit','forest-spirit',8,'USSR','td','R159_SU_130PM_DR'],
  ['Nomad','nomad',8,'United Kingdom','td','GB133_Charioteer_MkVII'],
  ['CDT','cdt',6,'France','heavy','F129_ARL_44_BPXIV'],
  ['Crocodile','crocodile',6,'United Kingdom','heavy','GB136_Churchill_BPXIV'],
  ['Mars','mars',8,'Italy','medium','It13_Progetto_M35_mod_46_LE'],
  ['White Dragon','white-dragon',8,'Germany','medium','G154_Kpz_07_RH_LN'],
  ['Stone Sentinel','stone-sentinel',8,'Italy','heavy','It36_Progetto_C45_mod_71_M'],
  ['Vz. 55 Gothic Warrior','vz-55-gothic-warrior',10,'Czechoslovakia','heavy','Cz17_Vz_55_CN'],
  ['Ashbringer','ashbringer',10,'Poland','heavy','Pl15_60TP_Lewandowskiego_CFE_A'],
  ['Peerless','peerless',9,'USSR','heavy','R172_Object_752_CFE_T'],
  ["DZT-159 Dragon's Soul",'dzt-159-dragons-soul',9,'China','medium','Ch61_DZT_159_CFE_A'],
];
let available=0;
for(const [name,slug,tier,nation,type,id] of cases){
  const req={public_id:`PUB-${slug}`,tank_name:name,tank_slug:slug,tank_tier:tier,tank_nation:nation,tank_type:type,modifications:[]};
  const r=resolveXmlVehicle(req);
  assert.equal(r.error,undefined,`${name}: ${r.error}`);
  assert.equal(r.vehicle.internalId,id,`${name}: got ${r.vehicle.internalId}`);
  const prep=prepareBuiltInXml([req]);assert.equal(prep.resolutionErrors.length,0,`${name}: prep`);
  const f=describeXmlFeatures(prep.requests[0],prep.sources);if(f.available)available++;
  console.log(`${name} -> ${r.vehicle.path} (${r.resolvedBy}) ${f.available?'[advanced ready]':`[advanced unavailable: ${f.error}]`}`);
}
// Generic runtime/API hint must outrank an unrelated public display name.
{
  const req={tank_name:'Future Localized Clone Name',tank_slug:'future-clone',tank_tier:10,tank_nation:'Poland',tank_type:'medium',xmlIdentityHints:['Pl21_CS_63_OSP3']};
  const r=resolveXmlVehicle(req);assert.equal(r.error,undefined);assert.equal(r.vehicle.internalId,'Pl21_CS_63_OSP3');
}
// Identity stored in modification metadata must survive into later XML generation.
{
  const req={tank_name:'Future Localized Clone Name',tank_slug:'future-clone',tank_tier:10,tank_nation:'Poland',tank_type:'medium',modifications:[{details:encodeModDetails(null,{vehicleId:'Pl21_CS_63_OSP3'})}]};
  const r=resolveXmlVehicle(req);assert.equal(r.error,undefined);assert.equal(r.vehicle.internalId,'Pl21_CS_63_OSP3');
}

// Generic fallback for a future styled clone whose public name is not yet in
// the explicit alias table. These values are the real Ch62_BZ_75_M vehicle
// signature from the bundled XML snapshot and intentionally use an unrelated
// public name.
{
  const req={tank_name:'Future Localized Heavy Clone',tank_slug:'future-heavy-clone',tank_tier:10,tank_nation:'China',tank_type:'heavy',xmlProfile:{stats:{
    'Top speed':{value:30},'Reverse speed':{value:15},Health:{value:2500},'Tank traverse':{value:30},'Track health':{value:250},'Turret traverse':{value:24},'View range':{value:390},'Reload time':{value:18},'Aim time':{value:2.9},Dispersion:{value:0.42},'Ammo capacity':{value:30}
  }}};
  const r=resolveXmlVehicle(req);assert.equal(r.error,undefined);assert.equal(r.vehicle.internalId,'Ch62_BZ_75_M');assert.match(r.resolvedBy,/styled-clone/);
}

{
  const p=parseProfile('<html><img src="/vehicles/poland/Pl21_CS_63_OSP3.png"> Tier X Reward Polish Medium Tank Damage 390 Penetration 258 Reload time 8.15 Aim time 2.21 Dispersion 0.35 Top speed 55 Reverse speed 15 Health 2000 View range 400 Radio range 730</html>','hurricane');
  assert(p.xmlIdentityHints.includes('Pl21_CS_63_OSP3'),'Tanks.gg raw-page internal-id extraction failed');
}
console.log(`Public/internal identity resolver OK: ${cases.length}/${cases.length} known opaque display names map exactly; ${available} expose advanced controls in this XML snapshot.`);
