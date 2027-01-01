import type { PipelineInputs } from '../../shared/composition/pipeline';
import { TextInput } from '../editors/controls';
import { SelectMenu } from '../SelectMenu';
import { useRows } from '../rowsContext';
import { AddressedField } from '../logic-fields/AddressedField';

export default function ParametersSection({ inputs, edit, flowId }: { inputs: PipelineInputs; edit: (change:(inputs:PipelineInputs)=>PipelineInputs)=>void; flowId: string }) {
  const { document } = useRows();
  const source = document.dataSources.findIndex(item => item.id === flowId);
  return <section className="w2-group w2-data-section" aria-label="Parameters"><h3 className="w2-group-title">Parameters</h3>
    {inputs.parameters.map((parameter,index) => <div key={index} className="w2-picker-row">
      <TextInput label="Name" value={parameter.name} onCommit={name => edit(held => ({...held,parameters:held.parameters.map((item,at)=>at===index?{...item,name}:item)}))}/>
      <SelectMenu label="Type" value={parameter.type} options={['string','number','boolean','entity-id'].map(value=>({value,label:value}))} onChange={type=>edit(held=>({...held,parameters:held.parameters.map((item,at)=>at===index?{...item,type:type as typeof parameter.type}:item)}))}/>
      {source >= 0 && <AddressedField path={['dataSources',source,'inputs','parameters',index,'value']} kind="operand" label="Value"/>}
      <button type="button" onClick={() => edit(held => ({ ...held, parameters: held.parameters.map((item, at) => at === index ? { ...item, value: { type: 'read', from: { type: 'local-state', stateId: document.localState?.[0]?.id ?? 'search_query' }, as: item.type === 'entity-id' ? 'string' : item.type, missing: 'unavailable' } } : item) }))}>Read local state</button>
      {parameter.value.type==='read' && parameter.value.from.type==='local-state' && <TextInput number label="Debounce milliseconds" value={String(parameter.debounceMs??250)} onCommit={value=>edit(held=>({...held,parameters:held.parameters.map((item,at)=>at===index?{...item,debounceMs:Math.min(2000,Math.max(0,Number(value)))}:item)}))}/>}
    </div>)}
    <button type="button" disabled={inputs.parameters.length>=8} onClick={()=>edit(held=>({...held,parameters:[...held.parameters,{name:`param${held.parameters.length+1}`,type:'string',value:{type:'literal',value:''}}]}))}>Add Parameter</button>
  </section>;
}
