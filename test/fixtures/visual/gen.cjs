const {PNG}=require('../node_modules/pngjs');
module.exports=(w,h,c,box)=>{const p=new PNG({width:w,height:h});for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=(y*w+x)*4;let k=c;if(box&&x>=box[0]&&x<box[0]+box[2]&&y>=box[1]&&y<box[1]+box[3])k=box[4];p.data[i]=k[0];p.data[i+1]=k[1];p.data[i+2]=k[2];p.data[i+3]=255;}return PNG.sync.write(p);};
