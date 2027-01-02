import { expect, it } from 'vitest';
import { robotCard, robotSheet } from '../src/shared/composition/templates';
import { assertGenericTemplateEntry } from '../src/shared/composition/templates/parts';
import { matchesTemplateEntry } from '../src/shared/composition/templates/registry';
import { createCompositionDocument } from '../src/shared/composition/workspace';
import { installTemplate, templateRef } from '../src/shared/composition/templates/install';
import { expandRef, expandSources } from '../src/shared/composition/components';
import { compileCompositionDocument } from '../src/shared/composition/compiler';
it('installs generic robot templates and matches a renamed entry', () => {
  const doc = createCompositionDocument('robots');
  for (const template of [robotCard, robotSheet]) { const installed = installTemplate(doc, template, 'vacuum.example_robot'); expect(() => assertGenericTemplateEntry(installed.installed.entry)).not.toThrow(); expect(matchesTemplateEntry({ ...installed.installed.entry, id: `${template.id}-2` }, template)).toBe(true); expect(compileCompositionDocument(installed.document).capabilities).not.toContain('sh.vacuum@1'); }
});

it('wires every fan read and action target to a non-example robot', () => {
  const entity=robotCard.sample.entityId.replace('example_robot','upstairs_bot');
  for (const template of [robotCard,robotSheet]) {
    const installed=installTemplate(createCompositionDocument('robots'),template,entity);
    const ref=templateRef(template,'place',installed.installed,{entityId:entity,name:'Robot'});
    const document={...installed.document,pages:[{...installed.document.pages[0],components:[ref]}]};
    const compiled=compileCompositionDocument(document);expect(compiled.capabilities).not.toContain('sh.vacuum@1');
    const expanded=JSON.stringify([expandRef(ref,installed.installed.entry),expandSources(ref,installed.installed.entry)]);expect(expanded).toContain(entity);expect(expanded).not.toContain('vacuum.example_robot');expect(expanded).toContain('fan_speed');
    const fan=installed.installed.entry.node.type==='stack'?installed.installed.entry.node.children.find(node=>node.id==='fan'):undefined;
    expect(fan?.type).toBe('bound-control');if(fan?.type!=='bound-control')throw new Error('fan');
    const props=fan.props;if (!('optionsFrom' in props)) throw new Error('options');expect(props.optionsFrom?.from).toMatchObject({sourceId:'src-entity',path:['attributes','fan_speed_list']});expect(props.optionsFrom?.current).toMatchObject({from:{sourceId:'src-entity',path:['attributes','fan_speed']}});expect(props.optionsFrom?.action).toMatchObject({domain:'vacuum',service:'set_fan_speed',data:{type:'object',fields:{fan_speed:{type:'control'}}}});
    expect(installed.installed.entry.bindings?.filter(binding=>binding.param==='entity'&&binding.nodeId==='fan').length).toBe(3);
    const expandedFan=expandRef(ref,installed.installed.entry);const fanNode=expandedFan.type==='stack'?expandedFan.children.find(node=>node.id.endsWith('fan')):undefined; if(fanNode?.type!=='bound-control'||!('options' in fanNode.props))throw new Error('fan');for(const [i,value] of ['quiet','max'].entries()){const action=fanNode.props.options?.[i].action;expect(action).toMatchObject({domain:'vacuum',service:'set_fan_speed',target:{entity_id:{type:'literal',value:entity}},data:{type:'object',fields:{fan_speed:{type:'literal',value}}}});}
  }
});
