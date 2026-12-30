import { Check } from 'lucide-react';
import type { InputHTMLAttributes } from 'react';

interface CheckboxProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'className'> {
  tone?: 'default' | 'danger';
}

export function Checkbox({
  checked = false,
  disabled = false,
  tone = 'default',
  onClick,
  ...rest
}: CheckboxProps) {
  const checkedStyle =
    tone === 'danger'
      ? 'border-[var(--semantic-danger)] bg-[var(--semantic-danger)] text-[var(--semantic-danger-text)]'
      : 'border-[var(--btn-primary-bg)] bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)]';

  return (
    <span
      className="relative inline-flex h-4 w-4 shrink-0 items-center justify-center"
      onClick={onClick}
    >
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        className="peer absolute inset-0 h-full w-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
        {...rest}
      />
      <span
        aria-hidden="true"
        className={`pointer-events-none flex h-4 w-4 items-center justify-center rounded-[4px] border transition-colors duration-150 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[var(--focus-ring)] peer-disabled:opacity-40 ${
          checked
            ? checkedStyle
            : 'border-[var(--border-checkbox)] bg-[var(--bg-canvas)] peer-hover:border-[var(--border-checkbox-hover)]'
        }`}
      >
        {checked && <Check className="h-3 w-3" strokeWidth={2.5} />}
      </span>
    </span>
  );
}
