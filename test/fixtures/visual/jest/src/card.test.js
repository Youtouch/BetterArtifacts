const gen=require('../gen.cjs');const {toMatchImageSnapshot}=require('jest-image-snapshot');expect.extend({toMatchImageSnapshot});const v2=process.env.NOW;
test('card default',()=>{expect(gen(24,16,v2?[250,0,0]:[0,0,250])).toMatchImageSnapshot();});
test('card same',()=>{expect(gen(24,16,[5,5,5])).toMatchImageSnapshot();});
test('card named',()=>{expect(gen(24,v2?20:16,[90,90,90])).toMatchImageSnapshot({customSnapshotIdentifier:'components-card--large',storeReceivedOnFailure:!!process.env.STORE});});
if(v2)test('card new',()=>{expect(gen(10,10,[9,200,9])).toMatchImageSnapshot();});
