import type { CompositionDocument, ScheduleEditorNode } from '../../src/shared/composition/schema';
import type { ScheduleEditorField, ScheduleEditorProps } from '../../src/shared/composition/schedule-editor';
import { createCompositionDocument } from '../../src/shared/composition/workspace';

export const scheduleProps = (fields: ScheduleEditorField[] = []): ScheduleEditorProps => ({
  scheduleId: 'thermostat', scheduleEntityId: 'schedule.demo_thermostat', enabledEntityId: 'input_boolean.demo_thermostat', vacationEntityId: 'input_boolean.demo_vacation',
  labels: { add: 'Add Scheduled Activity', empty: 'No scheduled activities', loading: 'Loading schedule', readOnly: 'This schedule is read-only', activeSuffix: 'Active now', newTitle: 'New Activity', editTitle: 'Edit Activity', deleteConfirm: 'Delete Activity', nameLabel: 'Name' },
  defaults: { label: 'Activity', days: ['monday', 'tuesday', 'wednesday', 'thursday', 'friday'], start: '09:00', end: '17:00' }, fields, summary: [],
});
export const scheduleFields = (): ScheduleEditorField[] => [
  { key: 'mode', kind: 'choice', label: 'Mode', options: [{ value: 'auto', label: 'Automatic' }, { value: 'manual', label: 'Manual' }], defaultValue: 'auto' },
  { key: 'speed', kind: 'choice', style: 'grid', label: 'Speed', options: [{ value: 'low', label: 'Low' }, { value: 'high', label: 'High' }], defaultValue: 'low', visibleWhen: { field: 'mode', equals: 'manual' } },
  { key: 'temperature', kind: 'number', style: 'dial', label: 'Temperature', min: 10, max: 30, step: 1, unit: '°', trails: [{ from: 10, to: 20, color: '#00aa00' }], defaultValue: 20 },
  { key: 'duration', kind: 'number', style: 'stepper', label: 'Duration', min: 0, max: 60, step: 5, defaultValue: 15 },
  { key: 'enabled', kind: 'boolean', label: 'Enabled', defaultValue: true, visibleWhen: { field: 'mode', notEquals: 'auto' }, valueWhenHidden: false },
  { key: 'note', kind: 'text', label: 'Note', maxLength: 20, placeholder: 'Optional', defaultValue: '' },
];
export const scheduleNode = (props = scheduleProps()): ScheduleEditorNode => ({ id: 'schedule-editor', title: 'Schedule', type: 'schedule-editor', layout: {}, props });
export const scheduleDocument = (props = scheduleProps()): CompositionDocument => {
  const document = createCompositionDocument('schedule-demo');
  document.pages[0].components = [scheduleNode(props)];
  return document;
};
