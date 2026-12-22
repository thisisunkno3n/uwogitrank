"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { getFaculties, searchPrograms } from "@/ui/api";
import { CheckIcon, ChevronIcon, CloseIcon, SearchIcon } from "@/ui/icons";
import { choiceFromMatch, otherChoices, type ProgramChoice } from "@/ui/programs";

const DEBOUNCE_MS = 120;
const EXAMPLES = ["MIT", "Compsci", "CS + HBA"];

type Mode = "search" | "faculty";

export function ProgramCombobox({
  id,
  value,
  onChange,
  error,
  required = false,
}: {
  id: string;
  value: ProgramChoice | null;
  onChange: (next: ProgramChoice | null) => void;
  error?: string;
  required?: boolean;
}) {
  const [query, setQuery] = useState("");
  const [mode, setMode] = useState<Mode>("search");
  const [options, setOptions] = useState<ProgramChoice[]>([]);
  const [searched, setSearched] = useState("");
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const change = useRef<HTMLButtonElement>(null);
  const focusNext = useRef<"input" | "chip" | null>(null);
  const listId = useId();
  const trimmed = query.trim();

  useEffect(() => {
    if (mode !== "search" || value) return;
    if (!trimmed) {
      setOptions([]);
      setSearched("");
      setFailed(false);
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      searchPrograms(trimmed, controller.signal)
        .then((result) => {
          if (controller.signal.aborted) return;
          setOptions(result.matches.map(choiceFromMatch));
          setSearched(trimmed);
          setFailed(false);
          setActive(0);
        })
        .catch(() => {
          if (controller.signal.aborted) return;
          setOptions([]);
          setSearched(trimmed);
          setFailed(true);
        });
    }, DEBOUNCE_MS);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [trimmed, mode, value]);

  useEffect(() => {
    if (focusNext.current === "chip") change.current?.focus();
    if (focusNext.current === "input") input.current?.focus();
    focusNext.current = null;
  }, [value]);

  useEffect(() => {
    if (open) document.getElementById(`${listId}-${active}`)?.scrollIntoView({ block: "nearest" });
  }, [active, open, listId]);

  function select(choice: ProgramChoice) {
    focusNext.current = "chip";
    onChange(choice);
    setOpen(false);
    setQuery("");
    setMode("search");
  }

  function clear() {
    focusNext.current = "input";
    onChange(null);
  }

  async function showFaculties() {
    input.current?.focus();
    try {
      const catalog = await getFaculties();
      setMode("faculty");
      setOptions(otherChoices(catalog.faculties));
      setFailed(false);
      setActive(0);
      setOpen(true);
    } catch {
      setFailed(true);
    }
  }

  const ready = mode === "faculty" || (trimmed.length > 0 && searched.length > 0);
  const offerOther = mode === "search" && ready;
  const count = options.length + (offerOther ? 1 : 0);
  const showList = open && ready;

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!showList) setOpen(true);
      else if (count > 0) setActive((index) => (index + (event.key === "ArrowDown" ? 1 : count - 1)) % count);
    } else if (event.key === "Enter") {
      event.preventDefault();
      // A fast typist can press Enter before the search for the last letters returns.
      if (!showList || (mode === "search" && searched !== trimmed)) return;
      const choice = options[active];
      if (choice) select(choice);
      else if (offerOther) void showFaculties();
    } else if (event.key === "Escape" && showList) {
      event.preventDefault();
      setOpen(false);
      if (mode === "faculty") setMode("search");
    }
  }

  const describedBy = [error ? `${id}-error` : null, value ? null : `${id}-hint`].filter(Boolean).join(" ") || undefined;

  return (
    <div className="field" ref={root}>
      {value ? (
        <span className="field-label" id={`${id}-label`}>
          Program and faculty
        </span>
      ) : (
        <label className="field-label" htmlFor={id}>
          Program and faculty
          {required ? null : <span className="optional">Optional</span>}
        </label>
      )}
      {value ? (
        <div className="chip" role="group" aria-labelledby={`${id}-label`}>
          <span className="chip-check">
            <CheckIcon size={14} />
          </span>
          <span className="chip-text">
            {value.label} <span>· {value.facultyLabel}</span>
          </span>
          <button ref={change} type="button" className="text-btn" onClick={clear} aria-label={`Change program, now ${value.label}`}>
            Change
          </button>
        </div>
      ) : (
        <div className="combo">
          <div className="input-wrap">
            <SearchIcon />
            <input
              ref={input}
              id={id}
              type="text"
              role="combobox"
              autoComplete="off"
              spellCheck={false}
              aria-autocomplete="list"
              aria-expanded={showList}
              aria-controls={listId}
              aria-activedescendant={showList && count > 0 ? `${listId}-${active}` : undefined}
              aria-invalid={error ? true : undefined}
              aria-describedby={describedBy}
              placeholder="Search your program"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setMode("search");
                setOpen(true);
              }}
              onFocus={() => setOpen(true)}
              onClick={() => setOpen(true)}
              onBlur={(event) => {
                if (!root.current?.contains(event.relatedTarget)) setOpen(false);
              }}
              onKeyDown={onKeyDown}
            />
            {query ? (
              <button
                type="button"
                className="icon-btn icon-btn-sm"
                aria-label="Clear search"
                onClick={() => {
                  setQuery("");
                  setMode("search");
                  input.current?.focus();
                }}
              >
                <CloseIcon size={15} />
              </button>
            ) : null}
          </div>
          <ul className="combo-list" id={listId} role="listbox" aria-label="Programs" hidden={!showList}>
            {options.map((option, index) => (
              <li
                key={option.id}
                id={`${listId}-${index}`}
                role="option"
                aria-selected={index === active}
                onPointerMove={() => setActive(index)}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => select(option)}
              >
                <span>{option.label}</span>
                <span className="combo-faculty">{option.facultyLabel}</span>
              </li>
            ))}
            {offerOther ? (
              <li
                id={`${listId}-${options.length}`}
                role="option"
                aria-selected={active === options.length}
                className="combo-other"
                onPointerMove={() => setActive(options.length)}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => void showFaculties()}
              >
                <span>{options.length === 0 ? `No match for "${searched}". Pick your faculty instead` : "Not listed? Pick your faculty"}</span>
                <ChevronIcon size={15} className="turn-right" />
              </li>
            ) : null}
          </ul>
          <span className="sr" role="status">
            {showList ? `${options.length} ${options.length === 1 ? "result" : "results"}` : ""}
          </span>
        </div>
      )}
      {error ? (
        <p className="field-error" id={`${id}-error`} role="alert">
          {error}
        </p>
      ) : null}
      {failed ? (
        <p className="field-error" role="alert">
          Search is not responding. Check your connection and type again.
        </p>
      ) : null}
      {value ? null : (
        <p className="field-hint" id={`${id}-hint`}>
          Try{" "}
          {EXAMPLES.map((example, index) => (
            <span key={example}>
              <button
                type="button"
                className="text-btn"
                onClick={() => {
                  setMode("search");
                  setQuery(example);
                  setOpen(true);
                  input.current?.focus();
                }}
              >
                &ldquo;{example}&rdquo;
              </button>
              {index === 0 ? ", " : index === 1 ? ", or " : ""}
            </span>
          ))}
        </p>
      )}
    </div>
  );
}
