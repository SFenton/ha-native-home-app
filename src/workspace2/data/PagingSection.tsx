import type { PipelineInputs } from '../../shared/composition/pipeline';
import { TextInput } from '../editors/controls';

export default function PagingSection({ inputs,edit }: {inputs:PipelineInputs;edit:(change:(inputs:PipelineInputs)=>PipelineInputs)=>void}) {
  if (inputs.request.type!=='service-response') return null;
  const request=inputs.request;
  return <details className="w2-data-section"><summary>Paging</summary>
    <label><input type="checkbox" checked={Boolean(request.paging)} onChange={event=>edit(held=>held.request.type==='service-response'?{...held,request:{...held.request,paging:event.target.checked?{cursorField:'cursor',nextCursor:['next_cursor'],identity:['id']}:undefined}}:held)}/>Enable paging</label>
    {request.paging && <><TextInput label="Cursor field" value={request.paging.cursorField} onCommit={cursorField=>edit(held=>held.request.type==='service-response'&&held.request.paging?{...held,request:{...held.request,paging:{...held.request.paging,cursorField}}}:held)}/>
      <TextInput label="Next cursor path" value={request.paging.nextCursor.join('.')} onCommit={value=>edit(held=>held.request.type==='service-response'&&held.request.paging?{...held,request:{...held.request,paging:{...held.request.paging,nextCursor:value.split('.')}}}:held)}/>
      <TextInput label="Has more path" value={request.paging.hasMore?.join('.') ?? ''} onCommit={value=>edit(held=>held.request.type==='service-response'&&held.request.paging?{...held,request:{...held.request,paging:{...held.request.paging,hasMore:value ? value.split('.') : undefined}}}:held)}/>
      <TextInput label="Identity path" value={request.paging.identity?.join('.') ?? ''} onCommit={value=>edit(held=>held.request.type==='service-response'&&held.request.paging?{...held,request:{...held.request,paging:{...held.request.paging,identity:value ? value.split('.') : undefined}}}:held)}/>
      <TextInput number label="Maximum items" value={String(request.paging.maximumItems ?? 200)} onCommit={value=>edit(held=>held.request.type==='service-response'&&held.request.paging?{...held,request:{...held.request,paging:{...held.request.paging,maximumItems:Math.min(held.output.kind === 'records' ? 500 : 200,Math.max(1,Number(value)))}}}:held)}/>
      <TextInput number label="Maximum pages" value={String(request.paging.maxPages ?? 10)} onCommit={value=>edit(held=>held.request.type==='service-response'&&held.request.paging?{...held,request:{...held.request,paging:{...held.request.paging,maxPages:Math.min(25,Math.max(1,Number(value)))}}}:held)}/></>}
  </details>;
}
