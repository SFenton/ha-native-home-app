import type { CSSProperties } from 'react';
import { ChevronRight, ChevronsUpDown, Power } from 'lucide-react';
import { Switch, UseButton, brightnessPercent, lightColor, unavailableText, useDevice, useEntity, usePreviewValue, useSimulate } from './device-shared';
import { PullDownMenu } from './PullDownMenu';
import { Badge, Glyph, type BadgeFace, type NodeOf } from './shared';
import type { NativeState } from '../../shared/native-state';
import type { CompositionActionSlot } from '../../shared/composition/schema';
import type { StateWords } from '../../shared/composition/state-words';
import { faceState, useFaceReport } from '../grid-groups';
import { useRender } from '../render-context';
import { lightLine } from '../state-words';
import { SwipeFrame, type SwipeSpec } from './swipe';

const warm = 'rgb(255 214 170)';

export function isDimmable(entity: NativeState | undefined): boolean {
  if (!entity || !entity.entityId.startsWith('light.')) return false;
  return entity.brightness !== undefined || (entity.supportedColorModes ?? []).some(mode => mode !== 'onoff');
}

export function lightPercent(entity: NativeState | undefined): number {
  if (!entity || entity.state !== 'on') return 0;
  if (entity.brightness === undefined) return 100;
  return brightnessPercent(entity.brightness) || 100;
}

export function BrightnessTile({ title, entity, open, swipe, words, badge }: { title: string; badge?: BadgeFace; entity: NativeState | undefined; open?: CompositionActionSlot; swipe?: SwipeSpec; words?: StateWords }) {
  const send = useSimulate(), { run } = useRender();
  const dead = !entity || entity.state === 'unavailable' || entity.state === 'unknown';
  const live = !entity || entity.state !== 'on' ? 0 : lightPercent(entity), color = lightColor(entity) ?? warm;
  useFaceReport(faceState(dead, live > 0));
  const tile = (shown?: number) => {
    const percent = shown ?? live, off = percent <= 0;
    const line = lightLine(words, { dead, on: !off, percent, dims: true });
    const foreground = <><span className="sh-dv-lighttile-glyph"><Glyph symbol={{ name: 'lightbulb.fill' }} size={20}/></span><span className="sh-row-copy"><strong>{title}</strong><span>{line}</span></span></>;
    const partial = !dead && percent > 0 && percent < 100 && swipe?.swipe.band !== false;
    const full = !dead && !off && percent >= 100 && swipe?.swipe.band !== false;
    const bandClip = !dead && swipe?.swipe.band !== false;
    return <div className="sh-dv-lighttile" data-off={off ? '' : undefined} data-state={dead ? 'unavailable' : undefined} data-partial={partial ? 'true' : undefined} data-full={full ? 'true' : undefined} data-band-clip={bandClip ? 'true' : undefined} style={{ '--band': color, '--level': dead || swipe?.swipe.band === false ? '0%' : `${percent}%`, '--share': percent / 100, '--dv-reserve': open ? '92px' : '68px' } as CSSProperties}>
      <span className="sh-dv-lighttile-band" aria-hidden="true"/>
      <span className="sh-dv-lighttile-body">{foreground}</span>
      {bandClip && <span className="sh-dv-lighttile-band-ink" aria-hidden="true" inert>{foreground}</span>}
      <span className="sh-dv-lighttile-actions">
        <UseButton className="sh-dv-disc" label={`${off ? 'Turn On' : 'Turn Off'} ${title}`} disabled={dead}
          onPress={() => send(entity?.entityId, off ? 'turn_on' : 'turn_off')}><Power size={18}/></UseButton>
        {open ? <UseButton className="sh-dv-chev" label={`Open ${title}`} onPress={() => run(open)}><ChevronRight size={16}/></UseButton> : null}
      </span>
      <Badge badge={badge}/>
    </div>;
  };
  return swipe ? <SwipeFrame spec={swipe}>{shown => tile(shown)}</SwipeFrame> : tile();
}

/** `custom-light-control`: the Custom Lights page and light sheet, one control per node. */
export function CustomLightControlNode({ node }: { node: NodeOf<'custom-light-control'> }) {
  const { props } = node;
  const device = useDevice(props.sourceId);
  const light = useEntity('entityId' in props ? props.entityId : undefined);
  const source = useEntity(props.kind === 'copy-color' ? props.copySourceId : undefined);
  const send = useSimulate();
  const [picked, setPicked] = usePreviewValue<string | undefined>(undefined);
  const off = !light || light.state !== 'on', dead = !light || light.state === 'unavailable';

  switch (props.kind) {
    case 'manual': return <div className="sh-row sh-dv-row"><span className="sh-row-glyph"><Glyph symbol={{ name: 'lightbulb.led' }} size={20}/></span>
      <span className="sh-row-primary">{node.title}</span><Switch on={device.flag('manualOn')} label={node.title} disabled={device.phase !== 'ready'} onChange={next => send(device.text('manualEntityId'), next ? 'turn_on' : 'turn_off')}/></div>;
    case 'mode': {
      const modes = device.get<string[]>('modes') ?? [], swatch = device.get<string[]>('swatch');
      const current = picked ?? device.text('mode') ?? device.text('customMode');
      return <div className="sh-row sh-dv-row"><span className="sh-row-glyph"><Glyph symbol={{ name: 'paintpalette' }} size={20}/></span>
        <span className="sh-row-primary">{node.title}</span>
        <span className="sh-dv-swatch" style={{ background: swatch?.length ? `linear-gradient(90deg, ${swatch.join(', ')})` : 'linear-gradient(90deg, #f33, #fc3, #3c6, #39f, #c3f)' }} aria-hidden="true"/>
        <PullDownMenu title={node.title} className="sh-dv-pulldown" disabled={modes.length === 0} selected={current} options={modes.map(mode => ({ value: mode, label: mode }))} onSelect={setPicked}>
          <span className="sh-row-value sh-dv-accent-text" data-state={current ? undefined : 'unavailable'}>{current ?? unavailableText}</span><ChevronsUpDown size={14} aria-hidden="true"/></PullDownMenu></div>;
    }
    case 'brightness': return <BrightnessTile title={node.title} entity={light} open={props.action} words={props.words}/>;
    case 'color': return <div className="sh-row sh-dv-row"><span className="sh-row-glyph"><Glyph symbol={{ name: 'paintpalette' }} size={20}/></span><span className="sh-row-primary">{node.title}</span>
      <span className="sh-dv-well" style={{ background: lightColor(light) ?? 'conic-gradient(#f33, #fc3, #3c6, #39f, #c3f, #f33)' }} aria-label="Colour"/></div>;
    case 'reset': case 'reset-all': case 'apply-all': {
      const symbol = props.kind === 'apply-all' ? 'lightbulb.2' : 'arrow.counterclockwise';
      return <UseButton className="sh-row sh-dv-row sh-pressable" onPress={() => undefined}><span className="sh-row-glyph"><Glyph symbol={{ name: symbol }} size={20}/></span>
        <span className="sh-row-primary sh-dv-accent-text">{node.title}</span></UseButton>;
    }
    case 'copy-color': {
      const color = lightColor(source), sourceOff = !source || source.state !== 'on';
      return <UseButton className="sh-dv-copy" onPress={() => undefined} label={`Copy colour from ${node.title}`}><span className="sh-dv-dot" data-off={sourceOff ? '' : undefined} style={sourceOff ? undefined : { background: color ?? warm }}/>
        <span>{node.title}</span>{sourceOff && <small>{source ? 'Off' : unavailableText}</small>}</UseButton>;
    }
  }
}
