import { useEffect, useId, useState } from "react";
import { deleteSavedSearch, finderSuggestions, listSavedSearches, savePatientSearch } from "../api/client";
import { useDialog } from "../lib/dialog";
import { useToast } from "../lib/toast";
import { FIELD_KEYS, FIELDS, MAX_RULES, newRule, problem, readFilter, TIMES, toFilter, typing, type Finder, type FinderField, type FinderRule, type SavedSearch } from "./finder";
import "./finder.css";

const SEX: Array<[string, string]> = [["male", "Male"], ["female", "Female"], ["other", "Other"]];
const BLOOD = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"].map((b): [string, string] => [b, b]);
const GROUPS = ["On your prescriptions", "About the patient", "Visits"] as const;

type Row = { key: number; rule: FinderRule };
let lastKey = 0;
const rowsOf = (rules: FinderRule[]): Row[] => rules.map((rule) => ({ key: ++lastKey, rule }));

/** Patient finder: rules on the doctor's own patients. The list below follows each change. */
export function FinderPanel({ value, chambers, onChange }: { value: Finder | null; chambers: Array<{ id: string; name: string }>; onChange: (f: Finder | null) => void }) {
  const [any, setAny] = useState(value?.any === true);
  const [rows, setRows] = useState<Row[]>(() => rowsOf(value?.rules ?? [newRule("dx")]));
  const [saved, setSaved] = useState<SavedSearch[]>([]);
  const [picked, setPicked] = useState("");
  const { confirm, prompt } = useDialog();
  const { toast } = useToast();

  useEffect(() => {
    let live = true;
    listSavedSearches()
      .then((s) => live && setSaved(s))
      .catch(() => live && toast("Could not load your saved searches", "err"));
    return () => {
      live = false;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const update = (nextAny: boolean, next: Row[]) => {
    setAny(nextAny);
    setRows(next);
    onChange(toFilter(nextAny, next.map((r) => r.rule)));
  };
  const setRule = (key: number, rule: FinderRule) => update(any, rows.map((r) => (r.key === key ? { key, rule } : r)));

  const filter = toFilter(any, rows.map((r) => r.rule));
  const current = saved.find((s) => s.id === picked);

  const openSaved = (id: string) => {
    setPicked(id);
    const f = readFilter(saved.find((s) => s.id === id)?.filter);
    if (f) update(f.any === true, rowsOf(f.rules));
  };

  const save = async () => {
    if (!filter) return;
    const name = (await prompt("Name this search, so you can open it again.", { title: "Save search", defaultValue: current?.name ?? "" }))?.trim();
    if (!name) return;
    if (saved.some((s) => s.name === name) && !(await confirm(`Replace the saved search “${name}”?`, { title: "Save search", confirmText: "Replace" }))) return;
    try {
      const s = await savePatientSearch(name, filter);
      setSaved((old) => [...old.filter((o) => o.id !== s.id), s].sort((a, b) => a.name.localeCompare(b.name)));
      setPicked(s.id);
      toast(`“${s.name}” saved`, "ok");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Could not save this search", "err");
    }
  };

  const remove = async (s: SavedSearch) => {
    if (!(await confirm(`Delete the saved search “${s.name}”? No patient is deleted.`, { title: "Delete search", confirmText: "Delete", danger: true, focusCancel: true }))) return;
    try {
      await deleteSavedSearch(s.id);
      setSaved((old) => old.filter((o) => o.id !== s.id));
      setPicked("");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Could not delete this search", "err");
    }
  };

  return (
    <section className="pt-card fd" aria-label="Patient finder">
      <header className="fd-head">
        <span>
          Patients who match{" "}
          <select aria-label="How rules combine" value={any ? "any" : "all"} onChange={(e) => update(e.target.value === "any", rows)}>
            <option value="all">all of these</option>
            <option value="any">any of these</option>
          </select>
        </span>
        {saved.length > 0 && (
          <span className="fd-saved">
            <select aria-label="Saved searches" value={picked} onChange={(e) => openSaved(e.target.value)}>
              <option value="">Saved searches</option>
              {saved.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            {current && (
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => void remove(current)}>
                Delete search
              </button>
            )}
          </span>
        )}
      </header>

      <ul className="fd-rules">
        {rows.map((r) => (
          <RuleRow
            key={r.key}
            rule={r.rule}
            chambers={chambers}
            onChange={(rule) => setRule(r.key, rule)}
            onRemove={() => update(any, rows.length > 1 ? rows.filter((o) => o.key !== r.key) : rowsOf([newRule("dx")]))}
          />
        ))}
      </ul>

      <footer className="fd-foot">
        <button type="button" className="btn btn-secondary btn-sm" disabled={rows.length >= MAX_RULES} onClick={() => update(any, [...rows, ...rowsOf([newRule("dx")])])}>
          + Add rule
        </button>
        <button type="button" className="btn btn-secondary btn-sm" disabled={!filter} onClick={() => void save()}>
          Save search
        </button>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => {
            setPicked("");
            update(false, rowsOf([newRule("dx")]));
          }}
        >
          Clear
        </button>
        <small>Looks in your own prescriptions. Use commas for “any of” (Asthma, COPD) and a star for a word’s beginning (diabet*).</small>
      </footer>
    </section>
  );
}

function RuleRow({ rule, chambers, onChange, onRemove }: { rule: FinderRule; chambers: Array<{ id: string; name: string }>; onChange: (r: FinderRule) => void; onRemove: () => void }) {
  const info = FIELDS[rule.field];
  const set = (part: Partial<FinderRule>) => onChange({ ...rule, ...part });
  const options = rule.field === "sex" ? SEX : rule.field === "blood" ? BLOOD : chambers.map((c): [string, string] => [c.id, c.name]);
  const wrongRange = rule.min !== undefined && rule.max !== undefined && rule.min > rule.max;

  return (
    <li className="fd-rule">
      <select aria-label="Look at" value={rule.field} onChange={(e) => onChange(newRule(e.target.value as FinderField))}>
        {GROUPS.map((g) => (
          <optgroup key={g} label={g}>
            {FIELD_KEYS.filter((k) => FIELDS[k].group === g).map((k) => (
              <option key={k} value={k}>
                {FIELDS[k].label}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
      {/* A result reads "Test result | HbA1c | is | from … to …". */}
      {info.kind === "result" && <WordsInput rule={rule} onChange={(text) => set({ text })} />}
      <select aria-label="Is or is not" value={rule.not ? "not" : "is"} onChange={(e) => set({ not: e.target.value === "not" || undefined })}>
        <option value="is">{info.ask[0]}</option>
        <option value="not">{info.ask[1]}</option>
      </select>
      {info.kind === "text" && <WordsInput rule={rule} onChange={(text) => set({ text })} />}
      {info.kind === "pick" && (
        <select aria-label={info.label} value={rule.text ?? ""} onChange={(e) => set({ text: e.target.value || undefined })}>
          <option value="">Choose</option>
          {options.map(([v, label]) => (
            <option key={v} value={v}>
              {label}
            </option>
          ))}
        </select>
      )}
      {(info.kind === "range" || info.kind === "result" || info.kind === "amount") && (
        <span className="fd-range">
          <NumberInput label="From" value={rule.min} onChange={(min) => set({ min })} />
          to
          <NumberInput label="To" value={rule.max} onChange={(max) => set({ max })} />
          {info.kind === "range" ? "years" : info.kind === "amount" ? "Tk" : ""}
        </span>
      )}
      {info.time && (
        <select aria-label="When" value={rule.within ?? ""} onChange={(e) => set({ within: Number(e.target.value) || undefined })}>
          {info.time === "any" && <option value="">at any time</option>}
          {TIMES.map(([days, label]) => (
            <option key={days} value={days}>
              {info.time === "any" ? `in ${label}` : label}
            </option>
          ))}
        </select>
      )}
      <button type="button" className="fd-remove" aria-label={`Remove rule: ${info.label}`} title="Remove rule" onClick={onRemove}>
        ×
      </button>
      {wrongRange && (
        <small className="pt-error" role="alert">
          {problem(rule)}
        </small>
      )}
    </li>
  );
}

function NumberInput({ label, value, onChange }: { label: string; value?: number; onChange: (n: number | undefined) => void }) {
  return (
    <input
      type="number"
      min={0}
      step="any"
      aria-label={label}
      placeholder="any"
      value={value ?? ""}
      onChange={(e) => onChange(e.target.value === "" || !Number.isFinite(e.target.valueAsNumber) ? undefined : e.target.valueAsNumber)}
    />
  );
}

/** Words to look for, with what this doctor has written before offered. */
function WordsInput({ rule, onChange }: { rule: FinderRule; onChange: (text: string) => void }) {
  const listId = useId();
  const [names, setNames] = useState<string[]>([]);
  const { before, word } = typing(rule.text ?? "");

  useEffect(() => {
    let live = true;
    const t = window.setTimeout(() => {
      finderSuggestions(rule.field, word)
        .then((n) => live && setNames(n))
        .catch(() => live && setNames([])); // Suggestions only help; typing still works.
    }, 200);
    return () => {
      live = false;
      window.clearTimeout(t);
    };
  }, [rule.field, word]);

  return (
    <>
      <input
        className="fd-words"
        list={listId}
        value={rule.text ?? ""}
        maxLength={200}
        autoComplete="off"
        aria-label={`${FIELDS[rule.field].label}: words to look for`}
        placeholder={FIELDS[rule.field].hint}
        onChange={(e) => onChange(e.target.value)}
      />
      <datalist id={listId}>
        {names.map((n) => (
          <option key={n} value={before + n} />
        ))}
      </datalist>
    </>
  );
}
