import React from 'react';

interface FreqFieldProps {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: string;
  autoComplete?: string;
  maxLength?: number;
  minLength?: number;
  disabled?: boolean;
  optional?: boolean;
  autoFocus?: boolean;
  error?: string;
  hint?: React.ReactNode;
  rightSlot?: React.ReactNode;
  onBlur?: () => void;
  invalid?: boolean;
}

/** Input with a label that floats to the top border on focus or when filled. */
const FreqField: React.FC<FreqFieldProps> = ({
  id,
  label,
  value,
  onChange,
  type = 'text',
  autoComplete,
  maxLength,
  minLength,
  disabled = false,
  optional = false,
  autoFocus = false,
  error = '',
  hint,
  rightSlot,
  onBlur,
  invalid = false,
}) => {
  const helpId = `${id}-help`;
  const hasHelp = Boolean(error || hint);
  return (
    <div className={`freq-field ${error ? 'has-error' : ''}`}>
      <div className="freq-field-box">
        <input
          id={id}
          type={type}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onBlur={onBlur}
          placeholder=" "
          className={`freq-field-input ${rightSlot ? 'pr-12' : ''}`}
          autoComplete={autoComplete}
          maxLength={maxLength}
          minLength={minLength}
          disabled={disabled}
          autoFocus={autoFocus}
          aria-invalid={error ? true : undefined}
          aria-describedby={hasHelp ? helpId : undefined}
        />
        <label htmlFor={id} className="freq-field-label">
          {label}
          {optional && <span className="freq-field-optional"> (optional)</span>}
        </label>
        {rightSlot && <div className="freq-field-slot">{rightSlot}</div>}
      </div>
      {error ? (
        <p id={helpId} role="alert" className="freq-field-error">{error}</p>
      ) : hint ? (
        <div id={helpId} className="freq-field-hint">{hint}</div>
      ) : null}
    </div>
  );
};

export default FreqField;
