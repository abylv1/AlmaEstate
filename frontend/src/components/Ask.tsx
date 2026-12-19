import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, HelpCircle } from 'lucide-react';
import { t } from '../i18n';

type Options = {
  title: string;
  text?: string;
  ok?: string;
  danger?: boolean;
  /** When set, the dialog asks for text and resolves with it. */
  input?: { placeholder?: string; required?: boolean };
  /** A value to show with a copy button, e.g. a new password. */
  show?: string;
  /** Only the OK button, for messages that need no choice. */
  single?: boolean;
};
type Request = Options & { done: (v: string | boolean | null) => void };
let push: ((r: Request) => void) | null = null;

function open(o: Options) {
  return new Promise<string | boolean | null>((done) => {
    if (push) push({ ...o, done });
    else done(o.input ? null : false);
  });
}
/** Styled replacement for window.confirm. */
export const confirmAsk = (o: Options) => open(o) as Promise<boolean>;
/** Styled replacement for window.alert. */
export const tellAsk = (o: Options) => open({ ...o, single: true }) as Promise<boolean>;
/** Styled replacement for window.prompt. Resolves with null when cancelled. */
export const promptAsk = (o: Options) => open({ ...o, input: o.input || {} }) as Promise<string | null>;

export function AskHost() {
  const [req, set] = useState<Request | null>(null),
    [value, type] = useState(''),
    [copied, setCopied] = useState(false);
  const ref = useRef<HTMLDialogElement>(null),
    field = useRef<HTMLTextAreaElement>(null),
    okBtn = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    push = (r) => {
      type('');
      setCopied(false);
      set(r);
    };
    return () => {
      push = null;
    };
  }, []);
  useEffect(() => {
    if (!req) return;
    ref.current?.showModal();
    (req.input ? field.current : okBtn.current)?.focus();
  }, [req]);
  function finish(result: string | boolean | null) {
    ref.current?.close();
    req?.done(result);
    set(null);
  }
  if (!req) return null;
  const needs = !!req.input && req.input.required !== false && !value.trim();
  return (
    <dialog
      ref={ref}
      className="ask"
      aria-label={req.title}
      onCancel={(e) => {
        e.preventDefault();
        finish(req.input ? null : false);
      }}
      onClick={(e) => {
        if (e.target === ref.current) finish(req.input ? null : false);
      }}
    >
      <form
        className="ask-box"
        onSubmit={(e) => {
          e.preventDefault();
          if (!needs) finish(req.input ? value.trim() : true);
        }}
      >
        <span className={'ask-icon' + (req.danger ? ' danger' : '')}>
          {req.danger ? <AlertTriangle size={22} /> : <HelpCircle size={22} />}
        </span>
        <h3>{req.title}</h3>
        {req.text && <p>{req.text}</p>}
        {req.show && (
          <div className="ask-show">
            <code>{req.show}</code>
            <button
              type="button"
              className="btn outline"
              onClick={() => {
                void navigator.clipboard?.writeText(req.show!).then(() => setCopied(true));
              }}
            >
              {copied ? t('Скопировано') : t('Скопировать')}
            </button>
          </div>
        )}
        {req.input && (
          <textarea
            ref={field}
            rows={3}
            maxLength={500}
            value={value}
            placeholder={req.input.placeholder}
            onChange={(e) => type(e.target.value)}
          />
        )}
        <div className="ask-actions">
          {!req.single && (
            <button type="button" className="btn outline" onClick={() => finish(req.input ? null : false)}>
              {t('Отмена')}
            </button>
          )}
          <button ref={okBtn} className={'btn' + (req.danger ? ' danger-btn' : '')} disabled={needs}>
            {req.ok || t('Подтвердить')}
          </button>
        </div>
      </form>
    </dialog>
  );
}
