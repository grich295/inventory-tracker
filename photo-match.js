/* Local visual similarity, version 3. No image upload or trained classifier.
   Compare colour, contrast-normalised layout and local edge structure together
   at consistent orientations and several scales. Scores are not probabilities. */
(function(root){
  'use strict';
  const clamp=v=>Math.max(0,Math.min(1,v));
  const norm=a=>{const n=Math.sqrt(a.reduce((s,v)=>s+v*v,0));return a.map(v=>n?v/n:0)};
  const dot=(a,b)=>clamp(a.reduce((s,v,i)=>s+v*b[i],0));
  const intersection=(a,b)=>clamp(a.reduce((s,v,i)=>s+Math.min(v,b[i]),0));
  function describeRegion(data,w,h,fraction,rotation){
    const size=64,gray=new Float32Array(size*size);
    const colour=Array(19).fill(0),grid=Array(64).fill(0),spatial=Array(48).fill(0),edge=Array(128).fill(0);
    for(let y=0;y<size;y++)for(let x=0;x<size;x++){
      let u=(x+.5)/size-.5,v=(y+.5)/size-.5;
      for(let r=0;r<rotation;r++)[u,v]=[v,-u];
      const sx=Math.max(0,Math.min(w-1,Math.floor((.5+u*fraction)*w))),sy=Math.max(0,Math.min(h-1,Math.floor((.5+v*fraction)*h)));
      const p=(sy*w+sx)*4,i=y*size+x,r=data[p]/255,g=data[p+1]/255,b=data[p+2]/255;
      const light=.299*r+.587*g+.114*b;
      gray[i]=light;
      const max=Math.max(r,g,b),min=Math.min(r,g,b),delta=max-min,sat=max?delta/max:0;
      let hue=0;if(delta)hue=((max===r?(g-b)/delta:max===g?2+(b-r)/delta:4+(r-g)/delta)+6)%6*3;
      const chroma=clamp((sat-.08)/.40),base=Math.floor(hue)%18,part=hue-Math.floor(hue);
      colour[base]+=chroma*(1-part);colour[(base+1)%18]+=chroma*part;
      colour[18]+=1-chroma;
      const cell=Math.floor(y/8)*8+Math.floor(x/8);grid[cell]+=light/64;
      const c=Math.floor(y/16)*4+Math.floor(x/16),sum=r+g+b+.06;
      spatial[c*3]+=(r-g)/sum/256;spatial[c*3+1]+=(b-g)/sum/256;spatial[c*3+2]+=light/256;
    }
    const mean=grid.reduce((s,v)=>s+v,0)/64;
    const contrast=Math.sqrt(grid.reduce((s,v)=>s+(v-mean)**2,0)/64);
    let energy=0;
    for(let y=1;y<size-1;y++)for(let x=1;x<size-1;x++){
      const i=y*size+x,dx=gray[i+1]-gray[i-1],dy=gray[i+size]-gray[i-size];
      const mag=Math.hypot(dx,dy);energy+=mag;
      const angle=((Math.atan2(dy,dx)+Math.PI)%Math.PI)*8/Math.PI,bin=Math.floor(angle)%8,part=angle-Math.floor(angle),c=(Math.floor(y/16)*4+Math.floor(x/16))*8;
      edge[c+bin]+=mag*(1-part);edge[c+(bin+1)%8]+=mag*part;
    }
    // Keep local edge layout, but limit domination by any one large edge.
    const local=edge.map(v=>Math.pow(v,.75));
    const chromatic=spatial.filter((_,i)=>i%3!==2);
    return {colour:colour.map(v=>v/(size*size)),grid:norm(grid.map(v=>v-mean)),edge:norm(local),spatial:chromatic,detail:Math.max(contrast,energy/(size*size)*2)};
  }
  function describe(data,width,height){
    if(!data||width<2||height<2||data.length<width*height*4)throw Error('Invalid photo pixels');
    const views=[1,.82,.65].map(f=>Array.from({length:4},(_,r)=>describeRegion(data,width,height,f,r)));
    const first=views[0][0];
    return {version:3,views,colour:first.colour,grid:first.grid,edge:first.edge,spatial:first.spatial,detail:first.detail};
  }
  function viewScore(a,b){
    const colour=intersection(a.colour,b.colour);
    const layout=dot(a.grid,b.grid),edges=dot(a.edge,b.edge);
    const chroma=Math.exp(-5*a.spatial.reduce((s,v,i)=>s+Math.abs(v-b.spatial[i]),0)/a.spatial.length);
    // Flat or blurred subjects cannot be confidently identified by colour alone.
    const detail=clamp(Math.min(a.detail,b.detail)/.065);
    return clamp((.22*colour+.32*layout+.34*edges+.12*chroma)*(.55+.45*detail));
  }
  function similarity(a,b){
    if(a?.version!==3||b?.version!==3||!a.views?.length||!b.views?.length)return 0;
    let best=0;
    for(let i=0;i<a.views.length;i++)for(let j=0;j<b.views.length;j++){
      // Align the orientation of every feature and penalise comparisons that
      // depend on larger crop changes, instead of matching unrelated patches.
      const penalty=1-.025*(i+j)-.025*Math.abs(i-j);
      for(let r=0;r<4;r++)best=Math.max(best,viewScore(a.views[i][0],b.views[j][r])*penalty);
    }
    return clamp(best);
  }
  async function fromBlob(blob){
    let bitmap,image;
    try{
      if(typeof createImageBitmap==='function')try{bitmap=await createImageBitmap(blob);}catch(_){}
      if(!bitmap){
        const url=URL.createObjectURL(blob);
        try{image=await new Promise((resolve,reject)=>{const img=new Image();img.onload=()=>resolve(img);img.onerror=()=>reject(Error('Unable to decode photo'));img.src=url;});}
        finally{URL.revokeObjectURL(url);}
      }
      const c=document.createElement('canvas');c.width=c.height=96;
      const ctx=c.getContext('2d',{willReadFrequently:true});
      ctx.fillStyle='#fff';ctx.fillRect(0,0,96,96);
      ctx.drawImage(bitmap||image,0,0,96,96);
      return describe(ctx.getImageData(0,0,96,96).data,96,96);
    }finally{bitmap?.close?.()}
  }
  const api={version:3,describe,similarity,fromBlob};
  if(typeof module==='object'&&module.exports)module.exports=api;else root.InventoryPhotoMatch=api;
})(typeof window==='object'?window:globalThis);
