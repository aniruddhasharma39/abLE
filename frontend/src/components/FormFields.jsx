import { useEffect, useRef } from 'react';
import { FormattedMessage } from 'react-intl';

export function ErrorSummary({ errors, serverError }) {
  const ref = useRef(null);
  const items = [];

  if (serverError) {
    items.push({ id: 'server-error', message: serverError });
  }
  for (const [field, msg] of Object.entries(errors || {})) {
    if (msg) {
      items.push({ id: field, message: msg });
    }
  }

  useEffect(() => {
    if (items.length > 0 && ref.current) {
      ref.current.focus();
    }
  }, [items.length, serverError]);

  if (items.length === 0) {
    return null;
  }

  return (
    <div
      ref={ref}
      tabIndex={-1}
      role="alert"
      aria-labelledby="form-error-summary-heading"
      className="mb-6 rounded border-2 border-red-700 bg-red-50 p-4 text-red-900"
    >
      <h2 id="form-error-summary-heading" className="text-base font-bold">
        <FormattedMessage id="auth.errorSummaryTitle" />
      </h2>
      <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
        {items.map((item) => (
          <li key={item.id}>
            {item.id !== 'server-error' ? (
              <a href={`#${item.id}`} className="underline">
                {item.message}
              </a>
            ) : (
              item.message
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function FieldInput({
  id,
  labelId,
  type = 'text',
  value,
  onChange,
  error,
  autoComplete,
  required = false,
}) {
  const errorId = `${id}-error`;
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="block text-sm font-medium text-slate-900">
        <FormattedMessage id={labelId} />
      </label>
      <input
        id={id}
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        autoComplete={autoComplete}
        required={required}
        aria-invalid={error ? 'true' : undefined}
        aria-describedby={error ? errorId : undefined}
        className="min-h-11 w-full rounded border border-slate-400 bg-white px-3 py-2 text-base text-slate-900"
      />
      {error ? (
        <p id={errorId} className="text-sm font-medium text-red-700">
          {error}
        </p>
      ) : null}
    </div>
  );
}
