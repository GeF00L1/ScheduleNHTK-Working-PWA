import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import { Check, ChevronDown, X } from 'lucide-react';
import { animate, remove } from 'animejs';
import { prefersReducedMotion, useDialogMotion } from '../motion';

export function LinearSurface({
  children,
  padding = '12px',
  margin,
  onClick,
  elevated = false,
  borderColor,
  leftStripeColor,
  radius,
  animItem = false,
  className = '',
  style,
}: {
  children: ReactNode;
  padding?: string | number;
  margin?: string | number;
  onClick?: () => void;
  elevated?: boolean;
  borderColor?: string;
  leftStripeColor?: string;
  radius?: number;
  animItem?: boolean;
  className?: string;
  style?: CSSProperties;
}) {
  const interactive = Boolean(onClick);
  const classes = [
    'linear-surface',
    elevated ? 'elevated' : '',
    interactive ? 'interactive' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  const boxStyle: CSSProperties = {
    margin,
    borderRadius: radius == null ? undefined : `${radius}px`,
    ...(borderColor ? { borderColor } : {}),
    ...style,
  };

  const innerStyle: CSSProperties = {
    padding,
    ...(leftStripeColor ? { paddingInlineStart: `calc(${typeof padding === 'number' ? `${padding}px` : padding.split(' ').pop() || '12px'} + 2.5px)` } : {}),
  };

  return (
    <div
      className={classes}
      style={boxStyle}
      data-anim-item={animItem ? 'true' : undefined}
      onClick={onClick}
      role={interactive ? 'button' : undefined}
      tabIndex={interactive ? 0 : undefined}
      onKeyDown={
        interactive
          ? (e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onClick?.();
              }
            }
          : undefined
      }
    >
      {leftStripeColor && (
        <span
          className="linear-surface-stripe"
          style={{ backgroundColor: leftStripeColor }}
        />
      )}
      <div style={padding === 0 || padding === '0' ? undefined : innerStyle}>
        {children}
      </div>
    </div>
  );
}

export function LinearBadge({
  label,
  icon,
  dotColor,
  foregroundColor,
  backgroundColor,
  borderColor,
  tabularFigures = false,
  onClick,
  title,
}: {
  label: string;
  icon?: ReactNode;
  dotColor?: string;
  foregroundColor?: string;
  backgroundColor?: string;
  borderColor?: string;
  tabularFigures?: boolean;
  onClick?: () => void;
  title?: string;
}) {
  const style: CSSProperties = {
    ...(foregroundColor ? { color: foregroundColor } : {}),
    ...(backgroundColor ? { backgroundColor } : {}),
    ...(borderColor ? { borderColor } : {}),
    ...(onClick ? { cursor: 'pointer' } : {}),
  };

  return (
    <span
      className={`linear-badge ${tabularFigures ? 'tabular' : ''}`}
      style={style}
      onClick={onClick}
      title={title}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      onKeyDown={
        onClick
          ? (e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onClick();
              }
            }
          : undefined
      }
    >
      {dotColor ? (
        <span className="linear-badge-dot" style={{ backgroundColor: dotColor }} />
      ) : icon ? (
        <span style={{ display: 'inline-flex', alignItems: 'center' }}>{icon}</span>
      ) : null}
      <span
        style={{
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
        }}
      >
        {label}
      </span>
    </span>
  );
}

export interface LinearSegmentOption<T extends string> {
  value: T;
  label: string;
  icon?: ReactNode;
  tooltip?: string;
}

export function LinearSegmentedControl<T extends string>({
  segments,
  selected,
  onChange,
  iconOnly = false,
  ariaLabel,
}: {
  segments: readonly LinearSegmentOption<T>[];
  selected: T;
  onChange: (v: T) => void;
  iconOnly?: boolean;
  ariaLabel?: string;
}) {
  return (
    <div className="segmented-control" role="tablist" aria-label={ariaLabel}>
      {segments.map((seg) => {
        const active = seg.value === selected;
        return (
          <button
            key={seg.value}
            type="button"
            role="tab"
            aria-selected={active}
            title={seg.tooltip ?? seg.label}
            className={`segment-btn ${active ? 'active' : ''}`}
            style={{ padding: iconOnly ? '0 8px' : '0 10px' }}
            onClick={() => onChange(seg.value)}
          >
            {seg.icon && (
              <span style={{ display: 'inline-flex', alignItems: 'center' }}>
                {seg.icon}
              </span>
            )}
            {!iconOnly && <span>{seg.label}</span>}
          </button>
        );
      })}
    </div>
  );
}

export interface LinearMenuOption<T extends string | number> {
  value: T;
  label: string;
  subtitle?: string;
  selectedLabel?: string;
  icon?: ReactNode;
}

export function LinearDropdown<T extends string | number>({
  value,
  options,
  onChange,
  ariaLabel,
}: {
  value: T;
  options: readonly LinearMenuOption<T>[];
  onChange: (next: T) => void;
  ariaLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const current =
    options.find((o) => o.value === value) ?? options[0];

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  useEffect(() => {
    if (!open || !menuRef.current || prefersReducedMotion()) return;
    try {
      remove(menuRef.current);
      animate(menuRef.current, {
        opacity: [0, 1],
        scale: [0.97, 1],
        translateY: [-4, 0],
        duration: 120,
        ease: 'outCubic',
      });
    } catch {
      // noop
    }
  }, [open]);

  return (
    <div className="dropdown-root" ref={rootRef}>
      <button
        type="button"
        className="dropdown-trigger"
        aria-label={ariaLabel}
        aria-expanded={open}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
      >
        <span
          style={{
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          {current?.selectedLabel ?? current?.label}
        </span>
        <ChevronDown size={13} style={{ color: 'var(--text-secondary)', flexShrink: 0 }} />
      </button>

      {open && (
        <div className="dropdown-menu" ref={menuRef} role="listbox">
          {options.map((opt) => {
            const selected = opt.value === value;
            return (
              <button
                key={String(opt.value)}
                type="button"
                role="option"
                aria-selected={selected}
                className={`dropdown-item ${selected ? 'selected' : ''}`}
                onClick={(e) => {
                  e.stopPropagation();
                  onChange(opt.value);
                  setOpen(false);
                }}
              >
                {opt.icon && (
                  <span
                    style={{
                      display: 'inline-flex',
                      color: selected ? 'var(--accent)' : 'var(--text-secondary)',
                    }}
                  >
                    {opt.icon}
                  </span>
                )}
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: 'block' }}>{opt.label}</span>
                  {opt.subtitle && (
                    <span
                      style={{
                        display: 'block',
                        fontSize: '11px',
                        fontWeight: 400,
                        color: 'var(--text-secondary)',
                        marginTop: '1px',
                      }}
                    >
                      {opt.subtitle}
                    </span>
                  )}
                </span>
                <span style={{ width: '14px', display: 'inline-flex' }}>
                  {selected && <Check size={14} style={{ color: 'var(--accent)' }} />}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function LinearSwitch({
  checked,
  onChange,
  disabled = false,
  ariaLabel,
}: {
  checked: boolean;
  onChange?: (next: boolean) => void;
  disabled?: boolean;
  ariaLabel?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      disabled={disabled}
      className={`linear-switch ${checked ? 'checked' : ''}`}
      style={{ opacity: disabled ? 0.45 : 1 }}
      onClick={(e) => {
        e.stopPropagation();
        if (!disabled) onChange?.(!checked);
      }}
    >
      <span className="linear-switch-thumb" />
    </button>
  );
}

export function LinearDialog({
  open,
  title,
  subtitle,
  onClose,
  children,
  actions,
  maxWidth = 460,
}: {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
  actions?: ReactNode;
  maxWidth?: number;
}) {
  const backdropRef = useRef<HTMLDivElement | null>(null);
  const cardRef = useRef<HTMLDivElement | null>(null);

  useDialogMotion(backdropRef, cardRef, open);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="dialog-backdrop"
      ref={backdropRef}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className="dialog-card" ref={cardRef} style={{ maxWidth: `${maxWidth}px` }}>
        <div className="dialog-header">
          <div style={{ flex: 1, minWidth: 0 }}>
            <div
              style={{
                fontSize: '14px',
                fontWeight: 600,
                color: 'var(--text-primary)',
                letterSpacing: '-0.012em',
              }}
            >
              {title}
            </div>
            {subtitle && (
              <div
                style={{
                  fontSize: '12px',
                  color: 'var(--text-secondary)',
                  marginTop: '2px',
                }}
              >
                {subtitle}
              </div>
            )}
          </div>
          <button
            type="button"
            className="icon-btn"
            title="Закрыть"
            aria-label="Закрыть"
            onClick={onClose}
          >
            <X size={15} />
          </button>
        </div>
        <div className="dialog-body">{children}</div>
        {actions && <div className="dialog-footer">{actions}</div>}
      </div>
    </div>
  );
}
