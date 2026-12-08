import type { Airport } from '@skyfocus/flight-core';
import { useEffect, useId, useState } from 'react';
import { useT } from '../i18n';
import { searchAirports } from '../search/client';

interface Props {
  label: string;
  value: Airport | null;
  onChange: (a: Airport | null) => void;
  autoFocus?: boolean;
}

const display = (a: Airport) => `${a.iata} · ${a.city || a.name}`;

/** Airport search box (WAI-ARIA combobox): type, pick with mouse/touch or ↑ ↓ Enter, Esc closes. */
export function AirportField({ label, value, onChange, autoFocus }: Props) {
  const id = useId();
  const d = useT().airportField;
  const [query, setQuery] = useState(value ? display(value) : '');
  const [results, setResults] = useState<Airport[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [error, setError] = useState(false);
  // The query `results` answer: until the first search returns (the index loads on a slow phone for
  // a few seconds) the list says "searching", not "no results".
  const [answered, setAnswered] = useState<string | null>(null);

  // Keep the text in sync when the parent sets the value (swap, "continue from here").
  const [shown, setShown] = useState(value);
  if (value !== shown) {
    setShown(value);
    setQuery(value ? display(value) : '');
  }

  useEffect(() => {
    if (!open) return;
    let stale = false;
    searchAirports(query, 8)
      .then((r) => {
        if (stale) return;
        setResults(r);
        setAnswered(query);
        setActive(0);
        setError(false);
      })
      .catch(() => !stale && setError(true));
    return () => {
      stale = true;
    };
  }, [query, open]);

  const pick = (a: Airport) => {
    onChange(a);
    setOpen(false);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!open) return setOpen(true);
      const n = results.length;
      if (n) setActive((i) => (i + (e.key === 'ArrowDown' ? 1 : n - 1)) % n);
    } else if (e.key === 'Enter' && open) {
      const a = results[active];
      if (a) {
        e.preventDefault();
        pick(a);
      }
    } else if (e.key === 'Escape') {
      setOpen(false);
    }
  };

  const listId = `${id}-list`;
  const showList = open && query.trim().length > 0;
  return (
    <div className="relative flex flex-col gap-1 text-sm">
      <label htmlFor={id} className="text-xs tracking-widest uppercase opacity-70">
        {label}
      </label>
      <input
        id={id}
        role="combobox"
        aria-expanded={showList}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={showList && results[active] ? `${id}-${active}` : undefined}
        autoFocus={autoFocus}
        autoComplete="off"
        spellCheck={false}
        placeholder={d.placeholder}
        className="rounded bg-white/10 px-3 py-3 font-mono text-base outline-none placeholder:text-white/40 focus-visible:ring-2 focus-visible:ring-[var(--sf-amber)]"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
          if (value) onChange(null);
        }}
        onFocus={(e) => {
          if (value) e.target.select();
        }}
        onBlur={() => setOpen(false)}
        onKeyDown={onKeyDown}
      />
      {showList && (
        <ul
          id={listId}
          role="listbox"
          aria-label={d.results(label)}
          className="absolute top-full z-10 mt-1 max-h-80 w-full overflow-auto rounded bg-[#131c2e] font-mono text-sm shadow-xl ring-1 ring-white/10"
        >
          {error && <li className="px-3 py-2 opacity-70">{d.searchDown}</li>}
          {!error && results.length === 0 && (
            // An option, not a bare <li>: a listbox may only hold options.
            <li
              role="option"
              aria-disabled="true"
              aria-selected={false}
              className="px-3 py-2 opacity-70"
            >
              {answered === query ? d.noResults : d.searchingAirports}
            </li>
          )}
          {results.map((a, i) => (
            <li
              key={a.iata}
              id={`${id}-${i}`}
              role="option"
              aria-selected={i === active}
              // mousedown, not click: selecting must happen before the input's blur closes the list.
              onMouseDown={(e) => {
                e.preventDefault();
                pick(a);
              }}
              onMouseEnter={() => setActive(i)}
              className={`cursor-pointer px-3 py-2 ${i === active ? 'bg-white/10' : ''}`}
            >
              <span className="text-[var(--sf-amber)]">{a.iata}</span> {a.city}
              <span className="block truncate text-xs opacity-60">
                {a.name} · {a.country}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
