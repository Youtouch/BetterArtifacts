// drives BackstopJS's own naming and its own report command; only the browser that takes the screenshots is replaced
const fs=require('fs'),path=require('path');process.chdir(__dirname);const gen=require('./gen.cjs');
const B='/tmp/pw/node_modules/backstopjs/core/';const make=require(B+'util/makeConfig');const tools=require(B+'util/engineTools');const report=require(B+'command/report');
fs.writeFileSync('backstop.json',JSON.stringify({id:'shop',viewports:[{label:'phone',width:320,height:200},{label:'desktop',width:640,height:200}],scenarios:[{label:'Home page',url:'x'},{label:'Cart / empty',url:'x'}],report:['json'],openReport:false,engine:'puppeteer'}));
const config=make('test',{});config.screenshotDateTime='20261223-030000';
Object.assign(config,{_bitmapsTestPath:config.bitmaps_test,_bitmapsReferencePath:config.bitmaps_reference,_fileNameTemplate:'{configId}_{scenarioLabel}_{selectorIndex}_{selectorLabel}_{viewportIndex}_{viewportLabel}',_outputFileFormatSuffix:'.png',_configId:'shop'});
const user=JSON.parse(fs.readFileSync('backstop.json'));const pairs=[];
user.scenarios.forEach((s,i)=>user.viewports.forEach((v,j)=>{s.sIndex=i;v.vIndex=j;const l=tools.makeSafe(s.label);const p=tools.generateTestPair(config,s,v,l,l,0,'document');pairs.push(p);
 const put=(f,b)=>{fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f,b)};
 if(!(i===1&&j===1))put(p.reference,gen(v.width/20,12,[230,230,230]));put(p.test,gen(v.width/20,12,[230,230,230],i===0&&j===0?[2,2,5,3,[200,0,0]]:null));}));
fs.writeFileSync(config.tempCompareConfigFileName,JSON.stringify({compareConfig:{testPairs:pairs}}));
report.execute(config).catch(e=>console.log(String(e)));
