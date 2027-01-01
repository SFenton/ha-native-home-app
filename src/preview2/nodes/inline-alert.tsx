import { resolveTone } from '../../shared/composition/evaluator';
import { useRender } from '../render-context';
import { AlertGlyph, Pressable, useOperand, type NodeOf } from './shared';

const icons = { info: 'info.circle.fill', warning: 'exclamationmark.triangle.fill', error: 'exclamationmark.circle.fill' };
const prefixes = { info: 'Information:', warning: 'Warning:', error: 'Error:' };

export function InlineAlertNode({ node }: { node: NodeOf<'inline-alert'> }) {
  const { env, surface = 'page', largeText } = useRender();
  const message = useOperand(node.props.message, '', `${node.id}/message`);
  const title = useOperand(node.props.title, '', `${node.id}/title`);
  if (message.state !== 'ready' || !message.text) return null;
  const severity = resolveTone(node.props.severity, env);
  return <div className="sh-inline-alert" data-severity={severity} data-surface={surface === 'sheet' ? 'sheet' : 'wallpaper'} data-ax-stack={largeText ? 'true' : undefined} role={severity === 'error' ? 'alert' : 'note'}>
    <span className="sh-inline-alert-glyph"><AlertGlyph name={(node.icon ?? { name: icons[severity] }).name} size={18}/></span>
    <span className="sh-inline-alert-copy"><span className="sh-visually-hidden">{prefixes[severity]} </span>
      {title.state === 'ready' && title.text && <strong>{title.text}</strong>}<span>{message.text}</span>
      {node.action && node.props.actionLabel && <Pressable action={node.action} className="sh-inline-alert-action">{node.props.actionLabel}</Pressable>}
    </span>
  </div>;
}
