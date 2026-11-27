import { useState } from 'react';
import { ChevronLeft, ChevronRight, Calendar as CalendarIcon, X } from 'lucide-react';
import { formatDateKey } from '../../shared/routineUtils';

interface ModernDatePickerProps {
  selectedDate: string; // YYYY-MM-DD
  onSelectDate: (dateKey: string) => void;
  minDate?: string;
  maxDate?: string;
  label?: string;
}

export function ModernDatePicker({
  selectedDate,
  onSelectDate,
  label = 'Select date',
}: ModernDatePickerProps) {
  const [open, setOpen] = useState(false);
  const todayKey = formatDateKey(new Date());

  // Split selected date or fallback
  const [currYear, setCurrYear] = useState(() => {
    const p = selectedDate.split('-');
    return Number(p[0]) || new Date().getFullYear();
  });
  const [currMonth, setCurrMonth] = useState(() => {
    const p = selectedDate.split('-');
    return Number(p[1]) - 1 || new Date().getMonth();
  });

  const monthNames = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December',
  ];
  const dayNames = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

  function prevMonth() {
    if (currMonth === 0) {
      setCurrMonth(11);
      setCurrYear((y) => y - 1);
    } else {
      setCurrMonth((m) => m - 1);
    }
  }

  function nextMonth() {
    if (currMonth === 11) {
      setCurrMonth(0);
      setCurrYear((y) => y + 1);
    } else {
      setCurrMonth((m) => m + 1);
    }
  }

  function jumpToToday() {
    const now = new Date();
    setCurrYear(now.getFullYear());
    setCurrMonth(now.getMonth());
    onSelectDate(todayKey);
    setOpen(false);
  }

  // Days in month calculation
  const firstDayOfWeek = new Date(currYear, currMonth, 1).getDay();
  const daysInMonth = new Date(currYear, currMonth + 1, 0).getDate();

  const calendarDays: Array<{ dateKey: string; dayNum: number; isCurrentMonth: boolean }> = [];
  // Empty slots for previous month
  for (let i = 0; i < firstDayOfWeek; i++) {
    calendarDays.push({ dateKey: '', dayNum: 0, isCurrentMonth: false });
  }
  // Days of current month
  for (let d = 1; d <= daysInMonth; d++) {
    const mStr = String(currMonth + 1).padStart(2, '0');
    const dStr = String(d).padStart(2, '0');
    calendarDays.push({
      dateKey: `${currYear}-${mStr}-${dStr}`,
      dayNum: d,
      isCurrentMonth: true,
    });
  }

  // Formatted date label for trigger button
  const formattedSelected = (() => {
    try {
      const [y, m, d] = selectedDate.split('-').map(Number);
      const dt = new Date(y, m - 1, d);
      return dt.toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      });
    } catch {
      return selectedDate;
    }
  })();

  return (
    <div className="modern-date-picker-wrap">
      <button
        type="button"
        className="date-picker-trigger"
        onClick={() => setOpen(true)}
        aria-label={label}
      >
        <CalendarIcon size={15} color="var(--primary)" />
        <span className="date-picker-value">{formattedSelected}</span>
      </button>

      {open && (
        <div className="modal-backdrop" onClick={() => setOpen(false)}>
          <div
            className="card date-picker-modal"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Calendar Header */}
            <div className="row-between date-picker-header">
              <div className="row" style={{ gap: 8 }}>
                <button
                  type="button"
                  className="icon-nav-btn"
                  onClick={prevMonth}
                  aria-label="Previous month"
                >
                  <ChevronLeft size={16} />
                </button>
                <span className="date-picker-month-title">
                  {monthNames[currMonth]} {currYear}
                </span>
                <button
                  type="button"
                  className="icon-nav-btn"
                  onClick={nextMonth}
                  aria-label="Next month"
                >
                  <ChevronRight size={16} />
                </button>
              </div>

              <div className="row" style={{ gap: 6 }}>
                <button
                  type="button"
                  className="btn btn-sm btn-soft"
                  style={{ height: 28, fontSize: '0.74rem', padding: '0 8px' }}
                  onClick={jumpToToday}
                >
                  Today
                </button>
                <button
                  type="button"
                  className="icon-btn-close"
                  onClick={() => setOpen(false)}
                  aria-label="Close"
                >
                  <X size={15} />
                </button>
              </div>
            </div>

            {/* Day of Week Headers */}
            <div className="date-picker-grid-header">
              {dayNames.map((n) => (
                <div key={n} className="day-name-cell">
                  {n}
                </div>
              ))}
            </div>

            {/* Days Grid */}
            <div className="date-picker-days-grid">
              {calendarDays.map((cell, idx) => {
                if (!cell.isCurrentMonth) {
                  return <div key={`empty-${idx}`} className="day-cell-empty" />;
                }
                const isSelected = cell.dateKey === selectedDate;
                const isToday = cell.dateKey === todayKey;

                return (
                  <button
                    key={cell.dateKey}
                    type="button"
                    className={`day-cell ${isSelected ? 'is-selected' : ''} ${
                      isToday ? 'is-today' : ''
                    }`}
                    onClick={() => {
                      onSelectDate(cell.dateKey);
                      setOpen(false);
                    }}
                  >
                    {cell.dayNum}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
