import { ChevronRight } from 'lucide-react';
import { useState } from 'react';
import { replaceAt, valueAt, type EditorPath } from '../composition-editor';
import { FORM_PRESENTATION_CAPABILITY } from '../shared/composition/form-presentation';
import { isFlowFormProps, type CompositionNode } from '../shared/composition/schema';
import { SelectField } from '../ui';
import { Disclosure } from './Disclosure';
import { newerAppCaption } from './navigation/chromeRules';
import { SwitchRow } from './navigation/SwitchRow';
import { ObjectRows } from './rows';
import { RowsProvider, useRows } from './rowsContext';

type FormNode = Extract<CompositionNode, { type: 'form' }>;

/** The generic form presentation disclosure. It authors contract values only; the Studio preview stays a structural placeholder. */
export function FormPresentationRow({ nodePath, fieldPath, label }: { nodePath: EditorPath; fieldPath: EditorPath; label: string }) {
  const context = useRows();
  const { document, onChange } = context;
  const [adding, setAdding] = useState(false);
  const form = valueAt(document, nodePath) as FormNode | undefined;
  if (!form || form.type !== 'form' || isFlowFormProps(form.props)) return null;
  const authored = form.props.presentation;
  if (!authored && !adding) {
    return <button type="button" className="w2-add-row" data-field-path={fieldPath.join('/')} aria-label={`Add ${label}`}
      onClick={() => setAdding(true)}>
      <span className="w2-row-label">{label}</span><span className="w2-summary">None</span><ChevronRight size={16} aria-hidden/>
    </button>;
  }
  const presentation = authored ?? {};
  const propsPath = fieldPath.slice(0, -1);
  const setPresentation = (settings: typeof presentation, group?: string) => {
    setAdding(false);
    if (Object.keys(settings).length) {
      onChange(replaceAt(document, fieldPath, settings), group);
    } else if (authored) {
      const props = { ...form.props };
      delete props.presentation;
      onChange(replaceAt(document, propsPath, props), group);
    }
  };
  const textFields = form.props.fields.filter(field => field.control === 'text');
  const textKeys = new Set(textFields.map(field => field.key));
  const initialFocus = ({ label: rowLabel }: { label: string }) => {
    const key = presentation.initialFocus ?? '';
    const options = [
      { value: '', label: 'Choose a text field' },
      ...(key && !textKeys.has(key) ? [{ value: key, label: `${key} (not an authored text field)` }] : []),
      ...textFields.map(field => ({ value: field.key, label: field.label })),
    ];
    return <>
      <SelectField label={rowLabel} value={key} options={options} onChange={next => {
        const settings = { ...presentation };
        if (next) settings.initialFocus = next;
        else {
          delete settings.initialFocus;
          delete settings.submitOnReturn;
        }
        setPresentation(settings);
      }}/>
      <p className="w2-caption">Only a text field authored on this form can receive initial focus.</p>
    </>;
  };
  const submit = presentation.submitOnReturn === true;
  const canSubmit = presentation.initialFocus !== undefined && textKeys.has(presentation.initialFocus) && !form.props.selectionOnly;
  const setSubmit = (on: boolean) => {
    const next = { ...presentation };
    if (on) next.submitOnReturn = true;
    else delete next.submitOnReturn;
    setPresentation(next);
  };
  const caption = newerAppCaption(FORM_PRESENTATION_CAPABILITY);
  const count = Object.keys(presentation).length;
  return <>
    <Disclosure label={label} summary={`${count} setting${count === 1 ? '' : 's'}`} path={fieldPath.join('/')} defaultOpen>
      <RowsProvider value={{
        ...context, document: authored ? document : replaceAt(document, fieldPath, presentation),
        onChange: (next, group) => setPresentation((valueAt(next, fieldPath) as typeof presentation), group),
      }}>
        <ObjectRows path={fieldPath} owner="form-presentation" overrides={{ initialFocus }} groups={['what', 'look', 'behaviour']}
          extra={{ behaviour: <div>
            <SwitchRow label="Save on Return" path={[...fieldPath, 'submitOnReturn'].join('/')} checked={submit}
              disabled={!submit && !canSubmit} caption="Uses the normal Save action. Requires Initial Focus and Selection only off."
              onChange={setSubmit}/>
          </div> }}/>
      </RowsProvider>
      <p className="w2-caption">Use this only when the provider returns one group. Native presentation does not choose between repeated field or section copy.</p>
      {caption && <p className="w2-caption" data-needs-newer-app>{caption}</p>}
    </Disclosure>
    <button type="button" className="w2-remove" aria-label={authored ? `Remove ${label}` : `Cancel adding ${label}`}
      onClick={() => setPresentation({})}>{authored ? 'Remove' : 'Cancel'}</button>
  </>;
}
