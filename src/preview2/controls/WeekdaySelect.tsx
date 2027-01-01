import { scheduleWeekdays } from '../../shared/composition/schedule-editor';
export default function WeekdaySelect({ value, change, disabled }: { value: string[]; change(value: string[]): void; disabled?: boolean }) {
  return <div className="se-days" aria-label="Days">{scheduleWeekdays.map(day => <button key={day} type="button" disabled={disabled} aria-label={day} aria-pressed={value.includes(day)} style={{ textAlign: 'center' }} onClick={() => change(scheduleWeekdays.filter(item => item === day ? !value.includes(day) : value.includes(item)))}>{day.slice(0, 1).toUpperCase() + day.slice(1, 3)}</button>)}</div>;
}
