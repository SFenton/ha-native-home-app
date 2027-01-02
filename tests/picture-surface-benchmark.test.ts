// @vitest-environment jsdom
import { Profiler, createElement, type ReactNode } from 'react';
import { render } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { surfaceRecords } from '../src/shared/composition/picture-surface-geometry';
import { PictureSurfaceNode, picturePathBuilds, pictureRecords } from '../src/preview2/nodes/picture-surface';
import { RenderCtx, type RenderContext } from '../src/preview2/render-context';
import { createSelectionStore } from '../src/preview2/selection-store';
import { emptyOverlay } from '../src/preview2/projections';
import type { CompositionNode } from '../src/shared/composition/schema';
import type { Json } from '../src/shared/types';

it('scales 128 regions / 8,192 points against half at a ratio under 3',()=>{const data=(n:number)=>Array.from({length:n},(_,i)=>({id:String(i),polygons:[Array.from({length:64},(_,j)=>[j/64,i/n])]}));const timed=(n:number)=>{const a=data(n),start=performance.now();for(let i=0;i<101;i++)surfaceRecords(a,'regions');return performance.now()-start;};const values=Array.from({length:11},()=>timed(128)/Math.max(.01,timed(64))).sort((a,b)=>a-b);expect(values[5]).toBeLessThan(3);});

it('does zero React renders in 200 pointer moves and builds paths once across selection and 100 unchanged reads',()=>{
 const regions=Array.from({length:2},(_,i)=>({id:String(i),label:String(i),polygons:[[[i*.4,.1],[i*.4+.3,.1],[i*.4+.3,.3],[i*.4,.3]]]}));
 const layer={id:'regions',kind:'regions',items:{type:'read',from:{type:'source',sourceId:'s',path:['attributes','regions']},as:'list',missing:'unavailable'},style:{},selected:{type:'read',from:{type:'local-state',stateId:'selected'},as:'list',missing:'unavailable'}};
 const node={id:'surface',title:'Surface',type:'picture-surface',layout:{span:1},props:{size:{type:'height',points:300},label:{type:'literal',value:'Surface'},contentAspect:{type:'literal',value:2},layers:[layer],panZoom:{minScale:2,maxScale:10},loadingText:'Loading',unavailableText:'Unavailable'}} as CompositionNode;
 let selected:Json[]=[];let surfaceRenders=0,siblingRenders=0;const originalRect=HTMLElement.prototype.getBoundingClientRect;const rect=vi.spyOn(HTMLElement.prototype,'getBoundingClientRect').mockImplementation(function(this: HTMLElement){return this.classList.contains('sh-surface')?{x:0,y:0,left:0,top:0,right:400,bottom:300,width:400,height:300,toJSON:()=>({})} as DOMRect:originalRect.call(this);});const width=vi.spyOn(HTMLElement.prototype,'clientWidth','get').mockImplementation(function(this: HTMLElement){return this.classList.contains('sh-surface')?400:0;});const height=vi.spyOn(HTMLElement.prototype,'clientHeight','get').mockImplementation(function(this: HTMLElement){return this.classList.contains('sh-surface')?300:0;});const raf=vi.spyOn(globalThis,'requestAnimationFrame').mockImplementation(fn=>{fn(0);return 1;});
 const context=():RenderContext=>({mode:'use',env:{read:(id,path)=>id==='s'&&path[1]==='regions'?{status:'value',value:regions}:{status:'unavailable'},localState:{selected}},house:{},overlay:emptyOverlay,field:()=>undefined,local:id=>id==='selected'?{type:'list',value:selected}:undefined,run:()=>{},store:createSelectionStore(),previous:new Map()} as RenderContext);
 const tree=()=>createElement(RenderCtx.Provider,{value:context()},createElement(Profiler,{id:"surface",onRender:()=>surfaceRenders++},createElement(PictureSurfaceNode,{node:node as never})),createElement(Profiler,{id:"sibling",onRender:()=>siblingRenders++},createElement("div",null,"Sibling")));
 const view=render(tree());const data=pictureRecords(regions,'regions');expect(picturePathBuilds(data)).toBe(1);
 for(let i=0;i<100;i++)view.rerender(tree());expect(picturePathBuilds(data)).toBe(1);selected=['0'];view.rerender(tree());expect(picturePathBuilds(data)).toBe(1);
 surfaceRenders=0;siblingRenders=0;const surface=view.getByTestId('picture-surface');const stage=surface.querySelector<HTMLElement>('.sh-surface-stage')!;const before=stage.dataset.matrix;const pointer=(type:string,x:number,y:number)=>{const event=new MouseEvent(type,{bubbles:true,clientX:x,clientY:y,buttons:1});Object.defineProperty(event,'pointerId',{value:1});surface.dispatchEvent(event);};pointer('pointerdown',100,100);for(let i=1;i<=200;i++)pointer('pointermove',100+i,100+i);const after=stage.dataset.matrix;expect(after).not.toBe(before);expect(after?.split(',').map(Number).every(Number.isFinite)).toBe(true);expect(after).not.toBe('1,0,0,1,0,0');expect(surfaceRenders).toBe(0);expect(siblingRenders).toBe(0);raf.mockRestore();rect.mockRestore();width.mockRestore();height.mockRestore();
});
