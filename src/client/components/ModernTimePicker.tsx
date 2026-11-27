import { useState } from 'react';
import { Clock, Check, X, Minus, Plus } from 'lucide-react';
import { formatTime12h } from '../../shared/routineUtils';

interface ModernTimePickerProps {
  value: string; // HH:MM (24h)
  onChange: (value: string) => void;
  label?: string;
}

export function ModernTimePicker({ value, onChange, label = 'Select time' }: ModernTimePickerProps) {
  const [open, setOpen] = useState(false);

  // Parse initial HH:MM
  const parts = (value || '07:00').split(':');
  const initialH24 = Number(parts[0]) || 7;
  const initialM = Number(parts[1]) || 0;

  const initialH12 = initialH24 % 12 === 0 ? 12 : initialH24 % 12;
  const initialPeriod = initialH24 >= 12 ? 'PM' : 'AM';

  const [selectedH12, setSelectedH12] = useState(initialH12);
  const [selectedM, setSelectedM] = useState(initialM);
  const [selectedPeriod, setSelectedPeriod] = useState<'AM' | 'PM'>(initialPeriod);

  function handleOpen() {
    const p = (value || '07:00').split(':');
    const h24 = Number(p[0]) || 7;
    const m = Number(p[1]) || 0;
    setSelectedH12(h24 % 12 === 0 ? 12 : h24 % 12);
    setSelectedM(m);
    setSelectedPeriod(h24 >= 12 ? 'PM' : 'AM');
    setOpen(true);
  }

  function handleConfirm() {
    let h24 = selectedH12 % 12;
    if (selectedPeriod === 'PM') h24 += 12;
    const hh = String(h24).padStart(2, '0');
    const mm = String(selectedM).padStart(2, '0');
    onChange(`${hh}:${mm}`);
    setOpen(false);
  }

  function stepMinute(delta: number) {
    setSelectedM((prev) => {
      const next = (prev + delta + 60) % 60;
      return next;
    });
  }

  const hours = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
  const quickMinutes = [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55];

  return (
    <div className="modern-time-picker-wrap">
      <button
        type="button"
        className="time-picker-trigger"
        onClick={handleOpen}
        aria-label={label}
      >
        <Clock size={13} color="var(--primary)" />
        <span>{value ? formatTime12h(value) : '--:--'}</span>
      </button>

      {open && (
        <div className="modal-backdrop" onClick={() => setOpen(false)}>
          <div
            className="card modern-time-modal"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="row-between time-modal-header">
              <span className="card-title" style={{ fontSize: '0.94rem' }}>
                <Clock size={16} color="var(--primary)" /> {label}
              </span>
              <button
                type="button"
                className="icon-btn-close"
                onClick={() => setOpen(false)}
                aria-label="Close"
              >
                <X size={15} />
              </button>
            </div>

            {/* Time display preview with +/- 1-minute stepper */}
            <div className="time-preview-hero">
              <div className="row" style={{ gap: 8, alignItems: 'center' }}>
                <span className="time-preview-digits">
                  {String(selectedH12).padStart(2, '0')}:{String(selectedM).padStart(2, '0')}
                </span>
                <div className="time-stepper-btns">
                  <button
                    type="button"
                    className="time-step-btn"
                    title="+1 min"
                    onClick={() => stepMinute(1)}
                  >
                    <Plus size={12} />
                  </button>
                  <button
                    type="button"
                    className="time-step-btn"
                    title="-1 min"
                    onClick={() => stepMinute(-1)}
                  >
                    <Minus size={12} />
                  </button>
                </div>
              </div>

              <div className="time-ampm-pills">
                <button
                  type="button"
                  className={`ampm-btn ${selectedPeriod === 'AM' ? 'active' : ''}`}
                  onClick={() => setSelectedPeriod('AM')}
                >
                  AM
                </button>
                <button
                  type="button"
                  className={`ampm-btn ${selectedPeriod === 'PM' ? 'active' : ''}`}
                  onClick={() => setSelectedPeriod('PM')}
                >
                  PM
                </button>
              </div>
            </div>

            {/* Hours Grid */}
            <div className="time-grid-label">Hours</div>
            <div className="time-select-grid">
              {hours.map((h) => (
                <button
                  key={h}
                  type="button"
                  className={`time-chip ${selectedH12 === h ? 'selected' : ''}`}
                  onClick={() => setSelectedH12(h)}
                >
                  {h}
                </button>
              ))}
            </div>

            {/* Minutes Grid */}
            <div className="row-between" style={{ marginTop: 8, marginBottom: 4 }}>
              <span className="time-grid-label" style={{ margin: 0 }}>Minutes</span>
              <span className="muted" style={{ fontSize: '0.72rem' }}>Use +/- for exact minute</span>
            </div>
            <div className="time-select-grid">
              {quickMinutes.map((m) => (
                <button
                  key={m}
                  type="button"
                  className={`time-chip ${selectedM === m ? 'selected' : ''}`}
                  onClick={() => setSelectedM(m)}
                >
                  {String(m).padStart(2, '0')}
                </button>
              ))}
            </div>

            {/* Save / Set Time action buttons (always visible) */}
            <div className="time-modal-actions">
              <button
                type="button"
                className="btn btn-primary time-confirm-btn"
                onClick={handleConfirm}
              >
                <Check size={15} strokeWidth={2.5} /> Save Time
              </button>
              <button
                type="button"
                className="btn btn-soft time-cancel-btn"
                onClick={() => setOpen(false)}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
