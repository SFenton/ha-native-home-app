export default function Switch({ label, checked, disabled, change }: { label: string; checked: boolean; disabled?: boolean; change(value: boolean): void }) {
  return <button type="button" className="sh-switch" role="switch" aria-label={label} aria-checked={checked} disabled={disabled} onClick={() => change(!checked)}><span/></button>;
}
