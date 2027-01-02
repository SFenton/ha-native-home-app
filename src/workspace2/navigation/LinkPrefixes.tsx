import { useEffect, useId, useState } from 'react';
import { emptyExtensions } from '../../routes-editor';
import { Field } from '../../ui';
import { useRows } from '../rows';

/** The first path segments that mark a link as the dashboard's, as words separated by commas. Always authorable. */
export function LinkPrefixes() {
  const { document, onChange } = useRows();
  const prefixes = document.extensions?.linkPrefixes;
  const [text, setText] = useState((prefixes ?? []).join(', '));
  const hintId = useId();
  const [error, setError] = useState('');
  const authored = prefixes?.join(', ') ?? '';
  useEffect(() => { setText(authored); setError(''); }, [authored]);
  return <div className="w2-row" data-field-path="extensions/linkPrefixes"><Field label="Link prefixes" hint={error} hintId={hintId}><input value={text} aria-invalid={Boolean(error)} aria-describedby={error ? hintId : undefined} onChange={event => {
    const next = event.target.value;
    setText(next);
    const list = next.split(/[,\n]/).map(word => word.trim()).filter(Boolean);
    if (list.length > 8) { setError('Use at most 8 link prefixes.'); return; }
    if (list.some(word => !/^[a-z][a-z0-9-]{0,79}$/.test(word))) { setError('Use lowercase letters, numbers and dashes; start with a letter.'); return; }
    if (new Set(list).size !== list.length) { setError('Each link prefix must be unique.'); return; }
    setError('');
    const extensions = document.extensions ?? emptyExtensions();
    if (list.length) onChange({ ...document, extensions: { ...extensions, linkPrefixes: list } });
    else if (extensions.linkPrefixes) {
      const { linkPrefixes: _prefixes, ...rest } = extensions; void _prefixes;
      onChange({ ...document, extensions: rest });
    }
  }}/></Field></div>;
}
